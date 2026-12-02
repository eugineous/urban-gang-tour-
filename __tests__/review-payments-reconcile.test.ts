import { beforeEach, describe, expect, it, vi } from 'vitest';

// #3: abandoned Paystack sessions stay pending forever, so the sweep must
// rotate through them instead of re-checking the oldest 25 on every run.
type Row = { id: string; total: number; status: string; mpesa_ref: string | null; paystack_ref: string | null; pay_method: string | null; created: number; last: number | null };
const state = vi.hoisted(() => ({ rows: [] as Row[], clock: 1, schema: '', q: vi.fn(), qSchema: vi.fn(async (sql: string) => { state.schema += sql; }), verify: vi.fn(), settle: vi.fn() }));
vi.mock('@/lib/server/db', () => ({ hasDb: () => true, q: state.q, qSchema: state.qSchema }));
vi.mock('@/lib/server/paystack', () => ({ paystackConfigured: () => true, paystackVerify: state.verify }));
vi.mock('@/lib/server/mpesa', () => ({ stkPushQuery: vi.fn(async () => ({ ok: false, reason: 'not_configured' })) }));
vi.mock('@/lib/server/ticket-inventory', () => ({ releaseReservation: vi.fn(async () => {}) }));
vi.mock('@/lib/server/notify', () => ({ notifyPaymentSuccess: vi.fn(async () => {}) }));
vi.mock('@/lib/server/payment-effects', () => ({ settlePaystackOrder: state.settle, settleMpesaOrder: vi.fn(), processPaymentEffects: vi.fn(async () => []) }));
import { reconcileStuckOrders } from '@/lib/server/reconcile';

// A tiny in-memory stand-in for the two queue statements the sweep issues.
function fakeQ(sql: string, params: any[] = []) {
  if (sql.startsWith('SELECT')) {
    const recoverable = state.rows.filter(r => (params[1] as string[]).includes(r.status)
      && (r.mpesa_ref || (r.pay_method === 'card' && r.paystack_ref)));
    recoverable.sort((a, b) => (a.last ?? -Infinity) - (b.last ?? -Infinity) || a.created - b.created);
    return recoverable.slice(0, params[0]);
  }
  if (sql.includes('SET last_reconciled_at=now()')) {
    state.clock++;
    for (const r of state.rows) if ((params[0] as string[]).includes(r.id)) r.last = state.clock;
    return [];
  }
  return [];
}

const card = (id: string, created: number): Row => ({ id, total: 500, status: 'pending', mpesa_ref: null, paystack_ref: id, pay_method: 'card', created, last: null });
beforeEach(() => {
  vi.clearAllMocks(); state.clock = 1;
  state.rows = Array.from({ length: 30 }, (_, i) => card(`ORD-DEAD${String(i).padStart(4, '0')}`, i));
  state.q.mockImplementation(async (sql: string, params?: any[]) => fakeQ(sql, params));
  state.verify.mockImplementation(async (ref: string) => ref === 'ORD-PAIDLATE'
    ? { ok: true, paid: true, reference: ref, currency: 'KES', status: 'success', amountKes: 500, amountSubunit: 50000 }
    : { ok: true, paid: false, reference: ref, currency: 'KES', status: 'abandoned', amountKes: 500, amountSubunit: 50000 });
  state.settle.mockImplementation(async ({ orderId }: { orderId: string }) => {
    const row = state.rows.find(r => r.id === orderId)!; row.status = 'paid'; return { id: orderId, total: row.total };
  });
});

describe('reconciliation queue rotation', () => {
  it('settles a newer paid order within two sweeps despite 30 older abandoned sessions', async () => {
    // First sweep sees only the oldest dead rows.
    expect((await reconcileStuckOrders()).paid).toEqual([]);
    state.rows.push(card('ORD-PAIDLATE', 100));
    const swept = [await reconcileStuckOrders(), await reconcileStuckOrders()];
    expect(swept.flatMap(s => s.paid)).toEqual(['ORD-PAIDLATE']);
    expect(state.rows.find(r => r.id === 'ORD-PAIDLATE')!.status).toBe('paid');
  });

  it('eventually re-checks every unresolved row instead of the same oldest batch', async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2; i++) for (const id of (await reconcileStuckOrders()).stillPending) seen.add(id);
    expect(seen.size).toBe(30);
  });

  it('stamps every examined row, including failures, and queries the rotating order', async () => {
    state.verify.mockRejectedValue(new Error('network'));
    const result = await reconcileStuckOrders(5);
    expect(result.stillPending).toHaveLength(5);
    const select = state.q.mock.calls.find(([sql]) => sql.startsWith('SELECT'))![0] as string;
    expect(select).toContain('ORDER BY last_reconciled_at ASC NULLS FIRST, created_at ASC');
    expect(select).toContain("pay_method='card' AND NULLIF(paystack_ref,'') IS NOT NULL");
    const stamp = state.q.mock.calls.find(([sql]) => sql.includes('SET last_reconciled_at=now()'))!;
    expect(stamp[1]).toEqual([result.stillPending]);
    expect(state.schema).toContain('ADD COLUMN IF NOT EXISTS last_reconciled_at TIMESTAMPTZ');
  });

  it('never marks an abandoned Paystack session failed, since it can still be paid', async () => {
    await reconcileStuckOrders();
    expect(state.q.mock.calls.some(([sql]) => /status='?(failed|declined)/.test(sql))).toBe(false);
  });
});
