import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {createPaymentWaiting,maskKenyanPhone,readPromptPhone,resendLabel,statusLine,supportMessage,trackerSteps,WAITING,type WaitingSnapshot} from '@/app/pay/payment-waiting-model';

const ORDER='ORD-WAIT123';
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
type Reply=(path:string,init?:RequestInit)=>Response|Promise<Response>;
function harness(options:{status?:Reply;recovery?:Reply;key?:string|null;online?:boolean;stored?:Record<string,string>}={}){
 const calls:{path:string;body?:any}[]=[];
 const store=new Map(Object.entries(options.stored||{}));
 let online=options.online??true;
 const navigate=vi.fn();
 let snap:WaitingSnapshot|undefined;
 const fetch=vi.fn(async(path:string,init?:RequestInit)=>{
  calls.push({path,...(init?.body?{body:JSON.parse(String(init.body))}:{})});
  if(path.startsWith('/api/orders/status'))return (options.status??(()=>json({status:'pending',total:1500})))(path,init);
  if(path==='/api/checkout/recovery')return (options.recovery??(()=>json({error:'attempt_not_found'},404)))(path,init);
  throw Error('unexpected '+path);
 });
 const waiting=createPaymentWaiting({orderId:ORDER,fetch,navigate,attemptKey:()=>options.key===undefined?'k'.repeat(32):options.key,online:()=>online,storage:{get:k=>store.get(k)??null,set:(k,v)=>void store.set(k,v)}},next=>{snap=next});
 return {waiting,navigate,calls,store,statusCalls:()=>calls.filter(call=>call.path.startsWith('/api/orders/status')).length,snap:()=>snap??waiting.snapshot(),goOffline(){online=false;waiting.setOnline(false)},goOnline(){online=true;waiting.setOnline(true)}};
}
const flush=()=>vi.advanceTimersByTimeAsync(0);

beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()});

