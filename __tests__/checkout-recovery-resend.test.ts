import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

// Server-side "Resend prompt" contract for the payment-waiting screen.
const boundary=vi.hoisted(()=>({
 owner:'checkout:'+'a'.repeat(64) as string|null,
 allowed:true,
 resendAllowed:true,
 paystack:vi.fn(),
 mpesa:vi.fn(),
 verify:vi.fn(),
 counts:new Map<string,number>(),
 dbFails:false,
}));
vi.mock('@/lib/server/checkout-session',()=>({checkoutPrincipal:()=>boundary.owner}));
vi.mock('@/lib/server/mpesa-attempts',()=>({findOwnedMpesaAttempt:boundary.mpesa}));
vi.mock('@/lib/server/paystack-attempts',()=>({findOwnedPaystackAttempt:boundary.paystack}));
vi.mock('@/lib/server/ratelimit',()=>({clientIp:()=>'192.0.2.41',rateLimit:(key:string)=>key.startsWith('checkout-resend:')?boundary.resendAllowed:boundary.allowed,PUBLIC_READ_NETWORK_LIMIT:3000}));
vi.mock('@/lib/server/db',()=>({
 qSchema:async()=>{if(boundary.dbFails)throw Error('db down')},
 q:async(sql:string,params:any[])=>{
  if(boundary.dbFails)throw Error('db down private@example.invalid');
  const id=params[0];
  if(/^SELECT count/.test(sql))return boundary.counts.has(id)?[{count:boundary.counts.get(id)}]:[];
  if(/^INSERT INTO paystack_prompt_resends/.test(sql)){
   const current=boundary.counts.get(id);
   if(current===undefined){boundary.counts.set(id,1);return [{count:1}]}
   if(current<params[1]){boundary.counts.set(id,current+1);return [{count:current+1}]}
   return [];
  }
  throw Error('unexpected sql '+sql);
 },
}));
vi.mock('@/lib/server/paystack',async importOriginal=>({...(await importOriginal<typeof import('@/lib/server/paystack')>()),paystackVerify:boundary.verify}));
import {POST} from '@/app/api/checkout/recovery/route';
import {paystackChargeMobileMoney,paystackKenyanMsisdn,paystackPromptState,PAYSTACK_MAX_PROMPT_RESENDS} from '@/lib/server/paystack';

const key='0123456789abcdef0123456789abcdef';
const authorizationUrl='https://checkout.paystack.com/resend_fixture';
const ready={id:'attempt-1',orderId:'ORD-WAIT123',total:1500,state:'ready',paymentStatus:'pending',authorizationUrl};
const request=(body:unknown,origin='https://urbangangtour.co.ke')=>new Request('https://urbangangtour.co.ke/api/checkout/recovery',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});
const resend=()=>POST(request({key,provider:'paystack',action:'resend'}));

beforeEach(()=>{
 boundary.owner='checkout:'+'a'.repeat(64);boundary.allowed=true;boundary.resendAllowed=true;boundary.dbFails=false;boundary.counts.clear();
 boundary.paystack.mockReset().mockResolvedValue(ready);
 boundary.mpesa.mockReset();
 boundary.verify.mockReset().mockResolvedValue({ok:true,paid:false,status:'ongoing'});
});

