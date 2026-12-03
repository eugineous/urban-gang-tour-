import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { isSafeEventPathSegment, matchEventRoute } from '@/lib/server/event-route';

const state = vi.hoisted(() => ({ q: vi.fn(), truth: vi.fn() }));
vi.mock('@/lib/server/db', () => ({ q: state.q, hasDb: () => true }));
vi.mock('@/lib/server/catalog', () => ({ formatEventDate: (d: string) => d }));
vi.mock('@/lib/server/event-truth', () => ({ resolveEventTruth: state.truth }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404'); }, permanentRedirect: (url: string) => { throw new Error('redirect ' + url); }, usePathname: () => '/events/campus-rave' }));
import EventPage from '@/app/events/[slug]/page';

const canonical = { id: 'show-2026', slug: 'urban-gang-live' };

describe('event canonical route contract', () => {
  it('keeps a canonical slug canonical even if an old id has the same shape', () => {
    expect(matchEventRoute('urban-gang-live', canonical, { id: 'urban-gang-live', slug: 'old-show' }))
      .toEqual({ kind: 'canonical', event: canonical });
  });

  it('marks a public legacy id for a canonical redirect', () => {
    expect(matchEventRoute('show-2026', null, canonical))
      .toEqual({ kind: 'redirect', event: canonical });
  });

  it('does not create a redirect for an unknown id or a blank legacy slug', () => {
    expect(matchEventRoute('missing-event', null, null)).toEqual({ kind: 'not_found' });
    expect(matchEventRoute('legacy-row', null, { id: 'legacy-row', slug: '' })).toEqual({ kind: 'not_found' });
  });

  it('rejects malformed path parameters before a database lookup can be used', () => {
    for (const value of ['', '../admin', 'has space', 'UPPERCASE', 'x'.repeat(81)]) {
      expect(isSafeEventPathSegment(value)).toBe(false);
      expect(matchEventRoute(value, canonical, canonical)).toEqual({ kind: 'not_found' });
    }
  });
});

describe('event page ticket panel (Release 4)', () => {
  const now = Date.parse('2026-12-03T09:00:00+03:00');
  const row = { id: 'evt-campus', slug: 'campus-rave', kind: 'ticketed', partner_details: null, name: 'Campus Rave', event_date: '2026-12-20', event_time: '4:00 PM', venue: 'KICC', city: 'Nairobi', accent: '', image: '', description: '', tiers: [{ name: 'Regular', price: 1500 }, { name: 'VIP', price: 4000 }, { name: 'Early bird', price: 1000 }], status: 'published', previous_start_at: null };
  const truthTiers = [
    { name: 'Regular', price: 1500, capacity: 200, remaining: 150, sold: 50, sellable: true, per_order_min: 1, per_order_max: 20 },
    { name: 'VIP', price: 4000, capacity: 20, remaining: 6, sold: 14, sellable: true, per_order_min: 1, per_order_max: 4 },
    { name: 'Early bird', price: 1000, capacity: 50, remaining: 0, sold: 50, sellable: false, per_order_min: 1, per_order_max: 10 },
  ];
  const params = { params: Promise.resolve({ slug: row.slug }) };
  const offers = (html: string) => {
    const graph = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1])).find((item) => item['@type'] === 'Event');
    return graph?.offers as { name: string; price: string }[] | undefined;
  };
  beforeEach(() => {
    vi.clearAllMocks(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(now);
    state.q.mockResolvedValue([row]);
    state.truth.mockResolvedValue({ isSellable: true, onlineCheckoutAvailable: true, isSoldOut: false, minPrice: 1000, tiers: truthTiers });
  });

  it('replaces select-and-redirect with steppers on the server tiers, matching the Event offers', async () => {
    const html = renderToStaticMarkup(await EventPage(params));
    expect(html).toContain('data-ticket-panel');
    expect(html.match(/aria-label="One more ticket"/g)).toHaveLength(2);
    expect(html).toContain('KES 1,500'); expect(html).toContain('KES 4,000');
    expect(html).toContain('Only 6 left');
    expect(html).toContain('Sold out'); expect(html).toContain('Join waitlist');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Select Tickets<\/button>/);
    expect(html).toContain('Get tickets');
    expect(html).not.toContain('/events?event=');
    expect(html).not.toContain('event-ticket-dock');
    // JSON-LD offers still list exactly the sellable server tiers at server prices.
    expect(offers(html)).toEqual([
      expect.objectContaining({ name: 'Regular', price: '1500', availability: 'https://schema.org/InStock' }),
      expect.objectContaining({ name: 'VIP', price: '4000', availability: 'https://schema.org/InStock' }),
    ]);
  });

  it('keeps the informational aside, without a purchase panel, when online checkout is closed', async () => {
    state.truth.mockResolvedValue({ isSellable: true, onlineCheckoutAvailable: false, isSoldOut: false, minPrice: 1000, tiers: truthTiers });
    const html = renderToStaticMarkup(await EventPage(params));
    expect(html).not.toContain('data-ticket-panel');
    expect(html).not.toContain('One more ticket');
    expect(html).toContain('Online ticket payments unavailable');
    expect(html).toContain('href="/contact-us"');
    expect(offers(html)).toBeUndefined();
  });

  it('shows no panel for an event whose availability is unknown', async () => {
    state.truth.mockResolvedValue(null);
    const html = renderToStaticMarkup(await EventPage(params));
    expect(html).not.toContain('data-ticket-panel');
    expect(html).toContain('Tickets not on sale');
  });
});
