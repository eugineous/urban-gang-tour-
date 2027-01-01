// Existing UGT_RATE_LIMITER Durable Object only. No new namespace, binding,
// paid provider or persisted IP/cookie. Each scope expires via its alarm.
import {createHmac} from 'node:crypto';
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow'};
const validatedEnv=env=>env?.UGT_RATE_LIMITER&&typeof env.SCHOOL_PHOTO_SECRET==='string'&&env.SCHOOL_PHOTO_SECRET.length>=32;
const hash=(secret,scope,value)=>createHmac('sha256',secret).update(scope+'\0'+value).digest('hex');
const cookiePrefix='ugt_school_photos=';
function singleSession(req){
 const found=(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookiePrefix));
 const value=found[0]?.slice(cookiePrefix.length);
 return found.length===1&&/^[A-Za-z0-9_-]{43}$/.test(value)?value:null;
}
async function take(env,scope,opaque){
 if(!validatedEnv(env)||!(/^[a-f0-9]{64}$/.test(opaque)))throw Error('school_rate_unavailable');
 // The DO receives only a named policy and opaque HMAC-derived instance id.
 const binding=env.UGT_RATE_LIMITER,id=binding.idFromName('school-photo-v1:'+scope+':'+opaque),stub=binding.get(id);
 const result=await stub.fetch(new Request(env.SCHOOL_PHOTO_RATE_HOST==='school-photo-rate.internal'?'https://school-photo-rate.internal/':'https://rate.internal/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope})}));
 if(!result.ok)throw Error('school_rate_unavailable');
 const verdict=await result.json();
 if(typeof verdict?.allowed!=='boolean'||!Number.isSafeInteger(verdict.retryAfter)||verdict.retryAfter<1||verdict.retryAfter>(scope==='school-photo-daily'?86400:60))throw Error('school_rate_unavailable');
 return verdict;
}
function blocked(status=503,retry=5){return Response.json({ok:false,error:status===429?'try_later':'photo_unavailable',available:false},{status,headers:{...privacy,'Retry-After':String(retry)}});}
async function daily(env,now=Date.now){return take(env,'school-photo-daily',hash(env.SCHOOL_PHOTO_SECRET,'school-photo-daily',String(Math.floor(now()/86400000))));}
export function createSchoolPhotoWorkerRate(env,now=Date.now){
 return {async take(opaque){const attempt=await take(env,'school-photo-attempt',opaque);return attempt.allowed&&(await daily(env,now)).allowed;}};
}
export async function schoolPhotoReadGuard(req,env,now=Date.now){
 const path=new URL(req.url).pathname;
 if(!path.startsWith('/school-photos/')||env?.UGT_SCHOOL_PHOTOS_ENABLED!=='true'||env?.UGT_SCHOOL_PHOTOS_SCHEMA_VERIFIED!=='v1')return null;
 const ip=req.headers.get('CF-Connecting-IP');
 if(!validatedEnv(env)||!ip||ip.length>80)return blocked();
 // Redemption itself uses createSchoolPhotoWorkerRate inside the bounded
 // form handler, before code parse; never count it twice here.
 if(/^\/school-photos\/session\/[a-z0-9-]{1,120}$/.test(path)&&req.method==='POST')return null;
 const availability=path.startsWith('/school-photos/availability/'),session=singleSession(req);
 const networkScope=availability?'school-photo-availability':session?'school-photo-read-network':'school-photo-anonymous-read';
 try{
  const net=await take(env,networkScope,hash(env.SCHOOL_PHOTO_SECRET,networkScope,ip));
  if(!net.allowed)return blocked(429,net.retryAfter);
  if(session&&!availability){const individual=await take(env,'school-photo-read-session',hash(env.SCHOOL_PHOTO_SECRET,'school-photo-read-session',session));if(!individual.allowed)return blocked(429,individual.retryAfter);}
  const day=await daily(env,now);if(!day.allowed)return blocked(429,day.retryAfter);
  return null;
 }catch{return blocked();}
}
