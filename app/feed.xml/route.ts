import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {getPublicNewsList} from '@/app/_lib/public-news-list';
import { SITE } from '@/lib/site';
import {publicationInstant} from '@/lib/editorial-time';
import {publicImageUrl} from '@/lib/public-image-url';
import {newsCardCrops,newsCardKind,storyOwnImage} from '@/app/_lib/seo';
import {blockedNewsMaterial,cleanNewsText} from '@/lib/shared/urban-news-editing';

export const dynamic = 'force-dynamic';

// RSS 2.0 feed for Urban News. Complements /news-sitemap.xml (Google News,
// 48h window) with the full recent archive for RSS readers, Google Publisher
// Center's feed slot, and any aggregator that discovers it via the
// rel="alternate" link every page now carries (see app/_lib/seo.ts).
export async function GET() {
  const newsMode=await urbanNewsEnabled();
  // Readers of the feed get the same clean words as the site: no entities, HTML or markdown marks.
  const posts = (await getPublicNewsList()).filter(p=>!blockedNewsMaterial(p.headline,p.description)).slice(0, 50);

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const items = posts.map((p) => {
    const url = `${SITE.domain}${p.path}`;
    // The story's own image, else its Urban News card (16:9), matching its
    // NewsArticle image; the event poster and placeholders never stand for a story.
    const own = storyOwnImage(p.image);
    const brief = p.path.startsWith('/news/brief/');
    const image = own ? publicImageUrl(own) : newsCardCrops(newsCardKind(brief ? {headline: p.headline, brief: true} : p as Parameters<typeof newsCardKind>[0]))[0].url;
    return `    <item>
      <title>${esc(cleanNewsText(p.headline))}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${publicationInstant(p.datePublished).toUTCString()}</pubDate>
      <description>${esc(cleanNewsText(p.description))}</description>
      <category>${esc(cleanNewsText(p.section))}</category>
      <media:content url="${esc(image)}" medium="image" />
    </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Urban News — Urban Gang Tour</title>
    <link>${SITE.domain}/news</link>
    <atom:link href="${SITE.domain}/feed.xml" rel="self" type="application/rss+xml" />
    <description>${newsMode?'Entertainment and culture reporting from Urban News.':'Published school and campus event updates, culture and stories from Urban Gang Tour.'}</description>
    <language>en-ke</language>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
