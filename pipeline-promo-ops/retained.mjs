// Retained Worker guard for lead/promo reads and mutations. Chain AFTER any
// earlier guard that has rebuilt the request body. Never bootstrap schema or
// fall through to unsafe retained handlers for known or malformed kinds.
import {Pool as NeonPool} from '@neondatabase/serverless';
import {Pool as PostgresPool} from 'pg';
import {supabaseConfig} from '../lib/server/supabase-postgres.ts';
import {pipelinePromoKinds,pipelinePromoViews,pipelinePromoLike,pipelinePromoPerm,readPipelinePromo,applyPipelinePromo} from '../lib/server/pipeline-promo-core.ts';
const headers={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>Response.json(data,{status,headers});
const isOrigin=origin=>['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke'].includes(origin);
const maxBody=1024*1024;
async function readBounded(req){
 try{
  if(Number(req.headers.get('content-length'))>maxBody)return {error:'request_too_large',status:413};
  const reader=req.body?.getReader();if(!reader)return {error:'invalid_json',status:400};
  let total=0;const chunks=[];
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>maxBody){void reader.cancel();return {error:'request_too_large',status:413}}chunks.push(value)}
  const all=new Uint8Array(total);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length}
  return {body:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all)),bytes:all};
 }catch{return {error:'invalid_json',status:400}}
}
const openPool=env=>{
 const provider=env.DATABASE_PROVIDER||'neon';
 if(provider==='supabase'&&env.SUPABASE_DB_URL)return new PostgresPool(supabaseConfig(env.SUPABASE_DB_URL));
 if(provider==='neon'&&env.DATABASE_URL){const hostname=new URL(env.DATABASE_URL).hostname;if(!/(?:^|\.)supabase\.(?:com|co)$/.test(hostname))return new NeonPool({connectionString:env.DATABASE_URL,max:1});}
 throw Error('db_not_configured');
};
async function verifyRole(req,current,live,env,ctx,permission){
 if(!current||typeof current.token!=='string'||!current.token||typeof current.email!=='string')return 401;
 try{
  const url=new URL('/api/admin/me',req.url);
  const r=await live.fetch(new Request(url,{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!r.ok)return r.status===401?401:r.status===403?403:503;
  const d=await r.json();
  if(d?.ok!==true||typeof d.email!=='string'||d.email.toLowerCase()!==current.email.toLowerCase())return 503;
  if(d.scope==='super_admin'||d.scope==='crew_admin'&&Array.isArray(d.perms)&&d.perms.includes(permission))return 200;
  return 403;
 }catch{return 503}
}
export async function retainedPipelinePromo(req,current,live,env,ctx,dependencies={}){
 const url=new URL(req.url),canonical='/api/admin/ops',normalizedPath=url.pathname.replace(/\/+$/,'');
 if(normalizedPath!==canonical){
  let candidate=url.pathname;
  for(let n=0;n<3;n++){
   const comparable=candidate.replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase();
   if(comparable===canonical)return reply({error:'noncanonical_ops_path'},400);
   try{const decoded=decodeURIComponent(candidate);if(decoded===candidate)break;candidate=decoded;}catch{break}
  }
  return null;
 }
 const view=url.searchParams.get('view')||'';
 if(req.method==='HEAD'&&pipelinePromoViews.has(view.trim()))return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
 if(req.method==='GET'&&pipelinePromoViews.has(view.trim())&&view!==view.trim())return reply({error:'invalid_view'},400);
 const reading=req.method==='GET'&&pipelinePromoViews.has(view);
 let body=null;
 if(!reading){
  if(req.method!=='POST')return null;
  const parsed=await readBounded(req);
  if(parsed.error)return reply({error:parsed.error},parsed.status);
  body=parsed.body;
  if(typeof body?.kind!=='string')return reply({error:'invalid_kind'},400);
  const legacyKind=body.kind.slice(0,60);
  if((pipelinePromoLike(legacyKind)||pipelinePromoLike(body.kind))&&(body.kind!==legacyKind||body.kind!==body.kind.trim()||!pipelinePromoKinds.has(legacyKind)))return reply({error:'invalid_kind'},400);
  if(!pipelinePromoKinds.has(body.kind))return {forward:new Request(req,{body:parsed.bytes})};
 }
 if(!isOrigin(url.origin))return reply({error:'origin'},403);
 if(!reading&&req.headers.get('origin')!==url.origin)return reply({error:'bad_origin'},403);
 const access=await verifyRole(req,current,live,env,ctx,pipelinePromoPerm(reading?view:body.kind));
 if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
 let pool;
 try{
  pool=(dependencies.openPool||openPool)(env);
  const client=await pool.connect();
  try{
   const q=async(sql,params=[]) => (await client.query(sql,params)).rows;
   const result=reading?await readPipelinePromo(view,q):await applyPipelinePromo(body.kind,body.data,current.email,q);
   return reply(result.body,result.status);
  }finally{client.release()}
 }catch{return reply({error:'pipeline_promo_records_unavailable'},503)}
 finally{if(pool)await pool.end().catch(()=>{})}
}
