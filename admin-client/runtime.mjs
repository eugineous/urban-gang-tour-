// The dedicated browser bundle does not create a session, change roles or proxy
// an API. All data and actions continue through the existing owner gate.
const secure={'Cache-Control':'private, no-store, no-transform','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const escapeAttr=v=>String(v??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const csp="default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://accounts.google.com https://www.facebook.com https://connect.facebook.net; frame-src 'self' https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";
export function createLegacyAdminRuntime(payload,{defaultEnabled=false}={}){
 if(!payload||!/^[a-f0-9]{20}$/.test(payload.version)||typeof payload.js!=='string'||typeof payload.css!=='string')return {asset:()=>null,page:()=>null};
 const root='/api/control-room/admin-client/'+payload.version;
 const verifiedTabs=new Set(['Invoices','Event Operations','Budgeter','Merch Desk','Marketplace','Reviews','People','Traffic','Site & SEO','Connected Tools','Sessions','Dashboard','Documents','Magazine','Bookings','Orders','Website','Comms','Events','Products','Payouts','Expenses','Admins','Security','System','Gallery','Contacts','Payments','Suppliers','Pipeline','Promos','Campaigns','Checklists']);
 function asset(req){
  const path=new URL(req.url).pathname;
  const ext=path===root+'/admin.js'?'js':path===root+'/admin.css'?'css':null;
  if(!ext||!['GET','HEAD'].includes(req.method))return null;
  const headers={...secure,'Content-Type':ext==='js'?'application/javascript; charset=utf-8':'text/css; charset=utf-8'};
  if(req.method==='HEAD')return new Response(null,{headers});
  const data=Uint8Array.from(atob(payload[ext]),c=>c.charCodeAt(0));
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')),{headers});
 }
 function page(req,current,owner,env){
  const url=new URL(req.url);const requested=url.searchParams.get('renderer');
  if(req.method!=='GET'||url.origin!=='https://urbangangtour.co.ke'||url.pathname!=='/admin'||!url.searchParams.has('tab')||url.searchParams.get('signin')==='1'||url.searchParams.has('legacy')||requested==='next'||!verifiedTabs.has(url.searchParams.get('tab'))||!(requested==='direct'||defaultEnabled))return null;
  // Caller already checked the Durable Object session. Do not support crew,
  // stale, unsigned, absent or wrong-account sessions in this renderer.
  if(current?.version!==2||!current.token||!owner||current.email!==owner)return null;
  const client=escapeAttr(env.GOOGLE_OAUTH_CLIENT_ID||env.NEXT_PUBLIC_GOOGLE_CLIENT_ID||'');
  const html='<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Control Room | Urban Gang Tour</title><link rel="icon" href="/favicon.ico"><link rel="stylesheet" href="'+root+'/admin.css"><script defer src="'+root+'/admin.js"></script></head><body><div id="ugt-admin-client" data-google-client-id="'+client+'"><p role="status">Loading Control Room…</p></div></body></html>';
  return new Response(html,{headers:{...secure,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,'X-UGT-Admin-Renderer':'direct-'+payload.version}});
 }
 return {asset,page};
}
const built=typeof UGT_ADMIN_CLIENT_PAYLOAD==='undefined'?null:UGT_ADMIN_CLIENT_PAYLOAD;
export const {asset:legacyAdminAsset,page:legacyAdminPage}=createLegacyAdminRuntime(built,{defaultEnabled:false});
