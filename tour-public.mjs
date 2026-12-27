// This boundary is shared by the source Worker and the retained commerce build.
// Private records, customer documents, storefront inventory and staff APIs pass through.
import {runScheduledTick} from './scheduler.mjs';

const archives=/^\/(?:news|urban-news|blog|for-you|news-preferences|editorial-policy|ownership)(?:\/|$)|^\/(?:feed|news-sitemap)\.xml\/?$/;
const feeds=/^\/api\/site-data\/(?:news-[\w-]+|posts|breaking)(?:\/|$)/;
const expiry={'Cache-Control':'no-store, no-transform','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'};
const gone='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page retired | Urban Gang Tour</title><main style="max-width:38rem;margin:12vh auto;padding:1.5rem;font:18px/1.6 system-ui;color:#29162a"><a href="/" style="color:#980058">Urban Gang Tour</a><h1>This page has closed.</h1><p>Find a show or browse photographs and films from the tour.</p><a href="/events" style="color:#980058">Events &amp; tickets</a> · <a href="/gallery" style="color:#980058">Gallery</a></main></html>';
// Back off only on failed anonymous catalogue reads. Store a timestamp, never
// a response, price, customer record or pending request from another invocation.
const catalogues=new Map([
 ['/api/site-data/products',{error:'catalog_unavailable'}],
 ['/api/site-data/events',{ok:false,events:[],error:'events_unavailable'}]
]);
export function tourPublic(live,manifest,now=Date.now) {
 const retryAt=new Map();
 return {
  ...live,
  async fetch(request,env,ctx){
   const {pathname:path}=new URL(request.url);
   const head=request.method==='HEAD';
   if(!head&&request.method!=='GET')return live.fetch(request,env,ctx);
   if(path==='/manifest.json'&&manifest)return new Response(head?null:manifest,{headers:{'Content-Type':'application/manifest+json','Cache-Control':'no-cache'}});
   if(/^\/explore\/?$/.test(path))return new Response(null,{status:302,headers:{Location:'/',...expiry}});
   if(/^\/advertise\/?$/.test(path))return new Response(null,{status:302,headers:{Location:'/partnerships',...expiry}});
   if(feeds.test(path))return new Response(head?null:'{"error":"retired"}',{status:410,headers:{...expiry,'Content-Type':'application/json'}});
   if(archives.test(path))return new Response(head?null:gone,{status:410,headers:{...expiry,'Content-Type':'text/html; charset=utf-8'}});
   if(!head&&catalogues.has(path)&&!new URL(request.url).search&&!request.headers.has('Authorization')){
    const seconds=Math.ceil(((retryAt.get(path)||0)-now())/1000);
    if(seconds>0)return Response.json(catalogues.get(path),{status:503,headers:{...expiry,'Retry-After':String(seconds)}});
    const result=await live.fetch(request,env,ctx);
    if(result.status===503)retryAt.set(path,now()+15000);
    else if(result.ok)retryAt.delete(path);
    return result;
   }
   const response=await live.fetch(request,env,ctx);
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
       const p=new URL(loc).pathname;
       return archives.test(p)||['/advertise','/explore','/gallery/urban-news'].includes(p)?'':entry;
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
 };
}
