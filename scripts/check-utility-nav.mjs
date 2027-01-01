// Anonymous live route fixtures, then the exact bridge isolated in Workerd.
// No mutations, API calls, sign-in, account data, private receipts, or order actions.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke';
const live=process.argv.includes('--live');
const workerdOnly=process.argv.includes('--workerd-only');
const paths=['/orders/track','/account','/organizer/signup','/organizer/login','/magazine','/magazine/library'];
const retired=/^\/(?:news|urban-news|newsroom|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership|corrections)(?:[/?#]|$)/;
const rawHref=html=>[...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)].map(m=>m[1]);
const script=readFileSync('installed-app-bridge.mjs','utf8').replace(/^export /gm,'')+
 '\nexport default installAppBridge({fetch:async(req,env)=>new Response(env.PAGE,{headers:{"Content-Type":"text/html","Cache-Control":"private, no-store"}})},()=>null);';
const browser=workerdOnly?null:await chromium.launch({executablePath:process.env.UGT_CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':chromium.executablePath()),args:['--no-sandbox']});
let failures=[];
try{
 for(const path of paths){
  const raw=execFileSync('curl',['-fsS','--max-time','25','-A','UGT Release QA',origin+path],{encoding:'utf8'});
  let document=raw;
  const oldRetired=rawHref(raw).filter(h=>retired.test(h));
  if(!live){
   const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script,bindings:{PAGE:raw},compatibilityDate:'2024-09-23'}));
   try{
    const response=await mf.dispatchFetch(origin+path,{headers:{Accept:'text/html'}});
    assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
    document=await response.text();
    // Every nonretired anchor survives intact. No private receipt or arbitrary child scope.
    assert.deepEqual(rawHref(document).filter(h=>!retired.test(h)),rawHref(raw).filter(h=>!retired.test(h)));
    for(const outside of ['/orders/track/private-receipt','/account/private','/organizer/signup/private','/magazine/private','/receipt/invalid-private-ref']){
      const r=await mf.dispatchFetch(origin+outside,{headers:{Accept:'text/html'}});
      assert.deepEqual(rawHref(await r.text()),rawHref(raw));
    }
   }finally{await mf.dispose()}
  }
  const remaining=rawHref(document).filter(h=>retired.test(h));
  if(workerdOnly)console.log(path,'retired SSR',remaining.length);
  if(remaining.length)failures.push(path+' SSR retired links: '+remaining.join(','));
  for(const width of workerdOnly?[]:[320,390,1366]){
   const page=await browser.newPage({viewport:{width,height:800},isMobile:width<=390,hasTouch:width<=390,serviceWorkers:'block'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message.slice(0,100)));
   await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin||req.method()!=='GET'||url.pathname.startsWith('/api/'))return route.abort();
    if(req.resourceType()==='document')return route.fulfill({contentType:'text/html',body:document});
    return route.continue();
   });
   await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:45000});await page.waitForTimeout(1300);
   const result=await page.evaluate(({retiredSource})=>{
     const re=new RegExp(retiredSource);
     const visible=a=>!a.hidden&&a.getClientRects().length>0&&getComputedStyle(a).visibility!=='hidden';
     return {retired:[...document.querySelectorAll('a[href]')].filter(a=>re.test(a.getAttribute('href'))&&visible(a)).map(a=>a.getAttribute('href')),
       intact:[...document.querySelectorAll('a[href="/"],a[href="/events"],a[href="/book"],a[href="/shop"]')].filter(visible).length,
       overflow:document.documentElement.scrollWidth>innerWidth+1};
   },{retiredSource:retired.source});
   console.log(JSON.stringify({mode:live?'live':'isolated',path,width,ssrRetired:remaining.length,oldRetired:oldRetired.length,...result,errors}));
   if(result.retired.length)failures.push(path+' visible retired '+width);
   if(!result.intact)failures.push(path+' no visible remaining nav '+width);
   if(result.overflow)failures.push(path+' overflow '+width);
   if(errors.length)failures.push(path+' browser error '+width+': '+errors.join(';'));
   await page.close();
  }
 }
}finally{await browser?.close()}
assert.deepEqual(failures,[]);
