import { NextResponse, after } from 'next/server';
import { createHash } from 'node:crypto';
import { hasDb } from '@/lib/server/db';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { sameOrigin } from '@/lib/server/origin';
import { notifyNewSubscriber } from '@/lib/server/notify';
import { readJsonObject, readTextBounded } from '@/lib/server/json-body';
import { requestSubscription, releaseSubscriptionRequest, confirmSubscription, consentPage, siteUrl, unsubscribeQuery } from '@/lib/server/marketing-preferences';
import { takeEmailBudget, sendProviderEmail } from '@/lib/server/email-outbox';
import { escapeEmailHtml, renderEmailLetterhead } from '@/lib/server/email-letterhead';

export const dynamic = 'force-dynamic';
// Public role: request an opt-in or confirm one. Double opt-in: a sign-up stays
// pending until the emailed link is used, and the JSON answer is identical for
// new, pending and already-confirmed addresses so it reveals nothing about the list.
// Public-form confirmation email is capped per address (one per 24h) and per day.
const CONFIRM_DAILY_LIMIT = Math.max(1, Number(process.env.SUBSCRIBE_CONFIRM_DAILY_LIMIT) || 300);
const ACK = { ok: true, pending: true };
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

async function sendConfirmation(email: string, token: string) {
  try {
    if (!(await takeEmailBudget('subscribe_confirm', CONFIRM_DAILY_LIMIT))) { await releaseSubscriptionRequest(email); console.warn('[subscribe] daily confirmation budget reached'); return; }
    const link = `${siteUrl()}/api/subscribe?token=${token}`;
    const text = `Please confirm that you want Urban Gang Tour event and tour updates at this address:\n\n${link}\n\nIf you did not ask for this, ignore this email and you will not be added.\nUrban Gang Tour · urbangangtour.co.ke`;
    const html = renderEmailLetterhead({ title: 'Confirm your subscription', contentHtml: `<p>Please confirm that you want Urban Gang Tour event and tour updates at this address.</p><p><a href="${escapeEmailHtml(link)}" style="color:#941358;font-weight:700">Confirm my subscription</a></p><p>If you did not ask for this, ignore this email and you will not be added.</p>` });
    const sent = await sendProviderEmail({ idempotencyKey: 'subscribe-confirm-' + createHash('sha256').update(token).digest('hex').slice(0, 40), to: email, subject: 'Confirm your Urban Gang Tour updates', text, html, headers: { 'List-Unsubscribe': `<${siteUrl()}/api/unsubscribe?${unsubscribeQuery(email)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
    if (!sent) await releaseSubscriptionRequest(email);
  } catch { console.error('[subscribe] confirmation dispatch failed'); }
}

// GET ?token=... shows a confirm button. It never changes anything itself, so a
// mail scanner that prefetches the link cannot confirm on the recipient's behalf.
export async function GET(req: Request) {
  if (!rateLimit('subc:' + clientIp(req), 20, 60_000, req)) return consentPage('Too many requests', '<p>Please wait a minute and try again.</p>', 429);
  const token = new URL(req.url).searchParams.get('token') || '';
  if (!TOKEN_RE.test(token)) return consentPage('Link not valid', '<p>This confirmation link is incomplete or has expired. Sign up again from the website.</p>', 400);
  return consentPage('Confirm your subscription', `<p>Confirm that you want Urban Gang Tour event and tour updates by email.</p><form method="post" action="/api/subscribe"><input type="hidden" name="token" value="${token}"><button type="submit">Confirm subscription</button></form>`);
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  if ((req.headers.get('content-type') || '').toLowerCase().startsWith('application/x-www-form-urlencoded')) return confirm(req);
  // Per device, not per IP — see lib/server/ratelimit.ts.
  if (!rateLimit('sub:' + clientIp(req), 5, 60_000, req)) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  const parsed = await readJsonObject(req, 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const body = parsed.value;
  if (Object.keys(body).some(k => k !== 'email')) return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  const { email } = body;
  if (typeof email !== 'string' || email.length>254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  }
  if (!hasDb() || !process.env.RESEND_API_KEY) return NextResponse.json({ error: 'unavailable' }, { status: 503 });
  const clean = email.trim().toLowerCase();
  try {
    const token = await requestSubscription(clean);
    if (token) after(() => sendConfirmation(clean, token));
  } catch { return NextResponse.json({ error: 'unavailable' }, { status: 503 }); }
  return NextResponse.json(ACK);
}

async function confirm(req: Request) {
  if (!rateLimit('subc:' + clientIp(req), 20, 60_000, req)) return consentPage('Too many requests', '<p>Please wait a minute and try again.</p>', 429);
  const raw = await readTextBounded(req, 512);
  if (!raw.ok) return consentPage('Link not valid', '<p>This confirmation request could not be read.</p>', raw.status);
  if (!hasDb()) return consentPage('Unavailable', '<p>Subscriptions are unavailable right now. Please try again later.</p>', 503);
  let email: string | null;
  try { email = await confirmSubscription(new URLSearchParams(raw.value).get('token')); }
  catch { return consentPage('Unavailable', '<p>Subscriptions are unavailable right now. Please try again later.</p>', 503); }
  if (!email) return consentPage('Link not valid', '<p>This confirmation link was already used or has expired. Sign up again from the website if you still want updates.</p>', 400);
  after(() => notifyNewSubscriber(email));
  return consentPage('You are subscribed', '<p>Thanks. We will send Urban Gang Tour event and tour updates to your inbox. Every email has an unsubscribe link.</p>');
}
