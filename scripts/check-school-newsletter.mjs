import assert from 'node:assert/strict';
import {mailAction,optOutEmail} from '../mail/service.mjs';
import {mac,seal} from '../control-approval.mjs';
const records=new Map;
const storage={
 async get(k){return records.get(k)},async put(k,v){records.set(k,v)},async delete(k){records.delete(k)},
 async transaction(fn){return fn(this)},
 async list({prefix='',limit=1000,startAfter,reverse=false}={}){let keys=[...records.keys()].filter(k=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).sort();if(reverse)keys.reverse();return new Map(keys.slice(0,limit).map(k=>[k,records.get(k)]))}
};
const env={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'fixture@example.org',ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture'};
const call=(action,args={})=>mailAction(storage,env,{action,session:'fixture-session',...args});
const rows=[{school:'Example High School',email:'teacher@example.org',source:'School administrator approved newsletter on 2026-12-31'}];
await assert.rejects(call('newsletter_import',{rows,consent:false}),/consent/i);
const created=await call('newsletter_import',{rows,consent:true});
assert.equal(created.added,1);
const list=await call('newsletter_list');
assert.equal(list.rows.length,1);
assert.equal(list.rows[0].school,rows[0].school);
assert.equal(list.rows[0].active,true);
assert.equal((await call('newsletter_import',{rows,consent:true})).added,0);
const key=mac(env.SESSION_SECRET,'mail-v1:'+env.CONTROL_ROOM_APPROVER);
for(const [id,provider,from] of [['schoolbox','zoho','admin@urbangangtour.co.ke'],['personal','gmail','person@example.org']])await storage.put('box:'+id,{until:0,box:seal(key,{id,provider,email:from,addresses:[from]})});
const newsletter={newsletter:true,id:'schoolbox',from:'admin@urbangangtour.co.ke',to:'teacher@example.org',subject:'Test school newsletter',body:'Test'};
await assert.rejects(call('review',{...newsletter,consent:false}),/permission/);
await assert.rejects(call('review',{...newsletter,id:'personal',from:'person@example.org',consent:true}),/official/);
const draft=await call('review',{...newsletter,consent:true});
assert.equal(draft.job.group,true);assert(draft.html.includes('Unsubscribe'));
let result=await call('newsletter_prepare',{emails:['teacher@example.org']});
assert.deepEqual(result.emails,['teacher@example.org']);
await call('newsletter_remove',{email:'teacher@example.org'});
assert.equal((await call('newsletter_list')).rows[0].active,false);
await assert.rejects(call('newsletter_prepare',{emails:['teacher@example.org']}),/subscrib/i);
await assert.rejects(call('review',{...newsletter,consent:true}),/subscrib/i);
assert.equal((await call('newsletter_import',{rows,consent:true})).added,0);
await assert.rejects(call('newsletter_prepare',{emails:['someone@example.org']}),/subscrib/i);
assert.equal(optOutEmail(env.SESSION_SECRET,seal(mac(env.SESSION_SECRET,'mail-unsubscribe-v1'),{email:'teacher@example.org'})),'teacher@example.org');
console.log('Newsletter consent, deduplication and unsubscribe controls passed');
