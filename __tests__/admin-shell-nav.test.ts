import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/dynamic', () => ({ default: () => () => null }));
import { ALL_TABS, NAV_GROUPS, NAV_HOME, tabVisible, visibleNav, resolveAdminTab, startingTab, type Tab } from '@/app/admin/AdminApp';
import { noticeKind } from '@/app/admin/AdminNotice';

const owner = { scope: 'super_admin' as const, perms: [] };
const crew = (...perms: string[]) => ({ scope: 'crew_admin' as const, perms });

describe('grouped Control Room navigation', () => {
  it('leads with the agreed Sell / Publish / Run / Admin modules', () => {
    expect(NAV_GROUPS.map((g) => [g.label, g.items.map((i) => i.label)])).toEqual([
      ['Sell', ['Events', 'Tickets', 'Payments', 'Promos']],
      ['Publish', ['Magazine', 'Media', 'Website']],
      ['Run', ['Documents', 'Contacts', 'Suppliers', 'Expenses']],
      ['Admin', ['Admins', 'Security', 'Sessions', 'System']],
    ]);
    expect(NAV_HOME.tab).toBe('Dashboard');
  });
  it('keeps every module reachable exactly once', () => {
    const listed = [NAV_HOME, ...NAV_GROUPS.flatMap((g) => [...g.items, ...g.more])].map((i) => i.tab);
    expect([...listed].sort()).toEqual([...ALL_TABS].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
  it('shows the owner every group with secondary modules under More', () => {
    const groups = visibleNav((t) => tabVisible(t, owner));
    expect(groups).toHaveLength(4);
    expect(groups[0].more.map((i) => i.tab)).toContain('Bookings');
  });
  it('shows a crew admin only assigned modules and no Admin group', () => {
    const groups = visibleNav((t) => tabVisible(t, crew('events', 'documents')));
    expect(groups.map((g) => g.label)).toEqual(['Sell', 'Run']);
    expect(groups[0].items.map((i) => i.tab)).toEqual(['Events']);
    expect(groups[0].more.map((i) => i.tab)).toEqual(['Event Operations']);
    expect(groups[1].items.map((i) => i.tab)).toEqual(['Documents']);
  });
  it('promotes More modules when none of a group\'s leading modules are assigned', () => {
    const groups = visibleNav((t) => tabVisible(t, crew('content')));
    expect(groups).toEqual([{ label: 'Publish', items: [{ tab: 'Magazine', icon: '▥', label: 'Magazine' }], more: [] }]);
    const bookingsOnly = visibleNav((t) => tabVisible(t, crew('bookings')));
    expect(bookingsOnly).toEqual([{ label: 'Sell', items: [{ tab: 'Bookings', icon: '◎', label: 'Bookings' }], more: [] }]);
  });
  it('searches across groups and flattens matches', () => {
    const groups = visibleNav((t) => tabVisible(t, owner), 'pay');
    expect(groups.flatMap((g) => g.items.map((i) => i.tab))).toEqual(['Payments', 'Payouts']);
    expect(groups.every((g) => g.more.length === 0)).toBe(true);
    expect(visibleNav((t) => tabVisible(t, owner), 'zzz')).toEqual([]);
  });
});

describe('client tab visibility (UI only; every route re-checks server-side)', () => {
  it('keeps owner tools hidden from crew admins whatever perms they hold', () => {
    for (const t of ['Inbox', 'Admins', 'Security', 'Sessions', 'System', 'Connected Tools'] as Tab[]) {
      expect(tabVisible(t, owner), t).toBe(true);
      expect(tabVisible(t, crew('bookings', 'orders', 'content')), t).toBe(false);
    }
  });
  it('hides scoped tabs until a session has loaded', () => {
    expect(tabVisible('Dashboard', null)).toBe(true);
    expect(tabVisible('Orders', null)).toBe(false);
    expect(tabVisible('Orders', crew('orders'))).toBe(true);
    expect(tabVisible('Contacts', crew('ops_school_contacts'))).toBe(true);
  });
});

describe('retired native navigation', () => {
  it.each(['Content','Urban News','Newsroom'] as Tab[])('blocks retired destination %s even for owner', retired => {
    expect(ALL_TABS).not.toContain(retired);
    expect(tabVisible(retired, owner)).toBe(false);
    expect(resolveAdminTab(retired, owner)).toBe('Dashboard');
    expect(resolveAdminTab(retired, crew('events'))).toBe('Event Operations');
    expect(resolveAdminTab(retired, crew('newsroom'))).toBe('Dashboard');
    expect(resolveAdminTab(retired, crew('content'))).toBe('Magazine');
  });
  it('keeps permitted modules and uses no broader fallback', () => {
    expect(resolveAdminTab('Magazine',owner)).toBe('Magazine');
    expect(resolveAdminTab('Dashboard',crew('ops_payments'))).toBe('Payments');
    expect(startingTab('crew_admin',['gate_scanner'])).toBe('Dashboard');
    expect(resolveAdminTab('Admins',crew('orders'))).toBe('Orders');
    expect(resolveAdminTab('Events',crew('events'))).toBe('Events');
  });
});

describe('shell source contracts', () => {
  const admin = readFileSync('app/admin/AdminApp.tsx', 'utf8');
  const css = readFileSync('app/admin/control-room.css', 'utf8');
  it('renders the phone navigation as a labelled drawer that closes on Escape', () => {
    expect(admin).toContain('aria-controls="control-room-nav"');
    expect(admin).toContain("event.key==='Escape'");
    expect(admin).toContain('className="cr-scrim"');
    expect(css).toMatch(/\.cr-nav-open \.cr-sidebar\{transform:none;visibility:visible/);
  });
  it('uses the site tokens and respects reduced motion', () => {
    expect(css).toContain('var(--primary,#c60073)');
    expect(css).toContain('var(--radius-bento,25px)');
    expect(css).toContain('var(--radius-pill,999px)');
    expect(css).toContain('var(--font-display)');
    expect(css).toContain('@media(prefers-reduced-motion:reduce)');
  });
});

describe('notice severity with legacy prefixes', () => {
  it.each([['✓ Saved', 'success'], ['⚠ story_conflict', 'error'], ['✓ Free ticket issued', 'success'], ['Gmail disconnected', 'info'], ['Saved', 'success']] as const)('%s -> %s', (message, kind) => {
    expect(noticeKind(message)).toBe(kind);
  });
});
