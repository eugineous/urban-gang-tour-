import {validSchoolAlbum} from '../shared/school-albums';
import {clientIp,rateLimit} from './ratelimit';
import {readJsonObject} from './json-body';
import {validId,validComment,visitorCookie,mintVisitor,errorReply,createGalleryStore,type Policy} from './gallery-engagement-core';
import {schoolDownloadResponse,unavailableSchoolPhoto} from './school-photo-download';
export type GalleryStore=ReturnType<typeof createGalleryStore>;
type Options={hasDb:()=>boolean;secret:string;store:GalleryStore;verifyOwner:(req:Request)=>Promise<number>;readPhoto:(p:Policy)=>Promise<{bytes:Uint8Array;mime:string}|null>;originAllowed:(req:Request)=>boolean};
export function galleryAPI(opts:Options){
const {album,policy,state,setLike,submitComment,initEngagement,reviewPolicy,pendingComments,moderateComment}=opts.store;
const requireOrigin=opts.originAllowed;
const hasDb=opts.hasDb,secret=opts.secret;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Cookie'};
const json=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{...headers,...extra}});
const fail=(e:string,s:number)=>json({ok:false,error:e},s);
async function publicGet(req:Request){
 if(!rateLimit('gallery-engagement-read:'+clientIp(req),120,60000))return fail('rate_limited',429);
 const url=new URL(req.url),rawAlbum=url.searchParams.get('album'),rawAfter=url.searchParams.get('after');
 if(rawAlbum!==null){if(!validSchoolAlbum(rawAlbum))return fail('unknown_school_album',404);if(url.searchParams.has('id')||url.searchParams.has('download')||url.searchParams.getAll('album').length!==1||url.searchParams.getAll('after').length>1||rawAfter!==null&&validId(rawAfter)===null)return fail('invalid_cursor',400);
  if(!hasDb())return fail('engagement_unavailable',503);try{return json(await album(rawAlbum,validId(rawAfter)))}catch(e){const r=errorReply(e);return fail(r.error,r.status)}}
 const id=validId(url.searchParams.get('id'));if(!id)return fail('invalid_asset',400);
 if(!hasDb()||!secret)return fail('engagement_unavailable',503);
 try{
  if(url.searchParams.get('download')==='1'){
   const p=await policy(id);if(!p?.downloadable)return fail('download_not_approved',404);
   if(!/^\/media\/gallery\/[A-Za-z0-9/_.%-]+$/.test(p.url)||p.url.includes('..'))return fail('download_not_approved',404);
   if(!rateLimit('school-photo-download:'+clientIp(req),12,60000))return fail('rate_limited',429);
   const asset=await opts.readPhoto(p);if(!asset)return unavailableSchoolPhoto(404);
   return schoolDownloadResponse(p,asset.bytes,asset.mime);
  }
  const visitor=visitorCookie(req.headers.get('cookie'),secret);
  const result=await state(id,visitor);
  const fresh=result.eligible&&!visitor?mintVisitor(secret):null;
  return json(result,200,fresh?{'Set-Cookie':fresh.cookie}:{});
 }catch(e){const r=errorReply(e);return fail(r.error,r.status)}
}
async function publicPost(req:Request){
 if(!requireOrigin(req))return fail('bad_origin',403);
 if(!rateLimit('gallery-engagement-write:'+clientIp(req),30,60000))return fail('rate_limited',429);
 if(!hasDb()||!secret)return fail('engagement_unavailable',503);
 const visitor=visitorCookie(req.headers.get('cookie'),secret);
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

const ownerJson=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const ownerFail=(error:string,status:number)=>ownerJson({ok:false,error},status);
async function check(req:Request){
 if(!rateLimit('gallery-engagement-owner:'+clientIp(req),60,60000))return ownerFail('rate_limited',429);
 const status=await opts.verifyOwner(req);if(status!==200)return ownerFail(status===401?'unauthorized':status===403?'owner_required':'session_unavailable',status);
 if(!hasDb())return ownerFail('engagement_unavailable',503);
}
async function ownerGet(req:Request){
 const denied=await check(req);if(denied)return denied;
 const url=new URL(req.url),raw=url.searchParams.get('id');
 if(raw!==null&&validId(raw)===null)return ownerFail('invalid_asset',400);
 try{
  const id=validId(raw);if(id){const asset=await policy(id);return asset?ownerJson({ok:true,asset}):ownerFail('asset_not_eligible',404)}
  const status=url.searchParams.get('status');if(status!==null&&status!=='approved'&&status!=='pending')return ownerFail('invalid_status',400);
  return ownerJson({ok:true,pending:await pendingComments(status==='approved'?'approved':'pending')});
 }catch(e){const r=errorReply(e);return ownerFail(r.error,r.status)}
}
async function ownerPost(req:Request){
 const denied=await check(req);if(denied)return denied;
 if(!requireOrigin(req))return ownerFail('bad_origin',403);
 const parsed=await readJsonObject(req,2200);if(!parsed.ok)return ownerFail(parsed.error,parsed.status);
 const b=parsed.value;
 try{
  if(b.action==='initialize'&&b.confirm===true&&Object.keys(b).length===2){await initEngagement();return ownerJson({ok:true})}
  if(b.action==='policy'&&Object.keys(b).every(x=>['action','id','version','engagement','downloadable','evidence','ownership','noIdentifiableMinors','releaseRights','downloadRights','schoolReleaseReviewed','studentDistribution','schoolReleaseRef','downloadTitle','creatorCredit','copyrightHolder','schoolLiaisonRef','releaseExpiresAt','publicChannelApproved','albumSlug','albumConfirmed'].includes(x))){
   const id=validId(b.id),version=validId(b.version);
   if(!id||!version||typeof b.engagement!=='boolean'||typeof b.downloadable!=='boolean'||typeof b.evidence!=='string')return ownerFail('invalid_policy',400);
   return ownerJson(await reviewPolicy(id,version,b.engagement,b.downloadable,b.evidence,b.ownership===true,b.noIdentifiableMinors===true,b.releaseRights===true,b.downloadRights===true,b.schoolReleaseReviewed===true,b.studentDistribution===true,typeof b.schoolReleaseRef==='string'?b.schoolReleaseRef:'',typeof b.downloadTitle==='string'?b.downloadTitle:'',typeof b.creatorCredit==='string'?b.creatorCredit:'',typeof b.copyrightHolder==='string'?b.copyrightHolder:'',typeof b.schoolLiaisonRef==='string'?b.schoolLiaisonRef:'',typeof b.releaseExpiresAt==='string'?b.releaseExpiresAt:'',b.publicChannelApproved===true,typeof b.albumSlug==='string'?b.albumSlug:'',b.albumConfirmed===true));
  }
  if(b.action==='moderate'&&typeof b.id==='string'&&(b.decision==='approve'||b.decision==='reject')&&Object.keys(b).every(x=>['action','id','decision','safeReview'].includes(x)))return ownerJson(await moderateComment(b.id,b.decision,b.safeReview===true));
  return ownerFail('invalid_action',400);
 }catch(e){const r=errorReply(e);return ownerFail(r.error,r.status)}
}

return {publicGet,publicPost,ownerGet,ownerPost};
}
