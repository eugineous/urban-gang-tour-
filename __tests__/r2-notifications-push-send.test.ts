import { describe, expect, it } from 'vitest';
import { base64UrlDecode, base64UrlEncode, DAILY_BREAKING_CAP, endpointHash, isPushApprover, sendBreakingPush, type BreakingStory, type PushStore, type PushTopic, type SendTally, type StoredSubscription } from '@/lib/server/push';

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

/** In-memory PushStore with the same semantics as the Postgres one. */
function memoryStore() {
  const subs = new Map<string, StoredSubscription & { failures: number }>();
  const sends = new Map<string, { topic: PushTopic; cursor: string; status: 'sending' | 'done'; tally: SendTally }>();
  const store: PushStore = {
    async upsert({ endpoint, keys, topics }) { subs.set(endpointHash(endpoint), { hash: endpointHash(endpoint), endpoint, keys, topics, failures: 0 }); },
    async topicsFor(endpoint) { return subs.get(endpointHash(endpoint))?.topics ?? null; },
    async remove(endpoint) { subs.delete(endpointHash(endpoint)); },
    async claimSend({ id, topic, cap }) {
      const existing = sends.get(id);
      if (existing) return { id, cursor: existing.cursor, status: existing.status };
      if ([...sends.values()].filter(s => s.topic === topic).length >= cap) return null;
      sends.set(id, { topic, cursor: '', status: 'sending', tally: { delivered: 0, removed: 0, failed: 0, statuses: {} } });
      return { id, cursor: '', status: 'sending' };
    },
    async page(topic, after, limit) { return [...subs.values()].filter(s => s.topics.includes(topic) && s.hash > after).sort((a, b) => a.hash.localeCompare(b.hash)).slice(0, limit); },
    async recordBatch({ sendId, cursor, done, tally, gone, failed, succeeded }) {
      for (const hash of gone) subs.delete(hash);
      for (const hash of succeeded) { const s = subs.get(hash); if (s) s.failures = 0; }
      for (const hash of failed) { const s = subs.get(hash); if (s && ++s.failures >= 5) subs.delete(hash); }
      const send = sends.get(sendId);
      if (!send) return;
      send.cursor = cursor; send.status = done ? 'done' : 'sending';
      send.tally.delivered += tally.delivered; send.tally.removed += tally.removed; send.tally.failed += tally.failed;
      for (const [k, v] of Object.entries(tally.statuses)) send.tally.statuses[k] = (send.tally.statuses[k] || 0) + v;
    },
  };
  return { store, subs, sends };
}

const story = (id: string, edition: BreakingStory['edition'] = 'kenya'): BreakingStory => ({ id, slug: id, title: `Story ${id}`, standfirst: 'What happened', edition, approvedBy: 'Eugine Micah' });

