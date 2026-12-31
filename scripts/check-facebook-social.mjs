import assert from 'node:assert/strict';
import {socialAction, socialAlarm} from '../social/service.mjs';
import {handleSocial} from '../social/gateway.mjs';
import {mac} from '../control-approval.mjs';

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
const now=Date.now(),secret='fixture-facebook-secret-123456',env={SESSION_SECRET:'local-only',CONTROL_ROOM_APPROVER:'fixture@example.org'};
const s=new Store(),act=(action,args={},session='session1')=>socialAction(s,env,{action,...args,session});
const scopes=['pages_show_list','pages_messaging','pages_manage_metadata','pages_read_engagement','pages_read_user_content','pages_manage_engagement','pages_manage_posts'],sent=[],rawFetch=globalThis.fetch;
const page='123450',page2='555550',guest='678901',pageToken='page-secret-token',pageToken2='other-page-token',userToken='user-long-token';
let redirectProbe=false,latest='m_fixture',old=false,outbound=false,group=false,providerMode='accept',badIdentity=false,badPermissions=false,deniedScopes=false,changedComment=false,pageReplied=false,wrongPost=false;
const post=page+'_90123',comment='90123_78901',created=new Date(now).toISOString();
const writeCalls=[];
globalThis.fetch=async(url,opt={})=>{
 const u=new URL(url);
 assert.equal(opt.redirect,'manual'); // Cloudflare 2024 compatibility mode does not support error.
 assert.equal(u.host,'graph.facebook.com');
 const path=u.pathname.replace('/v27.0/','');
 const bearer=opt.headers?.Authorization;
 if(path==='1234567'){assert.equal(bearer,'Bearer 1234567|'+secret);if(redirectProbe)return new Response('',{status:302,headers:{Location:'https://untrusted.example/secret-should-not-forward'}});return Response.json({id:'1234567',name:'Fixture app'})}
 if(path==='oauth/access_token'){
  assert.equal(u.searchParams.get('client_id'),'1234567');
  assert.equal(u.searchParams.get('client_secret'),secret);
  if(u.searchParams.get('grant_type')==='fb_exchange_token'){assert.equal(u.searchParams.get('fb_exchange_token'),'short-user-token');return Response.json({access_token:userToken,expires_in:5184000})}
  assert.equal(u.searchParams.get('redirect_uri'),'https://urbangangtour.co.ke/admin/social/callback/facebook');return Response.json({access_token:'short-user-token'});
 }
 if(path==='me/permissions'){assert.equal(bearer,'Bearer '+userToken);assert.equal(u.searchParams.get('appsecret_proof'),mac(secret,userToken));return Response.json({data:scopes.map(permission=>({permission,status:deniedScopes&&permission==='pages_messaging'?'declined':'granted'}))})}
 if(path==='me/accounts'){
  assert.equal(bearer,'Bearer '+userToken);
  if(u.searchParams.has('after'))return Response.json({data:[{id:page2,name:'Personal Creator Page',access_token:pageToken2,tasks:['MESSAGING']}]});
  return Response.json({data:[{id:page,name:'UGT Page',access_token:pageToken,tasks:['MESSAGING','MODERATE','CREATE_CONTENT']},{id:'88888',name:'Not granted',access_token:'never-store-this',tasks:['ANALYZE']}],paging:{next:'https://untrusted.example/never',cursors:{after:'pagecursor'}}});
 }
 if(path==='debug_token'){
  assert.equal(bearer,'Bearer 1234567|'+secret);
  const token=u.searchParams.get('input_token');
  assert([pageToken,pageToken2].includes(token));
  return Response.json({data:{type:'PAGE',profile_id:token===pageToken?page:page2,app_id:'1234567',is_valid:true,scopes:badPermissions?['pages_show_list']:scopes,expires_at:0,data_access_expires_at:Math.floor(now/1000)+30*86400}});
 }
 if(path==='me'){
  const token=bearer==='Bearer '+pageToken?pageToken:pageToken2;
  assert.equal(u.searchParams.get('appsecret_proof'),mac(secret,token));
  return Response.json({id:badIdentity?'88888':token===pageToken?page:page2,name:'UGT Page'});
 }
 assert.equal(bearer,'Bearer '+pageToken);assert.equal(u.searchParams.get('appsecret_proof'),mac(secret,pageToken));
 if(path===page+'/published_posts')return Response.json({data:[{id:post,from:{id:page},message:'Fixture public post',created_time:created},{id:'4444_55555',from:{id:'4444'},message:'Other Page'}]});
 if(path===post)return Response.json({id:post,from:{id:wrongPost?'4444':page},message:'Fixture public post',created_time:created,is_published:true});
 if(path===post+'/comments')return Response.json({data:[{id:comment,from:{id:guest,name:'Guest Name'},message:changedComment?'Changed text':'Question on the post',created_time:created,can_comment:true,is_hidden:false,is_private:false},{id:'888_999',from:{id:page,name:'Own Page'},message:'own reply',can_comment:true}]});
 if(path===comment+'/comments'){
  if(opt.method==='POST'){writeCalls.push({kind:'comment',body:JSON.parse(opt.body)});return Response.json({id:'fixture-comment-created'})}
  return Response.json({data:pageReplied?[{id:'existing-comment',from:{id:page}}]:[]});
 }
 if(path===page+'/feed'&&opt.method==='POST'){writeCalls.push({kind:'post',body:JSON.parse(opt.body)});return Response.json({id:page+'_new'})}
 if(path===page+'/conversations'){
  assert.equal(u.searchParams.get('platform'),'MESSENGER');
  return Response.json({data:[{id:'t_fixture',updated_time:new Date(now).toISOString()}],paging:{next:'https://untrusted.example/never',cursors:{after:'threadcursor'}}});
 }
 if(path==='t_fixture/messages')return Response.json({data:[{id:latest,created_time:new Date(now-(old?90000000:3000)).toISOString(),from:{id:outbound?page:guest,name:outbound?'UGT Page':'Guest Name'},to:{data:group?[{id:page},{id:'54321'}]:[{id:outbound?guest:page}]},message:'Can we book a school tour?'}]});
 if(path===page+'/messages'){
  sent.push(JSON.parse(opt.body));if(providerMode==='unknown')return new Response('',{status:504});
  if(providerMode==='rate')return Response.json({error:{code:613,message:'private raw error'}},{status:400});
  return Response.json({recipient_id:guest,message_id:'sent-fixture'});
 }
 throw Error('Unexpected fixture '+path);
};
try{
 // Existing Instagram credentials are separately configurable and survive.
 await act('configure',{appId:'9876543',secret:'fixture-ig-app-secret-123',confirm:true});
 await act('configure',{provider:'facebook',appId:'1234567',secret,confirm:true});
 assert.equal((await act('state')).configured,true);assert.equal((await act('state')).facebookConfigured,true);assert.equal((await act('verify-facebook-app')).verified,true);
 redirectProbe=true;await assert.rejects(act('verify-facebook-app'),e=>/unexpected redirect/.test(e.message)&&!e.message.includes('untrusted.example')&&!e.message.includes(secret));redirectProbe=false;
 let c=await act('connect',{provider:'facebook',profile:'ugt'}),url=new URL(c.url),state=url.searchParams.get('state');
 assert.equal(url.origin,'https://www.facebook.com');
 assert.equal(url.searchParams.get('redirect_uri'),'https://urbangangtour.co.ke/admin/social/callback/facebook');
 assert.equal(url.searchParams.get('scope'),scopes.join(','));
 await assert.rejects(act('callback',{provider:'facebook',state,code:'fixture-code'},'other-session'),/expired/i);
 await assert.rejects(act('callback',{provider:'instagram',state,code:'fixture-code'}),/expired/i);
 const r=await act('callback',{provider:'facebook',state,code:'fixture-code'});assert(r.pending);
 await assert.rejects(act('callback',{provider:'facebook',state,code:'fixture-code'}),/expired/i);
 let x=await act('state');assert.equal(x.accounts.length,0);assert.deepEqual(x.facebookPending.pages,[{id:page,name:'UGT Page'},{id:page2,name:'Personal Creator Page'}]);
 assert.equal((await act('state',{},'other-session')).facebookPending,null);
 assert(!JSON.stringify(x).includes(pageToken));assert(!JSON.stringify([...s.rows]).includes(pageToken));assert(!JSON.stringify([...s.rows]).includes(secret));
 await assert.rejects(act('select-facebook',{profile:'personal',page,confirm:true}),/expired/i);
 await assert.rejects(act('select-facebook',{profile:'ugt',page:'88888',confirm:true}),/authorized/i);
 await assert.rejects(act('select-facebook',{profile:'ugt',page}),/confirm/i);
 badIdentity=true;await assert.rejects(act('select-facebook',{profile:'ugt',page,confirm:true}),/identity/i);badIdentity=false;
 badPermissions=true;await assert.rejects(act('select-facebook',{profile:'ugt',page,confirm:true}),/authority/i);badPermissions=false;
 await act('select-facebook',{profile:'ugt',page,confirm:true});
 x=await act('state');assert.equal(x.facebookPending,null);assert.equal(x.accounts.length,1);assert.equal(x.accounts[0].provider,'facebook');
 const account=x.accounts[0];assert.equal(account.username,'UGT Page');assert.equal(account.profile,'ugt');
 await assert.rejects(act('configure',{provider:'facebook',appId:'1234567',secret,confirm:true}),/disconnect/i);
 assert.deepEqual(account.capabilities,{posts:true,comments:true,publish:true});
 const posts=await act('facebook-posts',{id:account.id});assert.equal(posts.rows.length,1);assert.equal(posts.rows[0].text,'Fixture public post');
 const comments=await act('facebook-comments',{ref:posts.rows[0].ref});assert.equal(comments.rows.length,2);assert(comments.rows[0].ref);assert.equal(comments.rows[1].ref,null);
 let reviewed=await act('facebook-review',{kind:'comment',ref:comments.rows[0].ref,text:'Thank you for asking!'});
 assert.equal(reviewed.to,'Guest Name');assert.equal(writeCalls.length,0);
 await assert.rejects(act('facebook-approve',{ticket:reviewed.ticket}),/confirm/i);
 changedComment=true;await assert.rejects(act('facebook-approve',{ticket:reviewed.ticket,confirm:true}),/changed/i);changedComment=false;
 wrongPost=true;await assert.rejects(act('facebook-approve',{ticket:reviewed.ticket,confirm:true}),/published/i);wrongPost=false;
 pageReplied=true;await assert.rejects(act('facebook-approve',{ticket:reviewed.ticket,confirm:true}),/already/i);pageReplied=false;
 assert.equal((await act('facebook-approve',{ticket:reviewed.ticket,confirm:true})).status,'accepted');
 assert.equal((await act('facebook-approve',{ticket:reviewed.ticket,confirm:true})).status,'accepted');
 assert.deepEqual(writeCalls,[{kind:'comment',body:{message:'Thank you for asking!'}}]);
 await new Promise(r=>setTimeout(r,1600));
 await assert.rejects(act('facebook-review',{kind:'post',id:account.id,text:'A post',link:'http://localhost/'}),/HTTPS/i);
 reviewed=await act('facebook-review',{kind:'post',id:account.id,text:'Book the tour',link:'https://urbangangtour.co.ke/book'});
 assert.equal(reviewed.to,'Public Page feed');assert.equal(writeCalls.length,1);
 assert.equal((await act('facebook-approve',{ticket:reviewed.ticket,confirm:true})).status,'accepted');
 reviewed=await act('facebook-review',{kind:'post',id:account.id,text:'Book the tour',link:'https://urbangangtour.co.ke/book'});
 assert.equal((await act('facebook-approve',{ticket:reviewed.ticket,confirm:true})).status,'accepted');
 assert.deepEqual(writeCalls[1],{kind:'post',body:{message:'Book the tour',link:'https://urbangangtour.co.ke/book',published:true}});assert.equal(writeCalls.length,2);
 await new Promise(r=>setTimeout(r,1600));
 const list=await act('inbox',{id:account.id});assert.equal((await act('inbox',{id:account.id,cursor:list.next})).rows.length,1);
 await assert.rejects(act('thread',{ref:list.rows[0].ref},'other-session'),/review/i);
 let thread=await act('thread',{ref:list.rows[0].ref});assert(thread.reply);assert.equal(thread.messages[0].text,'Can we book a school tour?');
 let draft=await act('review',{ref:thread.reply,text:'Let’s discuss your school.'});
 assert.equal(draft.from,'UGT Page');assert.equal(draft.to,'Guest Name');assert.equal(draft.provider,'facebook');assert.equal(sent.length,0);
 await assert.rejects(act('approve',{ticket:draft.ticket}),/confirm/i);
 latest='m_changed';await assert.rejects(act('approve',{ticket:draft.ticket,confirm:true}),/changed/i);
 latest='m_fixture';assert.equal((await act('approve',{ticket:draft.ticket,confirm:true})).status,'accepted');
 assert.deepEqual(sent[0],{messaging_type:'RESPONSE',recipient:{id:guest},message:{text:'Let’s discuss your school.'}});
 assert.equal((await act('approve',{ticket:draft.ticket,confirm:true})).status,'accepted');assert.equal(sent.length,1);
 old=true;assert.equal((await act('thread',{ref:list.rows[0].ref})).reply,null);old=false;
 outbound=true;assert.equal((await act('thread',{ref:list.rows[0].ref})).reply,null);outbound=false;
 group=true;assert.equal((await act('thread',{ref:list.rows[0].ref})).reply,null);group=false;
 latest='m_second';thread=await act('thread',{ref:list.rows[0].ref});draft=await act('review',{ref:thread.reply,text:'Another answer'});
 await assert.rejects(act('approve',{ticket:draft.ticket,confirm:true}),/wait/i);
 await new Promise(resolve=>setTimeout(resolve,1600));providerMode='unknown';
 assert.equal((await act('approve',{ticket:draft.ticket,confirm:true})).status,'unknown');
 assert.equal((await act('approve',{ticket:draft.ticket,confirm:true})).status,'unknown');assert.equal(sent.length,2);
 await new Promise(resolve=>setTimeout(resolve,1600));providerMode='rate';latest='m_third';thread=await act('thread',{ref:list.rows[0].ref});draft=await act('review',{ref:thread.reply,text:'Third answer'});
 assert.equal((await act('approve',{ticket:draft.ticket,confirm:true})).status,'declined');
 latest='m_fourth';thread=await act('thread',{ref:list.rows[0].ref});draft=await act('review',{ref:thread.reply,text:'Fourth answer'});
 await assert.rejects(act('approve',{ticket:draft.ticket,confirm:true}),/wait/i);
 // A second profile cannot import the same Page; another separate Page is allowed.
 c=await act('connect',{provider:'facebook',profile:'personal'});state=new URL(c.url).searchParams.get('state');
 await act('callback',{provider:'facebook',state,code:'fixture-code'});
 await assert.rejects(act('select-facebook',{profile:'personal',page,confirm:true}),/other profile/i);
 await act('select-facebook',{profile:'personal',page:page2,confirm:true});
 assert.equal((await act('state')).accounts.length,2);
 const second=(await act('state')).accounts.find(a=>a.profile==='personal');assert.equal(second.capabilities.publish,false);await assert.rejects(act('facebook-review',{kind:'post',id:second.id,text:'Not permitted'}),/permission/i);
 // Strict permission denial.
 c=await act('connect',{provider:'facebook',profile:'ugt'});state=new URL(c.url).searchParams.get('state');
 deniedScopes=true;await assert.rejects(act('callback',{provider:'facebook',state,code:'fixture-code'}),/permissions/i);deniedScopes=false;
 for(const a of (await act('state')).accounts)await act('disconnect',{id:a.id,confirm:true});
 assert.equal((await act('state')).configured,true);
 await act('configure',{provider:'facebook',appId:'1234567',secret,configId:'12345000',confirm:true});
 c=await act('connect',{provider:'facebook',profile:'ugt'});url=new URL(c.url);
 assert.equal(url.searchParams.get('config_id'),'12345000');assert.equal(url.searchParams.get('override_default_response_type'),'true');assert.equal(url.searchParams.has('scope'),false);
 // Actual gateway routing with owner check, local stub.
 const fakeLive={fetch:()=>Response.json({ok:true,email:env.CONTROL_ROOM_APPROVER,scope:'super_admin'})},calls=[];
 const fakeEnv={...env,UGT_RATE_LIMITER:{idFromName:n=>n,get:()=>({fetch:async(_,opts)=>{calls.push(JSON.parse(opts.body));return Response.json({ok:true,pending:true})}})}};
 const current={token:'fixture',email:env.CONTROL_ROOM_APPROVER,id:'session',exp:Date.now()+60000},root='https://urbangangtour.co.ke';
 const callback=await handleSocial(new Request(root+'/admin/social/callback/facebook?state=fixture-state&code=fixture-code'),current,fakeLive,fakeEnv,{});
 assert.equal(callback.status,303);assert.equal(callback.headers.get('Location'),'/admin/social?connection=pending-facebook');assert.equal(calls[0].provider,'facebook');
 assert.equal((await handleSocial(new Request(root+'/admin/social/callback/facebook'),null,fakeLive,fakeEnv,{})).status,303);
 const rejectedEnv={...fakeEnv,UGT_RATE_LIMITER:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({error:'never forward this raw error',connectionStage:'permissions'},{status:400})})}};
 const rejected=await handleSocial(new Request(root+'/admin/social/callback/facebook?state=fixture-state&code=fixture-code'),current,fakeLive,rejectedEnv,{});
 assert.equal(rejected.headers.get('Location'),'/admin/social?connection=failed&stage=permissions');
 const selection=await handleSocial(new Request(root+'/admin/social/action',{method:'POST',headers:{Origin:root,'X-Tour-Social':'1','Content-Type':'application/json'},body:JSON.stringify({action:'select-facebook',page,profile:'ugt',confirm:true})}),current,fakeLive,fakeEnv,{});
 assert(selection.ok);assert.equal(calls[1].action,'select-facebook');
 await socialAlarm(s);
 console.log('PASS Facebook secure select-page OAuth, scopes/roles/identity validation, session isolation, IG retained, live gateway fixture, reviewed reply 24h, duplicate/unknown guards, rate cooldown; reviewed public comment and post with target revalidation, capability checks and duplicate guards.');
}finally{globalThis.fetch=rawFetch}
