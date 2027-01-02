// Actual Chromium navigation; intercept all requests in an isolated context.
// Only candidate Workerd and public source assets, never the real network.
import {chromium} from 'playwright';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {readFile,stat} from 'node:fs/promises';import {resolve,extname,sep} from 'node:path';import assert from 'node:assert/strict';
import {programmeRendererPaths} from '../programme-renderer-paths.mjs';
const release=process.env.UGT_PROGRAMME_RENDERER_RELEASE,executablePath=process.env.UGT_CHROMIUM_PATH;assert.match(release||'',/^[a-f0-9]{20}$/);assert(executablePath);const origin='https://urbangangtour.co.ke',prefix='/__ugt_r_'+release;
const mf=new Miniflare(convertV4MiniflareOptions({name:'programme-browser-fixture',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],modules:true,scriptPath:resolve('.admin-client-build/latest-programme-renderer.js'),bindings:{UGT_PROGRAMME_RENDERER_RELEASE:release},assets:{directory:resolve(process.env.UGT_PROGRAMME_ASSET_DIR||'.open-next/assets'),binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true},assetConfig:{html_handling:'none'}},outboundService:async()=>{throw Error('External network prohibited in browser fixture')}}));
const mime={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon','.json':'application/json'};const root=resolve('public');const legacy=['/','/events','/gallery','/shop','/book','/about','/contact-us'];
const browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-background-networking','--disable-dev-shm-usage','--no-zygote','--disable-gpu']});
const output=resolve('school-brochure-preview');await import('node:fs/promises').then(fs=>fs.mkdir(output,{recursive:true}));
try{for(const width of [320,360,390,768,1366]){const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',isMobile:width<=390,hasTouch:width<=390});const seen=[],blockedExternal=[],errors=[],failed=[];
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;const type=req.resourceType(),flight=req.headers().rsc==='1'||u.searchParams.has('_rsc');seen.push({p,type,flight});if(u.origin!==origin){blockedExternal.push(u.origin);return route.abort();}if(!['GET','HEAD'].includes(req.method())){failed.push('mutation '+p);return route.abort();}if(programmeRendererPaths.includes(p)||p.startsWith(prefix+'/_next/static/')){const headers=new Headers();for(const k of ['accept','rsc','next-router-state-tree','next-router-prefetch','next-url','range','if-none-match'])if(req.headers()[k])headers.set(k,req.headers()[k]);const r=await mf.dispatchFetch(req.url(),{method:req.method(),headers});if(r.status!==200)failed.push('candidate '+p+' '+r.status);return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});}
 if(['/api/site-data/events','/api/campaigns'].includes(p))return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,error:'isolated_main_api_unavailable'})});if(p==='/release-client.js')return route.fulfill({status:200,contentType:'application/javascript',body:await readFile(resolve(root,'release-client.js'))});
 if(legacy.includes(p))return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><h1>Old renderer fixture</h1><a href="/experiences">Programmes</a><a href="/experiences/schools">School programmes</a></body></html>'});
 const dest=resolve(root,decodeURIComponent(p).replace(/^\//,''));if(dest.startsWith(root+sep)&&mime[extname(dest).toLowerCase()]){try{if((await stat(dest)).isFile())return route.fulfill({status:200,contentType:mime[extname(dest).toLowerCase()],body:await readFile(dest)})}catch{}}
 failed.push('local unknown '+p);return route.fulfill({status:404,body:'fixture blocked'});
 });

 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const response=await page.goto(origin+'/experiences/schools');assert.equal(response.status(),200);
 assert.equal(response.headers()['x-ugt-programme-renderer'],release);await page.locator('[data-school-brief]').waitFor();await page.evaluate(()=>document.fonts.ready);
 const brief=page.locator('[data-school-brief]');const offer=brief.locator('dl[aria-label="School programme modules"]');
 assert.deepEqual(await offer.locator('dt').allTextContents(),['Talent Day','Inspire','Green Impact','Live show','Full production','Recognition','Color Blast']);
 const text=await brief.innerText();for(const t of ['From KES 250,000','quote','separate school approval','Dance · Singing · Modelling · Comedy · Spoken word · Rap · Drama · Acrobatics · Public speaking · News reading · Painting · Drawing','Student safety and participation','camera-free option','A sample morning','accessible seating','first aid','+254 799 886 247','admin@urbangangtour.co.ke'])assert(text.includes(t),t);
 assert.equal(await page.locator('h1').count(),1);assert.equal(await brief.getByRole('link',{name:'+254 799 886 247'}).getAttribute('href'),'tel:+254799886247');
 assert.equal(await brief.locator('a[href="/book?type=school&programme=schools&season=2027#booking-enquiry"]').count(),2);
 const geom=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));assert(geom.scroll<=geom.client+2,JSON.stringify(geom));
 const verifyLabels=async medium=>{
   const data=await offer.evaluate(dl=>[...dl.querySelectorAll('dt')].map(dt=>{const node=dt.firstChild,style=getComputedStyle(dt),dd=dt.nextElementSibling,box=dt.getBoundingClientRect(),bodyBox=dd.getBoundingClientRect();let words=[];for(const m of node.textContent.matchAll(/\S+/g)){const range=document.createRange();range.setStart(node,m.index);range.setEnd(node,m.index+m[0].length);const rects=[...range.getClientRects()];words.push({word:m[0],lines:new Set(rects.map(r=>Math.round(r.top))).size,within:rects.every(r=>r.left>=box.left-1&&r.right<=box.right+1)})}return {label:dt.textContent,style:{wrap:style.overflowWrap,break:style.wordBreak,hyphens:style.hyphens},stacked:box.bottom<=bodyBox.top+1&&Math.abs(box.left-bodyBox.left)<=1,words}}));
   assert.equal(data.reduce((n,item)=>n+item.words.length,0),12);for(const item of data){assert(item.words.length>0);assert.equal(item.style.wrap,'normal');assert.equal(item.style.break,'normal');assert.equal(item.style.hyphens,'none');assert(item.stacked,JSON.stringify(item));for(const word of item.words){assert.equal(word.lines,1,JSON.stringify({medium,width,item}));assert(word.within,JSON.stringify({medium,width,item}));}}
   assert.equal(data.length,7);console.log('LABELS',medium,width,JSON.stringify(data));
 };
 await verifyLabels('screen');await offer.scrollIntoViewIfNeeded();await page.screenshot({path:resolve(output,'offer-'+width+'.png'),fullPage:true});
 if(width===1366){
   await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
   const back=page.getByRole('button',{name:'Back to top'});await back.waitFor({state:'visible'});
   await page.emulateMedia({media:'print'});await back.waitFor({state:'hidden'});await verifyLabels('print');
   await page.pdf({path:resolve(output,'school-print.pdf'),format:'A4',printBackground:true,margin:{top:'8mm',bottom:'8mm',left:'8mm',right:'8mm'}});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);console.log('PASS school brochure',width,JSON.stringify(geom));await ctx.close();
 }}finally{await browser.close();await mf.dispose()}
