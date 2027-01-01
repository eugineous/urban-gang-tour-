const CACHE = 'ugt-tour-shell-v19';
const RUNTIME = `${CACHE}-runtime`;
const MAX_RUNTIME_ENTRIES = 48;
const MAX_RUNTIME_BYTES = 2 * 1024 * 1024;
const MAX_PENDING_WRITES = 3;
// A standalone document cannot fail hydration when route chunks are unavailable.
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/manifest.json', '/icon-192.png', '/icon-badge-96.png'];
let pendingWrite = Promise.resolve(), pendingWrites = 0;

// Cache only explicitly public assets, and honour response privacy directives.
function storePublic(request, response) {
  if (!response.ok || response.type === 'opaque' || response.redirected || /(?:private|no-store)/i.test(response.headers.get('Cache-Control') || '') || /(?:cookie|authorization|\*)/i.test(response.headers.get('Vary') || '')) return Promise.resolve();
  // Cache only known-size, complete resources. Never tee full-size photos,
  // streamed media, or byte-range responses into a memory-buffering cache write.
  const path = new URL(request.url).pathname;
  const runtimeFile = ['/sw.js','/release-client.js','/manifest.json'].includes(path);
  const lengthHeader = response.headers.get('Content-Length');
  const length = lengthHeader === null ? NaN : Number(lengthHeader);
  if (response.status !== 200 || request.headers.has('Range') || response.headers.has('Content-Range') ||
      /^(video|audio)\//i.test(response.headers.get('Content-Type') || '') ||
      (!runtimeFile && (!Number.isSafeInteger(length) || length <= 0 || length > MAX_RUNTIME_BYTES)) ||
      (Number.isFinite(length) && length > MAX_RUNTIME_BYTES) || pendingWrites >= MAX_PENDING_WRITES) return Promise.resolve();
  const copy = response.clone();
  pendingWrites++;
  pendingWrite = pendingWrite.then(async () => {
    const cache = await caches.open(RUNTIME);
    await cache.put(request, copy);
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_RUNTIME_ENTRIES)).map(key => cache.delete(key)));
  }).catch(() => {}).finally(() => { pendingWrites--; }); // Storage denial/quota must not break a successful network response.
  return pendingWrite;
}

const cached = (request) => caches.match(request).catch(() => undefined);

function isCompiledResponse(response, pathname) {
  if (!response?.ok || response.redirected || response.headers.get('Content-Length') === '0') return false;
  const type = response.headers.get('Content-Type') || '';
  if (/\.m?js$/.test(pathname)) return /^(?:text|application)\/(?:x-)?(?:java|ecma)script(?:\s*;|$)/i.test(type);
  if (/\.woff2?$/.test(pathname)) return /^(?:font\/woff2?|application\/font-woff)(?:\s*;|$)/i.test(type);
  if (pathname.endsWith('.css')) return /^text\/css(?:\s*;|$)/i.test(type);
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).catch(() => {})
  );
});

// The page requests activation once its form/payment guards permit an update.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'GET_RELEASE') event.ports?.[0]?.postMessage({release:CACHE});
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('ugt-') && k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k)))
    ).catch(() => {}).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization') || request.headers.has('Range') || request.headers.get('RSC') === '1' || url.searchParams.has('_rsc') || ['video','audio'].includes(request.destination) || /\.(?:mp4|webm|mov|m4v|m3u8|mp3|m4a|wav|ogg)(?:$)/i.test(url.pathname) || /^\/(api|admin|organizer|account|my-tickets|verify|t|tickets|receipt|checkout|orders|pay|membership|cart)(\/|$)/.test(url.pathname)) return;
  // Unhashed application files change between deployments. Never pin a
  // visitor to the runtime from their first install. Keep an offline copy,
  // but always ask the network for the current version when connected.
  if (['/sw.js', '/release-client.js', '/manifest.json'].includes(url.pathname)) {
    event.respondWith(
      fetch(request).then((res) => {
        event.waitUntil(storePublic(request, res));
        return res;
      }).catch(() => cached(request).then((res) => res || new Response('Unavailable offline', { status: 503 })))
    );
    return;
  }
  // Only compiled output under a pinned public release may reuse this cache.
  // Keep the full generation in the key so an open tab can finish loading.
  const pinned = /^\/(?:_ugt_(?:home|book)_r|__ugt_r_)[a-f0-9]{20}\/_next\/static\/.+\.(?:m?js|css|woff2?)$/.test(url.pathname);
  if (url.pathname.startsWith('/_next/static/') || (pinned && !url.search)) {
    event.respondWith((async () => {
      const hit = await cached(request);
      if (isCompiledResponse(hit,url.pathname)) return hit;
      let response = await fetch(request);
      if (response.ok && !isCompiledResponse(response,url.pathname)) response = await fetch(request,{cache:'no-store'});
      if (isCompiledResponse(response,url.pathname)) {
        event.waitUntil(storePublic(request,response));
        return response;
      }
      // An HTML error with status 200 must not pin a broken script in this install.
      return response.ok ? new Response(null,{status:502}) : response;
    })());
    return;
  }
  // Navigation: network-first, fallback to offline page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, {cache:'no-store'}).catch(() => cached(OFFLINE).then((r) => r || new Response('Offline', { status: 503 })))
    );
    return;
  }
  if (!/^\/(assets|design-assets|fonts|media-library)\//.test(url.pathname) && !/^\/(icon-[a-z0-9-]{1,40}\.png|favicon\.ico)$/.test(url.pathname)) return;
  // Unversioned media/styles must revalidate after a release.
  event.respondWith(fetch(request).then((res) => {
    event.waitUntil(storePublic(request, res));
    return res;
  }).catch(() => cached(request).then((res) => res || new Response('Unavailable offline', {status:503}))));
});