describe('resend prompt',()=>{
 it('allows two resends, then refuses the third server-side',async()=>{
  expect(PAYSTACK_MAX_PROMPT_RESENDS).toBe(2);
  const first=await resend();
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ok:true,id:'ORD-WAIT123',resendsRemaining:1,authorizationUrl});
  expect(first.headers.get('cache-control')).toContain('no-store');
  expect(await (await resend()).json()).toEqual({ok:true,id:'ORD-WAIT123',resendsRemaining:0,authorizationUrl});
  const third=await resend();
  expect(third.status).toBe(409);expect(await third.json()).toEqual({error:'resend_limit_reached',resendsRemaining:0});
  expect(boundary.counts.get('ORD-WAIT123')).toBe(2);
  // The limit is checked before the provider is asked again.
  expect(boundary.verify).toHaveBeenCalledTimes(2);
 });

 it('does not prompt again when Paystack already shows the payment as successful',async()=>{
  boundary.verify.mockResolvedValue({ok:true,paid:true,status:'success'});
  const response=await resend();
  expect(response.status).toBe(409);expect(await response.json()).toEqual({error:'already_paid',id:'ORD-WAIT123'});
  expect(boundary.counts.size).toBe(0);
 });

 it.each(['paid','fulfilled'])('reports an order already marked %s by the webhook without calling Paystack',async paymentStatus=>{
  boundary.paystack.mockResolvedValue({...ready,paymentStatus,authorizationUrl:undefined});
  const response=await resend();
  expect(await response.json()).toEqual({error:'already_paid',id:'ORD-WAIT123'});
  expect(boundary.verify).not.toHaveBeenCalled();
 });

 it('withholds a new prompt while Paystack is processing a submitted payment',async()=>{
  boundary.verify.mockResolvedValue({ok:true,paid:false,status:'processing'});
  const response=await resend();
  expect(response.status).toBe(409);expect(await response.json()).toEqual({error:'payment_processing',id:'ORD-WAIT123'});
  expect(boundary.counts.size).toBe(0);
 });

 it('still reopens the same transaction when Paystack verify is unreachable',async()=>{
  boundary.verify.mockResolvedValue({ok:false});
  expect(await (await resend()).json()).toEqual({ok:true,id:'ORD-WAIT123',resendsRemaining:1,authorizationUrl});
 });

 it.each([
  [{...ready,state:'unknown',authorizationUrl:undefined}],
  [{...ready,paymentStatus:'failed',authorizationUrl:undefined}],
  [{...ready,authorizationUrl:undefined}],
 ])('refuses to resend without an open hosted session: %j',async attempt=>{
  boundary.paystack.mockResolvedValue(attempt);
  const response=await resend();
  expect(response.status).toBe(409);expect(await response.json()).toEqual({error:'resend_unavailable'});
  expect(boundary.verify).not.toHaveBeenCalled();expect(boundary.counts.size).toBe(0);
 });

 it.each([undefined,'mpesa'])('never re-prompts a non-Paystack attempt (provider %s)',async provider=>{
  const response=await POST(request({key,action:'resend',...(provider?{provider}:{})}));
  expect(response.status).toBe(409);expect(await response.json()).toEqual({error:'resend_unavailable'});
  expect(boundary.mpesa).not.toHaveBeenCalled();expect(boundary.paystack).not.toHaveBeenCalled();
 });

 it('returns 404 for an attempt this guest does not own',async()=>{
  boundary.paystack.mockResolvedValue(null);
  const response=await resend();
  expect(response.status).toBe(404);expect(await response.json()).toEqual({error:'attempt_not_found'});
 });

 it('requires the signed checkout session',async()=>{
  boundary.owner=null;
  expect((await resend()).status).toBe(428);expect(boundary.paystack).not.toHaveBeenCalled();
 });

 it('applies its own crowd-tier rate limit',async()=>{
  boundary.resendAllowed=false;
  const response=await resend();
  expect(response.status).toBe(429);expect(await response.json()).toEqual({error:'too_many_requests'});
  expect(boundary.paystack).not.toHaveBeenCalled();
 });

 it.each([
  {key,provider:'paystack',action:'refund'},{key,provider:'paystack',action:'resend',phone:'0712345678'},
  {key,provider:'paystack',action:'resend',orderId:'ORD-FORGED'},{key,provider:'paystack',action:true},
 ])('rejects unknown actions and fields: %j',async body=>{
  const response=await POST(request(body));
  expect(response.status).toBe(400);expect(await response.json()).toEqual({error:'invalid_attempt_token'});
  expect(boundary.paystack).not.toHaveBeenCalled();
 });

 it('does not leak storage errors',async()=>{
  boundary.dbFails=true;
  const response=await resend();
  expect(response.status).toBe(503);expect(await response.json()).toEqual({error:'recovery_unavailable'});
 });

 it('leaves the plain recovery response unchanged',async()=>{
  const response=await POST(request({key,provider:'paystack'}));
  expect(await response.json()).toEqual({ok:true,id:'ORD-WAIT123',total:1500,attemptState:'ready',paymentStatus:'pending',authorizationUrl});
  expect(boundary.counts.size).toBe(0);expect(boundary.verify).not.toHaveBeenCalled();
 });
});

