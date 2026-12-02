import {beforeEach,describe,expect,it,vi} from 'vitest';

// #43/#55: the resend ownership proof must never compare two empty phones,
// must accept a formatted stored phone, and must cap resends per order.
const state=vi.hoisted(()=>({order:null as any,send:vi.fn(async(..._args:any[])=>{}),buckets:new Map<string,number>()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:vi.fn(async()=>state.order?[state.order]:[])}));
vi.mock('@/lib/server/origin',()=>({sameOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({clientIp:()=>'fixture',rateLimit:(key:string,limit:number)=>{const n=(state.buckets.get(key)||0)+1;state.buckets.set(key,n);return n<=limit}}));
vi.mock('@/lib/server/receipt-email',()=>({sendReceiptEmail:state.send}));
import {POST} from '@/app/api/tickets/resend/route';

const resend=(contact:unknown,orderId='ORD-FIXTURE1')=>POST(new Request('https://urbangangtour.co.ke/api/tickets/resend',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId,contact})}));
beforeEach(()=>{state.send.mockClear();state.buckets.clear();state.order={id:'ORD-FIXTURE1',status:'paid',email:'Buyer@Example.com',phone:''}});

describe('ticket resend ownership proof',()=>{
 it.each(['x','',' ','--','no-digits-here'])('does not resend for contact %j when the order has no phone',async contact=>{
  expect((await resend(contact)).status).toBe(200);
  expect(state.send).not.toHaveBeenCalled();
 });
 it('resends for the recorded email, case-insensitively',async()=>{
  await resend('buyer@example.com');
  expect(state.send).toHaveBeenCalledTimes(1);
  expect(state.send.mock.calls[0][1]).toMatch(/^resend-\d+$/);
 });
 it('matches a formatted stored phone against a digits-only contact',async()=>{
  state.order.phone='+254 712 345 678';
  await resend('0712345678');expect(state.send).toHaveBeenCalledTimes(1);
  await resend('254712345678');expect(state.send).toHaveBeenCalledTimes(2);
 });
 it('rejects a different phone and an email that only shares a prefix',async()=>{
  state.order.phone='+254 712 345 678';
  await resend('0712345679');await resend('buyer@example.co');
  expect(state.send).not.toHaveBeenCalled();
 });
 it('does not resend for unpaid orders',async()=>{
  state.order.status='pending';await resend('buyer@example.com');
  expect(state.send).not.toHaveBeenCalled();
 });
 it('caps resends per order regardless of caller',async()=>{
  for(let i=0;i<5;i++)await resend('buyer@example.com');
  expect(state.send).toHaveBeenCalledTimes(3);
 });
});
