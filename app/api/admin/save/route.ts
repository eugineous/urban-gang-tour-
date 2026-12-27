import {isEnquiryReference} from '@/lib/shared/enquiry-reference';
import { NextResponse, after } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { q, hasDb } from '@/lib/server/db';
import { trashStory } from '@/lib/server/story-workspace';
import { invalidate } from '@/lib/server/microcache';
import {exactKeys,storyDraftContent} from '@/lib/story-draft';
import { isAdmin, isSuperAdmin, hasPerm, adminActor, verifyAdminSession } from '@/lib/server/session';
import { requireOrigin } from '@/lib/server/origin';
import { notifyPostPublished } from '@/lib/server/notify';
import { pingIndexNow } from '@/lib/server/indexnow';
import { PUBLIC_POST_PREDICATE } from '@/lib/server/editorial-publication';
import { ensureContentWorkflowSchema } from '@/lib/server/content-workflow';
import { isOrderStatus, canAdminSetOrderStatus } from '@/lib/server/payment-status';
import { contentAutomationReady, dispatchArticleAnnouncement, ensureContentAutomationSchema } from '@/lib/server/content-automation';
import {rateLimit,clientIp} from '@/lib/server/ratelimit';
import {unsubscribeMarketing} from '@/lib/server/marketing-preferences';

function slugify(s: string) {
  // Cut before trimming: a cut right after a word gap must not leave a trailing
  // '-', which the public story router rejects as an invalid slug.
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 70).replace(/^-+|-+$/g, '');
}

const COMMS_SETTING_KEYS = new Set([
  'whatsapp_number',
  'notify_email',
  'notify_on_new_order',
  'notify_on_new_booking',
  'notify_on_new_signup',
  'notify_on_admin_login',
  'notify_on_failed_admin_login',
  'notify_on_post_published',
  'notify_on_new_submission',
  'notify_on_payment_success',
  'notify_on_payment_failure',
  'notify_on_ticket_scan',
  'notify_on_whatsapp_message',
  'notify_on_new_subscriber',
  'notify_on_new_review',
  'notify_on_new_organizer',
]);

function validSeoKey(key: string): boolean {
  return key === 'site' || /^seo:\/[a-z0-9/_-]*$/i.test(key);
}

