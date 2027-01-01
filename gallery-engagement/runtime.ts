import {Pool as NeonPool} from '@neondatabase/serverless';
import {Pool as PgPool} from 'pg';
import {supabaseConfig} from '@/lib/server/supabase-postgres';
import {createGalleryStore,type StoreDeps,type Policy} from '@/lib/server/gallery-engagement-core';
import {galleryAPI,type GalleryStore} from '@/lib/server/gallery-engagement-api';
import {readPhotoResponse,schoolDownloadResponse,unavailableSchoolPhoto} from '@/lib/server/school-photo-download';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {randomBytes} from 'node:crypto';
declare const SCHOOL_DESK_JS:string;
declare const SCHOOL_DESK_CSS:string;
type Env={SESSION_SECRET?:string;CONTROL_ROOM_APPROVER?:string;DATABASE_PROVIDER?:string;DATABASE_URL?:string;SUPABASE_DB_URL?:string};
type Current={token?:string;email?:string;version?:number}|null;
type Live={fetch:(req:Request,env:Env,ctx:unknown)=>Promise<Response>};
const HOSTS=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
type Pool=NonNullable<ReturnType<StoreDeps['db']>>;
const provisioned=(env:Env)=>env.DATABASE_PROVIDER==='supabase'?!!env.SUPABASE_DB_URL:(!env.DATABASE_PROVIDER||env.DATABASE_PROVIDER==='neon')&&!!env.DATABASE_URL;
function openPool(env:Env):Pool{
 if(env.DATABASE_PROVIDER==='supabase'&&env.SUPABASE_DB_URL)return new PgPool(supabaseConfig(env.SUPABASE_DB_URL)) as unknown as Pool;
 if((!env.DATABASE_PROVIDER||env.DATABASE_PROVIDER==='neon')&&env.DATABASE_URL&&!/(?:^|\.)supabase\.(?:com|co)$/.test(new URL(env.DATABASE_URL).hostname))return new NeonPool({connectionString:env.DATABASE_URL,max:1}) as unknown as Pool;
 throw Error('db_not_configured');
}
async function withClient<T>(env:Env,fn:(c:Awaited<ReturnType<Pool['connect']>>)=>Promise<T>):Promise<T>{const pool=openPool(env);let client:Awaited<ReturnType<Pool['connect']>>|undefined;try{client=await pool.connect();return await fn(client)}finally{client?.release();await pool.end().catch(()=>{})}}
/** Retained main-module internal adapter for trusted server-authored queries only.
 * Never exposed as a URL, RPC, or caller-supplied SQL. Consumer owns its auth,
 * scope and statement/parameter restrictions. No schema bootstrap or fallback. */
