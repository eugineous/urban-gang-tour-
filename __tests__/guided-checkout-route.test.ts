// Screen 2 server contract: the optional paymentMethod and ?ref= attribution on
// /api/paystack/checkout. Provider, database and ticket pricing are substituted.
import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({attach:vi.fn(),ticket:vi.fn(),referral:vi.fn(),identity:vi.fn(),prepare:vi.fn(),claim:vi.fn(),paystack:vi.fn()}));
vi.mock('@/lib/server/paystack-ticket-checkout',()=>({checkoutPaystackTicket:mocks.ticket}));
vi.mock('@/lib/server/affiliate-program',()=>({recordOrderReferral:mocks.referral,attachAffiliateCode:mocks.attach,normalizePromoterCode:(raw:unknown)=>{if(typeof raw!=='string')return null;const code=raw.trim().toUpperCase();return /^[A-Z0-9][A-Z0-9_-]{2,23}$/.test(code)&&!/^[A-F0-9]{24}$/.test(code)?code:null}}));
vi.mock('@/lib/server/checkout-session',()=>({checkoutPrincipal:()=> 'checkout:fixture'}));
vi.mock('@/lib/server/paystack-attempts',()=>({paystackAttemptIdentity:mocks.identity,PaystackAttemptConflict:class extends Error{},recoverPaystackAttempt:async()=>null,preparePaystackAttempt:mocks.prepare,claimPaystackInitiation:mocks.claim,recordPaystackAuthorization:async()=>true,markPaystackInitiationUnknown:async()=>true,savedPaystackPurchase:async()=>null}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:async()=>[]}));
vi.mock('@/lib/server/customer-account',()=>({validatedCurrentBuyer:async()=>null,ensureCustomerAccountSchema:async()=>{}}));
vi.mock('@/lib/server/origin',()=>({sameOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'test',PURCHASE_NETWORK_LIMIT:1000}));
vi.mock('@/lib/server/catalog',()=>({getProducts:async()=>({tee:{id:'tee',price:100}}),serverTotalWithPromos:async()=>({total:100,lines:[{id:'tee',name:'T-shirt',qty:1,unit:100}],appliedPromoCode:null})}));
vi.mock('@/lib/server/notify',()=>({notifyNewOrder:vi.fn(async()=>{})}));
vi.mock('@/lib/server/merch-variants',()=>({applyVerifiedMerchVariants:async(_:unknown,lines:unknown)=>({lines,adjustment:0})}));
vi.mock('@/lib/server/merch-personalization',()=>({applyVerifiedMerchPersonalization:async(_:unknown,lines:unknown)=>lines}));
vi.mock('@/lib/server/checkout-fulfillment',()=>({checkoutDeliveryContact:(input:{name?:string;phone?:string})=>({name:input.name||'',phone:input.phone||''}),resolveCheckoutFulfillment:()=>({choice:{method:'pickup'},fee:0}),ensureCheckoutFulfillmentSchema:async()=>{}}));
vi.mock('@/lib/server/inventory',()=>({assertMerchStockAvailable:async()=>{}}));
vi.mock('@/lib/server/alert',()=>({alertCritical:async()=>{}}));
vi.mock('@/lib/server/paystack',()=>({paystackConfigured:()=>true,paystackInit:mocks.paystack}));
import {POST} from '@/app/api/paystack/checkout/route';

