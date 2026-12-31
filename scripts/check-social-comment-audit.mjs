import test from 'node:test';import assert from 'node:assert/strict';
import {socialAction} from '../social/service.mjs';import {mac,seal,unseal} from '../control-approval.mjs';
const env={SESSION_SECRET:'fixture',CONTROL_ROOM_APPROVER:'fixture@example.org'},key=mac(env.SESSION_SECRET,'social-v1:fixture@example.org');
function fixture(provider,mode){
 const rows=new Map(),storage={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix='',limit=100})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async f=>f(storage),getAlarm:async()=>null,setAlarm:async()=>{}};
 const id='a'.repeat(64),other='b'.repeat(64),fb=provider==='facebook',post=fb?'123_456':'456',comment=fb?'456_789':'789',username='Fixture Page',account={id,provider,userId:'123',username,profile:'ugt',token:'fixture-token',proof:'fixture-proof',expires:Date.now()+30*86400000,capabilities:{posts:true,comments:true}};
 rows.set('account:'+id,{until:0,box:seal(key,account)});
 rows.set('account:'+other,{until:0,box:seal(key,{...account,id:other,profile:'personal'})});
 const signed=seal(key,{kind:fb?'fb-post':'ig-post',account:id,[fb?'post':'media']:post,session:'fixture-session',expires:Date.now()+60000});
 const scoped={allowedAccount:id,allowedProfile:'ugt',allowedProvider:provider};
 const act=(action,args={},scope=scoped)=>socialAction(storage,env,{action,session:'fixture-session',...scope,...args});
 const prefix=provider+'-',get=()=>act(prefix+'comments',{ref:signed});
 let writes=0;const fake=async(url,opt={})=>{const p=decodeURIComponent(new URL(url).pathname).replace('/v27.0/','');
 if(p===post)return Response.json(fb?{id:post,from:{id:'123'},is_published:true,message:'Post'}:{id:post,owner:{id:'123'},caption:'Post',is_comment_enabled:true});
 if(p===post+'/comments')return Response.json({data:[fb?{id:comment,from:{id:'777',name:'Guest'},message:'Hello',can_comment:true,is_private:false,is_hidden:false,created_time:'2026-12-31'}:{id:comment,from:{id:'777',username:'guest'},text:'Hello',timestamp:'2026-12-31',hidden:false,media:{id:post}}]});
 if(p===comment+(fb?'/comments':'/replies')){if(opt.method==='POST'){writes++;assert.equal(JSON.parse(opt.body).message,'Happy new year!');if(mode==='unknown')return new Response('',{status:504});if(mode==='declined')return Response.json({error:{code:10}},{status:403});return Response.json({id:'reply-1'})}return Response.json({data:[]});}
 throw Error('Unexpected fixture URL '+p);
 };
 return {get,act,prefix,rows,id,other,fake,signed,writes:()=>writes};
}
for(const provider of ['facebook','instagram'])for(const mode of ['accepted','unknown','declined'])test(provider+' '+mode+' comment records exact attempted reply and blocks duplicate composer',async t=>{
 const f=fixture(provider,mode);t.mock.method(globalThis,'fetch',f.fake);
 const row=(await f.get()).rows[0];assert(row.ref);assert.equal(row.attempt,null);
 const review=await f.act(f.prefix+'review',{kind:'comment',ref:row.ref,text:'Happy new year!'});assert.equal(f.writes(),0);
 const ack=await f.act(f.prefix+'approve',{ticket:review.ticket,confirm:true});assert.equal(ack.status,mode);
 assert.equal(f.writes(),1);const refreshed=(await f.get()).rows[0];
 assert.equal(refreshed.ref,null);assert.equal(refreshed.attempt.text,'Happy new year!');assert.equal(refreshed.attempt.actor,'Dot connector');assert.equal(refreshed.attempt.status,mode);
 assert.equal((await f.act(f.prefix+'approve',{ticket:review.ticket,confirm:true})).status,mode);assert.equal(f.writes(),1);
 const records=[...f.rows].filter(([k])=>k.startsWith('dispatch:')).map(([,v])=>unseal(key,v.box));assert.equal(records.length,1);assert.equal(records[0].replyText,'Happy new year!');assert.equal(records[0].providerReplyId,mode==='accepted'?'reply-1':undefined);
 await assert.rejects(f.act(f.prefix+'comments',{ref:f.signed},{allowedAccount:f.other,allowedProfile:'personal',allowedProvider:provider}),/not authorized/i);
 assert(!JSON.stringify([...f.rows]).includes('Happy new year!'));
});
