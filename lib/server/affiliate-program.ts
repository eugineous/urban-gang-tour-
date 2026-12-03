import {q,qSchema,hasDb,db} from './db';
import {normalizeCustomerPhone} from '@/lib/shared/customer-identity';
import {isConfirmedPayment} from './payment-status';
import {randomBytes} from 'node:crypto';
import {ensureEngagementSchema} from './engagement';
import {paystackPayerIdentity,type PaystackPayer} from './paystack';
export type AffiliateProgram={enabled:boolean;rateBps:number|null;termsVersion:string;terms:string;eligibleEventIds:string[]};
export const INACTIVE_PROGRAM:AffiliateProgram={enabled:false,rateBps:null,termsVersion:'',terms:'',eligibleEventIds:[]};
export function validateAffiliateProgram(b:unknown):b is AffiliateProgram{if(!b||typeof b!=='object'||Array.isArray(b))return false;const p=b as AffiliateProgram;return Object.keys(p).every(k=>['enabled','rateBps','termsVersion','terms','eligibleEventIds'].includes(k))&&typeof p.enabled==='boolean'&&(p.rateBps===null||Number.isInteger(p.rateBps)&&p.rateBps>0&&p.rateBps<=10000)&&typeof p.termsVersion==='string'&&p.termsVersion.length<=80&&typeof p.terms==='string'&&p.terms.length<=15000&&Array.isArray(p.eligibleEventIds)&&p.eligibleEventIds.length<=200&&p.eligibleEventIds.every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x))&&(!p.enabled||p.rateBps!==null&&p.termsVersion.trim().length>0&&p.terms.trim().length>=20&&p.eligibleEventIds.length>0)}
export async function affiliateProgram():Promise<AffiliateProgram>{const rows=await q('SELECT value FROM settings WHERE key=$1',['affiliate_program']);const p=rows[0]?.value;return validateAffiliateProgram(p)?p:INACTIVE_PROGRAM}
export async function ensureAffiliateLedger(){await ensureEngagementSchema();await q('ALTER TABLE affiliate_codes ADD COLUMN IF NOT EXISTS accepted_terms_version TEXT');await q('ALTER TABLE affiliate_codes ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ');await q(`CREATE TABLE IF NOT EXISTS affiliate_order_referrals(order_id TEXT PRIMARY KEY REFERENCES orders(id),affiliate_id TEXT NOT NULL REFERENCES affiliate_codes(id),rate_bps INTEGER NOT NULL CHECK(rate_bps BETWEEN 1 AND 10000),terms_version TEXT NOT NULL,event_id TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);await q(`CREATE TABLE IF NOT EXISTS affiliate_payout_records(id TEXT PRIMARY KEY,affiliate_id TEXT NOT NULL REFERENCES affiliate_codes(id),amount INTEGER NOT NULL CHECK(amount>0),reference TEXT UNIQUE NOT NULL,actor TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);await q(`CREATE TABLE IF NOT EXISTS refunds(id SERIAL PRIMARY KEY,order_id TEXT NOT NULL,amount INT NOT NULL,reason TEXT NOT NULL,actor TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now())`)}
// Attribution never changes prices. Only approved affiliates with current accepted terms
// and explicitly configured owned ticket events can receive an order attribution.
export async function recordOrderReferral(orderId:string,code:string,buyerId?:number):Promise<boolean>{if(!hasDb()||!/^[a-f0-9]{24}$/.test(code))return false;await ensureAffiliateLedger();const program=await affiliateProgram();if(!program.enabled||!program.rateBps)return false;const rows=await q(`SELECT a.id,a.user_id,a.accepted_terms_version,u.email AS affiliate_email,o.email AS buyer_email,o.items FROM affiliate_codes a JOIN users u ON u.id=a.user_id JOIN orders o ON o.id=$2 WHERE a.id=$1 AND a.status='approved'`,[code,orderId]);const row=rows[0];if(!row||row.user_id===buyerId||Number(row.user_id)===buyerId||row.affiliate_email&&row.buyer_email&&row.affiliate_email.toLowerCase()===row.buyer_email.toLowerCase()||row.accepted_terms_version!==program.termsVersion)return false;const items=typeof row.items==='string'?JSON.parse(row.items):row.items;if(!Array.isArray(items)||items.length!==1||typeof items[0]?.id!=='string'||!items[0].id.startsWith('ticket:'))return false;const eventId=items[0].id.split(':')[1];if(!program.eligibleEventIds.includes(eventId))return false;const inserted=await q(`INSERT INTO affiliate_order_referrals(order_id,affiliate_id,rate_bps,terms_version,event_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id) DO NOTHING RETURNING order_id`,[orderId,code,program.rateBps,program.termsVersion,eventId]);return inserted.length>0}
export const EARNINGS_SQL=`SELECT r.order_id,r.event_id,r.rate_bps,r.terms_version,o.status,o.created_at,GREATEST(0,o.total-COALESCE(f.amount,0))::int AS net_sale,CASE WHEN o.status IN ('paid','fulfilled','partially_refunded') THEN floor(GREATEST(0,o.total-COALESCE(f.amount,0))*r.rate_bps::numeric/10000)::int ELSE 0 END AS commission_kes FROM affiliate_order_referrals r JOIN orders o ON o.id=r.order_id LEFT JOIN (SELECT order_id,SUM(amount)::int AS amount FROM refunds GROUP BY order_id) f ON f.order_id=o.id WHERE r.affiliate_id=$1 ORDER BY o.created_at DESC`;
export async function affiliateEarnings(affiliateId:string){await ensureAffiliateLedger();const sales=await q(EARNINGS_SQL,[affiliateId]);const payouts=await q('SELECT id,amount,reference,created_at FROM affiliate_payout_records WHERE affiliate_id=$1 ORDER BY created_at DESC',[affiliateId]);const earned=sales.reduce((sum,r)=>sum+Number(r.commission_kes),0),paid=payouts.reduce((sum,r)=>sum+Number(r.amount),0);return{sales,payouts,earned_kes:earned,recorded_payout_kes:paid,balance_kes:earned-paid}}

export async function validReferral(code:string){
 if(!/^[a-f0-9]{24}$/.test(code))return null;
 await ensureAffiliateLedger();const program=await affiliateProgram();if(!program.enabled)return null;
 const rows=await q("SELECT id FROM affiliate_codes WHERE id=$1 AND status='approved' AND accepted_terms_version=$2",[code,program.termsVersion]);
 return rows[0]?{code,termsVersion:program.termsVersion}:null;
}
export async function saveAffiliateProgram(program:AffiliateProgram,actor:string){
 if(!validateAffiliateProgram(program))throw Error('invalid_program');
 await ensureAffiliateLedger();
 if(program.enabled){const eligible=await q("SELECT id FROM tour_events WHERE id=ANY($1::text[]) AND kind='ticketed' AND status='published'",[program.eligibleEventIds]);if(eligible.length!==new Set(program.eligibleEventIds).size)throw Error('invalid_eligible_events');}
 const previous=await affiliateProgram();
 if(previous.termsVersion && program.termsVersion===previous.termsVersion && (program.rateBps!==previous.rateBps||program.terms!==previous.terms||JSON.stringify([...program.eligibleEventIds].sort())!==JSON.stringify([...previous.eligibleEventIds].sort())))throw Error('new_terms_version_required');
 await q("INSERT INTO settings(key,value) VALUES('affiliate_program',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()",[JSON.stringify(program)]);
 await q('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb)',[actor,'affiliate.program',JSON.stringify({enabled:program.enabled,termsVersion:program.termsVersion,rateBps:program.rateBps,eligibleEventIds:program.eligibleEventIds})]);
 return program;
}
// Records an already-completed external payout. This never transfers money.
// Locking the affiliate row serializes simultaneous payout recording; a unique
// reference rejects accidental retries. Refunds always reduce earned commission.
export async function recordAffiliatePayout(affiliateId:string,amount:number,reference:string,actor:string){
 await ensureAffiliateLedger();const pool=db();if(!pool)throw Error('unavailable');const client=await pool.connect();
 try{await client.query('BEGIN');const affiliate=await client.query('SELECT id FROM affiliate_codes WHERE id=$1 FOR UPDATE',[affiliateId]);if(!affiliate.rows.length)throw Error('affiliate_not_found');
 const earned=await client.query(EARNINGS_SQL,[affiliateId]);const paid=await client.query('SELECT COALESCE(SUM(amount),0)::int AS amount FROM affiliate_payout_records WHERE affiliate_id=$1',[affiliateId]);
 const balance=earned.rows.reduce((sum,r)=>sum+Number(r.commission_kes),0)-Number(paid.rows[0].amount);
 if(amount>balance)throw Error('payout_exceeds_balance');
 const record=await client.query('INSERT INTO affiliate_payout_records(id,affiliate_id,amount,reference,actor) VALUES($1,$2,$3,$4,$5) RETURNING id,amount,reference,created_at',[randomBytes(12).toString('hex'),affiliateId,amount,reference,actor]);
 await client.query('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb)',[actor,'affiliate.payout_recorded',JSON.stringify({affiliateId,amount,reference})]);await client.query('COMMIT');return record.rows[0];
 }catch(error){await client.query('ROLLBACK');throw error}finally{client.release();await pool.end()}
}

// ---------------------------------------------------------------------------
// Promoter codes (Release 4, the "affiliate codes" idea borrowed from Little).
// Separate from the account programme above: an admin issues a short code
// (e.g. ABC) to a named promoter with a phone number, an optional buyer
// discount and a fixed reward per paid ticket. Rules:
//  - The code is resolved server-side only (resolveAffiliate). The public
//    result is {code, kind, discount}; owner name and phone never leave the
//    admin routes.
//  - TICKET PRICES ARE NOT DISCOUNTED by promoter codes today: ticket checkout
//    records the code for attribution only (owner decision pending). The stored
//    discount fields are kept for that decision and are not applied anywhere.
//  - A reward exists only once an order is confirmed paid (creditAffiliateReward,
//    called from the paid-order 'tickets' effect). Unpaid attempts earn nothing.
//  - The payer is who Paystack charged (verify API: the M-PESA number, or the
//    card's authorization signature), never the contact phone the buyer typed.
//    No verified payer identity -> 'unverified_payer', no reward, flagged.
//  - At most one credited reward per verified payer per event, across all codes.
//  - Self-referral (verified M-PESA number or typed phone equals the promoter's
//    phone) earns nothing and is flagged for review.
//  - A reward larger than what the buyer paid (rewardKes x tickets > order
//    total) is never paid: 'reward_exceeds_price', flagged.
//  - cap = the most paid orders a code can be rewarded for. When it is reached
//    the code stops resolving.
// ---------------------------------------------------------------------------
export const PROMOTER_CODE_RE=/^[A-Z0-9][A-Z0-9_-]{2,23}$/;
export type AffiliateDiscount={percent:number|null;fixed:number|null};
export type ResolvedAffiliate={code:string;kind:'promoter'|'account';discount:AffiliateDiscount|null};
export type PromoterCode={code:string;ownerName:string;ownerPhone:string;discountPct:number|null;flatKes:number|null;rewardKes:number;cap:number|null;active:boolean};
export type RewardOutcome='credited'|'self_referral'|'duplicate_payer'|'cap_reached'|'missing_payer_phone'|'not_ticket_order'|'unverified_payer'|'reward_exceeds_price';
export type RewardResult={orderId:string;code:string;outcome:RewardOutcome;rewardKes:number};
const REWARD_OUTCOMES:RewardOutcome[]=['credited','self_referral','duplicate_payer','cap_reached','missing_payer_phone','not_ticket_order','unverified_payer','reward_exceeds_price'];
/** Outcomes written to the audit log as affiliate.reward_flagged for review. */
export const FLAGGED_REWARD_OUTCOMES:RewardOutcome[]=['self_referral','duplicate_payer','unverified_payer','reward_exceeds_price'];
const OUTCOME_CHECK=REWARD_OUTCOMES.map(o=>"'"+o+"'").join(',');

export const PROMOTER_SCHEMA=`
CREATE TABLE IF NOT EXISTS promoter_codes(
 code TEXT PRIMARY KEY CHECK(code ~ '^[A-Z0-9][A-Z0-9_-]{2,23}$'),
 owner_name TEXT NOT NULL CHECK(length(owner_name) BETWEEN 1 AND 100),
 owner_phone TEXT NOT NULL CHECK(owner_phone ~ '^254[17][0-9]{8}$'),
 discount_pct INTEGER CHECK(discount_pct BETWEEN 1 AND 90),
 flat_kes INTEGER CHECK(flat_kes BETWEEN 1 AND 100000),
 reward_kes INTEGER NOT NULL DEFAULT 0 CHECK(reward_kes BETWEEN 0 AND 100000),
 cap INTEGER CHECK(cap BETWEEN 1 AND 100000),
 active BOOLEAN NOT NULL DEFAULT true,
 created_by TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CHECK(discount_pct IS NULL OR flat_kes IS NULL)
);
CREATE TABLE IF NOT EXISTS promoter_order_codes(
 order_id TEXT PRIMARY KEY,
 code TEXT NOT NULL REFERENCES promoter_codes(code),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS promoter_rewards(
 order_id TEXT PRIMARY KEY REFERENCES orders(id),
 code TEXT NOT NULL REFERENCES promoter_codes(code),
 event_id TEXT NOT NULL DEFAULT '',
 payer_phone TEXT NOT NULL DEFAULT '',
 tickets INTEGER NOT NULL DEFAULT 0 CHECK(tickets>=0),
 reward_kes INTEGER NOT NULL DEFAULT 0 CHECK(reward_kes>=0),
 outcome TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE promoter_rewards ADD COLUMN IF NOT EXISTS payer_key TEXT NOT NULL DEFAULT '';
ALTER TABLE promoter_rewards DROP CONSTRAINT IF EXISTS promoter_rewards_outcome_check;
ALTER TABLE promoter_rewards ADD CONSTRAINT promoter_rewards_outcome_check CHECK(outcome IN (${OUTCOME_CHECK}));
DROP INDEX IF EXISTS promoter_rewards_one_per_payer_event;
CREATE UNIQUE INDEX IF NOT EXISTS promoter_rewards_one_per_payer_key_event ON promoter_rewards(event_id,payer_key) WHERE outcome='credited';
CREATE INDEX IF NOT EXISTS promoter_rewards_by_code ON promoter_rewards(code,created_at DESC);
`;
let promoterSchema:Promise<void>|undefined;
export function ensurePromoterSchema():Promise<void>{
 if(!promoterSchema)promoterSchema=qSchema(PROMOTER_SCHEMA).catch(error=>{promoterSchema=undefined;throw error});
 return promoterSchema;
}

/** Upper-cased promoter code, or null. 24-hex account codes are not promoter codes. */
export function normalizePromoterCode(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 const code=raw.trim().toUpperCase();
 return PROMOTER_CODE_RE.test(code)&&!/^[A-F0-9]{24}$/.test(code)?code:null;
}
/** Kenyan mobile number as 2547XXXXXXXX / 2541XXXXXXXX, or null. */
export function normalizePayerPhone(raw:unknown):string|null{
 if(typeof raw!=='string')return null;
 const normalized=normalizeCustomerPhone(raw.trim());
 return normalized?normalized.slice(1):null;
}
/** Admin display: 254712***678. Sales lists never show a full payer number. */
export function maskPayerPhone(phone:string):string{return phone.length>=9?phone.slice(0,6)+'***'+phone.slice(-3):''}

const PROMOTER_FIELDS=['code','ownerName','ownerPhone','discountPct','flatKes','rewardKes','cap','active'];
const intIn=(v:unknown,min:number,max:number)=>Number.isSafeInteger(v)&&(v as number)>=min&&(v as number)<=max;
/** Strict admin body validation. Unknown fields, bad types and both discount kinds at once are rejected. */
export function validatePromoterInput(body:unknown,mode:'create'|'update'):{ok:true;value:Partial<PromoterCode>&{code:string}}|{ok:false;error:string}{
 if(!body||typeof body!=='object'||Array.isArray(body))return{ok:false,error:'invalid_promoter'};
 const b=body as Record<string,unknown>;
 if(Object.keys(b).some(k=>!PROMOTER_FIELDS.includes(k)))return{ok:false,error:'unknown_field'};
 const code=normalizePromoterCode(b.code);if(!code)return{ok:false,error:'invalid_code'};
 const out:Partial<PromoterCode>&{code:string}={code};
 if(b.ownerName!==undefined){if(typeof b.ownerName!=='string'||!b.ownerName.trim()||b.ownerName.trim().length>100)return{ok:false,error:'invalid_owner_name'};out.ownerName=b.ownerName.trim()}
 if(b.ownerPhone!==undefined){const phone=normalizePayerPhone(b.ownerPhone);if(!phone)return{ok:false,error:'invalid_owner_phone'};out.ownerPhone=phone}
 if(b.discountPct!==undefined){if(b.discountPct!==null&&!intIn(b.discountPct,1,90))return{ok:false,error:'invalid_discount'};out.discountPct=b.discountPct as number|null}
 if(b.flatKes!==undefined){if(b.flatKes!==null&&!intIn(b.flatKes,1,100000))return{ok:false,error:'invalid_discount'};out.flatKes=b.flatKes as number|null}
 if(out.discountPct!=null&&out.flatKes!=null)return{ok:false,error:'one_discount_only'};
 if(b.rewardKes!==undefined){if(!intIn(b.rewardKes,0,100000))return{ok:false,error:'invalid_reward'};out.rewardKes=b.rewardKes as number}
 if(b.cap!==undefined){if(b.cap!==null&&!intIn(b.cap,1,100000))return{ok:false,error:'invalid_cap'};out.cap=b.cap as number|null}
 if(b.active!==undefined){if(typeof b.active!=='boolean')return{ok:false,error:'invalid_active'};out.active=b.active}
 if(mode==='create'&&(!out.ownerName||!out.ownerPhone||out.rewardKes===undefined))return{ok:false,error:'missing_fields'};
 if(mode==='update'&&Object.keys(out).length<2)return{ok:false,error:'nothing_to_update'};
 return{ok:true,value:out};
}

/**
 * Checkout-facing lookup for a code from ?ref= or the promo field.
 * Returns {code, kind, discount} or null. Never returns owner name or phone.
 * kind 'account' = the approved-account programme (commission, no discount);
 * kind 'promoter' = an admin-issued promoter code (optional discount).
 * NOT APPLIED to ticket prices: ticket checkout uses promoter codes for
 * attribution only until the owner decides whether they discount tickets. If
 * that is approved, apply `discount` server-side only (pricePaystackTicket and
 * the stored purchase snapshot, so order total, Paystack amount and settlement
 * agree), once per order with applyDiscount() from promos.ts.
 */
export async function resolveAffiliate(raw:unknown):Promise<ResolvedAffiliate|null>{
 if(typeof raw!=='string'||raw.length>60||!hasDb())return null;
 const trimmed=raw.trim();
 if(/^[a-f0-9]{24}$/.test(trimmed)){const ok=await validReferral(trimmed);return ok?{code:trimmed,kind:'account',discount:null}:null}
 const code=normalizePromoterCode(trimmed);if(!code)return null;
 await ensurePromoterSchema();
 const rows=await q<{code:string;discount_pct:number|null;flat_kes:number|null}>(`SELECT p.code,p.discount_pct,p.flat_kes FROM promoter_codes p
  WHERE p.code=$1 AND p.active
   AND (p.cap IS NULL OR (SELECT COUNT(*) FROM promoter_rewards r WHERE r.code=p.code AND r.outcome='credited')<p.cap)`,[code]);
 const row=rows[0];if(!row)return null;
 const percent=row.discount_pct==null?null:Number(row.discount_pct),fixed=row.flat_kes==null?null:Number(row.flat_kes);
 return{code:row.code,kind:'promoter',discount:percent||fixed?{percent,fixed}:null};
}

/**
 * Records which promoter code an order was placed with. Call once when the
 * order/attempt is created (alongside recordOrderReferral for account codes).
 * Idempotent; the first code recorded for an order wins.
 */
export async function attachAffiliateCode(orderId:string,raw:unknown):Promise<boolean>{
 if(typeof orderId!=='string'||!/^ORD-[A-Z0-9-]{4,60}$/.test(orderId))return false;
 const resolved=await resolveAffiliate(raw);if(!resolved||resolved.kind!=='promoter')return false;
 const rows=await q('INSERT INTO promoter_order_codes(order_id,code) VALUES($1,$2) ON CONFLICT(order_id) DO NOTHING RETURNING order_id',[orderId,resolved.code]);
 return rows.length>0;
}

/** Event and ticket count of a ticket order (lines `ticket:<eventId>:<tier>`). Mixed-event orders are not rewarded. */
export function ticketScope(items:unknown):{eventId:string|null;tickets:number}{
 let raw=items;if(typeof raw==='string'){try{raw=JSON.parse(raw)}catch{return{eventId:null,tickets:0}}}
 if(!Array.isArray(raw))return{eventId:null,tickets:0};
 const events=new Set<string>();let tickets=0;
 for(const line of raw as {id?:unknown;qty?:unknown}[]){
  if(typeof line?.id!=='string'||!line.id.startsWith('ticket:'))continue;
  const eventId=line.id.split(':')[1];const qty=Number(line.qty);
  if(!eventId||!Number.isSafeInteger(qty)||qty<1)return{eventId:null,tickets:0};
  events.add(eventId);tickets+=qty;
 }
 return events.size===1?{eventId:[...events][0],tickets}:{eventId:null,tickets:0};
}

/** Stable key for the payer Paystack charged: 'msisdn:2547...' for M-PESA, 'card:<signature>' for a card; null when unknown. */
export function payerKeyFrom(payer:PaystackPayer|{ok:false}|null):string|null{
 if(!payer||!payer.ok)return null;
 if(payer.msisdn&&/^254[17]\d{8}$/.test(payer.msisdn))return 'msisdn:'+payer.msisdn;
 if(payer.cardSignature)return 'card:'+payer.cardSignature;
 return null;
}
/** The reward rules, as a pure decision. Order matters: fraud flags win over caps.
 * payerPhone is the Paystack-verified M-PESA number (null for cards); typedPhone
 * is the buyer-entered contact phone, used only to catch self-referral. */
export function decideAffiliateReward(input:{ownerPhone:string;payerPhone:string|null;typedPhone?:string|null;payerKey:string|null;eventId:string|null;tickets:number;rewardKes:number;orderTotalKes:number;cap:number|null;creditedCount:number;payerAlreadyRewardedForEvent:boolean}):{outcome:RewardOutcome;rewardKes:number}{
 if(!input.eventId||input.tickets<1)return{outcome:'not_ticket_order',rewardKes:0};
 if(input.payerPhone&&input.payerPhone===input.ownerPhone||input.typedPhone&&input.typedPhone===input.ownerPhone)return{outcome:'self_referral',rewardKes:0};
 if(!input.payerKey)return{outcome:'unverified_payer',rewardKes:0};
 if(input.payerAlreadyRewardedForEvent)return{outcome:'duplicate_payer',rewardKes:0};
 const reward=Math.max(0,input.rewardKes)*input.tickets;
 if(reward>Math.max(0,input.orderTotalKes))return{outcome:'reward_exceeds_price',rewardKes:0};
 if(input.cap!==null&&input.creditedCount>=input.cap)return{outcome:'cap_reached',rewardKes:0};
 return{outcome:'credited',rewardKes:reward};
}

async function attributedPromoterCode(orderId:string):Promise<string|null>{
 const rows=await q<{code:string}>('SELECT code FROM promoter_order_codes WHERE order_id=$1',[orderId]);
 if(rows[0]?.code)return rows[0].code;
 // Fallback: the checkout may carry the code in the Paystack attempt context.
 try{const ctx=await q<{code:string|null}>(`SELECT context->>'affiliateCode' AS code FROM paystack_checkout_attempts WHERE order_id=$1`,[orderId]);return normalizePromoterCode(ctx[0]?.code)}
 catch(error){if((error as {code?:unknown})?.code==='42P01')return null;throw error}
}

/**
 * Credits (or flags) the promoter reward for one order. Called from the
 * paid-order 'tickets' effect after Paystack confirms payment. Safe to replay:
 * one order is decided once (promoter_rewards primary key). Returns null when
 * the order is not paid yet or carries no promoter code, so a later replay
 * after payment still credits it. The payer identity comes from Paystack's
 * verify API (the order id is the Paystack reference), outside the transaction.
 */
export async function creditAffiliateReward(orderId:string,deps:{payer?:(reference:string)=>Promise<PaystackPayer|{ok:false}>}={}):Promise<RewardResult|null>{
 if(typeof orderId!=='string'||!/^ORD-[A-Z0-9-]{4,60}$/.test(orderId)||!hasDb())return null;
 await ensurePromoterSchema();
 const code=await attributedPromoterCode(orderId);if(!code)return null;
 const decided=await q<{code:string;outcome:string;reward_kes:number}>('SELECT code,outcome,reward_kes FROM promoter_rewards WHERE order_id=$1',[orderId]);
 if(decided.length)return{orderId,code:String(decided[0].code),outcome:decided[0].outcome as RewardOutcome,rewardKes:Number(decided[0].reward_kes)};
 const payer=await (deps.payer??paystackPayerIdentity)(orderId).catch(()=>({ok:false as const}));
 const payerKey=payerKeyFrom(payer),verifiedPhone=payer.ok?payer.msisdn:null;
 const pool=db();if(!pool)return null;const client=await pool.connect();
 try{
  await client.query('BEGIN');
  // Serialises one code's rewards so the cap cannot be overshot.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['promoter:'+code]);
  const existing=await client.query('SELECT code,outcome,reward_kes FROM promoter_rewards WHERE order_id=$1',[orderId]);
  if(existing.rows.length){await client.query('COMMIT');const r=existing.rows[0];return{orderId,code:String(r.code),outcome:r.outcome as RewardOutcome,rewardKes:Number(r.reward_kes)}}
  const order=(await client.query('SELECT id,status,phone,items,total FROM orders WHERE id=$1',[orderId])).rows[0];
  if(!order||!isConfirmedPayment(order.status)){await client.query('ROLLBACK');return null}
  const promoter=(await client.query('SELECT code,owner_phone,reward_kes,cap FROM promoter_codes WHERE code=$1',[code])).rows[0];
  if(!promoter){await client.query('ROLLBACK');return null}
  const scope=ticketScope(order.items);
  const counts=(await client.query(`SELECT COUNT(*) FILTER (WHERE code=$1 AND outcome='credited')::int AS credited,
   COUNT(*) FILTER (WHERE event_id=$2 AND payer_key=$3 AND outcome='credited')::int AS payer FROM promoter_rewards`,[code,scope.eventId||'',payerKey||''])).rows[0]||{};
  const decision=decideAffiliateReward({ownerPhone:String(promoter.owner_phone),payerPhone:verifiedPhone,typedPhone:normalizePayerPhone(order.phone),payerKey,eventId:scope.eventId,tickets:scope.tickets,rewardKes:Number(promoter.reward_kes),orderTotalKes:Number(order.total),cap:promoter.cap==null?null:Number(promoter.cap),creditedCount:Number(counts.credited)||0,payerAlreadyRewardedForEvent:!!payerKey&&Number(counts.payer)>0});
  const insert=`INSERT INTO promoter_rewards(order_id,code,event_id,payer_phone,tickets,reward_kes,outcome,payer_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING outcome`;
  const args=[orderId,code,scope.eventId||'',verifiedPhone||'',scope.tickets];
  let outcome=decision.outcome,rewardKes=decision.rewardKes;
  const inserted=await client.query(insert,[...args,rewardKes,outcome,payerKey||'']);
  if(!inserted.rows.length){
   // A concurrent order from the same payer for the same event (another code) won the unique index.
   outcome='duplicate_payer';rewardKes=0;await client.query(insert,[...args,0,outcome,payerKey||'']);
  }
  if(FLAGGED_REWARD_OUTCOMES.includes(outcome))await client.query('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb)',['system','affiliate.reward_flagged',JSON.stringify({orderId,code,outcome})]);
  await client.query('COMMIT');
  return{orderId,code,outcome,rewardKes};
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error}finally{client.release();await pool.end()}
}

// ---- Admin reads (caller enforces permission and writes the audit row) ----
export const PROMOTER_SUMMARY_SQL=`SELECT p.code,p.owner_name,p.owner_phone,p.discount_pct,p.flat_kes,p.reward_kes,p.cap,p.active,p.created_at,
 COUNT(r.order_id)::int AS orders,
 COUNT(r.order_id) FILTER (WHERE r.outcome='credited')::int AS credited_orders,
 COALESCE(SUM(r.tickets) FILTER (WHERE o.status IN ('paid','fulfilled')),0)::int AS paid_tickets,
 COALESCE(SUM(o.total) FILTER (WHERE o.status IN ('paid','fulfilled')),0)::int AS gross_kes,
 COALESCE(SUM(r.reward_kes) FILTER (WHERE r.outcome='credited' AND o.status IN ('paid','fulfilled')),0)::int AS reward_kes_payable,
 COUNT(r.order_id) FILTER (WHERE r.outcome IN ('self_referral','duplicate_payer','unverified_payer','reward_exceeds_price'))::int AS flagged
 FROM promoter_codes p LEFT JOIN promoter_rewards r ON r.code=p.code LEFT JOIN orders o ON o.id=r.order_id
 GROUP BY p.code ORDER BY p.created_at DESC LIMIT 500`;
export async function listPromoterCodes(){
 await ensurePromoterSchema();
 const rows=await q<Record<string,unknown>>(PROMOTER_SUMMARY_SQL);
 return rows.map(r=>({code:String(r.code),ownerName:String(r.owner_name),ownerPhone:String(r.owner_phone),discountPct:r.discount_pct==null?null:Number(r.discount_pct),flatKes:r.flat_kes==null?null:Number(r.flat_kes),rewardKes:Number(r.reward_kes),cap:r.cap==null?null:Number(r.cap),active:!!r.active,createdAt:r.created_at,orders:Number(r.orders),creditedOrders:Number(r.credited_orders),paidTickets:Number(r.paid_tickets),grossKes:Number(r.gross_kes),rewardKesPayable:Number(r.reward_kes_payable),flagged:Number(r.flagged)}));
}
export type PromoterSale={orderId:string;code:string;eventId:string;tickets:number;totalKes:number;orderStatus:string;outcome:RewardOutcome;rewardKes:number;payerPhone:string;paidAt:string};
/** Sales (paid orders decided by creditAffiliateReward) for one code, or all codes. Payer phones are masked. */
export async function promoterSales(code:string|null,limit=1000):Promise<PromoterSale[]>{
 await ensurePromoterSchema();
 const rows=await q<Record<string,unknown>>(`SELECT r.order_id,r.code,r.event_id,r.tickets,r.reward_kes,r.outcome,r.payer_phone,r.created_at,o.total,o.status
  FROM promoter_rewards r JOIN orders o ON o.id=r.order_id WHERE ($1::text IS NULL OR r.code=$1) ORDER BY r.created_at DESC LIMIT $2`,[code,Math.min(Math.max(1,limit),5000)]);
 return rows.map(r=>({orderId:String(r.order_id),code:String(r.code),eventId:String(r.event_id||''),tickets:Number(r.tickets),totalKes:Number(r.total),orderStatus:String(r.status),outcome:(REWARD_OUTCOMES.includes(r.outcome as RewardOutcome)?r.outcome:'not_ticket_order') as RewardOutcome,rewardKes:isConfirmedPayment(r.status)?Number(r.reward_kes):0,payerPhone:maskPayerPhone(String(r.payer_phone||'')),paidAt:r.created_at instanceof Date?r.created_at.toISOString():String(r.created_at)}));
}
const csvCell=(v:unknown)=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
export function promoterSalesCsv(sales:PromoterSale[]):string{
 const cols:(keyof PromoterSale)[]=['paidAt','code','orderId','eventId','tickets','totalKes','orderStatus','outcome','rewardKes','payerPhone'];
 return [cols.join(','),...sales.map(s=>cols.map(c=>csvCell(s[c])).join(','))].join('\r\n')+'\r\n';
}
/** Create or update a promoter code. Rejects codes already used by an ops promo code. Audit-logged. */
export async function savePromoterCode(input:Partial<PromoterCode>&{code:string},mode:'create'|'update',actor:string){
 await ensurePromoterSchema();
 if(mode==='create'){
  let clash:unknown[]=[];
  try{clash=await q('SELECT 1 FROM ops_promos WHERE UPPER(code)=$1 LIMIT 1',[input.code])}catch(error){if((error as {code?:unknown})?.code!=='42P01')throw error}
  if(clash.length)throw Error('code_conflict');
  const rows=await q(`INSERT INTO promoter_codes(code,owner_name,owner_phone,discount_pct,flat_kes,reward_kes,cap,active,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(code) DO NOTHING RETURNING code`,[input.code,input.ownerName,input.ownerPhone,input.discountPct??null,input.flatKes??null,input.rewardKes??0,input.cap??null,input.active??true,actor]);
  if(!rows.length)throw Error('code_exists');
 }else{
  const sets:string[]=[];const args:unknown[]=[input.code];
  const map:[keyof PromoterCode,string][]=[['ownerName','owner_name'],['ownerPhone','owner_phone'],['discountPct','discount_pct'],['flatKes','flat_kes'],['rewardKes','reward_kes'],['cap','cap'],['active','active']];
  for(const [key,col] of map)if(input[key]!==undefined){args.push(input[key]);sets.push(`${col}=$${args.length}`)}
  // Setting one discount kind clears the other so the row check holds.
  if(input.discountPct!=null&&input.flatKes===undefined)sets.push('flat_kes=NULL');
  if(input.flatKes!=null&&input.discountPct===undefined)sets.push('discount_pct=NULL');
  const rows=await q(`UPDATE promoter_codes SET ${sets.join(',')},updated_at=now() WHERE code=$1 RETURNING code`,args);
  if(!rows.length)throw Error('code_not_found');
 }
 const detail={code:input.code,mode,fields:Object.keys(input).filter(k=>k!=='code'),discountPct:input.discountPct,flatKes:input.flatKes,rewardKes:input.rewardKes,cap:input.cap,active:input.active};
 await q('INSERT INTO audit_log(actor,action,detail) VALUES($1,$2,$3::jsonb)',[actor,mode==='create'?'affiliate.code_created':'affiliate.code_updated',JSON.stringify(detail)]);
 return(await listPromoterCodes()).find(c=>c.code===input.code)??null;
}
