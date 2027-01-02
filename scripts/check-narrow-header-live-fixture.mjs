// Production anonymous documents, read-only. Apply candidate through actual
// Workerd HTMLRewriter fixture; never deploy or alter the live renderer.
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {join} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const origin='https://urbangangtour.co.ke';
const paths=['/events','/gallery','/book','/about','/partnerships','/media','/magazine','/author/eugine-micah','/author/lucy-ogunde'];
const overlay=await readFile('narrow-header-overlay.mjs','utf8');
const entry=`import {withNarrowHeaderOverlay,NARROW_HEADER_CSS_PATH} from './narrow-header-overlay.mjs';
const pages=new Map();
const upstream={async fetch(req){const p=pages.get(new URL(req.url).pathname);if(!p)return new Response('missing',{status:404});return new Response(p.body,{status:p.status,headers:p.headers})}};
export default {async fetch(req,env,ctx){const u=new URL(req.url);if(req.method==='POST'&&u.pathname==='/fixture'){const v=await req.json();pages.set(v.path,v);return Response.json({ok:true})}return withNarrowHeaderOverlay(upstream,{enabled:req.headers.get('x-test-enable')==='1'}).fetch(req,env,ctx)}};
`;
const mf=new Miniflare(convertV4MiniflareOptions({name:'live-fixture',modules:[{type:'ESModule',path:join(process.cwd(),'entry.mjs'),contents:entry},{type:'ESModule',path:join(process.cwd(),'narrow-header-overlay.mjs'),contents:overlay}],modulesRoot:process.cwd(),compatibilityDate:'2024-09-23',outboundService:async()=>{throw Error('External network prohibited')}}));
const browser=await chromium.launch({args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block',acceptDownloads:false});
const stored=new Map(),assetCache=new Map();
let enabled=false;
const clean=h=>{h={...h};for(const k of ['set-cookie','content-encoding','content-length','transfer-encoding'])delete h[k];return h};
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());if(u.origin!==origin||!['GET','HEAD'].includes(req.method())||req.isNavigationRequest()&&!paths.includes(u.pathname)||u.pathname.startsWith('/api/')&&!/^\/api\/site-data\/(events|products|gallery)$/.test(u.pathname)||['media','font'].includes(req.resourceType())||req.resourceType()==='image'&&!/logo/i.test(u.pathname))return route.abort();
 if(u.pathname==='/_ugt/public-header-r20270102-1.css'){const r=await mf.dispatchFetch(origin+u.pathname);return route.fulfill({status:r.status,headers:clean(Object.fromEntries(r.headers)),body:Buffer.from(await r.arrayBuffer())})}
 const h={...req.headers()};delete h.cookie;delete h.authorization;delete h['proxy-authorization'];
 if(req.isNavigationRequest()){
   if(!stored.has(u.pathname)){
     const r=await route.fetch({headers:h,maxRedirects:0,timeout:20000});assert.equal(r.status(),200,u.pathname);assert.ok(!r.headers()['set-cookie'],u.pathname+' unexpected cookie');
     const record={path:u.pathname,status:r.status(),headers:clean(r.headers()),body:await r.text()};stored.set(u.pathname,record);
     await mf.dispatchFetch(origin+'/fixture',{method:'POST',body:JSON.stringify(record),headers:{'content-type':'application/json'}});
   }
   const r=await mf.dispatchFetch(origin+u.pathname,{headers:{accept:'text/html','x-test-enable':enabled?'1':'0'}});
   const body=await r.text();assert.equal(body.includes('/_ugt/public-header-r20270102-1.css'),enabled,u.pathname+' overlay marker');
   assert.equal(r.headers.get('content-security-policy'),stored.get(u.pathname).headers['content-security-policy']??null);
   return route.fulfill({status:r.status,headers:clean(Object.fromEntries(r.headers)),body});
 }
 const immutable=/\/_(?:next\/static|_ugt_r_|ugt_[a-z_]+_r)/.test(u.pathname)&&u.pathname.includes('/static/');
 if(immutable&&assetCache.has(u.href))return route.fulfill(assetCache.get(u.href));
 if(immutable){const r=await route.fetch({headers:h,maxRedirects:0,timeout:15000});const item={status:r.status(),headers:clean(r.headers()),body:await r.body()};if(r.ok()&&!r.headers()['set-cookie']&&/immutable/i.test(r.headers()['cache-control']||''))assetCache.set(u.href,item);return route.fulfill(item);}
 return route.continue({headers:h});
});
const measure=async(page,pin=false)=>page.evaluate(pin=>{
 const h=document.querySelector('.site-header .header-content'),brand=document.querySelector('.site-header .brand');
 if(!h||!brand)throw Error('header controls absent');
 const anim=h.getAnimations().filter(a=>a instanceof CSSTransition&&/padding/.test(a.transitionProperty));
 if(pin)for(const a of anim){a.pause();a.currentTime=0}
 h.getBoundingClientRect();
 const bx=e=>{const r=e.getBoundingClientRect();return [r.width,r.height,r.left,r.right]};
 const controls=[...h.querySelectorAll('a[href],button')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(bx);
 return {brand:bx(brand),pad:getComputedStyle(h).paddingLeft,transitions:anim.map(a=>a.transitionProperty),width:innerWidth,controls};
},pin);
await mkdir('narrow-overlay-preview',{recursive:true});
try{
for(const path of paths){
 const results=[];
 for(enabled of [false,true]){
  const page=await context.newPage();
  try{
   await page.setViewportSize({width:390,height:900});
   await page.goto(origin+path,{waitUntil:'domcontentloaded',timeout:25000});
   await page.waitForTimeout(900);
   if(enabled)await page.waitForFunction(()=>[...document.styleSheets].some(s=>s.href&&s.href.endsWith('/_ugt/public-header-r20270102-1.css')));
   const normal=await measure(page);
   if(path==='/events')await page.locator('.site-header').screenshot({path:'narrow-overlay-preview/'+(enabled?'after':'before')+'-390.png'});
   await page.setViewportSize({width:200,height:900});const narrow=await measure(page,true);
   if(path==='/events')await page.locator('.site-header').screenshot({path:'narrow-overlay-preview/'+(enabled?'after':'before')+'-200.png',animations:'allow'});
   if(enabled){assert.ok(narrow.brand[0]>=44,path+' candidate touch target');assert.equal(narrow.transitions.length,0,path+' candidate transitions');assert.ok(narrow.controls.every(r=>r[0]>=44&&r[1]>=44),path+' control targets');}
   else assert.ok(narrow.brand[0]<44,path+' exact red expected');
   results.push({normal,narrow});
  }finally{await page.close()}
 }
 assert.deepEqual(results[0].normal,results[1].normal,path+' 390 unchanged');
 console.log(JSON.stringify({path,red:results[0].narrow,green:results[1].narrow,normalUnchanged:true}));
}
console.log('PASS 9 actual pinned production HTML fixtures, 18 browser views, 390 unchanged, 200 first-frame target corrected through Workerd');
}finally{await context.close();await browser.close();await mf.dispose()}
