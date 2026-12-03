import {NextResponse,after} from 'next/server';
import {sameOrigin} from '@/lib/server/origin';
import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {readJsonObject} from '@/lib/server/json-body';
import {hasDb} from '@/lib/server/db';
import {accessibleReceiptOrder} from '@/lib/server/receipt-access';
import {downloadLinkForOrder} from '@/lib/server/magazine/link';
import {deliverMagazinePurchase} from '@/lib/server/magazine/access';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * POST /api/magazine/download-link {orderId} - a fresh 15-minute download link for a paid issue.
 * Roles: the order's holder, exactly as receipts: a strong order reference (the
 * Paystack return URL / email) is the capability; legacy references need the
 * signed-in owning buyer; admins with the orders perm. Anyone else gets 404.
 * Same-origin only; rate limit per device on the status-polling backstop.
 * If Paystack confirms payment before its webhook lands, the order is settled here
 * (same verify -> settlePaystackOrder path as reconciliation, amount must match).
 * 200 {ok,state:'ready',url,expiresAt,issueId,title} | 202 {ok,state:'pending'} | 409 {state:'unavailable'} (refunded/failed)
 * 400 invalid_order | 404 not_found | 429. Never returns contact details.
 */
export async function POST(req:Request){
 if(!sameOrigin(req))return reply({error:'bad_origin'},403);
 if(!rateLimit('magazine-link:'+clientIp(req),30,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return reply({error:'too_many_requests'},429);
 const body=await readJsonObject(req,1024);
 if(!body.ok)return reply({error:body.error},body.status);
 const keys=Object.keys(body.value);
 if(keys.length!==1||keys[0]!=='orderId'||typeof body.value.orderId!=='string'||!/^ORD-[A-Z0-9-]{4,60}$/.test(body.value.orderId))return reply({error:'invalid_order'},400);
 if(!hasDb())return reply({error:'db_not_configured'},503);
 const orderId=body.value.orderId;
 try{
  const order=await accessibleReceiptOrder(req,orderId);
  if(!order)return reply({error:'not_found'},404);
  // Provider verification is per order and strict, so polling cannot fan out Paystack calls.
  const verify=rateLimit('magazine-verify:'+orderId,6,60_000);
  const result=await downloadLinkForOrder(orderId,{verify});
  if(result.state==='not_found')return reply({error:'not_found'},404);
  if(result.state==='pending')return reply({ok:true,state:'pending'},202);
  if(result.state==='unavailable')return reply({ok:false,state:'unavailable'},409);
  try{after(()=>deliverMagazinePurchase(orderId).then(()=>undefined))}catch{/* the magazine cron retries delivery */}
  return reply({ok:true,...result});
 }catch{return reply({error:'magazine_unavailable'},503)}
}
