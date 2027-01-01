import test from 'node:test';
import assert from 'node:assert/strict';
import {readDynamicProjection,validateDynamicProjection,MAGAZINE_SQL} from '../public-dynamic-projection.mjs';
import {withPublicDynamicRenderer,createPublicDynamicRenderer,PUBLIC_DYNAMIC_ENABLED} from '../public-dynamic-renderer-routing.mjs';
const paths=['/author/eugine-micah','/author/lucy-ogunde','/magazine'],origin='https://urbangangtour.co.ke',id='0123456789abcdefabcd',prefix='/_ugt_public_dynamic_r'+id;
const host={title:'Synthetic published owner',summary:'Synthetic summary',body:['Synthetic bio'],image:'/assets/approved.webp',faqs:[{question:'Question?',answer:'Answer'}]};
const seo={title:'Synthetic SEO title',description:'Synthetic SEO description'};
const credit={id:'public-1',slug:'approved-event',kind:'partner',name:'Approved Public Event',status:'completed',eventDate:'2026-12-01',dateLabel:'Dec 1',venue:'Public venue',city:'Nairobi',description:'Eugine Micah and Lucy Ogunde',priority:1,sellable:false,onlineCheckoutAvailable:false,partnerDetails:{organizer:'Public organiser',role:'Eugine Micah and Lucy Ogunde',admission:'free',ticketUrl:'',institutions:[],posters:[],newsSlug:'',posterCaption:'',client:'PRIVATE_CONTRACTOR'}};
const issue={id:'2026-12',title:'Synthetic issue',price_kes:525,headline:'Actual list headline',image_src:'/assets/cover.webp',has_slide:true,page_count:8};
const rows=Response.json({ok:true,events:[{...credit,customer:'PRIVATE_EVENT_DATA'}]});
let qcalls=0;
const query=async(sql,args)=>{qcalls++;if(sql===MAGAZINE_SQL){assert.deepEqual(args,[]);return [issue]}assert.equal(sql,'SELECT (SELECT published FROM website_pages WHERE path=$1) AS published, (SELECT value FROM settings WHERE key=$2) AS seo');assert(paths.slice(0,2).includes(args[0]));assert.equal(args[1],'seo:'+args[0]);return [{published:host,seo:{...seo,private:'PRIVATE_SEO'}}]};
const service={fetch(req){assert.equal(req.url,origin+'/api/site-data/events');assert.equal(req.method,'GET');assert.equal(req.headers.has('cookie'),false);return rows.clone()}};
test('only the exact public paths; fixed CMS and SEO plus minimal event fields',async()=>{
 for(const path of paths.slice(0,2)){const v=await readDynamicProjection(path,query,service);assert.deepEqual(v.published,host);assert.deepEqual(v.seo,seo);assert.equal(v.events[0].name,credit.name);assert(!JSON.stringify(v).includes('PRIVATE_'));assert.deepEqual(validateDynamicProjection(v,path),v);assert.throws(()=>validateDynamicProjection(v,paths.find(p=>p!==path)))}
 await assert.rejects(readDynamicProjection('/author/unknown',query,service));
 await assert.rejects(readDynamicProjection('/magazine/library',query,service));
});
test('magazine list has exact owner price, derived month, no paid issue contents, no arbitrary paths',async()=>{
 const v=await readDynamicProjection('/magazine',query,null);assert.equal(v.issues[0].priceKes,525);assert.equal(v.issues[0].monthLabel,'December 2026');assert.equal(v.issues[0].cover.slide,'/api/magazine/2026-12/slides/1');assert.deepEqual(validateDynamicProjection(v,'/magazine'),v);
 for(const r of [{...issue,price_kes:'525'},{...issue,id:'bogus'},{...issue,pdf_key:'private'},{...issue,image_src:'/magazine/library'}])await assert.rejects(readDynamicProjection('/magazine',async()=>[r],null));
 assert.throws(()=>validateDynamicProjection({...v,issues:[{...v.issues[0],buyer:'private'}]},'/magazine'));
 assert.throws(()=>validateDynamicProjection({...v,issues:[{...v.issues[0],cover:{...v.issues[0].cover,slide:'/magazine/library'}}]},'/magazine'));
});
test('missing published + SEO is explicit only after successful reads; source error/invalid fails closed',async()=>{
 const v=await readDynamicProjection(paths[0],async()=>[{published:null,seo:null}],service);assert.equal(v.published,null);assert.deepEqual(v.seo,{});
 assert.deepEqual((await readDynamicProjection('/magazine',async()=>[],null)).issues,[]);
 for(const path of paths)await assert.rejects(readDynamicProjection(path,async()=>{throw Error('db unavailable')},service));
 await assert.rejects(readDynamicProjection(paths[0],query,{fetch:()=>new Response('unavailable',{status:503})}));
 await assert.rejects(readDynamicProjection(paths[0],query,{fetch:()=>Response.json({ok:true,events:[{...credit,status:'draft'}]})}));
});
function setup({enabled=true, q=query, bad=false, noEvents=false}={}){
 let rendered=0;
 const fakeApp={fetch(req,env){rendered++;const p=env.PUBLIC_DYNAMIC_PROJECTION;assert.equal(new URL(req.url).pathname,p.path);assert(!req.headers.has('cookie'));const marker=bad?paths.find(x=>x!==p.path):p.path;return new Response('<html><body data-public-dynamic-release="'+id+'" data-public-dynamic-path="'+marker+'"><script src="'+prefix+'/_next/static/a.js"></script></body></html>',{headers:{'content-type':'text/html'}})}};
 const privateWorker=createPublicDynamicRenderer(fakeApp,{id});
 const assets={fetch(req){assert(!req.headers.has('cookie'));assert.equal(new URL(req.url).pathname,'/_next/static/a.js');return new Response('exact fixture asset',{headers:{'content-type':'text/javascript'}})}};
 const wrapped={fetch(req){assert(!req.headers.has('cookie'));assert(!req.headers.has('authorization'));return privateWorker.fetch(req,{ASSETS:assets})}};
 const retained={fetch(req){const p=new URL(req.url).pathname;if(p==='/api/site-data/events')return noEvents?new Response(null,{status:503}):service.fetch(req);return new Response('retained:'+p+':'+(req.headers.get('rsc')||'html'))}};
 return {main:withPublicDynamicRenderer(retained,()=>q,{enabled,id,timeout:100}),env:{PUBLIC_DYNAMIC_RENDERER:wrapped},rendered:()=>rendered,privateWorker};
}
const get=(s,path,headers={})=>s.main.fetch(new Request(origin+path,{headers}),s.env,{});
test('staged routes unchanged, candidate assets available, exact active paths only',async()=>{
 assert.equal(PUBLIC_DYNAMIC_ENABLED,false);const s=setup({enabled:false});for(const p of paths)assert.equal(await (await get(s,p)).text(),'retained:'+p+':html');
 const a=await get(s,prefix+'/_next/static/a.js',{cookie:'private'});assert.equal(await a.text(),'exact fixture asset');assert.match(a.headers.get('cache-control'),/immutable/);assert.equal(s.rendered(),0);
 const active=setup();for(const p of paths){const r=await get(active,p,{cookie:'private'});assert.equal(r.headers.get('x-ugt-public-dynamic-renderer'),id);assert.match(await r.text(),/data-public-dynamic-path/)}
 for(const p of ['/admin','/about','/magazine/library','/magazine/2026-12','/api/magazine/2026-12/slides/1','/checkout','/author/unknown'])assert.equal(await (await get(active,p)).text(),'retained:'+p+':html');
 assert.equal((await active.main.fetch(new Request(origin+'/__ugt-public-dynamic-render',{method:'POST',body:'{}'}),active.env,{})).status,404);
 assert.equal((await active.privateWorker.fetch(new Request(origin+'/magazine'),{})).status,404);
});
test('fail closed on unavailable data or mismatched generation; no cross-generation RSC or auth',async()=>{
 for(const p of paths)for(const opt of [{q:async()=>{throw Error('db unavailable')}},{bad:true}])assert.equal(await(await get(setup(opt),p+'?_rsc=1',{rsc:'1'})).text(),'retained:'+p+':html');
 assert.equal(await(await get(setup({noEvents:true}),paths[0])).text(),'retained:'+paths[0]+':html');
 assert.equal(await(await get(setup(),paths[0],{authorization:'Bearer private'})).text(),'retained:'+paths[0]+':html');
});