export function runtimeQuery(env:Env){
 return async<T=any>(sql:string,args?:any[]):Promise<T[]> => (await withClient(env,c=>c.query<T>(sql,args))).rows;
}
export function runtimeStore(env:Env):GalleryStore{
 return createGalleryStore({db:()=>openPool(env),q:runtimeQuery(env),
 qSchema:statements=>withClient(env,async c=>{try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext('ugt:schema-bootstrap'))");for(const s of statements)await c.query(s);await c.query('COMMIT')}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}})});
}
const privateHeaders={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const err=(error:string,status:number)=>Response.json({ok:false,error},{status,headers:privateHeaders});
const normalize=(path:string)=>{let d=path;for(let i=0;i<3;i++){try{const n=decodeURIComponent(d);if(n===d)break;d=n}catch{break}}return d.replaceAll('\\','/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase()};
const paths=new Set(['/api/site-data/gallery-engagement','/api/admin/gallery-engagement','/admin/gallery-engagement']);
function routeMatch(req:Request){
 const u=new URL(req.url),canonical=u.pathname.replace(/\/+$/,''),normalized=normalize(u.pathname);
 if(paths.has(normalized))return {path:canonical,canonical:canonical===normalized,attachment:false,instagram:false};
 const attachment=u.searchParams.getAll('download').includes('1')&&normalized.startsWith('/media/gallery/');
 const instagram=u.searchParams.getAll('download').includes('1')&&normalized.startsWith('/instagram-media/');
 if(attachment||instagram)return {path:canonical,canonical:canonical===u.pathname&&canonical.toLowerCase()===normalized&&/^\/(?:media\/gallery|instagram-media)\/[A-Za-z0-9/_.%-]+$/.test(canonical)&&!canonical.includes('..')&&!canonical.includes('%'),attachment,instagram};
 return null;
}
async function identity(req:Request,current:Current,live:Live,env:Env,ctx:unknown){
 const cookie=current?.token?'ugt_admin='+current.token:req.headers.get('Cookie')||'';
 if(!current?.token&&!/(?:^|;\s*)ugt_admin=/.test(cookie))return {status:401};
 try{const r=await live.fetch(new Request(new URL('/api/admin/me',req.url),{headers:{Cookie:cookie,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);if(!r.ok)return {status:r.status===401?401:r.status===403?403:503};const d=await r.json() as {ok?:boolean;scope?:string;email?:string;perms?:string[]};if(d.ok!==true)return {status:403};return {...d,status:200}}catch{return {status:503}}
}
const canonicalPhoto=(value:string)=>/^\/media\/gallery\/[A-Za-z0-9/_.-]+$/.test(value)&&!value.includes('..');
function ownerDesk(){
 const nonce=randomBytes(18).toString('base64');
 const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Gallery feedback | Control Room</title><style nonce="'+nonce+'">body{margin:0}'+SCHOOL_DESK_CSS.replaceAll('</style','<\\/style')+'</style></head><body><div id="root"></div><script nonce="'+nonce+'">'+SCHOOL_DESK_JS.replaceAll('</script','<\\/script')+'</script></body></html>';
 return new Response(html,{headers:{...privateHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
}
export async function handleGalleryEngagement(req:Request,current:Current,live:Live,env:Env,ctx:unknown,deps:{store?:GalleryStore;desk?:()=>Response}={}):Promise<Response|null>{
 const route=routeMatch(req);if(!route)return null;
 const url=new URL(req.url);
 if(!HOSTS.has(url.origin)||!route.canonical)return err('invalid_route',400);
 const store=deps.store||runtimeStore(env);
 const checked=async()=>await identity(req,current,live,env,ctx);
 const verifyOwner=async()=>{
  const owner=env.CONTROL_ROOM_APPROVER?.trim().toLowerCase();if(!current?.token||current.version!==2)return 401;
  if(!owner||current.email?.toLowerCase()!==owner)return 403;
  const me=await checked();return me.status!==200?me.status:me.scope==='super_admin'&&me.email?.toLowerCase()===owner?200:403;
 };
 const readPhoto=async(p:Policy)=>{
  if(!canonicalPhoto(p.url))return null;
  const r=await live.fetch(new Request(new URL(p.url,url.origin),{headers:{'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(r.status===404)return null;
  let photo:{mime:string;bytes:Uint8Array};try{photo=await readPhotoResponse(r)}catch(e){if(e instanceof Error&&['photo_size_limit','unsupported_photo_type'].includes(e.message))return {bytes:new Uint8Array(),mime:'unsupported'};throw e}
  const fresh=await store.policy(p.id);
  if(!fresh?.downloadable||fresh.version!==p.version||fresh.url!==p.url||fresh.albumSlug!==p.albumSlug||fresh.downloadTitle!==p.downloadTitle||fresh.creatorCredit!==p.creatorCredit||fresh.copyrightHolder!==p.copyrightHolder)return null;
  return photo;
 };
 const api=galleryAPI({hasDb:()=>deps.store!==undefined||provisioned(env),secret:env.SESSION_SECRET||'',store,verifyOwner,readPhoto,originAllowed:r=>r.headers.get('Origin')===new URL(r.url).origin&&HOSTS.has(new URL(r.url).origin)});
 if(route.path==='/admin/gallery-engagement'){
  if(req.method!=='GET')return err('method_not_allowed',405);
  const status=await verifyOwner();if(status!==200)return status===401?new Response(null,{status:303,headers:{...privateHeaders,Location:'/admin?signin=1'}}):err(status===403?'owner_required':'session_unavailable',status);
  return (deps.desk||ownerDesk)();
 }
 if(route.path==='/api/admin/gallery-engagement')return req.method==='GET'?api.ownerGet(req):req.method==='POST'?api.ownerPost(req):err('method_not_allowed',405);
 if(route.path==='/api/site-data/gallery-engagement')return req.method==='GET'?api.publicGet(req):req.method==='POST'?api.publicPost(req):err('method_not_allowed',405);
 if(route.attachment||route.instagram){
  if(!['GET','HEAD'].includes(req.method))return err('method_not_allowed',405);
  const me=await checked();
  if(me.status===200&&(me.scope==='super_admin'||me.scope==='crew_admin'&&me.perms?.includes('gallery')))return null; // existing staff/provider archive original download retains its own auth check.
  if(route.instagram)return unavailableSchoolPhoto(404);
  if(!rateLimit('school-photo-download:'+clientIp(req),12,60000))return err('rate_limited',429);
  try{
   const p=await store.downloadEligibleByUrl(route.path);if(!p)return unavailableSchoolPhoto(404);
   const photo=await readPhoto(p);if(!photo)return unavailableSchoolPhoto(404);
   const result=schoolDownloadResponse(p,photo.bytes,photo.mime);
   return req.method==='HEAD'?new Response(null,{status:result.status,headers:result.headers}):result;
  }catch{return unavailableSchoolPhoto(503)}
 }
 return null;
}
