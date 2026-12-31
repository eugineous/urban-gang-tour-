import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Synthetic DOM only. Supply an installed happy-dom module if needed.
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const js=await readFile(process.argv[2]||'.admin-client-build/admin.js','utf8');
const tabs=['Sessions','Dashboard','Invoices','Event Operations','Budgeter','Merch Desk','Marketplace','Reviews','People','Traffic','Site & SEO','Connected Tools','Documents','Magazine'];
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
 w.eval(js);await new Promise(r=>setTimeout(r,tab==='Documents'?1400:600));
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
 }else if(tab==='Dashboard'){
  if(issued===null){assert(t.includes('Complimentary tickets: Unavailable.'),t.slice(0,1000));assert(!t.includes('No paid orders yet today.'))}
  if(issued===0){assert(t.includes('No paid orders yet today.'));assert(!t.includes('Complimentary tickets: Unavailable.'))}
  if(issued===9){assert(t.includes('3 complimentary tickets issued today'));assert(!t.includes('Complimentary tickets: Unavailable.'))}
 }else{
  assert(headings.some(h=>h.toLowerCase().includes((tab==='People'?'people':tab).toLowerCase())||h.toLowerCase().includes(tab==='People'?'audience':tab.toLowerCase())),tab+': '+headings.join(', '));
 }
 assert.deepEqual(errors,[]);assert(calls.every(x=>x[2]==='GET'||(tab==='Documents'&&x[2]==='POST'&&x[0].endsWith('/preview'))));
 console.log('PASS',tab,issued===null?'unknown':issued,headings.slice(0,3).join(' | '));
 await w.happyDOM.close();
}
for(const t of tabs)await testTab(t);
for(const n of [0,9])await testTab('Dashboard',n);
