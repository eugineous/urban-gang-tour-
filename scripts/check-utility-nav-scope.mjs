// Verify the actual bridge dispatch chooses the existing retirement anchor
// handler only on explicit utility documents, not private child routes.
import {installAppBridge} from '../installed-app-bridge.mjs';
import assert from 'node:assert/strict';
const html='<!doctype html><head></head><a href="/news">News</a><a href="/">Home</a>';
const routes=['/orders/track','/account','/organizer/signup','/organizer/login','/magazine','/magazine/library'];
let handlers=[];
globalThis.HTMLRewriter=class {
 on(selector,handler){handlers.push([selector,handler]);return this;}
 transform(response){return response;}
};
const bridge=installAppBridge({fetch:async()=>new Response(html,{headers:{'Content-Type':'text/html','Cache-Control':'private, no-store'}})},()=>null);
async function check(path,clean,init={}){
 handlers=[];
 const r=await bridge.fetch(new Request('https://ugt.example'+path,init),{},{});assert.match(r.headers.get('cache-control'),/^private, no-store(?:, no-transform)?$/);
 const handler=handlers.find(([selector])=>selector==='a[href^="/"]');
 assert.equal(Boolean(handler),clean,path);
 if(handler){
  const attrs=new Map([['href','/news']]);handler[1].element({getAttribute:key=>attrs.get(key),removeAttribute:key=>attrs.delete(key),setAttribute:(key,val)=>attrs.set(key,val)});
  assert(!attrs.has('href'));assert(attrs.has('hidden')&&attrs.has('inert'));
  const safe=new Map([['href','/book']]);handler[1].element({getAttribute:key=>safe.get(key),removeAttribute:key=>safe.delete(key),setAttribute:(key,val)=>safe.set(key,val)});
  assert.equal(safe.get('href'),'/book');
 }
}
for(const path of routes){
 await check(path,true);await check(path+'/',true);
 await check(path+'/private',false);
 await check(path,false,{method:'POST'});await check(path,false,{method:'HEAD'});await check(path+'?_rsc=fixture',false);await check(path,false,{headers:{RSC:'1'}});
}
await check('/receipt/private',false);await check('/tickets/private',false);
await check('/faq',true);await check('/app',true);
console.log('utility shell scope passed');
