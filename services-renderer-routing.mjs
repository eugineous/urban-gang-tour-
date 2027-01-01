// Isolated public documents only. Never use the legacy FRONT_RENDERER namespace.
import {programmeAssetPrefix} from './programme-renderer-routing.mjs';
export const servicesRendererPaths=Object.freeze(['/partnerships','/media']);
const paths=new Set(servicesRendererPaths),origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const allowedAssetStatus=new Set([200,206,304,416]);
const assetHeaders=['accept','range','if-none-match','if-modified-since','if-range'];
const flightHeaders=['rsc','next-router-state-tree','next-router-prefetch','next-router-segment-prefetch','next-url'];
function publicRead(req,url){return ['GET','HEAD'].includes(req.method)&&origins.has(url.origin)&&!/%(?:2f|5c|2e|25)|\\/i.test(url.pathname);}
const assetPath=(url,prefix)=>prefix&&url.pathname.startsWith(prefix+'/_next/static/');
function scrub(req,url,asset){const dest=new URL(url);dest.search='';const headers=new Headers(asset?undefined:{accept:'text/html'});if(asset)for(const k of assetHeaders){const v=req.headers.get(k);if(v!==null)headers.set(k,v)}return new Request(dest,{method:req.method,headers,redirect:'manual'});}
function cleanHeaders(res){const h=new Headers(res.headers);for(const k of ['set-cookie','clear-site-data','location'])h.delete(k);return h;}
function unavailable(status=503){return new Response(null,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})}
function fallback(live,req,url,env,ctx){const flight=url.searchParams.has('_rsc')||flightHeaders.some(k=>req.headers.has(k))||(req.headers.get('accept')||'').includes('text/x-component');if(!flight)return live.fetch(req,env,ctx);const dest=new URL(url);dest.searchParams.delete('_rsc');const h=new Headers(req.headers);for(const k of flightHeaders)h.delete(k);h.set('accept','text/html');return live.fetch(new Request(dest,{method:req.method,headers:h,redirect:'manual'}),env,ctx)}
function assetResponse(req,res){if(!allowedAssetStatus.has(res.status)||res.headers.has('location'))return null;const h=cleanHeaders(res);const type=h.get('content-type')||'';if([200,206].includes(res.status)&&(!type||/text\/html|text\/x-component/i.test(type)))return null;return new Response(req.method==='HEAD'||res.status===304?null:res.body,{status:res.status,statusText:res.statusText,headers:h})}
function docResponse(req,res,release){if(res.status!==200||!/^text\/html(?:;|$)/i.test(res.headers.get('content-type')||'')||res.headers.has('location')||res.headers.has('set-cookie')||res.headers.get('x-ugt-services-renderer')!==release)return null;const h=cleanHeaders(res);h.set('cache-control','no-store');h.set('cloudflare-cdn-cache-control','no-store');return new Response(req.method==='HEAD'?null:res.body,{status:200,headers:h})}
export const SERVICES_RELEASE='23fbf614bc045a3db2d5';
export const SERVICES_ENABLED=false;
export function withServicesRenderer(live,{id=SERVICES_RELEASE,enabled=SERVICES_ENABLED}={}){return {...live,async fetch(req,env={},ctx){const url=new URL(req.url);if(!publicRead(req,url))return live.fetch(req,env,ctx);const release=id;let prefix=programmeAssetPrefix(release);
 // A distinct prefix must not shadow either retained programme generation.
 if(prefix&&[env.UGT_PROGRAMME_RENDERER_RELEASE,env.UGT_PROGRAMME_RENDERER_NEXT_RELEASE].includes(release))prefix=null;
 if(!prefix)return live.fetch(req,env,ctx);
 if(assetPath(url,prefix)){
  if(!env.SERVICES_RENDERER)return unavailable();try{const r=await env.SERVICES_RENDERER.fetch(scrub(req,url,true));return assetResponse(req,r)||unavailable(r.status===404?404:503)}catch{return unavailable()}
 }
 if(!paths.has(url.pathname)||!enabled)return live.fetch(req,env,ctx);
 if(env.SERVICES_RENDERER)try{const r=await env.SERVICES_RENDERER.fetch(scrub(req,url,false));const accepted=docResponse(req,r,release);if(accepted)return accepted}catch{}
 return fallback(live,req,url,env,ctx)
}}}
export function createServicesRenderer(app){return {async fetch(req,env,ctx){const url=new URL(req.url);const release=env.UGT_SERVICES_RENDERER_RELEASE,prefix=programmeAssetPrefix(release);if(!prefix||!publicRead(req,url))return unavailable(404);
 if(assetPath(url,prefix)){url.pathname=url.pathname.slice(prefix.length);if(!env.ASSETS)return unavailable();try{const r=await env.ASSETS.fetch(scrub(req,url,true));return assetResponse(req,r)||unavailable(r.status===404?404:503)}catch{return unavailable()}}
 if(!paths.has(url.pathname))return unavailable(404);
 try{const r=await app.fetch(scrub(req,url,false),env,ctx);if(r.status!==200||!/^text\/html(?:;|$)/i.test(r.headers.get('content-type')||'')||r.headers.has('location')||r.headers.has('set-cookie'))return unavailable();const h=cleanHeaders(r);h.set('x-ugt-services-renderer',release);h.set('cache-control','no-store');h.set('cloudflare-cdn-cache-control','no-store');return new Response(req.method==='HEAD'?null:r.body,{status:200,headers:h})}catch{return unavailable()}
}}}
