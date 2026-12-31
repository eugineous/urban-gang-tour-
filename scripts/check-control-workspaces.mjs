import assert from 'node:assert/strict';
import {departments,workspaceScreen,workspaceStatus,workspaceRequest,workspaceBar,workspaceNavigationScript} from '../control-workspaces/console.mjs';
const expected=['Bookings','Orders','Magazine','Website','Comms','Site & SEO','People','Traffic','Admins','Security','Connected Tools','System','Sessions','Events','Event Operations','Products','Merch Desk','Gallery','Marketplace','Budgeter','Invoices','Documents','Payments','Contacts','Suppliers','Payouts','Expenses','Pipeline','Promos','Campaigns','Checklists','Reviews'];
const links=departments.flatMap(d=>d.tools),tabs=links.filter(x=>x.href.startsWith('/admin?tab=')).map(x=>new URL(x.href,'https://urbangangtour.co.ke').searchParams.get('tab'));
assert.deepEqual(new Set(tabs),new Set(expected));assert.equal(tabs.length,new Set(tabs).size);
for(const href of ['/admin/mail','/admin/social','/admin/youtube','/admin/ai-ops','/admin/ticketing','/admin/gate','/admin/email-delivery'])assert(links.some(x=>x.href===href),href);
assert(departments.find(d=>d.id==='finance').tools.some(x=>x.href==='/admin/finance-ledger'));
assert(departments.find(d=>d.id==='finance').tools.some(x=>x.href==='/admin/paystack-report'));
assert(departments.find(d=>d.id==='operations').tools.some(x=>x.href==='/admin/document-vault'));
assert(workspaceBar('/admin/finance-ledger').includes('Finance'));
assert(workspaceBar('/admin/document-vault').includes('Company Operations'));
const root='https://urbangangtour.co.ke',owner='owner@example.test',current={version:2,email:owner};
assert(workspaceRequest(new Request(root+'/admin?tab=Dashboard'),current,owner));
assert(workspaceRequest(new Request(root+'/admin?workspace=social'),current,owner));
assert(!workspaceRequest(new Request(root+'/admin?tab=Orders'),current,owner));
assert(!workspaceRequest(new Request(root+'/admin?tab=Dashboard&legacy=1'),current,owner));
assert(!workspaceRequest(new Request(root+'/admin?signin=1'),current,owner));
assert(!workspaceRequest(new Request(root+'/admin'),null,owner));
assert(!workspaceRequest(new Request(root+'/admin'),{version:1,email:owner},owner));
assert(!workspaceRequest(new Request(root+'/admin'),{version:2,email:'crew@example.test'},owner));
const screen=workspaceScreen('overview');
assert.equal(screen.status,200);assert(screen.headers.get('Cache-Control').includes('no-store'));
assert(screen.headers.get('Content-Security-Policy').includes("frame-ancestors 'none'"));
const html=await screen.text();assert(html.includes('Communications'));assert(html.includes('Events &amp; Ticketing'));assert(html.includes('AI Operations'));assert(html.includes('Checking'));assert(!html.includes('Stories publish by themselves'));assert(!html.includes('No promos yet'));
const forbidden=['Legacy dashboard (support)','Retained legacy tools','Legacy email inbox','Editorial archive:', 'Urban News archive','Story pitches','Stories &amp; content','href="/admin?tab=Dashboard&amp;legacy=1"','href="/admin?tab=Content"','href="/admin?tab=Urban%20News"','href="/admin?tab=Newsroom"','href="/admin?tab=Inbox"','href="/admin/whatsapp"'];
for(const id of ['overview',...departments.map(d=>d.id)]){const res=workspaceScreen(id);const html=await res.text();for(const item of forbidden)assert(!html.includes(item),id+': '+item);if(id==='overview')continue;const d=departments.find(d=>d.id===id);assert(html.includes(d.label.replace('&','&amp;')));for(const tool of d.tools)assert(html.includes(tool.href.replace(/&/g,'&amp;')),tool.href)}
assert(links.some(x=>x.href==='/admin?tab=Magazine'));assert(links.some(x=>x.href==='/admin?tab=Comms'));
const bar=workspaceBar('/admin/social');assert(bar.includes('Social Media'));assert(bar.includes('/admin?workspace=social'));const navCode=workspaceNavigationScript();assert(navCode.includes('MutationObserver'));assert(navCode.includes('data-ugt-workspace-shell'));new Function(navCode);
const response=d=>Response.json(d);
let calls=0;
const reads={
 mail:async()=>{calls++;return response({accounts:[{provider:'gmail',email:'private@example.test',token:'PRIVATE'},{provider:'zoho',email:'admin@example.test'},{provider:'resend',email:'send-only@example.test'}]})},
 social:async()=>response({accounts:[{provider:'instagram',expires:Date.now()+60000,capabilities:{publish:true},webhookSubscribedAt:Date.now(),username:'private'}],whatsapp:{status:'not-connected',verifyToken:'FORBIDDEN'}}),
 youtube:async()=>response({accounts:[{channel:{id:'PRIVATE',title:'private'},scopes:['secret']},{channel:{id:'PRIVATE2'}}]}),
 ops:async()=>response({config:{connected:false,token:'PRIVATE'},audit:[{text:'PRIVATE'}]}),
 today:async()=>Response.json({error:'Your account or project has exceeded the quota',debug:'PRIVATE'},{status:402}),
 worklist:async()=>response({items:[{count:2,label:'private contact'}],sources:[{state:'ready'},{state:'unavailable'}]})
};
const make=(method='POST',origin=root,header='1')=>new Request(root+'/api/control-room/workspace/status',{method,headers:{Origin:origin,'X-UGT-Workspace':header}});
assert.equal((await workspaceStatus(make(),null,owner,reads)).status,401);
assert.equal((await workspaceStatus(make('POST','https://evil.example'),current,owner,reads)).status,403);
assert.equal(calls,0);
const data=await (await workspaceStatus(make(),current,owner,reads)).json();
assert.equal(data.mail.count,2);assert.equal(data.social.connected,1);assert.equal(data.youtube.count,2);assert.equal(data.ops.connected,false);assert.equal(data.today.state,'quota');assert.equal(data.today.status,402);assert.equal(data.worklist.state,'partial');assert.equal(data.worklist.count,2);assert(!JSON.stringify(data).includes('PRIVATE'));assert(!JSON.stringify(data).includes('private@example.test'));
console.log('PASS workspace registry route coverage, owner-only shell, origin and status sanitation, quota/partial evidence, no stale newsroom claim.');
