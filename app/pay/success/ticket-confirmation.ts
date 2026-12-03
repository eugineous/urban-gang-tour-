// Server-side shaping of the ticket confirmation shown on /pay/success.
// Everything returned here is rendered into the page of a buyer who holds the
// order's bearer reference, so it carries public event facts, the ticket
// lines and at most a MASKED email hint - never a full email or phone.
import { eventDateLabel, googleCalendarUrl, icsPath, whatsappShareUrl, eventLocation } from '@/app/api/calendar/event-calendar';
import type { TicketEventFacts } from '@/lib/server/tickets';

export type TicketConfirmation = {
  eventName: string;
  dateLabel: string;
  timeLabel: string;
  location: string;
  lines: { name: string; qty: number }[];
  ticketCount: number;
  /** e.g. 'j•••@gmail.com'; null when the order has no email. */
  emailHint: string | null;
  eventUrl: string;
  googleCalendarUrl: string | null;
  icsUrl: string | null;
  whatsappUrl: string;
};

/** 'jane.doe@gmail.com' -> 'j•••@gmail.com'. Returns null for anything that is not a plausible address. */
export function maskEmail(value: unknown): string | null {
  const email = String(value ?? '').trim();
  const at = email.lastIndexOf('@');
  if (at < 1 || at !== email.indexOf('@') || email.length > 254) return null;
  const domain = email.slice(at + 1);
  if (!/^[^\s@]+\.[^\s@]+$/.test(domain)) return null;
  return `${Array.from(email)[0]}•••@${domain}`;
}

type TicketLine = { eventId: string; tierIndex: number; qty: number; name: string };

/** Ticket lines of an order (`ticket:<event>:<tier>`), or [] when there are none or the items are unreadable. */
export function orderTicketLines(items: unknown): TicketLine[] {
  let parsed: unknown;
  try { parsed = typeof items === 'string' ? JSON.parse(items) : items; } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const lines: TicketLine[] = [];
  for (const item of parsed) {
    if (!item || typeof item.id !== 'string' || !item.id.startsWith('ticket:')) continue;
    const [, eventId, tier, ...extra] = item.id.split(':');
    const qty = Number(item.qty);
    if (!eventId || !/^\d+$/.test(tier || '') || extra.length || !Number.isSafeInteger(qty) || qty < 1 || qty > 1000) continue;
    const name = String(typeof item.name === 'string' ? item.name : '').split(' - ').pop()!.trim().slice(0, 80) || 'Ticket';
    lines.push({ eventId, tierIndex: Number(tier), qty, name });
  }
  return lines;
}

/** Group by tier name so '2 × Regular, 1 × VIP' reads naturally. */
function groupLines(lines: TicketLine[]) {
  const map = new Map<string, number>();
  for (const line of lines) map.set(line.name, (map.get(line.name) || 0) + line.qty);
  return [...map].map(([name, qty]) => ({ name, qty }));
}

export function buildTicketConfirmation(
  order: { items?: unknown; email?: unknown },
  facts: TicketEventFacts,
): TicketConfirmation | null {
  const lines = orderTicketLines(order.items).filter(line => line.eventId === facts.id || facts.id.startsWith('mkt-'));
  if (!lines.length) return null;
  const dateLabel = eventDateLabel(facts.isoDate);
  const google = googleCalendarUrl(facts);
  return {
    eventName: facts.name,
    dateLabel,
    timeLabel: String(facts.time || '').trim().slice(0, 40),
    location: eventLocation(facts),
    lines: groupLines(lines),
    ticketCount: lines.reduce((n, line) => n + line.qty, 0),
    emailHint: maskEmail(order.email),
    eventUrl: facts.url,
    googleCalendarUrl: google,
    icsUrl: google ? icsPath(facts.id) : null,
    whatsappUrl: whatsappShareUrl({ name: facts.name, url: facts.url, dateLabel: google ? dateLabel : undefined }),
  };
}
