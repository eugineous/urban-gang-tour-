import assert from 'node:assert/strict';
import {financeAction,financeStorage,totals,validateRecord} from '../finance-ledger/service.mjs';
import {handleFinance} from '../finance-ledger/gateway.mjs';
import {financeScreen} from '../finance-ledger/screen.mjs';
import {mac} from '../control-approval.mjs';
function mock(){
 let db=new Map(),queue=Promise.resolve();
 return{snapshot:()=>structuredClone(db),transaction:fn=>{
  const task=queue.then(async()=>{const staged=new Map(db);const result=await fn({
   get:async k=>staged.get(k),put:async(k,v)=>staged.set(k,v),list:async({prefix,limit})=>new Map([...staged].filter(([k])=>k.startsWith(prefix)).slice(0,limit))
  });db=staged;return result});queue=task.catch(()=>{});return task
 }}
}
const storage=mock(),env={SESSION_SECRET:'isolated-key',CONTROL_ROOM_APPROVER:'owner@example.test'},call=p=>financeAction(storage,env,p,100);
const one={id:'source:abc',event:'Example event',date:'2026-12-01',kind:'cash-in',status:'confirmed',amountMinor:100051,source:'Example statement row 1',description:'Example receipt',note:''};
const two={...one,id:'source:def',kind:'cash-out',amountMinor:10001,source:'Example statement row 2'};
const allocation={...one,id:'allocation:3',kind:'allocation',amountMinor:900000,source:'Example allocation'};
const unclear={...one,id:'unclear:4',status:'unresolved',amountMinor:500000,source:'Example unresolved'};
const opening={...one,id:'opening:5',kind:'opening',amountMinor:200000,source:'Example opening'};
const transfer={...one,id:'transfer:6',kind:'transfer',amountMinor:10000,source:'Example transfer'};
const contract={...one,id:'contract:7',kind:'contract',amountMinor:250000,source:'Example quote'};
assert.throws(()=>validateRecord({...one,amountMinor:1.2}),/integer/);
for(const date of ['2026-11-31','2026-02-29','not-date'])assert.throws(()=>validateRecord({...one,date}),/valid/);
assert.equal(validateRecord({...one,date:''}).date,'');
assert.equal(validateRecord({...one,date:'2024-02-29'}).date,'2024-02-29');
const records=[one,two,allocation,unclear,opening,transfer,contract];
const pre=await call({action:'preview',records});
assert.equal(storage.snapshot().size,0,'preview is read-only');
assert.equal(pre.totals.cashInMinor,100051);
assert.equal(pre.totals.cashOutMinor,10001);
assert.equal(pre.totals.netMinor,90050);
assert.equal(pre.totals.unresolved,1);
assert.equal(pre.totals.contractMinor,250000);
assert.equal(pre.totals.allocationMinor,900000);
assert.equal(pre.totals.openingMinor,200000);
assert.equal(pre.totals.transferMinor,10000);
assert.equal(pre.added,7);
const commit={action:'import',records,digest:pre.digest,expectedRevision:0};
await assert.rejects(call({...commit,digest:'invalid'}),/differs from preview/);
const [a,b]=await Promise.all([call(commit),call(commit)]);
assert.equal(a.added+b.added,7,'concurrent retries insert once');
assert.equal((await call({action:'state'})).records.length,7);
const db=storage.snapshot();assert(!JSON.stringify([...db]).includes('Example receipt'));assert(!JSON.stringify([...db]).includes('source:abc'));
const conflict=await call({action:'preview',records:[{...one,amountMinor:100000}]});assert.equal(conflict.conflicts.length,1);
const alias=await call({action:'preview',records:[{...one,id:'new-id'}]});assert.equal(alias.conflicts.length,1);
await assert.rejects(call({action:'preview',records:[one,one]}),/Duplicate ID/);
const changed={...one,amountMinor:100050};
await assert.rejects(call({action:'correct',id:one.id,record:changed,reason:'Verify statement',expectedVersion:1,expectedRevision:0}),/changed/);
await assert.rejects(call({action:'correct',id:one.id,record:changed,reason:'',expectedVersion:1,expectedRevision:1}),/required/);
await call({action:'correct',id:one.id,record:changed,reason:'Verify statement',expectedVersion:1,expectedRevision:1});
const state=await call({action:'state'});assert.equal(state.totals.netMinor,90049);
assert.equal(state.records.find(x=>x.id===one.id).version,2);
await call({action:'archive',id:one.id,archived:true,reason:'Duplicate payment under review',expectedVersion:2,expectedRevision:2});
assert.equal((await call({action:'state'})).totals.cashInMinor,0);
assert.equal((await call({action:'state'})).totals.archived,1);
await call({action:'archive',id:one.id,archived:false,reason:'Verified unique',expectedVersion:3,expectedRevision:3});
assert.equal((await call({action:'state'})).totals.cashInMinor,100050);
const hist=await call({action:'history'});assert.equal(hist.entries.length,4);assert.equal(hist.entries[2].before.amountMinor,100051);assert.equal(hist.entries[2].after.amountMinor,100050);
const raw=JSON.stringify({action:'state'}), internal='https://finance-ledger.internal/action';
const iReq=signature=>new Request(internal,{method:'POST',headers:{'Content-Type':'application/json',...(signature?{'X-UGT-Ledger-Internal':signature}:{})},body:raw});
assert.equal((await financeStorage(storage,iReq(null),env)).status,403);
assert.equal((await financeStorage(storage,iReq('fake'),env)).status,403);
assert.equal((await financeStorage(storage,iReq(mac(env.SESSION_SECRET,'finance-ledger-request:'+raw)),env)).status,200);
const ns={get:()=>({fetch:(url,init)=>financeStorage(storage,new Request(url,init),env)}),idFromName:x=>{assert.equal(x,'control-finance-ledger-v1');return x}};
const runtime={...env,UGT_RATE_LIMITER:ns},owner={email:'owner@example.test',version:2,token:'signed-superadmin'};
const route='https://urbangangtour.co.ke/admin/finance-ledger';
const action=(origin='https://urbangangtour.co.ke',header='1')=>new Request(route+'/action',{method:'POST',headers:{Origin:origin,'X-UGT-Finance':header,'Content-Type':'application/json'},body:raw});
assert.equal((await handleFinance(new Request(route),null,runtime)).status,303);
assert.equal((await handleFinance(action(),null,runtime)).status,401);
assert.equal((await handleFinance(action(),{...owner,email:'staff@example.test'},runtime)).status,403);
assert.equal((await handleFinance(action(),{...owner,version:1},runtime)).status,403);
assert.equal((await handleFinance(action('https://attacker.test'),owner,runtime)).status,403);
assert.equal((await handleFinance(action(undefined,'0'),owner,runtime)).status,403);
assert.equal((await handleFinance(action(),owner,{...runtime,UGT_RATE_LIMITER:null})).status,503);
const resp=await handleFinance(action(),owner,runtime);assert.equal(resp.status,200);assert.equal(resp.headers.get('Cache-Control'),'private, no-store');assert.equal((await resp.json()).totals.cashInMinor,100050);
const html=await financeScreen().text();assert.match(html,/Not a consolidated balance or profit/);assert.match(html,/id="import-file"/);assert.match(html,/Save reviewed records/);
new Function(html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1]);
console.log('Finance ledger fixtures pass: validation, exact cents, classification, duplicate/conflict check, serialized concurrent import, encrypted state, correction/archive audit, no-DB private owner gate and origin check, UI script.');
