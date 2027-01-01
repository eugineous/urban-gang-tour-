import {withMetaDomainVerification} from './front-routing.mjs';
import {boundedText,homeProjection} from './home-projection.mjs';

// Release coordinates are compiled, not extra environment variables: the free
// Worker already uses its full 64-variable allowance. The retained release
// uses the existing configuration; this immutable candidate uses one service binding.
const deployedNextHomeRelease='4ed72b88912f2b37f9da';
const deployedNextHomeEnabled=true;
// Promote the current document independently of every pinned asset path.
const currentHomeRelease='c4330fc566015038b3de';
const currentHomeEnabled=true;
const flight=['rsc','next-router-state-tree','next-router-prefetch','next-router-segment-prefetch','next-url'];
const origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const eligible=(req,url)=>['GET','HEAD'].includes(req.method)&&origins.has(url.origin)&&!url.username&&!url.password;
const unavailable=(status=503)=>new Response(null,{status,headers:{'cache-control':'no-store'}});
export function homePrefix(id){
 return typeof id==='string'&&/^[a-f0-9]{20}$/.test(id)?'/_ugt_home_r'+id:null;
}
function documentRequest(url){
 return new Request(url.origin+'/',{headers:{Accept:'text/html'},redirect:'manual'});
}
async function asset(service,req,path){
 if(!service||!/^\/[a-zA-Z0-9_.@()/\[\]-]+$/.test(path)||path.includes('..'))return unavailable(404);
 const headers=new Headers();
 for(const k of ['range','if-range','if-none-match','if-modified-since'])if(req.headers.has(k))headers.set(k,req.headers.get(k));
 try{
  const r=await service.fetch(new Request(new URL(req.url).origin+path,{method:req.method,headers,redirect:'manual'}));
  if(![200,206,304,416].includes(r.status)||r.headers.has('location')||r.headers.has('set-cookie')||
     (r.ok&&(!r.headers.has('content-type')||/html|x-component/i.test(r.headers.get('content-type')))))return unavailable(r.status===404?404:503);
  const out=new Headers(r.headers);
  out.delete('clear-site-data');out.set('x-content-type-options','nosniff');
  if(r.ok)out.set('cache-control','public, max-age=31536000, immutable');
  return new Response(req.method==='HEAD'?null:r.body,{status:r.status,headers:out});
 }catch{return unavailable()}
}
function html(r){
 return r.status===200&&!r.redirected&&!['location','set-cookie','clear-site-data'].some(k=>r.headers.has(k))&&
   /^text\/html(?:;|$)/i.test(r.headers.get('content-type')||'');
}
function documentResponse(body,source,id){
 const headers=new Headers(source.headers);
 for(const k of ['content-length','content-encoding','etag','x-nextjs-cache'])headers.delete(k);
 headers.set('cache-control','no-store, no-transform');
 headers.set('cloudflare-cdn-cache-control','no-store');
 headers.set('x-ugt-home-renderer',id);
 return new Response(body,{headers});
}
export function withHomeRenderer(live){
 return {...live,async fetch(req,env={},ctx){
  const url=new URL(req.url),id=env.UGT_HOME_RENDERER_RELEASE,prefix=homePrefix(id);
  if(!eligible(req,url))return live.fetch(req,env,ctx);
  const nextId=env.UGT_HOME_RENDERER_NEXT_RELEASE??deployedNextHomeRelease;
  const candidatePrefix=homePrefix(nextId);
  const nextPrefix=candidatePrefix&&candidatePrefix!==prefix?candidatePrefix:null;
  const generations=[
   {id,prefix,service:env.HOME_RENDERER,enabled:env.UGT_HOME_RENDERER_ENABLED==='true'},
   {id:nextId,prefix:nextPrefix,service:env.HOME_RENDERER_NEXT,enabled:env.UGT_HOME_RENDERER_NEXT_ENABLED===undefined?deployedNextHomeEnabled:env.UGT_HOME_RENDERER_NEXT_ENABLED==='true'},
  ];
  if(env.HOME_RENDERER_CURRENT&&!generations.some(g=>g.id===currentHomeRelease)){
   generations.push({id:currentHomeRelease,prefix:homePrefix(currentHomeRelease),service:env.HOME_RENDERER_CURRENT,enabled:currentHomeEnabled});
  }
  // Retain all asset generations even while document activation is disabled.
  const assetGeneration=generations.find(g=>g.prefix&&url.pathname.startsWith(g.prefix+'/_next/static/'));
  if(assetGeneration)return asset(assetGeneration.service,req,url.pathname);
  if(url.pathname!=='/')return live.fetch(req,env,ctx);
  let attempted=false;
  for(const g of generations.slice().reverse()){
   if(!g.prefix||!g.enabled)continue;
   attempted=true;
   if(!g.service)continue;
   try{
    const r=await g.service.fetch(documentRequest(url));
    if(html(r)&&r.headers.get('x-ugt-home-renderer')===g.id){
     if(req.method==='HEAD')r.body?.cancel().catch(()=>{});
     return withMetaDomainVerification(req,documentResponse(req.method==='HEAD'?null:r.body,r,g.id));
    }
   }catch{/* Try the retained home service before the main fallback. */}
  }
  if(!attempted)return live.fetch(req,env,ctx);
  const headers=new Headers(req.headers);
  for(const key of flight)headers.delete(key);
  headers.set('accept','text/html');url.searchParams.delete('_rsc');
  return live.fetch(new Request(url,{method:req.method,headers,redirect:'manual'}),env,ctx);
 }};
}
export function createHomeRenderer(app){
 return {async fetch(req,env,ctx){
  const url=new URL(req.url),id=env.UGT_HOME_RENDERER_RELEASE,prefix=homePrefix(id);
  if(!prefix||!eligible(req,url))return unavailable(404);
  if(url.pathname.startsWith(prefix+'/_next/static/'))return asset(env.ASSETS,req,url.pathname.slice(prefix.length));
  if(url.pathname!=='/')return unavailable(404);
  try{
   const data=await homeProjection(env.LIVE_CATALOGUE);
   const r=await app.fetch(documentRequest(url),{...env,HOME_PROJECTION:data},ctx);
   if(!html(r))return unavailable();
   // Reject streamed errors and mismatched generations before committing any bytes.
   const body=await boundedText(r);
   if(!body.includes('data-home-release="'+id+'"')||!body.includes(prefix+'/_next/static/')||
      body.includes('id="__next_error__"')||!body.includes('</html>'))return unavailable();
   return documentResponse(req.method==='HEAD'?null:body,r,id);
  }catch{return unavailable()}
 }};
}

// Shared transport checks for immutable, credential-free document renderers.
export {eligible,asset,html,unavailable,flight};
