import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createSchoolPhotoWorkerRate,schoolPhotoReadGuard} from '../school-photos/rate-guard.mjs';
import {schoolPhotoMainBoundary} from '../school-photos/main-boundary.mjs';
const source=await readFile(new URL('../shared-rate-limit.mjs',import.meta.url),'utf8');
const moduleSource=source.slice(source.indexOf('export const RATE_POLICIES'),source.indexOf('const credentials =')).replace('export const RATE_POLICIES','const RATE_POLICIES').replace('export class SharedRateLimiter','class SharedRateLimiter');
let now=1000000;
const {SharedRateLimiter,RATE_POLICIES}=vm.runInNewContext(moduleSource+'\n({SharedRateLimiter,RATE_POLICIES})',{Request,Response,URL,Date:{now:()=>now}});
const origin='https://urbangangtour.co.ke',ip='192.0.2.9',token='x'.repeat(43),secret='synthetic rate secret never production 123456789';
function harness(){
 const stores=new Map(),names=[],bodies=[];
 const env={UGT_SCHOOL_PHOTOS_ENABLED:'true',UGT_SCHOOL_PHOTOS_SCHEMA_VERIFIED:'v1',SCHOOL_PHOTO_SECRET:secret,UGT_RATE_LIMITER:{
  idFromName(name){names.push(name);assert.match(name,/^school-photo-v1:school-photo-[a-z-]+:[a-f0-9]{64}$/);assert.ok(!name.includes(ip)&&!name.includes(token)&&!name.includes(secret));return name;},
  get(id){
   if(!stores.has(id)){const map=new Map();const storage={get:k=>map.get(k),put:(k,v)=>map.set(k,v),delete:k=>map.delete(k),list:()=>map,transaction:fn=>fn(storage),setAlarm:async value=>{storage.alarm=value;}};stores.set(id,{map,storage,do:new SharedRateLimiter({storage})});}
   const instance=stores.get(id);
   return {async fetch(req){const b=await req.clone().json();bodies.push(b);assert.deepEqual(Object.keys(b),['scope']);return instance.do.fetch(req);}};
  }
 }};
 return {env,stores,names,bodies};
}
const request=(path,cookie=true,method='GET')=>new Request(origin+path,{method,headers:{'CF-Connecting-IP':ip,...(cookie?{Cookie:'ugt_school_photos='+token}:{})}});
test('exact existing DO policy source: dedicated bounded scopes, no raw identifiers, disabled/missing fail closed',async()=>{
 const f=harness();assert.equal(RATE_POLICIES['school-photo-read-network'],1200);assert.equal(RATE_POLICIES['school-photo-read-session'],120);assert.equal(RATE_POLICIES['school-photo-availability'],120);
 assert.equal(await schoolPhotoReadGuard(request('/gallery'),f.env),null);assert.equal(await schoolPhotoReadGuard(request('/school-photos/album/fixture-school'),{...f.env,UGT_SCHOOL_PHOTOS_ENABLED:'false'}),null);assert.equal(f.names.length,0);
 const denied=await schoolPhotoReadGuard(request('/school-photos/album/fixture-school'),{...f.env,UGT_RATE_LIMITER:undefined});assert.equal(denied.status,503);assert.match(denied.headers.get('cache-control'),/no-store/);
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/availability/fixture-school',false),f.env,()=>now),null);assert.equal(f.names.length,2);
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/asset/'+('a'.repeat(32))+'/view'),f.env,()=>now),null);assert.equal(f.names.length,5);
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/session/fixture-school',false,'POST'),f.env),null);assert.equal(f.names.length,5);
 assert.equal(await createSchoolPhotoWorkerRate(f.env,()=>now).take('a'.repeat(64)),true);assert.equal(f.names.length,7);
});
test('real shared DO class bounds repeated session and redemption; alarm deletes expired buckets; fresh window recovers',async()=>{
 const f=harness();now=1000000;
 for(let i=0;i<120;i++)assert.equal(await schoolPhotoReadGuard(request('/school-photos/album/fixture-school'),f.env,()=>now),null);
 const blocked=await schoolPhotoReadGuard(request('/school-photos/album/fixture-school'),f.env,()=>now);assert.equal(blocked.status,429);assert.equal((await blocked.json()).error,'try_later');assert.equal(blocked.headers.get('retry-after'),'60');
 const rate=createSchoolPhotoWorkerRate(f.env,()=>now);for(let i=0;i<120;i++)assert.equal(await rate.take('b'.repeat(64)),true);assert.equal(await rate.take('b'.repeat(64)),false);
 assert.ok([...f.stores.entries()].every(([name,v])=>v.storage.alarm===(name.includes('school-photo-daily')?86401000:now+120000)));
 now+=121000;for(const [name,value] of f.stores){await value.do.alarm();assert.equal(value.map.size,name.includes('school-photo-daily')?1:0);}now=86402000;for(const value of f.stores.values()){await value.do.alarm();assert.equal(value.map.size,0);}
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/album/fixture-school'),f.env,()=>now),null);assert.equal(await rate.take('b'.repeat(64)),true);
});
test('MAIN wrapper routes quota rejection before any app data read, no anonymous cookie bypass',async()=>{
 const f=harness(),req=request('/school-photos/availability/fixture-school',false);
 let calls=0;const live={fetch:async()=>{calls++;return new Response('not expected');}};
 const result=await schoolPhotoMainBoundary(req,null,'owner',live,{...f.env,UGT_RATE_LIMITER:undefined},null);assert.equal(result.status,503);assert.equal(calls,0);
 for(let i=0;i<120;i++)assert.equal(await schoolPhotoMainBoundary(req,null,'owner',live,f.env,null),null);
 assert.equal((await schoolPhotoMainBoundary(req,null,'owner',live,f.env,null)).status,429);assert.equal(calls,0);
 const wrapper=await readFile(new URL('../control-room.mjs',import.meta.url),'utf8');assert.match(wrapper,/return super\.alarm\(\)/);assert.match(wrapper,/schoolPhotoMainBoundary\(req,current,owner,live,env,ctx\)/);
});

test('global UTC day policy stops further admitted DB/KV requests at 4000 and clears at midnight',async()=>{
 now=1000000;const f=harness();
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/availability/fixture-school',false),f.env,()=>now),null);
 const entry=[...f.stores.entries()].find(([name])=>name.includes('school-photo-daily'));
 assert.ok(entry);const value=entry[1];value.map.set('school-photo-daily',{count:3999,reset:86400000});
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/availability/fixture-school',false),f.env,()=>now),null);
 const denied=await schoolPhotoReadGuard(request('/school-photos/availability/fixture-school',false),f.env,()=>now);assert.equal(denied.status,429);assert.ok(Number(denied.headers.get('retry-after'))>60);
 now=86402000;await value.do.alarm();assert.equal(value.map.size,0);
 assert.equal(await schoolPhotoReadGuard(request('/school-photos/availability/fixture-school',false),f.env,()=>now),null);
});
