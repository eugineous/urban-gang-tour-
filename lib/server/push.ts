// Urban News Web Push: subscriptions, VAPID (RFC 8292) and aes128gcm payload
// encryption (RFC 8291 / RFC 8188), implemented with WebCrypto only so it runs
// unchanged in the Cloudflare Worker and in Node for tests. No dependency.
//
// Roles:
//  - Public (anon): subscribe/unsubscribe through /api/push/* (rate-limited,
//    validated). A subscription is an opaque browser endpoint, not contact info.
//  - Server only: sendBreakingPush() and sendEventDropPush(). There is
//    deliberately no public route that sends. Callers must pass an item a host
//    approved: approvedBy must be Eugine Micah or Lucy Ogunde (isPushApprover),
//    resolved by the caller from the signed-in session (lib/server/news-hosts.ts),
//    never from a request body. Automated discovery, cron jobs and the social
//    content-announcements job never grant a public alert (AGENTS.md).
//
// Keys: UGT_VAPID_PUBLIC_KEY (base64url, 65-byte uncompressed P-256 point) and
// UGT_VAPID_PRIVATE_KEY (base64url, 32-byte scalar) are Worker secrets held by
// the owner. When either is missing or malformed, push is dormant end to end:
// pushConfigState() is 'push_not_configured', /api/push/config reports
// { enabled:false, reason:'push_not_configured' }, the opt-in card never
// renders and every send returns push_unavailable without touching the network.
//
// Receipts: push_sends holds one row per (item, topic) send with per-status
// totals; push_receipts holds one row per delivery attempt with the push
// service's HTTP status (201 = accepted). Receipts are kept for 30 days.
import { createHash } from 'node:crypto';
import { q, qSchema } from '@/lib/server/db';
import { siteUrl } from '@/lib/server/marketing-preferences';
import { plainText } from '@/app/_components/Notify/plain-text';
import { NEWS_AUTHORS } from '@/lib/shared/urban-news-editing';

export const PUSH_TOPICS = ['ke', 'ea', 'global', 'events'] as const;
export type PushTopic = (typeof PUSH_TOPICS)[number];
export type PushEdition = 'kenya' | 'east-africa' | 'global';
/** Owner-approved suggestion: at most three public breaking alerts per topic per Nairobi day. */
export const DAILY_BREAKING_CAP = 3;
/** Event drops go only to the 'events' topic, under the same suggested daily cap (owner to confirm). */
export const DAILY_EVENT_DROP_CAP = 3;
/** Delivery receipts older than this are pruned when a send finishes. */
export const RECEIPT_RETENTION_DAYS = 30;
const RECORD_SIZE = 4096;
const MAX_PAYLOAD_BYTES = 3000;
const JWT_TTL_SECONDS = 12 * 60 * 60;

// ---------------------------------------------------------------- encoding --

const encoder = new TextEncoder();

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(value: string): Uint8Array | null {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(value)) return null;
  const clean = value.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  if (clean.length % 4 === 1) return null;
  try {
    const binary = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch { return null; }
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

const subtle = () => globalThis.crypto.subtle;

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, data));
}

/** HKDF (RFC 5869) with SHA-256, for outputs up to one hash block. */
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const prk = await hmac(salt, ikm);
  return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, length);
}

// ------------------------------------------------------------------- VAPID --

export type VapidConfig = { publicKey: string; publicBytes: Uint8Array; privateJwk: JsonWebKey; subject: string };

/** Reads the owner's VAPID pair. Returns null (push disabled) unless both are valid. */
export function vapidConfig(env: Record<string, string | undefined> = process.env): VapidConfig | null {
  const publicKey = (env.UGT_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (env.UGT_VAPID_PRIVATE_KEY || '').trim();
  if (!publicKey || !privateKey) return null;
  const pub = base64UrlDecode(publicKey);
  const priv = base64UrlDecode(privateKey);
  if (!pub || pub.length !== 65 || pub[0] !== 4 || !priv || priv.length !== 32) return null;
  const subjectRaw = (env.UGT_VAPID_SUBJECT || '').trim();
  const subject = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subjectRaw) || /^https:\/\/[^\s]+$/.test(subjectRaw) ? subjectRaw : siteUrl();
  return {
    publicKey: base64UrlEncode(pub),
    publicBytes: pub,
    subject,
    privateJwk: { kty: 'EC', crv: 'P-256', x: base64UrlEncode(pub.slice(1, 33)), y: base64UrlEncode(pub.slice(33, 65)), d: base64UrlEncode(priv), ext: true },
  };
}

