// Screen 2 (details and pay) for tickets: rendered checkout with only browser
// I/O and React hook scheduling substituted. No provider or live request.
import {Children,createElement,createRef,isValidElement,type ReactElement,type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
type State={values:unknown[];refs:{current:unknown}[];effects:(()=>void|(()=>void))[]};
const hooks=vi.hoisted(()=>({active:null as State|null,index:0,refIndex:0}));
vi.mock('react',async original=>{
 const real=await original<typeof import('react')>();return {...real,
  useState:(initial:unknown)=>{if(!hooks.active)return real.useState(initial);const s=hooks.active,i=hooks.index++;if(!(i in s.values))s.values[i]=typeof initial==='function'?initial():initial;return[s.values[i],(v:unknown)=>{s.values[i]=typeof v==='function'?v(s.values[i]):v}]},
  useRef:(initial:unknown)=>{if(!hooks.active)return real.useRef(initial);return hooks.active.refs[hooks.refIndex++]??(hooks.active.refs[hooks.refIndex-1]={current:initial})},
  useEffect:(effect:()=>void|(()=>void))=>{if(!hooks.active)return real.useEffect(effect);hooks.active.effects.push(effect)},
  useContext:(context:Parameters<typeof real.useContext>[0])=>hooks.active?{locale:'en'}:real.useContext(context),
 };
});
import {LiveCommerce,checkoutReferralFromSearch,ticketBounds,ticketSelectionFromSearch} from '@/app/_components/LiveCommerce';
import GuidedCheckout,{HoldPill,checkoutPayMessages,ticketIssueCodes,MAX_TICKETS_PER_ORDER} from '@/app/_components/GuidedCheckout';
import {normalizeKenyanMobile,readHoldExpiry,readSavedCheckoutDetails,CHECKOUT_DETAILS_KEY,CHECKOUT_DETAILS_TTL_MS} from '@/lib/client/paystack-checkout-attempt';
import {AFFILIATE_REFERRAL_KEY} from '@/lib/client/affiliate-referral';
import {catalogueProblems} from '@/lib/i18n/messages';

type Props={children?:ReactNode;onSubmit?:(event:{preventDefault:()=>void})=>Promise<void>;[key:string]:any};
const nodes=(tree:ReactNode):ReactElement<Props>[]=>{const list:ReactElement<Props>[]=[];Children.forEach(tree,c=>{if(isValidElement<Props>(c)){list.push(c,...nodes(c.props.children));const values=c.props.values;if(values&&typeof values==='object')for(const value of Object.values(values))if(isValidElement(value))list.push(...nodes(value as ReactNode))}});return list};
const state=():State=>({values:[],refs:[],effects:[]});
function render(s:State,component:()=>ReactNode){hooks.active=s;hooks.index=0;hooks.refIndex=0;s.effects=[];try{return component()}finally{hooks.active=null}}
let requests:{path:string;body:any}[],data:Map<string,string>,session:Map<string,string>,search:string,mobileMoney:boolean;
let paystackReply:()=>Promise<Response>|Response,sessionReply:()=>unknown;
const assign=vi.fn(),response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status});
const tiers=[{name:'Regular',price:500,sellable:true,remaining:50},{name:'VIP',price:1500,sellable:true,remaining:3,per_order_min:1,per_order_max:4}];
beforeEach(()=>{
 requests=[];assign.mockReset();data=new Map();session=new Map();search='?event=event';mobileMoney=true;
 paystackReply=()=>response({ok:true,id:'ORD-TICKET123',orderId:'ORD-TICKET123',total:1000,attemptState:'ready',authorizationUrl:'https://checkout.paystack.com/fixture-ticket'});
 sessionReply=()=>({ok:true,created:false});
 const storage=(s:Map<string,string>)=>({getItem:(k:string)=>s.get(k)??null,setItem:(k:string,v:string)=>{s.set(k,v)},removeItem:(k:string)=>{s.delete(k)}}),events=new EventTarget();
 vi.stubGlobal('localStorage',storage(data));vi.stubGlobal('sessionStorage',storage(session));vi.stubGlobal('location',{get search(){return search}});
 vi.stubGlobal('window',{location:{assign},addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events)});
 vi.stubGlobal('document',{visibilityState:'visible',addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events)});
 vi.stubGlobal('requestAnimationFrame',(callback:FrameRequestCallback)=>{callback(0);return 0});
 vi.stubGlobal('fetch',async(path:string,init?:RequestInit)=>{
  const body=init?.body?JSON.parse(String(init.body)):null;requests.push({path,body});
  if(path==='/api/site-data/events')return response({ok:true,events:[{id:'event',name:'Fixture event',sellable:true,onlineCheckoutAvailable:true,tiers}]});
  if(path==='/api/checkout/fulfillment')return response({pickup:{location:'Fixture'},delivery:{enabled:false,fee:null},payments:{mpesa:false,card:true,paystackMobileMoney:mobileMoney}});
  if(path==='/api/checkout/session?eventId=event'&&!init?.method)return response(sessionReply());
  if(path==='/api/checkout/session')return response({ok:true,created:false});
  if(path==='/api/checkout/recovery')return response({error:'attempt_not_found'},404);
  if(path==='/api/paystack/checkout')return paystackReply();
  throw Error('network forbidden: '+path);
 });
});
afterEach(()=>{hooks.active=null;vi.unstubAllGlobals();vi.useRealTimers()});

