import test from 'node:test';
import assert from 'node:assert/strict';
import {withHomeRenderer,homePrefix} from '../home-renderer-routing.mjs';
// Node routing fixture; actual HTMLRewriter is separately verified on Workerd.
globalThis.HTMLRewriter=class {on(){return this}transform(r){return r}};
const old='78d0a307c5b1a8140087', next='4ed72b88912f2b37f9da', origin='https://urbangangtour.co.ke';
function service(id,broken=false){return {fetch:async r=>{
  assert(!r.headers.has('cookie'));assert(!r.headers.has('authorization'));assert(!r.headers.has('rsc'));
  if(new URL(r.url).pathname!=='/')return new Response(id,{headers:{'content-type':'application/javascript'}});
  if(broken)return new Response('broken',{status:503});
  return new Response('<html><head></head><body>'+id+'</body></html>',{headers:{'content-type':'text/html','x-ugt-home-renderer':id}});
}}}
const live={fetch:async r=>new Response('main '+new URL(r.url).pathname+' '+(r.headers.get('rsc')||''))};
const app=withHomeRenderer(live), env={UGT_HOME_RENDERER_RELEASE:old,UGT_HOME_RENDERER_ENABLED:'true',HOME_RENDERER:service(old),UGT_HOME_RENDERER_NEXT_RELEASE:next,UGT_HOME_RENDERER_NEXT_ENABLED:'false',HOME_RENDERER_NEXT:service(next)};
const req=(p,opts={})=>new Request(origin+p,{headers:{cookie:'session=fixture',authorization:'Bearer fixture',rsc:'1'},...opts});
test('stage retains current root and exposes both pinned static generations',async()=>{assert.equal((await app.fetch(req('/'),env)).headers.get('x-ugt-home-renderer'),old);for(const id of [old,next]){const r=await app.fetch(req(homePrefix(id)+'/_next/static/chunks/a.js'),env);assert.equal(await r.text(),id);assert.equal(r.headers.get('cache-control'),'public, max-age=31536000, immutable')}});
test('promote selects new root and rollback keeps new and old assets',async()=>{const e={...env,UGT_HOME_RENDERER_NEXT_ENABLED:'true'};assert.equal((await app.fetch(req('/?_rsc=fixture'),e)).headers.get('x-ugt-home-renderer'),next);assert.equal(await (await app.fetch(req(homePrefix(old)+'/_next/static/chunks/a.js'),e)).text(),old);assert.equal(await (await app.fetch(req(homePrefix(next)+'/_next/static/chunks/a.js'),env)).text(),next)});
test('broken new renderer falls back to retained then main',async()=>{const e={...env,UGT_HOME_RENDERER_NEXT_ENABLED:'true',HOME_RENDERER_NEXT:service(next,true)};assert.equal((await app.fetch(req('/'),e)).headers.get('x-ugt-home-renderer'),old);assert.equal(await (await app.fetch(req('/?_rsc=fixture'),{...e,HOME_RENDERER:service(old,true)})).text(),'main / ')});
test('prefix collision cannot hijack assets or documents',async()=>{const e={...env,UGT_HOME_RENDERER_NEXT_RELEASE:old,UGT_HOME_RENDERER_NEXT_ENABLED:'true'};assert.equal((await app.fetch(req('/'),e)).headers.get('x-ugt-home-renderer'),old);assert.equal(await (await app.fetch(req(homePrefix(old)+'/_next/static/chunks/a.js'),e)).text(),old)});
test('nonhome, private origin and mutation go to main',async()=>{assert.equal(await (await app.fetch(req('/admin'),env)).text(),'main /admin 1');assert.equal(await (await app.fetch(req('/',{method:'POST'}),env)).text(),'main / 1');assert.equal(await (await app.fetch(new Request('https://example.org/'),env)).text(),'main / ')});
test('HEAD returns no body and correct generation',async()=>{const r=await app.fetch(req('/',{method:'HEAD'}),{...env,UGT_HOME_RENDERER_NEXT_ENABLED:'true'});assert.equal(r.headers.get('x-ugt-home-renderer'),next);assert.equal(await r.text(),'')});
test('Free-plan activation requires only the new service binding (no new variables)',async()=>{const {UGT_HOME_RENDERER_NEXT_RELEASE:a,UGT_HOME_RENDERER_NEXT_ENABLED:b,...e}=env;assert.equal((await app.fetch(req('/'),e)).headers.get('x-ugt-home-renderer'),next);assert.equal(await (await app.fetch(req(homePrefix(old)+'/_next/static/chunks/a.js'),e)).text(),old);assert.equal(await (await app.fetch(req(homePrefix(next)+'/_next/static/chunks/a.js'),e)).text(),next)});

test('current document and fallback retain all three static generations',async()=>{
 const current='c4330fc566015038b3de';
 const e={...env,UGT_HOME_RENDERER_NEXT_ENABLED:'true',HOME_RENDERER_CURRENT:service(current)};
 assert.equal((await app.fetch(req('/'),e)).headers.get('x-ugt-home-renderer'),current);
 for(const id of [old,next,current]){
  assert.equal(await (await app.fetch(req(homePrefix(id)+'/_next/static/chunks/a.js'),e)).text(),id);
 }
 e.HOME_RENDERER_CURRENT=service(current,true);
 assert.equal((await app.fetch(req('/'),e)).headers.get('x-ugt-home-renderer'),next);
});
