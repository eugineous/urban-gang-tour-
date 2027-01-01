import {q,hasDb} from './db';
import {validatedCurrentBuyer,ensureCustomerAccountSchema} from './customer-account';
import {verifyAdminSession,hasPerm} from './session';

const ID_RE=/^ORD-[A-Z0-9-]{4,40}$/;
// Matches newly issued references: timestamp prefix followed by 12 random bytes.
const STRONG_ID_RE=/^ORD-[A-Z0-9]+[A-F0-9]{24}$/;

// One statement gives checkout polling a consistent snapshot; delivery data is
// collected only for confirmed orders. No mutation or schema setup on this path.
// Legacy installations fall back only for explicit schema/access SQLSTATEs.
const STATUS_SELECT=`SELECT o.*,(SELECT state FROM mpesa_checkout_attempts WHERE order_id=o.id LIMIT 1) AS __ugt_attempt,
 CASE WHEN o.status IN ('paid','fulfilled') THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('effect',effect,'status',status)) FROM payment_effect_outbox WHERE order_id=o.id),'[]'::jsonb) END AS __ugt_effects,
 CASE WHEN o.status IN ('paid','fulfilled') THEN (SELECT COUNT(*)::int FROM tickets WHERE order_id=o.id AND voided_at IS NULL) END AS __ugt_tickets,
 CASE WHEN o.status IN ('paid','fulfilled') THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('status',status)) FROM (SELECT status FROM email_delivery_outbox WHERE order_id=o.id AND delivery='payment' ORDER BY created_at DESC LIMIT 1) latest),'[]'::jsonb) END AS __ugt_email,
 TRUE AS __ugt_status_snapshot
 FROM orders o WHERE o.id=$1`;
async function lookupOrder(id:string,buyerId?:number|string,includeStatus=false){
 const owned=buyerId!==undefined;
 const params=owned?[id,buyerId]:[id];
 if(includeStatus){
  try{return (await q(STATUS_SELECT+(owned?' AND o.user_id=$2':''),params))[0]||null}
  catch(error){
   if(!error||typeof error!=='object'||!('code' in error)||!['42P01','42703','42501'].includes(String(error.code)))throw error;
  }
 }
 return (await q('SELECT * FROM orders WHERE id=$1'+(owned?' AND user_id=$2':''),params))[0]||null;
}

/** Legacy references are identifiers, not public capabilities. Never look them up before authorization. */
export async function accessibleReceiptOrder(req:Request,id:string,includeStatus=false):Promise<any|null>{
 if(!ID_RE.test(id)||!hasDb())return null;
 if(STRONG_ID_RE.test(id)||(await verifyAdminSession(req))&&hasPerm(req,'orders')){
  return lookupOrder(id,undefined,includeStatus);
 }
 const buyer=await validatedCurrentBuyer(req);
 if(!buyer||buyer.id==null)return null;
 await ensureCustomerAccountSchema();
 return lookupOrder(id,buyer.id,includeStatus);
}