async function page(){
 const shell=state(),client=state();let tree=render(shell,()=>LiveCommerce({view:'checkout',eventId:'event'}));shell.effects.forEach(e=>e());tree=render(shell,()=>LiveCommerce({view:'checkout',eventId:'event'}));
 const child=nodes(tree).find(n=>typeof n.type==='function'&&n.type.name==='CommerceClient')!,component=()=> (child.type as (props:Props)=>ReactNode)(child.props);
 tree=render(client,component);const cleanup=client.effects.map(e=>e());
 await vi.waitFor(()=>{tree=render(client,component);expect(renderToStaticMarkup(tree)).toContain('data-pay-method')});
 const rerender=()=>{tree=render(client,component);return tree};
 const find=(predicate:(node:ReactElement<Props>)=>boolean)=>nodes(rerender()).find(predicate);
 return {
  html:()=>renderToStaticMarkup(rerender()),find,
  /** Run the effects of the current render again, as React would after a state change. */
  settle:async()=>{rerender();const more=client.effects.map(e=>e());cleanup.push(...more);await new Promise(resolve=>setTimeout(resolve,0));rerender()},
  type:(name:string,value:string)=>{find(n=>n.type==='input'&&n.props.name===name)!.props.onChange({target:{value,setCustomValidity(){}}});rerender()},
  click:(label:string)=>{find(n=>n.type==='button'&&n.props['aria-label']===label)!.props.onClick();rerender()},
  method:(value:string)=>{find(n=>n.type==='input'&&n.props.name==='paymentMethod'&&n.props.value===value)!.props.onChange({target:{value}});rerender()},
  submit:()=>find(n=>n.type==='form')!.props.onSubmit!({preventDefault:()=>{}}),
  cleanup:()=>cleanup.forEach(fn=>{if(typeof fn==='function')fn()}),
 };
}
const paystackCalls=()=>requests.filter(r=>r.path==='/api/paystack/checkout');

describe('Kenyan phone normalisation',()=>{
 it.each([['0712345678','254712345678'],['0712 345 678','254712345678'],['712345678','254712345678'],['+254 712-345-678','254712345678'],['254712345678','254712345678'],['0110 123 456','254110123456'],['(0712) 345.678','254712345678']])('%s becomes %s',(raw,expected)=>{expect(normalizeKenyanMobile(raw)).toBe(expected)});
 it.each(['','12345','0812345678','07123456789','+1 202 555 0100','2547123456','07l2345678','0712345678 ext 2'])('rejects %j',raw=>{expect(normalizeKenyanMobile(raw)).toBeNull()});
});

