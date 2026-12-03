import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {hasDb} from '@/lib/server/db';
import {verifyDownload} from '@/lib/server/magazine/access';
import {purchaseForOrder} from '@/lib/server/magazine/store';
import {getMagazineObject} from '@/lib/server/magazine/storage';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const deny=(status:number,text:string)=>new Response(text,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}});

/**
 * GET /api/magazine/download?token=... - streams a purchased issue PDF.
 * Roles: holder of a signed, unexpired link minted for one paid order
 * (POST /api/magazine/download-link, or the delivery email). Every request
 * re-checks that the order is still paid with the exact server price, so a
 * refund ends access immediately. 403 for a bad/expired link or unpaid order.
 * Response: attachment, private, no-store, noindex. There is no other route to the PDF.
 */
export async function GET(req:Request){
 if(!rateLimit('magazine-download:'+clientIp(req),20,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return deny(429,'Too many requests');
 const claim=verifyDownload(new URL(req.url).searchParams.get('token'));
 if(!claim)return deny(403,'This download link has expired. Open your order to get a fresh one.');
 if(!hasDb())return deny(503,'Unavailable');
 try{
  const purchase=await purchaseForOrder(claim.orderId);
  if(!purchase||!purchase.paid||purchase.issueId!==claim.issueId||!purchase.pdfKey)return deny(403,'This order cannot download the issue.');
  const object=await getMagazineObject(purchase.pdfKey);
  if(!object||object.contentType!=='application/pdf')return deny(404,'Not found');
  const filename='urban-news-magazine-'+purchase.issueId+'.pdf';
  return new Response(object.bytes,{headers:{'Content-Type':'application/pdf','Content-Length':String(object.bytes.byteLength),'Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 }catch{return deny(503,'Unavailable')}
}
