import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// Release 4 repair pass: per-order cap on every paid path, hosted M-PESA
// metadata, promoter ?ref= passthrough, hold refusal handling on the panel and
// the Paystack-verified payer identity.
const m=vi.hoisted(()=>({init:vi.fn(),claim:vi.fn()}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:async()=>[],qSchema:async()=>{},db:()=>null}));
vi.mock('@/lib/server/paystack-ticket-policy',()=>({paystackTicketsEnabled:()=>true}));
vi.mock('@/lib/server/checkout-session',()=>({checkoutPrincipal:()=> 'checkout:'+'a'.repeat(64)}));
vi.mock('@/lib/server/customer-account',()=>({validatedCurrentBuyer:async()=>null,ensureCustomerAccountSchema:async()=>{}}));
vi.mock('@/lib/server/checkout-fulfillment',()=>({checkoutDeliveryContact:(input:{name?:string;phone?:string})=>({name:input.name||'',phone:input.phone||''}),ensureCheckoutFulfillmentSchema:async()=>{}}));
vi.mock('@/lib/server/paystack-attempts',()=>({paystackAttemptIdentity:()=>({scopeHash:'s',tokenHash:'t',requestHash:'r'}),recoverPaystackAttempt:async()=>null,
 preparePaystackAttempt:async(_i:unknown,order:{id:string;total:number})=>({attempt:{id:'A1',orderId:order.id,total:order.total,state:'prepared'},created:true}),
 recordPaystackAuthorization:async()=>true,markPaystackInitiationUnknown:async()=>true,PaystackAttemptConflict:class extends Error{},ensurePaystackAttemptSchema:async()=>{}}));
vi.mock('@/lib/server/paystack-tickets',async original=>({...await original<typeof import('@/lib/server/paystack-tickets')>(),ensurePaystackTicketSchema:async()=>{},
 pricePaystackTicket:async(selection:{eventId:string;tier:number;qty:number})=>({...selection,tierName:'Regular',unit:500,name:'Show - Regular'}),claimPaystackTicket:m.claim}));
vi.mock('@/lib/server/paystack',async original=>({...await original<typeof import('@/lib/server/paystack')>(),paystackInit:m.init}));
import {checkoutPaystackTicket} from '@/lib/server/paystack-ticket-checkout';
import {parseTicketSelection,LEGACY_MAX_TICKETS_PER_ORDER} from '@/lib/server/paystack-tickets';
import {parseMarketplaceSelection,marketplacePurchase} from '@/lib/server/paystack-marketplace-tickets';
import {validateEventTiers,MAX_TICKETS_PER_ORDER as ADMIN_CAP} from '@/lib/server/event-tier-input';
import {MAX_TICKETS_PER_ORDER} from '@/lib/server/ticket-inventory';
import {paystackPayerIdentity} from '@/lib/server/paystack';
import {referralFromSearch,checkoutHref,blockingHoldCode} from '@/app/_components/TicketPanel';

const body=(qty=2)=>({ticket:{eventId:'show',tier:0,qty},name:'Guest',phone:'',email:'',idempotencyKey:'k'.repeat(40)});
const req=()=>new Request('https://urbangangtour.co.ke/api/paystack/checkout',{method:'POST'});
beforeEach(()=>{
 vi.clearAllMocks();
 m.claim.mockImplementation(async(_i:unknown,orderId:string)=>({attempt:{id:'A1',orderId,total:1000,state:'initiating'},nonce:'n'}));
 m.init.mockResolvedValue({ok:true,url:'https://checkout.paystack.com/x'});
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});

describe('10 tickets per order on every paid path',()=>{
 it('owned tickets: 11 is above_max, stored pre-Release-4 snapshots up to 20 still parse',()=>{
  expect(MAX_TICKETS_PER_ORDER).toBe(10);expect(ADMIN_CAP).toBe(MAX_TICKETS_PER_ORDER);
  expect(parseTicketSelection({eventId:'show',tier:0,qty:10})).toEqual({eventId:'show',tier:0,qty:10});
  expect(()=>parseTicketSelection({eventId:'show',tier:0,qty:11})).toThrow('above_max');
  expect(()=>parseTicketSelection({eventId:'show',tier:0,qty:21})).toThrow('invalid_ticket');
  expect(parseTicketSelection({eventId:'show',tier:0,qty:15},LEGACY_MAX_TICKETS_PER_ORDER).qty).toBe(15);
 });
 it('marketplace: 11 is refused for a new selection, an old 15-ticket snapshot still parses for settlement',()=>{
  expect(()=>parseMarketplaceSelection({eventId:'mkt-show',tier:0,qty:11})).toThrow('above_max');
  expect(parseMarketplaceSelection({eventId:'mkt-show',tier:0,qty:10}).qty).toBe(10);
  // Only the selection bound matters here; the rest of the snapshot is invalid on purpose.
  expect(()=>marketplacePurchase({eventId:'mkt-show',tier:0,qty:15})).toThrow('marketplace_snapshot_invalid');
 });
 it('the admin tier editor accepts at most 10 and defaults to 10',()=>{
  expect(validateEventTiers([{name:'General',price:500,per_order_max:11}]).ok).toBe(false);
  expect(validateEventTiers([{name:'General',price:500}])).toEqual({ok:true,tiers:[{name:'General',price:500,capacity:null,per_order_min:1,per_order_max:10}]});
 });
 it('ticket checkout answers 400 above_max for 11 before any order is prepared',async()=>{
  const r=await checkoutPaystackTicket(req(),body(11));
  expect(r.status).toBe(400);expect(await r.json()).toEqual({error:'above_max'});expect(m.claim).not.toHaveBeenCalled();
 });
});

