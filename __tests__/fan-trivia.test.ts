import bank from '../lib/fan-trivia/question-bank.mjs';
import {createHmac} from 'node:crypto';
import {describe,expect,it,vi} from 'vitest';
import {defaultRound,legacyRound,nairobiDay,validateRound} from '../lib/fan-trivia/rounds.mjs';
import {fanTriviaApi} from '../lib/fan-trivia/http.mjs';
import {serveTriviaStorage} from '../lib/fan-trivia/storage.mjs';
import {MEMBERSHIP_PRICES,priceCompiledMembership} from '../lib/membership-pricing.mjs';

const origin='https://ugt.test';
const secret='test-fixture-trivia-key';
function fixture(){
 const objects=new Map<string,Map<string,unknown>>();
 const env={SESSION_SECRET:secret,UGT_RATE_LIMITER:{idFromName:(key:string)=>key,get:(key:string)=>({
  fetch:(url:string,options:RequestInit)=>{
   const values=objects.get(key)??new Map<string,unknown>();objects.set(key,values);
   const get=async (name:string)=>values.get(name);
   const put=async (name:string,value:unknown)=>{values.set(name,value)};
   return serveTriviaStorage({storage:{get,put,setAlarm:async ()=>undefined,delete:async (name:string)=>values.delete(name),transaction:async (run:(tx:{get:typeof get;put:typeof put})=>Promise<unknown>)=>run({get,put})}},new Request(url,options));
  }})}};
 const call=(path:string,{method='GET',body,cookie='',owner=false,site=origin}:{method?:string,body?:unknown,cookie?:string,owner?:boolean,site?:string}={})=>fanTriviaApi(
  new Request(origin+path,{method,headers:{Origin:site,Cookie:cookie,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.12'},body:body===undefined?undefined:JSON.stringify(body)}),env,async()=>owner);
 return {call};
}
function userCookie(id:number){
 const body=Buffer.from(JSON.stringify({id,email:`fan${id}@example.test`,exp:Date.now()+86400_000})).toString('base64url');
 return `ugt_user=${body}.${createHmac('sha256',secret).update(body).digest('base64url')}`;
}

describe('fan trivia',()=>{
 it('rolls over at midnight Nairobi time and generates three options per question',()=>{
  expect(nairobiDay(Date.parse('2026-12-09T20:59:59Z'))).toBe('2026-12-09');
  expect(nairobiDay(Date.parse('2026-12-09T21:00:00Z'))).toBe('2026-12-10');
  expect(defaultRound('2026-12-09').questions.every(q=>q.options.length===3)).toBe(true);
 });
 it('withholds answers until the guest submits and never awards the same quiz twice',async()=>{
  const {call}=fixture();
  const start=await call('/api/trivia/session',{method:'POST',body:{}});
  expect(start.headers.get('Set-Cookie')).toContain('HttpOnly; SameSite=Lax');
  const cookie=start.headers.get('Set-Cookie')!.split(';')[0];
  const opening=await (await call('/api/trivia',{cookie})).json();
  expect(opening.round.questions.every((q:object)=>!('correct'in q)&&!('explanation'in q))).toBe(true);
  const body={day:opening.round.day,picks:defaultRound(opening.round.day).questions.map(q=>q.correct)};
  const saved=await call('/api/trivia/answer',{method:'POST',cookie,body});
  expect(await saved.json()).toMatchObject({total:50,result:{points:50}});
  const replay=await call('/api/trivia/answer',{method:'POST',cookie,body:{...body,picks:[0,0,0,0,0]}});
  expect(await replay.json()).toMatchObject({total:50,result:{points:50}});
  expect(await (await call('/api/trivia',{cookie})).json()).toMatchObject({total:50,mode:'device'});
  expect(await (await call('/api/trivia')).json()).toMatchObject({total:0,result:null});
 });
 it('separates accounts and rejects anonymous, external-origin and outdated answers',async()=>{
  const {call}=fixture();const cookie=userCookie(22);
  const body={day:nairobiDay(),picks:[0,1,2,0,1]};
  expect((await call('/api/trivia/answer',{method:'POST',body})).status).toBe(401);
  expect((await call('/api/trivia/answer',{method:'POST',cookie,body,site:'https://other.test'})).status).toBe(403);
  expect((await call('/api/trivia/answer',{method:'POST',cookie,body:{...body,day:'2026-01-01'}})).status).toBe(409);
  expect((await call('/api/trivia/answer',{method:'POST',cookie,body})).status).toBe(200);
  expect(await (await call('/api/trivia',{cookie:userCookie(23)})).json()).toMatchObject({total:0,result:null,mode:'account'});
 });
 it('has 630 unique imported questions and presents five in the daily round',async()=>{
  const {call}=fixture();
  expect(bank).toHaveLength(630);
  expect(new Set(bank.map(row=>row[1].toLowerCase().replace(/[^\p{L}\p{N}]/gu,''))).size).toBe(630);
  const result=await (await call('/api/trivia')).json();
  expect(result.round.questions).toHaveLength(5);
 });
 it('runs a host-controlled TV game and locks each player’s first answer',async()=>{
  const {call}=fixture();
  const host='/api/admin/trivia/live?code=TEST22', player='/api/trivia/live?code=TEST22';
  const command=(action:string,body={})=>call(host,{owner:true,method:'POST',body:{action,...body}});
  const vote=(pick:number,number=1)=>call(player,{cookie:userCookie(4),method:'POST',body:{number,pick}});
  expect((await call(host,{method:'POST',body:{action:'create',title:'TV quiz'}})).status).toBe(401);
  expect((await command('create',{title:'TV quiz'})).status).toBe(200);
  expect((await vote(0)).status).toBe(409);
  const open=await (await command('open',{number:1,phase:'waiting',seconds:45})).json();
  expect(open).toMatchObject({phase:'open',number:1,acceptingVotes:true});
  expect(open).not.toHaveProperty('correct');
  expect(open.hostPreview.options).toHaveLength(3);
  expect(await (await call(player)).json()).not.toHaveProperty('hostPreview');
  expect(open).not.toHaveProperty('counts');
  expect(await (await vote(0)).json()).toMatchObject({pick:0});
  expect(await (await vote(2)).json()).toMatchObject({pick:0});
  const reveal=await (await command('reveal',{number:1,phase:'open'})).json();
  expect(reveal).toMatchObject({phase:'reveal',counts:[1,0,0],acceptingVotes:false});
  expect(reveal.correct).toBeGreaterThanOrEqual(0);
  expect((await vote(2)).status).toBe(409);
  expect(await (await command('next',{number:1,phase:'reveal'})).json()).toMatchObject({number:2,phase:'waiting'});
  expect((await command('open',{number:1,phase:'waiting',seconds:45})).status).toBe(409);
 });
 it('requires moderation before a viewer reply is published',async()=>{
  const {call}=fixture();
  const guest='/api/trivia/replies', host='/api/admin/trivia/replies', cookie=userCookie(9);
  const body={text:'Can we have a Kenyan music round?'};
  expect((await call(guest,{method:'POST',body})).status).toBe(401);
  expect((await call(guest,{method:'POST',cookie,body:{text:'Call 0712345678'}})).status).toBe(400);
  expect((await call(guest,{method:'POST',cookie,body})).status).toBe(202);
  expect(await (await call(guest)).json()).toEqual({replies:[]});
  const {replies}=await (await call(host,{owner:true})).json();
  expect(replies[0]).toMatchObject({...body,status:'pending'});
  expect(replies[0]).not.toHaveProperty('visitor');
  await call(host,{method:'PATCH',owner:true,body:{id:replies[0].id,status:'approved'}});
  expect(await (await call(guest)).json()).toEqual({replies:[{id:replies[0].id,...body}]});
 });
 it('derives the live countdown and its closing boundary from server time',async()=>{
  vi.useFakeTimers({toFake:['Date']});
  try {
   const {call}=fixture();
   const host='/api/admin/trivia/live?code=TIME22',player='/api/trivia/live?code=TIME22';
   const initialTime=Date.now();
   const command=(body:unknown)=>call(host,{owner:true,method:'POST',body});
   await command({action:'create',title:'TV timer'});
   expect(await (await command({action:'open',number:1,phase:'waiting',seconds:15})).json())
    .toMatchObject({acceptingVotes:true,remainingMs:15000});
   vi.setSystemTime(initialTime+14750);
   expect(await (await call(player)).json()).toMatchObject({acceptingVotes:true,remainingMs:250});
   vi.setSystemTime(initialTime+15000);
   expect(await (await call(player)).json()).toMatchObject({acceptingVotes:false,remainingMs:0});
   expect((await call(player,{method:'POST',cookie:userCookie(4),body:{number:1,pick:0}})).status).toBe(409);
  } finally {vi.useRealTimers();}
 });
 it('only lets owners schedule future valid rounds and supports unscheduling',async()=>{
  const {call}=fixture();const today=nairobiDay(),day=nairobiDay(Date.now()+86400_000);
  const round=legacyRound(day),path='/api/admin/trivia?day='+day;
  expect(validateRound({...round,questions:[round.questions[0],round.questions[0],round.questions[0]]},today)).toBeNull();
  expect((await call(path,{method:'PUT',body:round})).status).toBe(401);
  expect((await call('/api/admin/trivia?day='+today,{method:'PUT',body:round,owner:true})).status).toBe(400);
  expect((await call(path,{method:'PUT',body:round,owner:true})).status).toBe(200);
  expect(await (await call(path,{owner:true})).json()).toEqual({round});
  expect((await call(path,{method:'DELETE',owner:true})).status).toBe(200);
  expect(await (await call(path,{owner:true})).json()).toEqual({round:null});
 });
});

it('changes only the three membership prices and start-price copy',()=>{
 expect(MEMBERSHIP_PRICES).toEqual({fan:50,insider:75,vip:100});
 const result=priceCompiledMembership('id:"fan",name:"Fan",priceKes:5, merchDiscountPct:5; id: "insider", name: "Insider", priceKes: 50; from KES 5. A sale from KES 500');
 expect(result).toContain('priceKes:50, merchDiscountPct:5');
 expect(result).toContain('priceKes: 75; from KES 50. A sale from KES 500');
});
