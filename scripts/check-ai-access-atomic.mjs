import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {opsAction,resource} from '../ai-ops/service.mjs';
const env={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'owner@example.test'};
const mail=[{id:'gmail-fixture',provider:'gmail',email:'owner@example.test',addresses:['owner@example.test','alias@example.test']},{id:'zoho-fixture',provider:'zoho',email:'admin@example.test',addresses:['admin@example.test']},{id:'send-only',provider:'official',email:'official@example.test',addresses:['official@example.test']}];
const ig={id:'a'.repeat(64),provider:'instagram',profile:'personal',username:'fixture_ig',expires:Date.now()+86400000,capabilities:{posts:true,comments:true}};
const fb={id:'b'.repeat(64),provider:'facebook',profile:'ugt',username:'Fixture Page',expires:Date.now()+86400000,capabilities:{posts:true,comments:true,publish:true}};
const expired={...ig,id:'c'.repeat(64),expires:Date.now()-1};
function setup(){
 const map=new Map();let tail=Promise.resolve(),mailAvailable=true,socialAvailable=true,accounts=[ig,fb,expired];
 const storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),list:async({prefix='',limit=100})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:fn=>{const next=tail.then(()=>fn(storage));tail=next.catch(()=>{});return next},getAlarm:async()=>null,setAlarm:async()=>{}};
 const call=x=>opsAction(storage,env,x,async()=>mailAvailable?Response.json({accounts:mail}):new Response('',{status:503}),async()=>socialAvailable?Response.json({accounts}):new Response('',{status:503}));
 const owner=(action,p={})=>call({owner:true,action,session:'owner',...p});
 const state=()=>owner('state');
 const configure=(p={})=>owner('configure_access',p);
 const full={enabled:true,mailboxes:mail.slice(0,2).map(a=>({id:a.id,from:a.email,canRead:true})),socialAccounts:[ig,fb].map(a=>({id:a.id,canReply:true})),financeLedger:true};
 const authorize=async()=>{const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect',code_verifier='v'.repeat(43),code_challenge=createHash('sha256').update(code_verifier).digest('base64url');const {client_id}=await call({action:'oauth_register',redirect_uris:[redirect_uri]});const {code}=await owner('oauth_grant',{client_id,redirect_uri,resource,response_type:'code',state:'fixture',code_challenge_method:'S256',code_challenge});return (await call({action:'oauth_exchange',client_id,redirect_uri,resource,grant_type:'authorization_code',code,code_verifier})).access_token};
 return {state,configure,full,authorize,call,owner,setMail:v=>{mailAvailable=v},setSocial:v=>{socialAvailable=v},setAccounts:v=>{accounts=v}};
}
test('one atomic access save grants exact selected connected accounts plus finance, unchanged save preserves OAuth',async()=>{
 const f=setup();const before=await f.state();assert.equal(before.config,null);assert.equal(before.mailAvailable,true);assert.equal(before.socialAvailable,true);assert.equal(typeof before.accessRevision,'string');
 const one=await f.configure({...f.full,expectedRevision:before.accessRevision});assert.equal(one.changed,true);assert.equal(one.connected,false);
 const token=await f.authorize();const current=await f.state();assert.equal(current.config.connected,true);assert.equal(current.config.financeLedger,true);assert.equal(current.config.mailboxes.length,2);assert.equal(current.config.socialAccounts.length,2);
 const two=await f.configure({...f.full,mailboxes:[...f.full.mailboxes].reverse(),socialAccounts:[...f.full.socialAccounts].reverse(),expectedRevision:current.accessRevision});assert.equal(two.changed,false);assert.equal(two.connected,true);assert.equal((await f.state()).accessRevision,current.accessRevision);assert.equal((await f.call({action:'authenticate',token})).ok,true);
 assert(!JSON.stringify(one).includes(token));
});
test('scope changes rotate OAuth once, stale revisions and duplicate/unsupported selections are rejected atomically',async()=>{
 const f=setup(),initial=await f.state();await f.configure({...f.full,expectedRevision:initial.accessRevision});const oldToken=await f.authorize(),current=await f.state();
 await assert.rejects(f.configure({...f.full,expectedRevision:initial.accessRevision}),/changed/i);
 for(const patch of [{mailboxes:[f.full.mailboxes[0],f.full.mailboxes[0]]},{mailboxes:[{id:'send-only',from:'official@example.test',canRead:true}]},{socialAccounts:[{id:expired.id,canReply:true}]},{socialAccounts:[{id:'d'.repeat(64),canReply:true}]},{financeLedger:undefined}])await assert.rejects(f.configure({...f.full,...patch,expectedRevision:current.accessRevision}));
 assert.equal((await f.state()).accessRevision,current.accessRevision);assert.equal((await f.call({action:'authenticate',token:oldToken})).ok,true);
 const next=await f.configure({...f.full,expectedRevision:current.accessRevision,financeLedger:false,mailboxes:[{id:mail[0].id,from:'alias@example.test',canRead:false}],socialAccounts:[{id:fb.id,canReply:false}]});
 assert.equal(next.changed,true);assert.equal(next.connected,false);assert.equal((await f.call({action:'authenticate',token:oldToken})).denied,true);
 const fresh=await f.authorize();assert.equal((await f.call({action:'authenticate',token:fresh})).financeLedger,false);
});
test('source outage preserves previously selected grants, blocks changing unavailable accounts, does not erase selections',async()=>{
 const f=setup(),before=await f.state();await f.configure({...f.full,expectedRevision:before.accessRevision});const token=await f.authorize();f.setMail(false);f.setSocial(false);const unavailable=await f.state();
 assert.equal(unavailable.mailAvailable,false);assert.equal(unavailable.socialAvailable,false);assert.equal(unavailable.config.mailboxes.length,2);assert.equal(unavailable.config.socialAccounts.length,2);
 await assert.rejects(f.configure({...f.full,mailboxes:[],expectedRevision:unavailable.accessRevision}),/unavailable/i);
 await assert.rejects(f.configure({...f.full,socialAccounts:[{id:fb.id,canReply:false}],expectedRevision:unavailable.accessRevision}),/unavailable/i);
 const unchanged=await f.configure({...f.full,expectedRevision:unavailable.accessRevision});assert.equal(unchanged.changed,false);assert.equal(unchanged.connected,true);assert.equal((await f.call({action:'authenticate',token})).ok,true);
 const limited=await f.configure({...f.full,expectedRevision:unavailable.accessRevision,financeLedger:false});assert.equal(limited.changed,true);assert.equal((await f.state()).config.mailboxes.length,2);assert.equal((await f.state()).config.socialAccounts.length,2);
});
test('expired/disconnected prior account cannot gain permission, optional unchanged grants retain truthful status',async()=>{
 const f=setup();const before=await f.state();await f.configure({...f.full,expectedRevision:before.accessRevision,socialAccounts:[{id:ig.id,canReply:false}]});
 f.setAccounts([]);const s=await f.state();assert.equal(s.socialAvailable,true);assert.equal(s.socialAccounts.length,0);
 await assert.rejects(f.configure({...f.full,expectedRevision:s.accessRevision,socialAccounts:[{id:ig.id,canReply:true}]}),/connected/i);
 const changed=await f.configure({...f.full,expectedRevision:s.accessRevision,socialAccounts:[{id:ig.id,canReply:false}],financeLedger:false});assert.equal(changed.changed,true);
 const n=await f.state();assert.equal(n.config.socialAccounts[0].canReply,false);assert.equal(n.socialAccounts.length,0);
});
test('single owner action revokes all authorisation and triage atomically, stale inactive forms cannot restore access',async()=>{
 const f=setup(),start=await f.state();await f.configure({...f.full,expectedRevision:start.accessRevision});const token=await f.authorize();
 await f.owner('workflow',{department:'inbox',mailbox:mail[0].id});await f.owner('workflow',{department:'social-triage',enabled:true});const active=await f.state();f.setSocial(false);
 const off=await f.configure({enabled:false,expectedRevision:active.accessRevision});assert.equal(off.active,false);const end=await f.state();assert.equal(end.config,null);assert.equal(end.watch.mailbox,null);assert.equal(end.watch.socialTriage,false);assert.equal((await f.call({action:'authenticate',token})).denied,true);
 await assert.rejects(f.configure({...f.full,expectedRevision:start.accessRevision}),/changed/i);
});
test('simultaneous stale submit is fenced; removed access automatically clears invalid triage selection',async()=>{
 const f=setup(),initial=await f.state();const outcomes=await Promise.allSettled([f.configure({...f.full,expectedRevision:initial.accessRevision}),f.configure({...f.full,financeLedger:false,expectedRevision:initial.accessRevision})]);assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
 const active=await f.state();await f.owner('workflow',{department:'inbox',mailbox:mail[0].id});await f.owner('workflow',{department:'social-triage',enabled:true});
 await f.configure({enabled:true,mailboxes:[],socialAccounts:[],financeLedger:true,expectedRevision:active.accessRevision});const end=await f.state();assert.equal(end.watch.mailbox,null);assert.equal(end.watch.socialTriage,false);
});
test('monitoring preferences save atomically with initial scopes; later monitoring changes preserve consent and invalid inboxes fail',async()=>{
 const f=setup(),s=await f.state();
 const selected={...f.full,expectedRevision:s.accessRevision,expectedWorkflowRevision:s.workflowRevision,workflows:{checks:true,share:true,socialTriage:true,mailbox:mail[1].id}};
 const first=await f.configure(selected);assert.equal(first.permissionsChanged,true);assert.equal(first.workflowChanged,true);
 const token=await f.authorize(),active=await f.state();assert.equal(active.watch.checks,true);assert.equal(active.watch.share,true);assert.equal(active.watch.mailbox,mail[1].id);assert.equal(active.watch.socialTriage,true);
 await assert.rejects(f.configure({...selected,expectedRevision:active.accessRevision,expectedWorkflowRevision:s.workflowRevision}),/changed/i);
 await assert.rejects(f.configure({...selected,expectedRevision:active.accessRevision,expectedWorkflowRevision:active.workflowRevision,workflows:{...selected.workflows,mailbox:'unknown'}}),/readable inbox/i);
 const next=await f.configure({...selected,expectedRevision:active.accessRevision,expectedWorkflowRevision:active.workflowRevision,workflows:{...selected.workflows,checks:false,socialTriage:false,mailbox:null}});
 assert.equal(next.changed,true);assert.equal(next.permissionsChanged,false);assert.equal(next.connected,true);
 assert.equal((await f.call({action:'authenticate',token})).ok,true);const end=await f.state();assert.equal(end.watch.checks,false);assert.equal(end.watch.mailbox,null);assert.equal(end.watch.socialTriage,false);assert.equal(end.accessRevision,active.accessRevision);
});
test('displayed identity mismatch cannot silently grant a renamed or reassigned account',async()=>{
 const f=setup(),before=await f.state();await f.configure({...f.full,expectedRevision:before.accessRevision});const s=await f.state();f.setAccounts([{...ig,username:'new identity'},fb]);
 await assert.rejects(f.configure({...f.full,expectedRevision:s.accessRevision,socialAccounts:[{id:ig.id,provider:'instagram',profile:'personal',username:'fixture_ig',canReply:true},{id:fb.id,canReply:true}]}),/identity changed/i);
 const next=await f.configure({...f.full,expectedRevision:s.accessRevision,socialAccounts:[{id:ig.id,provider:'instagram',profile:'personal',username:'new identity',canReply:true},{id:fb.id,canReply:true}]});assert.equal(next.permissionsChanged,true);assert.equal((await f.state()).config.socialAccounts[0].username,'new identity');
});
