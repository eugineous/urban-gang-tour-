import { NextResponse } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { readTextBounded } from '@/lib/server/json-body';
import { verifyUnsubscribe, unsubscribeMarketing, consentPage } from '@/lib/server/marketing-preferences';

export const dynamic = 'force-dynamic';
// Public role: anyone holding a signed per-address link (newsletter footer or
// List-Unsubscribe header). The HMAC is the authority, so no origin or session
// is required: RFC 8058 one-click POSTs come from mail providers' servers.
// GET  ?u=&t=  -> confirmation page; never changes anything (link scanners).
// POST ?u=&t=  body List-Unsubscribe=One-Click -> 200 {ok}
// POST form u,t (from the GET page)            -> confirmation page
// Bad or missing signature -> 400. Mail-provider servers carry no device cookie,
// so the per-IP budget is sized for one provider relaying many recipients.
const LIMIT = 120;
const tooMany = () => NextResponse.json({ error: 'too_many_requests' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } });
const escapeAttr = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, '');

export async function GET(req: Request) {
  if (!rateLimit('unsub:' + clientIp(req), LIMIT, 60_000, req)) return tooMany();
  const url = new URL(req.url), u = url.searchParams.get('u'), t = url.searchParams.get('t');
  if (!verifyUnsubscribe(u, t)) return consentPage('Link not valid', '<p>This unsubscribe link is incomplete. Reply to any newsletter or email admin@urbangangtour.co.ke and we will remove you.</p>', 400);
  return consentPage('Unsubscribe from marketing emails', `<p>Stop Urban Gang Tour newsletters and event updates to this address? Order receipts and tickets you buy are still sent.</p><form method="post" action="/api/unsubscribe"><input type="hidden" name="u" value="${escapeAttr(u!)}"><input type="hidden" name="t" value="${escapeAttr(t!)}"><button type="submit">Unsubscribe</button></form>`);
}

export async function POST(req: Request) {
  if (!rateLimit('unsub:' + clientIp(req), LIMIT, 60_000, req)) return tooMany();
  const raw = await readTextBounded(req, 1024);
  if (!raw.ok) return NextResponse.json({ error: raw.error }, { status: raw.status, headers: { 'Cache-Control': 'no-store' } });
  const url = new URL(req.url), form = new URLSearchParams(raw.value);
  const oneClick = form.get('List-Unsubscribe') === 'One-Click';
  const email = verifyUnsubscribe(form.get('u') ?? url.searchParams.get('u'), form.get('t') ?? url.searchParams.get('t'));
  if (!email) return oneClick ? NextResponse.json({ error: 'invalid_link' }, { status: 400, headers: { 'Cache-Control': 'no-store' } }) : consentPage('Link not valid', '<p>This unsubscribe link is incomplete. Email admin@urbangangtour.co.ke and we will remove you.</p>', 400);
  if (!hasDb()) return NextResponse.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  try { await unsubscribeMarketing(email, oneClick ? 'one_click' : 'link'); }
  catch { return oneClick ? NextResponse.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }) : consentPage('Unavailable', '<p>We could not process this right now. Please try again shortly.</p>', 503); }
  return oneClick ? NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } }) : consentPage('You are unsubscribed', '<p>This address will not receive Urban Gang Tour newsletters or marketing updates. You can sign up again on the website at any time.</p>');
}
