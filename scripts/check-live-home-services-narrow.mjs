import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const origin='https://urbangangtour.co.ke';
const paths=['/','/partnerships','/media','/experiences/schools'];
const browser=await chromium.launch({args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block',acceptDownloads:false});
await ctx.route('**/*',route=>{const r=route.request(),u=new URL(r.url()); if(u.origin!==origin||!['GET','HEAD'].includes(r.method())||r.isNavigationRequest()&&!paths.includes(u.pathname)||u.pathname.startsWith('/api/')&&!/^\/api\/site-data\/(events|products|gallery)$/.test(u.pathname)||r.resourceType()==='media')return route.abort();const h={...r.headers()};delete h.cookie;delete h.authorization;return route.continue({headers:h});});
await fs.mkdir('home-services-proof',{recursive:true});
for(const path of paths){
 const p=await ctx.newPage();
 try{
 const res=await p.goto(origin+path,{waitUntil:'domcontentloaded',timeout:30000});
 await p.evaluate(async()=>{await document.fonts.ready; await Promise.race([Promise.allSettled([...document.images].filter(i=>i.getBoundingClientRect().top<900).map(i=>i.decode())),new Promise(r=>setTimeout(r,8000))])});
 for(const width of [390,200,320,1366]){
 await p.setViewportSize({width,height:900});await p.waitForTimeout(550);
 const info=await p.evaluate(()=>{
 const bounds=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height,r.right].map(x=>Math.round(x*100)/100)};
 const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
 const data=e=>{let s=getComputedStyle(e);return {tag:e.tagName,cls:typeof e.className==='string'?e.className.slice(0,130):'',box:bounds(e),scroll:e.scrollWidth,style:{display:s.display,position:s.position,minWidth:s.minWidth,width:s.width,overflowX:s.overflowX,flex:s.flex,padding:s.padding,whiteSpace:s.whiteSpace,grid:s.gridTemplateColumns},text:e.textContent?.trim().slice(0,50)}};
 const bad=[...document.querySelectorAll('body *')].filter(e=>visible(e)&&e.getBoundingClientRect().width>innerWidth+1&&e.getBoundingClientRect().right>innerWidth+1).sort((a,b)=>b.getBoundingClientRect().right-a.getBoundingClientRect().right).slice(0,12).map(data);
 const header=[...document.querySelectorAll('.site-header,.site-header .header-content,.site-header .header-actions,.site-header .brand,.site-header .menu-toggle,.site-header .start-link,.site-header .header-rolling-label')].filter(visible).map(data);
 return {width:innerWidth,scroll:document.documentElement.scrollWidth,fonts:document.fonts.status,bad,header,schoolLinks:[...document.querySelectorAll('a[href*="/experiences/schools"]')].map(a=>a.getAttribute('href')),cta:[...document.querySelectorAll('.site-header a[href],main a[href]')].filter(visible).slice(0,12).map(a=>[a.getAttribute('href'),a.textContent.trim().slice(0,50)])};
 });console.log(JSON.stringify({path,status:res.status(),url:res.url(),...info}));
 if(width===200||width===390)await p.screenshot({path:'home-services-proof/'+(path==='/'?'home':path.slice(1).replaceAll('/','-'))+'-'+width+'.png'});
 }
 }catch(e){console.log(JSON.stringify({path,error:String(e)}))}finally{await p.close()}
}
await ctx.close();await browser.close();
