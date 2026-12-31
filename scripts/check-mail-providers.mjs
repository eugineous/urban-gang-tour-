import test from 'node:test';
import assert from 'node:assert/strict';
import {mailAction} from '../mail/service.mjs';
import {mac,seal} from '../control-approval.mjs';
const env={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'owner@example.org',GOOGLE_OAUTH_CLIENT_ID:'fixture',GOOGLE_OAUTH_CLIENT_SECRET:'fixture',RESEND_API_KEY:'fixture'};
const key=mac(env.SESSION_SECRET,'mail-v1:'+env.CONTROL_ROOM_APPROVER),session='local-session',origin='https://urbangangtour.co.ke';
function fixture(){
 const rows=new Map();
 const storage={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix,limit})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async f=>f(storage)};
 const seed=(keyName,data,until=0)=>rows.set(keyName,{until,box:seal(key,data)});
 const act=(action,p={})=>mailAction(storage,env,{action,session,origin,...p});
 return {rows,seed,act};
}
test('only Gmail and Zoho configuration and mailboxes are shown, with history preserved',async()=>{
 const s=fixture();for(const provider of ['gmail','zoho','outlook'])s.seed('box:'+provider,{id:provider,provider,email:provider+'@example.org',addresses:[provider+'@example.org']});
 s.seed('app:outlook',{id:'fixture',secret:'secret-retained'});
 s.seed('job:outlook',{id:'old-job',subject:'Prior activity',created:Date.now(),entries:[]});
 const state=await s.act('state');assert.deepEqual(state.providers.map(p=>p.name),['gmail','zoho']);assert.ok(!state.accounts.some(a=>a.provider==='outlook'));assert.equal(state.jobs[0].subject,'Prior activity');assert.ok(s.rows.has('box:outlook')&&s.rows.has('app:outlook'));
});
test('Outlook new configuration, direct connect, prior callback, inbox and send review are blocked',async()=>{
 const s=fixture();const state='a'.repeat(8)+'-aaaa-aaaa-aaaa-'+ 'a'.repeat(12);
 s.seed('nonce:'+state,{provider:'outlook',origin,session},Date.now()+600000);
 s.seed('box:outlook',{id:'outlook',provider:'outlook',email:'outlook@example.org',addresses:['outlook@example.org']});
 await assert.rejects(s.act('provider',{provider:'outlook',clientId:'fixture',secret:'secret-retained'}),/Only Zoho/);
 await assert.rejects(s.act('connect',{provider:'outlook',code:'fixture-code'}),/Only Gmail and Zoho/);
 await assert.rejects(s.act('callback',{state,code:'fixture-code'}),/Only Gmail and Zoho/);
 await assert.rejects(s.act('inbox',{id:'outlook'}),/no longer supported/);
 await assert.rejects(s.act('review',{id:'outlook',from:'outlook@example.org',to:'x@example.org',subject:'x',body:'y'}),/no longer supported/);
 assert.ok(s.rows.has('box:outlook'));
});
