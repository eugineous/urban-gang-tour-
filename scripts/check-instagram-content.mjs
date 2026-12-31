import assert from 'node:assert/strict';
import {socialAction} from '../social/service.mjs';
class Store{
 rows=new Map();alarm=undefined;queue=Promise.resolve();
 async get(k){return this.rows.get(k)} async put(k,v){this.rows.set(k,v)} async delete(k){this.rows.delete(k)}
 async list({prefix='',limit=Infinity}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit))}
 async getAlarm(){return this.alarm} async setAlarm(t){this.alarm=t}
 transaction(fn){const r=this.queue.then(()=>fn(this));this.queue=r.catch(()=>{});return r}
}
const original=globalThis.fetch,now=Date.now,base=now();let elapsed=0,hidden=false,owner='12345',caption='Original comment',replied=false,status='FINISHED',unknown=false,limited=true;
Date.now=()=>base+elapsed;
const env={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'fixture@example.org'},s=new Store(),act=(action,args={},session='session1')=>socialAction(s,env,{action,...args,session});
const calls=[],photo='https://urbangangtour.co.ke/design-assets/hero.jpg',scopes='instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments,instagram_business_content_publish';
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url),p=u.pathname;
 if(u.host==='api.instagram.com')return Response.json({data:[{access_token:'short-secret-token',user_id:'12345',permissions:limited?'instagram_business_basic,instagram_business_manage_messages':scopes}]});
 assert.equal(u.host,'graph.instagram.com');
 if(p==='/access_token')return Response.json({access_token:'long-secret-token',expires_in:5184000});
 if(p==='/v27.0/me')return Response.json({user_id:'12345',id:'54321',username:'fixture_ugt',account_type:'BUSINESS'});
 if(p==='/v27.0/12345/media'&&opt.method!=='POST')return Response.json({data:[{id:'999991',owner:{id:'12345'},caption:'UGT post'},{id:'999990',owner:{id:'45678'}}]});
 if(p==='/v27.0/999991')return Response.json({id:'999991',owner:{id:owner},caption:'UGT post',is_comment_enabled:true});
 if(p==='/v27.0/999991/comments')return Response.json({data:[{id:'999992',media:{id:'999991'},hidden,from:{id:'333333',username:'guest'},text:caption,timestamp:'2026-12-31T08:00:00Z'},{id:'999994',media:{id:'999991'},hidden:false,from:{id:'12345',username:'fixture_ugt'},text:'Own comment'}]});
 if(p==='/v27.0/999992/replies'&&opt.method!=='POST')return Response.json({data:replied?[{id:'98765',from:{id:'12345',username:'fixture_ugt'}}]:[]});
 if(p==='/v27.0/999992/replies'){calls.push(['reply',JSON.parse(opt.body)]);return Response.json({id:'999995'});}
 if(p==='/v27.0/12345/media'){calls.push(['prepare',JSON.parse(opt.body)]);return Response.json({id:'999993'});}
 if(p==='/v27.0/999993')return Response.json({status_code:status});
 if(p==='/v27.0/12345/media_publish'){calls.push(['publish',JSON.parse(opt.body)]);return unknown?new Response('',{status:504}):Response.json({id:'999996'});}
 throw Error('Unexpected fixture path '+p);
};
async function connect(){const c=await act('connect',{profile:'ugt'});await act('callback',{state:new URL(c.url).searchParams.get('state'),code:'fixture-code'});return (await act('state')).accounts[0]}
try{
 await act('configure',{appId:'1234567',secret:'fixture-secret-123456',confirm:true});
 let a=await connect();assert.equal(a.capabilities.comments,false);assert.equal(a.capabilities.publish,false);
 let list=await act('instagram-posts',{id:a.id});assert.equal(list.rows.length,1);await assert.rejects(act('instagram-comments',{ref:list.rows[0].ref}),/permission/i);
 limited=false;a=await connect();assert.equal(a.capabilities.comments,true);assert.equal(a.capabilities.publish,true);
 list=await act('instagram-posts',{id:a.id});const post=list.rows[0].ref;
 await assert.rejects(act('instagram-comments',{ref:post},'other'),/review/i);
 let comments=await act('instagram-comments',{ref:post});assert(comments.rows[0].ref);assert.equal(comments.rows[1].ref,null);
 hidden=true;assert.equal((await act('instagram-comments',{ref:post})).rows[0].ref,null);hidden=false;
 owner='45678';await assert.rejects(act('instagram-comments',{ref:post}),/owner/i);owner='12345';
 const draft=await act('instagram-review',{kind:'comment',ref:comments.rows[0].ref,text:'Thanks!'});assert.equal(calls.length,0);
 await assert.rejects(act('instagram-approve',{ticket:draft.ticket}),/confirm/i);
 caption='Altered';await assert.rejects(act('instagram-approve',{ticket:draft.ticket,confirm:true}),/changed/i);caption='Original comment';
 replied=true;await assert.rejects(act('instagram-approve',{ticket:draft.ticket,confirm:true}),/already/i);replied=false;
 assert.equal((await act('instagram-approve',{ticket:draft.ticket,confirm:true})).status,'accepted');assert.equal((await act('instagram-approve',{ticket:draft.ticket,confirm:true})).status,'accepted');assert.equal(calls.length,1);
 elapsed+=2000;
 const params={kind:'photo',id:a.id,text:'Test photo',rightsConfirmed:true,image:photo};
 await assert.rejects(act('instagram-review',{...params,rightsConfirmed:false}),/rights|consent/i);
 await assert.rejects(act('instagram-review',{...params,image:'https://other.example/image.jpg'}),/UGT|JPEG/i);
 const p=await act('instagram-review',params);
 assert.equal((await act('instagram-approve',{ticket:p.ticket,confirm:true})).status,'prepared');
 assert.equal((await act('instagram-approve',{ticket:p.ticket,confirm:true})).status,'prepared');assert.equal(calls.length,2);
 elapsed+=2000;status='IN_PROGRESS';assert.equal((await act('instagram-approve',{ticket:p.ticket,confirm:true,publishPrepared:true})).status,'prepared');
 elapsed+=61000;status='FINISHED';assert.equal((await act('instagram-approve',{ticket:p.ticket,confirm:true,publishPrepared:true})).status,'accepted');
 assert.equal((await act('instagram-approve',{ticket:p.ticket,confirm:true,publishPrepared:true})).status,'accepted');assert.deepEqual(calls.map(x=>x[0]),['reply','prepare','publish']);
 console.log('PASS Instagram scope capabilities, ownership, comment eligibility, explicit preparation/publication, duplicate controls');
}finally{Date.now=now;globalThis.fetch=original}