describe('hold expiry from the checkout session',()=>{
 const now=Date.parse('2026-12-03T10:00:00Z');
 it('accepts the supported shapes and units',()=>{
  expect(readHoldExpiry({ok:true,expiryTimestamp:now+600000},'event',now)).toBe(now+600000);
  expect(readHoldExpiry({ok:true,expiresAt:new Date(now+300000).toISOString()},'event',now)).toBe(now+300000);
  expect(readHoldExpiry({hold:{holdId:'h',expiryTimestamp:(now+60000)/1000}},'event',now)).toBe(now+60000);
  expect(readHoldExpiry({holds:[{eventId:'other',expiryTimestamp:now+1000},{eventId:'event',expiryTimestamp:now+2000}]},'event',now)).toBe(now+2000);
  // GET /api/checkout/session?eventId= shape, with a device clock 5 minutes fast.
  expect(readHoldExpiry({ok:true,holds:[{holdId:'h',eventId:'event',expiresAt:'2026-12-03T10:10:00.000Z',tickets:2}],serverTime:'2026-12-03T10:00:00.000Z'},'event',now+300000)).toBe(now+300000+600000);
 });
 it('degrades to no pill when absent, past, far away or for another event',()=>{
  for(const value of [null,{ok:true,created:false},{expiryTimestamp:now-1},{expiryTimestamp:now+2*3600000},{expiryTimestamp:'soon'},{hold:{eventId:'other',expiryTimestamp:now+1000}},{holds:[{eventId:'other',expiryTimestamp:now+1000}]}])expect(readHoldExpiry(value,'event',now)).toBeNull();
 });
});

describe('ticket bounds and hand-over',()=>{
 it('caps every tier at the unconfirmed 10-per-order default and the remaining stock',()=>{
  expect(MAX_TICKETS_PER_ORDER).toBe(10);
  expect(ticketBounds({name:'A',price:1})).toEqual({min:1,max:10});
  expect(ticketBounds({name:'A',price:1,per_order_max:20,remaining:null})).toEqual({min:1,max:10});
  expect(ticketBounds({name:'A',price:1,remaining:3})).toEqual({min:1,max:3});
  expect(ticketBounds({name:'A',price:1,per_order_min:2,per_order_max:4})).toEqual({min:2,max:4});
 });
 it('accepts ?ref= promoter codes for tickets only and account codes everywhere',()=>{
  expect(checkoutReferralFromSearch('?event=e&ref=abc',true)).toBe('ABC');
  expect(checkoutReferralFromSearch('?ref=abc',false)).toBe('');
  expect(checkoutReferralFromSearch('?ref='+'ab'.repeat(12),false)).toBe('ab'.repeat(12));
  for(const junk of ['?ref=a','?ref=%3Cscript%3E','?ref='+'x'.repeat(30),''])expect(checkoutReferralFromSearch(junk,true)).toBe('');
 });
 it('reads ?tier=&qty= from the event page, clamped to the tier, and ignores junk',()=>{
  const event={id:'event',name:'E',tiers:[{name:'Gone',price:1,sellable:false},...tiers]};
  expect(ticketSelectionFromSearch(event,'?event=event&tier=2&qty=3')).toEqual({tier:2,qty:3});
  expect(ticketSelectionFromSearch(event,'?event=event&tier=2&qty=9')).toEqual({tier:2,qty:3});
  expect(ticketSelectionFromSearch(event,'?event=event&tier=1&qty=50')).toEqual({tier:1,qty:10});
  expect(ticketSelectionFromSearch(event,'?event=event&tier=0&qty=2')).toEqual({tier:1,qty:2});
  expect(ticketSelectionFromSearch(event,'?event=event&tier=-1&qty=1e3')).toEqual({tier:1,qty:1});
 });
});