/** The public half only. Safe for the browser (applicationServerKey). */
export function vapidPublicKey(): string | null { return vapidConfig()?.publicKey ?? null; }

/**
 * Why push is (or is not) live, without revealing which secret is wrong.
 * 'push_not_configured': the owner has not installed a valid VAPID pair yet.
 * 'push_storage_unavailable': keys are present but no database is configured.
 */
export type PushConfigState = 'ready' | 'push_not_configured' | 'push_storage_unavailable';
export function pushConfigState(hasDatabase: boolean, env: Record<string, string | undefined> = process.env): PushConfigState {
  if (!vapidConfig(env)) return 'push_not_configured';
  return hasDatabase ? 'ready' : 'push_storage_unavailable';
}

/** ES256 JWT for the push service's origin (RFC 8292). WebCrypto returns raw r||s, which is JWS form. */
export async function vapidAuthorization(endpoint: string, config: VapidConfig, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = base64UrlEncode(encoder.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSeconds + JWT_TTL_SECONDS, sub: config.subject })));
  const key = await subtle().importKey('jwk', config.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = new Uint8Array(await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(`${header}.${claims}`)));
  return `vapid t=${header}.${claims}.${base64UrlEncode(signature)}, k=${config.publicKey}`;
}

// -------------------------------------------------------------- aes128gcm --

export type PushKeys = { p256dh: string; auth: string };

/**
 * Encrypts one payload for one subscriber (RFC 8291). A fresh ephemeral ECDH
 * key and salt per message. Single record, no padding, delimiter 0x02.
 */
export async function encryptPayload(payload: Uint8Array, keys: PushKeys, salt: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): Promise<Uint8Array> {
  const uaPublic = base64UrlDecode(keys.p256dh);
  const authSecret = base64UrlDecode(keys.auth);
  if (!uaPublic || uaPublic.length !== 65 || uaPublic[0] !== 4 || !authSecret || authSecret.length !== 16) throw new Error('invalid_subscription_keys');
  if (payload.length > MAX_PAYLOAD_BYTES) throw new Error('payload_too_large');
  const local = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPublic = new Uint8Array(await subtle().exportKey('raw', local.publicKey));
  const uaKey = await subtle().importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);
  const aesKey = await subtle().importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, concat(payload, new Uint8Array([2]))));
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

// ------------------------------------------------------ subscription input --

/**
 * Only real browser push services. The server POSTs to the stored endpoint, so
 * an arbitrary URL here would turn the sender into an open request relay.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/, /^(?:[a-z0-9-]+\.)*push\.apple\.com$/];

export function validPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 20 || value.length > 1024) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && (url.port === '' || url.port === '443') && PUSH_HOSTS.some(rule => rule.test(url.hostname));
  } catch { return false; }
}

export function validPushKeys(value: unknown): value is PushKeys {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = value as Record<string, unknown>;
  if (Object.keys(keys).some(k => k !== 'p256dh' && k !== 'auth')) return false;
  const p = typeof keys.p256dh === 'string' && keys.p256dh.length <= 100 ? base64UrlDecode(keys.p256dh) : null;
  const a = typeof keys.auth === 'string' && keys.auth.length <= 40 ? base64UrlDecode(keys.auth) : null;
  return !!p && p.length === 65 && p[0] === 4 && !!a && a.length === 16;
}

export function validTopics(value: unknown): value is PushTopic[] {
  return Array.isArray(value) && value.length > 0 && value.length <= PUSH_TOPICS.length
    && value.every(t => typeof t === 'string' && (PUSH_TOPICS as readonly string[]).includes(t))
    && new Set(value).size === value.length;
}

export const endpointHash = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');

// --------------------------------------------------------------- the store --

export type StoredSubscription = { hash: string; endpoint: string; keys: PushKeys; topics: PushTopic[] };
export type SendClaim = { id: string; cursor: string; status: 'sending' | 'done' };
export type SendTally = { delivered: number; removed: number; failed: number; statuses: Record<string, number> };
export type SendKind = 'breaking' | 'event';
/** One delivery attempt: the subscription (by endpoint hash, never the endpoint) and the push service's HTTP status (0 = network error). */
export type DeliveryReceipt = { hash: string; status: number };

