// Owner-only retained event deletion. Chain AFTER pipelinePromoResult.forward.
// Same guard as Next; never bootstrap schema or fall through on event.delete.
import {Pool as NeonPool} from '@neondatabase/serverless';
import {Pool as PostgresPool} from 'pg';
import {supabaseConfig} from '../lib/server/supabase-postgres.ts';
import {parseEventDeleteId,deleteUnusedEvent,EventDeleteError} from '../lib/server/event-delete-guard.ts';

const headers={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>Response.json(data,{status,headers});
const allowedOrigins=['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke'];
const canonical='/api/admin/ops';
const maxBody=1024*1024;
async function readBounded(req){
 try{
  if(Number(req.headers.get('content-length'))>maxBody)return {error:'request_too_large',status:413};
  const reader=req.body?.getReader();if(!reader)return {error:'invalid_json',status:400};
  let total=0;const chunks=[];
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>maxBody){void reader.cancel();return {error:'request_too_large',status:413}}chunks.push(value)}
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  return {body:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),bytes};
 }catch{return {error:'invalid_json',status:400}}
}
function openPool(env){
 const provider=env.DATABASE_PROVIDER||'neon';
 if(provider==='supabase'&&env.SUPABASE_DB_URL)return new PostgresPool(supabaseConfig(env.SUPABASE_DB_URL));
 if(provider==='neon'&&env.DATABASE_URL){
  const hostname=new URL(env.DATABASE_URL).hostname;
  if(!/(?:^|\.)supabase\.(?:com|co)$/.test(hostname))return new NeonPool({connectionString:env.DATABASE_URL,max:1});
 }
 throw Error('db_not_configured');
}
async function verifyOwner(req,current,live,env,ctx){
 if(!current||typeof current.token!=='string'||!current.token||typeof current.email!=='string')return 401;
 try{
  const r=await live.fetch(new Request(new URL('/api/admin/me',req.url),{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!r.ok)return r.status===401?401:r.status===403?403:503;
  const d=await r.json();
  if(d?.ok!==true||typeof d.email!=='string'||d.email.toLowerCase()!==current.email.toLowerCase())return 503;
  if(d.scope==='super_admin')return 200;
  return 403;
 }catch{return 503}
}
export async function retainedEventDelete(req,current,live,env,ctx,dependencies={}){
 if(req.method!=='POST')return null;
 const url=new URL(req.url),normalized=url.pathname.replace(/\/+$/,'');
 if(normalized!==canonical){
  let candidate=url.pathname;
  for(let n=0;n<3;n++){
   if(candidate.replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase()===canonical)return reply({error:'noncanonical_ops_path'},400);
   try{const decoded=decodeURIComponent(candidate);if(decoded===candidate)break;candidate=decoded}catch{break}
  }
  return null;
 }
 const parsed=await readBounded(req);
 if(parsed.error)return reply({error:parsed.error},parsed.status);
 const body=parsed.body;
 // Old handler coerces String(...). Never let malformed aliases fall through.
 if(typeof body?.kind!=='string')return reply({error:'invalid_kind'},400);
 const legacyKind=body.kind.slice(0,60);
 if((legacyKind==='event.delete'||body.kind.trim()==='event.delete')&&body.kind!=='event.delete')return reply({error:'invalid_event_delete_kind'},400);
 if(body.kind!=='event.delete')return {forward:new Request(req,{body:parsed.bytes})};
 if(!allowedOrigins.includes(url.origin)||req.headers.get('origin')!==url.origin)return reply({error:'bad_origin'},403);
 const access=await verifyOwner(req,current,live,env,ctx);
 if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
 let id;
 try{id=parseEventDeleteId(body.data?.id)}catch(error){return error instanceof EventDeleteError?reply({error:error.code},error.status):reply({error:'invalid_event_id'},400)}
 let pool,client;
 try{
  pool=(dependencies.openPool??openPool)(env);client=await pool.connect();
  return reply(await deleteUnusedEvent(client,id,current.email));
 }catch(error){
  if(error instanceof EventDeleteError)return reply({error:error.code},error.status);
  return reply({error:'event_delete_outcome_unconfirmed_review_history'},503);
 }finally{
  client?.release();if(pool)await pool.end().catch(()=>{});
 }
}
