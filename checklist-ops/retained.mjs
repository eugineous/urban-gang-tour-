// Bridge for retained Next Worker only. It must intercept checklist reads/writes
// before the old handlers can seed or mutate unconditionally. No schema bootstrap,
// fallback database writes, or automatic template initialization occurs here.
import {Pool as NeonPool} from '@neondatabase/serverless';
import {Pool as PostgresPool} from 'pg';
import {supabaseConfig} from '../lib/server/supabase-postgres.ts';
import {applyChecklistMutation} from '../lib/checklist-mutations-core.ts';

const kinds=new Set(['checklist.template.save','checklist.template.delete','checklist.init','checklist.item.add','checklist.item.toggle','checklist.item.delete']);
const headers={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(data,status=200)=>Response.json(data,{status,headers});
const isOrigin=origin=>['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke'].includes(origin);
const maxBody=1024*1024;
async function readBounded(req){
 try{
  if(Number(req.headers.get('content-length'))>maxBody)return {error:'request_too_large',status:413};
  const reader=req.body?.getReader();
  if(!reader)return {error:'invalid_json',status:400};
  let total=0;const chunks=[];
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>maxBody){void reader.cancel();return {error:'request_too_large',status:413}}chunks.push(value)}
  const all=new Uint8Array(total);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length}
  return {body:JSON.parse(new TextDecoder().decode(all)),bytes:all};
 }catch{return {error:'invalid_json',status:400}}
}
const openPool=env=>{
 const provider=env.DATABASE_PROVIDER||'neon';
 if(provider==='supabase'&&env.SUPABASE_DB_URL)return new PostgresPool(supabaseConfig(env.SUPABASE_DB_URL));
 if(provider==='neon'&&env.DATABASE_URL){const hostname=new URL(env.DATABASE_URL).hostname;if(!/(?:^|\.)supabase\.(?:com|co)$/.test(hostname))return new NeonPool({connectionString:env.DATABASE_URL,max:1});}
 throw Error('db_not_configured');
};
async function verifyRole(req,current,live,env,ctx){
 if(!current||typeof current.token!=='string'||!current.token||typeof current.email!=='string')return 401;
 try{
  const url=new URL('/api/admin/me',req.url);
  const r=await live.fetch(new Request(url,{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!r.ok)return r.status===401?401:r.status===403?403:503;
  const d=await r.json();
  if(d?.ok!==true||typeof d.email!=='string'||d.email.toLowerCase()!==current.email.toLowerCase())return 503;
  if(d.scope==='super_admin'||Array.isArray(d.perms)&&d.perms.includes('ops_checklists'))return 200;
  return 403;
 }catch{return 503}
}
export async function retainedChecklist(req,current,live,env,ctx,dependencies={}){
 const url=new URL(req.url);
 // Match the Control Room's trailing-slash normalization before legacy routing.
 const canonical='/api/admin/ops';
 const normalizedPath=url.pathname.replace(/\/+$/,'');
 if(normalizedPath!==canonical){
  // Next/proxies may decode path escapes or normalize repeated separators.
  // Deny ambiguous aliases that could reach the same retained mutation route.
  let candidate=url.pathname;
  for(let n=0;n<3;n++){
   const comparable=candidate.replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase();
   if(comparable===canonical)return reply({error:'noncanonical_ops_path'},400);
   try{const decoded=decodeURIComponent(candidate);if(decoded===candidate)break;candidate=decoded;}catch{break}
  }
  return null;
 }
 // Exact legacy view lookup: URLSearchParams.get('view') || ''. Reject
 // noncanonical checklist variants, never forward them to retained handlers.
 const view=url.searchParams.get('view')||'';
 // Next may synthesize HEAD from GET, which would perform the old seeding.
 if(req.method==='HEAD'&&view.trim()==='checklist_templates')return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
 if(req.method==='GET'&&view.trim()==='checklist_templates'&&view!=='checklist_templates')return reply({error:'invalid_checklist_view'},400);
 const reading=req.method==='GET'&&view==='checklist_templates';
 let body=null;
 if(!reading){
  if(req.method!=='POST')return null;
  const parsed=await readBounded(req);
  // Never let an unreadable/malformed/oversized mutation reach the old API,
  // where the checklist kind cannot safely be excluded.
  if(parsed.error)return reply({error:parsed.error},parsed.status);
  body=parsed.body;
  // Legacy ops coerces kind with String(...); arrays such as ['checklist.item.toggle']
  // must never fall through into the old unsafe toggle endpoint.
  if(typeof body?.kind!=='string')return reply({error:'invalid_kind'},400);
  const legacyKind=body.kind.slice(0,60); // exact legacy s(body.kind,60) for strings
  const checklistLike=legacyKind.startsWith('checklist.')||body.kind.trim().startsWith('checklist.');
  if(checklistLike&&(body.kind!==legacyKind||body.kind!==body.kind.trim()||!kinds.has(legacyKind)))return reply({error:'invalid_checklist_kind'},400);
  if(!kinds.has(body?.kind))return {forward:new Request(req,{body:parsed.bytes})};
 }
 if(!isOrigin(url.origin))return reply({error:'origin'},403);
 if(!reading&&req.headers.get('origin')!==url.origin)return reply({error:'bad_origin'},403);
 const access=await verifyRole(req,current,live,env,ctx);
 if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
 let pool;
 try{
  pool=(dependencies.openPool||openPool)(env);
  const client=await pool.connect();
  try{
   if(reading){
    const {rows}=await client.query('SELECT * FROM ops_checklist_templates ORDER BY sort,id');
    return reply({ok:true,rows});
   }
   await client.query('BEGIN');
   await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:checklist-mutation'))");
   const result=await applyChecklistMutation(body.kind,body.data,async(sql,params=[]) => (await client.query(sql,params)).rows);
   if(!result.ok){await client.query('ROLLBACK');return reply({error:result.error},result.status);}
   await client.query('INSERT INTO audit_log(actor,action,detail) VALUES ($1,$2,$3::jsonb)',[current.email,'ops.'+body.kind,JSON.stringify(result.audit)]);
   await client.query('COMMIT');return reply(result.data);
  }catch(e){if(!reading)await client.query('ROLLBACK').catch(()=>{});throw e;}
  finally{client.release()}
 }catch{return reply({error:'checklist_records_unavailable'},503)}
 finally{if(pool)await pool.end().catch(()=>{})}
}
