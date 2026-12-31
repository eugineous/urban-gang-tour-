import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {workspaceNavigationScript} from '../control-workspaces/console.mjs';
import {mustNotStoreResponse,canCachePublicPage} from '../public-cache-policy.mjs';
const root='https://urbangangtour.co.ke';
const script=workspaceNavigationScript();
function harness(){
 let notice=null,bar=null,frames=[],status=503,onPopstate;
 function node(text='',isHidden=false){
  const e={dataset:{},attrs:{},children:[],hidden:false,_text:text,isHidden,
   get textContent(){return this._text+this.children.map(x=>x.textContent).join('')},
   set textContent(s){this._text=s;this.children=[]},
   append(n){this.children.push(n);n.parent=this},
   setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]??null},
   hasAttribute(k){return k==='data-ugt-unverified-records'?!!this.dataset.ugtUnverifiedRecords:k==='data-ugt-unavailable-title'?!!this.dataset.ugtUnavailableTitle:Object.hasOwn(this.attrs,k)},
   removeAttribute(k){delete this.attrs[k]},
   closest(s){return this.isHidden&&s.includes('[hidden]')?this:null},
   querySelector(s){return this.children.find(x=>s==='[data-ugt-read-message]'?x.dataset.ugtReadMessage:s==='[data-ugt-finance-fallback]'?x.dataset.ugtFinanceFallback:false)||null},
   remove(){if(this===notice)notice=null;else if(this===bar)bar=null;else if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
  };return e;
 }
 const visible=node('No orders yet'),hidden=node('No products yet',true),title=node('Orders (0)');
 const content={innerText:'',querySelectorAll(s){if(s==='h2')return[title];if(s==='[data-ugt-unavailable-title]')return title.dataset.ugtUnavailableTitle?[title]:[];if(s.includes('td,p'))return[visible,hidden,title];return[]}};
 function newBar(html){const b=node();b.html=html;b.warning={hidden:true};b.querySelector=()=>b.warning;b.after=n=>notice=n;b.replaceWith=n=>{bar=newBar(n.html)};Object.defineProperty(b,'nextElementSibling',{get:()=>notice});return b}
 const document={body:{classList:{contains:()=>false},prepend(n){bar=newBar(n.html)}},documentElement:{},addEventListener(){},querySelectorAll(s){
  if(s.includes('[data-ugt-unverified-records]'))return[visible,hidden,title].filter(x=>x.dataset.ugtUnverifiedRecords||x.dataset.ugtUnavailableTitle);
  return[];
 },querySelector(s){if(s==='style[data-ugt-workspace-style]')return {};if(s==='[data-ugt-workspace-shell]')return bar;if(s==='[data-ugt-read-warning]')return notice;if(s==='.cr-main'||s==='main')return content;return null},
 createElement(tag){if(tag==='template')return {set innerHTML(html){this.content={html}}};return node()}
 };
 const location={href:root+'/admin?tab=Orders',origin:root};
 const window={fetch:async()=>Response.json(status===200?{ok:true,rows:[]}:{error:'unavailable'},{status}),addEventListener(type,fn){if(type==='popstate')onPopstate=fn}};
 const context=vm.createContext({window,document,location,URL,Request,Response,MutationObserver:class{observe(){}},requestAnimationFrame:cb=>frames.push(cb)});
 vm.runInContext(script,context);
 const flush=()=>{while(frames.length){const batch=frames;frames=[];for(const cb of batch)cb()}};
 flush();
 return {get bar(){return bar},get notice(){return notice},visible,hidden,title,setStatus(v){status=v},async read(){await window.fetch('/api/admin/data?view=orders');flush()},navigate(path){location.href=root+path;onPopstate();flush()}};
}
const h=harness();
assert.match(h.bar.html,/Events &amp; Ticketing/);
await h.read();
assert.equal(h.visible.dataset.ugtUnverifiedRecords,'1');
assert.equal(h.hidden.dataset.ugtUnverifiedRecords,undefined);
assert.equal(h.title.dataset.ugtUnavailableTitle,'1');
assert(h.notice);
h.navigate('/admin?tab=Dashboard');
assert.match(h.bar.html,/Overview/);
assert.equal(h.notice,null);
assert.equal(h.visible.dataset.ugtUnverifiedRecords,undefined);
assert.equal(h.title.dataset.ugtUnavailableTitle,undefined);
h.navigate('/admin?tab=unknown');
assert.equal(h.bar,null);
assert.equal(h.notice,null);
h.navigate('/admin?tab=Orders');
assert.match(h.bar.html,/Events &amp; Ticketing/);
assert(h.notice);
h.setStatus(200);await h.read();
assert.equal(h.notice.hidden,true);
assert.equal(h.title.dataset.ugtUnavailableTitle,undefined);
const consoleSource=readFileSync(new URL('../control-workspaces/console.mjs',import.meta.url),'utf8');
assert.match(consoleSource,/\.ugt-workspace-actions details\{position:static\}\.ugt-workspace-actions nav\{top:100%;left:10px;right:10px;width:auto/);
for(const path of ['/admin','/admin?tab=Orders','/api/admin/data','/checkout','/api/orders/status']){
 assert(mustNotStoreResponse(new Request(root+path),new Response('private')));
 assert(!canCachePublicPage(new Request(root+path)));
}
assert(!canCachePublicPage(new Request(root+'/clients',{headers:{Cookie:'ugt_admin=mock'}})));
console.log('PASS navigation transition isolation, mobile dropdown containment, and private cache guards.');
