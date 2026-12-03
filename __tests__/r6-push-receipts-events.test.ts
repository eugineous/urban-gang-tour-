import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Postgres store is exercised against a recording fake of the db helpers.
const db = vi.hoisted(() => ({ calls: [] as { sql: string; params: unknown[] }[], rows: [] as unknown[] }));
vi.mock('@/lib/server/db', () => ({
  q: async (sql: string, params: unknown[] = []) => { db.calls.push({ sql, params }); return db.rows; },
  qSchema: async (sql: string) => { db.calls.push({ sql, params: [] }); },
  hasDb: () => true,
}));

import {
  base64UrlDecode, base64UrlEncode, DAILY_EVENT_DROP_CAP, endpointHash, eventDropPayload, postgresPushStore, pushConfigState,
  sendBreakingPush, sendEventDropPush, validPushEndpoint,
  type DeliveryReceipt, type EventDrop, type PushStore, type PushTopic, type SendKind, type StoredSubscription,
} from '@/lib/server/push';

const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
async function vapidEnv() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { UGT_VAPID_PUBLIC_KEY: base64UrlEncode(concat(new Uint8Array([4]), base64UrlDecode(jwk.x!)!, base64UrlDecode(jwk.y!)!)), UGT_VAPID_PRIVATE_KEY: jwk.d! };
}
async function keys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  return { p256dh: base64UrlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), auth: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16))) };
}

function memoryStore() {
  const subs = new Map<string, StoredSubscription>();
  const sends = new Map<string, { topic: PushTopic; kind?: SendKind; approvedBy?: string; cursor: string; status: 'sending' | 'done' }>();
  const receipts: (DeliveryReceipt & { sendId: string })[] = [];
  const store: PushStore = {
    async upsert({ endpoint, keys, topics }) { subs.set(endpointHash(endpoint), { hash: endpointHash(endpoint), endpoint, keys, topics }); },
    async topicsFor(endpoint) { return subs.get(endpointHash(endpoint))?.topics ?? null; },
    async remove(endpoint) { subs.delete(endpointHash(endpoint)); },
    async claimSend({ id, topic, cap, kind, approvedBy }) {
      const existing = sends.get(id);
      if (existing) return { id, cursor: existing.cursor, status: existing.status };
      if ([...sends.values()].filter(s => s.topic === topic).length >= cap) return null;
      sends.set(id, { topic, kind, approvedBy, cursor: '', status: 'sending' });
      return { id, cursor: '', status: 'sending' };
    },
    async page(topic, after, limit) { return [...subs.values()].filter(s => s.topics.includes(topic) && s.hash > after).sort((a, b) => a.hash.localeCompare(b.hash)).slice(0, limit); },
    async recordBatch({ sendId, cursor, done, gone, receipts: batch = [] }) {
      receipts.push(...batch.map(r => ({ ...r, sendId })));
      for (const hash of gone) subs.delete(hash);
      const send = sends.get(sendId);
      if (send) { send.cursor = cursor; send.status = done ? 'done' : 'sending'; }
    },
  };
  return { store, subs, sends, receipts };
}

const drop = (id: string, extra: Partial<EventDrop> = {}): EventDrop => ({ id, slug: `event-${id}`, title: `Campus Rave ${id}`, summary: 'Saturday, Nairobi', approvedBy: 'Lucy Ogunde', ...extra });

beforeEach(() => { db.calls.length = 0; db.rows = []; });

