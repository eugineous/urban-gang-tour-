import test from 'node:test';
import assert from 'node:assert/strict';
import {withLegacyRendererAssets} from '../legacy-renderer-assets.mjs';

const root='https://urbangangtour.co.ke';
function setup(status=200,options={}){
  const calls=[];
  const live={scheduled:()=>{},queue:()=>{},fetch:async(req)=>{calls.push(['main',req]);return new Response('main');}};
  const service=name=>({fetch:async(req)=>{calls.push([name,req]);if(options.fail)throw Error('fixture');return new Response([304].includes(status)?null:'asset',{status,headers:{'Content-Type':'application/javascript','ETag':'"old"','Content-Range':'bytes 0-4/5','Set-Cookie':'private=never','Clear-Site-Data':'"cookies"',...(options.location?{Location:'https://example.invalid/'}:{})}});}});
  const env={SHOP_RENDERER:service('shop'),FRONT_RENDERER:service('front')};
  const app=withLegacyRendererAssets(live);
  return {app,live,env,calls};
}
const request=(path,opts={})=>new Request(new URL(path,root),opts);

test('only public legacy asset paths use service; no request credentials/query/body or response cookies',async()=>{
  for(const [path,name] of [['/__ugt_shop/_next/static/chunks/old.js','shop'],['/merch/official/original.webp','shop'],['/__ugt_front/_next/static/chunks/old.js','front'],['/events/mr-miss-uon-2026.jpg','front']]){
    const {app,env,calls}=setup(206);
    const req=request(path+'?private=not-forwarded',{headers:{Cookie:'auth=secret',Authorization:'Bearer secret',Range:'bytes=0-4','If-None-Match':'"old"','If-Range':'"old"',RSC:'1',Accept:'*/*'}});
    const res=await app.fetch(req,env,{});
    assert.equal(res.status,206);assert.equal(await res.text(),'asset');
    assert.equal(res.headers.get('etag'),'"old"');assert.equal(res.headers.get('content-range'),'bytes 0-4/5');
    assert.equal(res.headers.get('set-cookie'),null);assert.equal(res.headers.get('clear-site-data'),null);
    assert.equal(calls.length,1);const [target,forward]=calls[0];assert.equal(target,name);
    assert.equal(new URL(forward.url).search,'');assert.equal(new URL(forward.url).pathname,path);
    assert.equal(forward.headers.get('range'),'bytes=0-4');assert.equal(forward.headers.get('if-none-match'),'"old"');assert.equal(forward.headers.get('if-range'),'"old"');
    assert.equal(forward.headers.get('cookie'),null);assert.equal(forward.headers.get('authorization'),null);assert.equal(forward.headers.get('rsc'),null);assert.equal(forward.body,null);assert.equal(forward.redirect,'manual');
  }
});

test('head and 304 preserve status without body; 416 is not retried',async()=>{
  for(const status of [200,206,304,416]){
    const {app,env,calls}=setup(status);
    const res=await app.fetch(request('/__ugt_shop/_next/static/app.js',{method:'HEAD'}),env,{});
    assert.equal(res.status,status);assert.equal(res.body,null);assert.equal(calls.length,1);assert.equal(calls[0][1].method,'HEAD');
  }
});

test('all HTML, transactions, admin, unrelated assets and unsafe aliases unchanged',async()=>{
  for(const [path,method] of [['/shop','GET'],['/shop/product?_rsc=1','GET'],['/cart','GET'],['/checkout','GET'],['/checkout?event=one','GET'],['/admin?tab=Pipeline','GET'],['/events','GET'],['/events/other.jpg','GET'],['/_next/static/app.js','GET'],['/__ugt_shop/_next/static/app.js','POST'],['https://example.invalid/__ugt_shop/_next/static/app.js','GET'],['http://urbangangtour.co.ke/__ugt_shop/_next/static/app.js','GET'],['/__ugt_shop/_next/static/%2fprivate','GET'],['/__ugt_front/_next/static/%252fadmin','GET']]){
    const {app,env,calls,live}=setup();
    const req=request(path,{method,...(method==='POST'?{body:'untouched'}:{})});const res=await app.fetch(req,env,{});
    assert.equal(await res.text(),'main');assert.equal(calls.length,1);assert.equal(calls[0][0],'main');assert.equal(calls[0][1],req);assert.equal(app.scheduled,live.scheduled);assert.equal(app.queue,live.queue);
  }
});

test('failed, unauthorized, redirects and unexpected statuses fall back to unchanged main request',async()=>{
  for(const [status,opts] of [[201,{}],[302,{location:true}],[401,{}],[403,{}],[404,{}],[500,{}],[200,{location:true}],[200,{fail:true}]]){
    const {app,env,calls}=setup(status,opts);
    const req=request('/__ugt_front/_next/static/app.js');
    const res=await app.fetch(req,env,{});assert.equal(await res.text(),'main');assert.equal(calls.length,2);assert.equal(calls[1][1],req);
  }
  const {app,calls}=setup();assert.equal(await(await app.fetch(request('/merch/official/image.jpg'),{},{})).text(),'main');assert.equal(calls.length,1);
});

test('www asset requests route through same restricted bridge',async()=>{
  const {app,env,calls}=setup();assert.equal((await app.fetch(request('https://www.urbangangtour.co.ke/__ugt_front/_next/static/app.js'),env,{})).status,200);assert.equal(calls[0][0],'front');
});
