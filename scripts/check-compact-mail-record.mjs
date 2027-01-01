import test from 'node:test';
import assert from 'node:assert/strict';
import {mailAction} from '../mail/service.mjs';
import {mac,seal} from '../control-approval.mjs';
const env={SESSION_SECRET:'fixture',CONTROL_ROOM_APPROVER:'owner@example.org'};
const key=mac(env.SESSION_SECRET,'mail-v1:'+env.CONTROL_ROOM_APPROVER);
test('retained mail detail returns only exact stored approved body and normalized record, no provider requests, expired records are unavailable',async t=>{
 const now=Date.now(),record={id:'fixture',subject:'Fixture subject',from:'owner@example.org',created:now,body:'Exact approved fixture text',reply:{thread:'private-ref'},entries:[{email:'recipient@example.org',status:'accepted'}],theme:'classic',group:false,internal:'never expose'};
 const rows=new Map([['job:fixture',{until:now+10000,box:seal(key,record)}],['job:expired',{until:now-100,box:seal(key,{...record,id:'expired'})}]]),storage={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix,limit})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async f=>f(storage)};
 t.mock.method(globalThis,'fetch',async()=>{throw Error('No provider request permitted')});
 const act=id=>mailAction(storage,env,{action:'job_detail',id,session:'local',origin:'https://urbangangtour.co.ke'});
 const result=await act('fixture');assert.equal(result.body,record.body);assert.equal(result.reply,true);assert.equal(result.job.entries[0].status,'accepted');assert.equal(result.job.internal,undefined);assert.equal(result.job.reply,undefined);await assert.rejects(act('expired'),/expired or unavailable/);await assert.rejects(act('not-found'),/expired or unavailable/);
});
