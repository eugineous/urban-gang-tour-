import {tourGateStatuses,marketplaceGateStatuses} from '@/lib/shared/gate-events';
import { NextResponse, after } from 'next/server';
import { createHash } from 'node:crypto';
import { adminActor, signedAdminSessionId, hasPerm, verifyAdminSession } from '@/lib/server/session';
import { requireOrigin } from '@/lib/server/origin';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { codeAuthentic, getTicket, getEventName, getEventMeta,ensureTicketSchema } from '@/lib/server/tickets';
import { q, hasDb } from '@/lib/server/db';
import { notifyTicketScan } from '@/lib/server/notify';
import { readJsonObject } from '@/lib/server/json-body';
import { alreadyScannedMessage } from '@/lib/server/ticket-entitlement';

// Gate check-in. Roles: any admin session (super_admin or crew_admin) that
// carries the 'gate_scanner' perm - the /admin/gate scanner runs on the same
// ugt_admin session as the Control Room, but a crew_admin must be explicitly
// granted gate_scanner to use it (super_admin always has it, as with every
// module). See app/admin/gate/GateApp.tsx and CLAUDE.md's gate-scanner
// design note for why this stays on the admin session rather than a
// separate lightweight credential. Atomically flips used_at exactly once
// per code and audit-logs every scan (valid, used and invalid alike).
// POST {code, eventId?, eventKind?} -> { result: 'valid'|'used'|'invalid', ticket?, usedAt?, reason?, message? }
// A repeat scan ('used') also carries message: 'Already scanned at HH:MM EAT, D Mon YYYY'.
// A ticket for a cancelled/completed/archived (or rejected marketplace) event
// is never admitted. When the scanner names the event it is working
// ({eventKind:'tour'|'marketplace', eventId}), a ticket for any other event is
// reported as wrong_event and is never burned.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// These lists are application constants. No request value is interpolated.
// Repeat the event check inside the atomic write, even for legacy scans
// that supply a code only. Missing events need staff review.
const TOUR_OPEN = tourGateStatuses.map(status=>"'"+status+"'").join(',');
const MARKETPLACE_OPEN = marketplaceGateStatuses.map(status=>"'"+status+"'").join(',');
const OPEN_TOUR_SQL = `tickets.marketplace_event_id IS NULL
  AND EXISTS (SELECT 1 FROM tour_events e WHERE e.id=tickets.event_id AND e.status IN (${TOUR_OPEN}))`;
const OPEN_MARKETPLACE_SQL = `tickets.marketplace_event_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM marketplace_events m WHERE m.id=tickets.marketplace_event_id AND m.status IN (${MARKETPLACE_OPEN}))`;
type EventRef = { kind: 'tour' | 'marketplace'; id: string };

async function selectedEventOpen(ev: EventRef): Promise<boolean> {
  const rows = ev.kind === 'marketplace'
    ? await q(`SELECT 1 FROM marketplace_events WHERE id=$1 AND status IN (${MARKETPLACE_OPEN})`, [ev.id])
    : await q(`SELECT 1 FROM tour_events WHERE id=$1 AND status IN (${TOUR_OPEN})`, [ev.id]);
  return rows.length > 0;
}
function sameEvent(t: { event_id: string; marketplace_event_id?: string | null }, ev: EventRef): boolean {
  return ev.kind === 'marketplace' ? t.marketplace_event_id === ev.id : !t.marketplace_event_id && t.event_id === ev.id;
}

async function ticketPayload(t: { event_id: string; tier_name: string; holder: string; position: number; of_count: number; marketplace_event_id?: string | null }) {
  const [event, meta] = await Promise.all([getEventName(t.event_id, t.marketplace_event_id), getEventMeta(t.event_id, t.marketplace_event_id)]);
  return {
    event,
    eventDate: meta ? `${meta.date} ${meta.time}` : '',
    tier: t.tier_name,
    holder: t.holder || '',
    position: t.position,
    ofCount: t.of_count,
  };
}

export async function POST(req: Request) {
  const response=await checkTicket(req);
  response.headers.set('Cache-Control','private, no-store');
  return response;
}