const code='ab'.repeat(12),key='k'.repeat(64);
const post=(body:unknown)=>POST(new Request('https://urbangangtour.co.ke/api/paystack/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
beforeEach(()=>{
 vi.clearAllMocks();
 mocks.referral.mockResolvedValue(true);mocks.attach.mockResolvedValue(true);
 mocks.ticket.mockImplementation(async()=>Response.json({ok:true,id:'ORD-TICKET',orderId:'ORD-TICKET',total:1000,attemptState:'ready',authorizationUrl:'https://checkout.paystack.com/t'}));
 mocks.identity.mockReturnValue({scopeHash:'a'.repeat(64),tokenHash:'b'.repeat(64),requestHash:'c'.repeat(64)});
 mocks.prepare.mockImplementation(async(_identity:unknown,order:{id:string;total:number})=>({attempt:{id:'attempt',orderId:order.id,total:order.total,state:'prepared'},created:true}));
 mocks.claim.mockImplementation(async()=>{const order=mocks.prepare.mock.calls.at(-1)![1];return {attempt:{id:'attempt',orderId:order.id,total:order.total,state:'initiating'},nonce:'n'.repeat(32)}});
 mocks.paystack.mockResolvedValue({ok:true,url:'https://checkout.paystack.com/m'});
});

describe('ticket checkout from the details-and-pay screen',()=>{
 it('strips the method and referral before the strict ticket schema and attributes the created order',async()=>{
  const response=await post({ticket:{eventId:'event',tier:0,qty:2},name:'Guest Buyer',phone:'254712345678',paymentMethod:'mobile_money',referralCode:code,idempotencyKey:key});
  expect(response.status).toBe(200);
  expect(mocks.ticket).toHaveBeenCalledOnce();
  expect(mocks.ticket.mock.calls[0][1]).toEqual({ticket:{eventId:'event',tier:0,qty:2},name:'Guest Buyer',phone:'254712345678',idempotencyKey:key});
  // Method and referral reach the ticket Paystack metadata as options, never the schema.
  expect(mocks.ticket.mock.calls[0][2]).toEqual({channel:'mobile_money',referralCode:code});
  expect(mocks.referral).toHaveBeenCalledWith('ORD-TICKET',code);expect(mocks.attach).not.toHaveBeenCalled();
  expect((await response.json()).authorizationUrl).toBe('https://checkout.paystack.com/t');
 });
 it('attributes an admin-issued promoter code from ?ref= without repricing',async()=>{
  const response=await post({ticket:{eventId:'event',tier:0,qty:2},referralCode:'abc',idempotencyKey:key});
  expect(response.status).toBe(200);
  expect(mocks.ticket.mock.calls[0][1]).toEqual({ticket:{eventId:'event',tier:0,qty:2},idempotencyKey:key});
  expect(mocks.attach).toHaveBeenCalledWith('ORD-TICKET','ABC');expect(mocks.referral).not.toHaveBeenCalled();
 });
 it('never attributes a refused ticket checkout and keeps checkout when attribution fails',async()=>{
  mocks.ticket.mockResolvedValueOnce(Response.json({error:'insufficient_stock'},{status:400}));
  expect((await post({ticket:{eventId:'event',tier:0,qty:2},referralCode:code,idempotencyKey:key})).status).toBe(400);
  expect(mocks.referral).not.toHaveBeenCalled();
  mocks.referral.mockRejectedValueOnce(Error('attribution unavailable'));
  const response=await post({ticket:{eventId:'event',tier:0,qty:2},referralCode:code,idempotencyKey:key});
  expect(response.status).toBe(200);expect((await response.json()).orderId).toBe('ORD-TICKET');
 });
 it.each([
  [{paymentMethod:'mpesa'},'invalid_payment_method'],[{paymentMethod:'bank'},'invalid_payment_method'],[{paymentMethod:1},'invalid_payment_method'],
  [{referralCode:'A'},'invalid_referral_code'],[{referralCode:'has space'},'invalid_referral_code'],[{referralCode:7},'invalid_referral_code'],
 ])('rejects %j before any ticket or provider work',async(extra,error)=>{
  const response=await post({ticket:{eventId:'event',tier:0,qty:1},idempotencyKey:key,...extra});
  expect(response.status).toBe(400);expect(await response.json()).toEqual({error});
  expect(mocks.ticket).not.toHaveBeenCalled();expect(mocks.paystack).not.toHaveBeenCalled();
 });
});

describe('merchandise checkout keeps its contract',()=>{
 it('excludes the preferred method from the attempt identity and records it, with the referral, in Paystack metadata',async()=>{
  const response=await post({items:[{id:'tee',qty:1}],paymentMethod:'card',referralCode:code,idempotencyKey:key});
  expect(response.status).toBe(200);
  expect(mocks.identity.mock.calls[0][2]).not.toHaveProperty('paymentMethod');
  expect(mocks.identity.mock.calls[0][2]).toMatchObject({items:[{id:'tee',qty:1}],referralCode:code});
  const init=mocks.paystack.mock.calls[0][0];
  expect(init.channels).toEqual(['card','mobile_money']);expect(init.amountKes).toBe(100);
  expect(init.metadata).toEqual({order_id:init.reference,preferred_channel:'card',referral_code:code});
 });
 it('keeps merchandise attribution to 24-hex account codes',async()=>{
  const response=await post({items:[{id:'tee',qty:1}],referralCode:'ABC',idempotencyKey:key});
  expect(response.status).toBe(400);expect(await response.json()).toEqual({error:'invalid_referral_code'});expect(mocks.paystack).not.toHaveBeenCalled();
 });
 it('still rejects unknown fields',async()=>{
  const response=await post({items:[{id:'tee',qty:1}],idempotencyKey:key,amount:1});
  expect(response.status).toBe(400);expect(await response.json()).toEqual({error:'unexpected_field:amount'});expect(mocks.paystack).not.toHaveBeenCalled();
 });
});
