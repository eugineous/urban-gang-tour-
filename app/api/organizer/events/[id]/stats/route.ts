import { NextResponse } from 'next/server';
import { q } from '@/lib/server/db';
import { currentApprovedOrganizer } from '@/lib/server/organizer-session';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { ensureRefundSchema } from '@/lib/server/refunds';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// A ticket counts as issued only while it would still admit at the gate: not
// voided, on a paid/fulfilled order or an allocated partial refund (the same
// rule as /api/tickets/verify).
const LIVE_TICKET_SQL = `t.voided_at IS NULL AND (o.status IN ('paid','fulfilled') OR (o.status='partially_refunded' AND to_jsonb(o)->>'ticket_refund_policy'='allocated'))`;
// Money is net of recorded refunds. A partially refunded order keeps its
// unrefunded remainder; the organizer's share shrinks in proportion.
// The refunds table is created lazily, so if it is still missing (or the join
// fails) the figures fall back to the orders ledger alone rather than to zero.
const REFUNDS_JOIN_SQL = `LEFT JOIN (SELECT order_id, SUM(amount) AS amt FROM refunds GROUP BY order_id) r ON r.order_id=o.id`;
const NO_REFUNDS_JOIN_SQL = `LEFT JOIN (SELECT NULL::text AS order_id, 0 AS amt WHERE false) r ON r.order_id=o.id`;
const orderMoneySql = (join: string) => `FROM orders o ${join}
        WHERE o.marketplace_event_id=$1 AND o.status IN ('paid','fulfilled','partially_refunded')`;
const KEPT_SQL = `GREATEST(0, o.total - COALESCE(r.amt,0))`;
const withRefunds = <T,>(run: (join: string) => Promise<T>) => run(REFUNDS_JOIN_SQL).catch(() => run(NO_REFUNDS_JOIN_SQL));
const NAIROBI_DAY_SQL = `to_char(o.created_at AT TIME ZONE 'Africa/Nairobi','YYYY-MM-DD')`;

// Organizer event dashboard, derived entirely from real rows — no invented
// figures. Money comes from the orders ledger (paid/fulfilled/partially
// refunded, net of refunds), never from a tickets.price column (which does
// not exist). The organizer sees gross and their own net; UGT's commission
// internals stay server-side. Daily buckets use Nairobi calendar days.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!rateLimit('org-stats:' + clientIp(req), 30, 60_000))
    return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  const access = await currentApprovedOrganizer(req);
  if (!access.organizer) return NextResponse.json({ error: access.error }, { status: access.status });
  const { id } = await params;
  const own = await q(`SELECT id FROM marketplace_events WHERE id=$1 AND organizer_id=$2`, [id, access.organizer.id]);
  if (!own.length) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  await ensureRefundSchema().catch(() => undefined);

  const [tierRows, moneyRows, statusRows, checkinRows, dailyRows, refundRows] = await Promise.all([
    q<{ tier_name: string; issued: number; checked_in: number }>(
      `SELECT t.tier_name, COUNT(*)::int AS issued,
              COUNT(*) FILTER (WHERE t.used_at IS NOT NULL)::int AS checked_in
         FROM tickets t JOIN orders o ON o.id=t.order_id
        WHERE t.marketplace_event_id=$1 AND ${LIVE_TICKET_SQL}
        GROUP BY t.tier_name ORDER BY issued DESC`,
      [id],
    ).catch(() => [] as any[]),
    withRefunds((join) => q<{ gross: number; net: number; sold: number }>(
      `SELECT COALESCE(SUM(${KEPT_SQL}),0)::int AS gross,
              COALESCE(SUM(CASE WHEN o.total > 0 THEN ROUND(COALESCE(o.organizer_amount,0)::numeric * ${KEPT_SQL} / o.total) ELSE 0 END),0)::int AS net,
              COUNT(*)::int AS sold
         ${orderMoneySql(join)}`,
      [id],
    )).catch(() => [{ gross: 0, net: 0, sold: 0 }]),
    q<{ status: string; n: number }>(
      `SELECT status, COUNT(*)::int AS n FROM orders
        WHERE marketplace_event_id=$1 GROUP BY status`,
      [id],
    ).catch(() => [] as any[]),
    q<{ issued: number; checked_in: number }>(
      `SELECT COUNT(*)::int AS issued,
              COUNT(*) FILTER (WHERE t.used_at IS NOT NULL)::int AS checked_in
         FROM tickets t JOIN orders o ON o.id=t.order_id
        WHERE t.marketplace_event_id=$1 AND ${LIVE_TICKET_SQL}`,
      [id],
    ).catch(() => [{ issued: 0, checked_in: 0 }]),
    withRefunds((join) => q<{ day: string; n: number; revenue: number }>(
      `SELECT ${NAIROBI_DAY_SQL} AS day, COUNT(*)::int AS n,
              COALESCE(SUM(${KEPT_SQL}),0)::int AS revenue
         ${orderMoneySql(join)}
          AND o.created_at >= (((now() AT TIME ZONE 'Africa/Nairobi')::date - 29)::timestamp AT TIME ZONE 'Africa/Nairobi')
        GROUP BY 1 ORDER BY 1 ASC`,
      [id],
    )).catch(() => [] as any[]),
    q<{ refunded: number; n: number }>(
      `SELECT COALESCE(SUM(r.amount),0)::int AS refunded, COUNT(*)::int AS n
         FROM refunds r JOIN orders o ON o.id=r.order_id
        WHERE o.marketplace_event_id=$1`,
      [id],
    ).catch(() => [{ refunded: 0, n: 0 }]),
  ]);

  const issued = Number(checkinRows[0]?.issued || 0);
  const checkedIn = Number(checkinRows[0]?.checked_in || 0);
  return NextResponse.json({
    money: moneyRows[0] || { gross: 0, net: 0, sold: 0 },
    byTier: tierRows,
    byStatus: statusRows,
    attendance: { issued, checkedIn, rate: issued ? Math.round((checkedIn / issued) * 1000) / 10 : 0 },
    daily: dailyRows,
    refunds: refundRows[0] || { refunded: 0, n: 0 },
  });
}
