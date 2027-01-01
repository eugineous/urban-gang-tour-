// @vitest-environment happy-dom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import PaymentStatus from '@/app/pay/success/PaymentStatus';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {clearCheckoutAttempt} from '@/lib/client/checkout-attempt';
import {clearPaystackAttempt} from '@/lib/client/paystack-checkout-attempt';
import {clearMatchingPaidCart} from '@/lib/client/live-cart';
vi.mock('@/lib/client/fetch-with-timeout',()=>({fetchWithTimeout:vi.fn()}));
vi.mock('@/lib/client/checkout-attempt',()=>({clearCheckoutAttempt:vi.fn()}));
vi.mock('@/lib/client/paystack-checkout-attempt',()=>({clearPaystackAttempt:vi.fn()}));
vi.mock('@/lib/client/live-cart',()=>({clearMatchingPaidCart:vi.fn()}));
vi.mock('@/app/pay/success/PaymentResultScreen',()=>({default:(props:any)=>React.createElement('div',{'data-status':props.status,'data-stopped':String(props.stopped),'data-email':props.delivery.email},React.createElement('button',{onClick:props.onCheck},'Check again'))}));
let root:ReturnType<typeof createRoot>,host:HTMLDivElement,shown=true;
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));vi.spyOn(Math,'random').mockReturnValue(0);vi.clearAllMocks();Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>shown?'visible':'hidden'});shown=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();sessionStorage.clear();vi.restoreAllMocks();vi.useRealTimers()});
const dt=async(ms:number)=>{await act(async()=>{await vi.advanceTimersByTimeAsync(ms)})};
const mount=async()=>{await act(async()=>root.render(React.createElement(PaymentStatus,{orderId:'ORD-FIXTURE01'})));await dt(0)};
const status=()=>host.querySelector('[data-status]')!;
describe('bounded delivery receipt polling',()=>{
 it('caps automatic checks at six and manual check is one read',async()=>{
  vi.mocked(fetchWithTimeout).mockImplementation(async()=>Response.json({status:'pending'}));await mount();
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1);await dt(900000);expect(fetchWithTimeout).toHaveBeenCalledTimes(6);expect(status().getAttribute('data-stopped')).toBe('true');
  await act(async()=>host.querySelector('button')!.click());await dt(900000);expect(fetchWithTimeout).toHaveBeenCalledTimes(7);
 });
 it('hidden responses cannot mutate status or clear checkout',async()=>{
  let resolve!:(r:Response)=>void;
  vi.mocked(fetchWithTimeout).mockImplementationOnce(()=>new Promise(r=>resolve=r)).mockImplementation(async()=>Response.json({status:'pending'}));
  await mount();await act(async()=>{shown=false;document.dispatchEvent(new Event('visibilitychange'));resolve(Response.json({status:'paid'}))});
  await dt(60000);expect(fetchWithTimeout).toHaveBeenCalledTimes(1);expect(status().getAttribute('data-status')).toBe('pending');expect(clearCheckoutAttempt).not.toHaveBeenCalled();
  await act(async()=>{shown=true;document.dispatchEvent(new Event('visibilitychange'))});await dt(0);expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
 });
 it('confirmed delivery may continue but cart/attempt cleanup happens once then stops',async()=>{
  sessionStorage.setItem('ugt-checkout-order',JSON.stringify({id:'ORD-FIXTURE01',items:[{id:'item',qty:1}]}));
  vi.mocked(fetchWithTimeout).mockImplementationOnce(async()=>Response.json({status:'paid',delivery:{tickets:'ready',email:'queued'}})).mockImplementation(async()=>Response.json({status:'paid',delivery:{tickets:'ready',email:'accepted'}}));
  await mount();expect(status().getAttribute('data-status')).toBe('paid');await dt(3000);
  expect(status().getAttribute('data-email')).toBe('accepted');await dt(900000);expect(fetchWithTimeout).toHaveBeenCalledTimes(2);expect(clearCheckoutAttempt).toHaveBeenCalledTimes(1);expect(clearPaystackAttempt).toHaveBeenCalledTimes(1);expect(clearMatchingPaidCart).toHaveBeenCalledTimes(1);
 });
});
