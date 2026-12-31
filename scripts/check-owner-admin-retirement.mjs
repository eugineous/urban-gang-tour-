import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const source=globalThis.__retireSource??readFileSync('control-room.mjs','utf8');
const marker='  // The Executive Control Room is authoritative for verified owners.';
const end='  if(workspaceRequest(req,current,owner))';
const begin=source.indexOf(marker),stop=source.indexOf(end,begin);
assert.ok(begin>=0&&stop>begin);
const inline=source.slice(begin,stop);
const gate=new Function('req','url','path','current','owner','headers',inline+';return null;');
const origin='https://urbangangtour.co.ke',owner='owner@example.invalid';
const session={version:2,email:owner,token:'fixture'};
function run(path,{method='GET',current=session,host=origin}={}){
 const req=new Request(host+path,{method});const url=new URL(req.url);
 return gate(req,url,url.pathname.replace(/\/+$/,''),current,owner,{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
}
const location=r=>{assert.equal(r.status,302);assert.equal(r.headers.get('Cache-Control'),'private, no-store');return r.headers.get('Location')};
test('owner legacy/next dashboard routes canonicalize, do not loop or reveal old dashboard',()=>{
 for(const path of ['/admin?legacy=1','/admin?renderer=next','/admin?legacy=&tab=Dashboard','/admin/?legacy=1','/admin?renderer=direct&renderer=next']){
  const dest=location(run(path));assert.equal(dest,'/admin');assert.equal(run(dest),null);
 }
 assert.equal(location(run('/admin?legacy=1&workspace=finance')),'/admin?workspace=finance');
 assert.equal(location(run('/admin?renderer=next',{method:'HEAD'})),'/admin');
});
test('retired owner editorial tabs are redirected to social workspace, even with repeated query and escape flags',()=>{
 for(const tab of ['Content','Urban News','Newsroom','urban-news','content','Urban_News'])assert.equal(location(run('/admin?tab='+encodeURIComponent(tab)+'&legacy=1&renderer=next')),'/admin?workspace=social');
 assert.equal(location(run('/admin?tab=Invoices&tab=Newsroom')),'/admin?workspace=social');
 assert.equal(location(run('/admin?tab=Inbox&legacy=1')),'/admin/mail');
 assert.equal(location(run('/admin?return=%2Fadmin%3Ftab%3DInbox')),'/admin/mail');
});
test('verified operational tabs and legitimate local return retain their destination, no next escape',()=>{
 for(const tab of ['Invoices','Magazine','Budgeter','Documents']){const loc=new URL(location(run('/admin?tab='+encodeURIComponent(tab)+'&renderer=next')),origin);assert.equal(loc.searchParams.get('tab'),tab);assert.equal(loc.searchParams.get('renderer'),'direct');assert.equal(run(loc.pathname+loc.search),null)}
 assert.equal(location(run('/admin?tab=Payments&legacy=1')),'/admin?tab=Payments');
 assert.equal(location(run('/admin?return=%2Fadmin%2Fgate%3Fevent%3D42')),'/admin/gate?event=42');
 assert.equal(location(run('/admin?legacy=1&return=%2Fadmin%3Ftab%3DMagazine')),'/admin?tab=Magazine&renderer=direct');
 assert.equal(location(run('/admin?return=%2Fadmin%3Ftab%3DNewsroom')),'/admin?workspace=social');
});
test('no external redirect, staff/no-session/API/write/sign-in unchanged',()=>{
 for(const raw of ['https://evil.invalid/admin','//evil.invalid/admin','/admin/../../external','/admin\\evil.invalid','/admin%2Fevil'])assert.equal(location(run('/admin?return='+encodeURIComponent(raw))),'/admin');
 for(const opts of [{current:null},{current:{version:1,email:owner}},{current:{version:2,email:'crew@example.invalid'}},{method:'POST'},{host:'https://other.invalid'}])assert.equal(run('/admin?legacy=1&tab=Newsroom',opts),null);
 for(const path of ['/admin?signin=1&legacy=1&tab=Newsroom','/admin/gate?legacy=1','/api/admin/ops?tab=Newsroom','/admin?tab=Magazine','/admin?workspace=finance'])assert.equal(run(path),null);
});
