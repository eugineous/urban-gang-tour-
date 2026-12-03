// Urban Gang membership storage and activation (owner decision, 3 Dec 2026).
// A membership row is created as 'pending' with its order; the existing
// Paystack settlement marks the order paid, and the payment-effects worker then
// calls activateMembershipForOrder(), which gives 30 days from payment (or from
// the end of the member's current period, so renewing early loses nothing),
// assigns a member number and sends a welcome email once.
import {hasDb,q,qSchema} from './db';
import {sendProviderEmail,takeEmailBudget} from './email-outbox';
import {MEMBERSHIP_DAYS,formatMemberNumber,isMembershipTier,membershipTier,tierFromLineId,type MembershipTierId} from '@/lib/shared/membership';

let ready:Promise<void>|undefined;
export function ensureMembershipSchema():Promise<void>{
 if(!hasDb())return Promise.reject(Error('db_not_configured'));
 if(!ready)ready=(async()=>{
  await qSchema(`CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, items JSONB NOT NULL, total INT NOT NULL, name TEXT, email TEXT, phone TEXT, status TEXT DEFAULT 'pending', mpesa_ref TEXT, mpesa_receipt TEXT, created_at TIMESTAMPTZ DEFAULT now());
   CREATE SEQUENCE IF NOT EXISTS urban_gang_member_numbers START 1;
   CREATE TABLE IF NOT EXISTS urban_gang_memberships(
    order_id TEXT PRIMARY KEY REFERENCES orders(id),
    tier TEXT NOT NULL CHECK (tier IN ('fan','insider','vip')),
    amount_kes INT NOT NULL CHECK (amount_kes>0),
    member_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active')),
    member_number BIGINT,
    starts_at TIMESTAMPTZ, expires_at TIMESTAMPTZ,
    welcome_sent BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE INDEX IF NOT EXISTS urban_gang_memberships_member ON urban_gang_memberships(member_key,expires_at DESC);`);
 })().catch(error=>{ready=undefined;throw error});
 return ready;
}

/** One person across renewals: their email, or their phone when no email was given (stored lower-case, never shown publicly). */
export function memberKey(email:string,phone:string):string{return (email||phone).trim().toLowerCase()}

export async function recordPendingMembership(orderId:string,tier:MembershipTierId,amountKes:number,key:string):Promise<void>{
 await ensureMembershipSchema();
 await q(`INSERT INTO urban_gang_memberships(order_id,tier,amount_kes,member_key) VALUES($1,$2,$3,$4) ON CONFLICT(order_id) DO NOTHING`,[orderId,tier,amountKes,key]);
}

export type PublicMembership={tier:MembershipTierId;tierName:string;status:'pending'|'active';memberNumber:string|null;expiresAt:string|null};
/** What the success page may show for one order: no contact details. */
export async function membershipForOrder(orderId:string):Promise<PublicMembership|null>{
 await ensureMembershipSchema();
 const row=(await q<{tier:string;status:string;member_number:string|null;expires_at:string|null}>(`SELECT m.tier,m.status,m.member_number::text AS member_number,m.expires_at::text AS expires_at FROM urban_gang_memberships m WHERE m.order_id=$1`,[orderId]))[0];
 if(!row||!isMembershipTier(row.tier))return null;
 return {tier:row.tier,tierName:membershipTier(row.tier).name,status:row.status==='active'?'active':'pending',memberNumber:row.member_number?formatMemberNumber(Number(row.member_number)):null,expiresAt:row.expires_at?new Date(row.expires_at).toISOString():null};
}

/**
 * Activates the membership on a paid order (called by the payment-effects
 * worker; idempotent and never throws). The member keeps one member number
 * across renewals; a renewal starts when the current period ends.
 */
export async function activateMembershipForOrder(order:{id:string;items:unknown}):Promise<void>{
 let items:unknown=order.items;if(typeof items==='string'){try{items=JSON.parse(items)}catch{return}}
 if(!Array.isArray(items)||!items.some(item=>tierFromLineId((item as {id?:unknown})?.id)))return;
 try{
  await ensureMembershipSchema();
  const rows=await q<{order_id:string}>(`WITH target AS (
    SELECT m.order_id,m.member_key FROM urban_gang_memberships m JOIN orders o ON o.id=m.order_id
    WHERE m.order_id=$1 AND m.status='pending' AND o.status IN ('paid','fulfilled') FOR UPDATE OF m
   ), previous AS (
    SELECT max(p.expires_at) AS until,(array_agg(p.member_number ORDER BY p.created_at) FILTER (WHERE p.member_number IS NOT NULL))[1] AS number
    FROM urban_gang_memberships p JOIN target t ON p.member_key=t.member_key WHERE p.status='active'
   )
   UPDATE urban_gang_memberships m SET status='active',
    member_number=COALESCE((SELECT number FROM previous),nextval('urban_gang_member_numbers')),
    starts_at=GREATEST(now(),COALESCE((SELECT until FROM previous),now())),
    expires_at=GREATEST(now(),COALESCE((SELECT until FROM previous),now()))+make_interval(days=>$2)
   FROM target WHERE m.order_id=target.order_id RETURNING m.order_id`,[order.id,MEMBERSHIP_DAYS]);
  if(rows.length)await sendWelcome(order.id);
 }catch{console.error('[membership] activation_deferred')}
}

