import assert from 'node:assert/strict';
import { serveFanTrivia, withTriviaRetirement } from '../fan-trivia-bridge.mjs';

// No real provider, storage or session calls; test only routing and legacy assets.
const origin='https://urbangangtour.co.ke';
let calls=0;
const live={
 fetch: async request=>{calls++;return new Response('<html><head></head><body><a href="/play">TV trivia</a><a href="/admin/mail">Mail Studio</a><a href="/events">Events</a></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Content-Length':'128'}})},
 scheduled(){return 'unchanged'}
};
const assets=()=>{throw Error('Retired trivia assets must not be read')};
const bridge=serveFanTrivia(live,assets,{'membership.js':'fixture membership'});
const worker=withTriviaRetirement(bridge);
const check=async(path,method='GET',init={})=>worker.fetch(new Request(origin+path,{method,...init}),{}, {});
for(const route of ['/play','/play/','/trivia','/trivia/live?code=TEST22','/%74rivia','/_ugt/trivia/fan-trivia.js','/fan-trivia.js','/live-trivia.js','/fan-trivia-invite.js','/fan-trivia.css']){
 const r=await check(route);assert.equal(r.status,410,route);assert.match(r.headers.get('cache-control'),/no-store/);
 const head=await check(route,'HEAD');assert.equal(head.status,410,route);assert.equal(await head.text(),'');
}
for(const route of ['/api/trivia','/api/trivia/session','/api/trivia/answer','/api/trivia/live','/api/trivia/replies','/api/admin/trivia','/api/admin/trivia/live','/api/admin/trivia/replies']){
 for(const method of ['GET','POST','PUT','PATCH','DELETE']){
  const r=await check(route,method);assert.equal(r.status,410,route+' '+method);assert.deepEqual(await r.json(),{error:'retired'});assert.match(r.headers.get('cache-control'),/no-store/);
 }
}
for(const method of ['GET','HEAD']){
 const r=await check('/admin/trivia/',method);assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/admin?workspace=social');assert.match(r.headers.get('cache-control'),/no-store/);
}
assert.equal((await check('/admin/trivia','POST')).status,410);
assert.equal(calls,0,'retired routes must not invoke any backend');
const css=await check('/_ugt/trivia-retirement.css');assert.equal(css.status,200);const rules=await css.text();
for(const fragment of ['a[href="/play"]','a[href="/admin/trivia"]','.fan-trivia-invite','display:none!important','details:has('])assert(rules.includes(fragment),fragment);
const price=await check('/api/membership/checkout','POST');assert.equal(price.status,409);assert.equal((await price.json()).error,'membership_price_changed');
const chunk=await check('/_next/static/chunks/ugt-membership/membership.js');assert.equal(chunk.status,200);assert.equal(await chunk.text(),'fixture membership');
assert.equal(calls,0);
for(const path of ['/api/site-data/events','/my-tickets','/shop','/events/maoni-trivia-night','/api/membership'])assert.equal((await check(path)).status,200);
assert.equal(calls,5);
assert.equal(worker.scheduled(), 'unchanged');

// This HTMLRewriter fixture only records injected stylesheet (actual Workerd
// and browser checks are in check-trivia-retirement-browser.mjs).
const selectors=[];const fragments=[];
globalThis.HTMLRewriter=class {
 on(selector,handler){selectors.push(selector);this.handler=handler;return this}
 transform(response){this.handler.element({append(value){fragments.push(value)}});return response}
};
await check('/');
assert.deepEqual(selectors,['head']);
assert.equal(fragments.length,1);
assert.match(fragments[0],/trivia-retirement\.css/);
assert.doesNotMatch(fragments[0],/fan-trivia-invite/);
await check('/?\u005frsc=fixture','GET',{headers:{'RSC':'1'}});assert.equal(fragments.length,1);
console.log('PASS: retired document/API/assets, no backend accesses, retained membership & unrelated routes, schedule retention and compatibility CSS injection');