describe('screen 2 shell',()=>{
 it('has complete translations',()=>{expect(catalogueProblems(checkoutPayMessages)).toEqual([])});
 it('shows the cart header, dateline and a 3-part progress bar with Details and pay current',()=>{
  const props = {step:0,ticket:true,busy:false,single:true,dateline:'1 event · 2 tickets',headingRef:createRef<HTMLHeadingElement>(),summary:null,children:null};
  const html=renderToStaticMarkup(createElement(GuidedCheckout,props));
  expect(html).toContain('Your Cart');expect(html).toContain('1 event · 2 tickets');expect(html).toContain('Details and pay</h2>');
  expect(html.match(/data-state="(\w+)"/g)).toEqual(['data-state="done"','data-state="current"','data-state="future"']);
  expect(html).toMatch(/aria-current="step"[^>]*>.*Details and pay/);expect(html).not.toContain('data-hold-pill');
 });
 it('counts the hold down in a warning pill that turns danger under two minutes and speaks once a minute',()=>{
  vi.useFakeTimers();vi.setSystemTime(Date.parse('2026-12-03T10:00:00Z'));const now=Date.now();
  const warning=renderToStaticMarkup(createElement(HoldPill,{expiresAt:now+125000}));
  expect(warning).toContain('Held 2:05');expect(warning).toContain('data-tone="warning"');expect(warning).toContain('aria-live="polite"');expect(warning).toContain('held for 3 more minutes');
  const danger=renderToStaticMarkup(createElement(HoldPill,{expiresAt:now+119000}));
  expect(danger).toContain('Held 1:59');expect(danger).toContain('data-tone="danger"');expect(danger).toMatch(/class="[^"]*holdDanger/);
  expect(renderToStaticMarkup(createElement(HoldPill,{expiresAt:now-1}))).toContain('Hold expired');
 });
});

