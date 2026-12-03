// Ticket inventory: remaining = capacity - sold - unexpired holds.
// Counters stored on a row will drift under concurrent checkout; this file
// is the authoritative calculation. Capacity is OPTIONAL. A missing capacity
// means inventory is not tracked for that tier — we do not invent a number.

import { q, qSchema,db, hasDb } from './db';
import { createHash, randomUUID } from 'node:crypto';
import {ensureMpesaAttemptSchema} from './mpesa-attempts';
import {ensurePaystackAttemptSchema} from './paystack-attempts';
import {isEventSellable} from './event-lifecycle';
import type {PoolClient} from '@neondatabase/serverless';

export const RESERVATION_TTL_MS = 15 * 60_000;
/** Pre-payment cart hold lifetime. Owner default pending confirmation (Release 4). */
export const CART_HOLD_TTL_MS = 10 * 60_000;
/** Hard cap on tickets in one order/cart, across tiers. Owner default pending confirmation. */
export const MAX_TICKETS_PER_ORDER = 10;
/** Cart holds live in ticket_reservations with order_id = CART_HOLD_PREFIX + owner scope hash.
 * Order ids are 'ORD-...', so a cart row never joins an order. */
export const CART_HOLD_PREFIX = 'CART-';
/** One cart-hold clock per (session, event): a release and re-add inside this
 * window keeps the FIRST expiry instead of starting a fresh 10 minutes, and a
 * lapsed hold cannot be renewed until the window has passed. */
export const CART_HOLD_WINDOW_MS = 30 * 60_000;
/** Most tickets one network (hashed CF-Connecting-IP) may hold at once for one
 * event, across every guest session. Owner default pending confirmation. A
 * buyer past it gets 409 hold_limit_reached and can still pay without a hold. */
export const CART_HOLD_NETWORK_CAP = 40;
/** Hold writers wait at most this long for the per-event hold lock or the
 * event row, so hold traffic cannot queue Paystack claim/settlement for long. */
export const CART_HOLD_LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout='1s'";
/** SQL predicate: cart-hold row `alias` still occupies stock. It is unexpired
 * (lazy release on read: no sweep is needed for correctness) and has not been
 * superseded by a Paystack order of the same owner that holds or consumed the
 * same tier since the hold started. `exclude` (a bind parameter) names the order
 * whose own owner's cart hold must not block that order's claim. The owner link
 * is the Paystack attempt scope hash, so no Paystack file has to change. */
export function cartHoldActiveSql(alias:string,exclude?:string):string{
 return `${alias}.status='held' AND ${alias}.order_id LIKE '${CART_HOLD_PREFIX}%' AND ${alias}.expires_at>now()
   AND NOT EXISTS(SELECT 1 FROM paystack_checkout_attempts p WHERE p.scope_hash=substr(${alias}.order_id,${CART_HOLD_PREFIX.length+1})
    AND (${exclude?`p.order_id=${exclude} OR `:''}EXISTS(SELECT 1 FROM ticket_reservations x WHERE x.order_id=p.order_id AND x.event_id=${alias}.event_id
     AND x.tier_index=${alias}.tier_index AND x.status IN ('held','consumed') AND x.created_at>=${alias}.created_at)))`;
}
let inventorySchema:Promise<void>|undefined;
export function ensureTicketInventorySchema(){
 if(!inventorySchema)inventorySchema=(async()=>{
  await qSchema(`CREATE TABLE IF NOT EXISTS ticket_reservations(id TEXT PRIMARY KEY,event_id TEXT NOT NULL,tier_index INT NOT NULL,qty INT NOT NULL,order_id TEXT NOT NULL,status TEXT DEFAULT 'held',expires_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
   CREATE INDEX IF NOT EXISTS idx_ticket_reservations_event ON ticket_reservations(event_id,tier_index,status,expires_at);
   CREATE INDEX IF NOT EXISTS idx_ticket_reservations_order ON ticket_reservations(order_id);
   ALTER TABLE ticket_reservations ADD COLUMN IF NOT EXISTS holder_net TEXT;
   CREATE INDEX IF NOT EXISTS idx_ticket_reservations_cart_net ON ticket_reservations(event_id,holder_net) WHERE status='held' AND holder_net IS NOT NULL;
   ALTER TABLE tickets ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;
   CREATE INDEX IF NOT EXISTS idx_orders_ticket_items ON orders USING gin(items jsonb_path_ops) WHERE status IN ('paid','fulfilled','partially_refunded');`);
  await ensureMpesaAttemptSchema();
  await ensurePaystackAttemptSchema();
 })().catch(error=>{inventorySchema=undefined;throw error});
 return inventorySchema;
}
// A paid order occupies capacity even before its asynchronous ticket mint.
// Both aggregates share ONE MVCC snapshot, so a concurrent settlement cannot
// fall between a sold query and a hold query and temporarily disappear.
// `reserved` = order holds + active pre-payment cart holds (see cartHoldActiveSql).
function capacityCountsSql(cartHolds:boolean):string{return `SELECT
 (SELECT COALESCE(SUM(CASE WHEN EXISTS(SELECT 1 FROM tickets t WHERE t.order_id=o.id AND t.event_id=$1 AND t.tier_name=$3)
  THEN (SELECT COUNT(*) FROM tickets t WHERE t.order_id=o.id AND t.event_id=$1 AND t.tier_name=$3 AND t.voided_at IS NULL)
  ELSE (SELECT COALESCE(SUM((line->>'qty')::int),0) FROM jsonb_array_elements(o.items) line WHERE line->>'id'=$5) END),0)::text
  FROM orders o WHERE o.status IN ('paid','fulfilled','partially_refunded') AND COALESCE(to_jsonb(o)->>'ticket_fulfillment_status','')<>'refund_review' AND o.items @> jsonb_build_array(jsonb_build_object('id',$5::text))) AS sold,
 ((SELECT COALESCE(SUM(r.qty),0) FROM ticket_reservations r JOIN orders o ON o.id=r.order_id
  WHERE r.event_id=$1 AND r.tier_index=$2 AND r.order_id<>$4 AND r.status='held'
   AND (o.status IN ('pending','unknown','reconciling','created','initiated') OR o.status IN ('failed','declined','timed_out') AND EXISTS(SELECT 1 FROM paystack_checkout_attempts p WHERE p.order_id=o.id AND p.state IN ('initiating','ready','unknown')))
   AND (r.expires_at>now() OR o.status IN ('unknown','reconciling') OR o.mpesa_ref IS NOT NULL
    OR EXISTS(SELECT 1 FROM paystack_checkout_attempts p WHERE p.order_id=o.id AND p.state IN ('initiating','ready','unknown'))
    OR NOT (EXISTS(SELECT 1 FROM mpesa_checkout_attempts a WHERE a.order_id=o.id AND a.state='prepared') OR EXISTS(SELECT 1 FROM paystack_checkout_attempts p WHERE p.order_id=o.id AND p.state='prepared'))))
  ${cartHolds?`+(SELECT COALESCE(SUM(h.qty),0) FROM ticket_reservations h WHERE h.event_id=$1 AND h.tier_index=$2 AND ${cartHoldActiveSql('h','$4')})`:''})::text AS reserved`}
