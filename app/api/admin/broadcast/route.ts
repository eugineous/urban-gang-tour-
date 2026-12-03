import { NextResponse, after } from 'next/server';
import { createHash } from 'node:crypto';
import { q, qSchema, hasDb } from '@/lib/server/db';
import { adminActor, isSuperAdmin, verifyAdminSession } from '@/lib/server/session';
import { requireOrigin } from '@/lib/server/origin';
import {marketingRecipients,siteUrl,unsubscribeConfigured,unsubscribeQuery} from '@/lib/server/marketing-preferences';
import {PREFERRED_SOURCE_LABEL,PREFERRED_SOURCE_URL} from '@/lib/shared/preferred-source';
import {EVENT_INTERESTS} from '@/lib/server/engagement';
import {readJsonObject} from '@/lib/server/json-body';

// POST /api/admin/broadcast  {subject, body, confirmation:'send_newsletter', interest?}
// Owner-only, because a newsletter is a permanent external delivery to every
// subscriber. Comms staff can draft copy and export the list, but a forged
// request must not send a full audience broadcast.
// Durable and idempotent: the first request snapshots the recipients into
// numbered batches; each batch goes to Resend's batch endpoint with a stable
// Idempotency-Key, one message per recipient carrying its own signed
// unsubscribe link and RFC 8058 List-Unsubscribe headers. Sending continues
// after the response, and re-sending the same subject/body/interest within 20h
// resumes the same broadcast (only unsent batches go out) instead of mailing
// the list twice.
// Contract: 200 {ok,id,sent,total,pending,failed,resumed} | 400 invalid | 401 not admin
// | 403 forbidden/bad origin | 409 broadcast_expired | 413 body too large | 503 email/db not configured
export const dynamic = 'force-dynamic';
const BATCH = 100;
const INLINE_MS = 9_000; // answers inside the Control Room's 12s request timeout
const FETCH_MS = 6_000;
const DRAIN_MS = 25_000;
const WINDOW_MS = 20 * 3_600_000; // resume/drain window, inside Resend's 24h idempotency window

let schemaReady: Promise<void> | undefined;
function ensureBroadcastSchema() {
  if (!schemaReady) schemaReady = qSchema([
    `CREATE TABLE IF NOT EXISTS newsletter_broadcasts (id TEXT PRIMARY KEY, content_hash TEXT NOT NULL, actor TEXT, subject TEXT NOT NULL, body TEXT NOT NULL, interest TEXT, total INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE INDEX IF NOT EXISTS newsletter_broadcasts_hash ON newsletter_broadcasts(content_hash, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS newsletter_broadcast_batches (broadcast_id TEXT NOT NULL REFERENCES newsletter_broadcasts(id), batch_index INT NOT NULL, emails JSONB NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INT NOT NULL DEFAULT 0, next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(), lease_until TIMESTAMPTZ, last_error TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(broadcast_id, batch_index))`,
  ]).catch((error) => { schemaReady = undefined; throw error; });
  return schemaReady;
}

