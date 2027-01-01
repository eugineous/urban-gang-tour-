import {programmePaths} from '@/lib/programmes';
import { ROUTES, SITE } from '@/lib/site';
import publicRoutes from '@/data/public-page-routes.json';

// IndexNow lets us push changed URLs straight to Bing/Yandex/Seznam (and any
// other participating engine) instead of waiting for their next crawl. Not a
// Google-specific mechanism — Google's old /ping?sitemap= endpoint was
// deprecated and isn't relied on here. The key below isn't a secret: it only
// proves domain ownership by also being hosted at /{key}.txt (IndexNow spec).
const INDEXNOW_KEY = 'db2a35cb019b2d7ae6e257a25e899f96';
const INDEXNOW_KEY_LOCATION = `${SITE.domain}/${INDEXNOW_KEY}.txt`;
const origin = new URL(SITE.domain).origin;
const privateOrRetired = new Set(['/admin', '/account', '/the-gang', '/shop/available']);
const publicPaths = new Set([
  ...ROUTES.map(route => route.path), ...publicRoutes, ...programmePaths,
  '/ticketing', '/marketplace', '/ownership', '/news/east-africa', '/news/global',
  '/sitemap.xml', '/news-sitemap.xml', '/image-sitemap.xml', '/video-sitemap.xml', '/feed.xml',
].filter(path => !privateOrRetired.has(path)));

/** Canonical public route shapes only. Callers must verify each record's visibility. */
function canonicalPublicUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\s\\%?#\x00-\x1f\x7f]/.test(value)) return;
  if (value.startsWith('//') || /(?:^|\/)\.{1,2}(?:\/|$)/.test(value)) return;
  try {
    const url = new URL(value.startsWith('/') || value.startsWith('https:') ? value : '/' + value, origin);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash) return;
    const path = url.pathname === '/' ? '/' : url.pathname.replace(/\/$/, '');
    const publicDetail = /^\/(?:news|events|gallery)\/[a-z0-9]+(?:-[a-z0-9]+)*$|^\/news\/brief\/20\d{2}-\d{2}-\d{2}\/[a-f0-9]{24}$/.test(path) && path.length <= 246;
    const welcome = /^\/welcome\/(?:en|sw|fr|zh-Hans|ru|es)$/.test(path);
    if (!publicPaths.has(path) && !publicDetail && !welcome) return;
    return origin + path;
  } catch { return; }
}

// Called through Next's after() hook by publishing routes. Return the promise
// so the Worker keeps this background request alive after sending its response.
// Errors remain non-fatal and the timeout bounds the background task.
export type IndexNowDelivery='sent'|'failed'|'skipped';
/** Same bounded request as the non-fatal publishing hook, with outcome for the scheduler. */
export async function sendIndexNow(paths: string[]): Promise<IndexNowDelivery> {
  const urlList = [...new Set(paths.slice(0, 10_000).map(canonicalPublicUrl).filter((url): url is string => !!url))];
  if (!urlList.length) return 'skipped';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(SITE.domain).host,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList,
      }),
      signal: controller.signal,
      redirect: 'manual',
    });
    // Fetch resolves on rejected HTTP statuses too. Record only the bounded
    // status and URL count, never provider bodies, submitted URLs or
    // exception contents. 200 and 202 are both acceptance (IndexNow spec).
    if (!response.ok) {console.warn('[indexnow] delivery rejected (non-fatal)', { status: response.status });return 'failed'}
    console.info('[indexnow] delivered', { status: response.status, urls: urlList.length });
    return 'sent';
  } catch {
    console.warn('[indexnow] delivery failed (non-fatal)', { code: controller.signal.aborted ? 'timeout' : 'transport_error' });
    return 'failed';
  } finally { clearTimeout(timeout); }
}

/** Preserve the existing non-fatal hook contract; no second provider call. */
export async function pingIndexNow(paths: string[]): Promise<void> { await sendIndexNow(paths); }

/**
 * The URLs a published, updated or corrected Urban News story changes: the
 * story itself, the edition fronts, the news sitemap and the RSS feed. Pass
 * only slugs that are publicly live now (a future-scheduled story is pinged
 * when the release job makes it live). Invalid slugs are dropped by
 * canonicalPublicUrl.
 */
export function newsStoryIndexPaths(slugs: readonly (string | null | undefined)[]): string[] {
  const stories = slugs.filter((slug): slug is string => typeof slug === 'string' && !!slug).map(slug => '/news/' + slug);
  if (!stories.length) return [];
  return [...stories, '/news', '/news/east-africa', '/news/global', '/news-sitemap.xml', '/feed.xml'];
}

/** IndexNow for published or updated stories. Never throws; call it inside after(). */
export async function pingNewsStories(slugs: readonly (string | null | undefined)[]): Promise<void> {
  const paths = newsStoryIndexPaths(slugs);
  if (paths.length) await pingIndexNow(paths);
}
