// Regression for the exact retained Worker ticket integrity patch. Offline only.
// Usage: node scripts/check-retained-ticket-integrity.mjs /path/to/original-worker.js
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const plan=JSON.parse(readFileSync(new URL('../docs/reconstruction-2027/ticket-integrity-compiled-anchors.json',import.meta.url),'utf8'));
const source=readFileSync(process.argv[2],'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex');
assert.equal(hash(source),plan.shaBefore);
assert.equal(source.length,plan.oldLength);
function patched(s){return plan.replacements.reduce((v,a)=>v.replaceAll(a.old,a.new),s)}
for(const a of plan.replacements)assert.equal(source.split(a.old).length-1,a.count);
const next=patched(source);
assert.equal(next.length,plan.newLength);
assert.equal(hash(next),plan.shaAfter);
function extract(anchorIndex,indent){
 const pos=source.indexOf(plan.replacements[anchorIndex].old);
 const start=source.lastIndexOf('\n'+indent+'async function ',pos);
 const end=source.indexOf('\n'+indent+'__name(',pos);
 assert(start>=0&&end>pos);
 return patched(source.slice(start,end));
}
const gateConstructor=new Function('d','e','f','g','h','i','j','k','l','m','r','t','u','s','__name',extract(0,'          ')+';return v');
let row={code:'TEST',order_id:'ORD-FIXTURE',event_id:'fixture',marketplace_event_id:null,order_status:'partially_refunded',ticket_refund_policy:'allocated',ticket_fulfillment_status:null,voided_at:null,used_at:null};
const audits=[];
const query=async(sql,args)=>{
 if(sql.startsWith('INSERT')){audits.push(JSON.parse(args[0]));return []}
 assert(sql.startsWith('UPDATE'));
 assert(sql.includes("COALESCE(to_jsonb(o)->>'ticket_fulfillment_status','')<>'refund_review'"));
 if(!row.used_at&&!row.voided_at&&row.ticket_fulfillment_status!=='refund_review'&&(['paid','fulfilled'].includes(row.order_status)||(row.order_status==='partially_refunded'&&row.ticket_refund_policy==='allocated'))){row.used_at='2027-01-01T00:00:00Z';return [{...row}]}
 return [];
};
const gate=gateConstructor({NextResponse:{json:x=>x},after:()=>{}},{createHash:()=>({update:()=>({digest:()=>'fixture'})})},{XD:async()=>true,z9:()=>true,f7:()=>1,rb:()=>1},{o:()=>true},{if:()=>true,Nr:()=>1},{codeAuthentic:()=>true,ensureTicketSchema:async()=>{},getTicket:async()=>({...row})},{hasDb:()=>true,q:query},{RK:()=>{}},{o:async()=>({ok:true,value:{code:'TEST',eventId:'fixture',eventKind:'tour'}})},{mc:()=>''},'fixture_event_predicate',async()=>true,async()=>({holder:'fixture'}),async()=>true,x=>x);
assert.equal((await gate({})).result,'valid');
assert.equal((await gate({})).result,'used');
row={...row,used_at:null,ticket_fulfillment_status:'refund_review'};
assert.deepEqual(await gate({}),{result:'invalid',reason:'ticket_review'});
assert.equal(row.used_at,null);
row.used_at='date';
assert.deepEqual(await gate({}),{result:'invalid',reason:'ticket_review'});
assert.deepEqual(audits.map(a=>a.result),['valid','used','invalid','invalid']);
const confidenceConstructor=new Function('d','e',extract(3,'          ')+';return f');
for(const [count,job,marker,expected] of [[2,null,null,'ready'],[3,null,null,'review'],[1,null,null,'review'],[2,'blocked',null,'review'],[0,'queued',null,'preparing'],[2,null,'refund_review','review'],[null,null,null,'unknown']]){
 const q=async sql=>{if(sql.includes('COUNT')){if(count===null)throw Error();return [{count}]}return job?[{effect:'tickets',status:job}]:[]};
 const r=await confidenceConstructor({q},{Uj:()=>true})({id:'ORD-X',status:'paid',items:[{id:'ticket:fixture:0',qty:2}],ticket_fulfillment_status:marker});
 assert.equal(r.tickets,expected);
}
for(const [j,arg] of [[6,'a2'],[7,'a3']]){
 const f=new Function(arg,plan.replacements[j].new);
 assert.equal(f({order_status:'partially_refunded',ticket_refund_policy:'allocated'}),true);
 assert.equal(f({order_status:'partially_refunded',ticket_refund_policy:'allocated',ticket_fulfillment_status:'refund_review'}),false);
 assert.equal(f({order_status:'paid',voided_at:'2027'}),false);
 assert.equal(f({order_status:'paid',ticket_fulfillment_status:'refund_review'}),false);
}
const mintConstructor=new Function('f','w','i','j','k','u','console',extract(4,'        ')+';return y');
const ticket=(position,event='fixture')=>({order_id:'ORD-X',position,of_count:2,event_id:event,marketplace_event_id:null});
for(const [label,rows,status,expected] of [['exact',[ticket(1),ticket(2)],'paid',2],['surplus',[ticket(1),ticket(2),ticket(3)],'paid',null],['bad_position',[ticket(1),ticket(3)],'paid',null],['wrong_event',[ticket(1,'other'),ticket(2)],'paid',null],['review',[],'refund_review',0],['new',[],'paid',2]]){
 let actions=[],code=0;
 const query=async(sql,args)=>{actions.push(sql.split(' ')[0]);if(sql.startsWith('SELECT status'))return {rows:status==='refund_review'?[]:[{status}]};if(sql.startsWith('SELECT *'))return {rows};if(sql.startsWith('INSERT'))return {rows:[{code:args[0]}]};return {rows:[]}};
 const pool={connect:async()=>({query,release:()=>{}}),end:async()=>{}};
 const mint=mintConstructor({db:()=>pool},async()=>{},{A$:async()=>({fixture:{tiers:[{name:'fixture'}]}})},{_B:async()=>null},{DE:()=>null},()=>String(++code),{log:()=>{}});
 const run=()=>mint({id:'ORD-X',status:'paid',items:[{id:'ticket:fixture:0',qty:2}]});
 if(expected===null){await assert.rejects(run,/ticket_entitlement_mismatch/);assert.equal(actions.at(-1),'ROLLBACK')}
 else {assert.equal((await run()).length,expected);assert.equal(actions.at(-1),'COMMIT')}
 assert.equal(actions.filter(x=>x==='INSERT').length,label==='new'?2:0);
 assert(!actions.includes('DELETE'));
}
console.log('Retained Worker gate, readiness, entitlement and mint fixture checked (no DB or network).');
