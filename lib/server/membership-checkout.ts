// Paystack checkout for an Urban Gang membership (owner decision, 3 Dec 2026).
// The same durable Paystack attempt ledger as tickets and the magazine: the
// price comes from the server tier table, a retry with the same session and
// idempotency key returns the same order (never a second charge), and the
// order is marked paid only by the existing verified settlement path.
import {NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {q} from './db';
import {paystackConfigured,paystackInit} from './paystack';
import {checkoutPrincipal} from './checkout-session';
import {checkoutDeliveryContact,ensureCheckoutFulfillmentSchema} from './checkout-fulfillment';
import {ensureCustomerAccountSchema,validatedCurrentBuyer} from './customer-account';
import {PaystackAttemptConflict,claimPaystackInitiation,markPaystackInitiationUnknown,paystackAttemptIdentity,preparePaystackAttempt,recordPaystackAuthorization,recoverPaystackAttempt,savedPaystackPurchase,type PaystackAttempt} from './paystack-attempts';
import {isMembershipTier,membershipLineId,membershipTier,type MembershipTierId} from '@/lib/shared/membership';
import {ensureMembershipSchema,memberKey,recordPendingMembership} from './membership';

const FIELDS=['tier','email','name','phone','idempotencyKey','paymentMethod'];
const EMAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MEMBERSHIP_CALLBACK='https://urbangangtour.co.ke/membership/success';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const respond=(attempt:PaystackAttempt)=>json({ok:true,orderId:attempt.orderId,total:attempt.total,attemptState:attempt.state,...(attempt.authorizationUrl?{authorizationUrl:attempt.authorizationUrl}:{})},attempt.authorizationUrl?200:202);

export type MembershipCheckoutBody={tier:MembershipTierId;email:string;name:string;phone:string;idempotencyKey:string;paymentMethod?:'card'|'mobile_money'};
/** Strict schema: unknown fields (a price included) or a wrong type are rejected, never dropped. */
export function parseMembershipCheckout(body:Record<string,unknown>):MembershipCheckoutBody{
 const unknown=Object.keys(body).find(key=>!FIELDS.includes(key));
 if(unknown)throw Error('unexpected_field:'+unknown.slice(0,40));
 if(!isMembershipTier(body.tier))throw Error('invalid_tier');
 if(typeof body.email!=='string'||body.email.trim().length>200||!EMAIL.test(body.email.trim()))throw Error('invalid_email');
 const contact=checkoutDeliveryContact({name:body.name,phone:body.phone},false);
 if(!contact.name||!contact.phone)throw Error('name_and_phone_required');
 if(typeof body.idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(body.idempotencyKey))throw Error('invalid_idempotency_key');
 if(body.paymentMethod!==undefined&&body.paymentMethod!=='card'&&body.paymentMethod!=='mobile_money')throw Error('invalid_payment_method');
 return {tier:body.tier,email:body.email.trim(),name:contact.name,phone:contact.phone,idempotencyKey:body.idempotencyKey,...(body.paymentMethod?{paymentMethod:body.paymentMethod}:{})};
}

export async function checkoutMembership(req:Request,raw:Record<string,unknown>):Promise<Response>{
 let body:MembershipCheckoutBody;
 try{body=parseMembershipCheckout(raw)}catch(error){return json({error:error instanceof Error?error.message:'invalid_request'},400)}
 if(!paystackConfigured())return json({error:'card_not_configured'},503);
 const owner=checkoutPrincipal(req);
 if(!owner)return json({error:'checkout_session_required'},428);
 const tier=membershipTier(body.tier);
 const identity=paystackAttemptIdentity(owner,body.idempotencyKey,{membership:tier.id,email:body.email,name:body.name,phone:body.phone});
 let attempt:PaystackAttempt|null=null;
 try{
  await q("ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_method TEXT DEFAULT 'mpesa'");await q('ALTER TABLE orders ADD COLUMN IF NOT EXISTS paystack_ref TEXT');
  await ensureCheckoutFulfillmentSchema();await ensureCustomerAccountSchema();await ensureMembershipSchema();
  attempt=await recoverPaystackAttempt(identity);
  if(attempt&&attempt.state!=='prepared')return respond(attempt);
  if(attempt){
   const saved=await savedPaystackPurchase(identity);
   await recordPendingMembership(attempt.orderId,tier.id,saved.total,memberKey(body.email,body.phone));
  }else{
   const buyer=await validatedCurrentBuyer(req);
   const id='ORD-'+Date.now().toString(36).toUpperCase()+randomUUID().replace(/-/g,'').slice(0,24).toUpperCase();
   const prepared=await preparePaystackAttempt(identity,{id,items:[{id:membershipLineId(tier.id),qty:1,name:'Urban Gang '+tier.name+' membership (30 days)',unit:tier.priceKes}],total:tier.priceKes,name:body.name,email:body.email,phone:body.phone,userId:buyer?.id??null,fulfillment:null,context:{promoId:null,referralCode:null}});
   attempt=prepared.attempt;
   await recordPendingMembership(attempt.orderId,tier.id,attempt.total,memberKey(body.email,body.phone));
   if(!prepared.created){const recovered=await recoverPaystackAttempt(identity);if(recovered&&recovered.state!=='prepared')return respond(recovered)}
  }
  const claim=await claimPaystackInitiation(identity);
  if(!claim){const recovered=await recoverPaystackAttempt(identity);return recovered?respond(recovered):json({error:'recovery_unavailable'},503)}
  try{
   const result=await paystackInit({email:body.email,amountKes:claim.attempt.total,reference:claim.attempt.orderId,callbackUrl:MEMBERSHIP_CALLBACK+'?ref='+encodeURIComponent(claim.attempt.orderId),
    metadata:{order_id:claim.attempt.orderId,product:'membership',tier:tier.id,...(body.paymentMethod?{preferred_channel:body.paymentMethod}:{})},channels:body.paymentMethod==='card'?['card','mobile_money']:['mobile_money','card']});
   if(!result.ok||!result.url||!await recordPaystackAuthorization(claim.attempt.id,claim.nonce,result.url))throw Error('initialization_uncertain');
   return respond({...claim.attempt,state:'ready',authorizationUrl:result.url});
  }catch{
   await markPaystackInitiationUnknown(claim.attempt.id,claim.nonce).catch(()=>false);
   return json({ok:false,orderId:claim.attempt.orderId,total:claim.attempt.total,attemptState:'unknown',error:'payment_outcome_unknown'},202);
  }
 }catch(error){
  if(error instanceof PaystackAttemptConflict)return json({error:'attempt_request_conflict'},409);
  return json({error:'membership_checkout_unavailable',...(attempt?{orderId:attempt.orderId,total:attempt.total,attemptState:attempt.state}:{})},503);
 }
}
