import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const fixtures=JSON.parse(await readFile(new URL('./composite-public-routing-fixture.json',import.meta.url),'utf8'));
fixtures['narrow-header-overlay.mjs']=await readFile(new URL('../narrow-header-overlay.mjs',import.meta.url),'utf8');
const sums={'home-renderer-routing.mjs':'0ca415050f2b5298e42d84241fb6b34706ce4bb346c9599c5e5ed8643ef88e6e','gallery-renderer-routing.mjs':'feef04ac2da672da064177d6d9585513acbe48eb06673beb44221f18436e5d31','programme-renderer-routing.mjs':'8776ca80f6bc4ce5eea8aff1ebb158e8570ec74f20770ede6093c056f5ca8e08','programme-renderer-paths.mjs':'4744f781cfd05674eb058792e3f410540ef5c06450cf045da61fdb5e31dc0853','front-routing.mjs':'2fd367854708b5794cdcc720c9b60588e5131eaf4576eea4de9295e82b8840b9','home-projection.mjs':'e12a40b7cbd7cd9a332839c0b22ee0d3183c7dbceeb90f8a3a9a26129a725d44','gallery-projection.mjs':'7b61de135ceed969b3509fe3ea5941478f7f5aaa0874992966570f3cf8e6cc2d'};
const hash=s=>createHash('sha256').update(s).digest('hex');
for(const [n,expected] of Object.entries(sums))assert.equal(hash(fixtures[n]),expected,n);
for(const n of ['services-renderer-routing.mjs','about-renderer-routing.mjs','about-projection.mjs','public-dynamic-renderer-routing.mjs','public-dynamic-projection.mjs'])console.log('MODULE',n,hash(fixtures[n]));
console.log('PASS exact captured active router dependency byte hashes');
const dir=await mkdtemp(join(tmpdir(),'ugt-composite-'));
const entry=`
import {withAboutRenderer} from './about-renderer-routing.mjs';
import {withPublicDynamicRenderer} from './public-dynamic-renderer-routing.mjs';
import {withGalleryRenderer} from './gallery-renderer-routing.mjs';
import {withEventsRenderer} from './events-renderer-routing.mjs';
import {withBookingRenderer} from './booking-renderer-routing.mjs';
import {withHomeRenderer} from './home-renderer-routing.mjs';
import {withServicesRenderer} from './services-renderer-routing.mjs';
import {withProgrammeRenderer} from './programme-renderer-routing.mjs';
import {withFront} from './front-routing.mjs';
import {withNarrowHeaderOverlay} from './narrow-header-overlay.mjs';
const releases={home:'78d0a307c5b1a8140087',nextHome:'4ed72b88912f2b37f9da',gallery:'1ecd4e33884a512fb0b3',events:'e6561ef02143d7ea5a72',book:'559a6e315948e51082c6',programme:'0c7a33ff732acb677f6c',nextProgramme:'5bc7bec386670e537783',about:'0cfc4fa03a5eb919beb1',services:'23fbf614bc045a3db2d5',dynamic:'9a8eae941ab0162efd29'};
const prefix={home:'/_ugt_home_r',nextHome:'/_ugt_home_r',gallery:'/_ugt_gallery_r',events:'/_ugt_events_r',book:'/_ugt_book_r',programme:'/__ugt_r_',nextProgramme:'/__ugt_r_',about:'/_ugt_about_r',services:'/__ugt_r_',dynamic:'/_ugt_public_dynamic_r'};
const mk=(name,kind)=>({async fetch(req){const p=new URL(req.url);if(req.headers.has('cookie')||req.headers.has('authorization'))throw Error('credentials crossed private service');if(p.pathname.includes('/_next/static/'))return new Response(req.method==='HEAD'?null:'asset:'+name,{headers:{'content-type':'application/javascript','x-fixture-origin':name}});if(name==='about'){if(req.method!=='POST'||p.pathname!=='/__ugt-about-render')throw Error('private about path');const data=await req.json();if(data.published!==null||Object.keys(data.seo).length)throw Error('bad projected JSON');}
let dynamicPath='';if(name==='dynamic'){if(req.method!=='POST'||p.pathname!=='/__ugt-public-dynamic-render')throw Error('wrong private dynamic path');const data=await req.json();dynamicPath=data.path;if(dynamicPath==='/magazine'){if(data.issues[0].priceKes!==523)throw Error('wrong magazine fixture');}else if(data.published!==null||data.events.length!==0)throw Error('wrong author fixture');}
const h={'content-type':'text/html','x-fixture-origin':name};h['x-ugt-'+kind+'-renderer']=releases[name];return new Response('<html><head></head><body data-about-release="'+releases[name]+'" data-public-dynamic-release="'+releases[name]+'" data-public-dynamic-path="'+dynamicPath+'">'+name+' '+prefix[name]+releases[name]+'/_next/static/file.js</body></html>',{headers:h})}});
const canonical={async fetch(req){if(req.method==='GET'&&new URL(req.url).pathname==='/api/site-data/events')return Response.json({ok:true,events:[]});return new Response(req.method==='HEAD'?null:'canonical:'+await req.text(),{headers:{'x-fixture-origin':'canonical','x-fixture-cookie':req.headers.get('cookie')||'','x-fixture-method':req.method}})}};
const front={async fetch(req){return new Response(req.method==='HEAD'?null:'front:'+new URL(req.url).pathname,{headers:{'content-type':'text/html','x-fixture-origin':'front'}})}};
const query=() => async(sql,params)=>{if(sql.includes('FROM magazine_issues'))return [{id:'2026-12',title:'Synthetic issue',price_kes:523,headline:'Synthetic issue headline',image_src:null,has_slide:true,page_count:8}];if(!['/about','/author/eugine-micah','/author/lucy-ogunde'].includes(params[0])||params[1]!=='seo:'+params[0])throw Error('unexpected query');return [{published:null,seo:null}]};
export default {fetch(req){const overlay=req.headers.get('x-fixture-overlay')==='1'; const flag=req.headers.get('x-fixture-flags')||'00',failure=req.headers.get('x-fixture-failure')||'',collision=req.headers.get('x-fixture-collision')||'';
const h=new Headers(req.headers);for(const k of ['x-fixture-flags','x-fixture-failure','x-fixture-collision','x-fixture-overlay'])h.delete(k);req=new Request(req,{headers:h});
const env={UGT_HOME_RENDERER_RELEASE:releases.home,UGT_HOME_RENDERER_ENABLED:'true',UGT_PROGRAMME_RENDERER_RELEASE:releases.programme,UGT_PROGRAMME_RENDERER_ENABLED:'true',UGT_PROGRAMME_RENDERER_NEXT_RELEASE:releases.nextProgramme,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true',UGT_BOOKING_RENDERER_RELEASE:releases.book,UGT_BOOKING_RENDERER_ENABLED:'true',UGT_PRIVATE_BOOKING_V2:'true',SESSION_SECRET:'fixture-only',FRONT_RENDERER:front,HOME_RENDERER:mk('home','home'),HOME_RENDERER_NEXT:mk('nextHome','home'),GALLERY_RENDERER:mk('gallery','gallery'),EVENTS_RENDERER:mk('events','events'),BOOKING_RENDERER:mk('book','booking'),PROGRAMME_RENDERER:mk('programme','programme'),PROGRAMME_RENDERER_NEXT:mk('nextProgramme','programme'),ABOUT_RENDERER:mk('about','about'),SERVICES_RENDERER:mk('services','services'),PUBLIC_DYNAMIC_RENDERER:mk('dynamic','public-dynamic')};
if(failure)env[failure]={fetch:async()=>new Response('wrong generation',{status:200,headers:{'content-type':'text/html'}})};
const services=(live)=>withServicesRenderer(live,{enabled:flag[1]==='1',...(collision?{id:releases[collision]}:{})});
const about=(live)=>withAboutRenderer(live,query,{enabled:flag[0]==='1',id:releases.about});
const dynamic=(live)=>withPublicDynamicRenderer(live,query,{enabled:flag[2]==='1',id:releases.dynamic});
const live=dynamic(about(withGalleryRenderer(withEventsRenderer(withBookingRenderer(withHomeRenderer(services(withProgrammeRenderer(withFront(canonical)))))))));
return withNarrowHeaderOverlay(live,{enabled:overlay}).fetch(req,env,{})}};
`;
let mf;
try{
for(const [n,s] of Object.entries({...fixtures,'entry.mjs':entry})){const p=join(dir,n);await mkdir(dirname(p),{recursive:true});await writeFile(p,s);}
mf=new Miniflare(convertV4MiniflareOptions({name:'composite',compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:join(dir,'entry.mjs'),contents:entry},...Object.entries(fixtures).map(([n,contents])=>({type:'ESModule',path:join(dir,n),contents}))],modulesRoot:dir,outboundService:async()=>{throw Error('External network prohibited')}}));
const fetch=(p,flags='00',opts={})=>mf.dispatchFetch('https://urbangangtour.co.ke'+p,{...opts,headers:{...opts.headers,'x-fixture-flags':flags}});
const origin=async(p,expected,flags='00',opts={})=>{const r=await fetch(p,flags,opts);assert.equal(r.headers.get('x-fixture-origin')||(r.headers.get('x-ugt-booking-renderer')==='559a6e315948e51082c6'?'book':null),expected,p+' '+flags+' '+r.status+' '+await r.clone().text());return r;};
for(const f of ['000','001','010','011','100','101','110','111']){
 for(const [p,n] of [['/','nextHome'],['/gallery','gallery'],['/events','events'],['/book','book'],['/experiences/schools','nextProgramme'],['/about',f[0]==='1'?'about':'front'],['/partnerships',f[1]==='1'?'services':'front'],['/media',f[1]==='1'?'services':'front'],['/magazine',f[2]==='1'?'dynamic':'canonical'],['/magazine/library','canonical'],['/author/eugine-micah',f[2]==='1'?'dynamic':'canonical'],['/author/lucy-ogunde',f[2]==='1'?'dynamic':'canonical'],['/admin','canonical'],['/api/health','canonical'],['/shop','canonical']])await origin(p,n,f);
 for(const [p,n] of [['/_ugt_home_r78d0a307c5b1a8140087','home'],['/_ugt_home_r4ed72b88912f2b37f9da','nextHome'],['/_ugt_gallery_r1ecd4e33884a512fb0b3','gallery'],['/_ugt_events_re6561ef02143d7ea5a72','events'],['/_ugt_book_r559a6e315948e51082c6','book'],['/__ugt_r_0c7a33ff732acb677f6c','programme'],['/__ugt_r_5bc7bec386670e537783','nextProgramme'],['/_ugt_about_r0cfc4fa03a5eb919beb1','about'],['/__ugt_r_23fbf614bc045a3db2d5','services'],['/_ugt_public_dynamic_r9a8eae941ab0162efd29','dynamic'],['/__ugt_front','front']]){
  const r=await origin(p+'/_next/static/test.js',n,f);
  if(n!=='front')assert.equal(await r.text(),'asset:'+n);
 }
 for(const p of ['/about','/partnerships','/media','/admin','/api/health','/book','/gallery','/events','/experiences/schools','/magazine','/author/eugine-micah','/magazine/library']){const r=await origin(p,'canonical',f,{method:'POST',headers:{cookie:'synthetic-owner'},body:'private mutation fixture'});assert.equal(r.headers.get('x-fixture-cookie'),'synthetic-owner');assert.equal(await r.text(),'canonical:private mutation fixture');}
 assert.equal((await fetch('/__ugt-about-render',f,{method:'POST'})).status,404);
 assert.equal((await fetch('/__ugt-public-dynamic-render',f,{method:'POST'})).status,404);
 console.log('PASS independent flags, 15 documents, 11 immutable asset namespaces, 12 private/mutation boundaries',f);
}
for(const [id,name] of [['programme','0c7a33ff732acb677f6c'],['nextProgramme','5bc7bec386670e537783']]){await origin('/__ugt_r_'+name+'/_next/static/test.js',id,'11',{headers:{'x-fixture-collision':id}});await origin('/partnerships','front','11',{headers:{'x-fixture-collision':id}});}
await origin('/about','front','11',{headers:{'x-fixture-failure':'ABOUT_RENDERER'}});
await origin('/partnerships','front','11',{headers:{'x-fixture-failure':'SERVICES_RENDERER'}});
await origin('/media','front','11',{headers:{'x-fixture-failure':'SERVICES_RENDERER'}});
assert.equal((await fetch('/__ugt_r_23fbf614bc045a3db2d5/_next/static/test.js','00',{headers:{'x-fixture-failure':'SERVICES_RENDERER'}})).status,503);
for(const p of ['/magazine','/author/eugine-micah','/author/lucy-ogunde']){await origin(p,'canonical','111',{headers:{'x-fixture-failure':'PUBLIC_DYNAMIC_RENDERER'}});await origin(p,'canonical','111',{headers:{authorization:'Bearer fixture'}});}
console.log('PASS duplicate programme release collision guard, failed renderer fallback, asset type fail-closed');
const link='/_ugt/public-header-r20270102-2.css';
const docs=['/','/experiences/schools','/events','/gallery','/book','/about','/partnerships','/media','/magazine','/author/eugine-micah','/author/lucy-ogunde'];
const on={'x-fixture-overlay':'1',accept:'text/html'};
for(const p of docs){
 const before=await fetch(p,'111',{headers:{accept:'text/html'}});
 const after=await fetch(p,'111',{headers:on});
 assert.equal(after.status,200,p);
 assert.ok((await after.text()).includes('href="'+link+'"'),p);
 assert.ok(!(await before.text()).includes(link),p);
 const rsc=await fetch(p+'?_rsc=test','111',{headers:{...on,RSC:'1'}});
 assert.ok(!(await rsc.text()).includes(link));
 const head=await fetch(p,'111',{method:'HEAD',headers:on});assert.equal(await head.text(),'');
}
for(const p of ['/shop','/admin','/book/status','/magazine/library','/account','/api/health','/experiences/campuses','/_ugt_events_re6561ef02143d7ea5a72/_next/static/test.js']){
 const r=await fetch(p,'111',{headers:on});assert.ok(!(await r.text()).includes(link),p);
}
for(const p of docs){const r=await fetch(p,'111',{method:'POST',headers:on,body:'synthetic'});assert.equal(await r.text(),'canonical:synthetic');}
for(const [p,renderer] of [['/','HOME_RENDERER_NEXT'],['/experiences/schools','PROGRAMME_RENDERER_NEXT'],['/events','EVENTS_RENDERER'],['/gallery','GALLERY_RENDERER'],['/about','ABOUT_RENDERER'],['/partnerships','SERVICES_RENDERER'],['/magazine','PUBLIC_DYNAMIC_RENDERER']]){
 const r=await fetch(p,'111',{headers:{...on,'x-fixture-failure':renderer}});assert.ok(!(await r.text()).includes(link),p);
}
const a=await fetch(link,'111',{headers:on});assert.equal(a.status,200);assert.match(a.headers.get('content-type'),/^text\/css/);assert.match(await a.text(),/max-width:279px/);
const stage=await fetch(link,'111');assert.match(await stage.text(),/transition:none!important/);
const head=await fetch(link,'111',{method:'HEAD',headers:on});assert.equal(await head.text(),'');
console.log('PASS exact renderer stage/active/rollback CSS and public-only document/mutation/private/cache boundaries');

}finally{if(mf)await mf.dispose();await rm(dir,{recursive:true,force:true})}

