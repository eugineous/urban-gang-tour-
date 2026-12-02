// Payment reconciliation sweep — recovery for callbacks that never arrive.
// M-Pesa: Daraja stkpushquery by CheckoutRequestID (authoritative ResultCode).
// Paystack: transaction/verify by reference. Every write is idempotent
// (WHERE status IN pending/unknown/reconciling + amount match) so the sweep
// can never double-fulfil or fight a live callback. Paid rows mint tickets
// exactly once via ensureTickets' advisory lock, same as the webhooks.
import { q, qSchema, hasDb } from './db';
import { stkPushQuery } from './mpesa';
import { paystackVerify, paystackConfigured } from './paystack';
import { releaseReservation } from './ticket-inventory';
import { amountsMatch, RECOVERABLE_PAYMENT_STATUSES } from './payment-status';
import { settlePaystackOrder, settleMpesaOrder, processPaymentEffects } from './payment-effects';
import { notifyPaymentSuccess } from './notify';

async function finishRecoveredOrder(order: { id: string; total: number }, gateway: 'mpesa' | 'paystack') {
  await Promise.allSettled([
    processPaymentEffects(4, order.id).catch(() => console.error('[payment-effects] reconciliation_drain_failed')),
    notifyPaymentSuccess({ gateway, orderId: order.id, amount: order.total }),
  ]);
}

/** Pure mapping: Daraja ResultCode -> ledger status. Unit-testable. */
export function decideMpesaOutcome(resultCode: number): 'paid' | 'declined' | 'timed_out' | 'unknown' {
  if (resultCode === 0) return 'paid';
  // 1032 cancelled by user, 1 insufficient balance, 1037 timeout twice etc.
  if (resultCode === 1032 || resultCode === 1) return 'declined';
  if (resultCode === 2001 || resultCode === 1037 || resultCode === 1025) return 'timed_out';
  return 'unknown';
}

export interface ReconcileOutcome {
  checked: number;
  paid: string[];
  failed: string[];
  stillPending: string[];
  skipped: string[];
}