async function sendWelcome(orderId:string):Promise<void>{
 const row=(await q<{email:string|null;name:string|null;tier:string;member_number:string;expires_at:string}>(`SELECT o.email,o.name,m.tier,m.member_number::text AS member_number,m.expires_at::text AS expires_at
  FROM urban_gang_memberships m JOIN orders o ON o.id=m.order_id WHERE m.order_id=$1 AND NOT m.welcome_sent`,[orderId]))[0];
 if(!row?.email||!isMembershipTier(row.tier))return;
 if(!await takeEmailBudget('membership_welcome',2000).catch(()=>false))return;
 const tier=membershipTier(row.tier),number=formatMemberNumber(Number(row.member_number));
 const until=new Intl.DateTimeFormat('en-KE',{dateStyle:'long',timeZone:'Africa/Nairobi'}).format(new Date(row.expires_at));
 const first=(row.name||'').trim().split(/\s+/)[0]||'there';
 const text=`Hi ${first},\n\nWelcome to the Urban Gang. You're now a ${tier.name} member.\n\nMember number: ${number}\nMember until: ${until}\n\nWhat you get:\n${tier.perks.map(perk=>'- '+perk).join('\n')}\n\nSee you at the next event: https://urbangangtour.co.ke/events\n\nEugine Micah and Lucy Ogunde\nUrban Gang Tour`;
 const sent=await sendProviderEmail({idempotencyKey:'membership-'+orderId,to:row.email,subject:`Welcome to the Urban Gang, ${tier.name} member ${number}`,text,from:'Urban Gang Tour <receipts@urbangangtour.co.ke>'}).catch(()=>false);
 if(sent)await q('UPDATE urban_gang_memberships SET welcome_sent=true WHERE order_id=$1',[orderId]);
}

export type AdminMember={memberNumber:string|null;tier:MembershipTierId;status:string;name:string|null;email:string|null;phone:string|null;amountKes:number;paidAt:string|null;expiresAt:string|null};
/** Admin only (orders permission): the newest memberships with contact details. */
export async function listMemberships(limit=200):Promise<AdminMember[]>{
 await ensureMembershipSchema();
 const rows=await q<{member_number:string|null;tier:string;status:string;name:string|null;email:string|null;phone:string|null;amount_kes:number;starts_at:string|null;expires_at:string|null}>(`SELECT m.member_number::text AS member_number,m.tier,m.status,o.name,o.email,o.phone,m.amount_kes,m.starts_at::text AS starts_at,m.expires_at::text AS expires_at
  FROM urban_gang_memberships m JOIN orders o ON o.id=m.order_id ORDER BY m.created_at DESC LIMIT $1`,[Math.min(Math.max(1,limit),500)]);
 return rows.filter(row=>isMembershipTier(row.tier)).map(row=>({memberNumber:row.member_number?formatMemberNumber(Number(row.member_number)):null,tier:row.tier as MembershipTierId,status:row.status,name:row.name,email:row.email,phone:row.phone,amountKes:Number(row.amount_kes),paidAt:row.starts_at,expiresAt:row.expires_at}));
}

/**
 * When Paystack's webhook is late, confirm a pending membership order directly
 * with Paystack (the same verify -> settlePaystackOrder path the magazine and
 * payment reconciliation use; the amount must equal the stored total).
 */
export async function settleMembershipIfPaid(orderId:string):Promise<void>{
 const [{paystackConfigured,paystackVerify},{settlePaystackOrder,processPaymentEffects}]=await Promise.all([import('./paystack'),import('./payment-effects')]);
 if(!paystackConfigured())return;
 const order=(await q<{total:number;paystack_ref:string|null;status:string}>('SELECT total,paystack_ref,status FROM orders WHERE id=$1',[orderId]))[0];
 const {canProviderConfirmPayment}=await import('./payment-status');
 if(!order||order.paystack_ref!==orderId||!canProviderConfirmPayment(order.status))return;
 const v=await paystackVerify(orderId);
 if(v.ok&&v.paid&&v.status==='success'&&v.reference===orderId&&v.currency==='KES'&&v.amountSubunit===Number(order.total)*100){
  if(await settlePaystackOrder({orderId,reference:orderId,amountKes:Number(order.total)}))await processPaymentEffects(4,orderId).catch(()=>[]);
 }
}