const overlayContents=fixtures['narrow-header-overlay.mjs'];
const directEntry=`
import {withNarrowHeaderOverlay} from './narrow-header-overlay.mjs';
const body='<html><head><title>fixture</title></head><body>fixture</body></html>';
const canonical={fetch(req){const mode=req.headers.get('x-fixture-mode')||'valid';const h={'content-type':mode==='json'?'application/json':'text/html','x-ugt-events-renderer':mode==='wrong'?'wrong':'e6561ef02143d7ea5a72','cache-control':'no-store, no-transform','cloudflare-cdn-cache-control':'no-store','content-security-policy':"default-src 'none'; style-src 'self'; frame-ancestors 'none'",'etag':'"synthetic"','last-modified':'Wed, 01 Jan 2020 00:00:00 GMT','content-length':String(body.length)};
if(mode==='cookie')h['set-cookie']='synthetic=1; Secure';
if(mode==='redirect')h['location']='/other';
return new Response(req.method==='HEAD'?null:body,{status:mode==='error'?503:mode==='redirect'?302:200,headers:h})}};
export default {fetch(req,env,ctx){return withNarrowHeaderOverlay(canonical,{enabled:req.headers.get('x-fixture-overlay')==='1'}).fetch(req,env,ctx)}};
`;
const direct=new Miniflare(convertV4MiniflareOptions({name:'direct',modules:[{type:'ESModule',path:join(process.cwd(),'direct.mjs'),contents:directEntry},{type:'ESModule',path:join(process.cwd(),'narrow-header-overlay.mjs'),contents:overlayContents}],modulesRoot:process.cwd(),compatibilityDate:'2024-09-23',outboundService:async()=>{throw Error('External network prohibited')}}));
try{
 const req=(p='/events',headers={},method='GET')=>direct.dispatchFetch('https://urbangangtour.co.ke'+p,{method,redirect:'manual',headers:{accept:'text/html','x-fixture-overlay':'1',...headers}});
 const live=await req(),html=await live.text();assert.ok(html.includes('/_ugt/public-header-r20270102-2.css'));assert.ok(html.includes('<body>fixture</body>'));
 assert.equal(live.headers.get('content-security-policy'),"default-src 'none'; style-src 'self'; frame-ancestors 'none'");
 assert.equal(live.headers.get('cache-control'),'no-store, no-transform');
 assert.equal(live.headers.get('cloudflare-cdn-cache-control'),'no-store');
 for(const k of ['etag','last-modified','content-length'])assert.equal(live.headers.get(k),null);
 for(const mode of ['wrong','cookie','json','error','redirect']){const r=await req('/events',{'x-fixture-mode':mode});assert.ok(!(await r.text()).includes('/_ugt/public-header-r20270102-2.css'),mode);assert.equal(r.headers.get('etag'),'"synthetic"');}
 for(const [p,headers,method] of [['/events',{authorization:'Bearer synthetic'},'GET'],['/events',{RSC:'1'},'GET'],['/events?_rsc=fixture',{},'GET'],['/events',{accept:'application/json'},'GET'],['/events',{},'HEAD'],['/events',{},'POST'],['/book/status',{},'GET'],['/events/child',{},'GET'],['/events',{'x-fixture-overlay':'0'},'GET']]){
  const response=await req(p,headers,method);assert.ok(!(await response.text()).includes('/_ugt/public-header-r20270102-2.css'),p+' '+method);assert.equal(response.headers.get('etag'),'"synthetic"');
 }
 for(const enabled of ['0','1']){const r=await req('/_ugt/public-header-r20270102-2.css',{'x-fixture-overlay':enabled});assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/immutable/);assert.match(await r.text(),/transition:none!important/);}
 for(const enabled of ['0','1']){const r=await req('/_ugt/public-header-r20270102-1.css',{'x-fixture-overlay':enabled});assert.equal(await r.text(),'@media screen and (max-width:279px){.site-header .header-content{transition:none!important}}\n');}
 console.log('PASS standalone Workerd exact release gate, disabled/stage rollback, CSP/cache/validator integrity and request/response exclusions');
}finally{await direct.dispose()}
