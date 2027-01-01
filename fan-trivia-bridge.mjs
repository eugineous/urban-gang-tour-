// Fan Trivia retired at the owner's request, 1 January 2027.
// Retain the old function name for deployed Worker imports and keep membership
// price validation / JS chunks. No read, write or deletion of old trivia data.
import {MEMBERSHIP_QUOTE} from './lib/membership-pricing.mjs';

const membershipAssets = '/_next/static/chunks/ugt-membership/';
const assetHeaders = {'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'};
const retiredHeaders = {'Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
const legacyStylePath='/_ugt/trivia-retirement.css';
// Preserve old React DOM (no hydration mismatch), including old owner-only
// anchor used as a menu marker, but do not expose the removed feature visually
// or through keyboard navigation. New source no longer contains these links.
const hiddenLinks='a[href="/play"],a[href^="/play?"],a[href^="/play/"],a[href="/trivia"],a[href^="/trivia?"],a[href^="/trivia/"],a[href="/admin/trivia"],a[href^="/admin/trivia?"],a[href^="/admin/trivia/"]';
const legacyStyle=hiddenLinks+',details:has('+hiddenLinks+'),.fan-trivia-invite{display:none!important}\n';
const assetNames=/^\/(?:fan-trivia(?:-invite)?\.(?:js|css)|live-trivia\.js)$/;
const retiredAPI=/^\/api\/(?:admin\/)?trivia(?:\/|$)/;
const retiredPublic=/^\/(?:play|trivia)(?:\/|$)/;
const retiredAdmin=/^\/admin\/trivia(?:\/|$)/;
const retiredAsset=/^\/_ugt\/trivia(?:\/|$)/;
const closed='<!doctype html><html lang="en-KE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page retired | Urban Gang Tour</title></head><body><main><h1>This page has closed.</h1><p>Explore what is happening on the tour.</p><p><a href="/events">Events &amp; tickets</a> · <a href="/gallery">Gallery</a> · <a href="/">Home</a></p></main></body></html>';
function normalizedPath(url){try{return decodeURIComponent(new URL(url).pathname)}catch{return new URL(url).pathname}}
export function isRetiredTriviaPath(path){return retiredPublic.test(path)||retiredAdmin.test(path)||retiredAPI.test(path)||retiredAsset.test(path)||assetNames.test(path);}
export function retiredTriviaResponse(request){
  const path=normalizedPath(request.url),head=request.method==='HEAD',read=head||request.method==='GET';
  if(path===legacyStylePath&&read)return new Response(head?null:legacyStyle,{headers:{...retiredHeaders,'Content-Type':'text/css; charset=utf-8'}});
  if(!isRetiredTriviaPath(path))return null;
  if(retiredAdmin.test(path)&&read)return new Response(null,{status:302,headers:{...retiredHeaders,Location:'/admin?workspace=social'}});
  const json=retiredAPI.test(path)||!read;
  if(json)return new Response(head?null:'{"error":"retired"}',{status:410,headers:{...retiredHeaders,'Content-Type':'application/json; charset=utf-8'}});
  if(retiredAsset.test(path)||assetNames.test(path))return new Response(null,{status:410,headers:retiredHeaders});
  return new Response(head?null:closed,{status:410,headers:{...retiredHeaders,'Content-Type':'text/html; charset=utf-8'}});
}

// Wrap the complete public boundary, after independent page renderers have
// been selected. Old cached assets may rehydrate an old link; the exact
// retirement stylesheet hides it without modifying unrelated links or markup.
export function withTriviaRetirement(worker){
  return {...worker,async fetch(request,env,ctx){
    const retired=retiredTriviaResponse(request);
    if(retired)return retired;
    const response=await worker.fetch(request,env,ctx);
    const url=new URL(request.url),path=url.pathname;
    if(request.method!=='GET'||response.status!==200||!response.headers.get('Content-Type')?.includes('text/html')||
       request.headers.has('RSC')||url.searchParams.has('_rsc')||typeof HTMLRewriter==='undefined'||
       !/^\/(?:$|explore\/?$|admin(?:\/|$)|experiences(?:\/|$))/.test(path))return response;
    const transformed=new HTMLRewriter().on('head',{element(head){head.append('<link rel="stylesheet" href="'+legacyStylePath+'">',{html:true})}}).transform(response);
    const rewrittenHeaders=new Headers(transformed.headers);
    for(const key of ['Content-Length','Content-Encoding','ETag','Last-Modified'])rewrittenHeaders.delete(key);
    return new Response(transformed.body,{status:transformed.status,statusText:transformed.statusText,headers:rewrittenHeaders});
  }};
}

export function serveFanTrivia(worker,assets,compiledAssets={}) {
  return {
    ...worker,
    async fetch(request,env,ctx) {
      const retired=retiredTriviaResponse(request);
      if(retired)return retired;
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;
      if (path === '/api/membership/checkout' && method === 'POST' && Object.keys(compiledAssets).length &&
          request.headers.get('X-UGT-Membership-Quote') !== MEMBERSHIP_QUOTE) {
        return Response.json({error:'membership_price_changed'},{status:409,headers:{'Cache-Control':'no-store'}});
      }
      if (method === 'GET' || method === 'HEAD') {
        const compiled = path.slice(membershipAssets.length);
        if (path.startsWith(membershipAssets) && Object.hasOwn(compiledAssets,compiled)) return new Response(method==='HEAD'?null:compiledAssets[compiled],
          {headers:{...assetHeaders,'Content-Type':'text/javascript; charset=utf-8'}});
      }
      return worker.fetch(request,env,ctx);
    },
  };
}
