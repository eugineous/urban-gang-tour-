// Approval-only hold: never call provider, database, audit or notification.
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

async function verifyOwner(req,current,live,env,ctx){
 if(!current||typeof current.token!=='string'||!current.token||typeof current.email!=='string')return 401;
 try{
  const r=await live.fetch(new Request(new URL('/api/admin/me',req.url),{headers:{Cookie:'ugt_admin='+current.token,'CF-Connecting-IP':req.headers.get('CF-Connecting-IP')||''}}),env,ctx);
  if(!r.ok)return r.status===401?401:r.status===403?403:503;
  const d=await r.json();
  if(d?.ok!==true||typeof d.email!=='string'||d.email.toLowerCase()!==current.email.toLowerCase())return 503;
  return d.scope==='super_admin'?200:403;
 }catch{return 503}
}
export async function retainedMarketplaceApproval(req,current,live,env,ctx){
 const url=new URL(req.url),normalized=url.pathname.replace(/\/+$/,'');
 if(normalized!==canonical){
  let candidate=url.pathname;
  for(let n=0;n<3;n++){
   if(candidate.replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase()===canonical)return reply({error:'noncanonical_ops_path'},400);
   try{const decoded=decodeURIComponent(candidate);if(decoded===candidate)break;candidate=decoded}catch{break}
  }
  return null;
 }
 if(req.method!=='POST')return null;
 const parsed=await readBounded(req);
 if(parsed.error)return reply({error:parsed.error},parsed.status);
 const kind=String(parsed.body?.kind??'').slice(0,60);
 const approval='marketplaceOrganizer.approve';
 if(kind!==approval&&kind.trim()!==approval)return {forward:new Request(req,{body:parsed.bytes})};
 if(parsed.body?.kind!==approval)return reply({error:'invalid_marketplace_approval_kind'},400);
 if(!allowedOrigins.includes(url.origin)||req.headers.get('origin')!==url.origin)return reply({error:'bad_origin'},403);
 const access=await verifyOwner(req,current,live,env,ctx);
 if(access!==200)return reply({error:access===401?'unauthorized':access===403?'forbidden':'session_unavailable'},access);
 return reply({error:'organizer_approval_paused_provider_reconciliation_required'},409);
}
