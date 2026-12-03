import { canCachePublicPage, mustNotStoreResponse, publicFeedCacheSeconds } from './public-cache-policy.mjs';
import { sharedRateGuard } from './shared-rate-limit.mjs';
import { legacyCountryEdition, newsArchive, newsArchiveQuery } from './lib/shared/news-archive.ts';
import { newsEdition, parseNewsEdition } from './lib/shared/news-preferences.ts';

import {storePublicNewsSnapshot} from './news-snapshot.mjs';

const release = 'urban-live-news-v13';
const welcomeLanguages = ['en','sw','fr','zh-Hans','ru','es'];
const storyNotFound='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Story not available — Urban News</title><link rel="icon" href="/favicon.ico"><style>body{margin:0;background:#f4f4f4;color:#151515;font:18px/1.6 Arial,sans-serif}main{max-width:680px;margin:auto;padding:48px 24px}h1{line-height:1.2}a{color:inherit;display:inline-flex;align-items:center;min-height:44px;margin-right:24px}a:focus-visible{outline:3px solid currentColor;outline-offset:4px}</style></head><body><main id="main-content"><a href="/" aria-label="Urban Gang Tour home"><img src="/assets/ugt-logo.png" width="96" height="72" alt="Urban Gang Tour"></a><h1>This story isn’t available.</h1><p>It may be unpublished, moved or removed.</p><nav aria-label="Next steps"><a href="/news">Read Urban News</a><a href="/">Home</a></nav></main></body></html>';
const languageNotFound = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Language not available — Urban Gang Tour</title><link rel="icon" href="/favicon.ico"><style>body{margin:0;background:#f4f4f4;color:#151515;font:18px/1.6 Arial,sans-serif}main{max-width:680px;margin:auto;padding:48px 24px}img{object-fit:contain}h1{line-height:1.2}nav{display:flex;flex-wrap:wrap;gap:12px 24px}a{color:inherit;display:inline-flex;align-items:center;min-height:44px}a:focus-visible{outline:3px solid currentColor;outline-offset:4px}</style></head><body><main id="main-content"><a href="/" aria-label="Urban Gang Tour home"><img src="/assets/ugt-logo.png" width="96" height="72" alt="Urban Gang Tour"></a><h1>This language page isn’t available.</h1><p>Choose an available welcome page. Booking, checkout and legal pages are currently in English.</p><nav aria-label="Available languages"><a href="/welcome/en" lang="en">English</a><a href="/welcome/sw" lang="sw">Kiswahili</a><a href="/welcome/fr" lang="fr">Français</a><a href="/welcome/zh-Hans" lang="zh-Hans">简体中文</a><a href="/welcome/ru" lang="ru">Русский</a><a href="/welcome/es" lang="es">Español</a></nav><p><a href="/contact-us">Contact the team</a></p></main></body></html>`;

// Keep the edge runtime independently testable without generated Next bundles.
export function createWorker(app) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      // A first plain-HTTP visit has not learned HSTS yet. Upgrade browser
      // navigation before rendering secure-context features or touching cache.
      // Keep the host: moving www sessions/OAuth state to apex is not harmless.
      // API requests and mutations retain their existing origin/auth semantics.
      if (url.protocol === 'http:' && ['GET','HEAD'].includes(request.method) &&
          ['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname) &&
          url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
        url.protocol = 'https:';
        url.port = '';
        return new Response(null,{status:308,headers:{
          Location:url.href,'Cache-Control':'no-store',
          'Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release,
        }});
      }
      const limited = await sharedRateGuard(request, env);
      if (limited) {
        const headers = new Headers(limited.headers);
        headers.set('X-UGT-Release',release);
        headers.set('Cloudflare-CDN-Cache-Control','no-store');
        headers.set('X-Content-Type-Options','nosniff');
        return new Response(limited.body,{status:limited.status,headers});
      }
      // The owner-retired p1–p14 namespace needs an actual HTTP withdrawal,
      // not Next's streamed 200 not-found shell. Reuse the same public active
      // catalogue; never infer absence from a failed read or hardcode retirement.
      // Its bounded 60s cache can briefly lag both retirement and restoration.
      let withdrawnLegacyProduct=false;
      const legacyProduct=/^\/shop\/(p(?:[1-9]|1[0-4]))\/?$/.exec(url.pathname);
      if(legacyProduct&&['GET','HEAD'].includes(request.method)){
        let unavailable=false;
        try{
          const headers=new Headers(request.headers);headers.set('Accept','application/json');
          for(const key of ['RSC','Next-Router-State-Tree','Next-Router-Prefetch','Next-Url'])headers.delete(key);
          const feed=await app.fetch(new Request(new URL('/api/site-data/products',url),{headers}),env,ctx);
          if(!feed.ok)unavailable=true;
          else{
            const data=await feed.json();
            if(data.ok!==true||!Array.isArray(data.products)||!data.products.every(product=>product&&typeof product==='object'&&!Array.isArray(product)&&typeof product.id==='string'&&product.id.length>0))unavailable=true;
            else withdrawnLegacyProduct=!data.products.some(product=>product?.id===legacyProduct[1]);
          }
        }catch{unavailable=true}
        if(unavailable)return new Response(request.method==='HEAD'?null:'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shop temporarily unavailable — Urban Gang Tour</title></head><body><main><h1>Please try again shortly.</h1><p>We couldn’t check this product right now.</p><a href="/shop">Back to the shop</a></main></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release,'X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Retry-After':'5','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
      }
      // The archive shares the page's normalized query, filters, chronology
      // and deduplication. Check later windows before Next can stream a 200.
      // A failed public feed is temporary unavailability, never proof of 404.
      if (['GET','HEAD'].includes(request.method) && /^\/(?:blog(?:\/|$)|urban-news\/?$)/.test(url.pathname)) {
        const destination=new URL(url);
        destination.pathname=url.pathname.replace(/^\/(?:blog|urban-news)(?=\/|$)/,'/news');
        return Response.redirect(destination.href,308);
      }
      // Urban News has three editions: Kenya (/news), East Africa and Global.
      const archivePath=/^\/news(?:\/(east-africa|global))?\/?$/.exec(url.pathname);
      const newsMode=env.URBAN_NEWS_ENABLED==='true';
      if(archivePath&&(newsMode||!archivePath[1])&&['GET','HEAD'].includes(request.method)){
        const params=Object.fromEntries([...new Set(url.searchParams.keys())].map(key=>{
          const values=url.searchParams.getAll(key);return [key,values.length===1?values[0]:values];
        }));
        const pathEdition=parseNewsEdition(archivePath[1]??'kenya')??'ke';
        const newsOptions=newsMode?{newsMode,edition:pathEdition}:{newsMode};
        const query=newsArchiveQuery(params,newsOptions);
        // Old /news?country=XX links (and a stray ?country on an edition) 308 to
        // the edition that country belongs to, keeping every other parameter.
        // This must happen here: behind the root loading boundary Next can only
        // answer a streamed 200 with a meta refresh.
        if(newsMode&&params.country!==undefined){
          const raw=Array.isArray(params.country)?params.country[0]??'':params.country;
          const destination=new URL(url);destination.searchParams.delete('country');
          destination.pathname=newsEdition(legacyCountryEdition(raw)??pathEdition).path;
          return new Response(null,{status:308,headers:{Location:destination.href,'Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release}});
        }
        if(query.page>1){
          let unavailable=false,missing=false;
          try{
            const headers=new Headers(request.headers);headers.set('Accept','application/json');
            for(const key of ['RSC','Next-Router-State-Tree','Next-Router-Prefetch','Next-Url'])headers.delete(key);
            const endpoint=new URL(newsOptions.newsMode?'/api/site-data/news-desk':'/api/site-data/posts',url);
            if(newsOptions.newsMode){
              endpoint.search=url.search;endpoint.searchParams.delete('country');endpoint.searchParams.delete('edition');
              if(pathEdition!=='ke')endpoint.searchParams.set('edition',newsEdition(pathEdition).slug);
            }
            const feed=await app.fetch(new Request(endpoint,{headers}),env,ctx);
            if(!feed.ok)unavailable=true;
            else{
              const data=await feed.json();
              if(newsOptions.newsMode){
                if(!Number.isSafeInteger(data.pageCount)||data.pageCount<1)unavailable=true;
                else missing=query.page>data.pageCount;
              }else if(data.ok!==true||!Array.isArray(data.posts)||!data.posts.every(post=>post&&typeof post==='object'&&!Array.isArray(post)&&typeof post.id==='string'&&post.id&&typeof post.headline==='string'))unavailable=true;
              else missing=query.page>newsArchive(data.posts,query,newsOptions).pageCount;
            }
          }catch{unavailable=true}
          if(unavailable||missing){
            const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release,'X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
            const title=unavailable?'Urban News temporarily unavailable':'Story archive page not available';
            const message=unavailable?'Please try again shortly.':'This archive page has no published stories.';
            const body=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} — Urban News</title></head><body><main><h1>${title}</h1><p>${message}</p><a href="/news">Back to Urban News</a></main></body></html>`;
            return new Response(request.method==='HEAD'?null:body,{status:unavailable?503:404,headers:{...headers,...(unavailable?{'Retry-After':'5'}:{})}});
          }
        }
      }
      // Root loading boundaries can turn Next notFound() into an HTTP 200
      // stream, even when metadata throws. Check the SAME public feed before
      // starting a leaf response. No private preview/auth bypass is introduced.
      const story=/^\/news\/([^/]+)\/?$/.exec(url.pathname);
      // In news mode /news/east-africa and /news/global are edition fronts, not stories.
      if(story&&!(newsMode&&archivePath)&&['GET','HEAD'].includes(request.method)){
        let available=false,unavailable=false,slug=null;
        // Malformed percent-encoding is a bad link (404), not a feed outage.
        try{slug=decodeURIComponent(story[1])}catch{slug=null}
        try{
          if(slug!==null&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)&&slug.length<=240){
            const headers=new Headers(request.headers);headers.set('Accept','application/json');
            for(const key of ['RSC','Next-Router-State-Tree','Next-Router-Prefetch','Next-Url'])headers.delete(key);
            const feed=await app.fetch(new Request(new URL('/api/site-data/posts',url),{headers}),env,ctx);
            if(!feed.ok)unavailable=true;
            else{const data=await feed.json();if(data.ok!==true||!Array.isArray(data.posts))unavailable=true;else available=data.posts.some(post=>post.id===slug)}
          }
        }catch{unavailable=true}
        if(!available){
          const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release,'X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
          if(unavailable)return new Response(request.method==='HEAD'?null:'<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Urban News temporarily unavailable</title><main><h1>Please try again shortly.</h1><p>We couldn’t check this story right now.</p><a href="/news">Back to Urban News</a></main></html>',{status:503,headers:{...headers,'Retry-After':'5'}});
          return new Response(request.method==='HEAD'?null:storyNotFound,{status:404,headers});
        }
      }
      // Git-lane briefs (/news/brief/<day>/<24-hex id>): a malformed path is a
      // 404 without a Next render. Well-formed paths render as before; an
      // existence lookup waits for /api/site-data/news-brief to exist (it would
      // otherwise cost a second Next render per view). The photo subroute
      // (/photo/<width>) is longer and passes through untouched.
      const briefPage=/^\/news\/brief(?:\/[^/]*){0,2}\/?$/.test(url.pathname);
      if(briefPage&&['GET','HEAD'].includes(request.method)&&!/^\/news\/brief\/20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\/[a-f0-9]{24}\/?$/.test(url.pathname)){
        const headers={'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release,'X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
        return new Response(request.method==='HEAD'?null:storyNotFound,{status:404,headers});
      }
      // A finite public namespace, checked before Next starts a streaming
      // response. dynamicParams=false makes valid prerendered locales 404 in
      // the production OpenNext adapter; do not use it as this boundary.
      if (url.pathname === '/welcome' || url.pathname === '/welcome/') return new Response(null,{status:308,headers:{Location:new URL('/welcome/en',url).href,'X-UGT-Release':release,'Cache-Control':'no-store'}});
      if (url.pathname.startsWith('/welcome/') && !welcomeLanguages.includes(url.pathname.slice(9).replace(/\/$/,''))) return new Response(languageNotFound,{status:404,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Cloudflare-CDN-Cache-Control':'no-store','X-UGT-Release':release,'X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
      if (/^\/(?:_design-pages|_design\/_next|fonts\/v25-)(?:\/|$)/.test(url.pathname) || url.pathname.startsWith('/fonts/v25-')) return new Response('Not found', {status:404,headers:{'X-Robots-Tag':'noindex'}});
      if (url.pathname === '/v25-template' || url.pathname === '/v25-template.html') return Response.redirect(new URL('/',url).href,301);
      // Public HTML pages (60s) and public XML feeds such as /news-sitemap.xml
      // (publicFeedCacheSeconds, 300s) are served from caches.default. The
      // release label is part of the key, so a deploy starts a fresh cache.
      const feedSeconds = publicFeedCacheSeconds(request);
      const cacheable = canCachePublicPage(request) || feedSeconds > 0;
      const cacheUrl = new URL(url);
      cacheUrl.searchParams.set('__ugt_release', release);
      const cacheKey = new Request(cacheUrl.toString(), {method:'GET'});
      if (cacheable) {
        try { const hit = await caches.default.match(cacheKey); if (hit) return hit; }
        catch (error) { console.error('[public-cache-read]',error); }
      }
      const response = await app.fetch(request,env,ctx);
      const headers = new Headers(response.headers);
      const status=withdrawnLegacyProduct&&response.status===200?404:response.status;
      if(withdrawnLegacyProduct)headers.set('X-Robots-Tag','noindex');
      if (mustNotStoreResponse(request, response) || request.headers.get('RSC') === '1' || ['/sw.js','/release-client.js','/manifest.json'].includes(url.pathname) || (headers.get('content-type') || '').includes('text/html')) {
        headers.set('Cache-Control','no-store');
        headers.set('Cloudflare-CDN-Cache-Control','no-store');
      }
      headers.set('X-UGT-Release',release);
      const contentType = headers.get('content-type') || '';
      const safeToStore = cacheable && status === 200 && !headers.has('Set-Cookie') &&
        (feedSeconds > 0 ? /^application\/xml\b/.test(contentType) : contentType.includes('text/html'));
      if (safeToStore) {
        const seconds = feedSeconds > 0 ? feedSeconds : 60;
        headers.set('Cache-Control',`public, max-age=0, s-maxage=${seconds}, must-revalidate`);
        headers.set('Cloudflare-CDN-Cache-Control',`public, max-age=${seconds}`);
      }
      const result = new Response(response.body,{status,statusText:status===response.status?response.statusText:undefined,headers});
      if (safeToStore) {
        try { ctx.waitUntil(caches.default.put(cacheKey,result.clone()).catch(error=>console.error('[public-cache-write]',error))); }
        catch (error) { console.error('[public-cache-write]',error); }
      }
      return result;
    },
    async scheduled(_controller,env) {
      // Preserve the existing authenticated self-service cron jobs and bindings.
      const mirror=()=>env.URBAN_NEWS_ENABLED==='true'&&env.UGT_MEDIA
        ? storePublicNewsSnapshot(env.UGT_MEDIA).catch(error=>console.warn('[scheduled-job] public-news-snapshot unavailable',error instanceof Error?error.message:String(error)))
        : Promise.resolve();
      if (!env.UGT_CRON_SECRET || !env.WORKER_SELF_REFERENCE) return mirror();
      // urban-news is scheduled only by .github/workflows/urban-news-publisher.yml (one scheduler, one place to read its counts).
      const jobs=['payment-reconcile','ticket-sweeper','editorial','email-delivery','content-announcements'];
      let failed=false;
      async function dispatch(job){
        try {
          const response=await env.WORKER_SELF_REFERENCE.fetch(new Request('https://urbangangtour.co.ke/api/internal/cron/'+job,{
            method:'POST',headers:{'x-ugt-cron':env.UGT_CRON_SECRET},
          }));
          // Drain the small job result before reusing this connection slot.
          await response.arrayBuffer();
          if(!response.ok){failed=true;console.warn('[scheduled-job]',job,'http_failure',response.status);}
        }catch{
          failed=true;console.warn('[scheduled-job]',job,'transport_failure');
        }
      }
      // Each self-binding also needs downstream connections. Keep room for those
      // requests and finish every job before notifying the scheduler of a failure.
      for(let i=0;i<jobs.length;i+=2){
        await Promise.all(jobs.slice(i,i+2).map(dispatch));
      }
      await mirror();
      if(failed)throw new Error('scheduled_job_failed');
    },
  };
}