describe('sendBreakingPush', () => {
  it('delivers encrypted VAPID requests, records receipts and deletes a subscription answered with 410', async () => {
    const env = await vapidEnv();
    const { store, subs, sends } = memoryStore();
    await store.upsert({ endpoint: 'https://fcm.googleapis.com/fcm/send/live-one', keys: await keys(), topics: ['ke'] });
    await store.upsert({ endpoint: 'https://fcm.googleapis.com/fcm/send/gone-one', keys: await keys(), topics: ['ke', 'ea'] });
    await store.upsert({ endpoint: 'https://fcm.googleapis.com/fcm/send/other-edition', keys: await keys(), topics: ['global'] });
    const requests: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => { requests.push({ url, init }); return new Response(null, { status: url.endsWith('gone-one') ? 410 : 201 }); }) as unknown as typeof fetch;
    const result = await sendBreakingPush(story('a'), { store, fetcher, env });
    expect(result).toEqual({ ok: true, topic: 'ke', delivered: 1, removed: 1, failed: 0, done: true });
    expect(requests.map(r => r.url).sort()).toEqual(['https://fcm.googleapis.com/fcm/send/gone-one', 'https://fcm.googleapis.com/fcm/send/live-one']);
    const headers = requests[0].init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    expect(headers.Urgency).toBe('high');
    expect(headers.TTL).toBe('21600');
    expect((requests[0].init.body as Uint8Array).length).toBeGreaterThan(86 + 16);
    expect([...subs.values()].map(s => s.endpoint).sort()).toEqual(['https://fcm.googleapis.com/fcm/send/live-one', 'https://fcm.googleapis.com/fcm/send/other-edition']);
    expect([...sends.values()][0].tally.statuses).toEqual({ '201': 1, '410': 1 });
  });

  it('refuses the fourth breaking send of the day for a topic with daily_cap, and never resends a story', async () => {
    const env = await vapidEnv();
    const { store } = memoryStore();
    const fetcher = (async () => new Response(null, { status: 201 })) as unknown as typeof fetch;
    for (let i = 0; i < DAILY_BREAKING_CAP; i++) expect((await sendBreakingPush(story('s' + i), { store, fetcher, env })).ok).toBe(true);
    expect(await sendBreakingPush(story('s9'), { store, fetcher, env })).toEqual({ ok: false, reason: 'daily_cap' });
    expect(await sendBreakingPush(story('s0'), { store, fetcher, env })).toEqual({ ok: false, reason: 'already_sent' });
    // Another edition has its own budget.
    expect((await sendBreakingPush(story('ea1', 'east-africa'), { store, fetcher, env })).ok).toBe(true);
  });

  it('accepts only the two hosts as approvers', () => {
    for (const ok of ['Eugine Micah', 'Lucy Ogunde', '  lucy   ogunde ', 'EUGINE MICAH', 'eugine-micah', 'lucy-ogunde']) expect(isPushApprover(ok), ok).toBe(true);
    for (const bad of ['Newsroom', 'system', 'Urban News', 'Admin', '', 'Lucy', 'Eugine Micah & Lucy Ogunde', 42, null]) expect(isPushApprover(bad), String(bad)).toBe(false);
  });

  it('needs owner keys, host approval and permitted content before anything is sent', async () => {
    const env = await vapidEnv();
    const { store, sends } = memoryStore();
    const fetcher = (async () => { throw new Error('must not send'); }) as unknown as typeof fetch;
    expect(await sendBreakingPush(story('x'), { store, fetcher, env: {} })).toEqual({ ok: false, reason: 'push_unavailable' });
    for (const approvedBy of [' ', 'Newsroom', 'system', 'Urban News', 'cron', 'Eugine', 'Eugine Micah bot', 'eugine-micah-2', undefined as unknown as string]) {
      expect(await sendBreakingPush({ ...story('x'), approvedBy }, { store, fetcher, env }), String(approvedBy)).toEqual({ ok: false, reason: 'not_approved' });
    }
    expect(await sendBreakingPush({ ...story('x'), title: 'Tushinde Bingo jackpot tonight' }, { store, fetcher, env })).toEqual({ ok: false, reason: 'blocked_content' });
    expect(await sendBreakingPush({ ...story('x'), edition: 'mars' as never }, { store, fetcher, env })).toEqual({ ok: false, reason: 'invalid_story' });
    expect(sends.size).toBe(0);
  });

  it('resumes from its cursor in bounded batches and retires endpoints that keep failing', async () => {
    const env = await vapidEnv();
    const { store, subs } = memoryStore();
    for (let i = 0; i < 5; i++) await store.upsert({ endpoint: `https://fcm.googleapis.com/fcm/send/reader-${i}`, keys: await keys(), topics: ['global'] });
    let calls = 0;
    const fetcher = (async () => { calls++; return new Response(null, { status: 201 }); }) as unknown as typeof fetch;
    const first = await sendBreakingPush(story('g', 'global'), { store, fetcher, env, batchSize: 2 });
    expect(first).toMatchObject({ ok: true, delivered: 2, done: false });
    const second = await sendBreakingPush(story('g', 'global'), { store, fetcher, env, batchSize: 2 });
    expect(second).toMatchObject({ ok: true, delivered: 2, done: false });
    const third = await sendBreakingPush(story('g', 'global'), { store, fetcher, env, batchSize: 2 });
    expect(third).toMatchObject({ ok: true, delivered: 1, done: true });
    expect(calls).toBe(5);
    expect(await sendBreakingPush(story('g', 'global'), { store, fetcher, env, batchSize: 2 })).toEqual({ ok: false, reason: 'already_sent' });

    const failing = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch;
    await store.upsert({ endpoint: 'https://fcm.googleapis.com/fcm/send/flaky', keys: await keys(), topics: ['ea'] });
    // Five separate approved stories (cap bypassed in this store) each fail once.
    const uncapped: PushStore = { ...store, claimSend: async ({ id }) => ({ id, cursor: '', status: 'sending' }) };
    for (let i = 0; i < 4; i++) await sendBreakingPush(story('f' + i, 'east-africa'), { store: uncapped, fetcher: failing, env });
    expect([...subs.values()].some(s => s.endpoint.endsWith('flaky'))).toBe(true);
    await sendBreakingPush(story('f4', 'east-africa'), { store: uncapped, fetcher: failing, env });
    expect([...subs.values()].some(s => s.endpoint.endsWith('flaky'))).toBe(false);
  });
});
