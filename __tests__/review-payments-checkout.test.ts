import {beforeEach,describe,expect,it,vi} from 'vitest';
// #23: an unpaid attempt must not consume a promo use. #57: a new Paystack
// order fires the owner's "New order" notification exactly once.
const s=vi.hoisted(()=>({q:vi.fn(),price:vi.fn(),recover:vi.fn(),prepare:vi.fn(),claim:vi.fn(),init:vi.fn(),notify:vi.fn(),promoUse:vi.fn(),promoOnce:vi.fn()}));
vi.mock('next/server',async()=>({...await vi.importActual<typeof import('next/server')>('next/server'),after:(task:()=>unknown)=>{void task()}}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:s.q}));
vi.mock('@/lib/server/origin',()=>({sameOrigin:()=>true}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'fixture',PURCHASE_NETWORK_LIMIT:1000}));
vi.mock('@/lib/server/checkout-session',()=>({checkoutPrincipal:()=> 'checkout:fixture'}));
vi.mock('@/lib/server/customer-account',()=>({validatedCurrentBuyer:async()=>null,ensureCustomerAccountSchema:async()=>{}}));
vi.mock('@/lib/server/checkout-fulfillment',()=>({checkoutDeliveryContact:()=>({name:'Buyer Example',phone:'+254712345678'}),resolveCheckoutFulfillment:()=>({choice:{method:'pickup'},fee:0}),ensureCheckoutFulfillmentSchema:async()=>{}}));
vi.mock('@/lib/server/catalog',()=>({getProducts:async()=>({tee:{price:100}}),serverTotalWithPromos:s.price}));
vi.mock('@/lib/server/merch-variants',()=>({applyVerifiedMerchVariants:async(_:unknown,lines:unknown[])=>({lines,adjustment:0})}));
vi.mock('@/lib/server/merch-personalization',()=>({applyVerifiedMerchPersonalization:async(_:unknown,lines:unknown[])=>lines}));
vi.mock('@/lib/server/inventory',()=>({assertMerchStockAvailable:async()=>{}}));
vi.mock('@/lib/server/promos',()=>({recordPromoCodeUse:s.promoUse,recordPromoCodeUseOnce:s.promoOnce}));
vi.mock('@/lib/server/notify',()=>({notifyNewOrder:s.notify}));
vi.mock('@/lib/server/affiliate-program',()=>({recordOrderReferral:async()=>false}));
vi.mock('@/lib/server/alert',()=>({alertCritical:async()=>{}}));
vi.mock('@/lib/server/paystack',()=>({paystackConfigured:()=>true,paystackInit:s.init}));
vi.mock('@/lib/server/paystack-attempts',()=>({
 paystackAttemptIdentity:()=>({scopeHash:'a'.repeat(64),tokenHash:'b'.repeat(64),requestHash:'c'.repeat(64)}),
 PaystackAttemptConflict:class extends Error{},recoverPaystackAttempt:s.recover,preparePaystackAttempt:s.prepare,
 claimPaystackInitiation:s.claim,recordPaystackAuthorization:async()=>true,markPaystackInitiationUnknown:async()=>true,savedPaystackPurchase:async()=>null,
}));
import {POST} from '@/app/api/paystack/checkout/route';
const attempt={id:'ATTEMPT',orderId:'ORD-PROMO1',total:80,state:'prepared'};
const request=()=>new Request('https://urbangangtour.co.ke/api/paystack/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'tee',qty:1}],promoCode:'LIMITED',email:'buyer@example.com',idempotencyKey:'k'.repeat(64)})});
beforeEach(()=>{vi.clearAllMocks();s.q.mockResolvedValue([]);s.recover.mockResolvedValue(null);
 s.price.mockResolvedValue({total:80,lines:[{id:'tee',name:'Tee',qty:1,unit:80}],appliedPromoCode:{promoId:9}});
 s.prepare.mockResolvedValue({attempt,created:true});s.claim.mockResolvedValue({attempt,nonce:'nonce'});
 s.init.mockResolvedValue({ok:true,url:'https://checkout.paystack.com/fixture'});s.notify.mockResolvedValue(undefined);});

describe('Paystack checkout creation side effects',()=>{
 it('saves the promo with the unpaid attempt but does not count a redemption',async()=>{
  expect((await POST(request())).status).toBe(200);
  expect(s.prepare.mock.calls[0][1].context).toEqual({promoId:9,referralCode:null});
  expect(s.promoUse).not.toHaveBeenCalled();expect(s.promoOnce).not.toHaveBeenCalled();
  expect(s.q.mock.calls.some(([sql])=>/ops_promos/.test(sql))).toBe(false);
 });
 it('notifies the owner once for a newly created order',async()=>{
  await POST(request());
  expect(s.notify).toHaveBeenCalledTimes(1);
  expect(s.notify).toHaveBeenCalledWith({id:'ORD-PROMO1',total:80,name:'Buyer Example',email:'buyer@example.com',phone:'+254712345678',status:'pending'});
 });
 it('does not notify again for a retried request that reuses the existing attempt',async()=>{
  s.prepare.mockResolvedValue({attempt,created:false});
  await POST(request());
  expect(s.notify).not.toHaveBeenCalled();
 });
});
