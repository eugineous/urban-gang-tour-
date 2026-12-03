// Turns a buyer's order into a short-lived download link, settling a payment
// Paystack already confirmed if its webhook has not arrived yet (the same
// verify -> settlePaystackOrder path payment reconciliation uses).
import {q} from '../db';
import {paystackConfigured,paystackVerify} from '../paystack';
import {settlePaystackOrder,processPaymentEffects} from '../payment-effects';
import {RECOVERABLE_PAYMENT_STATUSES} from '../payment-status';
import {LINK_TTL_MS,downloadPath,signDownload} from './access';
import {purchaseForOrder} from './store';

export type LinkResult={state:'ready';url:string;expiresAt:string;issueId:string;title:string}|{state:'pending'}|{state:'unavailable'}|{state:'not_found'};
export async function downloadLinkForOrder(orderId:string,options:{verify:boolean}):Promise<LinkResult>{
 let purchase=await purchaseForOrder(orderId);
 if(!purchase)return {state:'not_found'};
 if(!purchase.paid&&options.verify&&(RECOVERABLE_PAYMENT_STATUSES as readonly string[]).includes(purchase.status)&&paystackConfigured()){
  const orders=await q<{total:number;paystack_ref:string|null;pay_method:string|null}>('SELECT total,paystack_ref,pay_method FROM orders WHERE id=$1',[orderId]);
  const order=orders[0];
  if(order&&order.pay_method==='card'&&order.paystack_ref===orderId){
   const v=await paystackVerify(orderId);
   if(v.ok&&v.paid&&v.status==='success'&&v.reference===orderId&&v.currency==='KES'&&v.amountSubunit===Number(order.total)*100){
    const paid=await settlePaystackOrder({orderId,reference:orderId,amountKes:Number(order.total)});
    if(paid)await processPaymentEffects(4,orderId).catch(()=>[]);
    purchase=await purchaseForOrder(orderId);
   }
  }
 }
 if(!purchase)return {state:'not_found'};
 if(!purchase.paid)return (RECOVERABLE_PAYMENT_STATUSES as readonly string[]).includes(purchase.status)?{state:'pending'}:{state:'unavailable'};
 if(!purchase.pdfKey)return {state:'unavailable'};
 const {token,expiresAt}=signDownload(orderId,purchase.issueId,LINK_TTL_MS);
 return {state:'ready',url:downloadPath(token),expiresAt,issueId:purchase.issueId,title:purchase.title};
}
