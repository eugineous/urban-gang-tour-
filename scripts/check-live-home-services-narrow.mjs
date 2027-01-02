import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin='https://urbangangtour.co.ke', css="@media screen and (max-width:279px){\n  body:has([data-tour-stage]) .site-header .header-content{\n    display:grid!important;grid-template-columns:52px minmax(0,1fr) 44px;gap:4px;\n    padding-inline:max(8px,env(safe-area-inset-left),env(safe-area-inset-right));transition:none;\n  }\n  body:has([data-tour-stage]) .site-header .brand{grid-column:1;grid-row:1;margin:0}\n  body:has([data-tour-stage]) .site-header .header-actions{grid-column:2;grid-row:1;margin:0;min-width:0;flex-wrap:wrap;gap:4px;justify-content:center}\n  body:has([data-tour-stage]) .site-header .menu-toggle{grid-column:3;grid-row:1;width:44px;min-width:44px}\n  body:has([data-tour-stage]) .site-header .start-link{width:100%;min-width:44px;padding:8px 5px;font-size:12px;white-space:normal;text-align:center}\n  body:has([data-tour-stage]) .site-header .header-rolling-label{height:auto;white-space:normal;overflow:visible}\n  body:has([data-tour-stage]) .site-header .header-rolling-label>span+span{display:none}\n}";
const b=await chromium.launch({args:['--no-sandbox']});const c=await b.newContext({viewport:{width:390,height:900},serviceWorkers:'block',acceptDownloads:false});
await c.route('**/*',route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==origin||!['GET','HEAD'].includes(r.method())||r.isNavigationRequest()&&u.pathname!=='/'||u.pathname.startsWith('/api/')&&!/^\/api\/site-data\/(events|products|gallery)$/.test(u.pathname)||r.resourceType()==='media')return route.abort();const h={...r.headers()};delete h.cookie;delete h.authorization;return route.continue({headers:h})});
await fs.mkdir('home-services-proof',{recursive:true});await fs.writeFile('home-services-proof/home-narrow-candidate.css',css);
const p=await c.newPage(); const res=await p.goto(origin,{waitUntil:'domcontentloaded',timeout:30000});assert.equal(res.status(),200);
await p.evaluate(async()=>{await document.fonts.ready;await Promise.race([Promise.allSettled([...document.images].filter(i=>i.getBoundingClientRect().top<900).map(i=>i.decode())),new Promise(r=>setTimeout(r,8000))])});
const measure=()=>p.evaluate(()=>{
 const header=document.querySelector('.site-header');
 const selector=['.brand','.start-link','.menu-toggle'];
 const controls=selector.map(s=>{const e=header.querySelector(s),r=e.getBoundingClientRect(), hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {s,x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,hit:!!hit&&e.contains(hit),href:e.getAttribute('href'),text:e.textContent.trim()}})
 return {w:innerWidth,document:document.documentElement.scrollWidth,header:header.scrollWidth,controls,fontStatus:document.fonts.status};
});
const base={};await p.evaluate(()=>window.scrollTo(0,0));
for(const w of [390,200,320,1366]){await p.setViewportSize({width:w,height:900});await p.waitForTimeout(550);base[w]=await measure();await p.screenshot({path:'home-services-proof/home-before-'+w+'.png'});console.log(JSON.stringify({phase:'before',...base[w]}))}
assert.ok(base[200].controls[2].w<44||base[200].controls[2].right>200);
await p.addStyleTag({content:css});
const good=m=>{assert.ok(m.header<=m.w+1,JSON.stringify(m));for(const e of m.controls)assert.ok(e.w>=44&&e.h>=44&&e.x>=0&&e.right<=m.w+1&&e.hit,JSON.stringify(e));assert.equal(m.controls[1].href,'/events?kind=ticketed');assert.ok(m.controls[1].text.includes('Get Tickets'));assert.equal(m.controls[0].href,'/');assert.ok(m.document<=m.w+1);};
for(const w of [390,200,320,1366]){await p.setViewportSize({width:w,height:900});const first=await measure();await p.waitForTimeout(550);const after=await measure();console.log(JSON.stringify({phase:'after',first,...after}));await p.screenshot({path:'home-services-proof/home-after-'+w+'.png'});if(w===200){good(first);good(after)}else{assert.deepEqual(after.controls.map(({x,y,w,h,right,bottom,href})=>({x,y,w,h,right,bottom,href})),base[w].controls.map(({x,y,w,h,right,bottom,href})=>({x,y,w,h,right,bottom,href})))}}
await p.setViewportSize({width:200,height:900});await p.waitForTimeout(550);
await p.evaluate(()=>{const badge=document.querySelector('.site-header .cart-count');badge?.removeAttribute('data-empty');if(badge)badge.textContent='1';});
const filled=await measure();good(filled);console.log(JSON.stringify({phase:'nonempty-cart-fixture',...filled}));await p.screenshot({path:'home-services-proof/home-after-cart-200.png'});
await c.close();await b.close();
