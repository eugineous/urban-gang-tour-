import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gzipSync} from 'node:zlib';
import {createLegacyAdminRuntime} from '../admin-client/runtime.mjs';
const origin='https://urbangangtour.co.ke',owner='fixture@example.invalid',session={version:2,email:owner,token:'fixture-only'};
const gzip=s=>gzipSync(s).toString('base64');
const payload={version:'0123456789abcdefabcd',js:gzip('console.log("fixture")'),css:gzip('body{color:black}')};
const r=createLegacyAdminRuntime(payload);
const req=(path,method='GET')=>new Request(origin+path,{method});
test('owner-only opt-in; sign in, crew, invalid origin and unrelated routes unchanged',async()=>{
 const valid=req('/admin?tab=Invoices&renderer=direct');
 for(const current of [null,{version:1,email:owner,token:'x'},{version:2,email:'other',token:'x'},{version:2,email:owner}])assert.equal(r.page(valid,current,owner,{}),null);
 for(const p of ['/admin','/admin?tab=Invoices','/admin?tab=Invoices&renderer=next','/admin?tab=Invoices&renderer=direct&signin=1','/admin?tab=Invoices&renderer=direct&legacy=1','/admin/ticketing?tab=Invoices&renderer=direct'])assert.equal(r.page(req(p),session,owner,{}),null);
 assert.equal(r.page(new Request('https://example.com/admin?tab=Invoices&renderer=direct'),session,owner,{}),null);
 assert.equal(r.page(req('/admin?tab=Invoices&renderer=direct','POST'),session,owner,{}),null);
 const x=r.page(valid,session,owner,{GOOGLE_OAUTH_CLIENT_ID:'"><script>alert(1)</script>'});
 assert.equal(x.status,200);assert.match(x.headers.get('cache-control'),/no-store/);
 const html=await x.text();assert.match(html,/ugt-admin-client/);assert.ok(!html.includes('<script>alert(1)</script>'));assert.ok(!html.includes(session.token));
});
test('versioned assets exact and method-limited, default mode retains fallback',async()=>{
 const js='/api/control-room/admin-client/'+payload.version+'/admin.js';
 assert.equal(await r.asset(req(js)).text(),'console.log("fixture")');
 assert.equal(await r.asset(req(js,'HEAD')).text(),'');
 assert.equal(r.asset(req(js,'POST')),null);assert.equal(r.asset(req(js.replace(payload.version,'wrong'))),null);
 assert.equal(await r.asset(req(js.replace('admin.js','admin.css'))).text(),'body{color:black}');
 const def=createLegacyAdminRuntime(payload,{defaultEnabled:true});assert.ok(def.page(req('/admin?tab=Invoices'),session,owner,{}));assert.ok(def.page(req('/admin?tab=Sessions'),session,owner,{}));assert.ok(def.page(req('/admin?tab=Dashboard'),session,owner,{}));assert.ok(def.page(req('/admin?tab=Documents'),session,owner,{}));assert.ok(def.page(req('/admin?tab=Magazine'),session,owner,{}));assert.equal(def.page(req('/admin?tab=Magazine'),null,owner,{}),null);assert.equal(def.page(req('/admin?tab=Documents'),null,owner,{}),null);assert.equal(def.page(req('/admin?tab=Sessions'),null,owner,{}),null);for(const tab of ['Bookings','Orders','Website','Comms','Events','Products','Payouts','Expenses','Admins','Security','System','Gallery','Contacts','Payments','Suppliers','Pipeline','Promos','Campaigns','Checklists']){const route='/admin?tab='+encodeURIComponent(tab);const page=def.page(req(route),session,owner,{});assert.ok(page,tab+' must open the verified owner renderer');assert.equal(page.headers.get('x-ugt-admin-renderer'),'direct-'+payload.version);for(const denied of [null,{version:1,email:owner,token:'x'},{version:2,email:'crew',token:'x'}])assert.equal(def.page(req(route),denied,owner,{}),null);assert.equal(def.page(req(route,'POST'),session,owner,{}),null);assert.equal(def.page(req(route+'&renderer=next'),session,owner,{}),null)}for(const tab of ['Unknown'])assert.equal(def.page(req('/admin?tab='+tab),session,owner,{}),null);assert.equal(def.page(req('/admin?tab=Invoices&renderer=next'),session,owner,{}),null);
});
