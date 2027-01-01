// Retained worker dispatcher: independent from the checklist interceptor.
// Install only AFTER checklistResult.forward and before raw-cookie forwarding.
// Both bridge and full Next handler share the exact manual payment transaction.
import {Pool as NeonPool} from '@neondatabase/serverless';
import {Pool as PostgresPool} from 'pg';
import {supabaseConfig} from '../lib/server/supabase-postgres.ts';
import {parseManualPayment,recordManualPayment,PaymentRecordError} from '../lib/server/manual-payment.ts';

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
async function verifyRole(req,current,live,env,ctx,permission){
 if(!current||typeof current.token!=='string'||!current.token||typeof current.email!=='string')return 401;
 try{
  const r=await live.fetch(new Request(new URL('/api/admin/me',req.url),{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!r.ok)return r.status===401?401:r.status===403?403:503;
  const d=await r.json();
  if(d?.ok!==true||typeof d.email!=='string'||d.email.toLowerCase()!==current.email.toLowerCase())return 503;
  if(d.scope==='super_admin'||d.scope==='crew_admin'&&Array.isArray(d.perms)&&d.perms.includes(permission))return 200;
  return 403;
 }catch{return 503}
}
export async function retainedPayment(req,current,live,env,ctx,dependencies={}){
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
 // Old handler coerces String(...). Reject array/string alias and suspicious
 // payment variants, never let the old unprotected mutation handle them.
 if(typeof body?.kind!=='string')return reply({error:'invalid_kind'},400);
 const legacyKind=body.kind.slice(0,60);
 const paymentLike=legacyKind.startsWith('payment.')||body.kind.trim().startsWith('payment.');
 if(paymentLike&&(body.kind!==legacyKind||body.kind!==body.kind.trim()||!['payment.record','payment.delete'].includes(body.kind)))return reply({error:'invalid_payment_kind'},400);
 if(body.kind!=='payment.record')return {forward:new Request(req,{body:parsed.bytes})};
 if(!allowedOrigins.includes(url.origin)||req.headers.get('origin')!==url.origin)return reply({error:'bad_origin'},403);
 const d=body.data??{};
 const invoiceTarget=d.invoiceId!==undefined&&d.invoiceId!==null&&d.invoiceId!=='';
 const access=await verifyRole(req,current,live,env,ctx,invoiceTarget?'ops_invoices':'ops_payments');
 if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
 const now=dependencies.now?.()??new Date();
 let input;
 try{input=parseManualPayment(d,now)}catch(error){return error instanceof PaymentRecordError?reply({error:error.code},error.status):reply({error:'invalid_payment'},400)}
 let pool,client;
 try{
  pool=(dependencies.openPool??openPool)(env);client=await pool.connect();
  return reply(await recordManualPayment(client,input,current.email,now));
 }catch(error){
  if(error instanceof PaymentRecordError)return reply({error:error.code},error.status);
  return reply({error:'payment_outcome_unconfirmed_reconcile_reference'},503);
 }finally{
  client?.release();if(pool)await pool.end().catch(()=>{});
 }
}
