// Read-only production acceptance. No clicks, forms, POSTs, authentication,
// service workers, state changes or third-party requests. Only anonymous page
// loads, same-origin assets, and explicitly public catalogue/cover GETs.
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const origin='https://urbangangtour.co.ke';
const paths=['/about','/partnerships','/media','/author/eugine-micah','/author/lucy-ogunde','/magazine','/orders/track','/account','/organizer/signup','/organizer/login','/magazine/library'];
const retired=/^\/(?:news|urban-news|newsroom|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership|corrections)(?:[/?#]|$)/;
const retiredHref=href=>{try{const u=new URL(href,origin);return u.origin===origin&&retired.test(u.pathname)}catch{return false}};
const immutable=pathname=>/^\/(?:_ugt_[a-z_]+_r[0-9a-f]{20}|__ugt_r_[0-9a-f]{20}|__ugt_front)\/_next\/static\//.test(pathname)||/^\/_next\/static\//.test(pathname);
const apiAllowed=pathname=>/^\/api\/site-data\/(?:events|products|gallery)$/.test(pathname)||/^\/api\/magazine\/\d{4}-\d{2}\/slides\/1$/.test(pathname);
const results=[],cache=new Map();
const views=[['chromium',chromium,320],['chromium',chromium,390],['chromium',chromium,768],['chromium',chromium,1366],['webkit',webkit,390]];
for(const [engine,launcher,width] of views){
 const browser=await launcher.launch(engine==='chromium'?{args:['--no-sandbox']}:{});
 try{
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<=390,hasTouch:width<=390,serviceWorkers:'block',acceptDownloads:false});
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin||!['GET','HEAD'].includes(req.method())||(u.pathname.startsWith('/api/')&&!apiAllowed(u.pathname))||req.isNavigationRequest()&&!paths.includes(u.pathname))return route.abort();
   const headers={...req.headers()};delete headers.cookie;delete headers.authorization;delete headers['proxy-authorization'];
   // Safe in-memory reuse only for successful immutable static asset URLs.
   // Never cache HTML, API, images, account or mutable app resources.
   if(req.method()==='GET'&&immutable(u.pathname)&&!req.isNavigationRequest()){
    const key=u.href;
    if(cache.has(key))return route.fulfill(cache.get(key));
    try{const r=await route.fetch({headers,maxRedirects:0,timeout:15000});if(r.status()>=200&&r.status()<300&&!r.headers()['set-cookie']&&/immutable/i.test(r.headers()['cache-control']||'')){
      const cachedHeaders={...r.headers()};delete cachedHeaders['content-encoding'];delete cachedHeaders['content-length'];delete cachedHeaders['transfer-encoding'];
      const item={status:r.status(),headers:cachedHeaders,body:await r.body()};cache.set(key,item);return route.fulfill(item);
    }return route.fulfill({response:r})}catch{return route.abort()}
   }
   return route.continue({headers});
  });
  for(const path of paths){
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
   let result={engine,width,path};
   try{
    const response=await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:30000});
    const ssr=await response.text();
    const ssrRetired=[...ssr.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)].map(m=>m[1].replaceAll('&amp;','&')).filter(retiredHref);
    await page.waitForTimeout(1000);
    const dom=await page.evaluate(async ({pattern,origin})=>{
      const re=new RegExp(pattern);
      const anchors=[...document.querySelectorAll('a[href]')].filter(a=>{try{const u=new URL(a.href,origin);return u.origin===origin&&re.test(u.pathname)}catch{return false}});
      const imgs=[...document.querySelectorAll('img')].filter(i=>i.getClientRects().length>0&&!!(i.currentSrc||i.getAttribute('src')));
      for(const i of imgs)i.loading='eager';
      await Promise.race([Promise.allSettled(imgs.map(i=>i.decode())),new Promise(r=>setTimeout(r,8000))]);
      const failedImages=imgs.filter(i=>!i.complete||i.naturalWidth===0).length;
      return {retired:anchors.map(a=>new URL(a.href).pathname),visibleRetired:anchors.filter(a=>a.getClientRects().length&&!a.hidden&&getComputedStyle(a).visibility!=='hidden').map(a=>new URL(a.href).pathname),images:imgs.length,failedImages,overflow:document.documentElement.scrollWidth>innerWidth+1,heading:document.querySelector('h1')?.textContent?.trim().slice(0,100)||null};
    },{pattern:retired.source,origin});
    result={...result,status:response.status(),ssrRetired:ssrRetired.length,...dom,errors};
   }catch(e){result={...result,checkError:String(e).slice(0,180),errors}}
   finally{await page.close()}
   results.push(result);console.log(JSON.stringify(result));
  }
  await context.close();
 }finally{await browser.close()}
}
assert.equal(results.length,55);
const bad=results.filter(x=>x.checkError||x.status!==200||x.ssrRetired||x.retired.length||x.failedImages||x.overflow||x.errors.length||!x.heading);
console.log(JSON.stringify({views:results.length,passed:results.length-bad.length,failed:bad.length,immutableCacheEntries:cache.size,decodedImages:results.reduce((s,x)=>s+(x.images||0)-(x.failedImages||0),0)}));
assert.deepEqual(bad,[]);
