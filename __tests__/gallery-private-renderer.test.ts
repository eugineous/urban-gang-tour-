import {expect,it,vi} from 'vitest';
import {createGalleryRenderer,withGalleryRenderer,GALLERY_PREFIX,GALLERY_RELEASE} from '../gallery-renderer-routing.mjs';
const origin='https://urbangangtour.co.ke';
const document=()=>new Response('<html><head></head><body><div data-gallery-release="'+GALLERY_RELEASE+'"></div><script src="'+GALLERY_PREFIX+'/_next/static/a.js"></script></body></html>',{headers:{'Content-Type':'text/html'}});
it('uses public, bounded cookie-free live projection, no fake emptiness',async()=>{
 expect(GALLERY_RELEASE).toMatch(/^[a-f0-9]{20}$/);
 const source={fetch:vi.fn(async(req:Request)=>{expect(req.method).toBe('GET');expect(req.headers.has('cookie')).toBe(false);expect(req.headers.has('authorization')).toBe(false);return req.url.includes('/api/instagram-library')?new Response(null,{status:503}):Response.json({ok:true,verified:true,photos:[{id:'7',url:'/media/gallery/fixture.webp',caption:'Fixture',category:'School',altText:'Fixture',private_notes:'not public'}],next:null});})};
 const app={fetch:vi.fn(async (_r:Request,env:any)=>{expect(env.GALLERY_PROJECTION.photos.photos[0]).toEqual({id:'7',url:'/media/gallery/fixture.webp',caption:'Fixture',category:'School',altText:'Fixture'});return document();})};
 const worker=createGalleryRenderer(app);const r=await worker.fetch(new Request(origin+'/gallery?type=photos'),{LIVE_CATALOGUE:source},{});expect(r.status).toBe(200);expect(r.headers.get('x-ugt-gallery-renderer')).toBe(GALLERY_RELEASE);
 expect(source.fetch).toHaveBeenCalledTimes(2);
 const offline=createGalleryRenderer({fetch:async(_r:Request,env:any)=>{expect(env.GALLERY_PROJECTION.photos).toBeNull();return document()}});
 expect((await offline.fetch(new Request(origin+'/gallery'),{LIVE_CATALOGUE:{fetch:async()=>Response.json({ok:true,photos:[],next:null})}},{})).status).toBe(200);
});
it('routes document GET/HEAD only, leaves engagement/API/private/retired paths and old assets at main; stage retains pinned assets',async()=>{
 const live={fetch:vi.fn(async()=>new Response('retained'))};const service={fetch:vi.fn(async(req:Request)=>{expect(req.headers.has('authorization')).toBe(false);expect(req.headers.has('cookie')).toBe(false);return req.url.includes('/_next/static/')?new Response('bytes',{headers:{'Content-Type':'application/javascript'}}):new Response(await document().text(),{headers:{'Content-Type':'text/html','x-ugt-gallery-renderer':GALLERY_RELEASE}});})};
 const env={GALLERY_RENDERER:service};const stage=withGalleryRenderer(live);expect(await (await stage.fetch(new Request(origin+'/gallery'),env,{})).text()).toBe('retained');
 expect(await(await stage.fetch(new Request(origin+GALLERY_PREFIX+'/_next/static/a.js'),env,{})).text()).toBe('bytes');
 expect(await(await stage.fetch(new Request(origin+GALLERY_PREFIX+'/_next/static/chunks/app/gallery/%5Bslug%5D/page.js'),env,{})).text()).toBe('bytes');
 expect((await stage.fetch(new Request(origin+GALLERY_PREFIX+'/_next/static/%252e%252e/secret.js'),env,{})).status).toBe(404);
 expect(service.fetch.mock.calls.some(([r])=>r.url.includes('%5Bslug%5D'))).toBe(true);
 const active=withGalleryRenderer(live,true);
 for(const path of ['/gallery','/gallery/school-lari','/gallery/instagram-12345','/gallery?type=events&category=schools&album=Lari&_rsc=test']){const r=await active.fetch(new Request(origin+path,{headers:{cookie:'private=1',authorization:'Bearer test',rsc:'1'}}),env,{});expect(r.headers.get('x-ugt-gallery-renderer')).toBe(GALLERY_RELEASE);}
 expect(await (await active.fetch(new Request(origin+'/gallery/school-lari',{method:'HEAD'}),env,{})).text()).toBe('');
 for(const path of ['/gallery/urban-news','/gallery/invalid/nested','/school-photos','/api/site-data/gallery-engagement','/api/site-data/gallery','/admin','/events','/_next/static/old.js'])expect(await (await active.fetch(new Request(origin+path),env,{})).text()).toBe('retained');
 expect(await (await active.fetch(new Request(origin+'/gallery',{method:'POST'}),env,{})).text()).toBe('retained');
 expect(await(await active.fetch(new Request(origin+'/gallery'),{GALLERY_RENDERER:{fetch:async()=>new Response(null,{status:503})}},{})).text()).toBe('retained');
 const privateWorker=createGalleryRenderer({fetch:async()=>document()});
 for(const path of ['/api/site-data/gallery-engagement','/gallery/urban-news','/gallery/invalid/nested','/gallery?unknown=secret'])expect((await privateWorker.fetch(new Request(origin+path),{},{})).status).toBe(404);
 expect((await privateWorker.fetch(new Request(origin+'/gallery',{headers:{cookie:'private=1'}}),{},{})).status).toBe(404);
});