describe('paystack helpers',()=>{
 afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
 it.each([
  ['success','paid'],['processing','in_flight'],['queued','in_flight'],['ongoing','open'],['pending','open'],['abandoned','open'],['failed','open'],['reversed','unknown'],[undefined,'unknown'],[7,'unknown'],
 ])('classifies %s as %s',(status,expected)=>expect(paystackPromptState(status)).toBe(expected));

 it.each([
  ['0712345678','+254712345678'],['254712345678','+254712345678'],['+254 712 345 678','+254712345678'],['0112345678','+254112345678'],['712345678','+254712345678'],
  ['0812345678',null],['07123',null],['abc',null],[12,null],
 ])('normalises %s to %s',(input,expected)=>expect(paystackKenyanMsisdn(input)).toBe(expected));

 it('sends one mobile_money charge in subunits and reports the prompt status',async()=>{
  vi.stubEnv('PAYSTACK_ENABLED','true');vi.stubEnv('PAYSTACK_SECRET_KEY','sk_test_fixture');
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({status:true,data:{reference:'ORD-WAIT123',status:'pay_offline',display_text:'Please complete authorization process on your mobile phone'}})));
  vi.stubGlobal('fetch',fetch);
  const result=await paystackChargeMobileMoney({email:'guest@example.invalid',amountKes:1500,reference:'ORD-WAIT123',phone:'0712345678'});
  expect(result).toEqual({ok:true,status:'pay_offline',displayText:'Please complete authorization process on your mobile phone'});
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url,init]=fetch.mock.calls[0];
  expect(url).toBe('https://api.paystack.co/charge');
  expect(JSON.parse(init.body)).toEqual({email:'guest@example.invalid',amount:150000,currency:'KES',reference:'ORD-WAIT123',metadata:{},mobile_money:{phone:'+254712345678',provider:'mpesa'}});
 });

 it('treats a dispatched but failed charge as unknown, never as a rejection',async()=>{
  vi.stubEnv('PAYSTACK_ENABLED','true');vi.stubEnv('PAYSTACK_SECRET_KEY','sk_test_fixture');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({status:false,message:'Duplicate Transaction Reference'}),{status:400})));
  expect(await paystackChargeMobileMoney({email:'g@example.invalid',amountKes:1500,reference:'ORD-WAIT123',phone:'0712345678'})).toMatchObject({ok:false,outcome:'unknown'});
 });

 it('validates input before any network call',async()=>{
  vi.stubEnv('PAYSTACK_ENABLED','true');vi.stubEnv('PAYSTACK_SECRET_KEY','sk_test_fixture');
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  expect(await paystackChargeMobileMoney({email:'g@example.invalid',amountKes:1500,reference:'ORD-WAIT123',phone:'0812345678'})).toEqual({ok:false,error:'invalid_phone'});
  expect(await paystackChargeMobileMoney({email:'g@example.invalid',amountKes:15.5,reference:'ORD-WAIT123',phone:'0712345678'})).toEqual({ok:false,error:'invalid_amount'});
  expect(await paystackChargeMobileMoney({email:'g@example.invalid',amountKes:1500,reference:'bad ref',phone:'0712345678'})).toEqual({ok:false,error:'invalid_reference'});
  expect(fetch).not.toHaveBeenCalled();
 });
});
