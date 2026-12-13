// Short-lived in-isolate cache with request coalescing, for the public
// read-only endpoints every page load hits.
//
// The problem it solves: booting any page fires four fetches -
// /api/promos, /api/site-data/events, /api/site-data/products and
// /api/site-data/gallery (see app/_components/V25App.tsx). Each one ran
// a fresh SELECT against Neon on every single
// request. A thousand people arriving at once is four thousand round trips to
// Postgres for four answers that are identical for everybody and change maybe
// twice a week.
//
// The responses already carry `s-maxage=120`, but nothing was honouring it:
// checked against production on 2026-09-09, /api/site-data/products came back
// with no CF-Cache-Status and no Age header at all. Cloudflare does not cache
// Worker responses off Cache-Control alone, so that header was decorative.
//
// Coalescing is the part that matters under load. A plain TTL cache still lets
// a thousand simultaneous misses become a thousand queries - the classic
// stampede when a cache entry expires mid-rush. Storing the in-flight promise
// means concurrent callers all await the same query, so a cold isolate under
// peak load issues exactly one.

interface Entry<T> {
  // The in-flight or settled query. Concurrent callers await this same promise.
  value: Promise<T>;
  // Freshness can expire before the query finishes; keep coalescing that work.
  pending: boolean;
  // When this entry stops being served fresh.
  expires: number;
  // When the query started. A Workers request cancels its outbound I/O when it
  // ends, so a query whose starter gave up early (a render-time budget race) can
  // stay pending forever; coalescing onto it would hang every later caller.
  started: number;
  // Last successful result, kept to serve stale if a later refresh fails.
  last?: T;
}

const store = new Map<string, Entry<unknown>>();
// Hard ceiling on entries per isolate. Keys can vary per URL (editions by day,
// search and filter variants) and some values are large (the news archive is up
// to ~1.25 MB), so expiry alone let a crawl push an isolate past its memory limit.
export const MAX_ENTRIES = 120;
// A query still pending after this long is treated as abandoned and replaced.
export const ABANDONED_MS = 20_000;
const abandoned = (entry: Entry<unknown>, now: number) => entry.pending && now - entry.started > ABANDONED_MS;

function trim(now: number) {
  if (store.size <= MAX_ENTRIES) return;
  for (const [k, v] of store) {
    if (store.size <= MAX_ENTRIES) return;
    if ((!v.pending && now >= v.expires) || abandoned(v, now)) store.delete(k);
  }
  // Still over: drop the least recently refreshed settled entries. In-flight
  // queries are kept so concurrent callers keep sharing one database round trip.
  for (const [k, v] of store) {
    if (store.size <= MAX_ENTRIES) return;
    if (!v.pending) store.delete(k);
  }
}

export const cacheSize = () => store.size;

/**
 * Run `fn` at most once per `ttlMs` per isolate, coalescing concurrent callers.
 *
 * On a refresh failure the previous value is served rather than propagating the
 * error, so a brief database wobble degrades to slightly stale content instead
 * of an empty shop grid.
 */
export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>, serveStaleOnError = true, retryDelayMs = 0): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as Entry<T> | undefined;

  if (hit && !abandoned(hit as Entry<unknown>, now) && (hit.pending || now < hit.expires)) return hit.value;

  const entry: Entry<T> = {
    expires: now + ttlMs,
    started: now,
    pending: true,
    last: hit?.last,
    value: undefined as unknown as Promise<T>,
  };

  entry.value = fn()
    .then((v) => {
      entry.pending = false;
      entry.last = v;
      return v;
    })
    .catch((err) => {
      entry.pending = false;
      // Opt-in cooldown for unavailable public feeds. Keep the same rejection
      // for callers with their own fallback, without marking that fallback fresh.
      if (retryDelayMs > 0) entry.expires = Date.now() + Math.min(ttlMs, retryDelayMs);
      // Serve the previous good answer if we have one; otherwise the caller's
      // own catch decides what an empty result looks like.
      if (serveStaleOnError && entry.last !== undefined) return entry.last;
      // Do not let a failure sit in the cache for the full TTL.
      if (!(retryDelayMs > 0) && store.get(key) === entry) store.delete(key);
      throw err;
    });

  // Re-insert so Map order tracks recency; the oldest entries come first.
  store.delete(key);
  store.set(key, entry as Entry<unknown>);
  trim(now);

  return entry.value;
}

/** Drop a key so the next read refetches. For admin writes that change content. */
export function invalidate(key: string): void {
  store.delete(key);
}