async function checkTicket(req: Request) {
  if (!(await verifyAdminSession(req))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!hasPerm(req, 'gate_scanner')) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (!requireOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  // Authentication and current gate permission come first. Separate signed
  // scanner sessions on venue Wi-Fi must not share one 120-scan allowance.
  // Neither a device cookie nor a caller-supplied actor can buy a new bucket.
  const scanner = signedAdminSessionId(req) || adminActor(req);
  const scannerKey = createHash('sha256').update('ugt-gate-session:' + scanner).digest('hex');
  if (!rateLimit('gate-session:' + scannerKey, 120, 60_000) ||
      !rateLimit('gate-network:' + clientIp(req), 4_800, 60_000)) {
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  }
  if (!hasDb()) return NextResponse.json({ error: 'db_not_configured' }, { status: 503 });

  const parsed = await readJsonObject(req, 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status, headers: { 'Cache-Control': 'no-store' } });
  const body = parsed.value;
  for (const k of Object.keys(body || {})) {
    if (k !== 'code' && k !== 'eventId' && k !== 'eventKind') return NextResponse.json({ error: `unexpected_field:${k}` }, { status: 400 });
  }
  const code = String(body?.code || '').trim().toUpperCase().slice(0, 40);
  let selected: EventRef | null = null;
  if (body.eventId !== undefined || body.eventKind !== undefined) {
    const id = body.eventId, kind = body.eventKind;
    if ((kind !== 'tour' && kind !== 'marketplace') || typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || (kind === 'marketplace') !== id.startsWith('mkt-')) {
      return NextResponse.json({ error: 'invalid_event' }, { status: 400 });
    }
    selected = { kind, id };
  }

  const audit = async (result: string, extra: Record<string, unknown> = {}) => {
    try {
      await q(`INSERT INTO audit_log (actor, action, detail) VALUES ('gate','ticket_scan',$1)`, [
        JSON.stringify({ ticketHash: createHash('sha256').update(code).digest('hex'), scannerKey, result, ...(selected ? { event: selected } : {}), ...extra }),
      ]);
    } catch { /* audit must never break the gate */ }
  };

  // Offline-verifiable format + HMAC tag - forged codes stop here.
  if (!codeAuthentic(code)) {
    await audit('invalid', { reason: 'bad_code' });
    return NextResponse.json({ result: 'invalid', reason: 'bad_code' });
  }

  try {
    await ensureTicketSchema();
    if (selected && !(await selectedEventOpen(selected))) {
      await audit('invalid', { reason: 'event_not_open' });
      return NextResponse.json({ result: 'invalid', reason: 'event_not_open' });
    }
    // Use the lookup only to choose a query. The update independently
    // checks the ticket kind, event status and payment in the same statement.
    const marketplace = selected ? selected.kind === 'marketplace' : (await getTicket(code))?.marketplace_event_id != null;
    // Atomic single-use flip: only succeeds while unused, the order is paid,
    // the ticket's event is still open and (when named) is the scanned event.
    const rows = await q(
      `UPDATE tickets SET used_at=now(), used_by='gate'
        WHERE code=$1 AND used_at IS NULL AND voided_at IS NULL
          AND EXISTS (SELECT 1 FROM orders o WHERE o.id=tickets.order_id AND COALESCE(to_jsonb(o)->>'ticket_fulfillment_status','')<>'refund_review' AND (o.status IN ('paid','fulfilled') OR (o.status='partially_refunded' AND to_jsonb(o)->>'ticket_refund_policy'='allocated')))
          AND ${marketplace ? OPEN_MARKETPLACE_SQL : OPEN_TOUR_SQL}
          AND ($2::text IS NULL OR ($3::text='marketplace' AND tickets.marketplace_event_id=$2) OR ($3::text='tour' AND tickets.marketplace_event_id IS NULL AND tickets.event_id=$2))
        RETURNING *`,
      [code, selected?.id ?? null, selected?.kind ?? null]
    );
    if (rows.length) {
      const t = rows[0];
      await audit('valid', { order_id: t.order_id });
      const payload = await ticketPayload(t);
      after(() => notifyTicketScan({ code, event: payload.event, holder: payload.holder }));
      return NextResponse.json({ result: 'valid', ticket: payload, usedAt: t.used_at });
    }

    // Distinguish already-used / unpaid / unknown.
    const t = await getTicket(code);
    if (!t) {
      await audit('invalid', { reason: 'not_found' });
      return NextResponse.json({ result: 'invalid', reason: 'not_found' });
    }
    if (t.voided_at) {
      await audit('invalid', { reason: 'ticket_voided', order_id: t.order_id });
      return NextResponse.json({ result: 'invalid', reason: 'ticket_voided' });
    }
    if (selected && !sameEvent(t, selected)) {
      await audit('invalid', { reason: 'wrong_event', order_id: t.order_id });
      return NextResponse.json({ result: 'invalid', reason: 'wrong_event' });
    }
    if (!(await selectedEventOpen(t.marketplace_event_id ? {kind:'marketplace',id:t.marketplace_event_id} : {kind:'tour',id:t.event_id}))) {
      await audit('invalid', { reason: 'event_not_open', order_id: t.order_id });
      return NextResponse.json({ result: 'invalid', reason: 'event_not_open' });
    }
    if (t.ticket_fulfillment_status==='refund_review') {
      await audit('invalid', {reason:'ticket_review',order_id:t.order_id});
      return NextResponse.json({result:'invalid',reason:'ticket_review'});
    }
    if (t.used_at) {
      await audit('used', { order_id: t.order_id, used_at: t.used_at });
      return NextResponse.json({ result: 'used', ticket: await ticketPayload(t), usedAt: t.used_at, message: alreadyScannedMessage(t.used_at) });
    }
    await audit('invalid', { reason: 'order_not_paid', order_id: t.order_id });
    return NextResponse.json({ result: 'invalid', reason: 'order_not_paid' });
  } catch (error) {
    if ((error as {code?:string} | null)?.code === 'PUG01') {
      return NextResponse.json({ error: 'venue_authority_active' }, { status: 503 });
    }
    console.error('[ticket-verify] verification unavailable');
    return NextResponse.json({ error: 'verify_failed' }, { status: 500 });
  }
}
