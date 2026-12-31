// Isolated service tests with fake clock and provider. No external mail is sent.
import assert from 'node:assert/strict';
import {mailAction,optOutEmail} from '../mail/service.mjs';
import {mac,seal} from '../control-approval.mjs';
class Storage{
 rows=new Map();alarm=undefined;queue=Promise.resolve();
 async get(k){return this.rows.get(k)}
 async put(k,v){if(typeof k==='object')for(const [a,b] of Object.entries(k))this.rows.set(a,b);else this.rows.set(k,v)}
 async delete(k){this.rows.delete(k)}
 async list({prefix='',limit=Infinity,reverse=false}={}){let rows=[...this.rows].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b));if(reverse)rows.reverse();return new Map(rows.slice(0,limit))}
 async getAlarm(){return this.alarm}
 async setAlarm(t){this.alarm=t}
 transaction(fn){const result=this.queue.then(()=>fn(this));this.queue=result.catch(()=>{});return result}
}
const env={SESSION_SECRET:'test-only',CONTROL_ROOM_APPROVER:'fixture@example.org',RESEND_API_KEY:'mock'};
const tick=(ms=1001)=>{now+=ms}, realNow=Date.now, realFetch=globalThis.fetch;
let now=Date.parse('2027-01-01T02:00:00Z'),sent=[],providerLimit=false;
Date.now=()=>now;
globalThis.fetch=async(url,init)=>{
 assert.equal(url,'https://api.resend.com/emails');
 const data=JSON.parse(init.body);sent.push({email:data.to[0],data,at:now,key:init.headers['Idempotency-Key']});
 assert.equal(data.to.length,1);
 if(providerLimit)return new Response('',{status:429,headers:{'Retry-After':'120'}});
 return Response.json({id:'mock'});
};
const action=(storage,action,data={})=>mailAction(storage,env,{action,origin:'https://urbangangtour.co.ke',session:'test-session',...data});
const input={id:'official',from:'admin@urbangangtour.co.ke',subject:'Opted-in newsletter',body:'Hello from UGT'};
const list=n=>Array.from({length:n},(_,i)=>'school'+i+'@example.org').join('\n');
const review=(s,to,extra={})=>action(s,'review',{...input,to,consent:true,...extra});
async function approve(s,d){return (await action(s,'approve',{ticket:d.ticket})).job}
try{
 const s=new Storage();
 await assert.rejects(review(s,list(100),{consent:false}),/permission/);
 await assert.rejects(review(s,list(101)),/100 distinct/);
 await assert.rejects(review(s,'invalid'),/email addresses/);
 const draft=await review(s,list(100)+'\nSCHOOL0@example.org');
 assert.equal(draft.job.entries.length,100);
 assert.equal(sent.length,0);
 const first=await approve(s,draft);
 assert.equal((await approve(s,draft)).id,first.id);
 await assert.rejects(approve(s,await review(s,'another@example.org',{subject:'Different'})),/Daily limit/);
 const token=seal(mac(env.SESSION_SECRET,'mail-unsubscribe-v1'),{email:'school0@example.org'});
 assert.equal(optOutEmail(env.SESSION_SECRET,token),'school0@example.org');
 assert.equal(optOutEmail(env.SESSION_SECRET,token+'tamper'),null);
 await action(s,'unsubscribe',{token});
 const n=await action(s,'next',{id:first.id});
 assert.equal(n.job.entries[0].status,'unsubscribed');
 assert.equal(n.job.entries[1].status,'accepted');
 assert.equal(sent.length,1);
 const pacing=await action(s,'next',{id:first.id});
 assert(pacing.retryAfterMs>=1000);assert.equal(sent.length,1);
 tick();await action(s,'next',{id:first.id});
 assert.equal(sent.length,2);
 await action(s,'cancel',{id:first.id});
 tick();await action(s,'next',{id:first.id});assert.equal(sent.length,2);
 const duplicate=await review(s,list(100));tick(900001);
 const repeated=await review(s,list(100));assert.equal((await approve(s,repeated)).id,first.id);
 // new storage for multi-campaign pacing/429.
 const s2=new Storage();
 const a=await approve(s2,await review(s2,'a@example.org,b@example.org'));
 const b=await approve(s2,await review(s2,'c@example.org,d@example.org',{subject:'Different'}));
 sent=[];
 const claims=await Promise.all([action(s2,'next',{id:a.id}),action(s2,'next',{id:b.id})]);
 assert.equal(sent.length,1);assert(claims.some(x=>x.retryAfterMs>0));
 tick();providerLimit=true;
 const results=await action(s2,'next',{id:b.id});
 assert(results.halt&&results.retryAfterMs===120000);
 assert.equal(sent.length,2);
 providerLimit=false;tick(119999);
 assert((await action(s2,'next',{id:a.id})).retryAfterMs>0);assert.equal(sent.length,2);
 tick(2);await action(s2,'next',{id:a.id});assert.equal(sent.length,3);
 // Approval on previous day must not allow >100 attempts on current day.
 const s3=new Storage();
 const old=await approve(s3,await review(s3,list(100)));
 tick(86400000);
 const today=await approve(s3,await review(s3,'extra@example.org',{subject:'Next day'}));
 sent=[];
 for(let i=0;i<100;i++){tick();let r=await action(s3,'next',{id:old.id});assert(!r.halt)}
 assert.equal(sent.length,100);
 tick();
 const capped=await action(s3,'next',{id:today.id});
 assert(capped.halt&&/Daily sending limit/.test(capped.reason));assert.equal(sent.length,100);
 console.log('PASS: 100 distinct recipients, opt-in/validation, approval replay, 7-day group duplicate hold, opt-out, private copies, cross-job pacing, cancel, provider Retry-After and actual daily quota.');
}finally{Date.now=realNow;globalThis.fetch=realFetch}
