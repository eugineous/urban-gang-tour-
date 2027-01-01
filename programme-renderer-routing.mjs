// Opt-in, release-pinned, two-generation static programme renderer.
import {programmeRendererPaths,retainedProgrammeRendererPaths} from './programme-renderer-paths.mjs';
// Main keeps its entire old asset inventory and all auth, APIs and operations.
const origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const programmePaths=new Set(programmeRendererPaths);
const retainedPaths=new Set(retainedProgrammeRendererPaths);
const allowedAssetStatus=new Set([200,206,304,416]);
const assetHeaders=['accept','range','if-none-match','if-modified-since','if-range'];
const flightHeaders=['rsc','next-router-state-tree','next-router-prefetch','next-router-segment-prefetch','next-url'];
export function programmeAssetPrefix(release){
  return typeof release==='string'&&/^[a-f0-9]{20}$/.test(release)?'/__ugt_r_'+release:null;
}
function publicRead(req,url){
  return ['GET','HEAD'].includes(req.method)&&origins.has(url.origin)&&
    !/%(?:2f|5c|2e|25)|\\/i.test(url.pathname);
}
function assetPath(url,prefix){return prefix&&url.pathname.startsWith(prefix+'/_next/static/');}
function cleanRequest(req,url,asset){
  const dest=new URL(url);
  dest.search='';
  const headers=new Headers(asset?undefined:{Accept:'text/html'});
  if(asset)for(const key of assetHeaders){const value=req.headers.get(key);if(value!==null)headers.set(key,value);}
  return new Request(dest,{method:req.method,headers,redirect:'manual'});
}
function responseHeaders(res){
  const headers=new Headers(res.headers);
  for(const key of ['set-cookie','clear-site-data','location'])headers.delete(key);
  return headers;
}
function unavailable(status=503){return new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
function isFlight(req,url){
  return url.searchParams.has('_rsc')||flightHeaders.some(key=>req.headers.has(key))||
    (req.headers.get('accept')||'').includes('text/x-component');
}
function documentFallback(live,req,url,env,ctx){
  // The fallback preserves the original main credentials and non-flight
  // parameters; unlike the service subrequest they never leave main.
  if(!isFlight(req,url))return live.fetch(req,env,ctx);
  const dest=new URL(url);dest.searchParams.delete('_rsc');
  const headers=new Headers(req.headers);
  for(const key of flightHeaders)headers.delete(key);
  headers.set('accept','text/html');
  return live.fetch(new Request(dest,{method:req.method,headers,redirect:'manual'}),env,ctx);
}
function assetResponse(req,res){
  if(!allowedAssetStatus.has(res.status)||res.headers.has('location'))return null;
  const headers=responseHeaders(res);
  // A renderer must never return HTML/RSC as an executable static asset.
  const type=headers.get('content-type')||'';
  if([200,206].includes(res.status)&&(!type||/text\/html|text\/x-component/i.test(type)))return null;
  return new Response(req.method==='HEAD'||res.status===304?null:res.body,{status:res.status,statusText:res.statusText,headers});
}
function programmeResponse(req,res,release){
  if(res.status!==200||!/^text\/html(?:;|$)/i.test(res.headers.get('content-type')||'')||
      res.headers.has('location')||res.headers.has('set-cookie')||
      res.headers.get('x-ugt-programme-renderer')!==release)return null;
  const headers=responseHeaders(res);
  headers.set('Cache-Control','no-store');
  headers.set('Cloudflare-CDN-Cache-Control','no-store');
  return new Response(req.method==='HEAD'?null:res.body,{status:200,headers});
}

// Existing generation's configuration is unchanged. Next generation has an
// independent binding, prefix and exact opt-in; no release prefix is reused.
// Retain both bindings and release IDs across promotion or rollback.
export function withProgrammeRenderer(live){
  return {...live,async fetch(req,env={},ctx){
    const url=new URL(req.url);
    if(!publicRead(req,url))return live.fetch(req,env,ctx);
    const release=env.UGT_PROGRAMME_RENDERER_RELEASE,prefix=programmeAssetPrefix(release);
    const nextRelease=env.UGT_PROGRAMME_RENDERER_NEXT_RELEASE;
    const candidatePrefix=programmeAssetPrefix(nextRelease);
    // Collision or invalid configuration cannot steal retained asset URLs.
    const nextPrefix=candidatePrefix&&candidatePrefix!==prefix?candidatePrefix:null;
    const generations=[
      {release,prefix,service:env.PROGRAMME_RENDERER,enabled:env.UGT_PROGRAMME_RENDERER_ENABLED==='true',paths:retainedPaths},
      {release:nextRelease,prefix:nextPrefix,service:env.PROGRAMME_RENDERER_NEXT,enabled:env.UGT_PROGRAMME_RENDERER_NEXT_ENABLED==='true',paths:programmePaths},
    ];
    // Assets are independent of HTML activation, including when rolled back.
    // Known namespace errors fail closed; unknown/legacy paths reach main.
    const assetGeneration=generations.find(g=>assetPath(url,g.prefix));
    if(assetGeneration){
      if(!assetGeneration.service)return unavailable();
      try{
        const res=await assetGeneration.service.fetch(cleanRequest(req,url,true));
        return assetResponse(req,res)||unavailable(res.status===404?404:503);
      }catch{return unavailable();}
    }
    let attempted=false;
    // New documents take priority only when explicitly active; if unready or
    // invalid, preserve prior programme documents then main as applicable.
    for(const g of generations.slice().reverse()){
      if(!g.prefix||!g.enabled||!g.paths.has(url.pathname))continue;
      attempted=true;
      if(!g.service)continue;
      try{
        const res=await g.service.fetch(cleanRequest(req,url,false));
        const accepted=programmeResponse(req,res,g.release);
        if(accepted)return accepted;
      }catch{}
    }
    return attempted?documentFallback(live,req,url,env,ctx):live.fetch(req,env,ctx);
  }};
}

// New private candidate Worker entry. The wrapper has no scheduled handler,
// database or API routing and requires no provider/session secrets.
export function createProgrammeRenderer(app){
  return {async fetch(req,env,ctx){
    const url=new URL(req.url),release=env.UGT_PROGRAMME_RENDERER_RELEASE,prefix=programmeAssetPrefix(release);
    if(!prefix||!publicRead(req,url))return unavailable(404);
    if(assetPath(url,prefix)){
      url.pathname=url.pathname.slice(prefix.length);
      if(!env.ASSETS)return unavailable();
      try{
        const res=await env.ASSETS.fetch(cleanRequest(req,url,true));
        return assetResponse(req,res)||unavailable(res.status===404?404:503);
      }catch{return unavailable();}
    }
    if(!programmePaths.has(url.pathname))return unavailable(404);
    try{
      const response=await app.fetch(cleanRequest(req,url,false),env,ctx);
      // Never convert a different Next generation or RSC result into HTML.
      if(response.status!==200||!/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||'')||
          response.headers.has('location')||response.headers.has('set-cookie'))return unavailable();
      const headers=responseHeaders(response);headers.set('x-ugt-programme-renderer',release);
      headers.set('Cache-Control','no-store');headers.set('Cloudflare-CDN-Cache-Control','no-store');
      return new Response(req.method==='HEAD'?null:response.body,{status:200,headers});
    }catch{return unavailable();}
  }};
}
