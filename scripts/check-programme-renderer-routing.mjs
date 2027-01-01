import test from 'node:test';
import assert from 'node:assert/strict';
import {createProgrammeRenderer,programmeAssetPrefix,withProgrammeRenderer} from '../programme-renderer-routing.mjs';

import {programmeRendererPaths} from '../programme-renderer-paths.mjs';
const release='a'.repeat(20),prefix=programmeAssetPrefix(release),root='https://urbangangtour.co.ke';
const req=(path,opts={})=>new Request(new URL(path,root),opts);
const config={UGT_PROGRAMME_RENDERER_RELEASE:release,UGT_PROGRAMME_RENDERER_ENABLED:'true'};
const flightHeaders={RSC:'1','Next-Router-State-Tree':'old','Next-Router-Prefetch':'1','Next-Router-Segment-Prefetch':'old','Next-Url':'/old',Accept:'text/x-component',Cookie:'ugt_admin=secret',Authorization:'Bearer secret'};
function fixture(options={}){
 const calls=[];
 const main={scheduled:()=>{},queue:()=>{},fetch:async r=>{calls.push(['main',r]);return new Response('old main',{headers:{'Content-Type':'text/html'}})}};
 const candidate=createProgrammeRenderer({fetch:async r=>{
   calls.push(['new next',r]);
   if(options.fail)throw Error('fixture failure');
   return new Response('new programme',{status:options.htmlStatus||200,headers:{'Content-Type':options.htmlType||'text/html; charset=utf-8',...(options.badCookie?{'Set-Cookie':'private=bad'}:{})}});
 }});
 const ASSETS={fetch:async r=>{calls.push(['asset',r]);return new Response(options.assetStatus===304?null:'asset',{status:options.assetStatus||200,headers:{'Content-Type':options.assetType||'application/javascript','ETag':'"fixture"','Content-Range':'bytes 0-4/5','Set-Cookie':'bad=bad','Clear-Site-Data':'"cookies"'}})}};
 const env={...config,PROGRAMME_RENDERER:{fetch:async r=>{calls.push(['new service',r]);return candidate.fetch(r,{...config,ASSETS},{})}}};
 return {calls,env,main,candidate,app:withProgrammeRenderer(main),ASSETS};
}
test('canonical programme documents only; strip all query, cookies, auth and flight headers',async()=>{
 for(const path of ['/experiences','/experiences/schools','https://www.urbangangtour.co.ke/experiences']){
  const {calls,app,env}=fixture();
  const res=await app.fetch(req(path+'?tracking=private&_rsc=old',{headers:flightHeaders}),env,{});
  assert.equal(res.status,200);assert.equal(await res.text(),'new programme');
  assert.equal(res.headers.get('x-ugt-programme-renderer'),release);assert.equal(res.headers.get('cache-control'),'no-store');assert.equal(calls.length,2);
  for(const [name,request] of calls){assert.match(name,/^new/);assert.equal(new URL(request.url).search,'');assert.equal(request.headers.get('cookie'),null);assert.equal(request.headers.get('authorization'),null);assert.equal(request.headers.get('rsc'),null);assert.equal(request.headers.get('next-router-state-tree'),null);assert.equal(request.headers.get('accept'),'text/html');assert.equal(request.body,null);}
 }
});
test('default-off, malformed release, noncanonical and all unrelated routes preserve exact prior request',async()=>{
 for(const [path,method] of [['/','GET'],['/experiences/campus','GET'],['/experiences/schools/','GET'],['/about','GET'],['/shop','GET'],['/events','GET'],['/checkout?event=one','GET'],['/admin?tab=Pipeline','GET'],['/api/site-data/events','GET'],['/experiences','POST'],['http://urbangangtour.co.ke/experiences','GET'],['https://example.invalid/experiences','GET'],['/_next/static/old.js','GET'],['/__ugt_shop/_next/static/old.js','GET'],['/__ugt_front/_next/static/old.js','GET'],['/__ugt_r_'+('b'.repeat(20))+'/_next/static/old.js','GET'],[prefix+'/_next/static/%2fprivate','GET']]){
  const {app,env,calls,main}=fixture();
  const request=req(path,{method,...(method==='POST'?{body:'unchanged'}:{})});
  assert.equal(await(await app.fetch(request,env,{})).text(),'old main');assert.equal(calls.length,1);assert.equal(calls[0][1],request);assert.equal(app.scheduled,main.scheduled);assert.equal(app.queue,main.queue);
 }
 for(const envOverride of [{UGT_PROGRAMME_RENDERER_ENABLED:undefined},{UGT_PROGRAMME_RENDERER_ENABLED:true},{UGT_PROGRAMME_RENDERER_RELEASE:'invalid'}]){
  const {app,env,calls}=fixture();const request=req('/experiences',{headers:flightHeaders});
  assert.equal(await(await app.fetch(request,{...env,...envOverride},{})).text(),'old main');assert.equal(calls.length,1);assert.equal(calls[0][1],request);
 }
});
test('RSC failures render a new old-main document, never cross-build flight; ordinary failures preserve original',async()=>{
 for(const opts of [{fail:true},{htmlStatus:500},{htmlStatus:302},{htmlType:'text/x-component'},{badCookie:true}]){
  const {app,env,calls}=fixture(opts);
  const res=await app.fetch(req('/experiences?q=keep&_rsc=drop',{headers:flightHeaders}),env,{});
  assert.equal(await res.text(),'old main');const [target,fallback]=calls.at(-1);
  assert.equal(target,'main');assert.equal(new URL(fallback.url).search,'?q=keep');assert.equal(fallback.headers.get('rsc'),null);assert.equal(fallback.headers.get('next-router-state-tree'),null);assert.equal(fallback.headers.get('accept'),'text/html');assert.equal(fallback.headers.get('cookie'),'ugt_admin=secret');assert.equal(fallback.headers.get('authorization'),'Bearer secret');
 }
 const {app,env,calls}=fixture({fail:true});const original=req('/experiences?q=keep',{headers:{Cookie:'private=1'}});
 assert.equal(await(await app.fetch(original,env,{})).text(),'old main');assert.equal(calls.at(-1)[1],original);
});
test('candidate namespace remains usable when HTML activation rolled back; old assets unchanged',async()=>{
 for(const status of [200,206,304,416]){
  const {app,env,calls}=fixture({assetStatus:status});
  env.UGT_PROGRAMME_RENDERER_ENABLED='false';
  const res=await app.fetch(req(prefix+'/_next/static/chunks/app.js?q=strip',{headers:{Cookie:'secret=1',Authorization:'Bearer secret',Range:'bytes=0-4','If-None-Match':'"fixture"'}}),env,{});
  assert.equal(res.status,status);assert.equal(res.headers.get('set-cookie'),null);assert.equal(res.headers.get('clear-site-data'),null);assert.equal(res.headers.get('etag'),'"fixture"');
  assert.equal(calls.length,2);assert.equal(calls[1][0],'asset');assert.equal(new URL(calls[1][1].url).pathname,'/_next/static/chunks/app.js');
  for(const [,r] of calls){assert.equal(new URL(r.url).search,'');assert.equal(r.headers.get('cookie'),null);assert.equal(r.headers.get('authorization'),null);assert.equal(r.headers.get('range'),'bytes=0-4');assert.equal(r.headers.get('if-none-match'),'"fixture"');}
  calls.length=0;assert.equal(await(await app.fetch(req('/experiences'),env,{})).text(),'old main');assert.equal(calls[0][0],'main');
 }
});
test('known candidate asset failures fail closed, never send old HTML as executable assets',async()=>{
 for(const opts of [{assetStatus:404},{assetStatus:500},{assetType:'text/html'}]){
  const {app,env,calls}=fixture(opts);const res=await app.fetch(req(prefix+'/_next/static/chunks/app.js'),env,{});
  assert.equal(res.status,opts.assetStatus===404?404:503);assert.equal(res.body,null);assert(!calls.some(([name])=>name==='main'));
 }
 const {app,env}=fixture();delete env.PROGRAMME_RENDERER;assert.equal((await app.fetch(req(prefix+'/_next/static/chunks/app.js'),env,{})).status,503);
});
test('private candidate rejects API, admin, checkout, unrelated/old static and wrong origins even if called directly',async()=>{
 const {candidate,ASSETS,calls}=fixture();
 for(const [path,method] of [['/api/site-data/events','GET'],['/admin','GET'],['/shop','GET'],['/checkout','GET'],['/_next/static/old.js','GET'],['/experiences','POST'],['https://example.invalid/experiences','GET'],['/experiences/unlisted','GET'],['/experiences/schools/private','GET']]){
   const res=await candidate.fetch(req(path,{method,...(method==='POST'?{body:'not forwarded'}:{})}),{...config,ASSETS},{});assert.equal(res.status,404);
 }
 assert.equal(calls.length,0);
 assert.equal(candidate.scheduled,undefined);
});

