import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPaymentWaiting} from '@/app/pay/payment-waiting-model';
import {paymentPollDelay,paymentRetryAt} from '@/lib/client/payment-poll-policy';
function setup(reply?:()=>Response|Promise<Response>){
 let visible=true,online=true;
 const fetch=vi.fn(async()=>reply?reply():Response.json({status:'pending'}));
 const navigate=vi.fn(),states:any[]=[];
 const w=createPaymentWaiting({orderId:'ORD-FIXTURE01',fetch,navigate,attemptKey:()=>null,online:()=>online,visible:()=>visible,random:()=>0},x=>states.push(x));
 return {w,fetch,navigate,states,hide(){visible=false;w.setVisible(false)},show(){visible=true;w.setVisible(true)},offline(){online=false;w.setOnline(false)},online(){online=true;w.setOnline(true)}};
}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))});
afterEach(()=>vi.useRealTimers());
const tick=(ms:number)=>vi.advanceTimersByTimeAsync(ms);
describe('bounded adaptive checkout confirmation',()=>{
 it('uses 3, 6, 12 and 24 second delays, then stops after at most eight automatic checks',async()=>{
  const f=setup();f.w.start();await tick(0);expect(f.fetch).toHaveBeenCalledTimes(1);
  for(const [delay,count] of [[3000,2],[6000,3],[12000,4],[24000,5]]){await tick(delay-1);expect(f.fetch).toHaveBeenCalledTimes(count-1);await tick(1);expect(f.fetch).toHaveBeenCalledTimes(count)}
  await tick(900_000);expect(f.fetch).toHaveBeenCalledTimes(8);expect(f.w.snapshot().mode).toBe('stopped');
  f.w.checkNow();await tick(0);expect(f.fetch).toHaveBeenCalledTimes(9);await tick(900_000);expect(f.fetch).toHaveBeenCalledTimes(9);
 });
 it('pauses hidden and offline, refreshes visible once, and never shows stale confirmed after abort',async()=>{
  let resolve!:(r:Response)=>void;let first=true;
  const f=setup(()=>first?(first=false,new Promise(r=>resolve=r)):Response.json({status:'pending'}));
  f.w.start();await tick(0);expect(f.fetch).toHaveBeenCalledTimes(1);f.hide();resolve(Response.json({status:'paid'}));await tick(9000);
  expect(f.navigate).not.toHaveBeenCalled();expect(f.fetch).toHaveBeenCalledTimes(1);f.show();await tick(0);expect(f.fetch).toHaveBeenCalledTimes(2);
  f.offline();await tick(100_000);expect(f.fetch).toHaveBeenCalledTimes(2);f.online();await tick(0);expect(f.fetch).toHaveBeenCalledTimes(3);
 });
 it('honors Retry-After even when focus returns or user asks to check',async()=>{
  let first=true;const f=setup(()=>first?(first=false,new Response('{}',{status:429,headers:{'Retry-After':'40'}})):Response.json({status:'pending'}));
  f.w.start();await tick(0);f.hide();f.show();f.w.checkNow();await tick(39999);expect(f.fetch).toHaveBeenCalledTimes(1);await tick(1);expect(f.fetch).toHaveBeenCalledTimes(2);
 });
 it('final confirmation cancels scheduling and never initiates a payment',async()=>{
  let paid=false;const f=setup(()=>Response.json({status:paid?'paid':'pending'}));f.w.start();await tick(0);paid=true;await tick(3000);expect(f.navigate).toHaveBeenCalledTimes(1);await tick(900000);expect(f.fetch).toHaveBeenCalledTimes(2);expect(f.fetch.mock.calls.every((x:any[])=>x[0].startsWith('/api/orders/status?'))).toBe(true);
 });
});

it('uses positive jitter only and honors a future HTTP-date Retry-After',()=>{
 expect(paymentPollDelay(1,()=>0)).toBe(3000);expect(paymentPollDelay(1,()=>1)).toBe(3600);
 expect(paymentPollDelay(100,()=>1)).toBe(216000);
 const now=Date.parse('2027-01-01T00:00:00Z');
 expect(paymentRetryAt(new Response('{}',{status:503,headers:{'Retry-After':'Fri, 01 Jan 2027 00:01:00 GMT'}}),now)).toBe(now+60000);
 expect(paymentRetryAt(new Response('{}',{status:500}),now)).toBe(0);
});
