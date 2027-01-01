import { NextResponse } from 'next/server';
import { rateLimit, clientIp, PUBLIC_READ_NETWORK_LIMIT } from '@/lib/server/ratelimit';
import {orderDeliveryStatus} from '@/lib/server/payment-confidence';
import {accessibleReceiptOrder} from '@/lib/server/receipt-access';

// Public order status poll for the checkout STK-waiting panels.
// Roles: public (anon) for newly issued strong ORD- references, which carry
// 96 random bits and act as the bearer token; historical weak references
// need the owning signed-in buyer or an admin with the orders permission
// (lib/server/receipt-access.ts). "Not allowed" and "not found" are the same
// 404 so a weak reference cannot be probed for existence. The response NEVER
// includes name/email/phone (see CLAUDE.md privacy rules).
// GET /api/orders/status?id=ORD-... ->
//   { status, total, receipt, method, created_at }
// receipt is only revealed once the order is paid (M-Pesa receipt, Paystack
// reference or Stripe payment intent, depending on the rail).

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ID_RE = /^ORD-[A-Z0-9-]{4,40}$/;
const privateHeaders={'Cache-Control':'no-store'};

export async function GET(req: Request) {
  // Every buyer polls this every ~6s while their M-Pesa prompt is open, so at
  // a packed event it is the busiest endpoint on the site. Per device rather
  // than per IP: a thousand people on one venue wifi were sharing a single
  // 30-per-minute budget, which capped the whole hall at five concurrent
  // checkouts. See lib/server/ratelimit.ts.
  // Network budget sized from the actual peak: 1000 buyers each polling every
  // ~6s while their M-Pesa prompt is open is ~10,000 requests a minute off one
  // venue IP. The default backstop (40x the device budget) would have rejected
  // most of them, so this uses the large public-read allowance instead. The
  // modern status projection is a single primary-key-led SELECT.
  if (!rateLimit('status:' + clientIp(req), 30, 60_000, req, PUBLIC_READ_NETWORK_LIMIT)) {
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429,headers:privateHeaders });
  }
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!ID_RE.test(id)) return NextResponse.json({ error: 'invalid_id' }, { status: 400,headers:privateHeaders });

  // hasDb(), not db(): the latter built a throwaway Pool on every poll purely
  // to test whether DATABASE_URL was set.
  const { q, hasDb } = await import('@/lib/server/db');
  if (!hasDb()) return NextResponse.json({ error: 'db_not_configured' }, { status: 503,headers:privateHeaders });

  let o: any;
  try {
    o = await accessibleReceiptOrder(req, id, true);
  } catch (e: any) {
    console.error('[order-status] lookup failed');
    return NextResponse.json({ error: 'lookup_failed' }, { status: 500,headers:privateHeaders });
  }
  if (!o) return NextResponse.json({ error: 'not_found' }, { status: 404,headers:privateHeaders });

  let attemptState:string|undefined;
  const snapshot=o.__ugt_status_snapshot===true;
  if(snapshot){
    if(['prepared','initiating','reference_recorded','unknown','closed'].includes(o.__ugt_attempt))attemptState=o.__ugt_attempt;
  }else try{const attempts=await q<{state:string}>('SELECT state FROM mpesa_checkout_attempts WHERE order_id=$1',[id]);if(['prepared','initiating','reference_recorded','unknown','closed'].includes(attempts[0]?.state))attemptState=attempts[0].state}catch{/* Historical orders may predate durable attempt storage. */}
  const paid = o.status === 'paid' || o.status === 'fulfilled';
  // pay_method / paystack_ref / stripe_payment_intent are added lazily by the
  // card routes' ensureColumns; SELECT * keeps this endpoint tolerant of both
  // schema generations.
  const receipt = paid
    ? String(o.mpesa_receipt || o.paystack_ref || o.stripe_payment_intent || '')
    : '';
  return NextResponse.json(
    {
      status: String(o.status || 'pending'),
      ...(o.ticket_fulfillment_status==='refund_review'&&paid?{ticketFulfillment:'refund_review'}:{}),
      remainingTicketsAvailable:o.status==='partially_refunded'&&o.ticket_refund_policy==='allocated',
      ...(attemptState?{attemptState}:{}),
      total: Number(o.total) || 0,
      receipt,
      method: o.pay_method==='comp'?'comp':o.paystack_ref?'paystack':String(o.pay_method || 'mpesa'),
      created_at: o.created_at,
      ...(paid?{delivery:await orderDeliveryStatus(o,snapshot?{effects:Array.isArray(o.__ugt_effects)?o.__ugt_effects:null,tickets:typeof o.__ugt_tickets==='number'||typeof o.__ugt_tickets==='string'?[{count:o.__ugt_tickets}]:null,email:Array.isArray(o.__ugt_email)?o.__ugt_email:null}:undefined)}:{}),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