describe('hosted M-PESA is labelled and routed honestly',()=>{
 it('orders mobile_money first and records preferred_channel and referral_code in Paystack metadata',async()=>{
  const r=await checkoutPaystackTicket(req(),body(),{channel:'mobile_money',referralCode:'ABC'});
  expect(r.status).toBe(200);
  const init=m.init.mock.calls[0][0];
  expect(init.channels).toEqual(['mobile_money','card']);
  expect(init.metadata).toEqual({order_id:expect.stringMatching(/^ORD-/),preferred_channel:'mobile_money',referral_code:'ABC'});
 });
 it('keeps card first and adds nothing when no preference is given',async()=>{
  await checkoutPaystackTicket(req(),body());
  expect(m.init.mock.calls[0][0].channels).toEqual(['card','mobile_money']);
  expect(m.init.mock.calls[0][0].metadata).toEqual({order_id:expect.stringMatching(/^ORD-/)});
 });
});

describe('event panel hand-off',()=>{
 it('passes a promoter or account ?ref= through to checkout and drops anything else',()=>{
  expect(referralFromSearch('?ref=abc')).toBe('ABC');
  expect(referralFromSearch('?ref='+'ab'.repeat(12))).toBe('ab'.repeat(12));
  expect(referralFromSearch('?ref=<x>')).toBe('');expect(referralFromSearch('')).toBe('');
  expect(checkoutHref('evt',{tier:0,qty:2},'ABC')).toBe('/checkout?event=evt&tier=0&qty=2&ref=ABC');
  expect(checkoutHref('evt',{tier:0,qty:2})).toBe('/checkout?event=evt&tier=0&qty=2');
 });
 it('stays on the panel only for refusals that mean the selection cannot be bought',()=>{
  for(const code of ['insufficient_stock','max_10_per_order','below_min','above_max','tier_not_sellable','event_not_sellable'])expect(blockingHoldCode(409,{error:code})).toBe(code);
  // Hold limits, a lapsed clock, a busy event, a missing session or rate limits still open checkout.
  for(const [status,code] of [[409,'hold_limit_reached'],[409,'hold_expired'],[503,'holds_busy'],[428,'checkout_session_required'],[429,'too_many_requests']] as const)expect(blockingHoldCode(status,{error:code})).toBeNull();
  expect(blockingHoldCode(409,null)).toBeNull();
 });
});

describe('Paystack-verified payer identity',()=>{
 const reply=(data:unknown)=>vi.stubGlobal('fetch',vi.fn(async()=>Response.json({status:true,data})));
 beforeEach(()=>{vi.stubEnv('PAYSTACK_ENABLED','true');vi.stubEnv('PAYSTACK_SECRET_KEY','sk_test_fixture')});
 it('reads the charged M-PESA number for mobile money, never the typed contact',async()=>{
  reply({reference:'ORD-PAYER1',currency:'KES',status:'success',channel:'mobile_money',authorization:{channel:'mobile_money',mobile_money_number:'0722000222',signature:null},customer:{phone:'0799999999'}});
  expect(await paystackPayerIdentity('ORD-PAYER1')).toEqual({ok:true,paid:true,channel:'mobile_money',msisdn:'254722000222',cardSignature:null});
 });
 it('reads the card authorization signature for cards',async()=>{
  reply({reference:'ORD-PAYER2',currency:'KES',status:'success',channel:'card',authorization:{channel:'card',signature:'SIG_abc123XYZ'},customer:{phone:''}});
  expect(await paystackPayerIdentity('ORD-PAYER2')).toEqual({ok:true,paid:true,channel:'card',msisdn:null,cardSignature:'SIG_abc123XYZ'});
 });
 it('fails closed on a mismatched reference or an unconfigured account',async()=>{
  reply({reference:'ORD-OTHER',currency:'KES',status:'success',channel:'card',authorization:{signature:'SIG_abc123XYZ'}});
  expect(await paystackPayerIdentity('ORD-PAYER3')).toEqual({ok:false});
  vi.stubEnv('PAYSTACK_ENABLED','false');
  expect(await paystackPayerIdentity('ORD-PAYER3')).toEqual({ok:false});
 });
});
