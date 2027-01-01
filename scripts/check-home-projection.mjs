import test from 'node:test';
import assert from 'node:assert/strict';
import {homeProjection} from '../home-projection.mjs';
import {withHomeRenderer,createHomeRenderer,homePrefix} from '../home-renderer-routing.mjs';
const origin='https://urbangangtour.co.ke',release='0123456789abcdeffedc';
const empty=key=>Response.json({ok:true,[key]:[]});
test('only two credential-free reads, successful empty lists are valid',async()=>{
 const calls=[];
 const data=await homeProjection({fetch(req){
  assert.equal(req.redirect,'manual');assert.deepEqual([...req.headers.keys()],['accept']);
  calls.push(req.url);return empty(req.url.split('/').pop());
 }});
 assert.deepEqual(calls,['events','products'].map(k=>origin+'/api/site-data/'+k));
 assert.deepEqual(data,{events:[],products:[]});
});
test('one bad projection rejects the document, including delayed body and dishonest length',async()=>{
 for(const bad of [
  ()=>new Response(null,{status:503}),()=>Response.redirect(origin+'/'),
  ()=>Response.json({ok:false,events:[]}),()=>Response.json({ok:true,events:[],partial:true}),
  ()=>Response.json({ok:true,products:[]}),()=>Response.json({ok:true,events:[{name:'stub'}]}),
  ()=>Response.json({ok:true,events:[]},{headers:{'Set-Cookie':'test=1'}}),
  ()=>Response.json({ok:true,events:[]},{headers:{'Content-Length':'2097153'}}),
  ()=>new Response(JSON.stringify({ok:true,events:[]})+' '.repeat(2097152),{headers:{'Content-Type':'application/json'}}),
  ()=>new Promise(()=>{}),()=>new Response(new ReadableStream({}),{headers:{'Content-Type':'application/json'}})
 ])await assert.rejects(homeProjection({fetch:r=>r.url.endsWith('events')?bad():empty('products')},40));
});
test('default off, assets survive rollback, failed document returns to retained main without flight',async()=>{
 const main=withHomeRenderer({fetch:req=>new Response(req.headers.get('rsc')?'flight':'old')});
 const path=homePrefix(release)+'/_next/static/chunk.js';
 const env={UGT_HOME_RENDERER_RELEASE:release,HOME_RENDERER:{fetch:r=>{
  assert(!r.headers.has('cookie')&&!r.headers.has('authorization')&&!r.url.includes('?'));
  return r.url.endsWith('.js')?new Response('asset',{headers:{'content-type':'application/javascript'}}):new Response('failure',{status:503});
 }}};
 const get=(p,method='GET')=>main.fetch(new Request(origin+p,{method,headers:{Cookie:'private',Authorization:'private',rsc:'1'}}),env);
 assert.equal(await (await get('/')).text(),'flight');
 assert.equal(await (await get(path)).text(),'asset');
 env.UGT_HOME_RENDERER_ENABLED='true';
 assert.equal(await (await get('/?_rsc=abc')).text(),'old');
 for(const p of ['/admin','/book','/api/site-data/events','/shop','/__ugt_r_0c7a33ff732acb677f6c/_next/static/chunk.js'])assert.equal(await (await get(p)).text(),'flight');
 assert.equal(await (await get('/','POST')).text(),'flight');
 const privateHome=createHomeRenderer({fetch:()=>Response.json({ok:true})});
 assert.equal((await privateHome.fetch(new Request(origin+'/book'),env)).status,404);
});