describe('details and pay for tickets',()=>{
 it('defaults to M-Pesa for KES and names the CTA after the hosted Paystack step',async()=>{
  const checkout=await page();
  // No direct prompt is sent yet: the CTA must not promise one, and the phone
  // stays optional because the hosted Paystack page asks for the M-PESA number.
  expect(checkout.html()).toContain('Continue to M-PESA on Paystack');expect(checkout.html()).not.toContain('Send M-PESA Request');
  expect(checkout.html()).toContain('Phone number (optional)');
  expect(checkout.find(n=>n.type==='input'&&n.props.name==='phone')!.props.required).toBeFalsy();
  checkout.method('card');expect(checkout.html()).toContain('Pay by Card');expect(checkout.html()).toContain('Phone number (optional)');
  checkout.method('mobile_money');expect(checkout.html()).toContain('Continue to M-PESA on Paystack');
  expect(checkout.html()).not.toContain('value="mpesa"');expect(checkout.html()).not.toContain('Have a promo code?');
  checkout.cleanup();
 });
 it('offers card only, with the card CTA, when mobile money is not enabled',async()=>{
  mobileMoney=false;const checkout=await page();
  expect(checkout.html()).not.toContain('value="mobile_money"');expect(checkout.html()).toContain('Pay by Card');checkout.cleanup();
 });
 it('uses the 56px stepper within tier bounds and keeps the total in step',async()=>{
  const checkout=await page();
  expect(checkout.find(n=>n.type==='button'&&n.props['aria-label']==='One fewer ticket')!.props.disabled).toBe(true);
  checkout.click('One more ticket');checkout.click('One more ticket');
  expect(checkout.html()).toContain('data-ticket-qty="true">3</output>');expect(checkout.html()).toContain('1 event · 3 tickets');expect(checkout.html()).toMatch(/KES\s?1,500/);
  for(let i=0;i<12;i++)checkout.click('One more ticket');
  expect(checkout.html()).toContain('data-ticket-qty="true">10</output>');
  expect(checkout.find(n=>n.type==='button'&&n.props['aria-label']==='One more ticket')!.props.disabled).toBe(true);
  checkout.cleanup();
 });
 it('shows an inline live error for an invalid phone and never calls Paystack',async()=>{
  const checkout=await page();checkout.type('phone','12345');await checkout.submit();
  expect(paystackCalls()).toHaveLength(0);
  const error=checkout.find(n=>n.type==='p'&&n.props.id==='checkout-phone-error')!;
  expect(error.props['aria-live']).toBe('polite');expect(renderToStaticMarkup(error)).toContain('Enter a Kenyan mobile number');
  expect(checkout.find(n=>n.type==='input'&&n.props.name==='phone')!.props['aria-invalid']).toBe(true);
  checkout.cleanup();
 });
 it('holds two VIP tickets for review when Paystack returns the regular total',async()=>{
  search='?event=event&tier=1&qty=2';
  const checkout=await page();
  checkout.type('phone','0712345678');
  await checkout.submit();
  expect(assign).not.toHaveBeenCalled();
  expect(checkout.html()).toContain('data-held-payment="ORD-TICKET123"');
  expect(paystackCalls()).toHaveLength(1);
  checkout.cleanup();
 });
 it('sends the normalised phone, method, referral and selection from the event page in one guest request',async()=>{
  search='?event=event&tier=1&qty=2';
  paystackReply=()=>response({ok:true,id:'ORD-TICKET123',orderId:'ORD-TICKET123',total:tiers[1].price*2,attemptState:'ready',authorizationUrl:'https://checkout.paystack.com/fixture-ticket'});
  session.set(AFFILIATE_REFERRAL_KEY,JSON.stringify({code:'ab'.repeat(12),termsVersion:'v1',capturedAt:Date.now()}));
  const checkout=await page();checkout.type('name','Guest Buyer');checkout.type('phone','0712 345 678');checkout.type('email','guest@example.test');
  await checkout.submit();
  expect(paystackCalls()).toHaveLength(1);
  expect(paystackCalls()[0].body).toEqual({ticket:{eventId:'event',tier:1,qty:2},referralCode:'ab'.repeat(12),name:'Guest Buyer',phone:'254712345678',email:'guest@example.test',paymentMethod:'mobile_money',idempotencyKey:expect.stringMatching(/^[a-f0-9]{64}$/)});
  expect(requests.some(r=>/login|auth|account/.test(r.path))).toBe(false);
  expect(assign).toHaveBeenCalledWith('https://checkout.paystack.com/fixture-ticket');
  expect(data.has(CHECKOUT_DETAILS_KEY)).toBe(false);
  checkout.cleanup();
 });
 it('carries a ?ref= promoter code into the Paystack request',async()=>{
  search='?event=event&ref=abc';const checkout=await page();checkout.type('phone','0712345678');await checkout.submit();
  expect(paystackCalls()[0].body.referralCode).toBe('ABC');checkout.cleanup();
 });
 it('makes one Paystack call when the pay button is pressed twice',async()=>{
  let release:(value:Response)=>void=()=>{};
  paystackReply=()=>new Promise(resolve=>{release=resolve});
  const checkout=await page();const form=checkout.find(n=>n.type==='form')!;
  const first=form.props.onSubmit!({preventDefault:()=>{}}),second=form.props.onSubmit!({preventDefault:()=>{}});
  await vi.waitFor(()=>expect(paystackCalls()).toHaveLength(1));
  release(response({ok:true,id:'ORD-TICKET123',orderId:'ORD-TICKET123',total:500,attemptState:'ready',authorizationUrl:'https://checkout.paystack.com/fixture-ticket'}));
  await Promise.all([first,second]);
  expect(paystackCalls()).toHaveLength(1);expect(assign).toHaveBeenCalledTimes(1);
  checkout.cleanup();
 });
 it('keeps the same idempotency key when a failed attempt is retried',async()=>{
  paystackReply=()=>response({error:'insufficient_stock'},400);
  const checkout=await page();await checkout.submit();
  expect(checkout.html()).toContain('Not enough tickets are left for this selection.');
  await checkout.submit();
  expect(paystackCalls()).toHaveLength(2);expect(paystackCalls()[1].body.idempotencyKey).toBe(paystackCalls()[0].body.idempotencyKey);
  checkout.cleanup();
 });
 it.each([['max_10_per_order','You can buy up to 10 tickets per order.'],['hold_expired','Your ticket hold expired.'],['constructor','Paystack checkout is unavailable']])('explains a %s refusal',async(error,text)=>{
  paystackReply=()=>response({error},400);
  const checkout=await page();await checkout.submit();expect(checkout.html()).toContain(text);expect(assign).not.toHaveBeenCalled();checkout.cleanup();
 });
 it('remembers details on this device only when asked',async()=>{
  const checkout=await page();checkout.type('name','Guest Buyer');checkout.type('phone','0712345678');
  checkout.find(n=>n.type==='input'&&n.props.name==='saveDetails')!.props.onChange({target:{checked:true}});
  await checkout.submit();
  expect(JSON.parse(data.get(CHECKOUT_DETAILS_KEY)!)).toEqual({name:'Guest Buyer',email:'',phone:'0712345678',savedAt:expect.any(Number)});
  checkout.cleanup();
  const again=await page();
  expect(again.find(n=>n.type==='input'&&n.props.name==='name')!.props.value).toBe('Guest Buyer');
  expect(again.find(n=>n.type==='input'&&n.props.name==='saveDetails')!.props.checked).toBe(true);
  // A visible "forget" control clears the device copy and the form at once.
  again.find(n=>n.type==='button'&&n.props['data-forget-details']!==undefined)!.props.onClick();
  expect(data.has(CHECKOUT_DETAILS_KEY)).toBe(false);
  expect(again.find(n=>n.type==='input'&&n.props.name==='name')!.props.value).toBe('');
  expect(again.find(n=>n.type==='input'&&n.props.name==='saveDetails')!.props.checked).toBe(false);
  again.cleanup();
 });
 it('forgets saved details after 30 days, and ignores records with no save time',async()=>{
  data.set(CHECKOUT_DETAILS_KEY,JSON.stringify({name:'Old Buyer',email:'',phone:'0712345678',savedAt:Date.now()-CHECKOUT_DETAILS_TTL_MS-1000}));
  expect(readSavedCheckoutDetails()).toBeNull();expect(data.has(CHECKOUT_DETAILS_KEY)).toBe(false);
  data.set(CHECKOUT_DETAILS_KEY,JSON.stringify({name:'Legacy Buyer',email:'',phone:''}));
  expect(readSavedCheckoutDetails()).toBeNull();
  data.set(CHECKOUT_DETAILS_KEY,JSON.stringify({name:'Recent Buyer',email:'',phone:'',savedAt:Date.now()-60_000}));
  expect(readSavedCheckoutDetails()).toEqual({name:'Recent Buyer',email:'',phone:''});
 });
 it('maps the Paystack ticket checkout codes to ticket messages',()=>{
  expect(ticketIssueCodes.insufficient_inventory.key).toBe('error.insufficientStock');
  expect(ticketIssueCodes.reservation_conflict.key).toBe('error.changed');
  expect(ticketIssueCodes.ticket_snapshot_conflict.key).toBe('error.changed');
  expect(ticketIssueCodes.tier_not_sellable.key).toBe('error.notSellable');
 });
 it('shows the server hold as a countdown pill and degrades without one',async()=>{
  const plain=await page();await plain.settle();
  const reads=requests.filter(r=>r.path.startsWith('/api/checkout/session'));
  expect(reads).toEqual([{path:'/api/checkout/session?eventId=event',body:null}]);expect(plain.html()).not.toContain('data-hold-pill');plain.cleanup();
  sessionReply=()=>({ok:true,holds:[{holdId:'h1',eventId:'event',expiresAt:new Date(Date.now()+9*60000).toISOString(),tickets:1}],serverTime:new Date().toISOString()});
  const held=await page();await held.settle();
  expect(held.html()).toContain('data-hold-pill');expect(held.html()).toMatch(/Held [89]:\d\d/);held.cleanup();
 });
 it('reads the hold without creating a checkout session',async()=>{
  data.set('ugt-paystack-attempt-v1',JSON.stringify({key:'a'.repeat(64),orderId:'ORD-OLD',state:'unknown'}));
  const checkout=await page();await checkout.settle();
  expect(requests.some(r=>r.path==='/api/checkout/session')).toBe(false);
  expect(requests.filter(r=>r.path.startsWith('/api/checkout/session')).every(r=>r.body===null)).toBe(true);checkout.cleanup();
 });
});
