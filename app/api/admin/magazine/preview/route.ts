import {NextResponse} from 'next/server';
import {hasDb} from '@/lib/server/db';
import {verifyAdminSession,hasPerm} from '@/lib/server/session';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {getIssue} from '@/lib/server/magazine/store';
import {getMagazineObject} from '@/lib/server/magazine/storage';
import {magazineHtml,slideHtml} from '@/lib/server/magazine/layout';
import {storedZip} from '@/lib/server/magazine/zip';
import {isIssueId} from '@/lib/shared/magazine';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const PRIVATE={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'};

/**
 * GET /api/admin/magazine/preview?id=YYYY-MM&kind=pdf|slide|slides|html|slide-html[&n=1..10]
 * Roles: super_admin, or crew_admin with the 'content' perm (401/403 otherwise).
 *  pdf        the rendered issue PDF (inline, for checking before/after publish)
 *  slide      one carousel JPEG; slides = every slide as a .zip (the "download all" button)
 *  html       the print layout before it is rendered; slide-html one slide's layout
 */
export async function GET(req:Request){
 if(!(await verifyAdminSession(req)))return NextResponse.json({error:'unauthorized'},{status:401,headers:PRIVATE});
 if(!hasPerm(req,'content'))return NextResponse.json({error:'forbidden'},{status:403,headers:PRIVATE});
 if(!rateLimit('admin-magazine-preview:'+clientIp(req),120,60_000))return NextResponse.json({error:'too_many_requests'},{status:429,headers:PRIVATE});
 if(!hasDb())return NextResponse.json({error:'db_not_configured'},{status:503,headers:PRIVATE});
 const url=new URL(req.url),id=url.searchParams.get('id'),kind=url.searchParams.get('kind'),n=Number(url.searchParams.get('n'));
 if(!isIssueId(id)||!['pdf','slide','slides','html','slide-html'].includes(kind||''))return NextResponse.json({error:'invalid_request'},{status:400,headers:PRIVATE});
 try{
  const issue=await getIssue(id);
  if(!issue||issue.status==='building')return NextResponse.json({error:'not_found'},{status:404,headers:PRIVATE});
  if(kind==='html')return new Response(magazineHtml(issue),{headers:{...PRIVATE,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src https://urbangangtour.co.ke; font-src https://urbangangtour.co.ke; style-src 'unsafe-inline'"}});
  if(kind==='slide-html'){
   const slide=slideHtml(issue).find(s=>s.n===n);if(!slide)return NextResponse.json({error:'not_found'},{status:404,headers:PRIVATE});
   return new Response(slide.html,{headers:{...PRIVATE,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src https://urbangangtour.co.ke; font-src https://urbangangtour.co.ke; style-src 'unsafe-inline'"}});
  }
  if(kind==='pdf'){
   const object=issue.pdfKey?await getMagazineObject(issue.pdfKey):null;
   if(!object)return NextResponse.json({error:'not_rendered'},{status:404,headers:PRIVATE});
   return new Response(object.bytes,{headers:{...PRIVATE,'Content-Type':'application/pdf','Content-Disposition':`inline; filename="urban-news-magazine-${issue.id}-preview.pdf"`}});
  }
  if(kind==='slide'){
   const ref=issue.slides.find(s=>s.n===n),object=ref?await getMagazineObject(ref.key):null;
   if(!object)return NextResponse.json({error:'not_rendered'},{status:404,headers:PRIVATE});
   return new Response(object.bytes,{headers:{...PRIVATE,'Content-Type':'image/jpeg'}});
  }
  const files:{name:string;bytes:Uint8Array}[]=[];
  for(const ref of issue.slides){const object=await getMagazineObject(ref.key);if(object)files.push({name:`urban-news-${issue.id}-slide-${String(ref.n).padStart(2,'0')}.jpg`,bytes:new Uint8Array(object.bytes)})}
  if(!files.length)return NextResponse.json({error:'not_rendered'},{status:404,headers:PRIVATE});
  const zip=storedZip(files);
  return new Response(zip,{headers:{...PRIVATE,'Content-Type':'application/zip','Content-Disposition':`attachment; filename="urban-news-${issue.id}-carousel.zip"`}});
 }catch{return NextResponse.json({error:'magazine_unavailable'},{status:503,headers:PRIVATE})}
}
