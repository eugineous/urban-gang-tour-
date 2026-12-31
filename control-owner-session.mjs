import {mac} from './control-approval.mjs';
export const OWNER_IDLE_MS=2*60*60*1000;
export const OWNER_MAX_MS=24*60*60*1000;
const recordKey='owner-session-v2';
const validId=id=>typeof id==='string'&&/^[a-f0-9]{48}$/.test(id);
const validBinding=b=>typeof b==='string'&&/^[a-f0-9]{64}$/.test(b);
export function ownerBinding(env,email){
 if(!env.SESSION_SECRET||!env.ADMIN_ACCESS_CODE)return null;
 return mac(env.SESSION_SECRET,'control-owner-session:v2:'+email+':'+env.ADMIN_ACCESS_CODE);
}
export async function ownerSessionOperation(storage,input,now=Date.now()){
 if(!validId(input.id)||!validBinding(input.binding))return {ok:false};
 return storage.transaction(async tx=>{
  const previous=await tx.get(recordKey);
  if(input.action==='create'){
   if(previous)return {ok:false};
   const row={id:input.id,binding:input.binding,started:now,lastSeen:now,expires:now+OWNER_MAX_MS};
   await tx.put(recordKey,row);await tx.setAlarm(row.expires);
   return {ok:true,started:row.started,lastSeen:row.lastSeen,expires:row.expires};
  }
  if(!previous||previous.id!==input.id||previous.binding!==input.binding)return {ok:false};
  if(input.action==='revoke'){await tx.delete(recordKey);return {ok:true}}
  if(input.action!=='check')return {ok:false};
  if(previous.expires<=now||previous.lastSeen+OWNER_IDLE_MS<=now){await tx.delete(recordKey);return {ok:false}}
  if(input.touch===true&&now-previous.lastSeen>=30000){previous.lastSeen=now;await tx.put(recordKey,previous)}
  return {ok:true,started:previous.started,lastSeen:previous.lastSeen,expires:previous.expires};
 });
}
export async function ownerSessionStorage(storage,request){
 try{const result=await ownerSessionOperation(storage,await request.json());return Response.json(result,{status:result.ok?200:401,headers:{'Cache-Control':'no-store'}})}
 catch{return Response.json({ok:false},{status:503,headers:{'Cache-Control':'no-store'}})}
}
export async function ownerSessionAlarm(storage){await storage.delete(recordKey)}
export async function ownerSessionRequestDetailed(env,action,id,email,touch=false){
 const binding=ownerBinding(env,email);
 if(!binding||!validId(id)||!env.UGT_RATE_LIMITER)return {ok:false,status:503,error:'unavailable'};
 try{
  const ns=env.UGT_RATE_LIMITER,stub=ns.get(ns.idFromName('control-owner-session:'+mac(env.SESSION_SECRET,id)));
  const res=await stub.fetch('https://owner-session.internal/check',{method:'POST',body:JSON.stringify({action,id,binding,touch})});
  if(!res.ok)return {ok:false,status:res.status===401?401:503,error:res.status===401?'denied':'unavailable'};
  const d=await res.json();return d?.ok===true?{...d,status:200}:{ok:false,status:503,error:'unavailable'};
 }catch{return {ok:false,status:503,error:'unavailable'}}
}
export async function ownerSessionRequest(env,action,id,email,touch=false){
 const result=await ownerSessionRequestDetailed(env,action,id,email,touch);return result.ok?result:null;
}
export const activityScript=`(()=>{let last=0;const touch=e=>{if(!e.isTrusted||document.visibilityState!=='visible'||Date.now()-last<300000)return;last=Date.now();fetch('/api/control-approval/activity',{method:'POST',headers:{'X-UGT-Activity':'1'},credentials:'same-origin',cache:'no-store'}).then(r=>{if(r.status===401)location.replace('/admin?signin=1')}).catch(()=>{});};document.addEventListener('pointerdown',touch,{passive:true,capture:true});document.addEventListener('keydown',touch,{passive:true,capture:true});})();`;

// V2 sessions are deliberately stored in per-session Durable Objects; the
// legacy PostgreSQL list cannot enumerate them or revoke other devices.
// Fail closed at the authenticated Worker boundary until a real registry
// exists. Returning a successful empty list or legacy revocation would lie.
export function ownerSessionManagement(req,current,owner){
 const path=new URL(req.url).pathname.replace(/\/+$/,'');
 if(path!=='/api/admin/sessions'||current?.version!==2||!owner||current.email!==owner||!current.token)return null;
 const headers={'Cache-Control':'private, no-store'};
 if(!['GET','POST'].includes(req.method))return Response.json({error:'method_not_allowed'},{status:405,headers:{...headers,Allow:'GET, POST'}});
 return Response.json({error:'owner_session_registry_unavailable',scope:'owner_v2',canRevokeOthers:false},{status:503,headers});
}