// Abandoned hosted checkouts legitimately stay pending (Paystack may still
// complete them), so the sweep is a rotating queue: never-checked rows first,
// then least-recently-checked. Ordering by created_at alone let the oldest
// dead sessions fill every batch and starve newer paid orders indefinitely.
let queueSchema: Promise<void> | undefined;
function ensureReconcileQueueSchema(): Promise<void> {
  if (!queueSchema) queueSchema = qSchema(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_reconciled_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_orders_reconcile_queue ON orders (last_reconciled_at NULLS FIRST, created_at)
      WHERE status IN ('pending','unknown','reconciling')`)
    .catch(() => { queueSchema = undefined; throw new Error('database_unavailable'); });
  return queueSchema;
}

export async function reconcileStuckOrders(limit = 25): Promise<ReconcileOutcome> {
  const out: ReconcileOutcome = { checked: 0, paid: [], failed: [], stillPending: [], skipped: [] };
  if (!hasDb()) throw new Error('db_not_configured');
  await ensureReconcileQueueSchema();
  const rows = await q<{
    id: string; total: number; status: string; mpesa_ref: string | null; paystack_ref: string | null; pay_method: string | null;
  }>(
    `SELECT id, total, status, mpesa_ref,
            NULLIF(paystack_ref,'') AS paystack_ref,
            NULLIF(pay_method,'') AS pay_method
       FROM orders
      WHERE status = ANY($2)
        AND created_at < now() - interval '2 minutes'
        AND (NULLIF(mpesa_ref,'') IS NOT NULL OR (pay_method='card' AND NULLIF(paystack_ref,'') IS NOT NULL))
      ORDER BY last_reconciled_at ASC NULLS FIRST, created_at ASC LIMIT $1`,
    [limit, RECOVERABLE_PAYMENT_STATUSES],
  ).catch(() => { throw new Error('database_unavailable'); });
  try { for (const o of rows) {
    out.checked++;
    try {
      if (o.mpesa_ref) {
        const qr = await stkPushQuery(o.mpesa_ref);
        if (!qr.ok) {
          if (qr.reason === 'not_configured') { out.skipped.push(o.id); continue; }
          out.stillPending.push(o.id);
          continue;
        }
        const next = decideMpesaOutcome(qr.resultCode);
        if (next === 'paid') {
          if (qr.amount !== undefined && !amountsMatch(o.total, qr.amount)) {
            await q(`UPDATE orders SET status='reconciling'
              WHERE id=$1 AND status = ANY($2) AND mpesa_ref=$3 AND total=$4`,
            [o.id, RECOVERABLE_PAYMENT_STATUSES, o.mpesa_ref, o.total]);
            out.stillPending.push(o.id);
            continue;
          }
          const paid = await settleMpesaOrder({ orderId: o.id, checkoutRequestId: o.mpesa_ref, amountKes: o.total, receipt: qr.receipt });
          if (paid) {
            await finishRecoveredOrder({ id: paid.id, total: paid.total }, 'mpesa');
            await q(`INSERT INTO audit_log (actor, action, detail) VALUES ('reconcile','order_paid',$1)`, [
              JSON.stringify({ id: o.id, via: 'stkpushquery', receipt: qr.receipt || '' }),
            ]).catch(() => {});
            out.paid.push(o.id);
          } else out.stillPending.push(o.id);
        } else if (next === 'declined' || next === 'timed_out') {
          const target = next === 'declined' ? 'declined' : 'timed_out';
          const failed = await q(
            `UPDATE orders SET status=$2
              WHERE id=$1 AND status = ANY($3) RETURNING id`,
            [o.id, target, RECOVERABLE_PAYMENT_STATUSES],
          );
          if (failed.length) {
            await releaseReservation(o.id).catch(() => {});
            out.failed.push(o.id);
          } else out.stillPending.push(o.id);
        } else {
          await q(`UPDATE orders SET status='unknown' WHERE id=$1 AND status='pending'`, [o.id]).catch(() => {});
          out.stillPending.push(o.id);
        }
      } else if (o.pay_method === 'card' && o.paystack_ref && paystackConfigured()) {
        const v = await paystackVerify(o.paystack_ref);
        if (!v.ok || v.reference !== o.paystack_ref || v.currency !== 'KES'
          || (v.paid && v.status !== 'success')) { out.stillPending.push(o.id); continue; }
        if (v.paid && Number.isSafeInteger(v.amountSubunit)
          && v.amountSubunit === Number(o.total) * 100 && amountsMatch(o.total, v.amountKes)) {
          const paid = await settlePaystackOrder({ orderId: o.id, reference: v.reference, amountKes: o.total });
          if (paid) {
            await finishRecoveredOrder({ id: paid.id, total: paid.total }, 'paystack');
            out.paid.push(o.id);
          } else out.stillPending.push(o.id);
        } else if (v.paid) {
          await q(
            `UPDATE orders SET status='reconciling'
              WHERE id=$1 AND status = ANY($2)
                AND pay_method='card' AND paystack_ref=$3 AND total=$4`,
            [o.id, RECOVERABLE_PAYMENT_STATUSES, v.reference, o.total],
          ).catch(() => {});
          out.stillPending.push(o.id);
        } else out.stillPending.push(o.id);
      } else {
        out.skipped.push(o.id);
      }
    } catch {
      out.stillPending.push(o.id);
    }
  } } finally {
    // Every examined row moves to the back of the queue, whatever its outcome.
    if (rows.length) await q(`UPDATE orders SET last_reconciled_at=now() WHERE id = ANY($1::text[])`, [rows.map(o => o.id)])
      .catch(() => console.error('[reconcile] queue_stamp_failed'));
  }
  return out;
}
