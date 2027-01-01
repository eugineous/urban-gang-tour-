import {eligible,asset,html,unavailable,flight} from './home-renderer-routing.mjs';
import {boundedText} from './home-projection.mjs';

export function bookingPrefix(id){
 return typeof id==='string'&&/^[a-f0-9]{20}$/.test(id)?'/_ugt_book_r'+id:null;
}
function documentRequest(url){
 return new Request(url.origin+'/book',{headers:{Accept:'text/html'},redirect:'manual'});
}
function documentResponse(req,body,id){
 return new Response(req.method==='HEAD'?null:body,{headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store, no-transform',
  'Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer',
  'X-UGT-Booking-Renderer':id,'X-Content-Type-Options':'nosniff','X-Frame-Options':'SAMEORIGIN'
 }});
}
export function withBookingRenderer(live){
 return {...live,async fetch(req,env={},ctx){
  const url=new URL(req.url),id=env.UGT_BOOKING_RENDERER_RELEASE,prefix=bookingPrefix(id);
  if(!prefix||!eligible(req,url))return live.fetch(req,env,ctx);
  if(url.pathname.startsWith(prefix+'/_next/static/'))return asset(env.BOOKING_RENDERER,req,url.pathname);
  if(url.pathname!=='/book'||env.UGT_BOOKING_RENDERER_ENABLED!=='true'||env.UGT_PRIVATE_BOOKING_V2!=='true'||!env.SESSION_SECRET)return live.fetch(req,env,ctx);
  try{
   const r=await env.BOOKING_RENDERER.fetch(documentRequest(url));
   if(html(r)&&r.headers.get('x-ugt-booking-renderer')===id){
    if(req.method==='HEAD')r.body?.cancel().catch(()=>{});
    return documentResponse(req,r.body,id);
   }
  }catch{/* Fallback keeps legacy clients available. */}
  const headers=new Headers(req.headers);
  for(const key of flight)headers.delete(key);
  headers.set('accept','text/html');url.searchParams.delete('_rsc');
  return live.fetch(new Request(url,{method:req.method,headers,redirect:'manual'}),env,ctx);
 }};
}
export function createBookingRenderer(app){
 return {async fetch(req,env,ctx){
  const url=new URL(req.url),id=env.UGT_BOOKING_RENDERER_RELEASE,prefix=bookingPrefix(id);
  if(!prefix||!eligible(req,url)||url.search||req.headers.has('cookie')||req.headers.has('authorization'))return unavailable(404);
  if(url.pathname.startsWith(prefix+'/_next/static/'))return asset(env.ASSETS,req,url.pathname.slice(prefix.length));
  if(url.pathname!=='/book')return unavailable(404);
  try{
   const r=await app.fetch(documentRequest(url),env,ctx);
   if(!html(r))return unavailable();
   const body=await boundedText(r);
   if(!body.includes('data-booking-release="'+id+'"')||!body.includes(prefix+'/_next/static/')||
      body.includes('id="__next_error__"')||!body.includes('</html>'))return unavailable();
   return documentResponse(req,body,id);
  }catch{return unavailable()}
 }};
}
