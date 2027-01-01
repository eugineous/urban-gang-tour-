import test from 'node:test';
import assert from 'node:assert/strict';
import {socialAction} from '../social/service.mjs';
import {seal,mac,unseal} from '../control-approval.mjs';
const env={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'fixture@example.test'},key=mac(env.SESSION_SECRET,'social-v1:fixture@example.test'),aid='a'.repeat(64),bid='b'.repeat(64);
function fixture(provider='facebook'){
 const values=new Map(),s={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),delete:async k=>values.delete(k),list:async({prefix='',limit=100})=>new Map([...values].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async f=>f(s),getAlarm:async()=>null,setAlarm:async()=>{}};
 const account={id:aid,provider,profile:'ugt',username:'UGT fixture',userId:'123',scopedId:'123',token:'fixture-token',proof:'fixture-proof',expires:Date.now()+86400000*30,capabilities:{posts:true,comments:true,publish:true}};
 values.set('account:'+aid,{until:0,box:seal(key,account)});values.set('account:'+bid,{until:0,box:seal(key,{...account,id:bid,profile:'personal',username:'Other fixture'})});
 const act=(action,args={})=>socialAction(s,env,{action,session:'owner-fixture',...args});
 let mode='inbound',writes=0;const calls=[];
 const fake=async(url,opt={})=>{const u=new URL(url),p=u.pathname.replace('/v27.0/','');calls.push({path:p,method:opt.method||'GET'});let from=mode==='outbound'?'123':'777',to=mode==='outbound'?'777':'123';
 const m={id:'message-fixture',created_time:new Date(Date.now()-(mode==='stale'?90000000:3000)).toISOString(),from:{id:from,name:'Fixture contact',username:'fixture_contact'},to:{data:mode==='group'?[{id:to},{id:'888'}]:[{id:to}]},...(mode==='media'?{}:{message:'Question about a tour'})};
 if(p==='123/conversations'||p==='me/conversations')return Response.json({data:[{id:'thread-fixture',updated_time:m.created_time,participants:{data:[{id:'123',name:'UGT fixture',username:'ugt_fixture'},{id:'777',name:'Fixture contact',username:'fixture_contact'}]}}]});
 if(p==='thread-fixture/messages')return Response.json({data:[m],paging:{next:'not-followed',cursors:{after:'cursor-fixture'}}});
 if(p==='thread-fixture')return Response.json({messages:{data:[m]}});
 if(p==='message-fixture')return Response.json(m);
 if(p==='123/messages'){writes++;return Response.json({message_id:'fixture-accepted',recipient_id:'777'});}
 throw Error('Unexpected fixture path '+p);
 };
 return {s,values,account,act,fake,calls,setMode:x=>mode=x,writes:()=>writes};
}
for(const provider of ['facebook','instagram'])test(provider+' desk yields a signed latest-message reply from the already-loaded thread, with no duplicate read and no send until confirmed',async t=>{
 const f=fixture(provider);t.mock.method(globalThis,'fetch',f.fake);const rows=await f.act('desk-list',{id:aid}),thread=await f.act('desk-thread',{ref:rows.rows[0].ref});
 assert(thread.reply);assert.equal(f.writes(),0);assert.equal(f.calls.filter(x=>x.path==='thread-fixture'||x.path==='thread-fixture/messages').length,1);
 const ref=unseal(key,thread.reply);assert.equal(ref.kind,'reply');assert.equal(ref.account,aid);assert.equal(ref.recipient,'777');
 const reviewed=await f.act('review',{ref:thread.reply,text:'Thanks for the enquiry.'});assert.equal(reviewed.to.includes('Fixture contact')||reviewed.to.includes('fixture_contact'),true);assert.equal(f.writes(),0);
 await assert.rejects(f.act('approve',{ticket:reviewed.ticket}),/confirm/i);assert.equal(f.writes(),0);
 const sent=await f.act('approve',{ticket:reviewed.ticket,confirm:true});assert.equal(sent.status,'accepted');assert.equal(f.writes(),1);
 const again=await f.act('desk-thread',{ref:rows.rows[0].ref});assert.equal(again.reply,null);assert.equal(again.attempts[0].text,'Thanks for the enquiry.');
 const retained=(await f.act('state')).recent[0];assert.equal(retained.recipient.includes('Fixture contact')||retained.recipient.includes('fixture_contact'),true);assert.equal(retained.text,'Thanks for the enquiry.');assert.equal(retained.providerReplyId,'fixture-accepted');
});
test('desk history, stale/multirecipient/media/outbound latest messages never expose a reply ref',async t=>{
 const f=fixture();t.mock.method(globalThis,'fetch',f.fake);const first=(await f.act('desk-list',{id:aid})).rows[0];
 for(const mode of ['stale','group','media','outbound']){f.setMode(mode);assert.equal((await f.act('desk-thread',{ref:first.ref})).reply,null,mode);}
 f.setMode('inbound');const current=await f.act('desk-thread',{ref:first.ref});assert(current.next);assert.equal((await f.act('desk-thread',{ref:current.next})).reply,null);
 await assert.rejects(f.act('desk-thread',{ref:first.ref,allowedAccount:bid,allowedProvider:'facebook',allowedProfile:'personal'}),/not authorized/i);
 assert.equal(f.writes(),0);
});
