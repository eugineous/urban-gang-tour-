import {hasDb} from '@/lib/server/db';
import {verifyAdminSession,isSuperAdmin,adminActor} from '@/lib/server/session';
import {requireOrigin} from '@/lib/server/origin';
import {readJsonObject} from '@/lib/server/json-body';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {validId,policy,initEngagement,reviewPolicy,pendingComments,moderateComment,errorReply} from '@/lib/server/gallery-engagement';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const fail=(error:string,status:number)=>json({ok:false,error},status);
async function check(req:Request){
 if(!rateLimit('gallery-engagement-owner:'+clientIp(req),60,60000))return fail('rate_limited',429);
 if(!await verifyAdminSession(req))return fail('unauthorized',401);
 const owner=process.env.CONTROL_ROOM_APPROVER?.trim().toLowerCase();
 if(!owner||!isSuperAdmin(req)||adminActor(req).trim().toLowerCase()!==owner)return fail('owner_required',403);
 if(!hasDb())return fail('engagement_unavailable',503);
}
export async function GET(req:Request){
 const denied=await check(req);if(denied)return denied;
 const url=new URL(req.url),raw=url.searchParams.get('id');
 if(raw!==null&&validId(raw)===null)return fail('invalid_asset',400);
 try{
  const id=validId(raw);if(id){const asset=await policy(id);return asset?json({ok:true,asset}):fail('asset_not_eligible',404)}
  const status=url.searchParams.get('status');if(status!==null&&status!=='approved'&&status!=='pending')return fail('invalid_status',400);
  return json({ok:true,pending:await pendingComments(status==='approved'?'approved':'pending')});
 }catch(e){const r=errorReply(e);return fail(r.error,r.status)}
}
export async function POST(req:Request){
 const denied=await check(req);if(denied)return denied;
 if(!requireOrigin(req))return fail('bad_origin',403);
 const parsed=await readJsonObject(req,2200);if(!parsed.ok)return fail(parsed.error,parsed.status);
 const b=parsed.value;
 try{
  if(b.action==='initialize'&&b.confirm===true&&Object.keys(b).length===2){await initEngagement();return json({ok:true})}
  if(b.action==='policy'&&Object.keys(b).every(x=>['action','id','version','engagement','downloadable','evidence','ownership','noIdentifiableMinors','releaseRights','downloadRights'].includes(x))){
   const id=validId(b.id),version=validId(b.version);
   if(!id||!version||typeof b.engagement!=='boolean'||typeof b.downloadable!=='boolean'||typeof b.evidence!=='string')return fail('invalid_policy',400);
   return json(await reviewPolicy(id,version,b.engagement,b.downloadable,b.evidence,b.ownership===true,b.noIdentifiableMinors===true,b.releaseRights===true,b.downloadRights===true));
  }
  if(b.action==='moderate'&&typeof b.id==='string'&&(b.decision==='approve'||b.decision==='reject')&&Object.keys(b).every(x=>['action','id','decision','safeReview'].includes(x)))return json(await moderateComment(b.id,b.decision,b.safeReview===true));
  return fail('invalid_action',400);
 }catch(e){const r=errorReply(e);return fail(r.error,r.status)}
}
