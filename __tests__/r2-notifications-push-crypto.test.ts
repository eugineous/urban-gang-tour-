import { describe, expect, it } from 'vitest';
import { base64UrlDecode, base64UrlEncode, blockedPushContent, breakingPayload, encryptPayload, pushText, vapidAuthorization, vapidConfig, validPushEndpoint, validPushKeys, validTopics } from '@/lib/server/push';

const subtle = crypto.subtle;
const concat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

export async function vapidPair() {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = await subtle.exportKey('jwk', pair.privateKey);
  const pub = concat(new Uint8Array([4]), base64UrlDecode(jwk.x!)!, base64UrlDecode(jwk.y!)!);
  return { env: { UGT_VAPID_PUBLIC_KEY: base64UrlEncode(pub), UGT_VAPID_PRIVATE_KEY: jwk.d! } as Record<string, string>, publicKey: pair.publicKey };
}

async function subscriber() {
  const pair = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { privateKey: pair.privateKey, raw, auth, keys: { p256dh: base64UrlEncode(raw), auth: base64UrlEncode(auth) } };
}

async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, data));
}
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) => (await hmac(await hmac(salt, ikm), concat(info, new Uint8Array([1])))).slice(0, len);

/** Independent RFC 8291 receiver, as a browser would decrypt. */
async function decrypt(body: Uint8Array, sub: Awaited<ReturnType<typeof subscriber>>) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  expect(rs).toBe(4096);
  expect(idlen).toBe(65);
  const asKey = await subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, sub.privateKey, 256));
  const te = new TextEncoder();
  const ikm = await hkdf(sub.auth, secret, concat(te.encode('WebPush: info\0'), sub.raw, asPublic), 32);
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('VAPID configuration', () => {
  it('stays disabled unless both owner secrets are present and well-formed', async () => {
    const { env } = await vapidPair();
    expect(vapidConfig({})).toBeNull();
    expect(vapidConfig({ UGT_VAPID_PUBLIC_KEY: env.UGT_VAPID_PUBLIC_KEY })).toBeNull();
    expect(vapidConfig({ ...env, UGT_VAPID_PRIVATE_KEY: 'short' })).toBeNull();
    expect(vapidConfig({ ...env, UGT_VAPID_PUBLIC_KEY: base64UrlEncode(new Uint8Array(65)) })).toBeNull();
    const config = vapidConfig(env)!;
    expect(config.publicKey).toBe(env.UGT_VAPID_PUBLIC_KEY);
    expect(config.subject).toMatch(/^https:\/\//);
    expect(JSON.stringify(config.publicKey)).not.toContain(env.UGT_VAPID_PRIVATE_KEY);
  });

  it('signs an ES256 JWT for the push service origin that verifies with the public key', async () => {
    const { env, publicKey } = await vapidPair();
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc123', vapidConfig({ ...env, UGT_VAPID_SUBJECT: 'mailto:alerts@example.com' })!, 1_800_000_000);
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(match).toBeTruthy();
    expect(match[4]).toBe(env.UGT_VAPID_PUBLIC_KEY);
    const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(match[2])!));
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_800_000_000 + 43_200, sub: 'mailto:alerts@example.com' });
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, base64UrlDecode(match[3])!, new TextEncoder().encode(`${match[1]}.${match[2]}`));
    expect(ok).toBe(true);
  });
});

describe('aes128gcm payload encryption', () => {
  it('round-trips through an independent RFC 8291 receiver with a fresh key per message', async () => {
    const sub = await subscriber();
    const message = JSON.stringify({ title: 'Breaking: Sauti Sol reunion', url: '/news/sauti-sol' });
    const one = await encryptPayload(new TextEncoder().encode(message), sub.keys);
    const two = await encryptPayload(new TextEncoder().encode(message), sub.keys);
    expect(await decrypt(one, sub)).toBe(message);
    expect(await decrypt(two, sub)).toBe(message);
    expect(base64UrlEncode(one.slice(21, 86))).not.toBe(base64UrlEncode(two.slice(21, 86)));
  });

  it('refuses malformed subscriber keys and oversized payloads', async () => {
    const sub = await subscriber();
    await expect(encryptPayload(new Uint8Array(4), { p256dh: 'AAAA', auth: sub.keys.auth })).rejects.toThrow('invalid_subscription_keys');
    await expect(encryptPayload(new Uint8Array(5000), sub.keys)).rejects.toThrow('payload_too_large');
  });
});

describe('subscription input', () => {
  it('accepts only real browser push services over HTTPS', () => {
    for (const ok of ['https://fcm.googleapis.com/fcm/send/abcdef123', 'https://updates.push.services.mozilla.com/wpush/v2/gAAAA', 'https://web.push.apple.com/QGuQyavXutnMH', 'https://wns2-par02p.notify.windows.com/w/?token=BQYAAA']) expect(validPushEndpoint(ok), ok).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/fcm/send/abcdef123', 'https://evil.example/fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/send/abc', 'https://user:pw@fcm.googleapis.com/fcm/send/x', 'https://fcm.googleapis.com:8443/fcm/send/abcdef', 'https://169.254.169.254/latest/meta-data', 42, 'https://fcm.googleapis.com/' + 'a'.repeat(1100)]) expect(validPushEndpoint(bad), String(bad)).toBe(false);
  });

  it('validates keys and editions strictly', async () => {
    const sub = await subscriber();
    expect(validPushKeys(sub.keys)).toBe(true);
    expect(validPushKeys({ ...sub.keys, extra: 1 })).toBe(false);
    expect(validPushKeys({ p256dh: sub.keys.p256dh, auth: 'AAAA' })).toBe(false);
    expect(validTopics(['ke', 'events'])).toBe(true);
    for (const bad of [[], ['ke', 'ke'], ['betting'], 'ke', [1]]) expect(validTopics(bad)).toBe(false);
  });
});

describe('alert text', () => {
  it('never lets raw formatting marks or entities reach a reader', () => {
    expect(pushText('**Nviiri** &amp; Bensoul&#39;s __new__ <b>single</b>', 200)).toBe('Nviiri & Bensoul\'s new single');
    expect(pushText('## Headline with [a link](https://x.example) &amp;amp; more', 200)).toBe('Headline with a link & more');
    expect(pushText('word '.repeat(80), 40).length).toBeLessThanOrEqual(40);
  });

  it('builds a same-site payload with a story tag and no third-party image', () => {
    const payload = breakingPayload({ id: 'story-1', slug: 'sauti-sol-reunion', title: '**Sauti Sol** reunite', standfirst: 'The band &amp; fans', edition: 'kenya', approvedBy: 'Eugine Micah', image: 'https://other-publisher.example/photo.jpg' });
    expect(payload.title).toBe('Breaking: Sauti Sol reunite');
    expect(payload.body).toBe('The band & fans');
    expect(payload.url).toMatch(/^\/news\/sauti-sol-reunion\?/);
    expect(payload.tag).toMatch(/^story-[0-9a-f]{24}$/);
    expect('image' in payload).toBe(false);
    expect(breakingPayload({ id: 'x', slug: '../../evil', title: 't', edition: 'global', approvedBy: 'Lucy Ogunde' }).url).toBe('/news');
  });

  it('blocks gambling, betting and adult content', () => {
    for (const text of ['Win big with SportPesa', 'Tushinde Bingo is back', 'New casino opens', 'Betting tips', 'OnlyFans leak']) expect(blockedPushContent(text), text).toBe(true);
    expect(blockedPushContent('BET Awards nominate Kenyan artist', 'Bien drops new album')).toBe(false);
  });
});
