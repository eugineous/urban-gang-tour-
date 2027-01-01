import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Synthetic DOM only. Supply an installed happy-dom module if needed.
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const tabs=['Sessions','Invoices','Event Operations','Budgeter','Merch Desk','Marketplace','Reviews','People','Traffic','Site & SEO','Connected Tools','Documents','Magazine'];
async function testTab(tab,issued=null){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+encodeURIComponent(tab),settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const errors=[],calls=[];
 w.addEventListener('error',e=>errors.push(e.message));
 w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,options={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href);
  const method=options.method||input?.method||'GET';calls.push([u.pathname,u.search,method]);
  if(method!=='GET'&&!(tab==='Documents'&&method==='POST'&&u.pathname.endsWith('/preview')))throw Error('Unexpected mutation '+u.pathname);
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope:'super_admin',perms:[],email:'fixture@example.invalid'});
  if(tab==='Documents'&&u.pathname.endsWith('/preview'))return Response.json({error:'db_not_configured'},{status:503});
  if(tab==='Magazine'&&u.pathname==='/api/admin/magazine')return Response.json({issues:[{id:'2026-12',title:'Fixture',monthLabel:'December',status:'building',priceKes:350,revision:1,cover:{headline:'Example'},sections:{editions:[],charts:0,events:0},rendered:false,slides:[],expectedSlides:0,buyers:0}],instagram:{autopost:false},storage:true,defaults:{priceKes:350}});
  if(u.pathname==='/api/admin/sessions')return Response.json({error:'owner_session_registry_unavailable',scope:'owner_v2',canRevokeOthers:false},{status:503});
  if(u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='today')return Response.json({ok:true,today:{day:new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Nairobi'}),paidOrders:0,revenue:0,pendingOrders:0,ticketsIssued:issued,complimentaryTickets:issued===9?3:0,partial:false}});
  if(u.pathname==='/api/admin/data'&&u.searchParams.get('view')==='worklist')return Response.json({ok:true,rows:[]});
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);
 const expectedReady=()=>{const body=w.document.body.textContent||'';if(tab==='Sessions')return body.includes('The owner session registry is unavailable');if(tab==='Magazine')return body.includes('Buyer count unavailable');if(tab==='Documents')return body.includes('Document preview cannot access the database right now');return [...w.document.querySelectorAll('h1,h2')].some(e=>{const h=(e.textContent||'').toLowerCase();return h.includes((tab==='People'?'people':tab).toLowerCase())||h.includes(tab==='People'?'audience':tab.toLowerCase())})};
 for(let n=0;n<180&&!expectedReady();n++)await new Promise(r=>setTimeout(r,30));
 const t=w.document.body.textContent||'';
 const headings=[...w.document.querySelectorAll('h1,h2')].map(e=>e.textContent);
 if(tab==='Sessions'){
  assert(t.includes('The owner session registry is unavailable'),t.slice(0,500));assert(!t.includes('No registered database sessions'));
  const b=[...w.document.querySelectorAll('button')].find(e=>e.textContent==='Sign out other database sessions');assert(b?.disabled);
  b.click();await new Promise(r=>setTimeout(r,25));assert(calls.every(x=>x[2]==='GET'));
 }else if(tab==='Magazine'){
  assert(t.includes('Buyer count unavailable'));assert(!t.includes('0 buyers'));const b=[...w.document.querySelectorAll('button')].find(el=>el.textContent==='Delete');assert(b?.disabled);
 }else if(tab==='Documents'){
  assert(t.includes('Document preview cannot access the database right now'));assert(!t.includes('db_not_configured'));assert(t.includes('Unavailable'));assert(!w.document.querySelector('iframe[title=preview]'));
 }else{
  assert(headings.some(h=>h.toLowerCase().includes((tab==='People'?'people':tab).toLowerCase())||h.toLowerCase().includes(tab==='People'?'audience':tab.toLowerCase())),tab+': '+headings.join(', '));
 }
 assert.deepEqual(errors,[]);assert(calls.every(x=>x[2]==='GET'||(tab==='Documents'&&x[2]==='POST'&&x[0].endsWith('/preview'))));
 console.log('PASS',tab,issued===null?'unknown':issued,headings.slice(0,3).join(' | '));
 await w.happyDOM.close();
}
for(const t of tabs)await testTab(t);
async function testRetiredRoute(tab,scope,perms,expected){
 const w=new Window({url:'https://urbangangtour.co.ke/admin?tab='+encodeURIComponent(tab),settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
 const calls=[],redirects=[];
 w.location.replace=url=>redirects.push(url);
 w.document.body.innerHTML='<div id="ugt-admin-client" data-google-client-id=""></div>';
 w.fetch=async(input,options={})=>{
  const u=new URL(typeof input==='string'?input:input.url||String(input),w.location.href);
  calls.push([u.pathname,u.search,options.method||'GET']);
  if(u.pathname==='/api/admin/me')return Response.json({ok:true,scope,perms,email:'fixture@example.invalid'});
  return Response.json({error:'fixture_unavailable'},{status:503});
 };
 w.eval(js);await new Promise(r=>setTimeout(r,600));
 assert(!calls.some(x=>x[0].includes('urban-news')||/view=(stats|posts|submissions)/.test(x[1])));
 assert(calls.every(x=>x[2]==='GET'));
 if(scope==='super_admin'){assert.deepEqual(redirects,[expected]);}
 else {
  assert.equal(new URL(w.location.href).searchParams.get('tab'),expected);
  assert(!w.document.querySelector('a[href="/admin?tab=Urban%20News"],a[href="/admin?tab=Content"],a[href="/admin?tab=Newsroom"]'));
  if(expected==='Dashboard')assert((w.document.body.textContent||'').includes('No operational modules'));
  else assert((w.document.body.textContent||'').includes(expected));
  if(expected==='Magazine'){
   w.history.pushState(null,'','/admin?tab=Newsroom');w.dispatchEvent(new w.PopStateEvent('popstate'));
   await new Promise(r=>setTimeout(r,100));
   assert.equal(new URL(w.location.href).searchParams.get('tab'),'Magazine');
  }
 }
 console.log('PASS retired native route',tab,scope,expected);
 await w.happyDOM.close();
}
for(const tab of ['Dashboard','Content','Urban News','Newsroom'])await testRetiredRoute(tab,'super_admin',[],'/admin');
await testRetiredRoute('Inbox','super_admin',[],'/admin/mail');
await testRetiredRoute('Inbox','crew_admin',['events'],'Event Operations');
await testRetiredRoute('Newsroom','crew_admin',['newsroom'],'Dashboard');
await testRetiredRoute('Content','crew_admin',['content'],'Magazine');
await testRetiredRoute('Newsroom','crew_admin',['events'],'Event Operations');
