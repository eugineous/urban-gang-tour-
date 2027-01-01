import {createHash,randomBytes} from 'node:crypto';
const root='/admin/school-photos';
const privacy={'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex,nofollow,noarchive','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Vary':'Cookie'};
const id=/^[a-f0-9]{32}$/;
const dateLabel=value=>{const date=new Date(value);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Nairobi'}).format(date)+' EAT':'Unverified expiry';};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const css='*{box-sizing:border-box}body{margin:0;font:16px/1.45 system-ui;background:#f5f1f5;color:#211623}main{margin:auto;max-width:980px;padding:clamp(12px,4vw,38px)}section{background:#fff;padding:18px;border-radius:16px;margin:12px 0}h1,h2{line-height:1.1}p{margin:.6rem 0}a{color:#96004e}button{font:inherit;font-weight:700;background:#96004e;color:white;border:0;border-radius:10px;min-height:44px;padding:9px 15px;cursor:pointer}input,select{font:inherit;max-width:100%;min-height:44px}label{display:block;margin:6px 0}label input[type=checkbox]{min-height:0;width:20px;height:20px;vertical-align:middle;margin-right:8px}.rows{display:grid;gap:10px}article{border:1px solid #e6dce7;padding:12px;border-radius:10px;overflow-wrap:anywhere}.muted{color:#5c4d62}.code{font:700 20px/1.5 monospace;overflow-wrap:anywhere;padding:12px;background:#f8edf4}.danger{background:#8b2532}.qr{width:min(230px,100%);height:auto;display:block}.asset-option{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:60px}.asset-option img{width:76px;aspect-ratio:4/3;object-fit:cover;border-radius:8px}.notice{border-left:4px solid #96004e;padding:10px;background:#f9edf5}.actions{display:flex;flex-wrap:wrap;gap:8px}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #b155a1;outline-offset:3px}';
const js='document.addEventListener("click",async e=>{const b=e.target.closest("[data-copy]");if(!b)return;const text=document.querySelector(b.dataset.copy)?.textContent||"";try{await navigator.clipboard.writeText(text);b.textContent="Copied"}catch{b.textContent="Select and copy the text"}});';
function page(content,status=200){
 const nonce=randomBytes(18).toString('base64');
 return new Response('<!doctype html><html lang="en-KE"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Restricted school photos | Control Room</title><style nonce="'+nonce+'">'+css+'</style><main><a href="/admin?tab=Gallery">← Control Room · Gallery</a><h1>Restricted school photos</h1>'+content+'</main><script nonce="'+nonce+'">'+js+'</script></html>',{status,headers:{...privacy,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
}
const failure=(message,status=503)=>page('<section><p role="alert">'+esc(message)+'</p><a href="'+root+'">Back to school photo desk</a></section>',status);
function verifyState(state){
 return state&&Array.isArray(state.albums)&&Array.isArray(state.assets)&&Array.isArray(state.grants)&&state.albums.length<=100&&state.assets.length<=500&&state.grants.length<=500&&[...state.albums,...state.assets,...state.grants].every(x=>id.test(x.id));
}
function desk(state){
 const albums=state.albums.map(a=>{
  const assets=state.assets.filter(p=>p.albumId===a.id&&p.available===true);
  const options=assets.map((p,i)=>'<label class="asset-option"><input type="checkbox" name="asset" value="'+p.id+'"><img alt="" src="'+root+'/asset/'+p.id+'/thumbnail" loading="lazy"><span>Approved photo '+(i+1)+' · '+esc(p.id.slice(0,8))+'</span></label>').join('');
  return '<article><h3>'+esc(a.label)+'</h3><p class="muted">Gallery: '+esc(a.gallerySlug)+' · Approval ref: '+esc(a.approvalRef)+' · '+esc(dateLabel(a.expiresAt))+'</p>'+(assets.length?'<form method="post" action="'+root+'/action"><input type="hidden" name="action" value="issue"><input type="hidden" name="album" value="'+a.id+'"><input type="hidden" name="gallerySlug" value="'+esc(a.gallerySlug)+'"><input type="hidden" name="requestId" value="'+randomBytes(16).toString('hex')+'"><fieldset><legend>Select individual recipient’s approved photos</legend>'+options+'</fieldset><label for="hours-'+a.id+'">Code expiry</label><select id="hours-'+a.id+'" name="hours"><option value="24">24 hours</option><option value="48">48 hours</option><option value="168">7 days maximum</option></select><label><input type="checkbox" name="confirm" value="yes" required>School/guardian permission and private distribution confirmed for this selected recipient.</label><button>Issue one-time code</button></form>':'<p>No approved delivery assets available.</p>')+'</article>';
 }).join('');
 const grants=state.grants.map(g=>'<article><strong>'+esc(g.albumLabel)+'</strong><p>Grant '+esc(g.id.slice(0,8))+' · '+esc(g.status)+' · expires '+esc(dateLabel(g.expiresAt))+' · '+esc(g.assetCount)+' photos</p>'+(g.status==='revoked'||g.status==='expired'?'':'<form method="post" action="'+root+'/action"><input type="hidden" name="action" value="revoke"><input type="hidden" name="grant" value="'+g.id+'"><label><input type="checkbox" name="confirm" value="yes" required>Revoke access to this grant.</label><button class="danger">Revoke grant</button></form>')+'</article>').join('');
 const withdrawal=state.assets.filter(p=>p.available===true).map(p=>'<article><p>Approved photo '+esc(p.id.slice(0,8))+' · '+esc(p.albumLabel)+'</p><form method="post" action="'+root+'/action"><input type="hidden" name="action" value="withdraw"><input type="hidden" name="asset" value="'+p.id+'"><label><input type="checkbox" name="confirm" value="yes" required>Withdraw this asset from all restricted grants.</label><button class="danger">Withdraw photo</button></form></article>').join('');
 return page('<p class="notice">Private school access, separate from the public recap. One code per approved recipient. Do not share publicly. Downloaded copies cannot be recalled.</p><section><h2>Issue access</h2><p>Only previously approved, processed delivery assets are eligible. Ingestion remains a separate controlled workflow.</p><div class="rows">'+(albums||'<p>No approved school photo albums available.</p>')+'</div></section><section><h2>Issued grants</h2><div class="rows">'+(grants||'<p>No grants issued.</p>')+'</div></section><section><h2>Withdraw approved photo</h2><div class="rows">'+(withdrawal||'<p>No available photos.</p>')+'</div></section>');
}
async function form(req){
 if(req.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded'||!req.body)return null;
 const reader=req.body.getReader();let size=0,text='',timer;try{const timeout=new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('timeout')),5000)),dec=new TextDecoder('utf-8',{fatal:true});while(true){const {done,value}=await Promise.race([reader.read(),timeout]);if(done)break;size+=value.byteLength;if(size>20000)return null;text+=dec.decode(value,{stream:true});}text+=dec.decode();return new URLSearchParams(text);}catch{return null;}finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
}
export function createSchoolPhotoOwnerDesk({enabled=false,verifyOwner,review,authority,objects,qrImage,validAlbum,origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']),now=Date.now}={}){
 return async req=>{
 const url=new URL(req.url);
 const thumbnail=/^\/admin\/school-photos\/asset\/([a-f0-9]{32})\/thumbnail$/.exec(url.pathname);if(url.pathname!==root&&url.pathname!==root+'/action'&&!thumbnail)return null;
 try{
  if(!enabled||!authority||!review||!verifyOwner||!qrImage||typeof validAlbum!=='function')return failure('School photo access is not enabled.',503);
  if(!origins.has(url.origin)||url.search||!await verifyOwner(req))return failure('Verified owner access required.',403);
  if(thumbnail){
   if(!['GET','HEAD'].includes(req.method)||!objects||typeof authority.ownerAsset!=='function')return failure('Photo preview unavailable.',404);
   const photo=await authority.ownerAsset(thumbnail[1]);
   if(!photo||photo.id!==thumbnail[1]||!/^school-restricted-v1\/[a-f0-9]{32}\/[a-f0-9]{32}\/thumbnail$/.test(photo.key)||!photo.key.endsWith('/'+photo.id+'/thumbnail')||!['image/jpeg','image/png','image/webp'].includes(photo.contentType)||!/^[a-f0-9]{64}$/.test(photo.sha256))return failure('Photo preview unavailable.',404);
   const bytes=await objects.get(photo.key),current=await authority.ownerAsset(thumbnail[1]);
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>1024*1024||createHash('sha256').update(bytes).digest('hex')!==photo.sha256||!current||current.key!==photo.key||current.sha256!==photo.sha256||current.contentType!==photo.contentType)return failure('Photo preview unavailable.',404);
   return new Response(req.method==='HEAD'?null:bytes,{headers:{...privacy,'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Content-Type':photo.contentType,'Content-Length':String(bytes.length),'Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  if(req.method==='GET'&&url.pathname===root){const state=await authority.ownerState();return verifyState(state)?desk({...state,albums:state.albums.filter(a=>validAlbum(a.gallerySlug))}):failure('School photo records could not be verified.');}
  if(req.method!=='POST'||url.pathname!==root+'/action')return failure('Method not allowed.',405);
  if(req.headers.get('Origin')!==url.origin)return failure('Invalid request origin.',403);
  const p=await form(req);if(!p||p.getAll('confirm').length!==1||p.get('confirm')!=='yes'||p.getAll('action').length!==1)return failure('Confirm the requested action.',400);
  const action=p.get('action'),one=k=>p.getAll(k).length===1?p.get(k):null;
  if(action==='issue'){
   const hours=Number(one('hours')),album=one('album'),gallerySlug=one('gallerySlug'),assets=p.getAll('asset'),requestId=one('requestId');
   if(![24,48,168].includes(hours)||!id.test(album||'')||!validAlbum(gallerySlug)||!id.test(requestId||'')||!assets.length||assets.length>500||assets.some(a=>!id.test(a))||new Set(assets).size!==assets.length||[...p.keys()].some(k=>!['action','hours','album','gallerySlug','asset','confirm','requestId'].includes(k)))return failure('Invalid selected assets or expiry.',400);
   // Same requestId cannot issue a second grant; DB unique constraint is the
   // authoritative dedupe, not a client flag or a memory cache.
   const issue=await review.issue(req,{album,gallerySlug,assetIds:assets,expiresAt:new Date(now()+hours*3600000).toISOString(),requestId});
   if(!issue)return failure('Grant was not confirmed. Check issued grants before retrying.',409);
   let qr='';try{const value=await qrImage(issue.qrUrl);if(/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(value)&&value.length<500000)qr='<img class="qr" alt="Gallery album QR code" src="'+value+'">';}catch{}
   return page('<section><h2>One-time code issued</h2><p>Copy the one-time code and the canonical Gallery link now; distribute both privately to the approved recipient. This code is not stored in readable form and will not be shown again.</p><p id="issued-code" class="code">'+esc(issue.code)+'</p><button data-copy="#issued-code">Copy code</button>'+qr+'<p id="issued-link" class="code">'+esc(issue.qrUrl)+'</p><button data-copy="#issued-link">Copy Gallery link</button><p>Expires '+esc(dateLabel(issue.expiresAt))+'</p><p>Grant '+esc(issue.id)+'</p><a href="'+root+'">Return to issued grants</a></section>',201);
  }
  if(action==='revoke'&&id.test(one('grant')||'')&&[...p.keys()].every(k=>['action','grant','confirm'].includes(k))){
   return await review.revokeGrant(req,one('grant'))?page('<section><h2>Grant revoked</h2><p>Future media requests are denied. Saved copies cannot be recalled.</p><a href="'+root+'">Back to grants</a></section>'):failure('Revocation not confirmed; refresh the desk before retrying.',409);
  }
  if(action==='withdraw'&&id.test(one('asset')||'')&&[...p.keys()].every(k=>['action','asset','confirm'].includes(k))){
   return await review.withdrawAsset(req,one('asset'))?page('<section><h2>Photo withdrawn</h2><p>Future access via all restricted grants is denied.</p><a href="'+root+'">Back to photos</a></section>'):failure('Withdrawal not confirmed; refresh the desk before retrying.',409);
  }
  return failure('Invalid action.',400);
 }catch{return failure('School photo operation could not be verified. Check the desk before retrying.');}
 };
}
