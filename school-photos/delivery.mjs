// MAIN-only private backing API for an existing canonical Gallery album.
// No standalone public school-photos document or navigation is exposed.
import {createHash,createHmac,randomBytes} from 'node:crypto';
const codePattern=/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{20}$/;
const idPattern=/^[a-f0-9]{32}$/;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const hostnames=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const root='/school-photos',cookieName='ugt_school_photos';
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie'};
const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const digest=(secret,domain,value)=>createHmac('sha256',secret).update(domain+'\0'+value).digest('hex');
const normalizedCode=value=>typeof value==='string'?value.replace(/[- ]/g,'').toUpperCase():'';
const cookie=(token,maxAge=1800)=>cookieName+'='+token+'; Path='+root+'; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
function sessionToken(req){const values=(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName+'='));const token=values[0]?.slice(cookieName.length+1);return values.length===1&&tokenPattern.test(token)?token:null;}
function response(body,status=200,headers={}){return new Response(body,{status,headers:{...privacy,...headers}});}
function json(data,status=200,headers={}){return response(JSON.stringify(data),status,{'Content-Type':'application/json; charset=utf-8',...headers});}
function generic(status=404){return json({ok:false,error:'photo_unavailable'},status);}
function listing(result){if(!Array.isArray(result)||result.length>500||result.some(item=>!idPattern.test(item.id)))return generic(503);return json({ok:true,assets:result.map(({id})=>({id,thumbnail:root+'/asset/'+id+'/thumbnail',view:root+'/asset/'+id+'/view',download:root+'/asset/'+id+'/download'}))});}
async function readCode(req){
 if(req.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')return null;
 const declared=req.headers.get('Content-Length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>256))return null;
 if(!req.body)return null;const reader=req.body.getReader();let body='',size=0,timer;
 try{const timeout=new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('timeout')),5000));const decoder=new TextDecoder('utf-8',{fatal:true});while(true){const {done,value}=await Promise.race([reader.read(),timeout]);if(done)break;size+=value.byteLength;if(size>256)return null;body+=decoder.decode(value,{stream:true});}body+=decoder.decode();const p=new URLSearchParams(body);if(p.getAll('code').length!==1||[...p.keys()].some(k=>k!=='code'))return null;const code=normalizedCode(p.get('code'));return codePattern.test(code)?code:null;}catch{return null;}finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
}
export function createSchoolPhotoDelivery({authority,objects,rate,secret,validAlbum,enabled=false,origins=hostnames,now=Date.now}={}){
 return async function handle(req){
  const url=new URL(req.url),path=url.pathname;
  if(path!==root&&!path.startsWith(root+'/'))return null;
  if(path===root||path===root+'/')return generic();
  const availability=/^\/school-photos\/availability\/([a-z0-9-]{1,120})$/.exec(path);
  if(availability&&!url.search&&origins.has(url.origin)&&['GET','HEAD'].includes(req.method)&&slugPattern.test(availability[1])){
   try{if(!enabled||typeof secret!=='string'||secret.length<32||!objects||!rate||typeof validAlbum!=='function'||typeof authority?.availability!=='function')throw Error('unavailable');const available=validAlbum(availability[1])?await authority.availability(availability[1]):false;if(typeof available!=='boolean')throw Error('unverified');const r=json({ok:true,available});return req.method==='HEAD'?response(null,200,r.headers):r;}catch{return json({ok:false,available:false},503);}
  }
  if(!enabled||typeof secret!=='string'||secret.length<32||!authority||!objects||!rate||typeof validAlbum!=='function')return generic(503);
  if(!origins.has(url.origin)||url.search)return generic();
  const method=req.method,post=method==='POST';
  if(post&&req.headers.get('Origin')!==url.origin)return generic(403);
  if(!['GET','HEAD','POST'].includes(method))return generic(405);
  try{
   const redemption=/^\/school-photos\/session\/([a-z0-9-]{1,120})$/.exec(path);
   if(redemption&&post&&slugPattern.test(redemption[1])&&validAlbum(redemption[1])){
    const ip=req.headers.get('CF-Connecting-IP');if(!ip)return generic(503);
    const network=digest(secret,'network-minute',Math.floor(now()/60000)+':'+ip);
    if(!await rate.take(network,Math.floor(now()/60000)))return json({ok:false,error:'try_later'},429);
    const code=await readCode(req);
    if(!code)return json({ok:false,error:'invalid_or_expired_code'},401);
    const token=randomBytes(32).toString('base64url'),accepted=await authority.redeem(digest(secret,'code',code),digest(secret,'session',token),redemption[1]);
    if(!accepted)return json({ok:false,error:'invalid_or_expired_code'},401);
    return json({ok:true},200,{'Set-Cookie':cookie(token)});
   }
   const token=sessionToken(req),session=token?digest(secret,'session',token):null;
   if(path===root+'/logout'&&post){if(session)await authority.revokeSession(session);return json({ok:true},200,{'Set-Cookie':cookie('',0)});}
   if(post)return generic(405);
   const album=/^\/school-photos\/album\/([a-z0-9-]{1,120})$/.exec(path);
   if(album&&slugPattern.test(album[1])&&validAlbum(album[1])){
    if(!session)return json({ok:false,error:'access_required'},401);
    const result=await authority.list(session,album[1]);
    if(!result)return json({ok:false,error:'access_required'},401);
    const r=listing(result);return method==='HEAD'?response(null,r.status,r.headers):r;
   }
   const match=/^\/school-photos\/asset\/([a-f0-9]{32})\/(thumbnail|view|download)$/.exec(path);
   if(!match||!session)return generic();
   const variant=match[2],record=await authority.asset(session,match[1],variant==='thumbnail'?'thumbnail':'original');
   if(!record||record.id!==match[1]||!Object.hasOwn(mimeExt,record.contentType)||!/^([a-f0-9]{64})$/.test(record.sha256)||!/^school-restricted-v1\/[a-f0-9]{32}\/[a-f0-9]{32}\/(thumbnail|original)$/.test(record.key)||!record.key.endsWith('/'+match[1]+'/'+(variant==='thumbnail'?'thumbnail':'original')))return generic();
   const bytes=await objects.get(record.key);
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>1024*1024||createHash('sha256').update(bytes).digest('hex')!==record.sha256)return generic(503);
   const current=await authority.asset(session,match[1],variant==='thumbnail'?'thumbnail':'original');
   if(!current||current.key!==record.key||current.contentType!==record.contentType||current.sha256!==record.sha256)return generic();
   return response(method==='HEAD'?null:bytes,200,{'Content-Type':record.contentType,'Content-Length':String(bytes.length),'Content-Disposition':(variant==='download'?'attachment':'inline')+'; filename="UGT-school-photo-'+match[1]+'.'+mimeExt[record.contentType]+'"','Content-Security-Policy':"default-src 'none'; sandbox"});
  }catch{return generic(503);}
 };
}
