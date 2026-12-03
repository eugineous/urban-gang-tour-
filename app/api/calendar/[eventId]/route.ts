import { rateLimit, clientIp, PUBLIC_READ_NETWORK_LIMIT } from '@/lib/server/ratelimit';
import { ticketEventFacts } from '@/lib/server/tickets';
import { buildEventIcs } from '../event-calendar';

// Add-to-calendar download for one publicly visible event.
// Roles: public (anon). Returns only public event facts (name, date, time,
// venue, public page URL); never order, ticket or customer data.
// GET /api/calendar/<eventId> -> 200 text/calendar (RFC 5545, CRLF,
//   DTSTART;TZID=Africa/Nairobi when the event has a start time, otherwise an
//   all-day DATE event)
// 400 invalid_event | unexpected_param:<name>, 404 not_found (unknown, draft,
// cancelled or undated event), 429 too_many_requests, 503 unavailable.
// No query parameters are accepted.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EVENT_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const errorHeaders = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };
const fail = (error: string, status: number) => new Response(JSON.stringify({ error }), { status, headers: errorHeaders });

export async function GET(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  // Crowd tier: a whole venue's confirmation pages may download at once.
  if (!rateLimit('calendar:' + clientIp(req), 30, 60_000, req, PUBLIC_READ_NETWORK_LIMIT)) return fail('too_many_requests', 429);
  for (const key of new URL(req.url).searchParams.keys()) return fail(`unexpected_param:${key.slice(0, 40)}`, 400);
  const { eventId: raw } = await params;
  let eventId = '';
  try { eventId = decodeURIComponent(raw || ''); } catch { return fail('invalid_event', 400); }
  eventId = eventId.replace(/\.ics$/i, '');
  if (!EVENT_ID_RE.test(eventId)) return fail('invalid_event', 400);

  let facts;
  try {
    facts = await ticketEventFacts(eventId, eventId.startsWith('mkt-') ? eventId : null);
  } catch {
    return fail('unavailable', 503);
  }
  const ics = facts ? buildEventIcs(facts) : null;
  if (!facts || !ics) return fail('not_found', 404);
  const filename = 'urban-gang-tour-' + eventId.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 60) + '.ics';
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
