import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ControlRoomHome, { eatDay, greetingFor, quickActionsFor, summariseBreaking, summariseHealth, summariseNewsDesk, summariseTodaySales, parseTodaySales } from '@/app/admin/ControlRoomHome';

// 2026-12-03 10:00 in Nairobi (UTC+3).
const NOW = new Date('2026-12-03T07:00:00Z');

describe('today in East Africa Time', () => {
  it('uses the Nairobi calendar day, not UTC', () => {
    expect(eatDay('2026-12-02T21:30:00Z')).toBe('2026-12-03'); // 00:30 EAT
    expect(eatDay('2026-12-02T20:59:00Z')).toBe('2026-12-02'); // 23:59 EAT
    expect(eatDay('not a date')).toBeNull();
    expect(eatDay(null)).toBeNull();
  });
  it('greets by Nairobi hour', () => {
    expect(greetingFor(NOW)).toBe('Good morning');
    expect(greetingFor(new Date('2026-12-03T12:00:00Z'))).toBe('Good afternoon');
    expect(greetingFor(new Date('2026-12-03T17:00:00Z'))).toBe('Good evening');
  });
});

describe('summariseTodaySales', () => {
  const orders = [
    { id: 'ORD-A', status: 'paid', total: 1500, created_at: '2026-12-03T06:00:00Z' },
    { id: 'ORD-B', status: 'fulfilled', total: 2500, created_at: '2026-12-02T20:00:00Z', ticket_payment_received_at: '2026-12-02T21:30:00Z' },
    { id: 'ORD-C', status: 'pending', total: 900, created_at: '2026-12-03T05:00:00Z' },
    { id: 'ORD-D', status: 'refunded', total: 700, created_at: '2026-12-03T05:00:00Z' },
    { id: 'ORD-E', status: 'paid', total: 0, pay_method: 'comp', created_at: '2026-12-03T04:00:00Z' },
    { id: 'ORD-F', status: 'paid', total: 4000, created_at: '2026-12-02T10:00:00Z' },
    { id: 'ORD-G', status: 'paid', total: 'oops', created_at: '2026-12-03T04:00:00Z' },
  ];
  const tickets = [
    { order_id: 'ORD-A', created_at: '2026-12-03T06:01:00Z' },
    { order_id: 'ORD-A', created_at: '2026-12-03T06:01:00Z' },
    { order_id: 'ORD-E', created_at: '2026-12-03T04:00:00Z' },
    { order_id: 'ORD-F', created_at: '2026-12-02T10:01:00Z' },
  ];
  it('counts only paid, non-complimentary orders paid today (EAT) as revenue', () => {
    const summary = summariseTodaySales(orders, tickets, NOW)!;
    expect(summary).toMatchObject({ day: '2026-12-03', paidOrders: 2, revenue: 4000, pendingOrders: 1, ticketsIssued: 2, complimentaryTickets: 1, partial: false });
  });
  it('reports tickets as unavailable rather than zero when the ticket list failed', () => {
    expect(summariseTodaySales(orders, null, NOW)).toMatchObject({ ticketsIssued: null, complimentaryTickets: null });
  });
  it('returns null (an error state) when the ledger is unreadable', () => {
    expect(summariseTodaySales({ error: 'forbidden' }, [], NOW)).toBeNull();
  });
  it('flags a partial window when every one of the latest 500 orders is from today', () => {
    const busy = Array.from({ length: 500 }, (_, i) => ({ id: 'ORD-' + i, status: 'paid', total: 100, created_at: '2026-12-03T05:00:00Z' }));
    const summary = summariseTodaySales(busy, [], NOW)!;
    expect(summary.partial).toBe(true);
    expect(summary.revenue).toBe(50000);
  });
  it('is an honest empty day when nothing was paid today', () => {
    expect(summariseTodaySales([{ id: 'ORD-F', status: 'paid', total: 4000, created_at: '2026-12-01T10:00:00Z' }], [], NOW)).toMatchObject({ paidOrders: 0, revenue: 0, ticketsIssued: 0, complimentaryTickets: 0 });
  });
});

describe('news desk and breaking summaries', () => {
  it('reads the host review queue from the overview counts', () => {
    const desk = summariseNewsDesk({ ok: true, counts: { review: 2, held: 1, approved: 3 }, items: [
      { id: 'a', stage: 'review', draft: { headline: ' First headline ' } },
      { id: 'b', stage: 'draft', draft: { headline: 'Not in review' } },
      { id: 'c', stage: 'review', draft: { headline: '' } },
    ], providers: { lastRun: { at: '2026-12-03T06:00:00Z', state: 'failed', code: 'provider_rate_limited' } } })!;
    expect(desk).toMatchObject({ review: 2, held: 1, approved: 3, headlines: [{ id: 'a', headline: 'First headline' }] });
    expect(desk.lastRun).toEqual({ at: '2026-12-03T06:00:00Z', state: 'failed', code: 'provider_rate_limited' });
    expect(summariseNewsDesk({ error: 'forbidden' })).toBeNull();
  });
  it('shows a live banner only with a news link and never invents a proposal count', () => {
    expect(summariseBreaking({ ok: true, breaking: null })).toEqual({ active: null, proposals: null });
    expect(summariseBreaking({ ok: true, breaking: { headline: 'H', href: 'https://evil.example', expiresAt: '2026-12-03T08:00:00Z' } })!.active).toBeNull();
    expect(summariseBreaking({ ok: true, breaking: { headline: 'H', href: '/news/h-1', expiresAt: '2026-12-03T08:00:00Z' }, breakingProposals: 2 })).toEqual({ active: { headline: 'H', href: '/news/h-1', expiresAt: '2026-12-03T08:00:00Z' }, proposals: 2 });
    expect(summariseBreaking({ ok: true, breakingProposals: -1 })!.proposals).toBeNull();
  });
});