test('next generation serves all nine exact static programme paths; retained generation unchanged',async()=>{
 const {app,env,calls}=fixture();
 const nextRelease='b'.repeat(20),nextPrefix=programmeAssetPrefix(nextRelease);
 const nextService={fetch:async r=>{calls.push(['next service',r]);return new Response('next document',{headers:{'content-type':'text/html','x-ugt-programme-renderer':nextRelease}})}};
 const staged={...env,UGT_PROGRAMME_RENDERER_NEXT_RELEASE:nextRelease,PROGRAMME_RENDERER_NEXT:nextService};
 for(const path of programmeRendererPaths){
   const original=req(path+'?private=x&_rsc=old',{headers:flightHeaders});
   calls.length=0;const old=await app.fetch(original,staged,{});
   assert.equal(await old.text(),['/experiences','/experiences/schools'].includes(path)?'new programme':'old main');
   assert(!calls.some(([target])=>target==='next service'));
   calls.length=0;const promoted=await app.fetch(original,{...staged,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true'},{});
   assert.equal(await promoted.text(),'next document');
   assert.equal(promoted.headers.get('x-ugt-programme-renderer'),nextRelease);
   assert.equal(calls.length,1);assert.equal(calls[0][0],'next service');
   const forwarded=calls[0][1];assert.equal(new URL(forwarded.url).search,'');
   assert.equal(forwarded.headers.get('cookie'),null);assert.equal(forwarded.headers.get('authorization'),null);assert.equal(forwarded.headers.get('rsc'),null);
 }
 for(const path of ['/experiences/unlisted','/experiences/campus/','/experiences/schools/private','/impact/safe-communities','/book','/checkout','/admin','/api/site-data/events']){
  calls.length=0;const original=req(path);assert.equal(await(await app.fetch(original,{...staged,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true'},{})).text(),'old main');assert.equal(calls[0][1],original);
 }
});
test('both immutable generations survive staging, promotion and rollback; legacy paths remain main',async()=>{
 const {app,env,calls}=fixture();
 const nextRelease='b'.repeat(20),nextPrefix=programmeAssetPrefix(nextRelease);
 const nextService={fetch:async r=>{calls.push(['next asset',r]);return new Response('next bytes',{headers:{'content-type':'application/javascript','set-cookie':'bad=bad','clear-site-data':'"cookies"'}})}};
 const staged={...env,UGT_PROGRAMME_RENDERER_NEXT_RELEASE:nextRelease,PROGRAMME_RENDERER_NEXT:nextService};
 for(const flag of [undefined,'true','false',true]){
  const config={...staged,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:flag};
  const oldAsset=await app.fetch(req(prefix+'/_next/static/chunks/test.js'),config,{});
  assert.equal(oldAsset.status,200);assert.equal(await oldAsset.text(),'asset');
  const nextAsset=await app.fetch(req(nextPrefix+'/_next/static/chunks/test.js?private=1',{headers:flightHeaders}),config,{});
  assert.equal(await nextAsset.text(),'next bytes');assert.equal(nextAsset.headers.get('set-cookie'),null);assert.equal(nextAsset.headers.get('clear-site-data'),null);
  assert.equal(calls.at(-1)[1].headers.get('cookie'),null);assert.equal(new URL(calls.at(-1)[1].url).search,'');
  for(const path of ['/_next/static/old.js','/__ugt_front/_next/static/old.js','/__ugt_shop/_next/static/old.js'])assert.equal(await(await app.fetch(req(path),config,{})).text(),'old main');
 }
 const colliding={...staged,UGT_PROGRAMME_RENDERER_NEXT_RELEASE:release,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true'};
 assert.equal(await(await app.fetch(req(prefix+'/_next/static/chunks/test.js'),colliding,{})).text(),'asset');
 assert.equal(await(await app.fetch(req('/experiences/schools'),colliding,{})).text(),'new programme');
});
test('next invalid response or missing binding fails safely to retained current generation, or main document',async()=>{
 const {app,env,calls}=fixture();
 const nextRelease='b'.repeat(20);
 const staged={...env,UGT_PROGRAMME_RENDERER_NEXT_RELEASE:nextRelease,UGT_PROGRAMME_RENDERER_NEXT_ENABLED:'true',PROGRAMME_RENDERER_NEXT:{fetch:async()=>new Response('bad',{headers:{'content-type':'text/html','x-ugt-programme-renderer':release}})}};
 assert.equal(await(await app.fetch(req('/experiences/schools'),staged,{})).text(),'new programme');
 assert.equal(await(await app.fetch(req('/experiences/campus?_rsc=old&q=keep',{headers:flightHeaders}),staged,{})).text(),'old main');
 assert.equal(new URL(calls.at(-1)[1].url).search,'?q=keep');
 assert.equal(calls.at(-1)[1].headers.get('rsc'),null);
 assert.equal(await(await app.fetch(req('/experiences/schools'),{...staged,PROGRAMME_RENDERER_NEXT:undefined},{})).text(),'new programme');
 assert.equal((await app.fetch(req(programmeAssetPrefix(nextRelease)+'/_next/static/chunks/test.js'),{...staged,PROGRAMME_RENDERER_NEXT:undefined},{})).status,503);
});
test('expanded private service directly accepts each exact document, never an invented detail',async()=>{
 const {candidate,ASSETS}=fixture();
 for(const path of programmeRendererPaths){
  const response=await candidate.fetch(req(path),{...config,ASSETS},{});
  assert.equal(response.status,200,path);
  assert.equal(response.headers.get('x-ugt-programme-renderer'),release);
 }
 assert.equal((await candidate.fetch(req('/experiences/extra'),{...config,ASSETS},{})).status,404);
});
