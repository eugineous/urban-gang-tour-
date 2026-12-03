import {getPublicNewsList} from '@/app/_lib/public-news-list';
import { SITE } from '@/lib/site';
import {publicationInstant} from '@/lib/editorial-time';
import {cleanNewsText} from '@/lib/shared/urban-news-editing';

export const dynamic = 'force-dynamic';

// Google News sitemap (https://support.google.com/news/publisher-center).
// Per spec it lists only articles published in the last 48 hours — Google
// News crawls this far more aggressively than the regular sitemap. Older
// stories stay in /sitemap.xml.
export async function GET() {
  const posts = await getPublicNewsList();
  const now=Date.now(),cutoff = now - 48 * 3600_000;
  const fresh = posts.filter((p) => {const time=publicationInstant(p.datePublished).getTime();return p.schemaType!=='BlogPosting'&&time>=cutoff&&time<=now;}).slice(0,1000);

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const urls = fresh.map((p) => `  <url>
    <loc>${SITE.domain}${p.path}</loc>
    <news:news>
      <news:publication>
        <news:name>Urban News — Urban Gang Tour</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${p.datePublished}</news:publication_date>
      <news:title>${esc(cleanNewsText(p.headline))}</news:title>
    </news:news>
  </url>`).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
