import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { subscribeHandler, unsubscribeHandler } from '@/app/api/push/handlers';
import { GET as config } from '@/app/api/push/config/route';
import { base64UrlDecode, base64UrlEncode, endpointHash, type PushStore, type PushTopic } from '@/lib/server/push';

const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
let ipCounter = 0;
const saved = { ...process.env };

async function enablePush() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  process.env.UGT_VAPID_PUBLIC_KEY = base64UrlEncode(concat(new Uint8Array([4]), base64UrlDecode(jwk.x!)!, base64UrlDecode(jwk.y!)!));
  process.env.UGT_VAPID_PRIVATE_KEY = jwk.d!;
  process.env.DATABASE_URL = 'postgres://unused.test/db';
}
async function keys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  return { p256dh: base64UrlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16))) };
}
function memory() {
  const rows = new Map<string, { endpoint: string; topics: PushTopic[] }>();
  const store = {
    upsert: async ({ endpoint, topics }) => { rows.set(endpointHash(endpoint), { endpoint, topics }); },
    topicsFor: async (endpoint) => rows.get(endpointHash(endpoint))?.topics ?? null,
    remove: async (endpoint) => { rows.delete(endpointHash(endpoint)); },
  } as PushStore;
  return { store, rows };
}
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => new Request('https://urbangangtour.co.ke' + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `198.51.100.${++ipCounter % 250}`, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
});
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/reader-endpoint-1';

beforeEach(() => { delete process.env.UGT_VAPID_PUBLIC_KEY; delete process.env.UGT_VAPID_PRIVATE_KEY; });
afterEach(() => { process.env = { ...saved }; });

describe('GET /api/push/config', () => {
  it('reports disabled until the owner installs VAPID keys, then exposes only the public key', async () => {
    const off = await (await config(new Request('https://urbangangtour.co.ke/api/push/config'))).json();
    expect(off).toEqual({ enabled: false, reason: 'push_not_configured' });
    await enablePush();
    const on = await (await config(new Request('https://urbangangtour.co.ke/api/push/config'))).json();
    // topics lists only topics with a host-approved sender: no 'events' until an event-drop action exists.
    expect(on).toEqual({ enabled: true, publicKey: process.env.UGT_VAPID_PUBLIC_KEY, topics: ['ke', 'ea', 'global'] });
    expect(JSON.stringify(on)).not.toContain(process.env.UGT_VAPID_PRIVATE_KEY);
  });
});

describe('POST /api/push/subscribe', () => {
  it('stores a valid browser subscription with its editions', async () => {
    await enablePush();
    const { store, rows } = memory();
    const res = await subscribeHandler(post('/api/push/subscribe', { subscription: { endpoint: ENDPOINT, expirationTime: null, keys: await keys() }, topics: ['ke', 'events'] }), store);
    expect(res.status).toBe(200);
    expect(rows.get(endpointHash(ENDPOINT))).toEqual({ endpoint: ENDPOINT, topics: ['ke', 'events'] });
  });

  it('rejects unexpected fields, foreign endpoints, bad keys and unknown topics', async () => {
    await enablePush();
    const { store, rows } = memory();
    const k = await keys();
    for (const body of [
      { subscription: { endpoint: ENDPOINT, keys: k }, topics: ['ke'], email: 'x@example.com' },
      { subscription: { endpoint: ENDPOINT, keys: k, extra: true }, topics: ['ke'] },
      { subscription: { endpoint: 'https://attacker.example/collect', keys: k }, topics: ['ke'] },
      { subscription: { endpoint: ENDPOINT, keys: { ...k, auth: 'AAAA' } }, topics: ['ke'] },
      { subscription: { endpoint: ENDPOINT, keys: k }, topics: ['betting'] },
      { subscription: { endpoint: ENDPOINT, keys: k } },
      { subscription: { endpoint: ENDPOINT, keys: k, expirationTime: 'soon' }, topics: ['ke'] },
    ]) expect((await subscribeHandler(post('/api/push/subscribe', body), store)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
    expect((await subscribeHandler(post('/api/push/subscribe', '[1]'), store)).status).toBe(400);
    expect(rows.size).toBe(0);
  });

  it('refuses cross-site posts and answers 503 while push is not configured', async () => {
    const { store } = memory();
    const body = { subscription: { endpoint: ENDPOINT, keys: await keys() }, topics: ['ke'] };
    expect((await subscribeHandler(post('/api/push/subscribe', body, { Origin: 'https://evil.example' }), store)).status).toBe(403);
    const dormant = await subscribeHandler(post('/api/push/subscribe', body), store);
    expect(dormant.status).toBe(503);
    expect(await dormant.json()).toEqual({ error: 'push_unavailable', reason: 'push_not_configured' });
  });

  it('moves editions to a rotated endpoint only when the old endpoint was subscribed', async () => {
    await enablePush();
    const { store, rows } = memory();
    await store.upsert({ endpoint: ENDPOINT, keys: await keys(), topics: ['global'] });
    const fresh = 'https://fcm.googleapis.com/fcm/send/reader-endpoint-2';
    expect((await subscribeHandler(post('/api/push/subscribe', { subscription: { endpoint: fresh, keys: await keys() }, replaces: ENDPOINT }), store)).status).toBe(200);
    expect([...rows.values()]).toEqual([{ endpoint: fresh, topics: ['global'] }]);
    expect((await subscribeHandler(post('/api/push/subscribe', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/unknown-3', keys: await keys() }, replaces: 'https://fcm.googleapis.com/fcm/send/never-seen' }), store)).status).toBe(400);
  });

  it('is rate limited per device', async () => {
    await enablePush();
    const { store } = memory();
    const headers = { 'CF-Connecting-IP': '203.0.113.77', Cookie: 'ugt_did=device-push-test-1' };
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await subscribeHandler(post('/api/push/subscribe', { subscription: { endpoint: ENDPOINT, keys: await keys() }, topics: ['ke'] }, headers), store)).status);
    expect(statuses.slice(0, 10).every(s => s === 200)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
  });
});

describe('POST /api/push/unsubscribe', () => {
  it('removes the endpoint and answers the same for unknown endpoints', async () => {
    await enablePush();
    const { store, rows } = memory();
    await store.upsert({ endpoint: ENDPOINT, keys: await keys(), topics: ['ke'] });
    expect((await unsubscribeHandler(post('/api/push/unsubscribe', { endpoint: ENDPOINT }), store)).status).toBe(200);
    expect(rows.size).toBe(0);
    expect(await (await unsubscribeHandler(post('/api/push/unsubscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/not-stored' }), store)).json()).toEqual({ ok: true });
    expect((await unsubscribeHandler(post('/api/push/unsubscribe', { endpoint: ENDPOINT, topics: ['ke'] }), store)).status).toBe(400);
    expect((await unsubscribeHandler(post('/api/push/unsubscribe', { endpoint: 'https://attacker.example/x' }), store)).status).toBe(400);
  });
});
