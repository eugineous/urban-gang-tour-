import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require(process.env.MINIFLARE_MODULE||'miniflare');
const origin='https://urbangangtour.co.ke',secret='synthetic-local-test-secret-not-real-abcde',id='a'.repeat(32),album='b'.repeat(32),key='school-restricted-v1/'+album+'/'+id+'/',bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
const runtime=await readFile(process.argv[2],'utf8');
const fixture=async name=>await readFile(new URL('./school-photo-workerd-fixture/'+name,import.meta.url),'utf8');
const mf=new Miniflare(convertV4MiniflareOptions({name:'school-runtime-fixture',modules:[{type:'ESModule',path:'entry.mjs',contents:await fixture('entry.mjs')},{type:'ESModule',path:'ugt-restricted-school-runtime.mjs',contents:runtime},{type:'ESModule',path:'ugt-gallery-engagement-runtime.mjs',contents:await fixture('provider.mjs')}],compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],durableObjects:{UGT_RATE_LIMITER:{className:'FixtureLimiter',useSQLite:true}},kvNamespaces:['UGT_MEDIA'],bindings:{SESSION_SECRET:secret,CONTROL_ROOM_APPROVER:'owner@example.invalid'},outboundService:async()=>{throw Error('external_network_forbidden');}}));
try{
 const kv=await mf.getKVNamespace('UGT_MEDIA');await kv.put(key+'thumbnail',bytes);await kv.put(key+'original',bytes);
 const call=(path,opts={})=>mf.dispatchFetch(origin+path,{...opts,headers:{'CF-Connecting-IP':'192.0.2.11',...opts.headers}});
 let r=await call('/school-photos');assert.equal(r.status,404);
 r=await call('/school-photos/availability/school-koinange',{headers:{'x-fixture-disabled':'yes'}});assert.equal(r.status,503);
 r=await call('/school-photos/availability/school-koinange');assert.deepEqual(await r.json(),{ok:true,available:true});
 r=await call('/school-photos/availability/school-unknown');assert.deepEqual(await r.json(),{ok:true,available:false});
 assert.equal((await call('/school-photos/availability/school-koinange',{headers:{'x-fixture-fail':'db'}})).status,503);
 assert.equal((await call('/school-photos/availability/school-koinange',{headers:{'x-fixture-fail':'rate'}})).status,503);
 assert.equal((await call('/admin/school-photos')).status,403);
 assert.equal((await call('/admin/school-photos',{headers:{'x-fixture-actor':'staff'}})).status,403);
 assert.equal((await call('/admin/school-photos',{headers:{'Cookie':'ugt_admin=fixture-owner'}})).status,403);
 r=await call('/admin/school-photos',{headers:{'x-fixture-actor':'owner'}});assert.equal(r.status,200);assert.match(await r.text(),/Synthetic album/);
 assert.equal((await call('/school-photos/asset/'+id+'/download')).status,404);
 const ownerHeaders={Origin:origin,'Content-Type':'application/x-www-form-urlencoded','x-fixture-actor':'owner'};
 r=await call('/admin/school-photos/action',{method:'POST',headers:ownerHeaders,body:new URLSearchParams({action:'issue',confirm:'yes',hours:'24',album,gallerySlug:'school-koinange',asset:id,requestId:'c'.repeat(32)}).toString()});
 assert.equal(r.status,201);const html=await r.text();const code=html.match(/id="issued-code" class="code">([^<]+)/)?.[1],grant=html.match(/<p>Grant ([a-f0-9]{32})<\/p>/)?.[1];assert(code&&grant);assert.match(html,/data:image\/png;base64,iVBOR/);assert(!html.includes('#school-code='));
 r=await call('/school-photos/session/school-koinange',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'code='+code});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
 r=await call('/school-photos/album/school-koinange',{headers:{Cookie:cookie}});assert.equal((await r.json()).assets.length,1);
 assert.equal((await call('/school-photos/album/school-loreto',{headers:{Cookie:cookie}})).status,401);
 for(const variant of ['thumbnail','view','download']){r=await call('/school-photos/asset/'+id+'/'+variant,{headers:{Cookie:cookie}});assert.equal(r.status,200);assert.deepEqual(new Uint8Array(await r.arrayBuffer()),bytes);assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin');assert.match(r.headers.get('content-disposition'),variant==='download'?/^attachment/:/^inline/);}
 for(const path of ['/media/'+key+'original','/media%2Fschool-restricted-v1/'+album+'/'+id+'/original','/MEDIA/school-restricted-v1/'+album+'/'+id+'/original'])assert.equal((await call(path)).status,404);
 r=await call('/admin/school-photos/action',{method:'POST',headers:ownerHeaders,body:new URLSearchParams({action:'revoke',confirm:'yes',grant}).toString()});assert.equal(r.status,200);
 assert.equal((await call('/school-photos/asset/'+id+'/download',{headers:{Cookie:cookie}})).status,404);
 r=await call('/fixture/qr');assert.match(await r.text(),/^data:image\/png;base64,iVBOR/);
 assert.equal((await call('/unrelated')).status,418);
 for(let i=0;i<121;i++){r=await call('/fixture/budget');assert.equal((await r.json()).allowed,i<120);}
 console.log('Workerd disabled gate, owner and raw-cookie denial, DB/rate unavailable, known/unknown availability, issuance, QR PNG, private delivery, wrong album and revocation, bypass rejection, real DO limit verified');
}finally{await mf.dispose();}