describe('payment waiting controller',()=>{
 it('polls the order every 3 seconds and moves to the success page within 3s of the webhook settling it',async()=>{
  let status='pending';
  const h=harness({status:()=>json({status,total:1500})});
  h.waiting.start();await flush();
  expect(h.statusCalls()).toBe(1);expect(h.calls[0].path).toBe('/api/orders/status?id=ORD-WAIT123');
  expect(h.snap().total).toBe(1500);
  await vi.advanceTimersByTimeAsync(3000);expect(h.statusCalls()).toBe(2);
  await vi.advanceTimersByTimeAsync(3000);expect(h.statusCalls()).toBe(3);
  status='paid'; // webhook marks the order paid
  await vi.advanceTimersByTimeAsync(3000);
  expect(h.navigate).toHaveBeenCalledWith('/pay/success?ref=ORD-WAIT123');
  expect(h.snap()).toMatchObject({paid:true,done:true});
  await vi.advanceTimersByTimeAsync(30000);expect(h.statusCalls()).toBe(4);
 });

 it('polls fast for 3 minutes, then reads the webhook-confirmed state slowly, then stops',async()=>{
  const h=harness();h.waiting.start();await flush();
  await vi.advanceTimersByTimeAsync(WAITING.liveWindowMs-1);
  expect(h.statusCalls()).toBe(60);expect(h.snap().mode).toBe('live');
  await vi.advanceTimersByTimeAsync(3000);
  expect(h.snap().mode).toBe('webhook');
  const before=h.statusCalls();
  await vi.advanceTimersByTimeAsync(15000);expect(h.statusCalls()).toBe(before+1);
  await vi.advanceTimersByTimeAsync(WAITING.giveUpMs);
  expect(h.snap().mode).toBe('stopped');
  const stopped=h.statusCalls();await vi.advanceTimersByTimeAsync(120000);expect(h.statusCalls()).toBe(stopped);
  h.waiting.checkNow();await flush();expect(h.statusCalls()).toBe(stopped+1);expect(h.snap().mode).toBe('webhook');
 });

 it('shows the "No payment prompt?" panel at 25 seconds, not before',async()=>{
  const h=harness();h.waiting.start();await flush();
  await vi.advanceTimersByTimeAsync(24999);expect(h.snap().showFallback).toBe(false);
  await vi.advanceTimersByTimeAsync(1);expect(h.snap().showFallback).toBe(true);
 });

 it('never shows the fallback panel once the payment is confirmed',async()=>{
  const h=harness({status:()=>json({status:'paid',total:1500})});h.waiting.start();await flush();
  await vi.advanceTimersByTimeAsync(30000);expect(h.snap().showFallback).toBe(false);
 });

 it('shows "Waiting for your connection" offline and resumes polling when back online',async()=>{
  const h=harness();h.waiting.start();await flush();
  h.goOffline();
  expect(statusLine(h.snap(),0)).toBe('Waiting for your connection');
  const before=h.statusCalls();
  await vi.advanceTimersByTimeAsync(20000);expect(h.statusCalls()).toBe(before);
  h.goOnline();await flush();
  expect(h.statusCalls()).toBe(before+1);expect(h.snap().offline).toBe(false);
  expect(statusLine(h.snap(),0)).toBe('Waiting for your approval');
  await vi.advanceTimersByTimeAsync(3000);expect(h.statusCalls()).toBe(before+2);
 });

 it('starts offline without polling when the device has no connection',async()=>{
  const h=harness({online:false});h.waiting.start();await flush();
  expect(h.snap().offline).toBe(true);expect(h.statusCalls()).toBe(0);
 });

 it('allows two resends and disables the third',async()=>{
  let remaining=2;
  const h=harness({recovery:()=>remaining>0?json({ok:true,id:ORDER,resendsRemaining:--remaining}):json({error:'resend_limit_reached',resendsRemaining:0},409)});
  h.waiting.start();await vi.advanceTimersByTimeAsync(WAITING.fallbackAfterMs);
  await h.waiting.resend();
  expect(h.calls.at(-1)).toEqual({path:'/api/checkout/recovery',body:{key:'k'.repeat(32),provider:'paystack',action:'resend'}});
  expect(h.snap()).toMatchObject({resendsRemaining:1,notice:'resent',showFallback:false});
  await vi.advanceTimersByTimeAsync(WAITING.fallbackAfterMs);expect(h.snap().showFallback).toBe(true);
  await h.waiting.resend();
  expect(h.snap().resendsRemaining).toBe(0);
  expect(resendLabel(h.snap())).toBe('Resend limit reached');
  const sent=h.calls.filter(call=>call.path==='/api/checkout/recovery').length;
  await h.waiting.resend();
  expect(h.calls.filter(call=>call.path==='/api/checkout/recovery').length).toBe(sent);
  expect(JSON.parse(h.store.get('ugt-pay-resends-v1')!)).toEqual({orderId:ORDER,remaining:0});
 });

 it('trusts the server limit even when the browser thinks resends remain',async()=>{
  const h=harness({recovery:()=>json({error:'resend_limit_reached',resendsRemaining:0},409)});
  h.waiting.start();await flush();await h.waiting.resend();
  expect(h.snap()).toMatchObject({resendsRemaining:0,notice:'limit'});
 });

 it('restores the resend count after returning from Paystack',()=>{
  const h=harness({stored:{'ugt-pay-resends-v1':JSON.stringify({orderId:ORDER,remaining:1})}});
  expect(h.waiting.snapshot().resendsRemaining).toBe(1);
  const other=harness({stored:{'ugt-pay-resends-v1':JSON.stringify({orderId:'ORD-OTHER1',remaining:0})}});
  expect(other.waiting.snapshot().resendsRemaining).toBe(2);
 });

 it('reopens only a trusted Paystack session URL',async()=>{
  const h=harness({recovery:()=>json({ok:true,id:ORDER,resendsRemaining:1,authorizationUrl:'https://checkout.paystack.com/abc123'})});
  h.waiting.start();await flush();await h.waiting.resend();
  expect(h.navigate).toHaveBeenCalledWith('https://checkout.paystack.com/abc123');
  const evil=harness({recovery:()=>json({ok:true,id:ORDER,resendsRemaining:1,authorizationUrl:'https://evil.example/abc'})});
  evil.waiting.start();await flush();await evil.waiting.resend();
  expect(evil.navigate).not.toHaveBeenCalled();expect(evil.snap().notice).toBe('resent');
 });

 it('checks status immediately when the server says the order is already paid',async()=>{
  let paid=false;
  const h=harness({status:()=>json({status:paid?'paid':'pending',total:1500}),recovery:()=>{paid=true;return json({error:'already_paid',id:ORDER},409)}});
  h.waiting.start();await flush();await h.waiting.resend();await flush();
  expect(h.navigate).toHaveBeenCalledWith('/pay/success?ref=ORD-WAIT123');
 });

 it('cannot resend from a browser that does not hold this order\'s attempt key',async()=>{
  const h=harness({key:null});h.waiting.start();await flush();await h.waiting.resend();
  expect(h.snap().notice).toBe('unavailable');expect(h.calls.some(call=>call.path==='/api/checkout/recovery')).toBe(false);
 });

 it('"Use a different payment method" reopens the same Paystack session without spending a resend',async()=>{
  const h=harness({recovery:()=>json({ok:true,id:ORDER,total:1500,attemptState:'ready',paymentStatus:'pending',authorizationUrl:'https://checkout.paystack.com/abc123'})});
  h.waiting.start();await flush();await h.waiting.otherMethod();
  expect(h.calls.at(-1)?.body).toEqual({key:'k'.repeat(32),provider:'paystack'});
  expect(h.navigate).toHaveBeenCalledWith('https://checkout.paystack.com/abc123');
  expect(h.snap().resendsRemaining).toBe(2);
 });

 it('does not offer a new payment when the session cannot be reopened',async()=>{
  const h=harness({recovery:()=>json({ok:true,id:ORDER,total:1500,attemptState:'unknown',paymentStatus:'unknown'})});
  h.waiting.start();await flush();await h.waiting.otherMethod();
  expect(h.navigate).not.toHaveBeenCalled();expect(h.snap().notice).toBe('unavailable');
 });

 it('backs off after a rate-limited status read',async()=>{
  let limited=true;
  const h=harness({status:()=>limited?json({error:'too_many_requests'},429):json({status:'pending'})});
  h.waiting.start();await flush();expect(h.statusCalls()).toBe(1);
  limited=false;await vi.advanceTimersByTimeAsync(9999);expect(h.statusCalls()).toBe(1);
  await vi.advanceTimersByTimeAsync(1);expect(h.statusCalls()).toBe(2);
 });

 it('hands every final non-paid state to the existing result screen',async()=>{
  const h=harness({status:()=>json({status:'failed',total:1500})});h.waiting.start();await flush();
  expect(h.navigate).toHaveBeenCalledWith('/pay/success?ref=ORD-WAIT123');expect(h.snap().paid).toBe(false);
 });
});

