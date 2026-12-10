import {fanTriviaApi} from './lib/fan-trivia/http.mjs';
import {triviaAdminPage,triviaPage} from './lib/fan-trivia/page.mjs';
import {MEMBERSHIP_QUOTE} from './lib/membership-pricing.mjs';

const prefix = '/_ugt/trivia/';
const membershipAssets = '/_next/static/chunks/ugt-membership/';
const resources = new Map([['fan-trivia.js','text/javascript'],['live-trivia.js','text/javascript'],['fan-trivia-invite.js','text/javascript'],['fan-trivia.css','text/css']]);
const assetHeaders = {'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'};
const optIn = '<link rel="stylesheet" href="/_ugt/trivia/fan-trivia.css?v=4"><script defer src="/_ugt/trivia/fan-trivia-invite.js?v=4"></script>';

export function serveFanTrivia(worker,assets,compiledAssets={}) {
  return {
    ...worker,
    async fetch(request,env,ctx) {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method;
      const canEdit = async source => {
        const cookie = source.headers.get('cookie');
        if (!cookie) return false;
        const response = await worker.fetch(new Request(new URL('/api/admin/me',source.url),{headers:{cookie,accept:'application/json'}}),env,ctx);
        if (!response.ok) return false;
        const staff = await response.json().catch(()=>null);
        return staff?.ok === true && staff.scope === 'super_admin';
      };
      if (['/trivia','/play'].includes(path) && method==='GET') return triviaPage(url.searchParams.has('live'));
      if (path === '/admin/trivia' && method==='GET') return triviaAdminPage(await canEdit(request).catch(()=>false));
      if (path.startsWith('/api/trivia/') || path==='/api/trivia' || (path==='/api/admin/trivia'||path.startsWith('/api/admin/trivia/'))) return fanTriviaApi(request,env,canEdit);
      if (path === '/api/membership/checkout' && method === 'POST' && Object.keys(compiledAssets).length &&
          request.headers.get('X-UGT-Membership-Quote') !== MEMBERSHIP_QUOTE) {
        return Response.json({error:'membership_price_changed'},{status:409,headers:{'Cache-Control':'no-store'}});
      }
      if (method === 'GET' || method === 'HEAD') {
        const resource = path.slice(prefix.length);
        if (path.startsWith(prefix) && resources.has(resource)) return new Response(method==='HEAD'?null:await assets(resource,request,env),
          {headers:{...assetHeaders,'Content-Type':resources.get(resource)+'; charset=utf-8'}});
        const compiled = path.slice(membershipAssets.length);
        if (path.startsWith(membershipAssets) && Object.hasOwn(compiledAssets,compiled)) return new Response(method==='HEAD'?null:compiledAssets[compiled],
          {headers:{...assetHeaders,'Content-Type':'text/javascript; charset=utf-8'}});
      }
      const response = await worker.fetch(request,env,ctx);
      if (method!=='GET' || path!=='/' || response.status!==200 || request.headers.has('RSC') ||
          url.searchParams.has('_rsc') || !response.headers.get('Content-Type')?.includes('text/html')) return response;
      const transformed = new HTMLRewriter().on('head',{element(head){head.append(optIn,{html:true});}}).transform(response);
      const rewrittenHeaders = new Headers(transformed.headers);
      rewrittenHeaders.delete('Content-Length');
      return new Response(transformed.body,{status:response.status,headers:rewrittenHeaders});
    },
  };
}
