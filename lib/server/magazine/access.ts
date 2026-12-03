// Paid download access. A download link is a short-lived HMAC capability for
// ONE order and ONE issue; the download route re-checks the order is still paid
// (a refund ends access) every time, so a leaked link dies with the refund or
// its expiry, whichever comes first.
import {createHmac} from 'node:crypto';
import {verifySignedEnvelope} from '../token-envelope';
import {sendProviderEmail,takeEmailBudget} from '../email-outbox';
import {MAGAZINE_SITE,isIssueId,issueFromLineId,monthLabel} from '@/lib/shared/magazine';
import {claimPurchaseEmail,finishPurchaseEmail,purchaseForOrder,unsentPaidPurchases} from './store';

const CONTEXT='ugt:magazine-download:v1\0';
export const LINK_TTL_MS=15*60_000;
export const EMAIL_LINK_TTL_MS=24*3600_000;
function secret():string|null{
 const value=process.env.MAGAZINE_DOWNLOAD_SECRET||process.env.SESSION_SECRET;
 if(value)return value;
 return process.env.NODE_ENV==='production'?null:'dev-magazine-download-secret';
}
export function downloadSecretConfigured(){return secret()!==null}
export function signDownload(orderId:string,issueId:string,ttlMs=LINK_TTL_MS,now=Date.now()):{token:string;expiresAt:string}{
 const key=secret();if(!key)throw Error('download_secret_not_configured');
 if(!/^ORD-[A-Z0-9-]{4,60}$/.test(orderId)||!isIssueId(issueId))throw Error('invalid_download');
 const exp=now+Math.max(60_000,Math.min(ttlMs,7*86400_000));
 const body=Buffer.from(JSON.stringify({o:orderId,i:issueId,exp})).toString('base64url');
 return {token:body+'.'+createHmac('sha256',key).update(CONTEXT+body).digest('base64url'),expiresAt:new Date(exp).toISOString()};
}
export function verifyDownload(token:unknown):{orderId:string;issueId:string}|null{
 const key=secret();if(!key||typeof token!=='string'||token.length>600)return null;
 const claim=verifySignedEnvelope(token,key,CONTEXT);
 if(!claim||typeof claim.o!=='string'||typeof claim.i!=='string'||!/^ORD-[A-Z0-9-]{4,60}$/.test(claim.o)||!isIssueId(claim.i))return null;
 return {orderId:claim.o,issueId:claim.i};
}
export const downloadPath=(token:string)=>'/api/magazine/download?token='+encodeURIComponent(token);

const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
/**
 * Sends the "your issue is ready" email once per paid order (provider
 * idempotency key = order). Never throws: a mail outage must not fail payment
 * effects; the magazine cron retries unsent purchases.
 */
export async function deliverMagazinePurchase(orderId:string):Promise<'sent'|'skipped'|'failed'>{
 try{
  const purchase=await purchaseForOrder(orderId);
  if(!purchase||!purchase.paid||purchase.emailed||!purchase.pdfKey)return 'skipped';
  const to=purchase.email.trim();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)||to.length>200)return 'skipped';
  if(!process.env.RESEND_API_KEY||!downloadSecretConfigured())return 'skipped';
  if(!await claimPurchaseEmail(orderId))return 'skipped';
  if(!await takeEmailBudget('magazine_delivery',2000).catch(()=>false)){await finishPurchaseEmail(orderId,false);return 'failed'}
  const {token}=signDownload(orderId,purchase.issueId,EMAIL_LINK_TTL_MS);
  const link=MAGAZINE_SITE+downloadPath(token),library=MAGAZINE_SITE+'/magazine/success?ref='+encodeURIComponent(orderId);
  const month=monthLabel(purchase.issueId);
  const subject=`Your ${month} issue of Urban News Magazine`;
  const text=`Thank you for buying ${purchase.title}.\n\nDownload your PDF (link valid for 24 hours):\n${link}\n\nNeed it again later? Get a fresh link any time:\n${library}\n\nOrder reference: ${orderId}\n\nUrban Gang Tour, Nairobi`;
  const html=`<div style="font-family:Arial,sans-serif;color:#0a0a0a;max-width:560px"><p style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#c60073;font-weight:700">Urban News Magazine</p><h1 style="font-size:22px;margin:0 0 12px">${esc(purchase.title)}</h1><p>Thank you for your purchase. Your issue is ready.</p><p><a href="${esc(link)}" style="display:inline-block;background:#c60073;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:700">Download the PDF</a></p><p style="font-size:13px;color:#555">This link works for 24 hours. Need it again later? <a href="${esc(library)}">Get a fresh download link</a>.</p><p style="font-size:12px;color:#777">Order reference: ${esc(orderId)}</p></div>`;
  const sent=await sendProviderEmail({idempotencyKey:'magazine-'+orderId,to,subject,text,html,from:'Urban Gang Tour <receipts@urbangangtour.co.ke>'});
  await finishPurchaseEmail(orderId,sent);
  return sent?'sent':'failed';
 }catch{console.error('[magazine] delivery_email_deferred');return 'failed'}
}
/** Payment-effects hook: only orders whose single line is a magazine issue. */
export async function deliverDigitalOrder(order:{id:string;items:unknown}):Promise<void>{
 let items:unknown=order.items;if(typeof items==='string'){try{items=JSON.parse(items)}catch{return}}
 if(!Array.isArray(items)||!items.some(item=>issueFromLineId((item as {id?:unknown})?.id)))return;
 await deliverMagazinePurchase(order.id);
}
export async function deliverPendingMagazineEmails(limit=10):Promise<{sent:number;failed:number}>{
 const out={sent:0,failed:0};
 for(const orderId of await unsentPaidPurchases(limit)){const result=await deliverMagazinePurchase(orderId);if(result==='sent')out.sent++;else if(result==='failed')out.failed++}
 return out;
}
