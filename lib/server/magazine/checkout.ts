// Paystack checkout for one magazine issue: the 'digital' product kind.
// Reuses the existing durable Paystack attempt ledger (paystack-attempts.ts),
// so retries are idempotent (same principal + idempotency key = same order,
// never a second charge) and the provider is initialized at most once. The
// price is read from the issue record on the server; the browser never sends
// one. Settlement is the existing webhook -> settlePaystackOrder path, which
// marks the order paid only when Paystack's amount equals the stored total.
import {NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {q} from '../db';
import {paystackConfigured,paystackInit} from '../paystack';
import {checkoutPrincipal} from '../checkout-session';
import {checkoutDeliveryContact,ensureCheckoutFulfillmentSchema} from '../checkout-fulfillment';
import {ensureCustomerAccountSchema,validatedCurrentBuyer} from '../customer-account';
import {PaystackAttemptConflict,claimPaystackInitiation,markPaystackInitiationUnknown,paystackAttemptIdentity,preparePaystackAttempt,recordPaystackAuthorization,recoverPaystackAttempt,savedPaystackPurchase,type PaystackAttempt} from '../paystack-attempts';
import {isIssueId,magazineLineId,validPrice} from '@/lib/shared/magazine';
import {ensureMagazineSchema,getIssue,recordPurchase} from './store';

const FIELDS=['issueId','email','name','phone','idempotencyKey','paymentMethod'];
const EMAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAGAZINE_CALLBACK='https://urbangangtour.co.ke/magazine/success';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const respond=(attempt:PaystackAttempt)=>json({ok:true,orderId:attempt.orderId,total:attempt.total,attemptState:attempt.state,...(attempt.authorizationUrl?{authorizationUrl:attempt.authorizationUrl}:{})},attempt.authorizationUrl?200:202);

export type MagazineCheckoutBody={issueId:string;email:string;name:string;phone:string;idempotencyKey:string;paymentMethod?:'card'|'mobile_money'};
/** Strict schema: unknown fields, a price, or a wrong type are rejected, never dropped. */
export function parseMagazineCheckout(body:Record<string,unknown>):MagazineCheckoutBody{
 const unknown=Object.keys(body).find(key=>!FIELDS.includes(key));
 if(unknown)throw Error('unexpected_field:'+unknown.slice(0,40));
 if(!isIssueId(body.issueId))throw Error('invalid_issue');
 if(typeof body.email!=='string'||body.email.trim().length>200||!EMAIL.test(body.email.trim()))throw Error('invalid_email');
 const contact=checkoutDeliveryContact({name:body.name,phone:body.phone},false);
 if(typeof body.idempotencyKey!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(body.idempotencyKey))throw Error('invalid_idempotency_key');
 if(body.paymentMethod!==undefined&&body.paymentMethod!=='card'&&body.paymentMethod!=='mobile_money')throw Error('invalid_payment_method');
 return {issueId:body.issueId,email:body.email.trim(),name:contact.name,phone:contact.phone,idempotencyKey:body.idempotencyKey,...(body.paymentMethod?{paymentMethod:body.paymentMethod}:{})};
}

export async function checkoutMagazine(req:Request,raw:Record<string,unknown>):Promise<Response>{
 let body:MagazineCheckoutBody;
 try{body=parseMagazineCheckout(raw)}catch(error){return json({error:error instanceof Error?error.message:'invalid_request'},400)}
 if(!paystackConfigured())return json({error:'card_not_configured'},503);
 const owner=checkoutPrincipal(req);
 if(!owner)return json({error:'checkout_session_required'},428);
 const identity=paystackAttemptIdentity(owner,body.idempotencyKey,{magazine:body.issueId,email:body.email,name:body.name,phone:body.phone});
 let attempt:PaystackAttempt|null=null;
 try{
  await q("ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_method TEXT DEFAULT 'mpesa'");await q('ALTER TABLE orders ADD COLUMN IF NOT EXISTS paystack_ref TEXT');
  await ensureCheckoutFulfillmentSchema();await ensureCustomerAccountSchema();await ensureMagazineSchema();
  attempt=await recoverPaystackAttempt(identity);
  if(attempt&&attempt.state!=='prepared')return respond(attempt);
  if(attempt){
   // A prepared retry keeps its accepted server price; record the purchase link if a crash lost it.
   const saved=await savedPaystackPurchase(identity);
   await recordPurchase(attempt.orderId,body.issueId,saved.total);
  }else{
   const issue=await getIssue(body.issueId);
   if(!issue||issue.status!=='published'||!issue.pdfKey)return json({error:'issue_not_available'},404);
   if(!validPrice(issue.priceKes))return json({error:'issue_not_available'},409);
   const buyer=await validatedCurrentBuyer(req);
   const id='ORD-'+Date.now().toString(36).toUpperCase()+randomUUID().replace(/-/g,'').slice(0,24).toUpperCase();
   const prepared=await preparePaystackAttempt(identity,{id,items:[{id:magazineLineId(issue.id),qty:1,name:issue.title+' (digital PDF)',unit:issue.priceKes}],total:issue.priceKes,name:body.name,email:body.email,phone:body.phone,userId:buyer?.id??null,fulfillment:null,context:{promoId:null,referralCode:null}});
   attempt=prepared.attempt;
   await recordPurchase(attempt.orderId,issue.id,attempt.total);
   if(!prepared.created){const recovered=await recoverPaystackAttempt(identity);if(recovered&&recovered.state!=='prepared')return respond(recovered)}
  }
  const claim=await claimPaystackInitiation(identity);
  if(!claim){const recovered=await recoverPaystackAttempt(identity);return recovered?respond(recovered):json({error:'recovery_unavailable'},503)}
  try{
   const result=await paystackInit({email:body.email,amountKes:claim.attempt.total,reference:claim.attempt.orderId,callbackUrl:MAGAZINE_CALLBACK+'?ref='+encodeURIComponent(claim.attempt.orderId),
    metadata:{order_id:claim.attempt.orderId,product:'magazine',issue:body.issueId,...(body.paymentMethod?{preferred_channel:body.paymentMethod}:{})},channels:body.paymentMethod==='mobile_money'?['mobile_money','card']:['card','mobile_money']});
   if(!result.ok||!result.url||!await recordPaystackAuthorization(claim.attempt.id,claim.nonce,result.url))throw Error('initialization_uncertain');
   return respond({...claim.attempt,state:'ready',authorizationUrl:result.url});
  }catch{
   await markPaystackInitiationUnknown(claim.attempt.id,claim.nonce).catch(()=>false);
   return json({ok:false,orderId:claim.attempt.orderId,total:claim.attempt.total,attemptState:'unknown',error:'payment_outcome_unknown'},202);
  }
 }catch(error){
  if(error instanceof PaystackAttemptConflict)return json({error:'attempt_request_conflict'},409);
  return json({error:'magazine_checkout_unavailable',...(attempt?{orderId:attempt.orderId,total:attempt.total,attemptState:attempt.state}:{})},503);
 }
}
