import {createHmac} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {defaultRound,nairobiDay,validateRound} from '../lib/fan-trivia/rounds.mjs';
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
   return serveTriviaStorage({storage:{get,put,delete:async (name:string)=>values.delete(name),transaction:async (run:Function)=>run({get,put})}},new Request(url,options));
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
  expect(await saved.json()).toMatchObject({total:30,result:{points:30}});
  const replay=await call('/api/trivia/answer',{method:'POST',cookie,body:{...body,picks:[0,0,0]}});
  expect(await replay.json()).toMatchObject({total:30,result:{points:30}});
  expect(await (await call('/api/trivia',{cookie})).json()).toMatchObject({total:30,mode:'device'});
  expect(await (await call('/api/trivia')).json()).toMatchObject({total:0,result:null});
 });
 it('separates accounts and rejects anonymous, external-origin and outdated answers',async()=>{
  const {call}=fixture();const cookie=userCookie(22);
  const body={day:nairobiDay(),picks:[0,1,2]};
  expect((await call('/api/trivia/answer',{method:'POST',body})).status).toBe(401);
  expect((await call('/api/trivia/answer',{method:'POST',cookie,body,site:'https://other.test'})).status).toBe(403);
  expect((await call('/api/trivia/answer',{method:'POST',cookie,body:{...body,day:'2026-01-01'}})).status).toBe(409);
  expect((await call('/api/trivia/answer',{method:'POST',cookie,body})).status).toBe(200);
  expect(await (await call('/api/trivia',{cookie:userCookie(23)})).json()).toMatchObject({total:0,result:null,mode:'account'});
 });
 it('only lets owners schedule future valid rounds and supports unscheduling',async()=>{
  const {call}=fixture();const today=nairobiDay(),day=nairobiDay(Date.now()+86400_000);
  const round=defaultRound(day),path='/api/admin/trivia?day='+day;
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
