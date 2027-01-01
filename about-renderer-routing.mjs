import {eligible,html,unavailable,flight} from './home-renderer-routing.mjs';
import {boundedText} from './home-projection.mjs';
import {readAbout,validateAboutSnapshot} from './about-projection.mjs';
// Release coordinates are explicit and compiled by the exact artifact packaging step.
// A null or invalid configured release cannot intercept any traffic.
export const ABOUT_ENABLED=false;
export const ABOUT_RELEASE='0cfc4fa03a5eb919beb1';
const originSet=new Set(['https://urbangangtour.co.ke','https://www.urbangangtour.co.ke']);
const internal='/__ugt-about-render';
const prefixFor=id=>typeof id==='string'&&/^[a-f0-9]{20}$/.test(id)?'/_ugt_about_r'+id:null;
const safeOrigin=url=>originSet.has(url.origin)&&!url.username&&!url.password;
const credentials=req=>req.headers.has('cookie')||req.headers.has('authorization')||req.headers.has('proxy-authorization');
const payloadLimit=256*1024;
const cleanAssetPath=path=>{
 const plain=path.replace(/%5B/gi,'[').replace(/%5D/gi,']');
 return /^\/[a-zA-Z0-9_.@()/\[\]-]+$/.test(plain)&&!plain.includes('..')?plain.replace(/\[/g,'%5B').replace(/\]/g,'%5D'):null;
};
async function aboutAsset(service,req,path){
 const canonical=cleanAssetPath(path);if(!service||!canonical)return unavailable(404);
 const headers=new Headers();for(const k of ['range','if-range','if-none-match','if-modified-since'])if(req.headers.has(k))headers.set(k,req.headers.get(k));
 try{const r=await service.fetch(new Request(new URL(req.url).origin+canonical,{method:req.method,headers,redirect:'manual'}));
  if(![200,206,304,416].includes(r.status)||r.headers.has('location')||r.headers.has('set-cookie')||(r.ok&&(!r.headers.has('content-type')||/html|x-component/i.test(r.headers.get('content-type')))))return unavailable(r.status===404?404:503);
  const out=new Headers(r.headers);out.delete('clear-site-data');out.set('x-content-type-options','nosniff');if(r.ok)out.set('cache-control','public, max-age=31536000, immutable');
  return new Response(req.method==='HEAD'||r.status===304?null:r.body,{status:r.status,headers:out});
 }catch{return unavailable()}
}
function response(body,r,id,head){
 const h=new Headers(r.headers);for(const k of ['content-length','content-encoding','etag','x-nextjs-cache'])h.delete(k);
 h.set('cache-control','no-store, no-transform');h.set('cloudflare-cdn-cache-control','no-store');h.set('x-ugt-about-renderer',id);
 return new Response(head?null:body,{headers:h});
}
function fallback(live,req,env,ctx){
 const url=new URL(req.url),h=new Headers(req.headers);if(!url.searchParams.has('_rsc')&&!flight.some(k=>h.has(k))&&!(h.get('accept')||'').includes('text/x-component'))return live.fetch(req,env,ctx);
 url.searchParams.delete('_rsc');for(const k of flight)h.delete(k);h.set('accept','text/html');
 return live.fetch(new Request(url,{method:req.method,headers:h,redirect:'manual'}),env,ctx);
}
async function sealProjection(query,timeout){
 let timer;try{return await Promise.race([readAbout(query),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),timeout)})]);}finally{clearTimeout(timer)}
}
/** Inject the existing runtimeQuery(env) function; no additional database credentials. */
export function withAboutRenderer(live,queryForEnv,{enabled=ABOUT_ENABLED,id=ABOUT_RELEASE,timeout=4500}={}){
 const prefix=prefixFor(id);
 return {...live,async fetch(req,env={},ctx){
  const url=new URL(req.url);
  if(safeOrigin(url)&&url.pathname===internal)return unavailable(404);
  if(!eligible(req,url)||!prefix)return live.fetch(req,env,ctx);
  if(url.pathname.startsWith(prefix+'/_next/static/'))return aboutAsset(env.ABOUT_RENDERER,req,url.pathname);
  if(url.pathname!=='/about'||!enabled||!env.ABOUT_RENDERER||typeof queryForEnv!=='function'||req.headers.has('authorization')||req.headers.has('proxy-authorization'))return live.fetch(req,env,ctx);
  try{
   const projection=await sealProjection(queryForEnv(env),timeout);
   const body=JSON.stringify(projection);
   const r=await env.ABOUT_RENDERER.fetch(new Request(url.origin+internal,{method:'POST',headers:{'content-type':'application/json','accept':'text/html'},body,redirect:'manual',credentials:'omit'}));
   if(html(r)&&r.headers.get('x-ugt-about-renderer')===id){const rendered=await boundedText(r);if(rendered.includes('data-about-release="'+id+'"')&&rendered.includes(prefix+'/_next/static/')&&rendered.includes('</html>')&&!rendered.includes('id="__next_error__"'))return response(rendered,r,id,req.method==='HEAD');}
  }catch{/* Fail closed to canonical previous document. Unknown is not absence. */}
  return fallback(live,req,env,ctx);
 }};
}
/** Private worker only, never expose workers.dev or preview URLs. */
export function createAboutRenderer(app,{id=ABOUT_RELEASE}={}){
 const prefix=prefixFor(id);
 return {async fetch(req,env,ctx){
  const url=new URL(req.url);
  if(!prefix||!safeOrigin(url)||credentials(req)||url.search)return unavailable(404);
  if(['GET','HEAD'].includes(req.method)&&url.pathname.startsWith(prefix+'/_next/static/'))return aboutAsset(env.ASSETS,req,url.pathname.slice(prefix.length));
  if(req.method!=='POST'||url.pathname!==internal||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return unavailable(404);
  try{
   const body=await boundedText(req);if(new TextEncoder().encode(body).length>payloadLimit)return unavailable(413);
   const projection=validateAboutSnapshot(JSON.parse(body));
   const r=await app.fetch(new Request(url.origin+'/about',{headers:{Accept:'text/html'},redirect:'manual',credentials:'omit'}),{...env,ABOUT_PROJECTION:projection},ctx);
   if(!html(r))return unavailable();
   const rendered=await boundedText(r);
   if(!rendered.includes('data-about-release="'+id+'"')||!rendered.includes(prefix+'/_next/static/')||!rendered.includes('</html>')||rendered.includes('id="__next_error__"'))return unavailable();
   return response(rendered,r,id,false);
  }catch{return unavailable()}
 }};
}
