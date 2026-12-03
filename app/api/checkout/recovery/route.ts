import {NextResponse} from 'next/server';
import {sameOrigin} from '@/lib/server/origin';
import {checkoutPrincipal} from '@/lib/server/checkout-session';
import {findOwnedMpesaAttempt} from '@/lib/server/mpesa-attempts';
import {findOwnedPaystackAttempt} from '@/lib/server/paystack-attempts';
import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {q,qSchema} from '@/lib/server/db';
import {paystackVerify,paystackPromptState,PAYSTACK_MAX_PROMPT_RESENDS} from '@/lib/server/paystack';
// Same signed guest browser only. Never returns purchase/contact/address data.
// Roles: public (anon) with the signed checkout-session cookie that created the
// attempt; nobody else can read or resend it.
//
// POST {key, provider?: 'mpesa'|'paystack'} -> {ok,id,total,attemptState,paymentStatus,authorizationUrl?}
// POST {key, provider:'paystack', action:'resend'} (payment-waiting "Resend prompt")
//   200 {ok:true,id,resendsRemaining,authorizationUrl}  reopen the SAME Paystack
//       transaction (one reference settles once, so this cannot double-charge)
//   409 {error:'resend_limit_reached',resendsRemaining:0}  after PAYSTACK_MAX_PROMPT_RESENDS
//   409 {error:'already_paid',id}       ledger or Paystack verify says it is paid
//   409 {error:'payment_processing',id} Paystack is processing a submitted payment
//   409 {error:'resend_unavailable'}    no open hosted session (terminal, unknown, legacy rail)
// The resend counter is durable per order and enforced here, not in the browser.
const RESEND_SCHEMA=`CREATE TABLE IF NOT EXISTS paystack_prompt_resends (
 order_id TEXT PRIMARY KEY,
 count INTEGER NOT NULL DEFAULT 0 CHECK(count>=0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
)`;
let resendSchema:Promise<void>|undefined;
function ensureResendSchema(){
 if(!resendSchema)resendSchema=qSchema(RESEND_SCHEMA).catch(error=>{resendSchema=undefined;throw error});
 return resendSchema;
}
async function resendsUsed(orderId:string){
 const rows=await q<{count:number}>('SELECT count FROM paystack_prompt_resends WHERE order_id=$1',[orderId]);
 return Number(rows[0]?.count)||0;
}
/** Atomic: returns the new count, or null when the cap was already reached. */
async function takeResend(orderId:string){
 const rows=await q<{count:number}>(`INSERT INTO paystack_prompt_resends(order_id,count) VALUES($1,1)
 ON CONFLICT(order_id) DO UPDATE SET count=paystack_prompt_resends.count+1,updated_at=now()
 WHERE paystack_prompt_resends.count<$2 RETURNING count`,[orderId,PAYSTACK_MAX_PROMPT_RESENDS]);
 return rows[0]?Number(rows[0].count):null;
}
const PAID=['paid','fulfilled'],OPEN=['pending','unknown','reconciling'];
export async function POST(req:Request){
 const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(!sameOrigin(req))return reply({error:'bad_origin'},403);
 if(!rateLimit('checkout-recovery:'+clientIp(req),30,60000,req,PUBLIC_READ_NETWORK_LIMIT))return reply({error:'too_many_requests'},429);
 const owner=checkoutPrincipal(req);if(!owner)return reply({error:'checkout_session_required'},428);
 const body=await req.json().catch(()=>null);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='key'&&key!=='provider'&&key!=='action')||body.provider!==undefined&&body.provider!=='mpesa'&&body.provider!=='paystack'||body.action!==undefined&&body.action!=='resend'||typeof body.key!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(body.key))return reply({error:'invalid_attempt_token'},400);
 if(body.action==='resend'){
  // Paystack is the only prompt rail; a legacy attempt is never re-prompted.
  if(body.provider!=='paystack')return reply({error:'resend_unavailable'},409);
  if(!rateLimit('checkout-resend:'+clientIp(req),6,600000,req))return reply({error:'too_many_requests'},429);
  try{
   const attempt=await findOwnedPaystackAttempt(owner,body.key);
   if(!attempt)return reply({error:'attempt_not_found'},404);
   if(PAID.includes(attempt.paymentStatus))return reply({error:'already_paid',id:attempt.orderId},409);
   if(attempt.state!=='ready'||!OPEN.includes(attempt.paymentStatus)||!attempt.authorizationUrl)return reply({error:'resend_unavailable'},409);
   await ensureResendSchema();
   if(await resendsUsed(attempt.orderId)>=PAYSTACK_MAX_PROMPT_RESENDS)return reply({error:'resend_limit_reached',resendsRemaining:0},409);
   // The webhook may lag the provider: ask Paystack before prompting again.
   // An unreachable provider does not block reopening the same transaction.
   const verified=await paystackVerify(attempt.orderId).catch(()=>({ok:false as const,status:undefined}));
   const provider=verified.ok?paystackPromptState(verified.status):'unknown';
   if(provider==='paid')return reply({error:'already_paid',id:attempt.orderId},409);
   if(provider==='in_flight')return reply({error:'payment_processing',id:attempt.orderId},409);
   const used=await takeResend(attempt.orderId);
   if(used===null)return reply({error:'resend_limit_reached',resendsRemaining:0},409);
   return reply({ok:true,id:attempt.orderId,resendsRemaining:Math.max(0,PAYSTACK_MAX_PROMPT_RESENDS-used),authorizationUrl:attempt.authorizationUrl});
  }catch{return reply({error:'recovery_unavailable'},503)}
 }
 try{
  if(body.provider==='paystack'){
   const attempt=await findOwnedPaystackAttempt(owner,body.key);
   return attempt?reply({ok:true,id:attempt.orderId,total:attempt.total,attemptState:attempt.state,paymentStatus:attempt.paymentStatus,...(attempt.state==='ready'&&OPEN.includes(attempt.paymentStatus)&&attempt.authorizationUrl?{authorizationUrl:attempt.authorizationUrl}:{})}):reply({error:'attempt_not_found'},404);
  }
  const attempt=await findOwnedMpesaAttempt(owner,body.key);return attempt?reply({ok:true,id:attempt.orderId,total:attempt.total,attemptState:attempt.state,paymentStatus:attempt.paymentStatus}):reply({error:'attempt_not_found'},404);
 }
 catch{return reply({error:'recovery_unavailable'},503)}
}
