import assert from 'node:assert/strict';
import {workspaceScreen,workspaceStatus,workspaceRequest,workspaceNavigationScript,departments} from '../control-workspaces/console.mjs';
import {buildFinanceWorkspaceSummary,handleFinanceWorkspaceSummary} from '../control-workspaces/finance-summary.mjs';
import {buildTimeline,handleWorkspaceTimeline} from '../activity-timeline/service.mjs';
import {salesSummary,salesWorkspaceFragment} from '../commerce-workspaces/dashboard.mjs';
import {dailyOverviewMarkup,dailyOverviewScript} from '../control-workspaces/daily-overview.mjs';
const origin='https://urbangangtour.co.ke',owner='owner@example.test',current={version:2,email:owner,token:'fixture-owner-token',id:'fixture-session',exp:Date.now()+120000};
const req=(path,header,value='1',source=origin)=>new Request(origin+path,{method:'POST',headers:{Origin:source,[header]:value,'Content-Type':'application/json'},body:'{}'});
const day='2027-01-01',now=new Date('2026-12-31T21:05:00Z'),before=Date.parse('2026-12-31T20:59:59Z'),after=Date.parse('2026-12-31T21:00:01Z');
const ready=data=>({state:'ready',data});
let calls=[];
const rawToday={ok:true,today:{day,paidOrders:3,revenue:4500,pendingOrders:2,ticketsIssued:7,complimentaryTickets:1,partial:false,private:'PRIVATE_TICKET'}};
const rawWork={items:[{count:2},{count:3}],sources:[{state:'ready'},{state:'unavailable'}]};
const read=(data,key)=>async()=>{calls.push(key);return Response.json(data)};
const reads={today:read(rawToday,'today'),worklist:read(rawWork,'worklist'),mail:read({accounts:[]},'mail'),social:read({accounts:[]},'social'),youtube:read({accounts:[]},'youtube'),ops:read({config:null},'ops')};
const statusPath='/api/control-room/workspace/status?workspace=overview&mode=business',statusReq=()=>req(statusPath,'X-UGT-Workspace');
for(const c of [null,{...current,email:'crew@example.test'},{...current,version:1}])assert.equal((await workspaceStatus(statusReq(),c,owner,reads)).status,401);
assert.equal((await workspaceStatus(req(statusPath,'X-UGT-Workspace','1','https://other.example'),current,owner,reads)).status,403);assert.equal(calls.length,0);
let d=await (await workspaceStatus(statusReq(),current,owner,reads)).json();assert.deepEqual(calls.sort(),['today','worklist']);assert.equal(d.today.day,day);assert.equal(d.today.ticketsIssued,7);assert.equal(d.today.complimentaryTickets,1);assert.equal(d.worklist.state,'partial');assert.equal(d.worklist.count,5);assert(!JSON.stringify(d).includes('PRIVATE'));
calls=[];d=await (await workspaceStatus(statusReq(),current,owner,{...reads,today:read({ok:true,today:{...rawToday.today,ticketsIssued:null,complimentaryTickets:0}},'today')})).json();assert.equal(d.today.ticketsIssued,null);assert.equal(d.today.complimentaryTickets,null);
d=await (await workspaceStatus(statusReq(),current,owner,{...reads,today:()=>Response.json({error:'transfer quota exceeded'},{status:402})})).json();assert.equal(d.today.state,'quota');assert.equal(d.today.revenue,undefined);assert.equal(d.today.orders,undefined);
assert(workspaceRequest(new Request(origin+'/admin'),current,owner));assert(!workspaceRequest(new Request(origin+'/admin'),{...current,email:'crew@example.test'},owner));
const row=(id,date,kind,amountMinor,status='confirmed',company='Urban Gang Tour')=>({id,date,kind,amountMinor,status,archived:false,metadata:{company}});
const ledger={storage:'private-history',revision:4,events:[],records:[row('A',day,'cash-in',10000),row('B',day,'cash-out',2500),row('C','2026-12-31','cash-in',999999),row('D',day,'cash-in',700000,'unresolved'),row('E','', 'cash-out',8000),row('F',day,'contract',222000),row('G',day,'cash-in',300000,'confirmed','Other entity')]};
const finance=buildFinanceWorkspaceSummary(ledger,{company:'Urban Gang Tour',year:'2026'},now);
assert.equal(finance.daily.day,day);assert.equal(finance.daily.headline.cashCount,2);assert.equal(finance.daily.headline.inMinor,10000);assert.equal(finance.daily.headline.outMinor,2500);assert.equal(finance.daily.headline.netMinor,7500);assert.equal(finance.daily.headline.unresolvedCount,1);assert.notEqual(finance.headline.netMinor,7500);
assert.equal(buildFinanceWorkspaceSummary(ledger,{company:'',year:'2026'},now).daily.headline,null);
const noCash=buildFinanceWorkspaceSummary({...ledger,records:ledger.records.filter(r=>r.date!==day)},{company:'Urban Gang Tour',year:'2026'},now);assert.equal(noCash.daily.headline.cashCount,0);assert.equal(noCash.daily.headline.netMinor,null);
const fReq=()=>req('/api/control-room/finance-summary','X-UGT-Finance-Workspace');
const fenv={CONTROL_ROOM_APPROVER:owner};
assert.equal((await handleFinanceWorkspaceSummary(fReq(),{...current,email:'crew@example.test'},fenv,()=>{throw Error('should not read')})).status,403);
assert.equal((await handleFinanceWorkspaceSummary(fReq(),current,fenv,()=>Response.json({error:'unavailable'},{status:503}))).status,503);
const accounts=[{id:'official',profile:'ugt',username:'UGT fixture',provider:'facebook',expires:now.valueOf()+50000},{id:'personal',profile:'personal',username:'PERSONAL_PRIVATE',provider:'instagram',expires:now.valueOf()+50000}];
const fixtures={
 mail:{accounts:[{id:'mail',provider:'zoho',email:'owner@example.test',access:'PRIVATE_AUTH'}],jobs:[{created:after,from:'owner@example.test',subject:'PRIVATE_BODY',entries:[{email:'a@example.test',status:'accepted',at:after},{email:'b@example.test',status:'accepted',at:before},{email:'c@example.test',status:'accepted'}]}]},
 social:{accounts,recent:[{account:'official',kind:'message',status:'accepted',at:after},{account:'official',kind:'comment',status:'accepted',at:after},{account:'official',kind:'post',status:'accepted',at:after},{account:'official',kind:'message',status:'accepted',at:before},{account:'personal',kind:'message',status:'accepted',at:after},{account:'unknown',kind:'message',status:'accepted',at:after}],notifications:[]},
 schedule:{jobs:[{profile:'ugt',provider:'facebook',username:'UGT fixture',status:'accepted',at:after,text:'PRIVATE_BODY'}]},
 youtube:{accounts:[{profile:'ugt',channel:{title:'UGT channel',id:'PRIVATE_CHANNEL'}}]},
 ops:{config:{connected:true,token:'PRIVATE_AUTH'},work:[{id:'a',department:'Communications',status:'pending',created:after,title:'PRIVATE_BODY'},{id:'b',department:'Events',status:'pending',created:before},{id:'c',department:'Finance',status:'dismissed',created:after}],audit:[]}
};
const sources=Object.fromEntries(Object.entries(fixtures).map(([k,v])=>[k,ready(v)]));const activity=buildTimeline('overview',sources,now.valueOf());
assert.equal(activity.daily.day,day);assert.deepEqual(activity.daily.mailAccepted,{state:'partial',count:1});assert.deepEqual(activity.daily.socialRepliesAccepted,{state:'partial',count:2});assert.deepEqual(activity.daily.pendingReview,{state:'partial',count:2});assert.equal(activity.daily.connections.social.count,2);assert.equal(activity.daily.connections.mail.count,1);assert.equal(activity.daily.connections.ops.connected,true);assert(!JSON.stringify(activity).includes('PRIVATE'));assert(!JSON.stringify(activity).includes('a@example.test'));assert(!JSON.stringify(activity).includes('owner@example.test'));
const malformed=buildTimeline('overview',{...sources,mail:ready({...fixtures.mail,jobs:[{entries:[null]}]})},now.valueOf());assert.equal(malformed.daily.mailAccepted.count,null);assert.equal(malformed.daily.socialRepliesAccepted.count,2);assert(malformed.notes.some(n=>n.source==='mail'));
const unavailable=buildTimeline('overview',{},now.valueOf());for(const k of ['mailAccepted','socialRepliesAccepted','pendingReview'])assert.deepEqual(unavailable.daily[k],{state:'unavailable',count:null});
assert.equal(buildTimeline('overview',{mail:ready({accounts:[],jobs:[]})},now.valueOf()).daily.mailAccepted.count,0);
const nsCalls=[];const env={SESSION_SECRET:'fixture-secret',UGT_RATE_LIMITER:{idFromName:id=>id,get:id=>({fetch:async(url,options)=>{const data=JSON.parse(options.body);nsCalls.push([id,data.action]);const k=id==='control-ai-ops-v1'?'ops':id==='control-mail-v1'?'mail':id==='control-youtube-v1'?'youtube':data.action==='schedule-list'?'schedule':'social';return Response.json(fixtures[k])}})}};
const activityReq=()=>req('/api/control-room/workspace/activity?workspace=overview','X-UGT-Workspace');
assert.equal((await handleWorkspaceTimeline(activityReq(),{...current,email:'crew@example.test'},owner,env)).status,401);assert.equal(nsCalls.length,0);
const aResp=await handleWorkspaceTimeline(activityReq(),current,owner,env);assert.equal(aResp.status,200);assert.equal(nsCalls.length,5);assert.equal(aResp.headers.get('Cache-Control'),'private, no-store');
const merchFixture={ok:true,fulfillments:[{order_id:'PRIVATE_ORDER',order_status:'paid',status:'new'}],products:[{id:'PRIVATE_PRODUCT',active:true}]};const dbReads=[];
const live={fetch:async r=>{dbReads.push(new URL(r.url).searchParams.get('view'));return Response.json(merchFixture)}};
const sReq=()=>req('/api/control-room/sales-summary?workspace=overview','X-UGT-Sales-Summary');
assert.equal((await salesSummary(sReq(),{...current,email:'crew@example.test'},owner,live,{},{})).status,401);assert.equal(dbReads.length,0);
const sales=await (await salesSummary(sReq(),current,owner,live,{},{})).json();assert.deepEqual(dbReads,['merch']);assert.equal(sales.merch.activeFulfillments,1);assert.equal(sales.merch.activeProducts,1);assert(!('orders' in sales));assert(!('today' in sales));assert(!JSON.stringify(sales).includes('PRIVATE'));
assert.equal(salesWorkspaceFragment('overview'),'');assert(!departments.flatMap(x=>x.tools).some(t=>t.href==='/admin/trivia'));
const html=await workspaceScreen('overview').text();assert(html.includes('Executive overview'));assert(html.includes('Company performance'));assert(html.includes('Historical cash ledger'));assert(html.includes('Today’s activity'));assert(html.includes('Service connections'));assert(html.indexOf('Company performance')<html.indexOf('Service connections'));assert.equal((html.match(/id="ugt-overview-refresh"/g)||[]).length,1);assert(!html.includes('href="/admin/trivia"'));assert(!html.includes('PRIVATE_AUTH'));assert(!html.includes('data-us-workspace="overview"'));new Function(dailyOverviewScript);new Function(workspaceNavigationScript());assert(dailyOverviewMarkup().includes('confirmed inflows minus outflows'));
console.log('PASS daily overview: owner/CSRF, EAT boundary, separate cash evidence, bounded retained records, five local sources once, one fulfillment read, no private payloads, no retired nav card');
