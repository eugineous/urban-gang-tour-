import {mainBooking} from './booking-private.mjs';
import {withBookingRenderer} from './booking-renderer-routing.mjs';
// This boundary is shared by the source Worker and the retained commerce build.
// Private records, customer documents, storefront inventory and staff APIs pass through.
import {runScheduledTick} from './scheduler.mjs';
import {withNarrowHeaderOverlay} from './narrow-header-overlay.mjs';
import {withPublicDynamicRenderer} from './public-dynamic-renderer-routing.mjs';
import {withAboutRenderer} from './about-renderer-routing.mjs';
import {withHomeRenderer} from './home-renderer-routing.mjs';
import {withGalleryRenderer} from './gallery-renderer-routing.mjs';
import {withEventsRenderer} from './events-renderer-routing.mjs';
import {withServicesRenderer} from './services-renderer-routing.mjs';
import {withProgrammeRenderer} from './programme-renderer-routing.mjs';
import {withTriviaRetirement,isRetiredTriviaPath} from './fan-trivia-bridge.mjs';

const archives=/^\/(?:news|urban-news|newsroom|gallery\/urban-news|jobs|careers|blog|for-you|news-preferences|editorial-policy|ownership)(?:\/|$)|^\/(?:feed|news-sitemap)\.xml\/?$/;
// Retired jobs can also arrive via direct POST from older schedulers.
const retiredJobs=/^\/api\/internal\/cron\/(?:editorial|urban-news|content-announcements)\/?$/;
const feeds=/^\/api\/site-data\/(?:news-[\w-]+|posts|breaking)(?:\/|$)/;
// Redirecting public directory aliases stay reachable but are not sitemap destinations.
const redirectAliases=new Set(['/the-gang','/gang','/shop/available','/experience','/tour','/clients','/work-with-us','/apply','/contact','/contact-us','/portfolio','/tour-stops','/support']);
const expiry={'Cache-Control':'no-store, no-transform','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'};
const gone='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page retired | Urban Gang Tour</title><main style="max-width:38rem;margin:12vh auto;padding:1.5rem;font:18px/1.6 system-ui;color:#29162a"><a href="/" style="color:#980058">Urban Gang Tour</a><h1>This page has closed.</h1><p>Find a show or browse photographs and films from the tour.</p><a href="/events" style="color:#980058">Events &amp; tickets</a> · <a href="/gallery" style="color:#980058">Gallery</a></main></html>';
// Back off only on failed anonymous catalogue reads. Store a timestamp, never
// a response, price, customer record or pending request from another invocation.
// Human-readable Meta data deletion instructions. This is intentionally not
// an automated callback and collects no identifiers or credentials on-page.
const deletionDocument=`<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Data deletion | Urban Gang Tour</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#261923;font:16px/1.6 system-ui,sans-serif}main{max-width:42rem;margin:auto;padding:clamp(1rem,5vw,2.5rem);overflow-wrap:anywhere}header{display:flex;align-items:center;gap:1rem;font-weight:750;padding:1rem 0}header img{width:4rem;height:auto}h1{font-size:clamp(2rem,7vw,3rem);line-height:1.1}h2{font-size:1.25rem;line-height:1.3}a{color:#940052;font-weight:650}a:focus-visible{outline:3px solid #492b92;outline-offset:3px}.button{display:inline-flex;align-items:center;min-height:48px;padding:.65rem 1rem;background:#a6005c;color:#fff;border-radius:1rem;text-decoration:none}li{margin:.4rem 0}aside{border-left:4px solid #a6005c;padding:0 1rem;margin:1.5rem 0}
</style></head><body><main><header><img src="/assets/ugt-logo.png" alt="">Urban Gang Tour</header><h1>Request deletion of your data</h1><p>Urban Gang Tour Africa respects your privacy. You can request deletion of personal information we hold about you, including information received through our Facebook or Instagram integrations.</p>
<h2>How to request deletion</h2><ol><li>Email <a href="mailto:admin@urbangangtour.co.ke">admin@urbangangtour.co.ke</a> with the subject “Data deletion request”.</li><li>Tell us which service or social account the request relates to, your relevant account name or handle, and what you want deleted. Include only the information needed to identify your records.</li><li>Our team will verify that the request concerns your information, review lawful retention requirements, and respond about the outcome.</li></ol><a class="button" href="mailto:admin@urbangangtour.co.ke?subject=Data%20deletion%20request">Email our privacy team</a>
<aside><strong>Keep your account secure.</strong> Never send passwords, access tokens, payment PINs, one-time codes or unrelated identity documents. Removing our app in Facebook or Instagram settings withdraws its access; requesting deletion addresses information already held by us.</aside>
<h2>Site accounts and event information</h2><p>Signed-in customers may also use the privacy request option in their account. We may retain specific information where necessary for a lawful obligation, fraud prevention, dispute resolution or financial recordkeeping. We will explain any applicable limitation.</p><p><a href="/privacy-policy">Privacy policy</a> · <a href="/">Back to Urban Gang Tour</a></p></main></body></html>`;
function deletionInstructions(head){
 return new Response(head?null:deletionDocument,{headers:{...expiry,'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
}
const catalogues=new Map([
 ['/api/site-data/products',{error:'catalog_unavailable'}],
 ['/api/site-data/events',{ok:false,events:[],error:'events_unavailable'}]
]);
// Retained Next builds may return successful empty gallery arrays on a
// failed database read; older builds also ignore photo-window parameters.
// Preserve authoritative new responses and adapt only a verified nonempty
// legacy published list. Never infer that an unverified empty source is empty.
const galleryPath='/api/site-data/gallery';
const galleryPageSize=40;
const galleryError=(status=503,code='gallery_unavailable',retry=0)=>Response.json({ok:false,error:code},{status,headers:{...expiry,'Cloudflare-CDN-Cache-Control':'no-store',...(retry?{'Retry-After':String(retry)}:{})}});
function galleryCursor(raw){
 if(raw===null||raw==='')return null;
 const parts=/^(-?\d{1,10}):([1-9]\d{0,9})$/.exec(raw);
 if(!parts)throw Error('invalid_photo_cursor');
 const sort=Number(parts[1]),id=Number(parts[2]);
 if(sort< -2147483648||sort>2147483647||id>2147483647)throw Error('invalid_photo_cursor');
 return {sort,id};
}
async function readGalleryBody(response,limit){
 try{
  const length=Number(response.headers.get('Content-Length')||0);if(length>limit)return {large:true};
  const reader=response.clone().body?.getReader();if(!reader)return {data:null};
  let size=0;const chunks=[];
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>limit){void reader.cancel();return {large:true}}chunks.push(part.value)}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}return {data:JSON.parse(new TextDecoder().decode(bytes))};
 }catch{return {data:null}}
}
async function verifiedGalleryResponse(result,params,cursor){
 if(!result.ok)return result;
 if(!result.headers.get('Content-Type')?.includes('application/json'))return galleryError();
 // Only a native database keyset page is accepted. A legacy response would
 // already have transferred the entire dataset: never adapt or retry it.
 const {data,large}=await readGalleryBody(result,4*1024*1024);
 if(large||data?.ok!==true||!Array.isArray(data.photos)||data.photos.length>galleryPageSize||!Object.prototype.hasOwnProperty.call(data,'next'))return galleryError();
 const view=params.get('view')||'all';
 if(data.source==='archive')return view==='all'&&!cursor&&!(params.get('q')||'').trim()&&data.next===null?result:galleryError();
 if(data.verified!==true||!(data.next===null||typeof data.next==='string'&&data.next.length>0))return galleryError();
 if(data.next!==null&&(!data.photos.length||data.next===params.get('after')))return galleryError();
 try{galleryCursor(data.next)}catch{return galleryError()}
 return result;
}
// Only the retained renderer needs this shell. The client checks the staff
// session before enabling the camera. Every verdict comes from the existing
// authenticated server endpoint, including retries.
const legacyGateClient = null;
function gateShell(path,head){
 const script=path==='/admin/gate/scanner.js';
 const headers={
  ...expiry,'Cache-Control':'private, no-store, no-transform','Cloudflare-CDN-Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Content-Type':script?'application/javascript; charset=utf-8':'text/html; charset=utf-8'
 };
 const html=`<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gate scanner | Urban Gang Tour</title>
 <style>*{box-sizing:border-box}body{margin:0;background:#0c0c0c;color:white;font:16px system-ui}a{color:white}button,input,select{font:inherit}button{cursor:pointer}:focus-visible{outline:3px solid #21c7e6;outline-offset:3px}</style>
 </head><body><div id="gate"><p>Opening the scanner… <a href="/admin">Return to staff sign-in</a></p></div><script src="/admin/gate/scanner.js" defer></script></body></html>`;
 return new Response(head?null:script?legacyGateClient:html,{headers});
}
export function tourPublic(live,manifest,now=Date.now,aboutQueryForEnv,dynamicQueryForEnv) {
 // Default-disabled release-specific service; retained paths and consent headers stay outermost.
 live=withPublicDynamicRenderer(withAboutRenderer(withGalleryRenderer(withEventsRenderer(withBookingRenderer(withHomeRenderer(withServicesRenderer(withProgrammeRenderer(live)))))),aboutQueryForEnv),dynamicQueryForEnv);
 live=withNarrowHeaderOverlay(live);
 const retryAt=new Map();
 return withTriviaRetirement({
  ...live,
  async fetch(request,env,ctx){
   const {pathname:path}=new URL(request.url);
   if(path.startsWith("/api/bookings")||path.startsWith("/book/status")){
    const result=await mainBooking(request,live,env,ctx);
    if(result)return result;
   }
   const head=request.method==='HEAD';
   if(retiredJobs.test(path)||((head||request.method==='GET')&&feeds.test(path)))return new Response(head?null:'{"error":"retired"}',{status:410,headers:{...expiry,'Content-Type':'application/json'}});
   if(!head&&request.method!=='GET')return live.fetch(request,env,ctx);
   if(/^\/data-deletion\/?$/.test(path))return deletionInstructions(head);
   if(/^\/corrections\/?$/.test(path))return new Response(null,{status:302,headers:{Location:'/book?type=general',...expiry}});
   if(legacyGateClient&&['/admin/gate','/admin/gate/','/admin/gate/scanner.js'].includes(path))return gateShell(path,head);
   if(path==='/manifest.json'&&manifest)return new Response(head?null:manifest,{headers:{'Content-Type':'application/manifest+json','Cache-Control':'no-cache'}});
   if(/^\/explore\/?$/.test(path))return new Response(null,{status:302,headers:{Location:'/',...expiry}});
   if(/^\/advertise\/?$/.test(path))return new Response(null,{status:302,headers:{Location:'/partnerships',...expiry}});
   if(archives.test(path))return new Response(head?null:gone,{status:410,headers:{...expiry,'Content-Type':'text/html; charset=utf-8'}});
   if(!head&&path===galleryPath){
    const params=new URL(request.url).searchParams;let cursor=null;
    const view=params.get('view')||'all';
    if(!['all','photos','films'].includes(view))return galleryError(400,'invalid_gallery_view');
    try{cursor=galleryCursor(params.get('after'))}catch{return galleryError(400,'invalid_photo_cursor')}
    const key=galleryPath+':'+view;
    const seconds=Math.ceil(((retryAt.get(key)||0)-now())/1000);
    if(seconds>0&&!request.headers.has('Authorization'))return galleryError(503,'gallery_unavailable',seconds);
    const result=await verifiedGalleryResponse(await live.fetch(request,env,ctx),params,cursor);
    if(result.status===503)retryAt.set(key,now()+15000);
    else if(result.ok)retryAt.delete(key);
    return result;
   }
   if(!head&&catalogues.has(path)&&!new URL(request.url).search&&!request.headers.has('Authorization')){
    const seconds=Math.ceil(((retryAt.get(path)||0)-now())/1000);
    if(seconds>0)return Response.json(catalogues.get(path),{status:503,headers:{...expiry,'Retry-After':String(seconds)}});
    const result=await live.fetch(request,env,ctx);
    if(result.status===503)retryAt.set(path,now()+15000);
    else if(result.ok)retryAt.delete(path);
    return result;
   }
   const response=await live.fetch(request,env,ctx);
   // Liveness is cheap. A configured provider may still be out of quota.
   if(path==='/api/health'||path==='/api/health/'){
    const headers=new Headers(response.headers);
    headers.set('X-Health-Scope','runtime-configuration');
    headers.set('Cache-Control','no-store');
    headers.set('Cloudflare-CDN-Cache-Control','no-store');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
   }
   // A signed booking receipt must not be replayed from shared caches,
   // including the app router's data responses and invalid-link pages.
   if(/^\/(?:book\/status|api\/bookings\/status)\/?$/.test(path)){
    const headers=new Headers(response.headers);
    headers.set('Cache-Control','private, no-store, no-transform');
    headers.set('Cloudflare-CDN-Cache-Control','no-store');
    headers.set('Referrer-Policy','no-referrer');
    headers.set('X-Robots-Tag','noindex, nofollow');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
   }
   // Keep the user's consent choice authoritative. Automatic beacon injection
   // happens after the Worker, even on staff and school pages. Keep existing
   // freshness and privacy directives, and never modify non-HTML assets.
   if(/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||'')){
    const headers=new Headers(response.headers);
    const policy=headers.get('Cache-Control')||'';
    if(!policy.split(',').some(token=>token.trim().toLowerCase()==='no-transform')){
     headers.set('Cache-Control',policy?policy+', no-transform':'no-transform');
     return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
    }
   }
   // Retained builds may still advertise old URLs. Keep all unrelated XML entries intact.
   if(!head&&response.status===200&&/^\/(?:robots\.txt|(?:image-|video-)?sitemap\.xml)$/.test(path)){
    const headers=new Headers(response.headers);
    const original=await response.text();
    const body=path==='/robots.txt'?original.replace(/^Sitemap:.*news-sitemap\.xml\s*$/gim,''):
     original.replace(/<url(?:\s[^>]*)?>[\s\S]*?<\/url>/gi,entry=>{
      const loc=entry.match(/<loc>([^<]+)<\/loc>/i)?.[1];
      if(!loc)return entry;
      try{
       const p=new URL(loc).pathname.replace(/\/$/,'')||'/';
       return archives.test(p)||isRetiredTriviaPath(p)||redirectAliases.has(p)||['/advertise','/explore','/corrections','/gallery/urban-news'].includes(p)?'':entry;
      }catch{return entry;}
     });
    for(const key of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(key);
    return new Response(body,{headers});
   }
   return response;
  },
  scheduled(controller,env,ctx){
   return runScheduledTick(controller,env,ctx,{runJobs:env.UGT_JOB_RUNNER!=='local-node'});
  }
 });
}