type Broadcast = { id: string; subject: string; body: string; total: number };
function message(from: string, subject: string, body: string, email: string) {
  const unsubscribe = `${siteUrl()}/api/unsubscribe?${unsubscribeQuery(email)}`;
  return {
    from, to: [email], subject,
    text: `${body}\n\n—\nUrban Gang Tour · urbangangtour.co.ke\n${PREFERRED_SOURCE_LABEL}: ${PREFERRED_SOURCE_URL}\nUnsubscribe: ${unsubscribe}`,
    headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// Claim one due batch at a time (SKIP LOCKED + lease), so a concurrent resume
// and the after() drain never send the same batch together. Resend's 24h
// idempotency window covers an ambiguous timeout; the 20h cut-off stays inside it.
async function drain(b: Broadcast, budgetMs: number) {
  const from = process.env.BOOKINGS_FROM || 'news@urbangangtour.co.ke';
  const until = Date.now() + budgetMs;
  while (Date.now() + FETCH_MS <= until) {
    const claimed = await q<{ batch_index: number; emails: string[]; attempts: number }>(
      `UPDATE newsletter_broadcast_batches b SET status='sending', attempts=b.attempts+1, lease_until=now()+interval '2 minutes', updated_at=now()
       WHERE (b.broadcast_id, b.batch_index) = (SELECT c.broadcast_id, c.batch_index FROM newsletter_broadcast_batches c JOIN newsletter_broadcasts n ON n.id=c.broadcast_id
         WHERE c.broadcast_id=$1 AND n.created_at>now()-interval '20 hours' AND c.attempts<8
           AND ((c.status='pending' AND c.next_attempt_at<=now()) OR (c.status='sending' AND c.lease_until<now()))
         ORDER BY c.batch_index LIMIT 1 FOR UPDATE OF c SKIP LOCKED)
       RETURNING b.batch_index, b.emails, b.attempts`, [b.id]);
    const batch = claimed[0];
    if (!batch) return;
    let status = 'sent', error: string | null = null;
    try {
      const r = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `newsletter-${b.id}-${batch.batch_index}` },
        body: JSON.stringify(batch.emails.map((email) => message(from, b.subject, b.body, email))),
        signal: AbortSignal.timeout(FETCH_MS),
      });
      if (!r.ok) { error = `provider_http_${r.status}`; status = r.status === 408 || r.status === 429 || r.status >= 500 ? 'pending' : 'failed'; }
    } catch { error = 'provider_unreachable'; status = 'pending'; }
    if (status === 'pending' && batch.attempts >= 8) status = 'failed';
    const delay = Math.min(900, 30 * 2 ** Math.min(batch.attempts, 5));
    await q(`UPDATE newsletter_broadcast_batches SET status=$3, last_error=$4, lease_until=NULL, next_attempt_at=now()+($5*interval '1 second'), updated_at=now() WHERE broadcast_id=$1 AND batch_index=$2`,
      [b.id, batch.batch_index, status, error, delay]);
  }
}

async function progress(id: string) {
  // Close out what can no longer send: past the 20h window, or out of attempts with no live lease.
  // Without this they read as 'pending' forever and every identical re-post schedules a no-op drain.
  await q(`UPDATE newsletter_broadcast_batches b SET status='failed', last_error=COALESCE(b.last_error,'expired'), lease_until=NULL, updated_at=now() FROM newsletter_broadcasts n
     WHERE n.id=b.broadcast_id AND b.broadcast_id=$1 AND (b.status='pending' OR (b.status='sending' AND b.lease_until<now()))
       AND (n.created_at<=now()-interval '20 hours' OR b.attempts>=8)`, [id]);
  const rows = await q<{ status: string; n: string | number }>(`SELECT status, COALESCE(SUM(jsonb_array_length(emails)),0) AS n FROM newsletter_broadcast_batches WHERE broadcast_id=$1 GROUP BY status`, [id]);
  const count = (s: string[]) => rows.filter((r) => s.includes(r.status)).reduce((sum, r) => sum + Number(r.n || 0), 0);
  return { sent: count(['sent']), pending: count(['pending', 'sending']), failed: count(['failed']) };
}

