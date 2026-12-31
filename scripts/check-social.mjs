import assert from 'node:assert/strict';
import {socialAction} from '../social/service.mjs';
import {handleSocial} from '../social/gateway.mjs';
class Store{
 rows=new Map();alarm=undefined;queue=Promise.resolve();
 async get(k){return this.rows.get(k)}
 async put(k,v){this.rows.set(k,v)}
 async delete(k){this.rows.delete(k)}
 async list({prefix='',limit=Infinity}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit))}
 async getAlarm(){return this.alarm}
 async setAlarm(t){this.alarm=t}
 transaction(fn){const r=this.queue.then(()=>fn(this));this.queue=r.catch(()=>{});return r}
}
const now=Date.now(),env={SESSION_SECRET:'local-only',CONTROL_ROOM_APPROVER:'fixture@example.org'};
const s=new Store(),act=(action,args={},session='session1')=>socialAction(s,env,{action,...args,session});
const sent=[],rawFetch=globalThis.fetch;
let latest='message1',outbound=false,old=false,providerMode='accept';
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url);
 if(u.host==='api.instagram.com'){assert.equal(opt.body.get('redirect_uri'),'https://urbangangtour.co.ke/admin/social/callback/instagram');return Response.json({data:[{access_token:'short-secret-token',user_id:'12345',permissions:'instagram_business_basic,instagram_business_manage_messages'}]})}
 assert.equal(u.host,'graph.instagram.com');
 if(u.pathname==='/access_token')return Response.json({access_token:'long-secret-token',expires_in:5184000});
 assert.equal(opt.headers.Authorization,'Bearer long-secret-token');
 if(u.pathname==='/v27.0/me')return Response.json({user_id:'12345',id:'54321',username:'fixture_ugt',account_type:'BUSINESS'});
 if(u.pathname==='/v27.0/me/conversations')return Response.json({data:[{id:'conversation1',updated_time:new Date(now).toISOString()}],paging:{next:'not-followed',cursors:{after:'cursor1'}}});
 if(u.pathname==='/v27.0/conversation1')return Response.json({messages:{data:[{id:latest,created_time:new Date(now-(old?90000000:3000)).toISOString()}]}});
 if(u.pathname==='/v27.0/'+latest)return Response.json({id:latest,created_time:new Date(now-(old?90000000:3000)).toISOString(),from:{id:outbound?'12345':'67890',username:outbound?'fixture_ugt':'fixture_guest'},to:{data:[{id:outbound?'67890':'12345'}]},message:'School tour request'});
 if(u.pathname==='/v27.0/12345/messages'){
  sent.push(JSON.parse(opt.body));if(providerMode==='unknown')return new Response('',{status:504});return Response.json({message_id:'sent-fixture'});
 }
 throw Error('Unexpected fixture URL '+u.pathname);
};
try{
 await assert.rejects(act('configure',{appId:'1234567',secret:'fixture-secret-123456'}),/confirm/i);
 await act('configure',{appId:'1234567',secret:'fixture-secret-123456',confirm:true});
 const c=await act('connect',{profile:'ugt'}),u=new URL(c.url),state=u.searchParams.get('state');
 assert.equal(u.origin,'https://www.instagram.com');assert.equal(u.searchParams.get('scope'),'instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,instagram_business_content_publish');
 await assert.rejects(act('callback',{state,code:'fixture-code'},'other-session'),/expired/i);
 await act('callback',{state,code:'fixture-code'});
 await assert.rejects(act('callback',{state,code:'fixture-code'}),/expired/i);
 const x=await act('state');assert.equal(x.accounts.length,1);assert.equal(x.accounts[0].profile,'ugt');assert.equal(x.accounts[0].username,'fixture_ugt');
 assert(!JSON.stringify(x).includes('long-secret-token'));assert(!JSON.stringify([...s.rows]).includes('long-secret-token'));assert(!JSON.stringify([...s.rows]).includes('fixture-secret-123456'));
 const id=x.accounts[0].id,rows=await act('inbox',{id});
 const desk=await act('desk-list',{id});assert.equal(desk.rows.length,1);
 const opened=await act('desk-thread',{ref:desk.rows[0].ref});assert.equal(opened.counts.incoming,1);assert.equal(opened.messages[0].name,'fixture_guest');assert.equal(opened.attempts.length,0);
 await assert.rejects(act('desk-thread',{ref:desk.rows[0].ref},'other-session'),/review/i);
 await assert.rejects(act('desk-list',{id,allowedAccount:'0'.repeat(64),allowedProfile:'ugt',allowedProvider:'instagram'}),/not authorized/i);

 await assert.rejects(act('thread',{ref:rows.rows[0].ref},'other-session'),/review/i);
 assert((await act('inbox',{id,cursor:rows.next})).rows.length);
 const r=await act('thread',{ref:rows.rows[0].ref});assert.equal(r.messages[0].text,'School tour request');assert(r.reply);
 let draft=await act('review',{ref:r.reply,text:'Thanks for reaching out.'});assert.equal(sent.length,0);assert.equal(draft.to,'fixture_guest');
 await assert.rejects(act('approve',{ticket:draft.ticket}),/confirm/i);
 latest='message2';await assert.rejects(act('approve',{ticket:draft.ticket,confirm:true}),/changed/i);assert.equal(sent.length,0);
 latest='message1';draft=await act('review',{ref:r.reply,text:'Thanks for reaching out.'});
 const first=await act('approve',{ticket:draft.ticket,confirm:true});assert.equal(first.status,'accepted');assert.equal(sent.length,1);
 const auditDesk=await act('desk-thread',{ref:desk.rows[0].ref});assert.equal(auditDesk.attempts.length,1);assert.equal(auditDesk.attempts[0].status,'accepted');assert.equal(auditDesk.attempts[0].actor,'Control Room');assert.equal(auditDesk.attempts[0].text,sent[0].message.text);

 assert.deepEqual(sent[0],{recipient:{id:'67890'},message:{text:'Thanks for reaching out.'}});
 assert.equal((await act('approve',{ticket:draft.ticket,confirm:true})).status,'accepted');assert.equal(sent.length,1);
 const different=await act('review',{ref:r.reply,text:'Different text'});
 await assert.rejects(act('approve',{ticket:different.ticket,confirm:true}),/already/i);
 old=true;assert.equal((await act('thread',{ref:rows.rows[0].ref})).reply,null);old=false;
 outbound=true;assert.equal((await act('thread',{ref:rows.rows[0].ref})).reply,null);outbound=false;
 latest='message3';const other=await act('thread',{ref:rows.rows[0].ref}),nextDraft=await act('review',{ref:other.reply,text:'Another answer'});
 await assert.rejects(act('approve',{ticket:nextDraft.ticket,confirm:true}),/wait/i);
 await new Promise(resolve=>setTimeout(resolve,1600));providerMode='unknown';
 assert.equal((await act('approve',{ticket:nextDraft.ticket,confirm:true})).status,'unknown');
 assert.equal((await act('approve',{ticket:nextDraft.ticket,confirm:true})).status,'unknown');assert.equal(sent.length,2);
 const website='https://urbangangtour.co.ke/admin/social';
 const fakeLive={fetch:()=>Response.json({ok:true,email:'staff@example.org',scope:'super_admin'})};
 const fakeEnv={...env,UGT_RATE_LIMITER:{}};
 assert.equal((await handleSocial(new Request(website),null,fakeLive,fakeEnv,{})).status,303);
 assert.equal((await handleSocial(new Request(website),{token:'fixture',email:'staff@example.org',id:'staff'},fakeLive,fakeEnv,{})).status,403);
 assert.equal((await handleSocial(new Request(website+'/action',{method:'POST',headers:{Origin:'https://other.example'}}),{token:'fixture'},fakeLive,fakeEnv,{})).status,403);
 console.log('PASS Instagram OAuth state, per-profile encrypted credentials, pagination, exact inbound reply review, 24h and latest-message enforcement, pacing, replay/unknown guard and owner authorization.');
}finally{globalThis.fetch=rawFetch}
