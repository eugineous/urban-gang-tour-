// Bounded read-only live geometry inspection. No login/forms/POST/cookies/third-party.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
const origin='https://urbangangtour.co.ke';
const paths=['/','/events','/gallery','/shop','/book','/schools','/about','/partnerships','/media','/magazine','/author/eugine-micah','/author/lucy-ogunde','/orders/track','/account','/organizer/signup','/organizer/login','/magazine/library'];
const immutable=p=>/^\/(?:_ugt_[a-z_]+_r[0-9a-f]{20}|__ugt_r_[0-9a-f]{20}|__ugt_front)\/_next\/static\//.test(p)||/^\/_next\/static\//.test(p);
const permitApi=p=>/^\/api\/site-data\/(events|products|gallery)$/.test(p)||/^\/api\/magazine\/\d{4}-\d{2}\/slides\/1$/.test(p);
const browser=await chromium.launch({args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block',acceptDownloads:false});
const cache=new Map(),css=new Map();
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin!==origin||!['GET','HEAD'].includes(req.method())||req.isNavigationRequest()&&!paths.includes(u.pathname)||u.pathname.startsWith('/api/')&&!permitApi(u.pathname)||['media','font'].includes(req.resourceType())||req.resourceType()==='image'&&!/logo/i.test(u.pathname))return route.abort();
 const h={...req.headers()};delete h.cookie;delete h.authorization;delete h['proxy-authorization'];
 if(req.method()==='GET'&&!req.isNavigationRequest()&&immutable(u.pathname)){
  if(cache.has(u.href))return route.fulfill(cache.get(u.href));
  try{const r=await route.fetch({headers:h,maxRedirects:0,timeout:15000});if(r.ok()&&!r.headers()['set-cookie']&&/immutable/i.test(r.headers()['cache-control']||'')){
    const headers={...r.headers()};delete headers['content-encoding'];delete headers['content-length'];delete headers['transfer-encoding'];
    const body=await r.body();const item={status:r.status(),headers,body};cache.set(u.href,item);
    if(/\.css$/.test(u.pathname))css.set(u.pathname,{sha:createHash('sha256').update(body).digest('hex'),bytes:body.length});
    return route.fulfill(item);
  }return route.fulfill({response:r})}catch{return route.abort()}
 }
 return route.continue({headers:h});
});
const measure=async(page,pin)=>page.evaluate(({pin})=>{
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const candidates=Array.from(document.querySelectorAll('header,[role=banner]')).filter(visible);
 let header=candidates.find(h=>h.querySelector('.brand,.header-content,[data-public-surface="navigation"]'))??candidates.find(h=>h.querySelector('a[href="/"]'))??candidates[0];
 if(!header)return {width:innerWidth,missingHeader:true,overflow:document.documentElement.scrollWidth>innerWidth+1};
 const anim=header.getAnimations({subtree:true}).filter(a=>a instanceof CSSTransition&&/padding/.test(a.transitionProperty));
 const transitions=anim.map(a=>a.transitionProperty);
 if(pin)for(const a of anim){a.pause();a.currentTime=0}
 header.getBoundingClientRect();
 const brand=[...header.querySelectorAll('.brand, a[href="/"],a[href="https://urbangangtour.co.ke/"]')].find(visible);
 const box=e=>{const r=e.getBoundingClientRect();return {w:Math.round(r.width*100)/100,h:Math.round(r.height*100)/100,x:Math.round(r.x*100)/100,right:Math.round(r.right*100)/100}};
 const controls=[...header.querySelectorAll('a[href],button,[role=button]')].filter(visible).slice(0,16).map(e=>({name:(e.getAttribute('aria-label')||e.textContent?.trim()||e.getAttribute('href')||e.className||'').toString().slice(0,55),...box(e)}));
 const s=getComputedStyle(header);
 const info={width:innerWidth,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,header:header.className.toString().slice(0,100),headerWidth:box(header).w,paddingLeft:s.paddingLeft,paddingRight:s.paddingRight,transition:s.transition,transitions,brand:brand?box(brand):null,controls,css:[...document.querySelectorAll('link[rel=stylesheet]')].map(x=>new URL(x.href).pathname)};
 return info;
},{pin});
const results=[];
try{for(const path of paths){
 const page=await context.newPage();let result={path};
 try{
  await page.setViewportSize({width:390,height:900});
  const r=await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:25000});
  await page.waitForTimeout(650);
  const normal=await measure(page,false);
  await page.setViewportSize({width:200,height:900});
  const first=await measure(page,true);
  await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='paused'&&a instanceof CSSTransition&&/padding/.test(a.transitionProperty)).forEach(a=>a.play()));
  await page.waitForTimeout(500);
  const settled=await measure(page,false);
  result={path,status:r.status(),normal,first,settled,renderer:Object.fromEntries(Object.entries(r.headers()).filter(([k])=>k.includes('ugt')&&k.includes('renderer')))};
 }catch(e){result={path,error:String(e).slice(0,250)}}finally{await page.close()}
 results.push(result);console.log(JSON.stringify(result)); 
}
}finally{await context.close();await browser.close()}
console.log(JSON.stringify({summary:{routes:results.length,errors:results.filter(r=>r.error||r.status!==200).map(r=>r.path),firstFrameBrandLt44:results.filter(r=>r.first?.brand&&r.first.brand.w<44).map(r=>r.path),settledBrandLt44:results.filter(r=>r.settled?.brand&&r.settled.brand.w<44).map(r=>r.path),overflow:results.filter(r=>r.first?.overflow||r.settled?.overflow).map(r=>r.path),missingBrand:results.filter(r=>!r.first?.brand).map(r=>r.path),cacheEntries:cache.size},css:[...css].map(([path,meta])=>({path,...meta}))}));
if(results.some(r=>r.error||r.status!==200))process.exitCode=1;
