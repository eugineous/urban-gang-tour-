// Narrow viewport accessibility correction for exactly verified immutable
// renderer releases. Preserve the pinned renderer stylesheet bytes.
export const NARROW_HEADER_OVERLAY_ENABLED=false;
export const NARROW_HEADER_CSS_PATH='/_ugt/public-header-r20270102-1.css';
export const NARROW_HEADER_CSS='@media screen and (max-width:279px){.site-header .header-content{transition:none!important}}\n';
const gates=Object.freeze({
 '/events':['x-ugt-events-renderer','e6561ef02143d7ea5a72'],
 '/gallery':['x-ugt-gallery-renderer','1ecd4e33884a512fb0b3'],
 '/book':['x-ugt-booking-renderer','559a6e315948e51082c6'],
 '/about':['x-ugt-about-renderer','0cfc4fa03a5eb919beb1'],
 '/partnerships':['x-ugt-services-renderer','23fbf614bc045a3db2d5'],
 '/media':['x-ugt-services-renderer','23fbf614bc045a3db2d5'],
 '/magazine':['x-ugt-public-dynamic-renderer','9a8eae941ab0162efd29'],
 '/author/eugine-micah':['x-ugt-public-dynamic-renderer','9a8eae941ab0162efd29'],
 '/author/lucy-ogunde':['x-ugt-public-dynamic-renderer','9a8eae941ab0162efd29'],
});
const cssHeaders={'Content-Type':'text/css; charset=utf-8','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'};
export function withNarrowHeaderOverlay(worker,{enabled=NARROW_HEADER_OVERLAY_ENABLED}={}){
 return {...worker,async fetch(request,env,ctx){
   const url=new URL(request.url),path=url.pathname;
   if(path===NARROW_HEADER_CSS_PATH&&!url.search&&(request.method==='GET'||request.method==='HEAD'))return new Response(request.method==='HEAD'?null:NARROW_HEADER_CSS,{headers:cssHeaders});
   const response=await worker.fetch(request,env,ctx);
   if(!enabled||request.method!=='GET'||!Object.hasOwn(gates,path)||request.headers.has('Authorization')||
      request.headers.has('RSC')||url.searchParams.has('_rsc')||
      !(request.headers.get('Sec-Fetch-Dest')==='document'||request.headers.get('Accept')?.includes('text/html'))||
      response.status!==200||!/^text\/html(?:;|$)/i.test(response.headers.get('Content-Type')||'')||
      response.headers.has('Set-Cookie')||response.headers.has('Location')||
      response.headers.get(gates[path][0])!==gates[path][1]||typeof HTMLRewriter==='undefined')return response;
   // Same-origin CSS, no changes to CSP, permissions, cache policy, React
   // body markup, or pre-existing URLs. Link is inert above 279 CSS pixels.
   const transformed=new HTMLRewriter().on('head',{element(head){head.append('<link rel="stylesheet" href="'+NARROW_HEADER_CSS_PATH+'">',{html:true})}}).transform(response);
   const headers=new Headers(transformed.headers);
   for(const key of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(key);
   return new Response(transformed.body,{status:transformed.status,statusText:transformed.statusText,headers});
 }};
}
