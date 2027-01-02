import test from 'node:test';
import assert from 'node:assert/strict';
import {socialAction,socialWebhook} from '../social/service.mjs';
import {handleSocial,socialStorage} from '../social/gateway.mjs';
import {shoutClassify,shoutSources,retainShoutout} from '../social/shout-outs.mjs';
import {seal,unseal,mac} from '../control-approval.mjs';
const env={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'owner@example.test'},key=mac(env.SESSION_SECRET,'social-v1:'+env.CONTROL_ROOM_APPROVER);
const now=Date.now(),aid='a'.repeat(64),bid='b'.repeat(64),cid='c'.repeat(64),did='d'.repeat(64);
function fixture(){
 const values=new Map();let tail=Promise.resolve();const s={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),delete:async k=>values.delete(k),list:async({prefix='',limit=100,startAfter=''})=>new Map([...values].filter(([k])=>k.startsWith(prefix)&&k>startAfter).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit)),transaction:f=>{const result=tail.then(()=>f(s));tail=result.catch(()=>{});return result;},getAlarm:async()=>null,setAlarm:async()=>{}};
 const accounts=[[aid,'facebook','ugt','566453709891462','UGT Page'],[bid,'instagram','ugt','102','urban_newsgang'],[cid,'facebook','personal','732739453247112','Eugine Page'],[did,'instagram','personal','104','eugine.micah']].map(([id,provider,profile,userId,username])=>({id,provider,profile,userId,scopedId:userId,username,token:'fixture-token',proof:'fixture-proof',capabilities:{posts:true,comments:true},expires:now+30*86400000}));
 for(const a of accounts)values.set('account:'+a.id,{until:0,box:seal(key,a)});
 const act=(action,args={})=>socialAction(s,env,{action,session:'owner-fixture',...args});
 return {values,s,accounts,act};
}
const explicit='Please give a shout-out to the amazing community on the show!';
test('classification demands affirmative on-air intent and excludes ambiguous, private, contact details and minors',()=>{
 assert.equal(shoutClassify(explicit),'eligible');assert.equal(shoutClassify('Nisalimie kwa show please!'),'eligible');
 for(const text of ['Please shout out to my friend','Shout out on TV, I am 15','Read my message on air, call me 0729123456','Please shout out my password on TV','Please shout out to my student on the show','Please do not shout out on the show','Please give a shout-out on air to name@example.org'])assert.equal(shoutClassify(text),'review',text);
 assert.equal(shoutClassify('Private booking request'),'ignore');
});
test('verified signed webhook collects exact eligible messages only, dedupe and frozen idempotent EAT archive preserve new arrivals',async()=>{
 const f=fixture(),secret='fixture-signing-secret-12345';
 for(const a of f.accounts.filter(a=>a.provider==='facebook'))f.values.delete('account:'+a.id);
 await f.act('configure',{provider:'facebook',appId:'12345',secret,confirm:true});
 for(const a of f.accounts.filter(a=>a.provider==='facebook'))f.values.set('account:'+a.id,{until:0,box:seal(key,a)});
 const hook=await f.act('webhook-configure',{provider:'facebook',confirm:true});
 const challenge=await socialWebhook(f.s,new Request('https://social.internal/webhook/facebook?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+hook.token),env);assert.equal(challenge.status,200);
 const msg=(mid,text,at=now-1000,recipient='566453709891462',sender='999',name='Fixture Name')=>({sender:{id:sender,name},recipient:{id:recipient},timestamp:at,message:{mid,text}});
 const body=(messages,account='566453709891462')=>JSON.stringify({object:'page',entry:[{id:account,messaging:messages}]});
 const post=(text,sig=mac(secret,text))=>socialWebhook(f.s,new Request('https://social.internal/webhook/facebook',{method:'POST',body:text,headers:{'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+sig}}),env);
 const raw=body([msg('one',explicit,now-4000),msg('two','Shout out on the show, I am 15!'),msg('three','My private enquiry is confidential'),msg('wrong',explicit,now-3000,'102'),msg('self',explicit,now-3000,'566453709891462','566453709891462')]);
 assert.equal((await post(raw,mac('wrong',raw))).status,403);
 assert.equal((await f.act('shout-list')).rows.length,0);assert.equal((await post(raw)).status,200);assert.equal((await post(raw)).status,200);
 await post(body([msg('one','Please shout out on live TV to my team',now-2000,'732739453247112','998','Second Name')],'732739453247112'));
 const batch=await f.act('shout-list');assert.equal(batch.sources.length,4);assert.equal(batch.rows.length,2);assert.equal(batch.rows[0].text,explicit);assert.equal(batch.rows[0].name,'Fixture Name');assert.equal(batch.rows[0].at,now-4000);assert.equal(batch.reviewCount,1);assert.notEqual(batch.rows[0].id,batch.rows[1].id);
 const held=[...f.values].filter(([k])=>k.startsWith('shout:')).map(([k,v])=>unseal(key,v.box));
 assert(!JSON.stringify(held).includes('I am 15'));assert(!JSON.stringify(held).includes('private enquiry'));assert(!JSON.stringify(held).includes('999'));
 await post(body([msg('new','Please give a shout-out on air to a fantastic team',now-500)]));
 await assert.rejects(f.act('shout-done',{snapshot:batch.snapshot,confirm:true,session:'other'}),/exact batch/);
 await assert.rejects(f.act('shout-done',{snapshot:batch.snapshot}),/exact batch/);
 assert.equal((await f.act('shout-list')).rows.length,3);
 const done=await f.act('shout-done',{snapshot:batch.snapshot,confirm:true});assert.equal(done.archived,2);assert.equal(done.showDate,new Date(Date.now()+3*3600000).toISOString().slice(0,10));
 const after=await f.act('shout-list');assert.equal(after.rows.length,1);assert.match(after.rows[0].text,/fantastic team/);
 const retry=await f.act('shout-done',{snapshot:batch.snapshot,confirm:true});assert.equal(retry.archived,0);assert.equal(retry.already,2);
 const archived=await f.act('shout-history',{date:done.showDate});assert.equal(archived.rows.length,2);assert.equal(archived.rows[0].text,explicit);assert.equal(archived.rows[0].status,'read');
 await post(raw);assert.equal((await f.act('shout-list')).rows.length,1);
 await assert.rejects(f.act('shout-list',{allowedAccount:aid}),/Owner access/);
});
test('bounded owner history scan reuses one account list across continuation, no sends, never retains unrelated, outbound or group messages',async t=>{
 const f=fixture(),calls=[];
 const text='Please shout out to our team on the show!';
 const fake=async(url,opt={})=>{assert(!opt.method||opt.method==='GET');const u=new URL(url),p=u.pathname.replace('/v27.0/','');calls.push(p);
 const m=(id,body,from='999',to=['566453709891462'])=>({id,created_time:new Date(now-1000).toISOString(),from:{id:from,name:'Provider Sender'},to:{data:to.map(id=>({id}))},message:body});
 if(p==='566453709891462/conversations')return Response.json({data:[{id:'threadOne',participants:{data:[{id:'566453709891462',name:'UGT Page'},{id:'999',name:'Provider Sender'}]}},{id:'threadTwo',participants:{data:[{id:'566453709891462',name:'UGT Page'},{id:'999',name:'Provider Sender'}]}}]});
 if(p==='threadOne/messages')return Response.json({data:[m('safe',text),m('private','A private unrelated message'),m('outbound',text,'566453709891462',['999']),m('group',text,'999',['566453709891462','888'])]});
 if(p==='threadTwo/messages')return Response.json({data:[m('later','Please shout out on the show to another team')]});
 throw Error('Unexpected '+p);};
 t.mock.method(globalThis,'fetch',fake);
 const a=await f.act('shout-scan',{id:aid});assert(a.cursor);assert.equal(a.status.loaded,4);assert.equal((await f.act('shout-list')).rows.length,1);
 const b=await f.act('shout-scan',{id:aid,cursor:a.cursor});assert.equal(b.cursor,null);assert.equal(calls.filter(x=>x==='566453709891462/conversations').length,1);
 const rows=(await f.act('shout-list')).rows;assert.equal(rows.length,2);assert(rows.some(x=>x.name==='Provider Sender'&&x.text===text));
 await assert.rejects(f.act('shout-scan',{id:cid,cursor:a.cursor}),/Start the source scan/);
 // A second grant assigned to the same profile/provider must not be guessed.
 const dupe='e'.repeat(64);f.values.set('account:'+dupe,{until:0,box:seal(key,{...f.accounts[0],id:dupe,username:'Wrong duplicate'})});
 await assert.rejects(f.act('shout-scan',{id:aid}),/exact active profile/);
 assert.equal((await f.act('shout-list')).rows.length,0);assert.equal((await f.act('shout-list')).sources[0].status,'ambiguous-account');
});
test('owner route and archive action are protected by existing role and origin gates',async()=>{
 const f=fixture();const e={...env,UGT_RATE_LIMITER:{idFromName:x=>x,get:()=>({fetch:(url,opt)=>socialStorage(f.s,new Request(url,opt),env)})}};
 const base='https://urbangangtour.co.ke',current={email:env.CONTROL_ROOM_APPROVER,id:'owner',token:'fixture',exp:now+600000};
 const req=path=>new Request(base+path),live=scope=>({fetch:()=>Response.json({ok:true,scope,email:env.CONTROL_ROOM_APPROVER})});
 assert.equal((await handleSocial(req('/admin/social/shout-outs'),null,live('super_admin'),e,{})).status,303);
 assert.equal((await handleSocial(req('/admin/social/shout-outs'),current,live('staff'),e,{})).status,403);
 const ok=await handleSocial(req('/admin/social/shout-outs'),current,live('super_admin'),e,{});assert.equal(ok.status,200);assert.match(await ok.text(),/Done reading/);assert.match(ok.headers.get('Cache-Control'),/no-store/);
 const wrong=new Request(base+'/admin/social/action',{method:'POST',headers:{Origin:'https://evil.example','X-Tour-Social':'1','Content-Type':'application/json'},body:JSON.stringify({action:'shout-done'})});assert.equal((await handleSocial(wrong,current,live('super_admin'),e,{})).status,403);
});

test('public comment scan uses existing owned-post verification for both platforms; hidden, private, nested, foreign and minor items are excluded',async t=>{
 const f=fixture(),calls=[],text='Please give a shout-out to the community on the show!';
 const fake=async(url,opt={})=>{assert(!opt.method||opt.method==='GET');const u=new URL(url),p=u.pathname.replace('/v27.0/','');calls.push(p);const stamp=new Date(now-1000).toISOString();
 if(p==='566453709891462/published_posts')return Response.json({data:[{id:'566453709891462_55',from:{id:'566453709891462'},message:'Owned Page post'}]});
 if(p==='566453709891462_55')return Response.json({id:p,from:{id:'566453709891462'},is_published:true,message:'Owned Page post'});
 if(p==='566453709891462_55/comments')return Response.json({data:[{id:'fb1',from:{id:'999',name:'FB public'},message:text,created_time:stamp,can_comment:true,is_private:false,is_hidden:false},{id:'fb2',from:{id:'998',name:'Hidden'},message:text,created_time:stamp,can_comment:true,is_private:false,is_hidden:true},{id:'fb3',from:{id:'998'},message:text,created_time:stamp,can_comment:true,is_private:true,is_hidden:false}]});
 if(p==='102/media')return Response.json({data:[{id:'12345',owner:{id:'102'},caption:'Owned media'}]});
 if(p==='12345')return Response.json({id:p,owner:{id:'102'},caption:'Owned media',is_comment_enabled:true});
 if(p==='12345/comments')return Response.json({data:[{id:'1',from:{id:'999',username:'ig_public'},text,timestamp:stamp,hidden:false,media:{id:'12345'}},{id:'2',from:{id:'998',username:'hidden'},text,timestamp:stamp,hidden:true,media:{id:'12345'}},{id:'3',from:{id:'998',username:'foreign'},text,timestamp:stamp,hidden:false,media:{id:'123'}},{id:'4',from:{id:'998',username:'minor'},text:'Shout out on TV, I am 14',timestamp:stamp,hidden:false,media:{id:'12345'}}]});
 throw Error('Unexpected '+p);};
 t.mock.method(globalThis,'fetch',fake);await f.act('shout-scan',{id:aid,kind:'comment'});await f.act('shout-scan',{id:bid,kind:'comment'});const list=await f.act('shout-list');
 assert.equal(list.rows.length,2);assert(list.rows.every(r=>r.kind==='comment'&&r.text===text));assert.deepEqual(new Set(list.rows.map(r=>r.name)),new Set(['FB public','ig_public']));assert.equal(list.reviewCount,1);assert.equal(calls.filter(p=>p==='566453709891462_55/comments').length,1);assert.equal(calls.filter(p=>p==='12345/comments').length,1);
});

test('75-row batch remains oldest-first and later retained entries survive exact archive; public webhook requires visibility proof',async()=>{
 const f=fixture(),secret='fixture-signing-secret-12345';
 for(const a of f.accounts.filter(a=>a.provider==='facebook'))f.values.delete('account:'+a.id);
 await f.act('configure',{provider:'facebook',appId:'12345',secret,confirm:true});
 for(const a of f.accounts.filter(a=>a.provider==='facebook'))f.values.set('account:'+a.id,{until:0,box:seal(key,a)});
 const hook=await f.act('webhook-configure',{provider:'facebook',confirm:true});
 await socialWebhook(f.s,new Request('https://social.internal/webhook/facebook?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+hook.token),env);
 const stamp=now-100000;
 const data={object:'page',entry:[{id:'566453709891462',messaging:Array.from({length:80},(_,i)=>({sender:{id:'999',name:'Fixture name'},recipient:{id:'566453709891462'},timestamp:stamp+i*1000,message:{mid:'batch-'+i,text:'Please shout out on the show to team '+i}})),changes:[{field:'feed',value:{item:'comment',verb:'add',comment_id:'c-public',post_id:'566453709891462_55',parent_id:'566453709891462_55',is_private:false,is_hidden:false,from:{id:'999',name:'Public comment'},created_time:Math.floor(now/1000)-1,message:'Please shout out on the show to our public community'}},{field:'feed',value:{item:'comment',verb:'add',comment_id:'c-unproven',post_id:'566453709891462_55',parent_id:'566453709891462_55',from:{id:'999'},created_time:Math.floor(now/1000)-1,message:'Please shout out on the show to unverified comment'}}]}]};
 const raw=JSON.stringify(data);assert.equal((await socialWebhook(f.s,new Request('https://social.internal/webhook/facebook',{method:'POST',body:raw,headers:{'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+mac(secret,raw)}}),env)).status,200);
 const batch=await f.act('shout-list');assert.equal(batch.rows.length,75);assert.equal(batch.more,true);assert.match(batch.rows[0].text,/team 0$/);assert.match(batch.rows[74].text,/team 74$/);
 const done=await f.act('shout-done',{snapshot:batch.snapshot,confirm:true});assert.equal(done.archived,75);
 const remaining=(await f.act('shout-list')).rows;assert.equal(remaining.length,6);assert.equal(remaining.filter(r=>r.kind==='comment').length,1);assert(!remaining.some(r=>r.text.includes('unverified')));
});

test('item ticket archive and pin/unpin are exact, idempotent and preserve both concurrent changes with new arrivals',async()=>{
 const f=fixture(),secret='fixture-signing-secret-12345';
 for(const a of f.accounts.filter(a=>a.provider==='facebook'))f.values.delete('account:'+a.id);
 await f.act('configure',{provider:'facebook',appId:'12345',secret,confirm:true});
 for(const a of f.accounts.filter(a=>a.provider==='facebook'))f.values.set('account:'+a.id,{until:0,box:seal(key,a)});
 const hook=await f.act('webhook-configure',{provider:'facebook',confirm:true});await socialWebhook(f.s,new Request('https://social.internal/webhook/facebook?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+hook.token),env);
 async function push(mid,at){const raw=JSON.stringify({object:'page',entry:[{id:'566453709891462',messaging:[{sender:{id:'999',name:'Example'},recipient:{id:'566453709891462'},timestamp:at,message:{mid,text:'Please shout out on the show to team '+mid}}]}]});return socialWebhook(f.s,new Request('https://social.internal/webhook/facebook',{method:'POST',body:raw,headers:{'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+mac(secret,raw)}}),env);}
 await push('one',now-3000);await push('two',now-2000);const batch=await f.act('shout-list'),first=batch.rows[0];assert.equal(batch.rows.length,2);assert(first.itemTicket);
 await assert.rejects(f.act('shout-item-done',{ticket:first.itemTicket}),/Confirm/);assert.equal((await f.act('shout-list')).rows.length,2);
 await assert.rejects(f.act('shout-pin',{ticket:first.itemTicket,pinned:true,session:'wrong'}),/exact item/);
 const pinned=await f.act('shout-pin',{ticket:first.itemTicket,pinned:true});assert(pinned.item.pinned);assert.equal((await f.act('shout-important')).rows[0].status,'unread');
 await push('new',now-1000);
 const [done,againPin]=await Promise.all([f.act('shout-item-done',{ticket:first.itemTicket,confirm:true}),f.act('shout-pin',{ticket:first.itemTicket,pinned:true})]);assert.equal(done.archived,1);assert.equal(againPin.pinned,true);
 const important=(await f.act('shout-important')).rows;assert.equal(important.length,1);assert.equal(important[0].id,first.id);assert.equal(important[0].status,'read');assert.equal(important[0].showDate,batch.showDate);
 const unread=(await f.act('shout-list')).rows;assert.equal(unread.length,2);assert(unread.some(r=>r.text.endsWith('new')));assert(!unread.some(r=>r.id===first.id));
 assert.equal((await f.act('shout-item-done',{ticket:first.itemTicket,confirm:true})).already,1);
 await f.act('shout-pin',{ticket:important[0].itemTicket,pinned:false});assert.equal((await f.act('shout-important')).rows.length,0);
 const history=(await f.act('shout-history',{date:batch.showDate})).rows;assert.equal(history[0].id,first.id);assert.equal(history[0].pinned,false);
 const bulk=await f.act('shout-done',{snapshot:batch.snapshot,confirm:true});assert.equal(bulk.archived,1);assert.equal(bulk.already,1);assert.equal((await f.act('shout-list')).rows.length,1);
});

test('exact authorized brand source rejects lone unrelated account, cross-profile and forged provider handle without capture',async()=>{
 const f=fixture();
 assert.equal(shoutSources(f.accounts).filter(s=>s.account).length,4);
 const [fb,ig,pfb,pig]=f.accounts;
 const other={...pfb,userId:'943097435560756',scopedId:'943097435560756',username:'Unrelated Page'};
 const otherIg={...pig,username:'unrelated_example'};
 assert(!shoutSources([other,otherIg]).some(s=>s.account));
 assert(!shoutSources([{...fb,profile:'personal'},{...ig,profile:'personal'}]).some(s=>s.account));
 assert(!shoutSources([{...pfb,userId:'123456',scopedId:'123456'}]).some(s=>s.account));
 for(const a of [other,otherIg]) {
  const safe=await retainShoutout({}, {get:()=>{throw Error('unauthorized read')},put:()=>{throw Error('unauthorized write')}},a,{kind:'message',id:'fixture',text:explicit,at:now,toIds:[a.userId]});
  assert.equal(safe,false);
 }
 f.values.set('account:'+pfb.id,{until:0,box:seal(key,other)});
 await assert.rejects(f.act('shout-scan',{id:pfb.id}),/exact active profile/);
});

test('legacy history and Important hide unidentified/other-brand records, stale tickets cannot expose or mutate',async()=>{
 const f=fixture(),date=new Date(now+3*3600000).toISOString().slice(0,10),stamp=String(now-1000).padStart(15,'0');
 const put=(k,v)=>f.values.set(k,{until:0,box:seal(key,v)});
 const other='f'.repeat(64),good='1'.repeat(64),wrong='2'.repeat(64),missing='3'.repeat(64),foreign='4'.repeat(64);
 const base={provider:'facebook',profile:'ugt',username:'UGT Page',at:now-1000,status:'read',showDate:date,pinned:true,kind:'message'};
 for(const row of [{...base,id:good,account:aid,text:'verified'}, {...base,id:wrong,account:aid,username:'Other name',text:'UNVERIFIED_NAME'}, {...base,id:missing,account:aid,provider:undefined,text:'NO_PROVIDER'}, {...base,id:foreign,account:other,text:'FOREIGN_BRAND'}]){
  put('shout:item:'+row.id,row);
  put('shout:important:'+stamp+':'+row.id,{id:row.id,account:row.account});
  put('shout:archive:'+date+':'+stamp+':'+row.id,{id:row.id,account:row.account});
 }
 const history=await f.act('shout-history',{date}),important=await f.act('shout-important');
 assert.deepEqual(history.rows.map(r=>r.id),[good]);assert.deepEqual(important.rows.map(r=>r.id),[good]);
 const ticket=history.rows[0].itemTicket;
 f.values.delete('account:'+aid);
 assert.equal((await f.act('shout-history',{date})).rows.length,0);
 assert.equal((await f.act('shout-important')).rows.length,0);
 assert.deepEqual(await f.act('shout-item-done',{ticket,confirm:true}),{archived:0,already:0,skipped:1,showDate:date,item:null});
 await assert.rejects(f.act('shout-pin',{ticket,pinned:false}),/Stored item unavailable/);
 assert.equal(unseal(key,f.values.get('shout:item:'+good).box).pinned,true);
 assert.equal(f.values.has('shout:item:'+foreign),true);
 for(const id of [wrong,missing,foreign])assert.equal(f.values.has('shout:item:'+id),true);
});
