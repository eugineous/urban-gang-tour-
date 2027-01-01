import {eligible,html,unavailable,flight} from './home-renderer-routing.mjs';
import {boundedText} from './home-projection.mjs';
import {galleryProjection} from './gallery-projection.mjs';
// Immutable private release; one service binding, no credentials or new environment variables.
export const GALLERY_RELEASE='1c4b747d483e975d940a';
export const GALLERY_ENABLED=false;
export const GALLERY_PREFIX='/_ugt_gallery_r'+GALLERY_RELEASE;
// The retained main sitemap also lists dynamic events/products; only add verified
// archive detail URLs, never replace the whole sitemap or expose restricted albums.
const publicSlugs=['school-lari','school-gituamba','school-loreto','school-koinange','nairobi-choirs','infinix-kicc','machakos-campus','tecno-uon','tibs-campus','kips-campus-rave','uon-mr-miss-2022','school-maimahiu-boys','school-maimahiu-girls','school-ngeya-girls','school-st-augustine','hosts-commercial','tour-archive'];
async function gallerySitemap(r){if(r.status!==200||!r.body||r.headers.has('set-cookie'))return r;
 try{const original=await boundedText(r.clone());if(!/<\/urlset\s*>/i.test(original))return r;
  const safe=original.replace(/<url(?:\s[^>]*)?>[\s\S]*?<\/url>/gi,entry=>/\/gallery\/(?:school-gathirimu|school-mlolongo-mixed|urban-news)<\/loc>/i.test(entry)?'':entry);
  const missing=publicSlugs.filter(slug=>!safe.includes('/gallery/'+slug+'</loc>')).map(slug=>'<url><loc>https://urbangangtour.co.ke/gallery/'+slug+'</loc></url>').join('');
  const headers=new Headers(r.headers);for(const k of ['content-length','content-encoding','etag','last-modified'])headers.delete(k);
  return new Response(safe.replace(/<\/urlset\s*>/i,missing+'</urlset>'),{headers});
 }catch{return r}}
const allowed=new Set(['type','after','q','album','category']);
const documentPath=path=>path==='/gallery'||(/^\/gallery\/[a-z0-9_-]{1,86}$/.test(path)&&path!=='/gallery/urban-news');
// Validate only the decoded bracket representation, then forward the canonical
// encoded URL. Workerd redirects literal brackets to %5B/%5D; rejecting every
// other percent escape preserves the static path boundary and prevents traversal.
function galleryAssetPath(path){const plain=path.replace(/%5B/gi,'[').replace(/%5D/gi,']');if(!/^\/[a-zA-Z0-9_.@()/\[\]-]+$/.test(plain)||plain.includes('..'))return null;return plain.replace(/\[/g,'%5B').replace(/\]/g,'%5D');}
async function galleryAsset(service,req,path){
 const canonical=galleryAssetPath(path);if(!service||!canonical)return unavailable(404);
 const headers=new Headers();for(const k of ['range','if-range','if-none-match','if-modified-since'])if(req.headers.has(k))headers.set(k,req.headers.get(k));
 try{const r=await service.fetch(new Request(new URL(req.url).origin+canonical,{method:req.method,headers,redirect:'manual'}));
  if(![200,206,304,416].includes(r.status)||r.headers.has('location')||r.headers.has('set-cookie')||(r.ok&&(!r.headers.has('content-type')||/html|x-component/i.test(r.headers.get('content-type')))))return unavailable(r.status===404?404:503);
  const out=new Headers(r.headers);out.delete('clear-site-data');out.set('x-content-type-options','nosniff');if(r.ok)out.set('cache-control','public, max-age=31536000, immutable');return new Response(req.method==='HEAD'?null:r.body,{status:r.status,headers:out});
 }catch{return unavailable()}
}
function requestFor(url){const target=new URL(url.pathname,url.origin);if(url.pathname==='/gallery')for(const key of allowed){const value=url.searchParams.get(key);if(value!==null)target.searchParams.set(key,value.slice(0,key==='after'?32:100));}return new Request(target,{headers:{Accept:'text/html'},redirect:'manual',credentials:'omit'});}
function documentResponse(body,r,req){const headers=new Headers(r.headers);for(const k of ['content-length','content-encoding','etag','x-nextjs-cache'])headers.delete(k);headers.set('cache-control','no-store, no-transform');headers.set('cloudflare-cdn-cache-control','no-store');headers.set('x-ugt-gallery-renderer',GALLERY_RELEASE);return new Response(req.method==='HEAD'?null:body,{headers});}
export function withGalleryRenderer(live,enabled=GALLERY_ENABLED){return {...live,async fetch(req,env={},ctx){
 const url=new URL(req.url);if(!eligible(req,url))return live.fetch(req,env,ctx);
 if(url.pathname.startsWith(GALLERY_PREFIX+'/_next/static/'))return galleryAsset(env.GALLERY_RENDERER,req,url.pathname);
 if(enabled&&env.GALLERY_RENDERER&&req.method==='GET'&&url.pathname==='/sitemap.xml')return gallerySitemap(await live.fetch(req,env,ctx));
 if(!documentPath(url.pathname)||!enabled||!env.GALLERY_RENDERER)return live.fetch(req,env,ctx);
 try{const r=await env.GALLERY_RENDERER.fetch(requestFor(url));if(html(r)&&r.headers.get('x-ugt-gallery-renderer')===GALLERY_RELEASE){if(req.method==='HEAD')r.body?.cancel().catch(()=>{});return documentResponse(r.body,r,req);}}catch{/* Preserve retained document on renderer failure. */}
 const headers=new Headers(req.headers);for(const key of flight)headers.delete(key);headers.set('accept','text/html');url.searchParams.delete('_rsc');return live.fetch(new Request(url,{method:req.method,headers,redirect:'manual'}),env,ctx);
}};}
export function createGalleryRenderer(app){return {async fetch(req,env,ctx){
 const url=new URL(req.url);if(!eligible(req,url)||req.headers.has('cookie')||req.headers.has('authorization'))return unavailable(404);
 if(url.pathname.startsWith(GALLERY_PREFIX+'/_next/static/')&&!url.search)return galleryAsset(env.ASSETS,req,url.pathname.slice(GALLERY_PREFIX.length));
 if(!documentPath(url.pathname)||[...url.searchParams].some(([key,value])=>url.pathname!=='/gallery'||!allowed.has(key)||value.length>(key==='after'?32:100)))return unavailable(404);
 try{const projection=await galleryProjection(env.LIVE_CATALOGUE,url);const r=await app.fetch(requestFor(url),{...env,GALLERY_PROJECTION:projection},ctx);if(!html(r))return unavailable();const body=await boundedText(r);if(!body.includes('data-gallery-release="'+GALLERY_RELEASE+'"')||!body.includes(GALLERY_PREFIX+'/_next/static/')||body.includes('id="__next_error__"')||!body.includes('</html>'))return unavailable();return documentResponse(body,r,req);}catch{return unavailable()}
}};}
