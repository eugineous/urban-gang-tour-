import {expect,it} from 'vitest';
import {ENGINE_FEEDS,newsSitemapToRss} from '@/lib/server/urban-news-market-sources';

const sitemap=`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
<url><loc>https://www.pulse.co.ke/story/fixture-one</loc><news:news><news:publication><news:name>Pulse Kenya</news:name><news:language>en</news:language></news:publication><news:publication_date>2026-12-03T13:49:12+03:00</news:publication_date><news:title>Fixture artist &amp; friends announce Nairobi show</news:title></news:news></url>
<url>
 <loc>https://citizen.digital/article/fixture-two</loc><lastmod>2026-12-03T17:21:10+03:00</lastmod>
 <news:news><news:publication><news:name><![CDATA[Citizen Digital]]></news:name></news:publication><news:publication_date>2026-12-03T17:21:10+03:00</news:publication_date><news:title><![CDATA[Fixture singer drops a new album]]></news:title></news:news>
</url>
<url><loc>https://www.pulse.co.ke/about</loc></url>
<url><loc>https://www.pulse.co.ke/story/bad-date</loc><news:news><news:publication_date>not-a-date</news:publication_date><news:title>Bad date</news:title></news:news></url>
</urlset>`;

it('reads a news sitemap as title, link and time only, skipping entries without all three',()=>{
 const rss=newsSitemapToRss(sitemap);
 expect([...rss.matchAll(/<item>/g)]).toHaveLength(2);
 expect(rss).toContain('<title>Fixture artist &amp; friends announce Nairobi show</title><link>https://www.pulse.co.ke/story/fixture-one</link><pubDate>Thu, 03 Dec 2026 10:49:12 GMT</pubDate>');
 expect(rss).toContain('<title><![CDATA[Fixture singer drops a new album]]></title><link>https://citizen.digital/article/fixture-two</link>');
 expect(rss).not.toContain('/about');expect(rss).not.toContain('Bad date');
});
it('caps a large sitemap at 60 stories',()=>{
 const url=(n:number)=>`<url><loc>https://www.pulse.co.ke/story/s${n}</loc><news:news><news:publication_date>2026-12-03T10:00:00+03:00</news:publication_date><news:title>Story ${n}</news:title></news:news></url>`;
 expect([...newsSitemapToRss(Array.from({length:200},(_,i)=>url(i)).join('')).matchAll(/<item>/g)]).toHaveLength(60);
});
it('registers the outlets without RSS as news-sitemap feeds with their owner groups',()=>{
 const sitemaps=ENGINE_FEEDS.filter(feed=>feed.format==='news-sitemap');
 expect(sitemaps.map(feed=>[feed.id,feed.owner])).toEqual([['pulse-kenya','pulse'],['citizen-digital','royal-media']]);
 expect(ENGINE_FEEDS.filter(feed=>feed.country==='KE').length).toBeGreaterThanOrEqual(20);
});
