import {eligible,asset,html,unavailable,flight} from './home-renderer-routing.mjs';
import {boundedText} from './home-projection.mjs';
import {eventsProjection} from './events-projection.mjs';

// Immutable release coordinate. The main Worker needs only one additional
// service binding, no environment variables or credentials.
export const EVENTS_RELEASE='e6561ef02143d7ea5a72';
export const EVENTS_ENABLED=false;
export const EVENTS_PREFIX='/_ugt_events_r'+EVENTS_RELEASE;
const allowed=new Set(['q','period','kind','eventCategory','layout']);
const validQuery=(url)=>!url.searchParams.has('event');
function documentRequest(url){
 const target=new URL('/events',url.origin);
 for(const key of allowed){const value=url.searchParams.get(key);if(value!==null)target.searchParams.set(key,value.slice(0,200));}
 return new Request(target,{headers:{Accept:'text/html'},redirect:'manual',credentials:'omit'});
}
function documentResponse(body,source,req){
 const headers=new Headers(source.headers);
 for(const k of ['content-length','content-encoding','etag','x-nextjs-cache'])headers.delete(k);
 headers.set('cache-control','no-store, no-transform');
 headers.set('cloudflare-cdn-cache-control','no-store');
 headers.set('x-ugt-events-renderer',EVENTS_RELEASE);
 return new Response(req.method==='HEAD'?null:body,{headers});
}
export function withEventsRenderer(live){
 return {...live,async fetch(req,env={},ctx){
  const url=new URL(req.url);
  if(!eligible(req,url))return live.fetch(req,env,ctx);
  // Asset generation remains reachable even if document activation is disabled.
  if(url.pathname.startsWith(EVENTS_PREFIX+'/_next/static/'))return asset(env.EVENTS_RENDERER,req,url.pathname);
  if(url.pathname!=='/events'||!validQuery(url)||!EVENTS_ENABLED||!env.EVENTS_RENDERER)return live.fetch(req,env,ctx);
  try{
   const r=await env.EVENTS_RENDERER.fetch(documentRequest(url));
   if(html(r)&&r.headers.get('x-ugt-events-renderer')===EVENTS_RELEASE){
    if(req.method==='HEAD')r.body?.cancel().catch(()=>{});
    return documentResponse(r.body,r,req);
   }
  }catch{/* Keep retained document, payment and detail routes available. */}
  const headers=new Headers(req.headers);
  for(const key of flight)headers.delete(key);
  headers.set('accept','text/html');url.searchParams.delete('_rsc');
  return live.fetch(new Request(url,{method:req.method,headers,redirect:'manual'}),env,ctx);
 }};
}
export function createEventsRenderer(app){
 return {async fetch(req,env,ctx){
  const url=new URL(req.url);
  if(!eligible(req,url)||req.headers.has('cookie')||req.headers.has('authorization'))return unavailable(404);
  if(url.pathname.startsWith(EVENTS_PREFIX+'/_next/static/')&&!url.search)return asset(env.ASSETS,req,url.pathname.slice(EVENTS_PREFIX.length));
  if(url.pathname!=='/events'||!validQuery(url)||[...url.searchParams.keys()].some(key=>!allowed.has(key))||[...url.searchParams.values()].some(value=>value.length>200))return unavailable(404);
  try{
   const data=await eventsProjection(env.LIVE_CATALOGUE);
   const r=await app.fetch(documentRequest(url),{...env,EVENTS_PROJECTION:data},ctx);
   if(!html(r))return unavailable();
   const body=await boundedText(r);
   if(!body.includes('data-events-release="'+EVENTS_RELEASE+'"')||!body.includes(EVENTS_PREFIX+'/_next/static/')||body.includes('id="__next_error__"')||!body.includes('</html>'))return unavailable();
   return documentResponse(body,r,req);
  }catch{return unavailable()}
 }};
}
