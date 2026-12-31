// Candidate private owner registry gateway; activate only after coordinated rollout.
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {mac} from './control-approval.mjs';
import {ownerBinding,ownerSessionRequestDetailed} from './control-owner-session.mjs';
import {registryOperation} from './control-owner-registry-candidate.mjs';
const origin='https://urbangangtour.co.ke',internal='https://owner-registry.internal/action';
const secure={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const result=(status,error)=>({status,error,ok:false});
const reply=(body,status=200)=>Response.json(body,{status,headers:secure});
const validId=id=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id);
const validHandle=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const nonce=()=>randomBytes(32).toString('hex');
export function registryConfig(env,now=Date.now()){
 const raw=env.UGT_OWNER_REGISTRY_CUTOVER_MS;
 const owner=(env.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();
 if(typeof raw!=='string'||!/^\d{13}$/.test(raw)||!owner||!env.SESSION_SECRET||!env.UGT_RATE_LIMITER)return null;
 const cutover=Number(raw),binding=ownerBinding(env,owner);
 if(!Number.isSafeInteger(cutover)||!binding)return null;
 return {owner,cutover,binding,active:now>=cutover};
}
const handle=(env,c,id)=>validId(id)?mac(env.SESSION_SECRET,'owner-registry-handle:v3:'+c.owner+':'+id):null;
const proof=(env,body)=>mac(env.SESSION_SECRET,'owner-registry-proof:v1:'+body);
const equal=(a,b)=>validHandle(a)&&validHandle(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
async function boundedJson(req,max){
 if(!req.body||!(req.headers.get('content-type')||'').startsWith('application/json'))return null;
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return null}chunks.push(value)}
 const bytes=new Uint8Array(size);let i=0;for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.byteLength}
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return {text,data:JSON.parse(text)}}catch{return null}
}
export async function ownerRegistryStorage(storage,req,env,now=Date.now()){
 const config=registryConfig(env,now);
 if(!config?.active||req.url!==internal||req.method!=='POST')return reply({ok:false,error:'unavailable'},503);
 const x=await boundedJson(req,4096);
 if(!x||!equal(req.headers.get('X-UGT-Registry-Proof'),proof(env,x.text)))return reply({ok:false,error:'denied'},403);
 const d=x.data;
 if(d?.owner!==config.owner||d.cutover!==config.cutover||!Number.isSafeInteger(d.at)||Math.abs(d.at-now)>15000||!validHandle(d.nonce)||!d.input||!validHandle(d.input.handle)||d.input.binding!==config.binding||!['create','check','legacy','list','revoke','revoke-others'].includes(d.input.action))return reply({ok:false,error:'denied'},403);
 try{const r=await registryOperation(storage,config,{...d.input,nonce:d.nonce},now);return reply(r,r.ok?200:r.error==='unavailable'||r.error==='capacity_or_conflict'?503:r.error==='unknown_session'?404:401)}catch{return reply({ok:false,error:'unavailable'},503)}
}
async function callRegistry(env,config,id,action,extra={}){
 const h=handle(env,config,id);
 if(!h||!config.active)return result(503,'unavailable');
 const body=JSON.stringify({owner:config.owner,cutover:config.cutover,at:Date.now(),nonce:nonce(),input:{action,handle:h,binding:config.binding,...extra}});
 try{
  const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-owner-registry:'+mac(env.SESSION_SECRET,'owner-registry:v3:'+config.owner+':'+config.binding)));
  const res=await stub.fetch(internal,{method:'POST',headers:{'Content-Type':'application/json','X-UGT-Registry-Proof':proof(env,body)},body,signal:AbortSignal.timeout(5000)});
  if(res.status!==200)return result(res.status===401||res.status===404?res.status:503,res.status===404?'unknown_session':res.status===401?'denied':'unavailable');
  const data=await res.json();return data?.ok===true?{...data,status:200}:result(503,'unavailable');
 }catch{return result(503,'unavailable')}
}
export async function ownerRegistryCreate(env,id,email){
 const config=registryConfig(env);if(!config||email!==config.owner)return result(503,'unavailable');
 if(!config.active){
  const r=await ownerSessionRequestDetailed(env,'create',id,email);
  if(!r.ok||r.started<=config.cutover)return {...r,registryVersion:2};
  // An in-flight legacy create crossed the fixed switch. Never issue a legacy
  // cookie whose recorded creation is after the migration boundary.
  const fresh=registryConfig(env);
  if(!fresh?.active)return result(503,'unavailable');
  const migrated=await callRegistry(env,fresh,id,'create');
  if(migrated.ok)await ownerSessionRequestDetailed(env,'revoke',id,email);
  return {...migrated,registryVersion:3};
 }
 const r=await callRegistry(env,config,id,'create');return {...r,registryVersion:3};
}
export async function ownerRegistryCheck(env,current,touch){
 const config=registryConfig(env);
 if(!config||!current||current.email!==config.owner||!validId(current.id)||![undefined,2,3].includes(current.registryVersion))return result(config?401:503,config?'denied':'unavailable');
 if(current.registryVersion===3)return config.active?callRegistry(env,config,current.id,'check',{touch:touch===true}):result(503,'unavailable');
 const legacy=await ownerSessionRequestDetailed(env,'check',current.id,current.email,touch===true);
 if(!legacy.ok||!config.active)return legacy;
 if(legacy.started!==current.started||legacy.expires!==current.exp)return result(401,'denied');
 return callRegistry(env,config,current.id,'legacy',{legacy:{started:legacy.started,lastSeen:legacy.lastSeen,expires:legacy.expires}});
}
export async function ownerRegistryEnd(env,current){
 const c=registryConfig(env);
 if(!c||current?.email!==c.owner)return result(503,'unavailable');
 if(!c.active&&current.registryVersion!==3)return ownerSessionRequestDetailed(env,'revoke',current.id,current.email);
 if(!c.active)return result(503,'unavailable');
 const target=handle(env,c,current.id);if(!target)return result(401,'denied');
 const r=await callRegistry(env,c,current.id,'revoke',{target});
 if(r.ok&&current.registryVersion!==3){ // registry tombstone is authoritative; cleanup never weakens it
  await ownerSessionRequestDetailed(env,'revoke',current.id,current.email);
 }
 return r;
}
export async function registryManagement(req,current,owner,env){
 const url=new URL(req.url);if(url.pathname.replace(/\/+$/,'')!=='/api/admin/sessions'||current?.version!==2||current.email!==owner||!current.token)return null;
 if(!['GET','POST'].includes(req.method))return {response:reply({error:'method_not_allowed'},405)};
 const c=registryConfig(env);if(!c?.active)return {response:reply({error:'owner_session_registry_unavailable',scope:'owner_v2',canRevokeOthers:false},503)};
 let action='list',extra={};
 if(req.method==='POST'){
  if(url.origin!==origin||req.headers.get('Origin')!==origin||req.headers.get('X-UGT-Session-Management')!=='1')return {response:reply({error:'origin'},403)};
  const body=(await boundedJson(req,1024))?.data;
  if(body?.action==='others'&&Object.keys(body).length===1)action='revoke-others';
  else if(body?.action==='revoke'&&Object.keys(body).length===2&&validHandle(body.id)){action='revoke';extra={target:body.id}}
  else return {response:reply({error:'invalid_action'},400)};
 }
 const r=await callRegistry(env,c,current.id,action,extra);
 if(!r.ok)return {response:reply({error:r.status===503?'owner_session_registry_unavailable':r.error},r.status)};
 if(action==='list')return {response:reply({ok:true,scope:'owner_registry',sessions:r.sessions.map(s=>({id:s.handle,actor:'Owner approval',auth_source:'owner_approval',created_at:new Date(s.started).toISOString(),expires_at:new Date(s.expires).toISOString(),current:s.current})),complete:r.complete,unobservedLegacyPossible:r.unobservedLegacyPossible,migrationDeadline:r.migrationDeadline})};
 const clear=r.currentEnded===true;
 return {response:reply({ok:true,reauthenticate:clear,endedKnown:r.endedKnown,unseenLegacyBlocked:r.unseenLegacyBlocked}),clear};
}
