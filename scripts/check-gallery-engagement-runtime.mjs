import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';
import sharp from 'sharp';
const sample=(await sharp({create:{width:32,height:32,channels:3,background:'#ad0061'}}).png().toBuffer()).toString('base64');
const runtime=await readFile(path.resolve(process.argv[2]||'/tmp/ugt-gallery-engagement-runtime/ugt-gallery-engagement-runtime.mjs'),'utf8');
const entry=`
import {handleGalleryEngagement,runtimeQuery} from './runtime.mjs';
let calls=[];
const store={
 state:async(id)=>id===99?(()=>{throw Error('synthetic quota')})():id===42?{ok:true,eligible:false,downloadable:true,downloadUrl:'/api/site-data/gallery-engagement?id=42&download=1'}:{ok:true,eligible:false,downloadable:false},
 album:async(slug,after)=>({ok:true,verified:true,photos:slug==='school-lari'&&after===null?[{id:'42',url:'/media/gallery/fixture/hash/photo.png',caption:'Example School Festival',altText:'Approved Urban Gang Tour school event photograph',downloadable:true}]:[],next:null}),
 policy:async(id)=>id===42?{id:42,albumSlug:'school-lari',url:'/media/gallery/fixture/hash/photo.png',version:1,downloadable:true,downloadTitle:'Example School Festival',creatorCredit:'Verified Photographer',copyrightHolder:'Verified Holder'}:null,
 downloadEligibleByUrl:async(url)=>url==='/media/gallery/fixture/hash/photo.png'?store.policy(42):null,
 pendingComments:async()=>[],initEngagement:async()=>{throw Error('fixture never initializes')},setLike:async()=>{throw Error('fixture never writes')},submitComment:async()=>{throw Error('fixture never writes')}
};
const live={fetch:async(req)=>{
 const u=new URL(req.url);calls.push(u.pathname);
 if(u.pathname==='/api/admin/me'){const token=req.headers.get('Cookie');
  if(token==='ugt_admin=fixture-owner')return Response.json({ok:true,scope:'super_admin',email:'owner@example.test'});
  if(token==='ugt_admin=fixture-staff')return Response.json({ok:true,scope:'crew_admin',email:'staff@example.test',perms:['gallery']});
  return Response.json({ok:false},{status:401});
 }
 if(u.pathname==='/media/gallery/fixture/hash/photo.png'){
  const bytes=Uint8Array.from(atob('${sample}'),c=>c.charCodeAt(0));
  return new Response(bytes,{headers:{'Content-Type':'image/png','Content-Length':String(bytes.length)}});
 }
 return new Response('not found',{status:404});
}};
export default {async fetch(req){
 if(new URL(req.url).pathname==='/__fixture-adapter'){const failures=[];for(const env of [{},{DATABASE_PROVIDER:'invalid',DATABASE_URL:'postgres://fixture.invalid/db'},{DATABASE_PROVIDER:'neon',DATABASE_URL:'postgres://fixture.supabase.com/db'},{DATABASE_PROVIDER:'supabase'}]){try{await runtimeQuery(env)('SELECT 1',[]);failures.push('unexpected')}catch(e){failures.push(e.message)}}return Response.json({failures})}
 const c=req.headers.get('X-Fixture-Owner')==='yes'?{token:'fixture-owner',email:'owner@example.test',version:2}:null;
 const r=await handleGalleryEngagement(req,c,live,{CONTROL_ROOM_APPROVER:'owner@example.test',SESSION_SECRET:'synthetic-secret'},null,{store});
 return r||new Response('FORWARDED',{headers:{'X-Forwarded-Fixture':'yes'}});
}};
`;
const mf=new Miniflare(convertV4MiniflareOptions({name:'gallery-engagement-check',modules:[{type:'ESModule',path:'entry.mjs',contents:entry},{type:'ESModule',path:'runtime.mjs',contents:runtime}],compatibilityDate:'2024-09-23',compatibilityFlags:['nodejs_compat','cache_option_enabled'],outboundService:async()=>{throw Error('No external network allowed')}}));
const host='https://urbangangtour.co.ke';const request=(p,opts)=>mf.dispatchFetch(host+p,{...opts,redirect:'manual'});
try{
 let r=await request('/__fixture-adapter');assert.deepEqual(await r.json(),{failures:['db_not_configured','db_not_configured','db_not_configured','db_not_configured']});
 r=await request('/runtimeQuery',{method:'POST',body:'SELECT 1'});assert.equal(r.headers.get('X-Forwarded-Fixture'),'yes');
 r=await request('/api/site-data/gallery-engagement?id=42');assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,eligible:false,downloadable:true,downloadUrl:'/api/site-data/gallery-engagement?id=42&download=1'});
 r=await request('/api/site-data/gallery-engagement?album=school-lari');assert.equal(r.status,200);assert.deepEqual((await r.json()).photos.map(x=>x.id),['42']);
 r=await request('/api/site-data/gallery-engagement?album=school-loreto');assert.deepEqual((await r.json()).photos,[]);
 r=await request('/api/site-data/gallery-engagement?album=school-fake');assert.equal(r.status,404);
 r=await request('/api/site-data/gallery-engagement?id=11');assert.deepEqual(await r.json(),{ok:true,eligible:false,downloadable:false});
 r=await request('/api/site-data/gallery-engagement?id=99');assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false,error:'engagement_unavailable'});
 r=await request('/api/admin/gallery-engagement');assert.equal(r.status,401);
 r=await request('/admin/gallery-engagement');assert.equal(r.status,303);
 r=await request('/api/admin/gallery-engagement',{headers:{'X-Fixture-Owner':'yes'}});assert.equal(r.status,200);
 r=await request('/admin/gallery-engagement',{headers:{'X-Fixture-Owner':'yes'}});assert.equal(r.status,200);assert.match(await r.text(),/Gallery feedback/);assert.match(r.headers.get('Content-Security-Policy'),/nonce-/);
 r=await request('/api/admin/gallery-engagement',{method:'POST',headers:{'X-Fixture-Owner':'yes',Origin:'https://evil.test','Content-Type':'application/json'},body:'{"action":"initialize","confirm":true}'});assert.equal(r.status,403);
 r=await request('/media/gallery/legacy/hash/photo.png?download=1');assert.equal(r.status,404);
 r=await request('/media%2Fgallery/legacy/hash/photo.png?download=1');assert.equal(r.status,400);
 r=await request('/media/gallery/legacy/hash/photo.png?download=1',{headers:{Cookie:'ugt_admin=fixture-staff'}});assert.equal(r.headers.get('X-Forwarded-Fixture'),'yes');
 r=await request('/instagram-media/fixture?download=1');assert.equal(r.status,404);
 r=await request('/instagram-media/fixture?download=1',{headers:{Cookie:'ugt_admin=fixture-staff'}});assert.equal(r.headers.get('X-Forwarded-Fixture'),'yes');
 r=await request('/media/gallery/legacy/hash/photo.png');assert.equal(r.headers.get('X-Forwarded-Fixture'),'yes');
 r=await request('/unrelated');assert.equal(r.headers.get('X-Forwarded-Fixture'),'yes');
 r=await request('/api/site-data/gallery-engagement?id=42&download=1');assert.equal(r.status,200);assert.match(r.headers.get('Content-Disposition'),/UGT-school-photo-42.png/);const stamped=new TextDecoder().decode(await r.arrayBuffer());assert.match(stamped,/Verified Photographer/);assert.match(stamped,/https:\/\/urbangangtour\.co\.ke\/gallery\/school-lari/);assert(!stamped.includes('/media/gallery/fixture'));
 console.log('Workerd direct Gallery engagement routing, owner/staff/anonymous, exact school attachment and unrelated forwarding passed. No DB credentials or real initialization.');
}finally{await mf.dispose()}
