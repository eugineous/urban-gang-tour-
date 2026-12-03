import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

type Listener = (event: any) => void;
type Tab = { url: string; focused?: boolean; navigated?: string };
type WindowClient = { readonly url: string; focus: () => Promise<WindowClient | undefined>; navigate: (url: string) => Promise<WindowClient | undefined> };
function worker(clients: Tab[] = []) {
  const listeners: Record<string, Listener> = {};
  const shown: { title: string; options: any }[] = [];
  const opened: string[] = [];
  const posted: { url: string; body: any }[] = [];
  const windows: WindowClient[] = clients.map((client): WindowClient => ({
    get url() { return client.url; },
    focus: async () => { client.focused = true; return windows.find(w => w.url === client.url); },
    navigate: async (url: string) => { client.navigated = url; client.url = url; return windows.find(w => w.url === url); },
  }));
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Response, Promise, JSON,
    self: {
      location: { origin: 'https://urbangangtour.co.ke' },
      addEventListener: (name: string, listener: Listener) => { listeners[name] = listener; },
      registration: {
        showNotification: async (title: string, options: any) => { shown.push({ title, options }); },
        pushManager: { subscribe: async () => ({ toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/new', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }) }) },
      },
      clients: { matchAll: async () => windows, openWindow: async (url: string) => { opened.push(url); } },
    },
    fetch: async (url: string, init: any) => { posted.push({ url, body: JSON.parse(init.body) }); return new Response('{}'); },
    caches: { open: async () => ({}), match: async () => undefined, keys: async () => [] },
  });
  const run = async (name: string, event: any) => { const pending: Promise<unknown>[] = []; listeners[name]({ ...event, waitUntil: (p: Promise<unknown>) => pending.push(p) }); await Promise.all(pending); };
  return { listeners, shown, opened, posted, run };
}
const pushEvent = (data: unknown) => ({ data: { json: () => (typeof data === 'string' ? JSON.parse(data) : data) } });

describe('service worker Breaking alerts', () => {
  it('bumps the release so installed browsers pick up push handling', () => {
    expect(readFileSync('public/sw.js', 'utf8')).toMatch(/const CACHE = 'ugt-urban-news-alerts-v\d+'/);
  });

  it('shows a plain-text notification tagged by story with the site icon and badge', async () => {
    const sw = worker();
    await sw.run('push', pushEvent({ title: '**Breaking:** Bien &amp; Aaron <b>reunite</b>', body: 'Read &#39;more&#39;', url: '/news/bien-aaron', tag: 'story-abc123', image: 'https://other-publisher.example/x.jpg' }));
    expect(sw.shown).toHaveLength(1);
    const [{ title, options }] = sw.shown;
    expect(title).toBe('Breaking: Bien & Aaron reunite');
    expect(options.body).toBe("Read 'more'");
    expect(options.tag).toBe('story-abc123');
    expect(options.icon).toBe('/icon-192.png');
    // Release 6: a dedicated white-on-transparent badge (Android draws badges from alpha only).
    expect(options.badge).toBe('/icon-badge-96.png');
    expect(options.data.url).toBe('https://urbangangtour.co.ke/news/bien-aaron');
    expect(options.image).toBeUndefined();
  });

  it('tags an event drop by event and opens the same-origin event page in a new window', async () => {
    const sw = worker([{ url: 'https://urbangangtour.co.ke/checkout' }]);
    await sw.run('push', pushEvent({ title: 'New event: Campus Rave', body: 'Saturday', url: '/events/campus-rave?utm_source=push&utm_medium=web_push', tag: 'event-0123456789abcdef01234567' }));
    expect(sw.shown[0].options.tag).toBe('event-0123456789abcdef01234567');
    expect(sw.shown[0].options.renotify).toBe(false);
    await sw.run('notificationclick', { notification: { close: () => {}, data: sw.shown[0].options.data } });
    expect(sw.opened).toEqual(['https://urbangangtour.co.ke/events/campus-rave?utm_source=push&utm_medium=web_push']);
  });

  it('precaches the badge and keeps notification icons on this site', () => {
    const source = readFileSync('public/sw.js', 'utf8');
    expect(source).toMatch(/const PRECACHE = \[[^\]]*'\/icon-badge-96\.png'/);
    expect(source).toMatch(/const PUSH_ICON = '\/icon-192\.png'/);
  });

  it('falls back safely for empty, malformed or off-site payloads', async () => {
    const sw = worker();
    await sw.run('push', { data: { json: () => { throw new Error('bad'); } } });
    await sw.run('push', pushEvent({ title: 'x', url: 'https://evil.example/phish', tag: '<script>' }));
    expect(sw.shown[0].title).toBe('Urban News');
    expect(sw.shown[1].options.data.url).toBe('https://urbangangtour.co.ke/news');
    expect(sw.shown[1].options.tag).toBe('urban-news');
  });

  it('focuses a tab already showing the story', async () => {
    const tabs: Tab[] = [{ url: 'https://urbangangtour.co.ke/news/bien-aaron' }];
    const sw = worker(tabs);
    let closed = 0;
    await sw.run('notificationclick', { notification: { close: () => { closed++; }, data: { url: 'https://urbangangtour.co.ke/news/bien-aaron' } } });
    expect(closed).toBe(1);
    expect(tabs[0].focused).toBe(true);
    expect(sw.opened).toEqual([]);
  });

  it('reuses a tab already reading Urban News, or opens a new window when none exists', async () => {
    const tabs: Tab[] = [{ url: 'https://urbangangtour.co.ke/news/global' }];
    const sw = worker(tabs);
    await sw.run('notificationclick', { notification: { close: () => {}, data: { url: 'https://urbangangtour.co.ke/news/x' } } });
    expect(tabs[0].navigated).toBe('https://urbangangtour.co.ke/news/x');
    expect(tabs[0].focused).toBe(true);
    expect(sw.opened).toEqual([]);
    const empty = worker();
    await empty.run('notificationclick', { notification: { close: () => {}, data: { url: 'https://evil.example/' } } });
    expect(empty.opened).toEqual(['https://urbangangtour.co.ke/news']);
  });

  it('never navigates a checkout, payment, cart, shop or account tab away; it opens a new window', async () => {
    for (const path of ['/checkout', '/pay/ORD-1', '/cart', '/shop/tee', '/account', '/my-tickets', '/', '/events/x', '/newsletter']) {
      const tabs: Tab[] = [{ url: 'https://urbangangtour.co.ke' + path }];
      const sw = worker(tabs);
      await sw.run('notificationclick', { notification: { close: () => {}, data: { url: 'https://urbangangtour.co.ke/news/x' } } });
      expect(tabs[0].navigated, path).toBeUndefined();
      expect(tabs[0].focused, path).toBeUndefined();
      expect(sw.opened, path).toEqual(['https://urbangangtour.co.ke/news/x']);
    }
  });

  it('prefers a news tab over the first open tab when both exist', async () => {
    const tabs: Tab[] = [{ url: 'https://urbangangtour.co.ke/checkout' }, { url: 'https://urbangangtour.co.ke/news' }];
    const sw = worker(tabs);
    await sw.run('notificationclick', { notification: { close: () => {}, data: { url: 'https://urbangangtour.co.ke/news/x' } } });
    expect(tabs[0].navigated).toBeUndefined();
    expect(tabs[1].navigated).toBe('https://urbangangtour.co.ke/news/x');
  });

  it('re-subscribes a rotated subscription and asks the server to carry its editions over', async () => {
    const sw = worker();
    await sw.run('pushsubscriptionchange', { oldSubscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/old', options: { applicationServerKey: new ArrayBuffer(65) } } });
    expect(sw.posted).toEqual([{ url: '/api/push/subscribe', body: { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/new', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }, replaces: 'https://fcm.googleapis.com/fcm/send/old' } }]);
  });
});
