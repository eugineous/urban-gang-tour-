const publicPages = new Set([
  '/experience', '/clients', '/partners',
  '/work-with-us', '/press', '/privacy-policy', '/cookie-policy',
  '/terms', '/refund-policy', '/ticket-terms',
  '/shop/lookbook',
  '/international', '/accessibility',
  '/welcome/en', '/welcome/sw', '/welcome/fr', '/welcome/zh-Hans', '/welcome/ru', '/welcome/es',
]);

// Defence in depth for JSON/PDF responses as well as private HTML. A browser
// must not retain account or transaction responses after a shared-device logout.
export function mustNotStoreResponse(request, response) {
  const path = new URL(request.url).pathname;
  return request.method !== 'GET' && request.method !== 'HEAD' ||
    /^\/(?:admin|account|my-tickets|organizer|checkout|cart|pay|receipt|receipts|tickets|t|verify)(?:\/|$)/.test(path) ||
    /^\/api\/(?:admin|account|my-tickets|auth|organizer|orders|bookings|checkout|marketplace\/checkout|receipts|tickets|internal)(?:\/|$)/.test(path) ||
    request.headers.has('Authorization') ||
    /(?:^|;\s*)ugt_(?:admin|user|organizer|org)=/.test(request.headers.get('cookie') || '') ||
    response.headers.has('Set-Cookie');
}

// Release 6: public, non-personalised XML feeds the Worker keeps in the edge
// cache for five minutes (the route sends s-maxage=300). The Google News
// sitemap is read by crawlers in bursts; this makes a burst one render.
export const EDGE_CACHED_FEEDS = new Map([['/news-sitemap.xml', 300]]);

function cacheableRequest(request, allowed) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  return request.method === 'GET' && allowed(path) && !url.search &&
    request.headers.get('RSC') !== '1' && !request.headers.has('Authorization') &&
    !/(?:^|;\s*)ugt_(?:admin|user|organizer|org)=/.test(request.headers.get('cookie') || '') &&
    !/no-cache|no-store/.test(request.headers.get('cache-control') || '');
}

// Never cache customer, sale, authentication, payment or RSC responses. The
// allowlist contains only public content, and authenticated requests bypass it.
export function canCachePublicPage(request) {
  return cacheableRequest(request, path => publicPages.has(path));
}

/** Edge-cache lifetime in seconds for a cacheable public feed request, or 0. */
export function publicFeedCacheSeconds(request) {
  const path = new URL(request.url).pathname;
  return cacheableRequest(request, () => EDGE_CACHED_FEEDS.has(path)) ? EDGE_CACHED_FEEDS.get(path) : 0;
}
