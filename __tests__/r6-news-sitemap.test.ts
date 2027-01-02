// Release 6: the Google News sitemap (sitemap-news 0.9) and its robots listing.
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({posts:[] as Record<string,unknown>[]}));
vi.mock('@/app/_lib/blog',()=>({getBlogPosts:async()=>state.posts}));
import {GET as newsSitemap} from '@/app/news-sitemap.xml/route';
import robots from '@/app/robots';

const NOW=Date.parse('2026-12-03T09:00:00Z');
const story=(slug:string,datePublished:string,extra:Record<string,unknown>={})=>({slug,headline:'Headline for '+slug,datePublished,dateModified:datePublished,section:'music',image:'',description:'Fixture',body:[],schemaType:'NewsArticle',...extra});
beforeEach(()=>{vi.spyOn(Date,'now').mockReturnValue(NOW)});
afterEach(()=>vi.restoreAllMocks());

it('lists only the last 48 hours with the original publish time in +03:00',async()=>{
 state.posts=[
  story('fresh','2026-12-03T06:00:00.000Z',{dateModified:'2026-12-03T08:30:00.000Z'}),
  story('edge','2026-12-01T09:00:00.000Z'),
  story('stale','2026-12-01T08:59:59.000Z'),
  story('future','2026-12-03T09:00:01.000Z'),
 ];
 const xml=await (await newsSitemap()).text();
 expect(xml).toContain('<loc>https://urbangangtour.co.ke/news/fresh</loc>');
 expect(xml).toContain('<loc>https://urbangangtour.co.ke/news/edge</loc>');
 for(const slug of ['stale','future'])expect(xml).not.toContain('/news/'+slug+'<');
 // Original publication time, not the later correction time.
 expect(xml).toContain('<news:publication_date>2026-12-03T09:00:00+03:00</news:publication_date>');
 expect(xml).not.toContain('2026-12-03T11:30:00+03:00');
});

it('names the publication "Urban News" and uses the page headline as the title',async()=>{
 state.posts=[story('named','2026-12-03T06:00:00.000Z',{headline:'Sauti Sol & friends: "reunion" <confirmed>'})];
 const xml=await (await newsSitemap()).text();
 expect(xml).toContain('<news:name>Urban News</news:name>');
 expect(xml).not.toContain('Urban News — Urban Gang Tour');
 expect(xml).toContain('<news:language>en</news:language>');
 // The same cleaned headline the story page renders as its H1, XML-escaped.
 expect(xml).toContain('<news:title>Sauti Sol &amp; friends: &quot;reunion&quot;</news:title>');
 expect(xml).toContain('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"');
 expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
});

it('is edge-cached for five minutes as XML',async()=>{
 state.posts=[];
 const response=await newsSitemap();
 expect(response.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
 expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, s-maxage=300, must-revalidate');
 expect(response.headers.get('Cloudflare-CDN-Cache-Control')).toBe('public, max-age=300');
});

it('removes retired news discovery while retaining current sitemaps',()=>{
 expect(robots().sitemap).toEqual(['https://urbangangtour.co.ke/sitemap.xml','https://urbangangtour.co.ke/image-sitemap.xml','https://urbangangtour.co.ke/video-sitemap.xml']);
 expect(robots().sitemap).not.toContain('https://urbangangtour.co.ke/news-sitemap.xml');
});
