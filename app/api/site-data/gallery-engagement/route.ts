import {hasDb} from '@/lib/server/db';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {requireOrigin} from '@/lib/server/origin';
import {readJsonObject} from '@/lib/server/json-body';
import {validId,validComment,visitorCookie,mintVisitor,state,setLike,submitComment,policy,errorReply} from '@/lib/server/gallery-engagement';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Cookie'};
const json=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{...headers,...extra}});
const fail=(e:string,s:number)=>json({ok:false,error:e},s);
export async function GET(req:Request){
 if(!rateLimit('gallery-engagement-read:'+clientIp(req),120,60000))return fail('rate_limited',429);
 const url=new URL(req.url),id=validId(url.searchParams.get('id'));if(!id)return fail('invalid_asset',400);
 if(!hasDb()||!process.env.SESSION_SECRET)return fail('engagement_unavailable',503);
 try{
  if(url.searchParams.get('download')==='1'){
   const p=await policy(id);if(!p?.downloadable)return fail('download_not_approved',404);
   if(!/^\/media\/gallery\/[A-Za-z0-9/_.%-]+$/.test(p.url)||p.url.includes('..'))return fail('download_not_approved',404);
   return new Response(null,{status:303,headers:{...headers,Location:p.url+'?download=1'}});
  }
  const secret=process.env.SESSION_SECRET;
  const visitor=visitorCookie(req.headers.get('cookie'),secret);
  const result=await state(id,visitor);
  const fresh=result.eligible&&!visitor?mintVisitor(secret):null;
  return json(result,200,fresh?{'Set-Cookie':fresh.cookie}:{});
 }catch(e){const r=errorReply(e);return fail(r.error,r.status)}
}
export async function POST(req:Request){
 if(!requireOrigin(req))return fail('bad_origin',403);
 if(!rateLimit('gallery-engagement-write:'+clientIp(req),30,60000))return fail('rate_limited',429);
 if(!hasDb()||!process.env.SESSION_SECRET)return fail('engagement_unavailable',503);
 const visitor=visitorCookie(req.headers.get('cookie'),process.env.SESSION_SECRET);
 if(!visitor)return fail('visitor_cookie_required',403);
 if(!rateLimit('gallery-engagement-visitor:'+visitor,8,60000))return fail('rate_limited',429);
 const parsed=await readJsonObject(req,1200);if(!parsed.ok)return fail(parsed.error,parsed.status);
 const b=parsed.value,id=validId(b.id);if(!id)return fail('invalid_asset',400);
 try{
  if(b.action==='like'&&typeof b.liked==='boolean'&&Object.keys(b).every(x=>['id','action','liked'].includes(x)))return json(await setLike(id,visitor,b.liked));
  if(b.action==='comment'&&b.confirmNoPersonalInfo===true&&Object.keys(b).every(x=>['id','action','body','confirmNoPersonalInfo'].includes(x))){
   const body=validComment(b.body);if(!body)return fail('unsafe_comment',400);
   if(!rateLimit('gallery-comment:'+visitor,2,60000))return fail('rate_limited',429);
   return json(await submitComment(id,visitor,body),202);
  }
  return fail('invalid_action',400);
 }catch(e){const r=errorReply(e);return fail(r.error,r.status)}
}
