// The installed app reads the version from the same Worker that serves its HTML.
export const INSTALLED_RELEASE = 'ugt-installed-app-20261226-4';
export const RELEASE_URL = '/_ugt/app-release';
const ASSET_PREFIX = '/_ugt/installed-app/';
const entry = 'installed-app-entry.js';
const navigation = 'installed-app-navigation.js';
const styles = 'installed-app.css';
// Historical promotional posters only. Never derive a storage key from a request.
const posters = Object.freeze({
  '/events/archive/unifest': 'admin-events/0bab0a0d0f844cc69190bb75f6b9057e5dae8c5f1f5d6844bb1af8b3e0a6af79/0b2389be-754b-488d-a250-68c02f1f98c4.jpg',
  '/events/archive/satuk': 'admin-events/147ea5a88a60581abe39d5a5d17d5357a9e94a5ad5871c28ee699646c1e2ebc9/287b48a7-9505-48a3-ae50-a229c5d9fd06.jpg',
  '/events/archive/moi': 'admin-events/2860d308f5bae4a63a08b4e64dcaa4cc143e6c2cd62587dadf1cfd0adda20b26/34760648-fd0d-40d5-81f4-565d38cd431d.jpg',
  '/events/archive/freshers': 'admin-events/552fcf59eadd24b5aac0beaced39e37e952e4945d665f210ab42216ebf1020ca/d8172448-6b11-40dd-929c-1aaa0b43d4e3.webp',
  '/events/archive/cultural-day': 'admin-events/89dd85e300eb1ce9d51b91577cc3f02a6f59005c9c5caf50ed82200b60c024d5/26cc1bc0-e55d-4cd1-b4fb-73b4a56c6c85.webp',
  '/events/archive/air-travel': 'admin-events/8ef1fd765a955dd87b29e55ab80cd456680b58fcd4cb44b085a00f9557df8073/c5c6ff32-59d2-4534-bbf8-ecfb9f1caf00.webp',
});
const noStore = {'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const assetTypes = {'/sw.js':'text/javascript; charset=utf-8','/release-client.js':'text/javascript; charset=utf-8',[entry]:'text/javascript; charset=utf-8',[navigation]:'text/javascript; charset=utf-8',[styles]:'text/css; charset=utf-8'};
// The normal app bootstrap is deferred. Record script failures reported before it runs.
// This parser-time observer is outside React's tree. Remove only its own
// element before hydration so it cannot shift the layout's inline scripts.
const startupWatch = `<script>(()=>{document.currentScript?.remove();if(navigator.standalone!==true&&!matchMedia('(display-mode: standalone)').matches)return;document.addEventListener('error',event=>{const script=event.target;if(!(script instanceof HTMLScriptElement))return;const source=new URL(script.src,location.href);if(source.origin!==location.origin||!/^\\/_next\\/static\\/chunks\\/(?:webpack-|main-app-|app\\/(?:layout|page|error)-)/.test(source.pathname))return;window.__ugtStartupChunkFailed=true;window.dispatchEvent(new Event('ugt-startup-chunk-failed'));},true)})();</script>`;
const header = '<meta name="ugt-app-release" content="'+INSTALLED_RELEASE+'">'+
  '<link rel="stylesheet" href="'+ASSET_PREFIX+styles+'?v='+INSTALLED_RELEASE+'">'+
  '<script defer src="'+ASSET_PREFIX+entry+'?v='+INSTALLED_RELEASE+'"></script>'+
  '<script defer src="'+ASSET_PREFIX+navigation+'?v='+INSTALLED_RELEASE+'"></script>';

function textResponse(body,type,head) {
  return new Response(head?null:body,{headers:{...noStore,'Content-Type':type,'X-UGT-App-Release':INSTALLED_RELEASE}});
}

/**
 * Preserve the active Worker and its bindings. Only app-runtime resources
 * and full HTML documents pass through this wrapper.
 */
// X runs only inside an opaque sandbox, never in the shop or account
// document. The feed asks for an explicit click before loading this endpoint.
function timeline(head){
  const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Urban Gang Tour on X</title>
  <body style="margin:0"><iframe title="Posts by @urban_newsgang" referrerpolicy="no-referrer" style="width:100%;height:100vh;border:0;display:block" src="https://syndication.twitter.com/srv/timeline-profile/screen-name/urban_newsgang?dnt=true&amp;lang=en&amp;showReplies=false&amp;transparent=true"></iframe></body></html>`;
  return new Response(head?null:html,{headers:{...noStore,'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; base-uri 'none'; frame-ancestors 'self'; style-src 'unsafe-inline'; frame-src https://syndication.twitter.com"}});
}

export function installAppBridge(worker, assets) {
  return {
    ...worker,
    async fetch(request,env,ctx) {
      const url=new URL(request.url);
      const read=request.method==='GET'||request.method==='HEAD';
      const head=request.method==='HEAD';
      const path=url.pathname;
      if(read && Object.hasOwn(posters,path)){
        const key=posters[path];
        const bytes=await env.UGT_MEDIA.get(key,'arrayBuffer');
        if(!bytes)return new Response(null,{status:404,headers:noStore});
        return new Response(head?null:bytes,{headers:{
          'Content-Type':key.endsWith('.webp')?'image/webp':'image/jpeg',
          'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'
        }});
      }
      if(read&&path==='/_ugt/social/timeline')return timeline(head);
      if(read&&path===RELEASE_URL)return textResponse(JSON.stringify({release:INSTALLED_RELEASE}),'application/json; charset=utf-8',head);
      const assetName=path.startsWith(ASSET_PREFIX)?path.slice(ASSET_PREFIX.length):path;
      if(read&&Object.hasOwn(assetTypes,assetName))return textResponse(await assets(assetName,request,env),assetTypes[assetName],head);
      const accept=request.headers.get('Accept')||'';
      const documentRequest=read&&!head&&!request.headers.has('RSC')&&!url.searchParams.has('_rsc')&&
        (request.headers.get('Sec-Fetch-Dest')==='document'||accept.includes('text/html'));
      const response=await worker.fetch(request,env,ctx);
      // Only confirmed public historical slugs have a recovery destination.
      // Never redirect POST, a protected route, a withdrawn event or a sale.
      if(read && response.status>=500 && response.status<=504 &&
         /^\/events\/(mr-miss-uon-2026|mku-end-of-year-bash-2026|satuk-award-gala-2026-technical-university-of-kenya|unifest-2026-university-of-nairobi|moi-mr-miss-culture-gala-2026|mr-miss-air-travel-2026|freshers-bash-color-blast)\/?$/.test(path) &&
         !request.headers.has('RSC') && !url.searchParams.has('_rsc')){
        await response.body?.cancel().catch(()=>{});
        return new Response(null,{status:302,headers:{...noStore,
          Location:'/events?period=past#'+path.split('/')[2]}});
      }
      // Older public renderers still emit links to retired pages. Keep the
      // React tree intact while removing link targets before first paint.
      const cleanShell=read&&!head&&!request.headers.has('RSC')&&!url.searchParams.has('_rsc')&&
        /^\/(?:events|gallery|shop|cart|checkout|my-tickets|about|book|faq|search|partnerships|experiences|vendors|international|accessibility|author|partners|privacy-policy|terms|refund-policy|ticket-terms|corrections|affiliates|cookie-policy|membership|ticketing|app|welcome)(?:\/|$)/.test(path);
      if((!documentRequest&&!cleanShell)||![200,500].includes(response.status)||!(response.headers.get('Content-Type')||'').includes('text/html'))return response;
      const launch=/^\/(?:app\/?)?$/.test(path);
      const rewrite=new HTMLRewriter();
      if(documentRequest)rewrite.on('head',{element(el){
        if(launch)el.prepend(startupWatch,{html:true});
        el.append(header,{html:true});
      }});
      if(cleanShell){
        // Keep each host's biography, credited work and photographs. The
        // retired list must not advertise archived stories to search engines.
        if(path.startsWith('/author/')){
          rewrite.on('section[data-author-stories]',{element(el){
            el.setAttribute('hidden','');
            el.setAttribute('inert','');
            el.setAttribute('style','display:none!important');
          }}).on('section[data-author-stories] script[type="application/ld+json"]',{element(el){
            el.setAttribute('type','application/json');
          }});
        }
        rewrite.on('a[href^="/"]',{element(el){
          const href=el.getAttribute('href');
          if(!/^\/(?:news|urban-news|blog|for-you|news-preferences|editorial-policy|ownership)(?:[/?#]|$)/.test(href))return;
          el.removeAttribute('href');
          el.setAttribute('hidden','');
          el.setAttribute('inert','');
        }}).on('[aria-label="Urban News preview"]',{element(el){el.setAttribute('hidden','')}});
      }
      const result=rewrite.transform(response);
      const headers=new Headers(result.headers);
      headers.delete('Content-Length');
      if(cleanShell)headers.delete('ETag');
      if(cleanShell)headers.delete('Last-Modified');
      headers.set('X-UGT-App-Release',INSTALLED_RELEASE);
      return new Response(result.body,{status:result.status,statusText:result.statusText,headers});
    },
  };
}
