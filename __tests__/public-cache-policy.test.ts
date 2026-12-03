import {describe,it,expect} from 'vitest';
// @ts-expect-error The Worker policy is shared as an unbundled ES module.
import {canCachePublicPage,publicFeedCacheSeconds} from '../public-cache-policy.mjs';
import {readFileSync} from 'node:fs';
const req=(path:string,headers:Record<string,string>={},method='GET')=>new Request('https://urbangangtour.co.ke'+path,{headers,method});
describe('public edge cache isolation',()=>{
  it('allows only anonymous public content',()=>{
    expect(canCachePublicPage(req('/'))).toBe(false);
    expect(canCachePublicPage(req('/experience',{cookie:'ugt-consent=no; ugt_did=abcdefgh'}))).toBe(true);
    expect(canCachePublicPage(req('/experience/'))).toBe(true);
    expect(canCachePublicPage(req('/about'))).toBe(false);
    expect(canCachePublicPage(req('/faq'))).toBe(false);
  });
  it.each(['/shop','/shop/available','/shop/tee','/cart','/checkout','/account','/admin','/organizer/login','/api/orders','/pay/success','/receipt/ORD-123','/events','/gallery','/portfolio','/tour-stops'])('does not share live or customer state from %s',path=>expect(canCachePublicPage(req(path))).toBe(false));
  it.each([{RSC:'1'},{Authorization:'Bearer test'},{cookie:'ugt_user=session'},{cookie:'ugt_admin=session'},{cookie:'ugt_org=session'},{cookie:'ugt_organizer=session'},{'cache-control':'no-cache'}])('bypasses private or explicit refresh requests',headers=>expect(canCachePublicPage(req('/experience',headers))).toBe(false));
  it('does not cache form requests or query-specific HTML',()=>{
    expect(canCachePublicPage(req('/experience',{},'POST'))).toBe(false);
    expect(canCachePublicPage(req('/experience?ref=private'))).toBe(false);
  });
});
describe('Release 6 news sitemap edge cache',()=>{
  it('keeps /news-sitemap.xml at the edge for five minutes for anonymous GETs only',()=>{
    expect(publicFeedCacheSeconds(req('/news-sitemap.xml'))).toBe(300);
    expect(canCachePublicPage(req('/news-sitemap.xml'))).toBe(false);
    for(const request of [req('/news-sitemap.xml',{},'POST'),req('/news-sitemap.xml?x=1'),req('/news-sitemap.xml',{cookie:'ugt_admin=session'}),req('/news-sitemap.xml',{Authorization:'Bearer t'}),req('/news-sitemap.xml',{'cache-control':'no-cache'}),req('/sitemap.xml'),req('/feed.xml'),req('/news')])expect(publicFeedCacheSeconds(request)).toBe(0);
  });
  it('stores only an XML 200 for a feed and keeps the release label in the key',()=>{
    const worker=readFileSync('worker-runtime.mjs','utf8');
    expect(worker).toContain('const cacheable = canCachePublicPage(request) || feedSeconds > 0;');
    expect(worker).toContain("(feedSeconds > 0 ? /^application\\/xml\\b/.test(contentType) : contentType.includes('text/html'))");
    expect(worker).toContain("cacheUrl.searchParams.set('__ugt_release', release);");
  });
});
