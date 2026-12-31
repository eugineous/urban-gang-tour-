import { beforeEach, describe, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ q: vi.fn() }));
vi.mock('@/lib/server/db', () => ({ q: f.q, db: () => ({}) }));
vi.mock('@/lib/server/session', () => ({ verifyAdminSession: async () => true, hasPerm: () => true, isAdmin: () => true, isSuperAdmin: () => true }));
vi.mock('@/lib/server/ratelimit', () => ({ rateLimit: () => true, clientIp: () => 'fixture' }));
vi.mock('@/lib/server/catalog', () => ({ getTicketTiers: vi.fn() }));
vi.mock('@/lib/server/content-workflow', () => ({ ensureContentWorkflowSchema: vi.fn() }));
vi.mock('@/lib/server/bookings-schema', () => ({ ensureBookingsSchema: vi.fn() }));
import { GET } from '@/app/api/admin/data/route';

describe('admin today aggregate ticket evidence', () => {
  beforeEach(() => f.q.mockReset().mockResolvedValueOnce([{ day: '2026-12-31', paid_orders: '2', revenue: '500', pending_orders: '1' }]));
  const read = async () => {
    const response = await GET(new Request('https://example.invalid/api/admin/data?view=today'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const data = await response.json();
    expect(data.today).toMatchObject({ paidOrders: 2, revenue: 500, pendingOrders: 1 });
    return data.today;
  };
  it('does not report zero complimentary tickets after a failed ticket subquery', async () => {
    f.q.mockRejectedValueOnce(new Error('fixture unavailable'));
    expect(await read()).toMatchObject({ ticketsIssued: null, complimentaryTickets: null });
  });
  it('does not report known counts when the aggregate row is absent', async () => {
    f.q.mockResolvedValueOnce([]);
    expect(await read()).toMatchObject({ ticketsIssued: null, complimentaryTickets: null });
  });
  it('distinguishes an actual zero count from unavailability', async () => {
    f.q.mockResolvedValueOnce([{ tickets_issued: '0', complimentary_tickets: '0' }]);
    expect(await read()).toMatchObject({ ticketsIssued: 0, complimentaryTickets: 0 });
  });
  it('preserves actual positive ticket counts', async () => {
    f.q.mockResolvedValueOnce([{ tickets_issued: '9', complimentary_tickets: '3' }]);
    expect(await read()).toMatchObject({ ticketsIssued: 9, complimentaryTickets: 3 });
  });
  it('does not turn missing or invalid ticket fields into known zero', async () => {
    f.q.mockResolvedValueOnce([{ complimentary_tickets: 'bad' }]);
    expect(await read()).toMatchObject({ ticketsIssued: null, complimentaryTickets: null });
  });
});