export interface PushStore {
  upsert(sub: { endpoint: string; keys: PushKeys; topics: PushTopic[] }): Promise<void>;
  topicsFor(endpoint: string): Promise<PushTopic[] | null>;
  remove(endpoint: string): Promise<void>;
  /** Claims a send under the daily cap. null = cap reached. Existing claims are returned unchanged. */
  claimSend(input: { id: string; storyId: string; topic: PushTopic; cap: number; kind?: SendKind; approvedBy?: string }): Promise<SendClaim | null>;
  page(topic: PushTopic, after: string, limit: number): Promise<StoredSubscription[]>;
  recordBatch(input: { sendId: string; cursor: string; done: boolean; tally: SendTally; succeeded: string[]; gone: string[]; failed: string[]; receipts?: DeliveryReceipt[] }): Promise<void>;
}

let schemaReady: Promise<void> | undefined;
export function ensurePushSchema(): Promise<void> {
  if (!schemaReady) schemaReady = qSchema(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint_hash TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
      topics TEXT[] NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_success_at TIMESTAMPTZ, last_status INT, failures INT NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS push_subscriptions_topics ON push_subscriptions USING GIN (topics);
    CREATE TABLE IF NOT EXISTS push_sends (
      id TEXT PRIMARY KEY, story_id TEXT NOT NULL, topic TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'sending',
      cursor TEXT NOT NULL DEFAULT '', delivered INT NOT NULL DEFAULT 0, removed INT NOT NULL DEFAULT 0, failed INT NOT NULL DEFAULT 0,
      statuses JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS push_sends_topic_day ON push_sends(topic, created_at);
    ALTER TABLE push_sends ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'breaking';
    ALTER TABLE push_sends ADD COLUMN IF NOT EXISTS approved_by TEXT;
    CREATE TABLE IF NOT EXISTS push_receipts (
      send_id TEXT NOT NULL, endpoint_hash TEXT NOT NULL, status INT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (send_id, endpoint_hash)
    );
    CREATE INDEX IF NOT EXISTS push_receipts_created ON push_receipts(created_at)
  `).catch(error => { schemaReady = undefined; throw error; });
  return schemaReady;
}

export const postgresPushStore: PushStore = {
  async upsert({ endpoint, keys, topics }) {
    await ensurePushSchema();
    await q(`INSERT INTO push_subscriptions(endpoint_hash,endpoint,p256dh,auth,topics) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(endpoint_hash) DO UPDATE SET p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth, topics=EXCLUDED.topics, updated_at=now(), failures=0`,
      [endpointHash(endpoint), endpoint, keys.p256dh, keys.auth, topics]);
  },
  async topicsFor(endpoint) {
    await ensurePushSchema();
    const rows = await q<{ topics: string[] }>('SELECT topics FROM push_subscriptions WHERE endpoint_hash=$1', [endpointHash(endpoint)]);
    const topics = rows[0]?.topics;
    return validTopics(topics) ? topics : null;
  },
  async remove(endpoint) {
    await ensurePushSchema();
    await q('DELETE FROM push_subscriptions WHERE endpoint_hash=$1', [endpointHash(endpoint)]);
  },
  async claimSend({ id, storyId, topic, cap, kind = 'breaking', approvedBy }) {
    await ensurePushSchema();
    // One statement: the cap counts sends created today in Nairobi. The
    // GitHub Actions job runs with a concurrency group, so sends are serial.
    const inserted = await q<{ id: string; cursor: string; status: string }>(`INSERT INTO push_sends(id,story_id,topic,kind,approved_by)
      SELECT $1,$2,$3,$5,$6 WHERE (SELECT count(*) FROM push_sends WHERE topic=$3
        AND (created_at AT TIME ZONE 'Africa/Nairobi')::date=(now() AT TIME ZONE 'Africa/Nairobi')::date) < $4
      ON CONFLICT(id) DO NOTHING RETURNING id,cursor,status`, [id, storyId, topic, cap, kind, approvedBy ?? null]);
    const row = inserted[0] ?? (await q<{ id: string; cursor: string; status: string }>('SELECT id,cursor,status FROM push_sends WHERE id=$1', [id]))[0];
    return row ? { id: row.id, cursor: row.cursor, status: row.status === 'done' ? 'done' : 'sending' } : null;
  },
  async page(topic, after, limit) {
    await ensurePushSchema();
    const rows = await q<{ endpoint_hash: string; endpoint: string; p256dh: string; auth: string; topics: string[] }>(
      'SELECT endpoint_hash,endpoint,p256dh,auth,topics FROM push_subscriptions WHERE $1=ANY(topics) AND endpoint_hash>$2 ORDER BY endpoint_hash LIMIT $3', [topic, after, limit]);
    return rows.map(r => ({ hash: r.endpoint_hash, endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth }, topics: (r.topics || []).filter((t): t is PushTopic => (PUSH_TOPICS as readonly string[]).includes(t)) }));
  },
  async recordBatch({ sendId, cursor, done, tally, succeeded, gone, failed, receipts = [] }) {
    // Receipts first, so a 404/410 is on record even though its subscription is deleted below.
    if (receipts.length) {
      await q(`INSERT INTO push_receipts(send_id,endpoint_hash,status)
        SELECT $1, r.h, r.s FROM unnest($2::text[], $3::int[]) AS r(h, s)
        ON CONFLICT(send_id,endpoint_hash) DO UPDATE SET status=EXCLUDED.status, created_at=now()`,
        [sendId, receipts.map(r => r.hash), receipts.map(r => r.status)]);
      await q(`UPDATE push_subscriptions p SET last_status=r.s FROM unnest($1::text[], $2::int[]) AS r(h, s) WHERE p.endpoint_hash=r.h`,
        [receipts.map(r => r.hash), receipts.map(r => r.status)]);
    }
    if (gone.length) await q('DELETE FROM push_subscriptions WHERE endpoint_hash=ANY($1::text[])', [gone]);
    if (succeeded.length) await q('UPDATE push_subscriptions SET last_success_at=now(), failures=0 WHERE endpoint_hash=ANY($1::text[])', [succeeded]);
    // Persistently failing endpoints are retired after five consecutive failures.
    if (failed.length) {
      await q('UPDATE push_subscriptions SET failures=failures+1 WHERE endpoint_hash=ANY($1::text[])', [failed]);
      await q('DELETE FROM push_subscriptions WHERE endpoint_hash=ANY($1::text[]) AND failures>=5', [failed]);
    }
    await q(`UPDATE push_sends SET cursor=$2, status=$3, delivered=delivered+$4, removed=removed+$5, failed=failed+$6,
      statuses=(SELECT COALESCE(jsonb_object_agg(k, COALESCE((statuses->>k)::int,0)+COALESCE((($7::jsonb)->>k)::int,0)),'{}'::jsonb)
        FROM (SELECT jsonb_object_keys(statuses) AS k UNION SELECT jsonb_object_keys($7::jsonb)) keys),
      finished_at=CASE WHEN $3='done' THEN now() ELSE finished_at END WHERE id=$1`,
      [sendId, cursor, done ? 'done' : 'sending', tally.delivered, tally.removed, tally.failed, JSON.stringify(tally.statuses)]);
    if (done) await q('DELETE FROM push_receipts WHERE created_at < now() - make_interval(days => $1::int)', [RECEIPT_RETENTION_DAYS]);
  },
};

// -------------------------------------------------------- story → payload --

/** Plain reader text: no HTML, entities, or markdown marks ever reach a notification. */
export const pushText = plainText;

// Owner rule: no gambling, betting or adult content anywhere, ever.
const BLOCKED = /\b(?:betting|betika|sportpesa|odibets|mozzart\s?bet|bet365|1xbet|betway|casino|jackpots?|gambl\w*|tushinde|bingo|lotto|lottery|aviator\s+game|porn\w*|xxx|onlyfans|nsfw|nudes?|escorts?)\b/i;
export const blockedPushContent = (...parts: string[]) => parts.some(part => BLOCKED.test(part));

/**
 * Only the two hosts may approve a public alert. Accepts their exact name or
 * author slug (case and spacing aside); "Newsroom", "system", a cron job or an
 * automated pipeline is never an approver.
 */
/**
 * Owner decision, 3 December 2026: the site runs autonomously, so the engine's
 * autopilot (lib/server/news-engine/autopilot.ts) may also send an alert. It is
 * recorded under this name in push_sends.approved_by, never under a host's name.
 */
export const AUTOPILOT_PUSH_APPROVER = 'Urban News autopilot';
const PUSH_APPROVERS = new Set([...Object.values(NEWS_AUTHORS).flatMap(author => [author.name.toLowerCase(), author.slug]), AUTOPILOT_PUSH_APPROVER.toLowerCase()]);
export function isPushApprover(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 80) return false;
  return PUSH_APPROVERS.has(value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase());
}

export function editionTopic(edition: PushEdition): PushTopic {
  return edition === 'east-africa' ? 'ea' : edition === 'global' ? 'global' : 'ke';
}

export type BreakingStory = {
  id: string;
  slug: string;
  title: string;
  standfirst?: string;
  edition: PushEdition;
  /** Host who approved the public alert: "Eugine Micah" or "Lucy Ogunde" (or their author slug). Anything else is refused. */
  approvedBy: string;
  /** Optional owned/licensed image path on this site. Third-party URLs are ignored. */
  image?: string;
};

export function breakingPayload(story: BreakingStory) {
  const slug = typeof story.slug === 'string' && /^[a-z0-9][a-z0-9-]{0,180}$/.test(story.slug) ? story.slug : '';
  const tag = 'story-' + createHash('sha256').update(String(story.id)).digest('hex').slice(0, 24);
  const image = typeof story.image === 'string' && /^\/(?:assets|media-library|design-assets)\/[A-Za-z0-9/_.-]{1,200}$/.test(story.image) ? story.image : undefined;
  return {
    title: pushText(`Breaking: ${story.title}`, 110),
    body: pushText(story.standfirst || 'Read the full story on Urban News.', 180),
    url: slug ? `/news/${slug}?utm_source=push&utm_medium=web_push` : '/news',
    tag,
    ...(image ? { image } : {}),
  };
}

// ---------------------------------------------------------------- sending --

type DeliveryResult = { hash: string; status: number };

async function deliver(sub: StoredSubscription, body: Uint8Array, topicHeader: string, config: VapidConfig, fetcher: typeof fetch): Promise<DeliveryResult> {
  try {
    const encrypted = await encryptPayload(body, sub.keys);
    const response = await fetcher(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthorization(sub.endpoint, config),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(6 * 60 * 60),
        Urgency: 'high',
        Topic: topicHeader,
      },
      body: encrypted,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    void response.body?.cancel().catch(() => {});
    return { hash: sub.hash, status: response.status };
  } catch (error) {
    // Keys that cannot encrypt can never deliver: retire the subscription.
    return { hash: sub.hash, status: error instanceof Error && error.message === 'invalid_subscription_keys' ? 410 : 0 };
  }
}

export type BreakingPushResult =
  | { ok: true; topic: PushTopic; delivered: number; removed: number; failed: number; done: boolean }
  | { ok: false; reason: 'push_unavailable' | 'not_approved' | 'blocked_content' | 'invalid_story' | 'daily_cap' | 'already_sent' };

type SendOptions = { store?: PushStore; fetcher?: typeof fetch; batchSize?: number; concurrency?: number; env?: Record<string, string | undefined> };

/**
 * Sends a host-approved breaking story to its edition's subscribers.
 *
 * Resumable and idempotent per (story, topic): each call delivers one batch
 * and stores a keyset cursor, so a Worker invocation stays well inside its
 * subrequest budget; call again until `done`. 404/410 delete the subscription.
 */
export async function sendBreakingPush(story: BreakingStory, options: SendOptions = {}): Promise<BreakingPushResult> {
  const config = vapidConfig(options.env ?? process.env);
  if (!config) return { ok: false, reason: 'push_unavailable' };
  if (!story || typeof story.id !== 'string' || !story.id || typeof story.title !== 'string' || !pushText(story.title, 200) || !['kenya', 'east-africa', 'global'].includes(story.edition)) return { ok: false, reason: 'invalid_story' };
  if (!isPushApprover(story.approvedBy)) return { ok: false, reason: 'not_approved' };
  if (blockedPushContent(story.title, story.standfirst || '', story.slug || '')) return { ok: false, reason: 'blocked_content' };
  const topic = editionTopic(story.edition);
  const sendId = createHash('sha256').update(`${story.id}\u0000${topic}`).digest('hex').slice(0, 32);
  return sendToTopic({ sendId, itemId: story.id, topic, cap: DAILY_BREAKING_CAP, kind: 'breaking', approvedBy: story.approvedBy, payload: breakingPayload(story) }, config, options);
}

// ------------------------------------------------------------ event drops --

export type EventDrop = {
  /** Stable event id (the same id always maps to the same send, so a retry never double-sends). */
  id: string;
  /** The public event page slug: the alert opens /events/<slug>. */
  slug: string;
  title: string;
  /** Short plain-text line, e.g. date and venue. Never prices invented for the alert. */
  summary?: string;
  /** Host who approved the drop alert, resolved from the session (lib/server/news-hosts.ts). */
  approvedBy: string;
  image?: string;
};

export function eventDropPayload(drop: EventDrop) {
  const tag = 'event-' + createHash('sha256').update(String(drop.id)).digest('hex').slice(0, 24);
  const image = typeof drop.image === 'string' && /^\/(?:assets|media-library|design-assets)\/[A-Za-z0-9/_.-]{1,200}$/.test(drop.image) ? drop.image : undefined;
  return {
    title: pushText(`New event: ${drop.title}`, 110),
    body: pushText(drop.summary || 'Details and tickets on Urban Gang Tour.', 180),
    url: `/events/${drop.slug}?utm_source=push&utm_medium=web_push`,
    tag,
    ...(image ? { image } : {}),
  };
}

/**
 * Sends a host-approved event drop to the 'events' topic only. Same rules as
 * breaking: owner keys, a host approver, permitted content, a daily cap and
 * resumable batches. Nothing calls this automatically; a host action must.
 */
export async function sendEventDropPush(drop: EventDrop, options: SendOptions = {}): Promise<BreakingPushResult> {
  const config = vapidConfig(options.env ?? process.env);
  if (!config) return { ok: false, reason: 'push_unavailable' };
  if (!drop || typeof drop.id !== 'string' || !drop.id || drop.id.length > 120 || typeof drop.title !== 'string' || !pushText(drop.title, 200)
    || typeof drop.slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,180}$/.test(drop.slug)
    || (drop.summary !== undefined && typeof drop.summary !== 'string')) return { ok: false, reason: 'invalid_story' };
  if (!isPushApprover(drop.approvedBy)) return { ok: false, reason: 'not_approved' };
  if (blockedPushContent(drop.title, drop.summary || '', drop.slug)) return { ok: false, reason: 'blocked_content' };
  const sendId = createHash('sha256').update(`event\u0000${drop.id}\u0000events`).digest('hex').slice(0, 32);
  return sendToTopic({ sendId, itemId: `event:${drop.id}`, topic: 'events', cap: DAILY_EVENT_DROP_CAP, kind: 'event', approvedBy: drop.approvedBy, payload: eventDropPayload(drop) }, config, options);
}

// ------------------------------------------------------------- send core --

async function sendToTopic(
  send: { sendId: string; itemId: string; topic: PushTopic; cap: number; kind: SendKind; approvedBy: string; payload: { tag: string } },
  config: VapidConfig,
  options: SendOptions,
): Promise<BreakingPushResult> {
  const store = options.store ?? postgresPushStore;
  const fetcher = options.fetcher ?? fetch;
  const batchSize = Math.min(500, Math.max(1, options.batchSize ?? 200));
  const concurrency = Math.min(20, Math.max(1, options.concurrency ?? 8));
  const { sendId, topic, payload } = send;
  const approvedBy = send.approvedBy.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const claim = await store.claimSend({ id: sendId, storyId: send.itemId, topic, cap: send.cap, kind: send.kind, approvedBy });
  if (!claim) return { ok: false, reason: 'daily_cap' };
  if (claim.status === 'done') return { ok: false, reason: 'already_sent' };

  const body = encoder.encode(JSON.stringify(payload));
  const subscribers = await store.page(topic, claim.cursor, batchSize);
  const results: DeliveryResult[] = [];
  for (let i = 0; i < subscribers.length; i += concurrency) {
    results.push(...await Promise.all(subscribers.slice(i, i + concurrency).map(sub => deliver(sub, body, payload.tag, config, fetcher))));
  }
  const tally: SendTally = { delivered: 0, removed: 0, failed: 0, statuses: {} };
  const succeeded: string[] = [], gone: string[] = [], failed: string[] = [];
  for (const { hash, status } of results) {
    tally.statuses[String(status)] = (tally.statuses[String(status)] || 0) + 1;
    if (status >= 200 && status < 300) { tally.delivered++; succeeded.push(hash); }
    else if (status === 404 || status === 410) { tally.removed++; gone.push(hash); }
    else { tally.failed++; failed.push(hash); }
  }
  const done = subscribers.length < batchSize;
  const cursor = subscribers.length ? subscribers[subscribers.length - 1].hash : claim.cursor;
  await store.recordBatch({ sendId, cursor, done, tally, succeeded, gone, failed, receipts: results.map(({ hash, status }) => ({ hash, status })) });
  return { ok: true, topic, delivered: tally.delivered, removed: tally.removed, failed: tally.failed, done };
}
