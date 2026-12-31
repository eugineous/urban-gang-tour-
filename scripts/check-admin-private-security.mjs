import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {workspaceNavigationScript} from '../control-workspaces/console.mjs';

const source=await readFile(new URL('../control-room.mjs',import.meta.url),'utf8');
const start=source.indexOf('export function hardenPrivateAdminResponse(');
const end=source.indexOf('export function protectControlRoom(',start);
assert(start>=0&&end>start);
const harden=new Function(source.slice(start,end).replace('export function','function')+'\nreturn hardenPrivateAdminResponse;')();
assert.match(source,/return \{\.\.\.control,async fetch\(req,env,ctx\)\{return hardenPrivateAdminResponse\(req,await control\.fetch\(req,env,ctx\)\)\}\}/);
const req=path=>new Request('https://urbangangtour.co.ke'+path);
const assertPrivate=response=>{
 assert.equal(response.headers.get('Cache-Control'),'private, no-store, no-transform');
 assert.equal(response.headers.get('Cloudflare-CDN-Cache-Control'),'no-store');
 assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow');
 assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
 assert(response.headers.get('Strict-Transport-Security'));
};
let r=harden(req('/admin'),new Response('Google signin',{headers:{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; frame-src https://accounts.google.com",'Cross-Origin-Opener-Policy':'same-origin-allow-popups','Referrer-Policy':'strict-origin-when-cross-origin'}}));
assertPrivate(r);assert.equal(r.headers.get('X-Frame-Options'),'DENY');assert.equal(r.headers.get('Cross-Origin-Opener-Policy'),'same-origin-allow-popups');assert.equal(r.headers.get('Referrer-Policy'),'strict-origin-when-cross-origin');assert.match(r.headers.get('Content-Security-Policy'),/frame-src https:\/\/accounts.google.com/);assert.equal(await r.text(),'Google signin');
const callbackHeaders=new Headers({Location:'https://accounts.google.com/mock','Cross-Origin-Opener-Policy':'same-origin-allow-popups','Cache-Control':'public, max-age=3600'});
callbackHeaders.append('Set-Cookie','approval=one; Secure; HttpOnly');callbackHeaders.append('Set-Cookie','pending=two; Secure; HttpOnly');
r=harden(req('/admin/social/callback'),new Response(null,{status:303,headers:callbackHeaders}));assertPrivate(r);assert.equal(r.status,303);assert.equal(r.headers.get('Location'),'https://accounts.google.com/mock');assert.deepEqual(r.headers.getSetCookie(),callbackHeaders.getSetCookie());assert.equal(r.headers.get('Cross-Origin-Opener-Policy'),'same-origin-allow-popups');
r=harden(req('/admin/gate'),new Response('scanner',{headers:{'Permissions-Policy':'camera=(self), microphone=()','Strict-Transport-Security':'max-age=31536000'}}));assertPrivate(r);assert.equal(r.headers.get('Permissions-Policy'),'camera=(self), microphone=()');assert.equal(r.headers.get('Strict-Transport-Security'),'max-age=31536000');assert.equal(r.headers.get('X-Frame-Options'),'SAMEORIGIN');
r=harden(req('/admin/photo-tools'),new Response('camera fallback'));assertPrivate(r);assert.match(r.headers.get('Permissions-Policy'),/camera=\(self\)/);
r=harden(req('/api/admin/data'),Response.json({error:'unauthorized'},{status:401}));assertPrivate(r);assert.equal(r.status,401);assert.deepEqual(await r.json(),{error:'unauthorized'});
r=harden(req('/api/control-approval/verify'),Response.json({ok:false},{status:403,headers:{'Retry-After':'60'}}));assertPrivate(r);assert.equal(r.status,403);assert.equal(r.headers.get('Retry-After'),'60');
for(const path of ['/','/api/health','/api/social/webhook/facebook','/mail/unsubscribe/x','/api/ai-ops/mcp','/administer','/admin-public']){
 const original=new Response('untouched',{headers:{'Cache-Control':'public, max-age=60'}});
 assert.equal(harden(req(path),original),original);
}
const external=new Response('external');assert.equal(harden(new Request('https://example.test/admin'),external),external);

// Run the generated workspace client itself against a deliberately small DOM
// fixture. The client must show the link only for a server-decorated owner
// Expenses page after an actual source failure, and remove it after recovery.
function harness(tab,ownerStyle){
 let notice=null,status=503,frames=[];const warning={hidden:true};
 class Element {
  constructor(tag){this.tag=tag;this.dataset={};this.children=[];this._text='';this.hidden=false}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('')}
  set textContent(value){this._text=value;this.children=[]}
  append(child){this.children.push(child);child.parent=this}
  remove(){this.parent.children=this.parent.children.filter(x=>x!==this)}
  querySelector(s){return this.children.find(x=>s==='[data-ugt-read-message]'?x.dataset.ugtReadMessage:s==='[data-ugt-finance-fallback]'?x.dataset.ugtFinanceFallback:false)||null}
  setAttribute(){}
 }
 const bar={dataset:{},get nextElementSibling(){return notice},after(n){notice=n},querySelector(){return warning}};
 const content={innerText:'',querySelectorAll:()=>[]};
 const document={
  body:{classList:{contains:()=>false}},documentElement:{},addEventListener(){},querySelectorAll(){return[]},
  querySelector(selector){
   if(selector==='style[data-ugt-workspace-style]')return ownerStyle?{}:null;
   if(selector==='[data-ugt-workspace-shell]')return bar;
   if(selector==='[data-ugt-read-warning]')return notice;
   if(selector==='.cr-main'||selector==='main')return content;
   return null;
  },
  createElement:tag=>new Element(tag)
 };
 const location={href:'https://urbangangtour.co.ke/admin?tab='+encodeURIComponent(tab),origin:'https://urbangangtour.co.ke'};
 const window={fetch:async()=>Response.json(status===200?{ok:true,rows:[]}:{error:'unavailable'},{status,headers:status===503?{'X-UGT-Availability':'capacity'}:{}}),addEventListener(){}};
 const context=vm.createContext({window,document,location,URL,Request,Response,MutationObserver:class{observe(){}},requestAnimationFrame:cb=>frames.push(cb)});
 vm.runInContext(workspaceNavigationScript(),context);
 const flush=()=>{while(frames.length){const batch=frames;frames=[];for(const f of batch)f()}};
 flush();
 return {get notice(){return notice},setStatus:s=>status=s,read:async()=>{const r=await window.fetch('/api/admin/ops?view=events');flush();return r},link:()=>notice?.querySelector('[data-ugt-finance-fallback]')??null};
}
const expense=harness('Expenses',true);assert.equal(expense.notice,null);assert.equal((await expense.read()).status,503);assert.equal(expense.link().href,'/admin/finance-ledger');assert.match(expense.link().textContent,/separate company ledger/);assert.match(expense.notice.textContent,/not verified/);expense.setStatus(200);assert.equal((await expense.read()).status,200);assert.equal(expense.link(),null);assert.equal(expense.notice.hidden,true);
const other=harness('Orders',true);await other.read();assert.equal(other.link(),null);
const unauthorized=harness('Expenses',false);await unauthorized.read();assert.equal(unauthorized.notice,null);
console.log('PASS private admin security: HSTS/nosniff/no-store, owner sign-in CSP+COOP, callback cookies and Location, camera and PDF same-origin framing, status preservation, public/webhook exclusion, real generated Expenses banner owner gating and recovery removal.');
