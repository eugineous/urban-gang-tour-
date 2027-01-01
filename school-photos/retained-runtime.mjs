// MAIN-only retained module. Enabled solely by an explicitly reviewed release.
import {createHmac} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {deflateSync} from 'node:zlib';
import QRCode from 'qrcode/lib/core/qrcode.js';
import {runtimeQuery} from './ugt-gallery-engagement-runtime.mjs';
import {validSchoolAlbum} from '../lib/shared/school-albums.ts';
import {sqlSchoolPhotoAuthority,privateSchoolPhotoObjects} from './authority.mjs';
import {createSchoolPhotoDelivery} from './delivery.mjs';
import {createSchoolPhotoOwnerDesk} from './owner-desk.mjs';
import {createSchoolPhotoOwnerReview} from './owner-review.mjs';
import {schoolPhotoReadGuard,createSchoolPhotoWorkerRate} from './rate-guard.mjs';
const PILOT_ENABLED=false;
const origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow,noarchive','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
const fail=(status=503)=>Response.json({ok:false,available:false,error:'photo_unavailable'},{status,headers:privacy});
const policies=Object.freeze({'school-photo-availability':120,'school-photo-attempt':120,'school-photo-anonymous-read':120,'school-photo-read-network':1200,'school-photo-read-session':120,'school-photo-daily':4000});
// Called only from the existing DO class, never the public request dispatcher.
export async function schoolPhotoRateStorage(storage,req,now=Date.now()){
 const url=new URL(req.url);
 if(url.origin!=='https://school-photo-rate.internal'||url.pathname!=='/'||url.search||req.method!=='POST')return fail(404);
 const body=await req.json().catch(()=>null);
 if(!body||Object.keys(body).length!==1||typeof body.scope!=='string'||!Object.hasOwn(policies,body.scope))return fail(400);
 const limit=policies[body.scope],daily=body.scope==='school-photo-daily',reset=daily?(Math.floor(now/86400000)+1)*86400000:now+60000;
 const result=await storage.transaction(async tx=>{
  const prev=await tx.get(body.scope);
  const bucket=prev&&prev.reset>now?{count:Math.min(prev.count+1,limit+1),reset:prev.reset}:{count:1,reset};
  await tx.put(body.scope,bucket);
  return {allowed:bucket.count<=limit,retryAfter:Math.max(1,Math.ceil((bucket.reset-now)/1000))};
 });
 await storage.setAlarm(daily?reset+1000:now+120000);
 return Response.json(result,{headers:privacy});
}
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function chunk(type,data){const name=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([length,name,data,checksum]);}
export function qrImage(url){
 const target=new URL(url);if(target.origin!=='https://urbangangtour.co.ke'||target.search||target.hash||!validSchoolAlbum(target.pathname.replace(/^\/gallery\//,''))||!target.pathname.startsWith('/gallery/'))throw Error('invalid_qr');
 const model=QRCode.create(url,{errorCorrectionLevel:'M'}),side=model.modules.size,scale=Math.floor(256/(side+8)),size=(side+8)*scale,width=Buffer.alloc(13);width.writeUInt32BE(size,0);width.writeUInt32BE(size,4);width[8]=8;
 const scan=Buffer.alloc((size+1)*size,255);for(let y=0;y<size;y++){scan[y*(size+1)]=0;for(let x=0;x<size;x++){const row=Math.floor(y/scale)-4,col=Math.floor(x/scale)-4;if(row>=0&&row<side&&col>=0&&col<side&&model.modules.get(row,col))scan[y*(size+1)+x+1]=0;}}
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',width),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
function related(path){return /^\/(?:school-photos|admin\/school-photos|media\/school-restricted-v1)(?:\/|$)/i.test(path);}
export async function handleRestrictedSchoolPhotos(req,current,live,env,ctx){
 return restrictedSchoolRuntime(req,current,live,env,ctx,PILOT_ENABLED);
}
// Explicit enabled argument is internal module only, never a request or env flag.
export async function restrictedSchoolRuntime(req,current,live,env,ctx,enabled=false){
 const url=new URL(req.url),path=url.pathname;let normalized=path;
 for(let i=0;i<3;i++){try{normalized=decodeURIComponent(normalized);}catch{break;}}
 normalized=normalized.replace(/\\/g,'/').replace(/\/{2,}/g,'/');
 if(!related(normalized)&&!related(path))return null;
 if(path!==normalized||/^\/media\/school-restricted-v1(?:\/|$)/i.test(normalized)||!origins.has(url.origin)||url.search)return fail(404);
 const ownerPath=path==='/admin/school-photos'||path.startsWith('/admin/school-photos/');
 if(!ownerPath&&path!=='/school-photos'&&!path.startsWith('/school-photos/'))return fail(404);
 if(path==='/school-photos'||path==='/school-photos/')return fail(404);
 const owner=typeof env.CONTROL_ROOM_APPROVER==='string'?env.CONTROL_ROOM_APPROVER.trim().toLowerCase():'';
 let ownerProof;
 const verifyOwner=()=>ownerProof??=(async()=>{
  if(!owner||current?.version!==2||current.email!==owner||typeof current.token!=='string'||!current.token)return false;
  try{const r=await live.fetch(new Request(url.origin+'/api/admin/me',{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);if(!r.ok)return false;const j=await r.json();return j?.ok===true&&j?.scope==='super_admin'&&j?.email===owner;}catch{return false;}
 })();
 if(ownerPath&&!await verifyOwner())return fail(403);
 if(!enabled||!env.UGT_MEDIA||!env.UGT_RATE_LIMITER||typeof env.SESSION_SECRET!=='string'||env.SESSION_SECRET.length<32)return fail();
 try{
  const secret=createHmac('sha256',env.SESSION_SECRET).update('ugt:restricted-school-photos:v1').digest('hex');
  const rateEnv={UGT_RATE_LIMITER:env.UGT_RATE_LIMITER,SCHOOL_PHOTO_RATE_HOST:'school-photo-rate.internal',SCHOOL_PHOTO_SECRET:secret,UGT_SCHOOL_PHOTOS_ENABLED:'true',UGT_SCHOOL_PHOTOS_SCHEMA_VERIFIED:'v1'};
  const authority=sqlSchoolPhotoAuthority(runtimeQuery(env)),objects=privateSchoolPhotoObjects(env.UGT_MEDIA);
  if(ownerPath){const review=createSchoolPhotoOwnerReview({authority,verifyOwner,secret,validAlbum:validSchoolAlbum,enabled:true});return await createSchoolPhotoOwnerDesk({authority,objects,review,verifyOwner,qrImage,validAlbum:validSchoolAlbum,enabled:true})(req)||fail(404);}
  const blocked=await schoolPhotoReadGuard(req,rateEnv);if(blocked)return blocked;
  return await createSchoolPhotoDelivery({authority,objects,rate:createSchoolPhotoWorkerRate(rateEnv),secret,validAlbum:validSchoolAlbum,enabled:true})(req)||fail(404);
 }catch{return fail();}
}