export async function POST(req: Request) {
  if (!(await verifyAdminSession(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!isSuperAdmin(req)) return NextResponse.json({ error: 'owner_approval_required' }, { status: 403 });
  if (!requireOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  const parsed = await readJsonObject(req, 96 * 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error === 'body_too_large' ? parsed.error : 'invalid_request' }, { status: parsed.status });
  const payload = parsed.value;
  if (Object.keys(payload).some(k=>!['subject','body','confirmation','interest'].includes(k))) return NextResponse.json({error:'invalid_request'},{status:400});
  const { subject, body, confirmation, interest } = payload as Record<string, any>;
  if (interest !== undefined && !EVENT_INTERESTS.includes(interest)) return NextResponse.json({error:'invalid_interest'},{status:400});
  if (confirmation !== 'send_newsletter') return NextResponse.json({ error: 'confirmation_required' }, { status: 400 });
  if (typeof subject !== 'string' || subject.length < 2 || subject.length > 200) return NextResponse.json({ error: 'invalid_subject' }, { status: 400 });
  if (typeof body !== 'string' || body.length < 2 || body.length > 20000) return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
  if (!hasDb()) return NextResponse.json({ error: 'db_not_configured' }, { status: 503 });
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json({ error: 'email_not_configured', hint: 'Configure the Cloudflare Worker email provider, or use the CSV export.' }, { status: 503 });
  }
  if (!unsubscribeConfigured()) return NextResponse.json({ error: 'unsubscribe_not_configured' }, { status: 503 });
  await ensureBroadcastSchema();
  const contentHash = createHash('sha256').update(`${subject}\0${body}\0${interest || ''}`).digest('hex');
  let rows = await q<Broadcast>(`SELECT id, subject, body, total FROM newsletter_broadcasts WHERE content_hash=$1 AND created_at>now()-interval '20 hours' ORDER BY created_at DESC LIMIT 1`, [contentHash]);
  const resumed = rows.length > 0;
  if (!resumed) {
    const emails = [...new Set((await marketingRecipients(interest || null)).map((s) => String(s.email || '').trim().toLowerCase()).filter(Boolean))].sort();
    const batches = [];
    for (let i = 0; i < emails.length; i += BATCH) batches.push({ i: i / BATCH, e: emails.slice(i, i + BATCH) });
    // One id per content per 20h bucket: a double click racing this insert lands on the same row, and
    // any older row sharing the id is necessarily still inside the resume window (an expired one cannot
    // collide, so an identical re-send a day later starts a fresh broadcast instead of a silent no-op).
    const id = `nl-${contentHash.slice(0, 32)}-${Math.floor(Date.now() / WINDOW_MS)}`;
    const created = await q<{ id: string }>(
      `WITH nb AS (INSERT INTO newsletter_broadcasts (id, content_hash, actor, subject, body, interest, total) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING RETURNING id),
       nbatch AS (INSERT INTO newsletter_broadcast_batches (broadcast_id, batch_index, emails) SELECT nb.id, (x->>'i')::int, x->'e' FROM nb, jsonb_array_elements($8::jsonb) x RETURNING batch_index)
       SELECT id FROM nb`,
      [id, contentHash, adminActor(req), subject, body, interest || null, emails.length, JSON.stringify(batches)]);
    if (created.length) {
      try {
        await q(`INSERT INTO audit_log (actor, action, detail) VALUES ($1,'newsletter_broadcast',$2)`, [
          adminActor(req),
          JSON.stringify({ id, total: emails.length, batches: batches.length, subject_length: subject.length, body_length: body.length, interest: interest || null }),
        ]);
      } catch { /* The durable broadcast row is the delivery record; audit failure must not block it. */ }
    }
    rows = await q<Broadcast>(`SELECT id, subject, body, total FROM newsletter_broadcasts WHERE id=$1 AND created_at>now()-interval '20 hours'`, [id]);
    // Clock skew between app and DB at a bucket edge: never report an expired row as sent.
    if (!rows.length) return NextResponse.json({ error: 'broadcast_expired', hint: 'Send again in a moment to start a new broadcast.' }, { status: 409 });
  }
  const broadcast = rows[0];
  if (!broadcast) return NextResponse.json({ error: 'broadcast_unavailable' }, { status: 503 });
  await drain(broadcast, INLINE_MS);
  const state = await progress(broadcast.id);
  if (state.pending) after(() => drain(broadcast, DRAIN_MS).catch(() => { /* Remaining batches resume on the next identical request. */ }));
  return NextResponse.json({ ok: true, id: broadcast.id, ...state, total: Number(broadcast.total) || 0, resumed });
}
