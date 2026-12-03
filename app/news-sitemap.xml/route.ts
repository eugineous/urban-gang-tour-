import {getPublicNewsList} from '@/app/_lib/public-news-list';
import { SITE } from '@/lib/site';
import {publicationInstant} from '@/lib/editorial-time';
import {cleanNewsText} from '@/lib/shared/urban-news-editing';
import {nairobiIso} from '@/app/_lib/seo';

export const dynamic = 'force-dynamic';

/** Must match the publication name registered in Google Publisher Center. */
const NEWS_PUBLICATION_NAME = 'Urban News';
/** Edge cache lifetime. Publishing also pings IndexNow with this URL. */
const NEWS_SITEMAP_EDGE_SECONDS = 300;

// Google News sitemap (sitemap-news 0.9). Per Google it lists only articles
// published in the last 48 hours - Google News crawls this far more
// aggressively than the regular sitemap. Older stories stay in /sitemap.xml.
// Each entry carries the story's ORIGINAL publication time (corrections change
// dateModified, never this) and the same headline the page renders as its H1.
export async function GET() {
  const posts = await getPublicNewsList();
  const now=Date.now(),cutoff = now - 48 * 3600_000;
  const fresh = posts.filter((p) => {
    let time:number;
    try{time=publicationInstant(p.datePublished).getTime();}catch{return false;}
    return p.schemaType!=='BlogPosting'&&time>=cutoff&&time<=now;
  }).slice(0,1000);

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

  const urls = fresh.map((p) => `  <url>
    <loc>${esc(SITE.domain+p.path)}</loc>
    <news:news>
      <news:publication>
        <news:name>${NEWS_PUBLICATION_NAME}</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${esc(nairobiIso(p.datePublished))}</news:publication_date>
      <news:title>${esc(cleanNewsText(p.headline))}</news:title>
    </news:news>
  </url>`).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>`;

  // Five-minute shared/edge cache; browsers always revalidate. On Cloudflare
  // the Worker stores this response in caches.default (public-cache-policy.mjs
  // publicFeedCacheSeconds), so a burst of crawler hits in one location costs
  // one render. There is no purge on publish: a new story appears here within
  // five minutes (or at once after a deploy, which changes the cache key), and
  // the publish path pings IndexNow with this URL.
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': `public, max-age=0, s-maxage=${NEWS_SITEMAP_EDGE_SECONDS}, must-revalidate`,
      'Cloudflare-CDN-Cache-Control': `public, max-age=${NEWS_SITEMAP_EDGE_SECONDS}`,
    },
  });
}
