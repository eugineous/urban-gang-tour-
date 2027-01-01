import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {retainedMarketplaceApproval} from '../marketplace-approval-ops/retained.mjs';
const approval='marketplaceOrganizer.approve';
const origin='https://urbangangtour.co.ke';
const current={token:'test-only',email:'owner@example.invalid'};
const calls=[];
const live={async fetch(req){calls.push([req.method,new URL(req.url).pathname,req.headers.get('cookie')]);return Response.json({ok:true,email:current.email,scope:'super_admin'})}};
const mk=(body,opts={})=>new Request(origin+'/api/admin/ops',{method:'POST',headers:{origin,'content-type':'application/json',...opts},body:JSON.stringify(body)});
const ask=(kind=approval,session=current,upstream=live,opts={})=>retainedMarketplaceApproval(mk({kind,data:{id:'org-test'}},opts),session,upstream,{},{});
let r=await ask();assert.equal(r.status,409);assert.equal((await r.json()).error,'organizer_approval_paused_provider_reconciliation_required');
assert.deepEqual(calls,[['GET','/api/admin/me','ugt_admin=test-only']]);
assert.match(r.headers.get('cache-control'),/no-store/);
assert.equal((await ask(approval,null)).status,401);
assert.equal((await ask(approval,current,live,{origin:'https://other.invalid'})).status,403);
for(const role of ['crew_admin','admin','viewer']){
 const upstream={async fetch(){return Response.json({ok:true,email:current.email,scope:role,perms:['marketplace']})}};
 assert.equal((await ask(approval,current,upstream)).status,403);
}
assert.equal((await ask(approval,current,{async fetch(){return Response.json({ok:true,email:'other@example.invalid',scope:'super_admin'})}})).status,503);
assert.equal((await ask(approval,current,{async fetch(){throw Error('fixture unavailable')}})).status,503);
for(const kind of [[approval],approval+' ', ' '+approval]){
 assert.equal((await ask(kind)).status,400);
}
for(const kind of ['marketplaceOrganizer.reinstate','marketplaceOrganizer.suspend','marketplaceOrganizer.reject','marketplaceEvent.approve','marketplaceCommission.save','payment.record','merchQuote.save']){
 const body={kind,data:{id:'retain exact bytes'}},raw=JSON.stringify(body);
 const got=await retainedMarketplaceApproval(mk(body),current,live,{},{});
 assert.equal(await got.forward.text(),raw);
}
assert.equal(await retainedMarketplaceApproval(new Request(origin+'/api/admin/ops?view=marketplaceOrganizers'),current,live,{},{}),null);
assert.deepEqual(calls,[['GET','/api/admin/me','ugt_admin=test-only']]);
const route=readFileSync(new URL('../app/api/admin/ops/route.ts',import.meta.url),'utf8');
const post=route.slice(route.indexOf('export async function POST'));
assert.ok(post.indexOf('if (kind === "marketplaceOrganizer.approve") return bad(')>post.indexOf('if (SUPER_ADMIN_ONLY_KINDS.has(kind))'));
assert.ok(post.indexOf('if (kind === "marketplaceOrganizer.approve") return bad(')<post.indexOf('if (!hasDb())'));
assert.ok(route.includes('"marketplaceOrganizer.approve",'));
assert.ok(!route.includes('paystackCreateSubaccount'));
assert.ok(!route.includes('case "marketplaceOrganizer.approve"'));
const worker=readFileSync(new URL('../control-room.mjs',import.meta.url),'utf8');
const dispatch=worker.indexOf('await retainedMarketplaceApproval(');assert.ok(dispatch>worker.indexOf('if(stockResult?.forward)req=stockResult.forward;')&&dispatch<worker.indexOf('// Raw admin cookies'));assert.ok(worker.includes('if(marketplaceApprovalResult instanceof Response)return marketplaceApprovalResult;'));assert.ok(worker.includes('if(marketplaceApprovalResult?.forward)req=marketplaceApprovalResult.forward;'));
const ui=readFileSync(new URL('../app/admin/ops/Marketplace.tsx',import.meta.url),'utf8');
assert.ok(ui.includes('disabled title="New payout targets require verifiable provider reconciliation">Approval paused'));
assert.ok(!ui.includes("mutate('marketplaceOrganizer.approve'"));
console.log('Approval-only hold fixtures passed; no provider or database requested.');
