import assert from 'node:assert/strict';
import {mac,seal} from '../control-approval.mjs';
import {socialAction,socialAlarm} from '../social/service.mjs';
class Store{rows=new Map();alarm=undefined;queue=Promise.resolve();async get(k){return this.rows.get(k)} async put(k,v){this.rows.set(k,v)} async delete(k){this.rows.delete(k)} async list({prefix='',limit=Infinity}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit))} async getAlarm(){return this.alarm} async setAlarm(t){this.alarm=t} transaction(fn){const r=this.queue.then(()=>fn(this));this.queue=r.catch(()=>{});return r}}
const s=new Store(),env={SESSION_SECRET:'fixture-key',CONTROL_ROOM_APPROVER:'fixture@example.org'},key=mac(env.SESSION_SECRET,'social-v1:'+env.CONTROL_ROOM_APPROVER),rawFetch=globalThis.fetch,realNow=Date.now,base=realNow();
let elapsed=0,mediaChanged=false,processing=true,unknown=false;Date.now=()=>base+elapsed;
const fb={id:'a'.repeat(64),provider:'facebook',profile:'ugt',username:'Urban Gang Tour',userId:'12345',scopedId:'12345',token:'fb-token-fixture',proof:'fixture-proof',connectionId:'connection1',expires:base+60*86400000,capabilities:{publish:true}};
const ig={...fb,id:'b'.repeat(64),provider:'instagram',profile:'personal',username:'eugine_micah',userId:'23456',scopedId:'23456',token:'ig-token-fixture',connectionId:'connection2'};
const put=async a=>s.put('account:'+a.id,{until:0,box:seal(key,a)});await put(fb);await put(ig);
const calls=[],image='https://urbangangtour.co.ke/design-assets/hero.jpg',act=(action,args={},session='fixture')=>socialAction(s,env,{action,...args,session});
await assert.rejects(act('inbox',{id:fb.id,allowedAccount:ig.id,allowedProfile:'personal',allowedProvider:'instagram'}),/Account not authorized/);
await assert.rejects(act('inbox',{id:fb.id,allowedAccount:fb.id,allowedProfile:'personal',allowedProvider:'facebook'}),/Account permission changed/);
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url);
 if(u.hostname==='urbangangtour.co.ke'){assert.equal(opt.redirect,'manual');return new Response(new Uint8Array([255,216,mediaChanged?9:1,7,255,217]),{headers:{'Content-Type':'image/jpeg'}})}
 if(u.hostname==='graph.facebook.com'){
  if(u.pathname==='/v27.0/me')return Response.json({id:'12345',name:fb.username});
  if(u.pathname==='/v27.0/12345/feed'||u.pathname==='/v27.0/12345/photos'){calls.push([u.pathname,JSON.parse(opt.body)]);return unknown?new Response('',{status:504}):Response.json({id:'34567'})}
 }
 if(u.hostname==='graph.instagram.com'){
  if(u.pathname==='/v27.0/me')return Response.json({id:'23456',user_id:'23456',username:ig.username});
  if(u.pathname==='/v27.0/23456/media'){calls.push(['ig-prepare',JSON.parse(opt.body)]);return Response.json({id:'999993'})}
  if(u.pathname==='/v27.0/999993')return Response.json({status_code:processing?'IN_PROGRESS':'FINISHED'});
  if(u.pathname==='/v27.0/23456/media_publish'){calls.push(['ig-publish',JSON.parse(opt.body)]);return Response.json({id:'999994'})}
 }
 throw Error('Unexpected URL '+u.hostname+u.pathname)
};
async function tick(t){elapsed=t;s.alarm=undefined;await socialAlarm(s,env)}
const target=(a,at,text,extra={})=>({id:a.id,at:base+at,text,aiGenerated:false,...extra});
async function schedule(targets){const draft=await act('schedule-review',{targets});for(const j of draft.jobs)await act('schedule-approve',{ticket:j.ticket,confirm:true});return draft.jobs;}
try{
 await assert.rejects(act('schedule-review',{targets:[target(fb,120000,'AI caption',{aiGenerated:true})]}),/disclosure/i);
 await assert.rejects(act('schedule-review',{targets:[target(ig,120000,'No media')]}),/JPEG/i);
 const draft=await act('schedule-review',{targets:[target(fb,120000,'Facebook caption'),target(ig,130000,'Instagram caption',{image,rightsConfirmed:true})]});assert.equal(draft.jobs.length,2);assert.equal(calls.length,0);
 await assert.rejects(act('schedule-approve',{ticket:draft.jobs[0].ticket,confirm:true},'other'),/review/i);
 await assert.rejects(act('schedule-approve',{ticket:draft.jobs[0].ticket}),/approve/i);
 await act('schedule-approve',{ticket:draft.jobs[0].ticket,confirm:true});await act('schedule-approve',{ticket:draft.jobs[0].ticket,confirm:true});assert.equal((await act('schedule-list')).jobs.length,1);
 await act('schedule-approve',{ticket:draft.jobs[1].ticket,confirm:true});
 assert.equal(s.alarm,base+120000);await tick(119999);assert.equal(calls.length,0);await tick(120000);assert.equal(calls.length,1);
 await tick(130000);assert.equal(calls.length,2);assert.equal((await act('schedule-list')).jobs.find(j=>j.provider==='instagram').status,'prepared');
 await tick(191000);assert.equal(calls.length,2);processing=false;await tick(252000);assert.equal(calls.length,3);await tick(254000);assert.equal(calls.length,3);
 assert.deepEqual(calls[0],['/v27.0/12345/feed',{message:'Facebook caption',published:true}]);assert.equal(calls[2][0],'ig-publish');
 const [cancel]=await schedule([target(fb,400000,'Cancel this')]);await act('schedule-cancel',{id:cancel.id,confirm:true});await tick(400000);assert.equal(calls.length,3);
 const [modified]=await schedule([target(fb,500000,'Photo changed',{image,rightsConfirmed:true})]);mediaChanged=true;await tick(500000);mediaChanged=false;assert.equal((await act('schedule-list')).jobs.find(j=>j.id===modified.id).status,'declined');assert.equal(calls.length,3);
 const [photo]=await schedule([target(fb,600000,'Photo approved',{image,rightsConfirmed:true})]);unknown=true;await tick(600000);await tick(602000);assert.equal(calls.length,4);assert.deepEqual(calls[3],['/v27.0/12345/photos',{caption:'Photo approved',url:image,published:true}]);assert.equal((await act('schedule-list')).jobs.find(j=>j.id===photo.id).status,'unknown');unknown=false;
 const [reconnect]=await schedule([target(fb,700000,'Reconnect test')]);await put({...fb,connectionId:'connection3'});await tick(700000);assert.equal((await act('schedule-list')).jobs.find(j=>j.id===reconnect.id).status,'declined');assert.equal(calls.length,4);
 const [late]=await schedule([target(fb,800000,'Late post')]);await tick(800000+16*60000);assert.equal((await act('schedule-list')).jobs.find(j=>j.id===late.id).status,'expired');assert.equal(calls.length,4);
 assert(!JSON.stringify([...s.rows]).includes('Facebook caption'));console.log('PASS individually reviewed multi-target queue, encrypted storage, exact media, due execution, IG readiness, cancellation, account binding, late cutoff, unknown/no retry');
}finally{Date.now=realNow;globalThis.fetch=rawFetch}
