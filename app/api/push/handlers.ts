import { NextResponse } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { readJsonObject } from '@/lib/server/json-body';
import { sameOrigin } from '@/lib/server/origin';
import { postgresPushStore, pushConfigState, validPushEndpoint, validPushKeys, validTopics, type PushStore, type PushTopic } from '@/lib/server/push';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';

// Shared by app/api/push/{subscribe,unsubscribe}/route.ts. The store is
// injectable so tests exercise the real validation without a database.

// Public role (anon), rate-limited per device with a network backstop.
// Contract:
//   POST /api/push/subscribe
//   { subscription: { endpoint, expirationTime?: number|null, keys: { p256dh, auth } },
//     topics?: ('ke'|'ea'|'global'|'events')[], replaces?: string }
//   -> 200 { ok: true } | 400 invalid_request | 403 bad_origin | 429
//    | 503 { error: 'push_unavailable', reason?: 'push_not_configured' | 'push_storage_unavailable' }
// Endpoints must be https on a real push service (FCM, Mozilla autopush,
// Apple web push, Windows WNS), so the sender can never be aimed elsewhere (SSRF).
// `replaces` is used by the service worker's pushsubscriptionchange handler:
// the new endpoint inherits the old endpoint's topics, then the old one is
// removed. Endpoints must belong to a real browser push service. Unknown
// fields are rejected. Nothing here can send a notification.
export async function subscribeHandler(req: Request, store: PushStore = postgresPushStore) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  if (!rateLimit('pushsub:' + clientIp(req), 10, 60_000, req)) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  const parsed = await readJsonObject(req, 4096);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const body = parsed.value;
  if (Object.keys(body).some(k => !['subscription', 'topics', 'replaces'].includes(k))) return invalid();
  const sub = body.subscription;
  if (!sub || typeof sub !== 'object' || Array.isArray(sub)) return invalid();
  const s = sub as Record<string, unknown>;
  if (Object.keys(s).some(k => !['endpoint', 'expirationTime', 'keys'].includes(k))) return invalid();
  if (s.expirationTime !== undefined && s.expirationTime !== null && (typeof s.expirationTime !== 'number' || !Number.isFinite(s.expirationTime))) return invalid();
  if (!validPushEndpoint(s.endpoint) || !validPushKeys(s.keys)) return invalid();
  if (body.topics !== undefined && !validTopics(body.topics)) return invalid();
  if (body.replaces !== undefined && !validPushEndpoint(body.replaces)) return invalid();
  if (body.topics === undefined && body.replaces === undefined) return invalid();
  const state = pushConfigState(hasDb());
  if (state !== 'ready') return NextResponse.json({ error: 'push_unavailable', reason: state }, { status: 503 });
  try {
    let topics = body.topics as PushTopic[] | undefined;
    if (!topics && typeof body.replaces === 'string') topics = await store.topicsFor(body.replaces) ?? undefined;
    // A replacement for an unknown endpoint carries no consent to copy: refuse it.
    if (!topics) return invalid();
    await store.upsert({ endpoint: s.endpoint, keys: s.keys, topics });
    if (typeof body.replaces === 'string' && body.replaces !== s.endpoint) await store.remove(body.replaces);
  } catch { return NextResponse.json({ error: 'push_unavailable' }, { status: 503 }); }
  return NextResponse.json({ ok: true });
}

// Public role (anon), rate-limited. Contract:
//   POST /api/push/unsubscribe { endpoint } -> 200 { ok: true }
// Always answers ok for a well-formed endpoint, whether or not it was stored,
// so the endpoint reveals nothing about the subscriber list. Knowing an
// endpoint (a capability URL only its browser holds) is the authority.
export async function unsubscribeHandler(req: Request, store: PushStore = postgresPushStore) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  if (!rateLimit('pushunsub:' + clientIp(req), 10, 60_000, req)) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  const parsed = await readJsonObject(req, 2048);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const body = parsed.value;
  if (Object.keys(body).some(k => k !== 'endpoint') || !validPushEndpoint(body.endpoint)) return invalid();
  if (!hasDb()) return NextResponse.json({ error: 'push_unavailable' }, { status: 503 });
  try { await store.remove(body.endpoint); }
  catch { return NextResponse.json({ error: 'push_unavailable' }, { status: 503 }); }
  return NextResponse.json({ ok: true });
}

const invalid = () => NextResponse.json({ error: 'invalid_request' }, { status: 400 });
