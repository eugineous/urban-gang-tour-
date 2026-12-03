// Pure calendar and share formatting for a ticketed event. No database, no
// customer data: every input here is public event information (name, date,
// time, venue, public page URL), so the output is safe on public endpoints.
//
// The .ics follows RFC 5545: CRLF line endings, 75-octet line folding, TEXT
// escaping, a DTSTAMP in UTC, and a VTIMEZONE component for the one TZID it
// references (Africa/Nairobi, fixed UTC+03:00, no daylight saving). When the
// event has no parseable start time it becomes an all-day event instead of
// inventing an hour.

export const EVENT_TIMEZONE = 'Africa/Nairobi';
export const SITE_ORIGIN = 'https://urbangangtour.co.ke';

export type CalendarEventFacts = {
  /** Stable public id (tour_events.id or a marketplace 'mkt-' id). */
  id: string;
  name: string;
  /** 'YYYY-MM-DD' in Nairobi local time, or null when the date is unknown. */
  isoDate: string | null;
  /** Free-text event_time as entered by an admin, e.g. '7PM', '19:00', '6:30 pm - late'. */
  time: string;
  venue: string;
  city: string;
  /** Absolute public event page URL. */
  url: string;
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validIsoDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Leading start time from free text. Accepts '19:00', '7pm', '7:30 PM',
 * '7.30pm', '19h00'. A bare number without am/pm or minutes ('7') is
 * ambiguous and returns null rather than guessing.
 */
export function parseStartTime(text: string | null | undefined): { hour: number; minute: number } | null {
  const m = /^\s*(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?![\d])/i.exec(String(text || ''));
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const meridiem = m[3] ? m[3].replace(/\./g, '').toLowerCase() : '';
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === 'pm' && hour !== 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  } else {
    if (m[2] === undefined) return null;
    if (hour > 23) return null;
  }
  return { hour, minute };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** '20261216T190000' local wall time, or null when date/time are not usable. */
export function localStart(facts: Pick<CalendarEventFacts, 'isoDate' | 'time'>): string | null {
  if (!validIsoDate(facts.isoDate)) return null;
  const t = parseStartTime(facts.time);
  if (!t) return null;
  return `${facts.isoDate.replaceAll('-', '')}T${pad(t.hour)}${pad(t.minute)}00`;
}

function nextDay(isoDate: string): string {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replaceAll('-', '');
}

export function escapeIcsText(text: string): string {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Fold to 75 octets per physical line (RFC 5545 section 3.1), never splitting a UTF-8 character. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  let out = '', bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) { out += '\r\n '; bytes = 1; }
    out += ch;
    bytes += size;
  }
  return out;
}

const utcStamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function eventLocation(facts: Pick<CalendarEventFacts, 'venue' | 'city'>): string {
  return [facts.venue, facts.city].map(s => String(s || '').trim()).filter(Boolean).filter((s, i, all) => all.indexOf(s) === i).join(', ');
}

/** RFC 5545 VCALENDAR text, or null when the event date is unknown. */
export function buildEventIcs(facts: CalendarEventFacts, now = new Date()): string | null {
  if (!validIsoDate(facts.isoDate)) return null;
  const start = localStart(facts);
  const location = eventLocation(facts);
  const description = (start
    ? 'Your Urban Gang Tour ticket is in My Tickets. End time to be confirmed on the event page. '
    : 'Start time to be confirmed on the event page. ') + facts.url;
  const timing = start
    ? [`DTSTART;TZID=${EVENT_TIMEZONE}:${start}`]
    : [`DTSTART;VALUE=DATE:${facts.isoDate.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${nextDay(facts.isoDate)}`];
  const timezone = start
    ? ['BEGIN:VTIMEZONE', `TZID:${EVENT_TIMEZONE}`, 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:EAT', 'END:STANDARD', 'END:VTIMEZONE']
    : [];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Urban Gang Tour//Tickets//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...timezone,
    'BEGIN:VEVENT',
    `UID:event-${escapeIcsText(facts.id)}@urbangangtour.co.ke`,
    `DTSTAMP:${utcStamp(now)}`,
    ...timing,
    `SUMMARY:${escapeIcsText(facts.name)}`,
    ...(location ? [`LOCATION:${escapeIcsText(location)}`] : []),
    `DESCRIPTION:${escapeIcsText(description)}`,
    `URL:${facts.url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/** Google Calendar "create event" link with the Nairobi time zone, or null without a date. */
export function googleCalendarUrl(facts: CalendarEventFacts): string | null {
  if (!validIsoDate(facts.isoDate)) return null;
  const start = localStart(facts);
  const dates = start ? `${start}/${start}` : `${facts.isoDate.replaceAll('-', '')}/${nextDay(facts.isoDate)}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: facts.name,
    dates,
    ...(start ? { ctz: EVENT_TIMEZONE } : {}),
    details: (start ? 'End time to be confirmed. ' : 'Start time to be confirmed. ') + facts.url,
    location: eventLocation(facts),
  });
  return 'https://calendar.google.com/calendar/render?' + params.toString();
}

/** Same-origin path of the downloadable .ics for this event. */
export function icsPath(eventId: string): string {
  return '/api/calendar/' + encodeURIComponent(eventId);
}

/** wa.me text share. Carries only public event facts, never order data. */
export function whatsappShareUrl(facts: Pick<CalendarEventFacts, 'name' | 'url'> & { dateLabel?: string }): string {
  const when = facts.dateLabel && facts.dateLabel !== 'TBA' ? ` on ${facts.dateLabel}` : '';
  return 'https://wa.me/?text=' + encodeURIComponent(`I'm going to ${facts.name}${when}! Get your tickets: ${facts.url}`);
}

/** Human date for summaries: 'Wed 16 Dec 2026' (UTC-anchored so it never shifts a day). */
export function eventDateLabel(isoDate: string | null): string {
  if (!validIsoDate(isoDate)) return 'Date to be confirmed';
  const d = new Date(isoDate + 'T00:00:00Z');
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
  const month = d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `${weekday} ${d.getUTCDate()} ${month} ${d.getUTCFullYear()}`;
}