// ---- Urban News Breaking alerts (Web Push) ---------------------------------
// The server encrypts each payload (aes128gcm); the browser decrypts it before
// this event. Text is treated as untrusted: plain text only, bounded length,
// and the click target must stay on this site.
const PUSH_ICON = '/icon-192.png';
// Android draws the badge from its alpha channel only: a white-on-transparent silhouette.
const PUSH_BADGE = '/icon-badge-96.png';
const PUSH_ENTITIES = {amp:'&', lt:'<', gt:'>', quot:'"', '#39':"'", apos:"'", nbsp:' '};
const plain = (value, max) => typeof value !== 'string' ? '' : value
  .replace(/<[^>]*>/g, ' ')
  .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (match, name) => PUSH_ENTITIES[name])
  .replace(/(\*\*|__|~~|`+)/g, '')
  .replace(/\s+/g, ' ').trim().slice(0, max);

function pushTarget(value) {
  const fallback = new URL('/', self.location.origin).href;
  try {
    const url = new URL(typeof value === 'string' ? value : '/', self.location.origin);
    return url.origin === self.location.origin ? url.href : fallback;
  } catch { return fallback; }
}

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  if (!data || typeof data !== 'object') data = {};
  const title = plain(data.title, 110) || 'Urban Gang Tour';
  const options = {
    body: plain(data.body, 180),
    icon: PUSH_ICON,
    badge: PUSH_BADGE,
    // Tag = story: a corrected or updated alert replaces the older one quietly.
    tag: typeof data.tag === 'string' && /^[\w-]{1,64}$/.test(data.tag) ? data.tag : 'urban-gang-tour',
    renotify: false,
    data: { url: pushTarget(data.url) },
  };
  if (typeof data.image === 'string' && /^\/(assets|media-library|design-assets)\//.test(data.image)) options.image = data.image;
  event.waitUntil(self.registration.showNotification(title, options));
});

// Only a tab that is already reading Urban News may be navigated to the alert.
// Any other tab (checkout, M-Pesa wait, cart, account, a half-filled form) is
// left untouched and the story opens in a new window instead.
const NEWS_TAB = /^\/news(\/|$)/;
function newsTab(client) {
  try {
    const url = new URL(client.url);
    return url.origin === self.location.origin && NEWS_TAB.test(url.pathname) && 'navigate' in client;
  } catch { return false; }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = pushTarget(event.notification.data && event.notification.data.url);
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
    const same = windows.find((client) => client.url === target);
    if (same && 'focus' in same) return same.focus();
    const reader = windows.find(newsTab);
    if (reader) return reader.navigate(target).then((client) => (client || reader).focus()).catch(() => self.clients.openWindow(target));
    return self.clients.openWindow(target);
  }));
});

// Browsers rotate subscriptions. Re-subscribe with the same key and let the
// server move the reader's chosen editions to the new endpoint.
self.addEventListener('pushsubscriptionchange', (event) => {
  const old = event.oldSubscription;
  const key = old && old.options && old.options.applicationServerKey;
  if (!old || !key) return;
  event.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).then((fresh) => {
    const json = fresh.toJSON();
    return fetch('/api/push/subscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ subscription: { endpoint: json.endpoint, expirationTime: json.expirationTime ?? null, keys: json.keys }, replaces: old.endpoint }),
    });
  }).catch(() => {}));
});
