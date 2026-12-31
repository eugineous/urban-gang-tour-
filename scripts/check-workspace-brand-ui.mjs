import assert from 'node:assert/strict';
import {decorateWorkspace,workspaceBar} from '../control-workspaces/console.mjs';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const req=new Request('https://urbangangtour.co.ke/admin?tab=Orders');
const owner='fixture@example.invalid',current={version:2,email:owner,token:'fixture'};
let markup='';
globalThis.HTMLRewriter=class{on(selector,handler){assert.equal(selector,'body');this.handler=handler;return this}transform(r){this.handler.element({prepend(value,options){assert.equal(options.html,true);markup=value}});return r}};
const res=new Response('<html><body>fixture</body></html>',{headers:{'Content-Type':'text/html','Content-Security-Policy':"style-src 'unsafe-inline'; script-src 'self'"}});
decorateWorkspace(res,req,current,owner);
assert(markup.includes('data-ugt-workspace-shell'));
const w=new Window({url:req.url,settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true}});
try{
 w.document.body.innerHTML=markup;
 const brand=w.document.querySelector('.ugt-workspace-brand');
 assert(brand);assert.notEqual(w.getComputedStyle(brand).display,'none','standalone tool retains navigable brand');
 const img=brand.querySelector('img');assert.equal(img.getAttribute('width'),'36');assert.equal(img.getAttribute('height'),'36');
 for(const svg of brand.parentElement.querySelectorAll('svg')){assert.equal(svg.getAttribute('width'),'20');assert.equal(svg.getAttribute('height'),'20')}
 // Existing React shell mounts its own logo, account, and logout.
 const shell=w.document.createElement('div');shell.className='cr-shell';shell.innerHTML='<header class="cr-topbar"><div class="cr-brand">Control Room</div><span class="cr-account">Owner</span><button class="cr-logout">Log out</button></header><div class="cr-main">Orders</div>';
 w.document.body.append(shell);
 assert.equal(w.getComputedStyle(brand).display,'none','native branded shell must not show a second brand');
 assert.notEqual(w.getComputedStyle(shell.querySelector('.cr-brand')).display,'none');
 assert.notEqual(w.getComputedStyle(shell.querySelector('.cr-logout')).display,'none');
 assert.notEqual(w.getComputedStyle(w.document.querySelector('.ugt-workspace-actions')).display,'none');
 shell.remove();assert.notEqual(w.getComputedStyle(brand).display,'none','standalone shell stays usable after removal');
 assert(workspaceBar('/admin/finance-ledger').includes('Control Room'));
 console.log('PASS decorated workspace brand, fallback image/icon sizing, native logout and department navigation');
}finally{await w.happyDOM.close();delete globalThis.HTMLRewriter}