export const CAPACITY_COUNTS_SQL=capacityCountsSql(true);
/** Settlement of money already received. Other buyers' unpaid cart holds are
 * soft reservations: they never push a paid order into refund_review. Sales and
 * order holds count exactly as they did before Release 4. */
export const CAPACITY_COUNTS_PAID_SQL=capacityCountsSql(false);
export async function ticketCapacity(eventId:string,tierIndex:number,tierName:string){
 // Public availability reads must never acquire schema locks or run migrations.
 // Authorized reservation/mutation paths bootstrap separately. Missing schema
 // rejects this read, so the truth resolver cannot advertise invented seats.
 const rows=await q<{sold:string;reserved:string}>(CAPACITY_COUNTS_SQL,[eventId,tierIndex,tierName,'','ticket:'+eventId+':'+tierIndex]);
 return {sold:Number(rows[0]?.sold||0),reserved:Number(rows[0]?.reserved||0)};
}

export type TierInventory = {
  name: string;
  price: number;
  capacity: number | null;
  per_order_min: number;
  per_order_max: number;
};

export function parseTierInventory(raw: unknown): TierInventory[] {
  const arr = typeof raw === 'string' ? safeJson(raw) : raw;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((t) => {
      if (!t || typeof t !== 'object') return null;
      const name = String((t as { name?: unknown }).name || '').trim();
      const price = Math.round(Number((t as { price?: unknown }).price));
      if (!name || !Number.isSafeInteger(price) || price < 0) return null;
      const capRaw = (t as { capacity?: unknown }).capacity;
      const capacity =
        capRaw === null || capRaw === undefined || capRaw === ''
          ? null
          : Number.isSafeInteger(Number(capRaw)) && Number(capRaw) >= 0
            ? Number(capRaw)
            : null;
      // Every tier limit sits inside the per-order cap (Release 4: 10, was 20).
      const min = Math.min(MAX_TICKETS_PER_ORDER, Math.max(1, Math.round(Number((t as { per_order_min?: unknown }).per_order_min) || 1)));
      const max = Math.max(min, Math.round(Number((t as { per_order_max?: unknown }).per_order_max) || MAX_TICKETS_PER_ORDER));
      return { name, price, capacity, per_order_min: min, per_order_max: Math.min(max, MAX_TICKETS_PER_ORDER) };
    })
    .filter((t): t is TierInventory => !!t);
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export function remainingCapacity(opts: {
  capacity: number | null;
  sold: number;
  reserved: number;
}): number | null {
  if (opts.capacity === null) return null;
  return opts.capacity - Math.max(0, opts.sold) - Math.max(0, opts.reserved);
}

export function canSellQty(opts: {
  capacity: number | null;
  sold: number;
  reserved: number;
  qty: number;
  per_order_min: number;
  per_order_max: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!Number.isInteger(opts.qty) || opts.qty < 1) return { ok: false, reason: 'invalid_qty' };
  if (opts.qty < opts.per_order_min) return { ok: false, reason: 'below_min' };
  if (opts.qty > opts.per_order_max) return { ok: false, reason: 'above_max' };
  const remaining = remainingCapacity(opts);
  if (remaining === null) return { ok: true };
  if (remaining < opts.qty) return { ok: false, reason: remaining <= 0 ? 'sold_out' : 'insufficient_inventory' };
  return { ok: true };
}

export async function soldCount(eventId: string, tierName: string): Promise<number> {
  if (!hasDb()) return 0;
  const rows = await q<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM tickets t
       JOIN orders o ON o.id = t.order_id
      WHERE t.event_id=$1 AND t.tier_name=$2
        AND o.status IN ('paid','fulfilled')
        AND t.voided_at IS NULL`,
    [eventId, tierName],
  );
  return Number(rows[0]?.n || 0);
}

export async function reservedCount(eventId: string, tierIndex: number): Promise<number> {
  if (!hasDb()) return 0;
  const rows = await q<{ n: string }>(
    `SELECT COALESCE(SUM(qty),0)::text AS n FROM ticket_reservations
      WHERE event_id=$1 AND tier_index=$2 AND status='held' AND expires_at > now()`,
    [eventId, tierIndex],
  );
  return Number(rows[0]?.n || 0);
}

export async function assertTicketAvailable(opts: {
  eventId: string;
  tierIndex: number;
  tier: TierInventory;
  qty: number;
}): Promise<void> {
  const sold = await soldCount(opts.eventId, opts.tier.name);
  const reserved = await reservedCount(opts.eventId, opts.tierIndex);
  const check = canSellQty({
    capacity: opts.tier.capacity,
    sold,
    reserved,
    qty: opts.qty,
    per_order_min: opts.tier.per_order_min,
    per_order_max: opts.tier.per_order_max,
  });
  if (!check.ok) throw new Error(check.reason);
}

export async function holdTickets(opts: {
  eventId: string;
  tierIndex: number;
  qty: number;
  orderId: string;
}): Promise<string | null> {
  if(!hasDb())throw Error('db_not_configured');
  await ensureTicketInventorySchema();const pool=db();if(!pool)throw Error('db_not_configured');
  let client:PoolClient|undefined;
  try{
   client=await pool.connect();await client.query('BEGIN');await client.query("SET LOCAL statement_timeout='5s'");
   // Event-row lock serializes tier capacity checks. The count statement runs
   // AFTER this lock, with a fresh READ COMMITTED snapshot (not a stale CTE).
   const event=await client.query('SELECT id,kind,status,event_date::text,venue,tiers,sales_start_at::text,sales_end_at::text FROM tour_events WHERE id=$1 FOR UPDATE',[opts.eventId]);
   const row=event.rows[0],tiers=parseTierInventory(row?.tiers),tier=tiers[opts.tierIndex],now=Date.now();
   if(!row||!tier||tier.capacity===null||!isEventSellable({kind:row.kind,status:row.status,tiers})||!row.venue?.trim()||!row.event_date||!Number.isFinite(Date.parse(row.event_date+'T23:59:59+03:00'))||Date.parse(row.event_date+'T23:59:59+03:00')<now||row.sales_start_at&&(!Number.isFinite(Date.parse(row.sales_start_at))||Date.parse(row.sales_start_at)>now)||row.sales_end_at&&(!Number.isFinite(Date.parse(row.sales_end_at))||Date.parse(row.sales_end_at)<=now))throw Error('event_not_sellable');
   const orders=await client.query('SELECT status,items FROM orders WHERE id=$1 FOR UPDATE',[opts.orderId]);
   const order=orders.rows[0],lines=typeof order?.items==='string'?JSON.parse(order.items):order?.items;
   if(!order||!['pending','unknown','reconciling'].includes(order.status)||!Array.isArray(lines)||lines.filter(line=>line.id==='ticket:'+opts.eventId+':'+opts.tierIndex).reduce((n,line)=>n+Number(line.qty),0)!==opts.qty)throw Error('reservation_conflict');
   const prior=await client.query('SELECT * FROM ticket_reservations WHERE order_id=$1 FOR UPDATE',[opts.orderId]);
   if(prior.rows.length>1||prior.rows.some(r=>r.event_id!==opts.eventId||Number(r.tier_index)!==opts.tierIndex||Number(r.qty)!==opts.qty||r.status==='consumed'))throw Error('reservation_conflict');
   const counts=await client.query(CAPACITY_COUNTS_SQL,[opts.eventId,opts.tierIndex,tier.name,opts.orderId,'ticket:'+opts.eventId+':'+opts.tierIndex]);
   const check=canSellQty({...tier,qty:opts.qty,sold:Number(counts.rows[0]?.sold||0),reserved:Number(counts.rows[0]?.reserved||0)});if(!check.ok)throw Error(check.reason);
   const id=prior.rows[0]?.id||'RSV-'+randomUUID().replace(/-/g,'').slice(0,16).toUpperCase();
   if(prior.rows.length)await client.query("UPDATE ticket_reservations SET status='held',expires_at=now()+interval '15 minutes' WHERE id=$1",[id]);
   else await client.query("INSERT INTO ticket_reservations(id,event_id,tier_index,qty,order_id,status,expires_at) VALUES($1,$2,$3,$4,$5,'held',now()+interval '15 minutes')",[id,opts.eventId,opts.tierIndex,opts.qty,opts.orderId]);
   await client.query('COMMIT');return id;
  }catch(error){await client?.query('ROLLBACK').catch(()=>{});throw error}
  finally{client?.release();await pool.end().catch(()=>{})}
}

/** Complimentary issuance shares the same event lock as paid holds/settlement.
 * An authorized owner may still issue an untracked complimentary tier; that
 * administrative operation never opens the finite-capacity online-sales gate. */
export async function createComplimentaryTicketOrder(input:{eventId:string;tierIndex:number;tierName:string;qty:number;orderId:string;items:unknown[];name:string;email:string;phone:string}):Promise<void>{
 if(!Number.isSafeInteger(input.qty)||input.qty<1||input.qty>20)throw Error('invalid_qty');
 await ensureTicketInventorySchema();const pool=db();if(!pool)throw Error('db_not_configured');let client:PoolClient|undefined;
 try{
  client=await pool.connect();await client.query('BEGIN');await client.query("SET LOCAL statement_timeout='5s'");
  const event=(await client.query('SELECT id,kind,tiers FROM tour_events WHERE id=$1 FOR UPDATE',[input.eventId])).rows[0];
  const tier=parseTierInventory(event?.tiers)[input.tierIndex];
  if(!event||event.kind!=='ticketed'||!tier||tier.name!==input.tierName)throw Error('event_changed');
  if(tier.capacity!==null){
   const counts=(await client.query(CAPACITY_COUNTS_SQL,[input.eventId,input.tierIndex,tier.name,input.orderId,'ticket:'+input.eventId+':'+input.tierIndex])).rows[0];
   if(Number(counts.sold)+Number(counts.reserved)+input.qty>tier.capacity)throw Error('sold_out');
  }
  await client.query("INSERT INTO orders(id,items,total,name,email,phone,status,pay_method) VALUES($1,$2::jsonb,0,$3,$4,$5,'paid','comp')",[input.orderId,JSON.stringify(input.items),input.name,input.email,input.phone]);
  await client.query('COMMIT');
 }catch(error){await client?.query('ROLLBACK').catch(()=>{});throw error}finally{client?.release();await pool.end().catch(()=>{})}
}

export async function consumeReservation(orderId: string): Promise<void> {
  if (!hasDb()) return;
  await q(
    `UPDATE ticket_reservations SET status='consumed' WHERE order_id=$1 AND status='held'`,
    [orderId],
  );
}

export async function releaseReservation(orderId: string): Promise<void> {
  if (!hasDb()) return;
  await q(
    `UPDATE ticket_reservations SET status='released' WHERE order_id=$1 AND status='held'`,
    [orderId],
  );
}

// A Paystack hold (hosted checkout issued, or initiation uncertain) is kept
// conservatively until Paystack itself reports a final non-success result.
// Only holds whose attempt has been idle past the hosted-checkout lifetime are
// candidates, so a buyer still retrying a declined card keeps their seats.
export const PAYSTACK_HOLD_FINAL_STATUSES = ['failed', 'reversed', 'abandoned'] as const;
export async function stalePaystackTicketHolds(limit = 25): Promise<{ orderId: string; reference: string }[]> {
  if (!hasDb()) throw new Error('db_not_configured');
  await ensureTicketInventorySchema();
  const rows = await q<{ id: string; paystack_ref: string }>(
    `SELECT o.id, o.paystack_ref FROM orders o JOIN paystack_checkout_attempts p ON p.order_id=o.id
      WHERE p.state IN ('ready','unknown') AND p.updated_at < now() - interval '24 hours'
        AND o.pay_method='card' AND NULLIF(o.paystack_ref,'') IS NOT NULL
        AND o.status IN ('pending','unknown','reconciling','failed','declined','timed_out')
        AND EXISTS (SELECT 1 FROM ticket_reservations r WHERE r.order_id=o.id AND r.status='held')
      ORDER BY p.updated_at ASC LIMIT $1`,
    [limit],
  ).catch(() => { throw new Error('database_unavailable'); });
  return rows.map((r) => ({ orderId: r.id, reference: r.paystack_ref }));
}
/** One statement: the attempt closes, the unpaid order fails and its hold is
 * released together, or nothing changes (e.g. a payment settled meanwhile).
 * Late money on a closed order still goes through settlement, which re-checks
 * capacity under the event lock and routes an oversell to refund_review. */
export async function closeFailedPaystackHold(orderId: string, reference: string, providerStatus: string): Promise<boolean> {
  if (!(PAYSTACK_HOLD_FINAL_STATUSES as readonly string[]).includes(providerStatus)) return false;
  const rows = await q<{ closed: number }>(
    `WITH attempt AS (
       SELECT id FROM paystack_checkout_attempts
        WHERE order_id=$1 AND state IN ('ready','unknown') AND updated_at < now() - interval '24 hours' FOR UPDATE
     ), ord AS (
       UPDATE orders SET status=$3
        WHERE id=$1 AND paystack_ref=$2 AND pay_method='card' AND EXISTS (SELECT 1 FROM attempt)
          AND status IN ('pending','unknown','reconciling','failed','declined','timed_out') RETURNING id
     ), closed AS (
       UPDATE paystack_checkout_attempts SET state='closed', updated_at=now()
        WHERE id IN (SELECT id FROM attempt) AND EXISTS (SELECT 1 FROM ord) RETURNING id
     ), released AS (
       UPDATE ticket_reservations SET status='released'
        WHERE order_id=$1 AND status='held' AND EXISTS (SELECT 1 FROM closed) RETURNING id
     ) SELECT (SELECT COUNT(*) FROM closed)::int AS closed, (SELECT COUNT(*) FROM released)::int AS released`,
    [orderId, reference, providerStatus === 'abandoned' ? 'timed_out' : 'failed'],
  );
  const closed = Number(rows[0]?.closed || 0) > 0;
  if (closed) {
    await q(`INSERT INTO audit_log (actor, action, detail) VALUES ('ticket-sweeper','paystack_hold_closed',$1)`, [
      JSON.stringify({ order_id: orderId, provider_status: providerStatus }),
    ]).catch(() => {});
  }
  return closed;
}

export async function expireStaleReservations(): Promise<number> {
  if (!hasDb()) throw new Error('db_not_configured');
  await ensureTicketInventorySchema();
  const rows = await q<{ id: string }>(
    `UPDATE ticket_reservations r SET status='expired'
      WHERE r.status='held' AND r.expires_at <= now() AND EXISTS(
       SELECT 1 FROM orders o WHERE o.id=r.order_id AND (o.status IN ('declined','timed_out','failed','refunded') AND NOT EXISTS(SELECT 1 FROM paystack_checkout_attempts p WHERE p.order_id=o.id AND p.state IN ('initiating','ready','unknown')) OR
        o.status='pending' AND o.mpesa_ref IS NULL AND (EXISTS(SELECT 1 FROM mpesa_checkout_attempts a WHERE a.order_id=o.id AND a.state='prepared') OR EXISTS(SELECT 1 FROM paystack_checkout_attempts p WHERE p.order_id=o.id AND p.state='prepared')))
      ) RETURNING r.id`,
  ).catch(() => { throw new Error('database_unavailable'); });
  return rows.length;
}

// ---------------------------------------------------------------------------
// Pre-payment cart holds (Release 4). Selecting tickets reserves stock for one
// guest checkout session for CART_HOLD_TTL_MS. Holds are rows in
// ticket_reservations (order_id = 'CART-' + owner scope hash), counted by
// CAPACITY_COUNTS_SQL while active, so every surface (event truth, Paystack
// claim, settlement, organiser edits, complimentary issue) sees them with no
// new table and no migration on a public read. Placement runs under the same
// tour_events row lock as order holds and settlement: check-then-write is
// atomic with respect to every other writer. Expiry is lazy (counts ignore an
// expired row at once) and the ticket-sweeper marks rows expired.
// Abuse limits: a hold needs an existing guest session (the route refuses
// cookie-less holds), one network may hold at most CART_HOLD_NETWORK_CAP
// tickets per event, one session keeps one clock per event for
// CART_HOLD_WINDOW_MS, hold writers serialise on a per-event advisory lock with
// a 1s lock_timeout, and paid settlement ignores other buyers' cart holds
// (CAPACITY_COUNTS_PAID_SQL).
// ---------------------------------------------------------------------------
export type CartHoldLine = { tier: number; qty: number };
export type CartHoldRequest = { eventId: string; lines: CartHoldLine[] };
export type CartHoldCode = 'invalid_hold' | 'max_10_per_order' | 'insufficient_stock' | 'below_min' | 'above_max' | 'event_not_sellable' | 'tier_not_sellable'
  | 'hold_expired' | 'hold_limit_reached' | 'holds_busy';
export class CartHoldRefusal extends Error {
  constructor(readonly code: CartHoldCode, readonly status: 400 | 409 | 503) { super(code); this.name = 'CartHoldRefusal'; }
}
export type CartHoldView = {
  holdId: string;
  eventId: string;
  /** ISO timestamp; the hold stops counting at this instant. */
  expiresAt: string;
  lines: { tier: number; name: string; qty: number; unit: number; subtotal: number }[];
  tickets: number;
  /** Server price at the time of the response, KES, inclusive. No booking fee exists in the code base. */
  total: number;
  free: boolean;
};

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
/** The owner scope of a guest checkout principal. MUST equal
 * paystackAttemptIdentity(principal, ...).scopeHash: that equality is how a
 * Paystack claim recognises (and is not blocked by) its own owner's cart hold. */
export function cartHoldScope(principal: string): string {
  if (typeof principal !== 'string' || !principal.trim() || principal.length > 256) throw new Error('invalid_hold_owner');
  return sha256('ugt:paystack-owner:v1\0' + principal);
}
/** Opaque, stable per (session, event): the same id survives reloads. */
export function cartHoldId(scope: string, eventId: string): string {
  return 'HLD-' + sha256('ugt:cart-hold:v1\0' + scope + '\0' + eventId).slice(0, 24).toUpperCase();
}
/** Opaque network key for the per-network hold cap. The raw IP is never stored. */
export function cartHoldNetwork(ip: string): string {
  return sha256('ugt:cart-hold-net:v1\0' + String(ip || 'unknown')).slice(0, 32);
}
/** The clock a new placement must reuse: the earliest expiry among this
 * owner's rows for the event whose window (first placement + CART_HOLD_WINDOW_MS)
 * has not passed. Released and expired rows count, so release + re-add cannot
 * restart the timer. null = no recent hold, a fresh clock may start. */
export function cartHoldAnchor(priorExpiresMs: number[], nowMs: number): number | null {
  const recent = priorExpiresMs.filter((ms) => Number.isFinite(ms) && ms - CART_HOLD_TTL_MS + CART_HOLD_WINDOW_MS > nowMs);
  return recent.length ? Math.min(...recent) : null;
}

/** Strict schema: {eventId, lines:[{tier, qty}]}. Unknown fields are rejected.
 * qty 0 removes a tier; an empty list releases the event's hold. */
export function parseCartHoldRequest(value: unknown): CartHoldRequest {
  const bad = () => new CartHoldRefusal('invalid_hold', 400);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad();
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some((key) => key !== 'eventId' && key !== 'lines')) throw bad();
  if (typeof v.eventId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(v.eventId) || !Array.isArray(v.lines) || v.lines.length > 20) throw bad();
  const seen = new Set<number>();
  const lines: CartHoldLine[] = [];
  let tickets = 0;
  for (const raw of v.lines as unknown[]) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad();
    const line = raw as Record<string, unknown>;
    if (Object.keys(line).some((key) => key !== 'tier' && key !== 'qty')) throw bad();
    const tier = line.tier, qty = line.qty;
    if (typeof tier !== 'number' || typeof qty !== 'number' || !Number.isSafeInteger(tier) || tier < 0 || tier > 99
      || !Number.isSafeInteger(qty) || qty < 0 || qty > 1000 || seen.has(tier)) throw bad();
    seen.add(tier);
    tickets += qty;
    if (qty > 0) lines.push({ tier, qty });
  }
  if (tickets > MAX_TICKETS_PER_ORDER) throw new CartHoldRefusal('max_10_per_order', 409);
  return { eventId: v.eventId, lines: lines.sort((a, b) => a.tier - b.tier) };
}

/** Pure decision. `counts[tier].reserved` must exclude this owner's own cart
 * hold. `anchorExpiresAtMs` is cartHoldAnchor(): a hold inside its window keeps
 * its first expiry (changing quantities, or releasing and re-adding, never
 * extends the clock); a lapsed one inside the window is refused hold_expired;
 * with no recent hold a fresh now + CART_HOLD_TTL_MS starts. Free (price 0)
 * tiers are not holdable: no checkout path can turn them into an order yet. */
export function planCartHold(input: {
  tiers: TierInventory[];
  lines: CartHoldLine[];
  counts: Record<number, { sold: number; reserved: number }>;
  nowMs: number;
  anchorExpiresAtMs: number | null;
}): { expiresAtMs: number; lines: CartHoldView['lines']; tickets: number; total: number } {
  let tickets = 0, total = 0;
  const lines: CartHoldView['lines'] = [];
  for (const line of input.lines) tickets += line.qty;
  if (tickets > MAX_TICKETS_PER_ORDER) throw new CartHoldRefusal('max_10_per_order', 409);
  if (input.anchorExpiresAtMs !== null && input.anchorExpiresAtMs <= input.nowMs) throw new CartHoldRefusal('hold_expired', 409);
  for (const line of input.lines) {
    const tier = input.tiers[line.tier];
    if (!tier || tier.capacity === null || tier.price < 1) throw new CartHoldRefusal('tier_not_sellable', 409);
    const counts = input.counts[line.tier] || { sold: 0, reserved: 0 };
    const check = canSellQty({ ...tier, qty: line.qty, sold: counts.sold, reserved: counts.reserved });
    if (!check.ok) {
      if (check.reason === 'invalid_qty') throw new CartHoldRefusal('invalid_hold', 400);
      throw new CartHoldRefusal(check.reason === 'below_min' || check.reason === 'above_max' ? check.reason : 'insufficient_stock', 409);
    }
    total += tier.price * line.qty;
    lines.push({ tier: line.tier, name: tier.name, qty: line.qty, unit: tier.price, subtotal: tier.price * line.qty });
  }
  const fresh = input.nowMs + CART_HOLD_TTL_MS;
  const expiresAtMs = input.anchorExpiresAtMs !== null ? Math.min(input.anchorExpiresAtMs, fresh) : fresh;
  return { expiresAtMs, lines, tickets, total };
}

function cartEventSellable(row: { kind?: unknown; status?: unknown; venue?: string | null; event_date?: string | null; sales_start_at?: string | null; sales_end_at?: string | null }, tiers: TierInventory[], now: number): boolean {
  const end = row.event_date ? Date.parse(row.event_date + 'T23:59:59+03:00') : NaN;
  const start = row.sales_start_at ? Date.parse(row.sales_start_at) : null;
  const close = row.sales_end_at ? Date.parse(row.sales_end_at) : null;
  return isEventSellable({ kind: row.kind, status: row.status, tiers }) && !!String(row.venue || '').trim()
    && Number.isFinite(end) && end >= now
    && (start === null || (Number.isFinite(start) && start <= now))
    && (close === null || (Number.isFinite(close) && close > now));
}

/** Serialises hold writers per event BEFORE they touch the event row, so at most
 * one hold transaction at a time competes with Paystack claim/settlement for the
 * tour_events row lock. Settlement never takes this lock. */
export const CART_HOLD_LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtext('ugt:cart-hold:'||$1))";
export const CART_HOLD_EVENT_SQL = 'SELECT id,kind,status,event_date::text,venue,tiers,sales_start_at::text,sales_end_at::text FROM tour_events WHERE id=$1 FOR UPDATE';
/** Tickets other sessions on the same network hold for this event right now. */
export const CART_HOLD_NETWORK_SQL = `SELECT COALESCE(SUM(h.qty),0)::text AS held FROM ticket_reservations h
 WHERE h.event_id=$1 AND h.holder_net=$2 AND h.order_id<>$3 AND h.status='held' AND h.order_id LIKE '${CART_HOLD_PREFIX}%' AND h.expires_at>now()`;
export const CART_HOLD_ROWS_SQL = `SELECT id,tier_index,qty,status,(extract(epoch from expires_at)*1000)::bigint::text AS expires_ms FROM ticket_reservations WHERE order_id=$1 AND event_id=$2 FOR UPDATE`;
export const CART_HOLD_RELEASE_SQL = `UPDATE ticket_reservations SET status=CASE WHEN expires_at<=now() THEN 'expired' ELSE 'released' END WHERE order_id=$1 AND event_id=$2 AND status='held'`;
// created_at restarts on every placement: only an order started after the
// buyer's latest cart change supersedes the hold.
export const CART_HOLD_UPSERT_SQL = `INSERT INTO ticket_reservations(id,event_id,tier_index,qty,order_id,status,expires_at,created_at,holder_net) VALUES($1,$2,$3,$4,$5,'held',$6::timestamptz,now(),$7)
 ON CONFLICT(id) DO UPDATE SET qty=EXCLUDED.qty,status='held',expires_at=EXCLUDED.expires_at,created_at=now(),holder_net=EXCLUDED.holder_net WHERE ticket_reservations.order_id=EXCLUDED.order_id`;
export const CART_HOLD_EXPIRE_OWNER_SQL = `UPDATE ticket_reservations SET status='expired' WHERE order_id=$1 AND status='held' AND expires_at<=now()`;
export const CART_HOLD_READ_SQL = `SELECT h.event_id,h.tier_index,h.qty,(extract(epoch from h.expires_at)*1000)::bigint::text AS expires_ms,e.tiers
 FROM ticket_reservations h JOIN tour_events e ON e.id=h.event_id
 WHERE h.order_id=$1 AND ($2::text IS NULL OR h.event_id=$2::text) AND ${cartHoldActiveSql('h')} ORDER BY h.event_id,h.tier_index`;

/** Create, change or (empty lines) release this session's hold on one event.
 * `network` is cartHoldNetwork(clientIp) and feeds CART_HOLD_NETWORK_CAP. */
export async function placeCartHold(principal: string, request: CartHoldRequest, options: { network: string }): Promise<CartHoldView | null> {
  if (!hasDb()) throw new Error('db_not_configured');
  if (typeof options?.network !== 'string' || !/^[a-f0-9]{32}$/.test(options.network)) throw new Error('invalid_hold_network');
  const scope = cartHoldScope(principal), owner = CART_HOLD_PREFIX + scope, holdId = cartHoldId(scope, request.eventId);
  await ensureTicketInventorySchema();
  const pool = db();
  if (!pool) throw new Error('db_not_configured');
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout='5s'");
    // Bounded waits: a busy event answers 503 holds_busy fast instead of
    // queueing in front of Paystack claim/settlement on the event row.
    await client.query(CART_HOLD_LOCK_TIMEOUT_SQL);
    await client.query(CART_HOLD_LOCK_SQL, [request.eventId]);
    // Lock order matches holdTickets/claim/settlement: event row first.
    const event = (await client.query(CART_HOLD_EVENT_SQL, [request.eventId])).rows[0];
    const prior = (await client.query(CART_HOLD_ROWS_SQL, [owner, request.eventId])).rows as { status: string; expires_ms: string }[];
    const now = Date.now();
    const anchor = cartHoldAnchor(prior.map((r) => Number(r.expires_ms)), now);
    // Our own hold must not count against our new quantities. A refusal below
    // rolls this back, so the previous hold survives a failed change.
    await client.query(CART_HOLD_RELEASE_SQL, [owner, request.eventId]);
    if (!request.lines.length) { await client.query('COMMIT'); return null; }
    const tiers = parseTierInventory(event?.tiers);
    if (!event || !cartEventSellable(event, tiers, now)) throw new CartHoldRefusal('event_not_sellable', 409);
    const wanted = request.lines.reduce((n, line) => n + line.qty, 0);
    const networkHeld = Number((await client.query(CART_HOLD_NETWORK_SQL, [request.eventId, options.network, owner])).rows[0]?.held || 0);
    if (networkHeld + wanted > CART_HOLD_NETWORK_CAP) throw new CartHoldRefusal('hold_limit_reached', 409);
    const counts: Record<number, { sold: number; reserved: number }> = {};
    for (const line of request.lines) {
      const tier = tiers[line.tier];
      if (!tier || tier.capacity === null || tier.price < 1) throw new CartHoldRefusal('tier_not_sellable', 409);
      const row = (await client.query(CAPACITY_COUNTS_SQL, [request.eventId, line.tier, tier.name, '', 'ticket:' + request.eventId + ':' + line.tier])).rows[0];
      counts[line.tier] = { sold: Number(row?.sold || 0), reserved: Number(row?.reserved || 0) };
    }
    const plan = planCartHold({ tiers, lines: request.lines, counts, nowMs: now, anchorExpiresAtMs: anchor });
    const expiresAt = new Date(plan.expiresAtMs).toISOString();
    for (const line of plan.lines) await client.query(CART_HOLD_UPSERT_SQL, [holdId + '-' + line.tier, request.eventId, line.tier, line.qty, owner, expiresAt, options.network]);
    await client.query('COMMIT');
    return { holdId, eventId: request.eventId, expiresAt, lines: plan.lines, tickets: plan.tickets, total: plan.total, free: plan.total === 0 };
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    // 55P03 lock_not_available: lock_timeout passed while another writer held the event.
    if ((error as { code?: unknown })?.code === '55P03') throw new CartHoldRefusal('holds_busy', 503);
    throw error;
  } finally {
    client?.release();
    await pool.end().catch(() => {});
  }
}

/** This session's active holds (optionally one event), priced from current
 * server tiers. Lapsed rows are marked expired on the way (lazy release). */
export async function readCartHolds(principal: string, eventId?: string): Promise<CartHoldView[]> {
  if (!hasDb()) throw new Error('db_not_configured');
  const scope = cartHoldScope(principal), owner = CART_HOLD_PREFIX + scope;
  await q(CART_HOLD_EXPIRE_OWNER_SQL, [owner]);
  const rows = await q<{ event_id: string; tier_index: number | string; qty: number | string; expires_ms: string; tiers: unknown }>(CART_HOLD_READ_SQL, [owner, eventId ?? null]);
  const holds = new Map<string, CartHoldView & { expiresMs: number }>();
  for (const row of rows) {
    const index = Number(row.tier_index), qty = Number(row.qty), expiresMs = Number(row.expires_ms);
    const tier = parseTierInventory(row.tiers)[index];
    if (!tier || !Number.isSafeInteger(qty) || qty < 1 || !Number.isFinite(expiresMs)) continue;
    const hold = holds.get(row.event_id) || { holdId: cartHoldId(scope, row.event_id), eventId: row.event_id, expiresAt: '', expiresMs, lines: [], tickets: 0, total: 0, free: true };
    hold.expiresMs = Math.min(hold.expiresMs, expiresMs);
    hold.lines.push({ tier: index, name: tier.name, qty, unit: tier.price, subtotal: tier.price * qty });
    hold.tickets += qty;
    hold.total += tier.price * qty;
    holds.set(row.event_id, hold);
  }
  return [...holds.values()].map(({ expiresMs, ...hold }) => ({ ...hold, expiresAt: new Date(expiresMs).toISOString(), free: hold.total === 0 }));
}

/** Sweeper: mark lapsed cart holds expired and prune week-old inactive rows. */
export async function expireCartHolds(): Promise<number> {
  if (!hasDb()) throw new Error('db_not_configured');
  const rows = await q<{ id: string }>(
    `UPDATE ticket_reservations SET status='expired' WHERE order_id LIKE '${CART_HOLD_PREFIX}%' AND status='held' AND expires_at<=now() RETURNING id`,
  ).catch(() => { throw new Error('database_unavailable'); });
  await q(`DELETE FROM ticket_reservations WHERE order_id LIKE '${CART_HOLD_PREFIX}%' AND status<>'held' AND expires_at<now()-interval '7 days'`).catch(() => {});
  return rows.length;
}