describe('push stays dormant until the owner adds VAPID keys', () => {
  it('reports push_not_configured, push_storage_unavailable or ready', async () => {
    const env = await vapidEnv();
    expect(pushConfigState(true, {})).toBe('push_not_configured');
    expect(pushConfigState(true, { UGT_VAPID_PUBLIC_KEY: 'short', UGT_VAPID_PRIVATE_KEY: 'bad' })).toBe('push_not_configured');
    expect(pushConfigState(false, env)).toBe('push_storage_unavailable');
    expect(pushConfigState(true, env)).toBe('ready');
  });

  it('sends nothing and makes no network call without keys', async () => {
    const { store, sends } = memoryStore();
    const fetcher = vi.fn() as unknown as typeof fetch;
    expect(await sendEventDropPush(drop('a'), { store, fetcher, env: {} })).toEqual({ ok: false, reason: 'push_unavailable' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(sends.size).toBe(0);
  });
});

describe('delivery receipts', () => {
  it('records one receipt per delivery with the push service HTTP status, then deletes a 404/410 subscription', async () => {
    const env = await vapidEnv();
    const { store, subs, receipts, sends } = memoryStore();
    for (const name of ['ok', 'gone', 'missing', 'flaky']) await store.upsert({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: await keys(), topics: ['ke'] });
    const status: Record<string, number> = { ok: 201, gone: 410, missing: 404, flaky: 503 };
    const fetcher = (async (url: string) => new Response(null, { status: status[url.split('/').pop()!] })) as unknown as typeof fetch;
    const result = await sendBreakingPush({ id: 'r1', slug: 'r1', title: 'Story', edition: 'kenya', approvedBy: 'eugine-micah' }, { store, fetcher, env });
    expect(result).toEqual({ ok: true, topic: 'ke', delivered: 1, removed: 2, failed: 1, done: true });
    const byEndpoint = Object.fromEntries(receipts.map(r => [r.hash, r.status]));
    expect(byEndpoint).toEqual({
      [endpointHash('https://fcm.googleapis.com/fcm/send/ok')]: 201,
      [endpointHash('https://fcm.googleapis.com/fcm/send/gone')]: 410,
      [endpointHash('https://fcm.googleapis.com/fcm/send/missing')]: 404,
      [endpointHash('https://fcm.googleapis.com/fcm/send/flaky')]: 503,
    });
    expect([...subs.values()].map(s => s.endpoint).sort()).toEqual(['https://fcm.googleapis.com/fcm/send/flaky', 'https://fcm.googleapis.com/fcm/send/ok']);
    // The send records who approved it and what kind it was.
    expect([...sends.values()][0]).toMatchObject({ kind: 'breaking', approvedBy: 'eugine-micah' });
    // Receipts never carry the endpoint URL itself.
    expect(JSON.stringify(receipts)).not.toContain('fcm.googleapis.com');
  });

  it('writes receipts before deleting gone subscriptions in Postgres, and prunes old receipts when done', async () => {
    const tally = { delivered: 1, removed: 1, failed: 0, statuses: { '201': 1, '410': 1 } };
    await postgresPushStore.recordBatch({ sendId: 's1', cursor: 'h2', done: true, tally, succeeded: ['h1'], gone: ['h2'], failed: [], receipts: [{ hash: 'h1', status: 201 }, { hash: 'h2', status: 410 }] });
    const sql = db.calls.map(c => c.sql.replace(/\s+/g, ' ').trim());
    const insert = sql.findIndex(s => s.startsWith('INSERT INTO push_receipts'));
    const remove = sql.findIndex(s => s.startsWith('DELETE FROM push_subscriptions'));
    expect(insert).toBeGreaterThanOrEqual(0);
    expect(insert).toBeLessThan(remove);
    expect(db.calls[insert].params).toEqual(['s1', ['h1', 'h2'], [201, 410]]);
    expect(sql.some(s => s.startsWith('UPDATE push_subscriptions p SET last_status=r.s'))).toBe(true);
    expect(sql.at(-1)).toMatch(/^DELETE FROM push_receipts WHERE created_at < now\(\) - make_interval/);
  });

  it('stores the kind and approving host on the send claim', async () => {
    db.rows = [{ id: 'x', cursor: '', status: 'sending' }];
    await postgresPushStore.claimSend({ id: 'x', storyId: 'event:e1', topic: 'events', cap: 3, kind: 'event', approvedBy: 'Lucy Ogunde' });
    const claim = db.calls.find(c => c.sql.includes('INSERT INTO push_sends'))!;
    expect(claim.sql).toContain('kind,approved_by');
    expect(claim.params).toEqual(['x', 'event:e1', 'events', 3, 'event', 'Lucy Ogunde']);
    const schema = db.calls.find(c => c.sql.includes('CREATE TABLE IF NOT EXISTS push_subscriptions'))!.sql;
    for (const column of ['endpoint TEXT', 'p256dh', 'auth', 'topics TEXT[]', 'created_at', 'last_success_at', 'failures']) expect(schema).toContain(column);
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS push_receipts');
  });
});

describe('event-drop push', () => {
  it('goes only to Events subscribers, opens the event page and is tagged by event', async () => {
    const env = await vapidEnv();
    const { store, receipts, sends } = memoryStore();
    await store.upsert({ endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/events-fan', keys: await keys(), topics: ['events'] });
    await store.upsert({ endpoint: 'https://fcm.googleapis.com/fcm/send/news-only', keys: await keys(), topics: ['ke', 'ea', 'global'] });
    const urls: string[] = [];
    const fetcher = (async (url: string) => { urls.push(url); return new Response(null, { status: 201 }); }) as unknown as typeof fetch;
    expect(await sendEventDropPush(drop('e1'), { store, fetcher, env })).toEqual({ ok: true, topic: 'events', delivered: 1, removed: 0, failed: 0, done: true });
    expect(urls).toEqual(['https://updates.push.services.mozilla.com/wpush/v2/events-fan']);
    expect(receipts.map(r => r.status)).toEqual([201]);
    expect([...sends.values()][0]).toMatchObject({ topic: 'events', kind: 'event', approvedBy: 'Lucy Ogunde' });
    expect(await sendEventDropPush(drop('e1'), { store, fetcher, env })).toEqual({ ok: false, reason: 'already_sent' });
    const payload = eventDropPayload(drop('e1', { image: 'https://other.example/poster.jpg' }));
    expect(payload).toEqual({ title: 'New event: Campus Rave e1', body: 'Saturday, Nairobi', url: '/events/event-e1?utm_source=push&utm_medium=web_push', tag: expect.stringMatching(/^event-[0-9a-f]{24}$/) });
    expect(payload.tag.length).toBeLessThanOrEqual(32);
  });

  it('requires a host approver, a real event slug and permitted content', async () => {
    const env = await vapidEnv();
    const { store, sends } = memoryStore();
    const fetcher = (async () => { throw new Error('must not send'); }) as unknown as typeof fetch;
    for (const approvedBy of ['', 'system', 'cron', 'content-announcements', 'Newsroom', 'Hype Ola', 'organizer']) {
      expect(await sendEventDropPush(drop('x', { approvedBy }), { store, fetcher, env }), approvedBy).toEqual({ ok: false, reason: 'not_approved' });
    }
    for (const slug of ['', '../admin', 'https://evil.example', 'Event Name']) {
      expect(await sendEventDropPush(drop('x', { slug }), { store, fetcher, env }), slug).toEqual({ ok: false, reason: 'invalid_story' });
    }
    expect(await sendEventDropPush(drop('x', { title: 'Betika jackpot night' }), { store, fetcher, env })).toEqual({ ok: false, reason: 'blocked_content' });
    expect(await sendEventDropPush(drop('x', { summary: 'Sponsored by SportPesa' }), { store, fetcher, env })).toEqual({ ok: false, reason: 'blocked_content' });
    expect(sends.size).toBe(0);
  });

  it('caps event drops per day on the events topic without touching edition budgets', async () => {
    const env = await vapidEnv();
    const { store } = memoryStore();
    const fetcher = (async () => new Response(null, { status: 201 })) as unknown as typeof fetch;
    for (let i = 0; i < DAILY_EVENT_DROP_CAP; i++) expect((await sendEventDropPush(drop('d' + i), { store, fetcher, env })).ok).toBe(true);
    expect(await sendEventDropPush(drop('d9'), { store, fetcher, env })).toEqual({ ok: false, reason: 'daily_cap' });
    expect((await sendBreakingPush({ id: 'b1', slug: 'b1', title: 'Story', edition: 'kenya', approvedBy: 'Eugine Micah' }, { store, fetcher, env })).ok).toBe(true);
  });
});

describe('subscription endpoints cannot be used for SSRF', () => {
  it('accepts only https endpoints on real push services', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc123',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QAbc-123',
      'https://wns2-par02p.notify.windows.com/w/?token=abc',
    ]) expect(validPushEndpoint(ok), ok).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc123',
      'https://fcm.googleapis.com.evil.example/fcm/send/x',
      'https://evilfcm.googleapis.com/fcm/send/abc',
      'https://169.254.169.254/latest/meta-data/x',
      'https://localhost/fcm/send/abcdefghijk',
      'https://user:pw@fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://push.apple.com.evil.example/abcdefgh',
      'https://urbangangtour.co.ke/api/admin/whatever',
    ]) expect(validPushEndpoint(bad), bad).toBe(false);
  });
});

describe('no automatic public push', () => {
  it('the content-announcements cron and its dispatcher never send a push', () => {
    for (const file of ['app/api/internal/cron/content-announcements/route.ts', 'lib/server/content-automation.ts']) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/sendBreakingPush|sendEventDropPush|from ['"]@\/lib\/server\/push['"]/);
    }
  });
});
