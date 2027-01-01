// Opt-in, release-pinned, static programme renderer prototype.
// Main keeps its entire old asset inventory and all auth, APIs and operations.
const origins=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const programmePaths=new Set(['/experiences','/experiences/schools']);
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

// Independent helper. Do not wire into main until local/browser parity and
// new service binding are verified. Activation is default-disabled.
export function withProgrammeRenderer(live){
  return {...live,async fetch(req,env={},ctx){
    const url=new URL(req.url),release=env.UGT_PROGRAMME_RENDERER_RELEASE,prefix=programmeAssetPrefix(release);
    if(!publicRead(req,url)||!prefix)return live.fetch(req,env,ctx);
    // Keep candidate immutable assets reachable when HTML opt-in is disabled
    // for rollback; leave all old main/Shop/Front paths to the prior handler.
    const asset=assetPath(url,prefix);
    if(asset){
      if(!env.PROGRAMME_RENDERER)return unavailable();
      try{
        const res=await env.PROGRAMME_RENDERER.fetch(cleanRequest(req,url,true));
        return assetResponse(req,res)||unavailable(res.status===404?404:503);
      }catch{return unavailable();}
    }
    if(env.UGT_PROGRAMME_RENDERER_ENABLED!=='true'||!programmePaths.has(url.pathname))
      return live.fetch(req,env,ctx);
    if(!env.PROGRAMME_RENDERER)return documentFallback(live,req,url,env,ctx);
    try{
      const res=await env.PROGRAMME_RENDERER.fetch(cleanRequest(req,url,false));
      const accepted=programmeResponse(req,res,release);
      if(accepted)return accepted;
    }catch{}
    return documentFallback(live,req,url,env,ctx);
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
