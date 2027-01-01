import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readAbout,validateAboutSnapshot} from '../about-projection.mjs';
import {withAboutRenderer,createAboutRenderer,ABOUT_ENABLED} from '../about-renderer-routing.mjs';
const id='0123456789abcdefabcd',prefix='/_ugt_about_r'+id,origin='https://urbangangtour.co.ke';
const sample={title:'Actual owner title',summary:'Actual summary',body:['Published body <never interpret as HTML>'],image:'/assets/approved.webp',faqs:[{question:'What?',answer:'Actual answer'}]};
const snapshot={published:sample,seo:{title:'Owner SEO',description:'Owner SEO description'}};
const fakeQuery=async(sql,args)=>{assert.equal(sql,'SELECT (SELECT published FROM website_pages WHERE path=$1) AS published, (SELECT value FROM settings WHERE key=$2) AS seo');assert.deepEqual(args,['/about','seo:/about']);return [snapshot]};
const render=()=>new Response('<html><body data-about-release="'+id+'"><script src="'+prefix+'/_next/static/a.js"></script></body></html>',{headers:{'content-type':'text/html'}});
test('explicit null after one successful fixed read, not on any failure',async()=>{
 assert.deepEqual(await readAbout(async()=>[{published:null,seo:null}]),{published:null,seo:{}});
 await assert.rejects(readAbout(async()=>{throw Error('unavailable')}));
 await assert.rejects(readAbout(async()=>[]));
 await assert.rejects(readAbout(async()=>[{seo:null}]));
});
test('exact published projection preserves owner fields and excludes unrelated SEO',async()=>{
 const actual=await readAbout(async(sql,args)=>{await fakeQuery(sql,args);return [{published:sample,seo:{...snapshot.seo,private:'excluded'}}]});
 assert.deepEqual(actual,snapshot);
 for(const published of [{...sample,draft:'never transfer'},{...sample,image:'//foreign.example/x'},{...sample,faqs:[{question:'',answer:'No'}]}])await assert.rejects(readAbout(async()=>[{published,seo:null}]));
 assert.throws(()=>validateAboutSnapshot({...snapshot,private:'never transfer'}));
 assert.throws(()=>validateAboutSnapshot({...snapshot,seo:{private:'never transfer'}}));
});
test('private projection has a byte limit',async()=>{
 const giant={...sample,body:Array(30).fill('🥹'.repeat(1500)),faqs:Array(30).fill({question:'q',answer:'🥹'.repeat(1500)})};
 await assert.rejects(readAbout(async()=>[{published:giant,seo:null}]),/too_large/);
});
function setup({enabled=true,query=fakeQuery,service,appResult, timeout=10}={}){
 let hit=0,legacy=0;const retained={fetch(req){legacy++;return new Response('retained '+req.method+' '+new URL(req.url).pathname+' '+(req.headers.get('rsc')||'html'))}};
 const app={fetch(req,env){hit++;assert.equal(req.method,'GET');assert.equal(new URL(req.url).pathname,'/about');assert.equal(req.headers.has('cookie'),false);assert.equal(req.headers.has('authorization'),false);assert.deepEqual(env.ABOUT_PROJECTION,snapshot);return appResult??render()}};
 const privateWorker=createAboutRenderer(app,{id});const assets={fetch(req){assert.equal(new URL(req.url).pathname,'/_next/static/a.js');assert.equal(req.headers.has('cookie'),false);return new Response('exact asset',{headers:{'content-type':'application/javascript'}})}};
 const s=service??{fetch(req){assert.equal(req.headers.has('cookie'),false);assert.equal(req.headers.has('authorization'),false);return privateWorker.fetch(req,{ASSETS:assets})}};
 const main=withAboutRenderer(retained,()=>query,{enabled,id,timeout});
 return {main,privateWorker,env:{ABOUT_RENDERER:s},count:()=>({hit,legacy})};
}
test('staging off, retained page and immutable candidate asset independent',async()=>{
 assert.equal(ABOUT_ENABLED,false);const s=setup({enabled:false});
 assert.match(await (await s.main.fetch(new Request(origin+'/about'),s.env)).text(),/^retained/);
 const a=await s.main.fetch(new Request(origin+prefix+'/_next/static/a.js',{headers:{cookie:'never forward'}}),s.env);
 assert.equal(await a.text(),'exact asset');assert.match(a.headers.get('cache-control'),/immutable/);assert.equal(s.count().hit,0);
});
test('activated exact GET with cookies sanitized, HEAD is bodyless',async()=>{
 const s=setup();const r=await s.main.fetch(new Request(origin+'/about?tracking=none',{headers:{cookie:'session=must-not-forward'}}),s.env);
 assert.equal(r.headers.get('x-ugt-about-renderer'),id);assert.match(await r.text(),/data-about-release/);
 const h=await s.main.fetch(new Request(origin+'/about',{method:'HEAD'}),s.env);assert.equal(await h.text(),'');assert.equal(s.count().legacy,0);
});
test('main and private deny public renderer endpoint / wrong methods or auth',async()=>{
 const s=setup();const make=(p,m='GET',o={})=>new Request(origin+p,{method:m,...o});
 assert.equal((await s.main.fetch(make('/__ugt-about-render','POST',{body:'{}'}),s.env)).status,404);
 assert.match(await (await s.main.fetch(make('/admin'),s.env)).text(),/^retained/);
 assert.match(await (await s.main.fetch(make('/about','POST',{body:'{}'}),s.env)).text(),/^retained/);
 assert.match(await (await s.main.fetch(make('/about','GET',{headers:{authorization:'Bearer hidden'}}),s.env)).text(),/^retained/);
 assert.equal((await s.privateWorker.fetch(make('/about'),{})).status,404);
 assert.equal((await s.privateWorker.fetch(make('/__ugt-about-render','POST',{body:'{}',headers:{'content-type':'application/json',cookie:'hidden'}}),{})).status,404);
});
test('fail closed on query failure, timeout, renderer mismatch, no partial output; flight stripped',async()=>{
 for(const opt of [{query:async()=>{throw Error('unavailable')}},{query:()=>new Promise(()=>{}),timeout:1},{service:{fetch:()=>new Response('bad',{headers:{'content-type':'text/html'}})}},{appResult:new Response('<html id="__next_error__"></html>',{headers:{'content-type':'text/html'}})}]){
  const s=setup(opt);const r=await s.main.fetch(new Request(origin+'/about?_rsc=1',{headers:{rsc:'1'}}),s.env);assert.equal(await r.text(),'retained GET /about html');
 }
});
