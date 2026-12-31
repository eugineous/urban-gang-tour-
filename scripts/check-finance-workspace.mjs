import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
 buildFinanceWorkspaceSummary,handleFinanceWorkspaceSummary,
 financeWorkspacePanel,financeWorkspaceCSS,financeWorkspaceJS
} from '../control-workspaces/finance-summary.mjs';
const origin='https://urbangangtour.co.ke',endpoint=origin+'/api/control-room/finance-summary';
const now=new Date('2026-12-31T12:00:00Z'),company='Urban Gang Tour',owner='owner@example.test';
const confidential='PRIVATE_INTERNAL_FIXTURE_REF_NOT_RETURNED';
const base={id:'test',event:'Fixture event',date:'2026-09-11',kind:'cash-in',status:'confirmed',amountMinor:12345,archived:false,source:confidential,description:confidential};
const row=(id,fields,metadata={})=>({...base,id,...fields,metadata:{company,eventId:'event-campus',sector:'campus',...metadata}});
const receipt={proofType:'mpesa-statement',proofRef:confidential,receiptCode:'TEST123456',receiptRole:'principal',counterparty:confidential};
const rows=[
 row('received',{amountMinor:123456},{...receipt}),
 row('fee',{kind:'cash-out',amountMinor:1300},{...receipt,receiptRole:'fee'}),
 row('expense',{kind:'cash-out',amountMinor:75001}),
 row('unresolved',{status:'unresolved',amountMinor:99999}),
 row('budget',{kind:'allocation',amountMinor:800000}),
 row('contract',{kind:'contract',amountMinor:200000}),
 row('old',{date:'2025-12-31',amountMinor:900000}),
 row('undated',{date:'',amountMinor:400}),
 row('archived',{archived:true,amountMinor:1000000}),
 row('school',{amountMinor:10000},{eventId:'event-school',sector:'high-school'}),
 row('personal',{amountMinor:999000},{company:'Eugine Micah',eventId:'personal',sector:'other'}),
];
const events=[
 {eventId:'event-campus',company,sector:'campus',eventDate:'2026-09-11',contractMinor:200000,contractSource:confidential,budgetMinor:85000,budgetSource:confidential,receivableMinor:10000,receivableSource:confidential,settlementStatus:'partial',reconciliationStatus:'incomplete',profitMinor:25000,profitSource:confidential},
 {eventId:'event-school',company,sector:'high-school',eventDate:'2026-06-01',contractMinor:10000,contractSource:confidential},
 {eventId:'event-free-school',company,sector:'high-school',eventDate:'2026-05-01',contractMinor:0,contractSource:confidential},
 {eventId:'event-undated',company,sector:'unclassified',eventDate:'',contractMinor:null},
 {eventId:'personal',company:'Eugine Micah',sector:'other',eventDate:'2026-09-11'},
];
const state={storage:'private-history',revision:23,records:rows,events,totals:{cashInMinor:999999999}};
const s=buildFinanceWorkspaceSummary(state,{},now);
assert.deepEqual(s.scope,{company,year:'2026',sector:''});
assert.equal(s.headline.inMinor,133456);
assert.equal(s.headline.outMinor,76301);
assert.equal(s.headline.netMinor,57155);
assert.equal(s.headline.cashCount,4);
assert.equal(s.headline.unresolvedCashCount,1);
assert.equal(s.headline.allocationMinor,800000);
assert.equal(s.headline.contractRecordMinor,200000);
assert.equal(s.headline.codeBackedCashCount,2);assert.equal(s.headline.codeBackedCashReceipts,1);
assert.equal(s.headline.latestMatchedStatementDate,'2026-09-11');
assert.equal(s.headline.eventProfiles,3);assert.equal(s.headline.contractCount,3);assert.equal(s.headline.contractMinor,210000);
assert.equal(s.headline.receivableCount,1);assert.equal(s.headline.profitCount,0);assert.equal(s.headline.profitMinor,null);
assert.equal(s.undatedRecords,1);assert.equal(s.undatedEventProfiles,1);
assert.equal(s.groups.length,1);assert.equal(s.groups[0].sectors.find(x=>x.sector==='high-school').eventAccountCount,2);
assert.deepEqual(s.years,['2026','2025','unknown']);
const out=JSON.stringify(s);
assert(!out.includes(confidential));assert(!out.includes(receipt.receiptCode));assert(!out.includes('test receipt'));
const all=buildFinanceWorkspaceSummary(state,{company:'',year:'2026'},now);
assert.equal(all.headline,null);assert.equal(all.groups.length,2);
assert.equal(all.groups.find(g=>g.company==='Eugine Micah').inMinor,999000);
const prior=buildFinanceWorkspaceSummary(state,{company,year:'2025'},now);
assert.equal(prior.headline.inMinor,900000);assert.equal(prior.headline.outMinor,0);assert.equal(prior.headline.outCount,0);
const undated=buildFinanceWorkspaceSummary(state,{company,year:'unknown'},now);
assert.equal(undated.headline.inMinor,400);assert.equal(undated.headline.outMinor,0);
const noCash=buildFinanceWorkspaceSummary(state,{company,year:'2026',sector:'corporate'},now);
assert.equal(noCash.headline.cashCount,0);assert.equal(noCash.headline.inMinor,null);assert.equal(noCash.headline.outMinor,null);assert.equal(noCash.headline.netMinor,null);assert.equal(noCash.groups.length,0);
const oldOnly={...state,records:rows.filter(r=>r.id==='old'),events:[]};
assert.equal(buildFinanceWorkspaceSummary(oldOnly,{},now).scope.year,'2025');
const empty=buildFinanceWorkspaceSummary({storage:'private-history',revision:0,records:[],events:[]},{},now);
assert.equal(empty.headline.inMinor,null);assert.equal(empty.headline.netMinor,null);
assert.throws(()=>buildFinanceWorkspaceSummary({...state,records:[...rows,rows[0]]},{},now),/identity/);
assert.throws(()=>buildFinanceWorkspaceSummary({...state,records:[{...rows[0],amountMinor:1.2}]},{},now),/record/);
assert.throws(()=>buildFinanceWorkspaceSummary({...state,records:[{...rows[0],date:'2026-13-01'}]},{},now),/record/);
assert.throws(()=>buildFinanceWorkspaceSummary(state,{company:confidential},now),/scope/);
const tzState={...state,records:[...rows,row('newyear',{date:'2027-01-01'})]};
assert.equal(buildFinanceWorkspaceSummary(tzState,{},new Date('2026-12-31T22:00:00Z')).scope.year,'2027');
let reads=0;
const mockRead=async()=>{reads++;return Response.json(state)};
const env={CONTROL_ROOM_APPROVER:owner};
const current={email:owner,version:2,token:'authenticated-owner'};
const request=(body={},h={},method='POST',url=endpoint)=>new Request(url,{method,headers:{Origin:origin,'X-UGT-Finance-Workspace':'1','Content-Type':'application/json',...h},...(method==='POST'?{body:typeof body==='string'?body:JSON.stringify(body)}:{})});
assert.equal((await handleFinanceWorkspaceSummary(request(),null,env,mockRead)).status,401);
assert.equal((await handleFinanceWorkspaceSummary(request(),{...current,email:'staff@example.test'},env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request(),{...current,version:1},env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request(),{...current,token:null},env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request({}, {Origin:'https://elsewhere.test'}),current,env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request({}, {'X-UGT-Finance-Workspace':'0'}),current,env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request({}, {},'GET'),current,env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request({}, {},'POST','https://elsewhere.test/api/control-room/finance-summary'),current,env,mockRead)).status,403);
assert.equal((await handleFinanceWorkspaceSummary(request('{'),current,env,mockRead)).status,400);
assert.equal((await handleFinanceWorkspaceSummary(request({unexpected:'x'}),current,env,mockRead)).status,400);
assert.equal((await handleFinanceWorkspaceSummary(request({company:'x'.repeat(1025)}),current,env,mockRead)).status,400);
assert.equal(reads,0,'rejected requests must not read ledger');
const res=await handleFinanceWorkspaceSummary(request({company,year:'2026'}),current,env,mockRead);assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'private, no-store');assert.equal(res.headers.get('X-Robots-Tag'),'noindex, nofollow');assert.equal((await res.json()).headline.netMinor,57155);
assert.equal((await handleFinanceWorkspaceSummary(request({company:'unknown'}),current,env,mockRead)).status,400);
assert.equal((await handleFinanceWorkspaceSummary(request(),current,env,async()=>new Response('provider unavailable',{status:503}))).status,503);
const malformed=await handleFinanceWorkspaceSummary(request(),current,env,async()=>Response.json({storage:'private-history',records:rows}));assert.equal(malformed.status,503);
assert.match((await malformed.json()).error,/No figures|no figures/);
// Test client execution in a small DOM fixture at the actual fragment IDs.
// The production CSS is separately checked for 320px constraints; no browser binary is required for these state tests.
class El{
 constructor(tag='div'){this.tagName=tag;this.children=[];this._text='';this.value='';this.hidden=false;this.disabled=false;this.dataset={};this.attributes={};this.handlers={};this.className=''}
 set textContent(v){this._text=String(v);this.children=[]}get textContent(){return this._text+this.children.map(e=>e.textContent).join('')}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this._text='';this.children=[...nodes]}
 setAttribute(n,v){this.attributes[n]=v}
 addEventListener(n,f){this.handlers[n]=f}
}
const html=financeWorkspacePanel();
const els=new Map([...html.matchAll(/id="([^"]+)"/g)].map(x=>[x[1],new El()]));
const el=id=>els.get('ugt-finance-'+id);
const root=els.get('ugt-finance-summary');const requests=[];
let failNext=false;
const ctx={document:{getElementById:id=>els.get(id),createElement:tag=>new El(tag)},Intl,Date,AbortController,JSON,Number,Error,fetch:async(url,opts)=>{
 assert.equal(url,'/api/control-room/finance-summary');assert.equal(opts.credentials,'same-origin');assert.equal(opts.headers['X-UGT-Finance-Workspace'],'1');
 const scope=JSON.parse(opts.body);requests.push(scope);
 if(failNext){failNext=false;return new Response(JSON.stringify({error:'Private ledger unavailable. No figures have been verified.'}),{status:503})}
 return Response.json(buildFinanceWorkspaceSummary(state,scope,now))
}};
vm.runInNewContext(financeWorkspaceJS,ctx);
const settle=()=>new Promise(r=>setTimeout(r,0));await settle();await settle();
assert.equal(root.dataset.state,'ready');assert.equal(el('company').value,company);assert.equal(el('year').value,'2026');assert.match(el('in').textContent,/1,334\.56/);assert.match(el('out').textContent,/763\.01/);assert.match(el('net').textContent,/571\.55/);
assert.match(el('evidence').textContent,/2 confirmed cash movement lines/);assert.equal(el('undated').hidden,false);
el('company').value='';el('company').handlers.change();await settle();await settle();assert.equal(el('cards').hidden,true);assert.match(el('groups').textContent,/Eugine Micah/);assert.match(el('groups').textContent,/Urban Gang Tour/);
el('company').value=company;el('company').handlers.change();await settle();await settle();el('view-undated').handlers.click();await settle();await settle();assert.equal(el('year').value,'unknown');assert.equal(el('undated').hidden,true);
failNext=true;el('refresh').handlers.click();await settle();await settle();assert.equal(root.dataset.state,'error');assert.equal(el('in').textContent,'—');assert.equal(el('groups').textContent,'');assert.match(el('status').textContent,/unavailable/);
el('refresh').handlers.click();await settle();await settle();assert.equal(root.dataset.state,'ready');assert.match(el('in').textContent,/4/);
assert.match(financeWorkspaceCSS,/max-width:570px/);assert.match(financeWorkspaceCSS,/repeat\(2,minmax\(0,1fr\)\)/);assert.match(financeWorkspaceCSS,/overflow-wrap:anywhere/);assert.match(financeWorkspaceCSS,/min-width:0/);
assert(!html.includes(confidential));assert(!financeWorkspaceJS.includes(confidential));assert.match(html,/Not profit or available balance/);assert.match(html,/Detailed|detailed/);
console.log('Finance workspace summary fixtures passed: exact scoped cash cents; company/year/sector isolation; receipt privacy; undated/proposal/archive exclusion; owner/CSRF/body bounds; fail-closed API; actual fragment client interaction, recovery and responsive CSS constraints.');