describe('system health', () => {
  it('flags failed or blocked jobs and unavailable outboxes', () => {
    const rows = summariseHealth({ configured: true, jobs: [{ status: 'failed' }, { status: 'accepted' }, { status: 'blocked' }], contact_jobs: [], payment_jobs: [{ status: 'blocked' }], module_errors: { contact: 'contact_delivery_unavailable' } }, { at: '2026-12-03T06:00:00Z', state: 'failed', code: 'provider_timeout' });
    expect(rows.find((r) => r.key === 'receipts')).toMatchObject({ state: 'attention', detail: '2 receipt emails need attention.' });
    expect(rows.find((r) => r.key === 'contact')!.state).toBe('unavailable');
    expect(rows.find((r) => r.key === 'payments')).toMatchObject({ state: 'attention' });
    expect(rows.find((r) => r.key === 'news')).toMatchObject({ state: 'attention' });
    expect(rows.find((r) => r.key === 'news')!.detail).toContain('provider timeout');
  });
  it('says when email is not configured and omits the engine row without news access', () => {
    const rows = summariseHealth({ configured: false, jobs: [] }, undefined);
    expect(rows[0]).toMatchObject({ key: 'email', state: 'attention' });
    expect(rows.some((r) => r.key === 'news')).toBe(false);
    expect(summariseHealth(null, undefined).every((r) => r.state === 'unavailable')).toBe(true);
  });
});

describe('quick actions and role scoping', () => {
  it('gives the owner all four shortcuts', () => {
    expect(quickActionsFor('super_admin', []).map((a) => a.label)).toEqual(['New event', 'New story', 'Documents', 'Receipts']);
  });
  it('limits a crew admin to assigned modules', () => {
    expect(quickActionsFor('crew_admin', ['documents']).map((a) => a.tab)).toEqual(['Documents']);
    expect(quickActionsFor('crew_admin', ['gallery'])).toEqual([]);
  });
  it('renders no sales, newsroom or health cards for a crew admin without those modules', () => {
    const html = renderToStaticMarkup(createElement(ControlRoomHome, { stats: {}, scope: 'crew_admin', perms: ['gallery'], onOpen: () => {} }));
    expect(html).not.toContain('Today&#x27;s sales');
    expect(html).not.toContain('Waiting for a host');
    expect(html).not.toContain('System health');
    expect(html).toContain('Your queue');
    expect(html).toContain('Totals appear here only for work assigned to your role.');
  });
  it('shows checking states, never placeholder numbers, before data arrives', () => {
    const html = renderToStaticMarkup(createElement(ControlRoomHome, { stats: null, scope: 'super_admin', perms: [], onOpen: () => {} }));
    expect(html).toContain('Checking today&#x27;s orders');
    expect(html).toContain('Checking the news desk');
    expect(html).toContain('Checking jobs and deliveries');
    expect(html).not.toMatch(/KES\s*<data/);
    expect(html).toContain('<h1 id="cr-home-title">');
  });
});

describe('parseTodaySales (GET /api/admin/data?view=today)', () => {
  it('accepts the server aggregate and rejects anything malformed', () => {
    const today = { day: '2026-12-03', paidOrders: 3, revenue: 4500, pendingOrders: 1, ticketsIssued: 7, complimentaryTickets: 2, partial: false };
    expect(parseTodaySales({ ok: true, today })).toEqual(today);
    expect(parseTodaySales({ ok: true, today: { ...today, ticketsIssued: null } })).toMatchObject({ ticketsIssued: null, complimentaryTickets: null });
    expect(parseTodaySales({ ok: true, today: { ...today, ticketsIssued: 0, complimentaryTickets: 0 } })).toMatchObject({ ticketsIssued: 0, complimentaryTickets: 0 });
    expect(parseTodaySales({ ok: true, today: { ...today, ticketsIssued: undefined, complimentaryTickets: undefined } })).toMatchObject({ ticketsIssued: null, complimentaryTickets: null });
    expect(parseTodaySales({ ok: true, today: { ...today, complimentaryTickets: -1 } })).toMatchObject({ ticketsIssued: 7, complimentaryTickets: null });
    expect(parseTodaySales({ ok: true, today: { ...today, revenue: -5, paidOrders: 1.5 } })).toMatchObject({ revenue: 0, paidOrders: 0 });
    expect(parseTodaySales({ ok: true, today: { ...today, day: 'today' } })).toBeNull();
    expect(parseTodaySales({ error: 'admin_data_unavailable' })).toBeNull();
  });
});