// Multiplexed admin mutations. kind: post|deletePost|setting|bookingStatus|orderStatus|deleteSubmission
// Each kind is scoped to the module it actually belongs to (see AdminApp.tsx
// tabs) rather than a blanket isAdmin() check - a crew_admin only reaches
// the kinds their perms cover.
export async function POST(req: Request) {
  if (!(await verifyAdminSession(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!requireOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  if (!hasDb()) return NextResponse.json({ error: 'db_not_configured' }, { status: 503 });
  const { kind, data } = await req.json().catch(() => ({}));
  const forbidden = () => NextResponse.json({ error: 'forbidden' }, { status: 403 });
  switch (kind) {
    case 'post':
    case 'deletePost':
      if (!hasPerm(req, 'content')) return forbidden();
      break;
    case 'bookingStatus':
      if (!hasPerm(req, 'bookings')) return forbidden();
      break;
    case 'orderStatus':
      if (!hasPerm(req, 'orders')) return forbidden();
      break;
    case 'submissionStatus':
      if (!hasPerm(req, 'newsroom')) return forbidden();
      break;
    case 'suppressSubscriber':
      if (!hasPerm(req, 'people')) return forbidden();
      break;
    case 'setting': {
      // Settings are an allowlist, not an open key-value store. In particular
      // a comms-scoped account must never be able to write marketplace,
      // finance, or an unrecognised future setting through a forged request.
      const key = String(data?.key ?? '');
      if (!validSeoKey(key) && !COMMS_SETTING_KEYS.has(key)) {
        return NextResponse.json({ error: 'invalid_setting_key' }, { status: 400 });
      }
      if (validSeoKey(key)) {
        if (!hasPerm(req, 'site_seo')) return forbidden();
      } else if (!isSuperAdmin(req)) {
        // These values select public contact information and external owner
        // notifications. Content and comms staff can compose posts, but only
        // the owner can change where operational data is sent.
        return forbidden();
      }
      break;
    }
    default:
      // Unknown kinds 400 below, same as before - no perm to check yet.
      break;
  }
  try {
    switch (kind) {
      case 'post': {
        if (!data || typeof data !== 'object' || !Object.hasOwn(data,'expectedVersion') ||
          (data.expectedVersion !== null && (typeof data.expectedVersion !== 'string' || data.expectedVersion.length > 50))) {
          return NextResponse.json({error:'story_version_required'}, {status:400});
        }
        try {
          if (!exactKeys(data,['slug','headline','section','image','dek','body','published','date','submitForReview','expectedVersion'])) throw Error();
          storyDraftContent(data);
        } catch {return NextResponse.json({error:'invalid_story'}, {status:400});}
        const slug = data.slug ? slugify(data.slug) : slugify(data.headline || '');
        if (!slug || !data.headline) return NextResponse.json({ error: 'need_headline' }, { status: 400 });
        const body = Array.isArray(data.body)
          ? data.body
          : String(data.body || '').split(/\n\s*\n/).map((p: string) => p.trim()).filter(Boolean);
        await Promise.all([ensureContentAutomationSchema(), ensureContentWorkflowSchema()]);
        const actor = adminActor(req);
        const superAdmin = isSuperAdmin(req);
        const prev = await q<{ published: boolean; social_posted_at: string | null; submitted_by: string; editorial_status: string; version: string; managed?:string;urban_news_id?:string }>(
          `SELECT published, social_posted_at, submitted_by, editorial_status, updated_at::text AS version,to_jsonb(posts)->>'editorial_managed' AS managed,to_jsonb(posts)->>'urban_news_id' AS urban_news_id FROM posts WHERE slug=$1`, [slug]
        );
        if(prev[0]?.urban_news_id)return NextResponse.json({error:'use_urban_news_desk'}, {status:409});
        if(prev[0]?.managed==='true')return NextResponse.json({error:'use_editorial_calendar'}, {status:409});
        if ((prev.length && prev[0].version !== data.expectedVersion) || (!prev.length && data.expectedVersion !== null)) {
          return NextResponse.json({error:'story_conflict'}, {status:409});
        }
        // Content-scoped crew can prepare and submit only their own unpublished
        // work. A super admin remains the explicit publishing gate. This is
        // enforced here, not just by the Control Room UI.
        if (!superAdmin && prev.length && (prev[0].published || (prev[0].submitted_by && prev[0].submitted_by !== actor))) {
          return NextResponse.json({ error: 'review_required' }, { status: 403 });
        }
        const submittedForReview = data.submitForReview === true;
        const published = superAdmin && data.published === true;
        const workflow = published ? 'published' : (submittedForReview ? 'in_review' : 'draft');
        const submittedBy = prev[0]?.submitted_by || actor;
        const saved = await q(
          `WITH updated AS (
           UPDATE posts SET headline=$2, section=$3, image=$4, dek=$5, body=$6::jsonb, published=$7,
             date=COALESCE($8::date, posts.date), editorial_status=$9,
             submitted_by=CASE WHEN posts.submitted_by='' THEN $10 ELSE posts.submitted_by END,
             reviewed_by=CASE WHEN $9='published' THEN $11 ELSE posts.reviewed_by END,
             reviewed_at=CASE WHEN $9='published' THEN now() ELSE posts.reviewed_at END,
             social_automation_claimed_at=NULL, social_automation_result='', updated_at=now()
           WHERE slug=$1 AND $12::text IS NOT NULL AND posts.updated_at::text=$12
             AND COALESCE(to_jsonb(posts)->>'editorial_managed','false')<>'true'
             AND COALESCE(to_jsonb(posts)->>'urban_news_id','')=''
             AND ($13::boolean OR (NOT posts.published AND (posts.submitted_by='' OR posts.submitted_by=$10)))
           RETURNING date, updated_at::text AS version
           ), inserted AS (
             INSERT INTO posts (slug, headline, section, image, dek, body, published, date, editorial_status, submitted_by, reviewed_by, reviewed_at)
             SELECT $1,$2,$3,$4,$5,$6::jsonb,$7,COALESCE($8::date,CURRENT_DATE),$9,$10,$11,CASE WHEN $9='published' THEN now() ELSE NULL END
             WHERE $12::text IS NULL ON CONFLICT (slug) DO NOTHING
             RETURNING date, updated_at::text AS version
           ) SELECT * FROM updated UNION ALL SELECT * FROM inserted`,
          [slug, data.headline, data.section || 'News', data.image || '', data.dek || '', JSON.stringify(body), published, data.date || null, workflow, submittedBy, published ? actor : '', data.expectedVersion, superAdmin]
        );
        if (!saved.length) return NextResponse.json({error:'story_conflict'}, {status:409});
        invalidate('blog-published-posts');invalidate('blog-published-post-summaries');invalidate('site-posts');
        revalidatePath('/news');revalidatePath(`/news/${slug}`);
        revalidatePath('/feed.xml');revalidatePath('/news-sitemap.xml');
        revalidatePath('/sitemap.xml');revalidateTag('sitemap',{expire:0});
        await q(`INSERT INTO audit_log (actor, action, detail) VALUES ($1,'save_post',$2)`, [actor, JSON.stringify({ slug, workflow })]);
        // Social automation is eligible only on FIRST publication, and only
        // while an owner has explicitly enabled the server-side automation
        // switch and completed a selected channel. Connecting credentials or
        // targets later must never backfill articles that were published while
        // automation was not ready. Future-dated stories are held for the
        // guarded Worker check once their public date arrives.
        const isoDate = (d: any) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
        const savedDate = saved[0]?.date ? isoDate(saved[0].date) : null;
        const todayIso = new Date().toISOString().slice(0, 10);
        const isFutureDated = !!savedDate && savedDate > todayIso;
        const initialPublication = published
          && !prev[0]?.social_posted_at
          && (!prev.length || prev[0].published === false);
        const automationEligible = initialPublication && contentAutomationReady();
        if (automationEligible) {
          // This is the explicit opt-in that makes a story eligible for the
          // scheduled publisher. Existing archive rows retain the DB default
          // of false and are never sent merely because a channel is connected.
          await q(`UPDATE posts SET social_automation_enabled=true WHERE slug=$1`, [slug]);
        }
        if (isFutureDated && published) {
          console.log(`[social] ${slug}: scheduled for ${savedDate}, skipping announce until then`);
        }
        if (automationEligible && !isFutureDated) {
          after(() => dispatchArticleAnnouncement(slug).catch((e) => console.log('[social] announce failed:', e?.message)));
        }
        if (initialPublication) {
          after(() => notifyPostPublished({ slug, headline: String(data.headline), section: data.section || 'News' }));
        }
        // Ping IndexNow on every save of a live (published, not future-dated)
        // article, not just first publish - the spec covers updates too, and
        // an edited headline/body is exactly what we want re-crawled. The
        // events/shop admin mutations already do the same (see admin/ops).
        if (published && !isFutureDated) {
          after(() => pingIndexNow([`/news/${slug}`, '/news', '/feed.xml', '/news-sitemap.xml']));
          // Flush the sitemap cache so the new post URL appears immediately.
          revalidatePath('/sitemap.xml');
          revalidateTag('sitemap',{expire:0});
        }
        return NextResponse.json({ ok: true, slug, version:saved[0].version });
      }
      case 'deletePost': {
        if (!data || typeof data.slug!=='string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug) || data.slug.length>70 || typeof data.expectedVersion!=='string' || data.expectedVersion.length>50) {
          return NextResponse.json({error:'story_version_required'}, {status:400});
        }
        await ensureContentWorkflowSchema();
        const actor = adminActor(req);
        const existing = await q<{ published: boolean; submitted_by: string; managed?:string; was_public:boolean;urban_news_id?:string }>(
          `SELECT published, submitted_by,to_jsonb(posts)->>'editorial_managed' AS managed,to_jsonb(posts)->>'urban_news_id' AS urban_news_id,
            (${PUBLIC_POST_PREDICATE}) AS was_public FROM posts WHERE slug=$1`, [data.slug]
        );
        if(existing[0]?.urban_news_id)return NextResponse.json({error:'use_urban_news_desk'}, {status:409});
        if(existing[0]?.managed==='true')return NextResponse.json({error:'use_editorial_calendar'}, {status:409});
        if (!existing.length) return NextResponse.json({ error: 'not_found' }, { status: 404 });
        if (!isSuperAdmin(req) && (existing[0].published || !existing[0].submitted_by || existing[0].submitted_by !== actor)) {
          return NextResponse.json({ error: 'review_required' }, { status: 403 });
        }
        const removed=await trashStory(data.slug,actor,isSuperAdmin(req),data.expectedVersion);
        if (!removed.length) return NextResponse.json({error:'story_conflict'}, {status:409});
        invalidate('blog-published-posts');invalidate('blog-published-post-summaries');invalidate('site-posts');
        revalidatePath('/news');revalidatePath(`/news/${data.slug}`);
        revalidatePath('/feed.xml');revalidatePath('/news-sitemap.xml');
        revalidatePath('/sitemap.xml');revalidateTag('sitemap',{expire:0});
        // Only previously public removals are crawl hints. Draft/future slugs
        // are private even when their published flag is set for scheduling.
        if (existing[0].was_public === true) after(() => pingIndexNow([`/news/${data.slug}`, '/news']));
        return NextResponse.json({ ok: true, recoverable:true });
      }
      case 'setting':
        if (data.key === 'whatsapp_number' &&
          (typeof data.value !== 'string' || !/^\d{10,15}$/.test(data.value))) {
          return NextResponse.json({ error: 'invalid_whatsapp_number' }, { status: 400 });
        }
        if (data.key === 'notify_email' &&
          (typeof data.value !== 'string' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.value) || data.value.length > 200)) {
          return NextResponse.json({ error: 'invalid_notify_email' }, { status: 400 });
        }
        if (String(data.key).startsWith('notify_on_') && typeof data.value !== 'boolean') {
          return NextResponse.json({ error: 'invalid_notify_toggle' }, { status: 400 });
        }
        await q(
          `INSERT INTO settings (key, value) VALUES ($1,$2)
           ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=now()`,
          [String(data.key), JSON.stringify(data.value)]
        );
        await q(`INSERT INTO audit_log (actor, action, detail) VALUES ($1,'save_setting',$2)`, [adminActor(req), JSON.stringify({ key: data.key })]);
        return NextResponse.json({ ok: true });
      case 'bookingStatus':
        if (typeof data?.id !== 'string' || !isEnquiryReference(data.id)) {
          return NextResponse.json({ error: 'invalid_booking_id' }, { status: 400 });
        }
        if (!['new', 'review', 'replied', 'confirmed', 'closed'].includes(data.status)) {
          return NextResponse.json({ error: 'invalid_booking_status' }, { status: 400 });
        }
        const updated = await q(`UPDATE bookings SET status=$2 WHERE id=$1 RETURNING id`, [data.id, data.status]);
        if (!updated.length) return NextResponse.json({ error: 'booking_not_found' }, { status: 404 });
        return NextResponse.json({ ok: true });
      case 'orderStatus': {
        // Closed state machine (lib/server/payment-status.ts). The ledger used
        // to accept any string here — "refunded" could be typed in with no
        // ledger row, no ticket revocation and no matching amount. Manual
        // moves are now limited to allowed transitions and audit-logged; money
        // movement itself still only happens in provider callbacks.
        if (!isOrderStatus(data.status)) {
          return NextResponse.json({ error: 'invalid_order_status' }, { status: 400 });
        }
        // Refunds must always write a ledger row (amount, reason, actor) via
        // lib/server/refunds.ts — never a bare status flip. The bare
        // transition is rejected here so "refunded" cannot exist without money
        // truth behind it.
        if (data.status === 'refunded' || data.status === 'partially_refunded') {
          if(!rateLimit('refund-record:'+clientIp(req),20,60000))return NextResponse.json({error:'too_many_requests'},{status:429});
          if(!exactKeys(data,['id','status','refundAmount','refundReason','requestId','externalReference','externalConfirmed','ticketCodes']))return NextResponse.json({error:'unexpected_refund_fields'},{status:400});
          const { recordRefund } = await import('@/lib/server/refunds');
          try {
            const out = await recordRefund({
              orderId: data.id,
              amountKes: data.refundAmount,
              reason: data.refundReason,
              actor: adminActor(req),
              requestId:data.requestId,externalReference:data.externalReference,externalConfirmed:data.externalConfirmed,ticketCodes:data.ticketCodes,
            });
            return NextResponse.json({ ok: true,...out });
          } catch (e: any) {
            const msg = String(e?.message || 'refund_failed');
            const known=/^(invalid_|refund_|external_|ticket_|legacy_|mixed_|order_not_)/.test(msg);
            const status = msg === 'order_not_found' ? 404 : ['order_not_refundable','refund_request_conflict'].includes(msg) ? 409 : known?400:503;
            return NextResponse.json({ error: known?msg:'refund_record_unconfirmed' }, { status });
          }
        }
        const cur = await q<{ status: string }>(`SELECT status FROM orders WHERE id=$1`, [data.id]);
        if (!cur.length) return NextResponse.json({ error: 'not_found' }, { status: 404 });
        if (!canAdminSetOrderStatus(cur[0].status, data.status)) {
          return NextResponse.json({ error: 'illegal_order_transition' }, { status: 409 });
        }
        if (cur[0].status === data.status) return NextResponse.json({ ok: true });
        if (data.expectedStatus !== cur[0].status) return NextResponse.json({error:'order_status_changed'}, {status:409});
        const changed = await q<{id:string}>(
          `WITH changed AS (
             UPDATE orders SET status=$2 WHERE id=$1 AND status=$3 AND COALESCE(to_jsonb(orders)->>'ticket_fulfillment_status','')<>'refund_review' RETURNING id
           ), audited AS (
             INSERT INTO audit_log (actor, action, detail)
             SELECT 'admin','order_status',$4 FROM changed RETURNING id
           ) SELECT id FROM changed`,
          [data.id, data.status, cur[0].status, JSON.stringify({id:data.id,from:cur[0].status,to:data.status,by:adminActor(req)})],
        );
        if (!changed.length) return NextResponse.json({error:'order_status_changed'}, {status:409});
        return NextResponse.json({ ok: true });
      }
      case 'submissionStatus': {
        const id = Number(data?.id);
        if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: 'invalid_submission_id' }, { status: 400 });
        if (!['new', 'approved', 'rejected'].includes(data?.status)) return NextResponse.json({ error: 'invalid_submission_status' }, { status: 400 });
        const changed = await q(`UPDATE submissions SET status=$2 WHERE id=$1 RETURNING id`, [id, data.status]);
        if (!changed.length) return NextResponse.json({ error: 'not_found' }, { status: 404 });
        await q(`INSERT INTO audit_log (actor, action, detail) VALUES ($1,'submission_status',$2)`, [adminActor(req), JSON.stringify({ id, status: data.status })]);
        return NextResponse.json({ ok: true });
      }
      case 'suppressSubscriber': {
        // Handles emailed "STOP"/removal requests: removes the subscriber row,
        // records the opt-out and blocks every later broadcast to the address.
        const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
        if (!email || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
        await unsubscribeMarketing(email, 'admin');
        await q(`INSERT INTO audit_log (actor, action, detail) VALUES ($1,'subscriber_suppressed',$2)`, [adminActor(req), JSON.stringify({ email })]);
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: 'unknown_kind' }, { status: 400 });
    }
  } catch (e: any) {
    return NextResponse.json({ error: String(e.message).slice(0, 200) }, { status: 500 });
  }
}
