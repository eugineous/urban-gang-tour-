// Standalone MAIN-only candidate. No production route is wired by this module.
import {createHash,createHmac,randomBytes} from 'node:crypto';
const codePattern=/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{20}$/;
const idPattern=/^[a-f0-9]{32}$/;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const hostnames=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const root='/school-photos', cookieName='ugt_school_photos';
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','Vary':'Cookie'};
const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const safeText=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digest=(secret,domain,value)=>createHmac('sha256',secret).update(domain+'\0'+value).digest('hex');
const normalizedCode=value=>typeof value==='string'?value.replace(/[- ]/g,'').toUpperCase():'';
const cookie=(token,maxAge=1800)=>cookieName+'='+token+'; Path='+root+'; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
function sessionToken(req){const values=(req.headers.get('cookie')||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName+'='));const token=values[0]?.slice(cookieName.length+1);return values.length===1&&tokenPattern.test(token)?token:null;}
function response(body,status=200,headers={}){return new Response(body,{status,headers:{...privacy,...headers}});}
function generic(status=404){return response('Photo unavailable.',status,{'Content-Type':'text/plain; charset=utf-8'});}
function redirect(headers={}){return response(null,303,{Location:root,...headers});}
const css='*{box-sizing:border-box}body{margin:0;background:#f7f5f8;color:#201523;font:16px/1.5 system-ui}main{max-width:880px;margin:auto;padding:clamp(14px,4vw,40px)}section{background:white;border-radius:20px;padding:clamp(16px,4vw,28px);margin:14px 0}h1,h2{line-height:1.15}label{display:block;font-weight:650}input,button,a.action{display:block;font:inherit;width:100%;min-height:48px;border-radius:10px;padding:10px 12px;margin:8px 0}input{border:1px solid #766c7b}button,a.action{background:#96004f;color:white;border:0;text-align:center;text-decoration:none;font-weight:650;cursor:pointer}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}.card{border:1px solid #ece5ee;border-radius:12px;overflow:hidden;padding:8px}.card img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px}.card a{overflow-wrap:anywhere}small{display:block;color:#514651}.secondary{background:#3a3040}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #d82a91;outline-offset:3px}';
const qrScript='function absorbCode(){const value=location.hash.slice(1);if(value){history.replaceState(null,"",location.pathname);if(/^[A-Za-z2-9-]{20,30}$/.test(value)){const input=document.querySelector("#school-code");if(input)input.value=value;}}}absorbCode();addEventListener("hashchange",absorbCode);';
function page(inner,status=200,headers={}){
 const nonce=randomBytes(18).toString('base64');
 return response('<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>School photo collection | Urban Gang Tour</title><style nonce="'+nonce+'">'+css+'</style></head><body><main><strong>Urban Gang Tour · School photo collection</strong>'+inner+'</main><script nonce="'+nonce+'">'+qrScript+'</script></body></html>',status,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",...headers});
}
function entrance(message='',status=200,headers={}){
 return page('<section><h1>Find your school photos</h1><p>Enter the individual access code given to you by your school. Codes are single-use and expire. Do not share photographs outside your approved school channel.</p>'+(message?'<p role="alert">'+safeText(message)+'</p>':'')+'<form method="post" action="'+root+'/session"><label for="school-code">School access code</label><input id="school-code" name="code" maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button>Open my photo collection</button></form><small>If your code no longer works, ask your school coordinator for help. No student name, phone number or account is required.</small></section>',status,headers);
}
function album(items){
 const cards=items.map((item,i)=>'<article class="card"><a href="'+root+'/asset/'+item.id+'/view" aria-label="View school photo '+(i+1)+'"><img src="'+root+'/asset/'+item.id+'/thumbnail" alt="School photo '+(i+1)+'" loading="lazy"></a><a class="action" href="'+root+'/asset/'+item.id+'/download">Save photo '+(i+1)+'</a></article>').join('');
 return page('<section><h1>Your school photo collection</h1><p>Only the photos approved for your school-issued access appear below. Your session expires automatically.</p><form method="post" action="'+root+'/logout"><button class="secondary">Close photo access</button></form></section><section class="grid">'+(cards||'<p>No approved photos are currently available.</p>')+'</section>');
}
async function readCode(req){
 if(req.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')return null;
 const declared=req.headers.get('Content-Length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>256))return null;
 if(!req.body)return null;const reader=req.body.getReader();let body='',size=0,timer;
 try{const timeout=new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('timeout')),5000));const decoder=new TextDecoder('utf-8',{fatal:true});while(true){const {done,value}=await Promise.race([reader.read(),timeout]);if(done)break;size+=value.byteLength;if(size>256)return null;body+=decoder.decode(value,{stream:true});}body+=decoder.decode();const p=new URLSearchParams(body);if(p.getAll('code').length!==1||[...p.keys()].some(k=>k!=='code'))return null;const code=normalizedCode(p.get('code'));return codePattern.test(code)?code:null;}catch{return null;}finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
}
// Inject q-backed authority, opaque object bytes reader and shared atomic rate
// guard. Dependencies are required; missing gate/config is never an empty album.
export function createSchoolPhotoDelivery({authority,objects,rate,secret,enabled=false,origins=hostnames,now=Date.now}={}){
 return async function handle(req){
  const url=new URL(req.url),path=url.pathname;
  if(path!==root&&!path.startsWith(root+'/'))return null;
  if(!enabled||typeof secret!=='string'||secret.length<32||!authority||!objects||!rate)return generic(503);
  if(!origins.has(url.origin)||url.search)return generic();
  const method=req.method,post=method==='POST';
  if(post&&req.headers.get('Origin')!==url.origin)return generic(403);
  if(!['GET','HEAD','POST'].includes(method))return generic(405);
  try{
   if(path===root+'/session'&&post){
    const ip=req.headers.get('CF-Connecting-IP');if(!ip)return entrance('Access check temporarily unavailable.',503);
    const network=digest(secret,'network-minute',Math.floor(now()/60000)+':'+ip);
    if(!await rate.take(network,Math.floor(now()/60000)))return entrance('Please wait a minute and try again.',429);
    const code=await readCode(req);
    if(!code)return entrance('Invalid or expired access code.',401);
    const token=randomBytes(32).toString('base64url'),accepted=await authority.redeem(digest(secret,'code',code),digest(secret,'session',token));
    if(!accepted)return entrance('Invalid or expired access code.',401);
    return redirect({'Set-Cookie':cookie(token)});
   }
   const token=sessionToken(req),session=token?digest(secret,'session',token):null;
   if(path===root+'/logout'&&post){if(session)await authority.revokeSession(session);return redirect({'Set-Cookie':cookie('',0)});}
   if(post)return generic(405);
   if(path===root){
    if(!session)return method==='HEAD'?response(null):entrance();
    const result=await authority.list(session);
    if(!result)return method==='HEAD'?response(null,401):entrance('Your access has expired or was withdrawn.',401,{'Set-Cookie':cookie('',0)});
    if(!Array.isArray(result)||result.length>500||result.some(item=>!idPattern.test(item.id)))return generic(503);
    return method==='HEAD'?response(null):album(result);
   }
   const match=/^\/school-photos\/asset\/([a-f0-9]{32})\/(thumbnail|view|download)$/.exec(path);
   if(!match||!session)return generic();
   const variant=match[2],record=await authority.asset(session,match[1],variant==='thumbnail'?'thumbnail':'original');
   if(!record||record.id!==match[1]||!Object.hasOwn(mimeExt,record.contentType)||!/^([a-f0-9]{64})$/.test(record.sha256)||!/^school-restricted-v1\/[a-f0-9]{32}\/[a-f0-9]{32}\/(thumbnail|original)$/.test(record.key)||!record.key.endsWith('/'+match[1]+'/'+(variant==='thumbnail'?'thumbnail':'original')))return generic();
   const bytes=await objects.get(record.key);
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>1024*1024||createHash('sha256').update(bytes).digest('hex')!==record.sha256)return generic(503);
   // Re-evaluate authority after object lookup, so withdrawal during KV fetch wins.
   const current=await authority.asset(session,match[1],variant==='thumbnail'?'thumbnail':'original');
   if(!current||current.key!==record.key||current.contentType!==record.contentType||current.sha256!==record.sha256)return generic();
   return response(method==='HEAD'?null:bytes,200,{'Content-Type':record.contentType,'Content-Length':String(bytes.length),'Content-Disposition':(variant==='download'?'attachment':'inline')+'; filename="UGT-school-photo-'+match[1]+'.'+mimeExt[record.contentType]+'"','Content-Security-Policy':"default-src 'none'; sandbox"});
  }catch{return generic(503);}
 };
}
