import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { expireStaleReservations, expireCartHolds, stalePaystackTicketHolds, closeFailedPaystackHold } from '@/lib/server/ticket-inventory';
import { paystackConfigured, paystackVerify } from '@/lib/server/paystack';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Paystack holds are only released on Paystack's own final non-success
// verdict for the exact reference; transport errors, pending/ongoing states
// and unknown references keep the conservative hold.
async function closeResolvedPaystackHolds(): Promise<number> {
  if (!paystackConfigured()) return 0;
  let closed = 0;
  for (const hold of await stalePaystackTicketHolds()) {
    try {
      const v = await paystackVerify(hold.reference);
      if (v.ok && v.reference === hold.reference && !v.paid && v.status && await closeFailedPaystackHold(hold.orderId, hold.reference, v.status)) closed++;
    } catch { /* keep the hold; the next sweep retries */ }
  }
  return closed;
}

// Internal-only sweep: expires abandoned checkout and cart holds so capped tiers
// release seats without a callback ever arriving, and closes Paystack holds
// that Paystack reports as failed/reversed/abandoned. Called by the Worker
// scheduled handler. Stays inert until UGT_CRON_SECRET is configured —
// never a public endpoint, never invents or sells anything.
export async function POST(req: Request) {
  const secret = process.env.UGT_CRON_SECRET || '';
  if (!secret) return NextResponse.json({ error: 'automation_not_configured' }, { status: 503, headers });
  if (!sameSecret(req.headers.get('x-ugt-cron') || '', secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers });
  }
  try {
    // Order holds first (unchanged rules), then lapsed pre-payment cart holds.
    // Cart holds already stop counting at expiry; this only tidies their status.
    const expired = await expireStaleReservations() + await expireCartHolds();
    const paystackHoldsClosed = await closeResolvedPaystackHolds();
    return NextResponse.json({ ok: true, expired, paystackHoldsClosed }, { headers });
  } catch (error: unknown) {
    const unavailable = error instanceof Error && ['db_not_configured', 'database_unavailable'].includes(error.message);
    return NextResponse.json({ error: unavailable ? 'database_unavailable' : 'job_failed' }, { status: 503, headers });
  }
}
