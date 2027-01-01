// Guarded staff fulfillment recording; chain after other guarded operations.
// No receipt, provider or schema writes.
import {Pool as NeonPool} from '@neondatabase/serverless';
import {Pool as PostgresPool} from 'pg';
import {supabaseConfig} from '../lib/server/supabase-postgres.ts';
import {parseFulfillment,parseFulfillmentKey,recordFulfillment,reconcileFulfillment,FulfillmentError,parseFulfillmentSnapshotOrder,readFulfillmentSnapshot} from '../lib/server/merch-fulfillment-record.ts';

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
const fulfillmentKind=kind=>['merchFulfillment.save','merchFulfillment.reconcile'].includes(kind);
function openPool(env){
 const provider=env.DATABASE_PROVIDER||'neon';
 if(provider==='supabase'&&env.SUPABASE_DB_URL)return new PostgresPool(supabaseConfig(env.SUPABASE_DB_URL));
 if(provider==='neon'&&env.DATABASE_URL){
  const hostname=new URL(env.DATABASE_URL).hostname;
  if(!/(?:^|\.)supabase\.(?:com|co)$/.test(hostname))return new NeonPool({connectionString:env.DATABASE_URL,max:1});
 }
 throw Error('db_not_configured');
}
async function verifyFulfillmentRole(req,current,live,env,ctx){
 if(!current||typeof current.token!=='string'||!current.token||typeof current.email!=='string')return 401;
 try{
  const r=await live.fetch(new Request(new URL('/api/admin/me',req.url),{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!r.ok)return r.status===401?401:r.status===403?403:503;
  const d=await r.json();
  if(d?.ok!==true||typeof d.email!=='string'||d.email.toLowerCase()!==current.email.toLowerCase())return 503;
  if(d.scope==='super_admin'||d.scope==='crew_admin'&&Array.isArray(d.perms)&&d.perms.includes('ops_merch'))return 200;
  return 403;
 }catch{return 503}
}
export async function retainedFulfillment(req,current,live,env,ctx,dependencies={}){
 const url=new URL(req.url),normalized=url.pathname.replace(/\/+$/,'');
 const revisionRead=req.method==='GET'&&url.searchParams.getAll('view').some(v=>v.trim()==='merchFulfillmentSnapshot');
 if(req.method!=='POST'&&!revisionRead)return null;
 if(normalized!==canonical){
  let candidate=url.pathname;
  for(let n=0;n<3;n++){
   if(candidate.replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase()===canonical)return reply({error:'noncanonical_ops_path'},400);
   try{const decoded=decodeURIComponent(candidate);if(decoded===candidate)break;candidate=decoded}catch{break}
  }
  return null;
 }
 if(revisionRead){
  if(url.searchParams.getAll('view').length!==1||url.searchParams.get('view')!=='merchFulfillmentSnapshot'||url.searchParams.getAll('orderId').length!==1)return reply({error:'invalid_fulfillment_snapshot_request'},400);
  if(!allowedOrigins.includes(url.origin))return reply({error:'bad_origin'},403);
  const access=await verifyFulfillmentRole(req,current,live,env,ctx);
  if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
  let orderId;try{orderId=parseFulfillmentSnapshotOrder(url.searchParams.get('orderId'))}catch(error){return error instanceof FulfillmentError?reply({error:error.code},error.status):reply({error:'invalid_fulfillment_snapshot_request'},400)}
  let pool;try{pool=(dependencies.openPool??openPool)(env);return reply(await readFulfillmentSnapshot(pool,orderId))}
  catch(error){if(error instanceof FulfillmentError)return reply({error:error.code},error.status);return reply({error:'fulfillment_revision_unavailable'},503)}
  finally{if(pool)await pool.end().catch(()=>{})}
 }
 const parsed=await readBounded(req);
 if(parsed.error)return reply({error:parsed.error},parsed.status);
 const body=parsed.body;
 // Old handler coerces String(...). Never let malformed aliases fall through.
 if(typeof body?.kind!=='string')return reply({error:'invalid_kind'},400);
 const legacyKind=body.kind.slice(0,60);
 if((fulfillmentKind(legacyKind)||fulfillmentKind(body.kind.trim()))&&!fulfillmentKind(body.kind))return reply({error:'invalid_fulfillment_kind'},400);
 if(!fulfillmentKind(body.kind))return {forward:new Request(req,{body:parsed.bytes})};
 if(!allowedOrigins.includes(url.origin)||req.headers.get('origin')!==url.origin)return reply({error:'bad_origin'},403);
 const access=await verifyFulfillmentRole(req,current,live,env,ctx);
 if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
 let input;
 try{input=body.kind==='merchFulfillment.save'?parseFulfillment(body.data):parseFulfillmentKey(body.data)}catch(error){return error instanceof FulfillmentError?reply({error:error.code},error.status):reply({error:'invalid_fulfillment_record'},400)}
 let pool,client;
 try{
  pool=(dependencies.openPool??openPool)(env);client=await pool.connect();
  return reply(body.kind==='merchFulfillment.save'?await recordFulfillment(client,input,current.email):await reconcileFulfillment(client,input,current.email));
 }catch(error){
  if(error instanceof FulfillmentError)return reply({error:error.code},error.status);
  return reply({error:'fulfillment_outcome_unconfirmed_review_history'},503);
 }finally{
  client?.release();if(pool)await pool.end().catch(()=>{});
 }
}