describe('payment waiting copy',()=>{
 it('cycles between approval and confirmation while online',()=>{
  const base={offline:false,mode:'live' as const,paid:false};
  expect(statusLine(base,0)).toBe('Waiting for your approval');
  expect(statusLine(base,1)).toBe('Confirming your payment');
  expect(statusLine({...base,offline:true},1)).toBe('Waiting for your connection');
  expect(statusLine({...base,mode:'webhook'},0)).toBe('Confirming your payment');
 });
 it('masks the phone and never stores the full number',()=>{
  expect(maskKenyanPhone('254712345678')).toBe('0712•••678');
  expect(maskKenyanPhone('0712 345 678')).toBe('0712•••678');
  expect(maskKenyanPhone('+254112345678')).toBe('0112•••678');
  expect(maskKenyanPhone('12345')).toBeNull();
  expect(trackerSteps('0712•••678',false).map(step=>step.label)).toEqual(['Request sent to 0712•••678','Enter your M-PESA PIN','Ticket released instantly']);
  expect(trackerSteps(null,true).every(step=>step.state==='done')).toBe(true);
  const store=new Map([['ugt-pay-prompt-v1',JSON.stringify({orderId:ORDER,masked:'0712•••678'})]]);
  expect(readPromptPhone(ORDER,{get:k=>store.get(k)??null})).toBe('0712•••678');
  expect(readPromptPhone('ORD-OTHER1',{get:k=>store.get(k)??null})).toBeNull();
  store.set('ugt-pay-prompt-v1',JSON.stringify({orderId:ORDER,masked:'0712345678'}));
  expect(readPromptPhone(ORDER,{get:k=>store.get(k)??null})).toBeNull();
 });
 it('prefills support with the order reference only',()=>{
  expect(supportMessage(ORDER)).toContain('Order reference: ORD-WAIT123');
 });
});

describe('payment waiting screen',()=>{
 it('renders the tracker, status line, amount panel and a live region on the server',async()=>{
  vi.useRealTimers();
  const {default:PaymentWaiting}=await import('@/app/_components/PaymentWaiting');
  const html=renderToStaticMarkup(createElement(PaymentWaiting,{orderId:ORDER}));
  expect(html).toContain('Request sent to your phone');
  expect(html).toContain('Enter your M-PESA PIN');
  expect(html).toContain('Ticket released instantly');
  expect(html).toContain('aria-current="step"');
  expect(html).toContain('Waiting for your approval');
  expect(html).toMatch(/role="status" aria-live="polite"/);
  expect(html).toContain('ORD-WAIT123');
  expect(html).not.toContain('No payment prompt?');
 });
 it('keeps the pulse static under reduced motion and tap targets at 44px or more',()=>{
  const css=readFileSync('app/_components/PaymentWaiting.module.css','utf8');
  expect(css).toMatch(/\.dot\{[^}]*width:9px;height:9px/);
  expect(css).toMatch(/@media \(prefers-reduced-motion:no-preference\)\{\s*\.dot\{animation/);
  expect(css).not.toMatch(/^\.dot\{[^}]*animation/m);
  expect(css).toContain('border-radius:14px');
  expect(css).toMatch(/\.primary,\.secondary\{min-height:48px/);
  expect(css).toMatch(/\.links a\{[^}]*min-height:44px/);
 });
 it('serves /pay as its own non-indexed route with a canonical',async()=>{
  vi.useRealTimers();
  const page=await import('@/app/pay/page');
  expect(page.metadata.alternates?.canonical).toBe('https://urbangangtour.co.ke/pay');
  expect(page.metadata.robots).toMatchObject({index:false});
  const missing=renderToStaticMarkup(await page.default({searchParams:Promise.resolve({ref:'not-an-order'})}));
  expect(missing).toContain('Check your payment');expect(missing).toContain('/my-tickets');
 });
});
