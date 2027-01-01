import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveSocialAttempt} from '../social/service.mjs';
const start=Date.parse('2027-01-02T00:00:00Z'),day=86400000;
function store(){const m=new Map();const get=async(_,k)=>m.get(k)??null,put=async(_,k,v)=>m.set(k,v);return{m,get,put,attempt:(a,k,n)=>reserveSocialAttempt({},get,put,a,k,n),clear:()=>m.delete('budget:pace')}}
test('100 combined messages/comments per account, 400 across 4, no fifth-account expansion',async()=>{
 const s=store(),kinds=['message','comment','instagram-comment'];
 for(let a=0;a<4;a++)for(let i=0;i<100;i++){s.clear();await s.attempt(String(a),kinds[i%3],start)}
 s.clear();await assert.rejects(s.attempt('0','message',start),/this account/);
 s.clear();await assert.rejects(s.attempt('extra','message',start),/Daily social reply limit/);
 for(let i=0;i<50;i++){s.clear();await s.attempt('0','post',start)}
 s.clear();await assert.rejects(s.attempt('0','instagram-photo',start),/publication limit/);
 assert.equal(s.m.get('budget:2027-01-02'),450);
 s.clear();await s.attempt('0','message',start+day);assert.equal(s.m.get('budget:v2:replies:2027-01-03'),1);
});
test('shared pacing and Meta cooldown kept; prior combined daily count is conservative floor',async()=>{
 const s=store();s.m.set('budget:2027-01-02',10);
 await s.attempt('a','comment',start);await assert.rejects(s.attempt('b','message',start+500),/provider asked us to wait/);
 for(let i=1;i<90;i++){s.clear();await s.attempt('a','message',start)}
 s.clear();await assert.rejects(s.attempt('a','comment',start),/this account/);
 s.clear();await s.attempt('b','message',start);
 assert.equal(s.m.get('budget:v2:legacy:2027-01-02'),10);
 s.m.set('budget:pace',{until:start+3600000});await assert.rejects(s.attempt('b','post',start+30000),/provider asked us to wait/);
});
import {reserveOperatorSocialAttempt} from '../ai-ops/service.mjs';
test('operator mirrors 100 replies/200 reads per account and global ceilings; legacy reservations preserved',async()=>{
 const s=store();
 for(let a=0;a<4;a++)for(let i=0;i<100;i++)await reserveOperatorSocialAttempt({},s.get,s.put,'acct'+a,'writes',start);
 await assert.rejects(reserveOperatorSocialAttempt({},s.get,s.put,'acct0','writes',start),/this account/);
 await assert.rejects(reserveOperatorSocialAttempt({},s.get,s.put,'new','writes',start),/Daily social operator/);
 for(let a=0;a<4;a++)for(let i=0;i<200;i++)await reserveOperatorSocialAttempt({},s.get,s.put,'acct'+a,'reads',start);
 await assert.rejects(reserveOperatorSocialAttempt({},s.get,s.put,'acct0','reads',start),/this account/);
 await assert.rejects(reserveOperatorSocialAttempt({},s.get,s.put,'new','reads',start),/Daily social operator/);
 const old=store();old.m.set('social-writes:2027-01-02',50);
 for(let i=0;i<50;i++)await reserveOperatorSocialAttempt({},old.get,old.put,'acct','writes',start);
 await assert.rejects(reserveOperatorSocialAttempt({},old.get,old.put,'acct','writes',start),/this account/);
});
