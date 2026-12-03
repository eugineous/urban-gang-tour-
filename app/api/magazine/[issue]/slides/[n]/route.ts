import {clientIp,rateLimit,PUBLIC_READ_NETWORK_LIMIT} from '@/lib/server/ratelimit';
import {publishedIssue} from '@/lib/server/magazine/public';
import {getMagazineObject} from '@/lib/server/magazine/storage';
export const dynamic='force-dynamic';
export const runtime='nodejs';
type Context={params:Promise<{issue:string;n:string}>};

/**
 * GET /api/magazine/{YYYY-MM}/slides/{n} - public carousel slide (JPEG 1080x1350).
 * Roles: anyone (Instagram's servers fetch these for the carousel post).
 * Only for published issues; 404 otherwise. The issue PDF is never served here.
 */
export async function GET(req:Request,context:Context){
 if(!rateLimit('magazine-slide:'+clientIp(req),240,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return new Response('Too many requests',{status:429});
 const {issue:id,n}=await context.params;
 const index=Number(n);
 if(!/^\d{1,2}$/.test(n)||index<1||index>10)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 try{
  const issue=await publishedIssue(id);
  const slide=issue?.slides.find(s=>s.n===index);
  if(!slide)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  const object=await getMagazineObject(slide.key);
  if(!object||object.contentType!=='image/jpeg')return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  return new Response(object.bytes,{headers:{'Content-Type':'image/jpeg','Content-Length':String(object.bytes.byteLength),'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response('Unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
}
