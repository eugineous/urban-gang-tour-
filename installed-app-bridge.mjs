// The installed app reads the version from the same Worker that serves its HTML.
export const INSTALLED_RELEASE = 'ugt-installed-app-20261222-2';
export const RELEASE_URL = '/_ugt/app-release';
const ASSET_PREFIX = '/_ugt/installed-app/';
const entry = 'installed-app-entry.js';
const navigation = 'installed-app-navigation.js';
const styles = 'installed-app.css';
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
         /^\/events\/(mr-miss-uon-2026|mku-end-of-year-bash-2026)\/?$/.test(path) &&
         !request.headers.has('RSC') && !url.searchParams.has('_rsc')){
        await response.body?.cancel().catch(()=>{});
        return new Response(null,{status:302,headers:{...noStore,
          Location:'/events?period=past#'+path.split('/')[2]}});
      }
      if(!documentRequest||![200,500].includes(response.status)||!(response.headers.get('Content-Type')||'').includes('text/html'))return response;
      const launch=/^\/(?:app\/?)?$/.test(path);
      const result=new HTMLRewriter().on('head',{element(el){
        if(launch)el.prepend(startupWatch,{html:true});
        el.append(header,{html:true});
      }}).transform(response);
      const headers=new Headers(result.headers);
      headers.delete('Content-Length');
      headers.set('X-UGT-App-Release',INSTALLED_RELEASE);
      return new Response(result.body,{status:result.status,statusText:result.statusText,headers});
    },
  };
}
