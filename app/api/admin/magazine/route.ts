import {NextResponse,after} from 'next/server';
import {hasDb,q} from '@/lib/server/db';
import {verifyAdminSession,hasPerm,isSuperAdmin,adminActor} from '@/lib/server/session';
import {requireOrigin} from '@/lib/server/origin';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {readJsonObject} from '@/lib/server/json-body';
import {invalidate} from '@/lib/server/microcache';
import {buildMagazineIssue} from '@/lib/server/magazine/build';
import {deleteIssue,getIssue,listIssues,paidPurchaseCount,updateIssue} from '@/lib/server/magazine/store';
import {deleteMagazineObjects,magazineStorageConfigured} from '@/lib/server/magazine/storage';
import {dispatchMagazineRender} from '@/lib/server/magazine/dispatch';
import {instagramAutopostConfigured,postIssueCarousel} from '@/lib/server/magazine/instagram';
import {slideHtml} from '@/lib/server/magazine/layout';
import {MAGAZINE_DEFAULT_PRICE_KES,isIssueId,validPrice,type MagazineIssue} from '@/lib/shared/magazine';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * Magazine Desk API (Control Room -> Magazine).
 * Roles: super_admin, or crew_admin holding the 'content' module perm, for
 * GET / POST / PATCH. DELETE is super_admin (owner) only. Anyone else: 401/403.
 * Mutations require a trusted Origin (403 bad_origin). Every mutation is written to audit_log.
 *  GET                                   -> {issues:[...admin view],instagram:{autopost},defaults:{priceKes},storage}
 *  POST {action:'build'|'rebuild',id}    -> builds a month (rebuild replaces content, keeps price/title edits) and dispatches the render
 *  POST {action:'render',id}             -> re-dispatches the render workflow
 *  POST {action:'post_instagram',id}     -> (re)posts the carousel when Instagram is connected
 *  PATCH {id,expectedRevision,title?,priceKes?,status?:'published'|'unpublished'}
 *  DELETE ?id=YYYY-MM                    -> 409 issue_has_buyers while any paid buyer holds the issue
 * Buyer contact details are never returned here (counts only).
 */
async function guard(req:Request,mode:'read'|'write'|'delete'){
 if(!(await verifyAdminSession(req)))return reply({error:'unauthorized'},401);
 if(mode==='delete'?!isSuperAdmin(req):!hasPerm(req,'content'))return reply({error:'forbidden'},403);
 if(mode!=='read'&&!requireOrigin(req))return reply({error:'bad_origin'},403);
 if(!rateLimit('admin-magazine:'+clientIp(req),mode==='read'?120:30,60_000))return reply({error:'too_many_requests'},429);
 if(!hasDb())return reply({error:'db_not_configured'},503);
 return null;
}
const audit=(req:Request,action:string,detail:Record<string,unknown>)=>q('INSERT INTO audit_log (actor, action, detail) VALUES ($1,$2,$3)',[adminActor(req),action,JSON.stringify(detail)]).catch(()=>{console.error('[magazine] audit_unavailable')});
async function adminView(issue:MagazineIssue){
 return {id:issue.id,title:issue.title,monthLabel:issue.monthLabel,status:issue.status,priceKes:issue.priceKes,revision:issue.revision,cover:issue.cover,
  sections:{letter:issue.sections.letter,coverStory:issue.sections.coverStory?.headline??null,editions:issue.sections.features.editions.map(e=>({label:e.label,count:e.stories.length})),charts:issue.sections.charts.rows.length,events:issue.sections.events.recap.length+issue.sections.events.upcoming.length},
  rendered:!!issue.pdfKey,pdfBytes:issue.pdfBytes,slides:issue.slides.map(s=>({n:s.n,bytes:s.bytes})),expectedSlides:issue.status==='building'?0:slideHtml(issue).length,
  copySource:issue.copySource,copyProvider:issue.copyProvider,instagram:issue.instagram,autoPublish:issue.autoPublish,titleLocked:issue.titleLocked,
  buyers:await paidPurchaseCount(issue.id).catch(()=>null),createdAt:issue.createdAt,updatedAt:issue.updatedAt,publishedAt:issue.publishedAt};
}

export async function GET(req:Request){
 const blocked=await guard(req,'read');if(blocked)return blocked;
 try{
  const issues=await listIssues();
  return reply({buyerCountsVersion:1,issues:await Promise.all(issues.map(adminView)),instagram:{autopost:instagramAutopostConfigured()},defaults:{priceKes:MAGAZINE_DEFAULT_PRICE_KES},storage:magazineStorageConfigured(),renderDispatch:!!process.env.GH_DISPATCH_TOKEN});
 }catch{return reply({error:'magazine_unavailable'},503)}
}

export async function POST(req:Request){
 const blocked=await guard(req,'write');if(blocked)return blocked;
 const body=await readJsonObject(req,1024);if(!body.ok)return reply({error:body.error},body.status);
 const v=body.value;
 if(Object.keys(v).some(k=>!['action','id'].includes(k))||!['build','rebuild','render','post_instagram'].includes(String(v.action))||!isIssueId(v.id))return reply({error:'invalid_request'},400);
 const id=v.id as string,action=v.action as string;
 try{
  if(action==='build'||action==='rebuild'){
   const result=await buildMagazineIssue(id,{force:action==='rebuild'});
   if(!result.ok)return reply({error:result.code},result.code==='insufficient_stories'?409:503);
   if(!result.built)return reply({error:result.code},409);
   await audit(req,'magazine_'+action,{id});invalidate('magazine-published');
   const render=await dispatchMagazineRender(id);
   return reply({ok:true,issue:await adminView(result.issue),render});
  }
  const issue=await getIssue(id);if(!issue)return reply({error:'not_found'},404);
  if(action==='render'){
   if(issue.status==='building')return reply({error:'build_in_progress'},409);
   const render=await dispatchMagazineRender(id);await audit(req,'magazine_render',{id,render});
   return reply({ok:true,render});
  }
  if(!instagramAutopostConfigured())return reply({error:'instagram_not_connected'},409);
  if(issue.status!=='published')return reply({error:'issue_not_published'},409);
  await audit(req,'magazine_post_instagram',{id});
  try{after(async()=>{await postIssueCarousel(issue,{force:true}).catch(()=>{})})}catch{return reply({error:'instagram_unavailable'},503)}
  return reply({ok:true,instagram:'posting'},202);
 }catch{return reply({error:'magazine_unavailable'},503)}
}

export async function PATCH(req:Request){
 const blocked=await guard(req,'write');if(blocked)return blocked;
 const body=await readJsonObject(req,2048);if(!body.ok)return reply({error:body.error},body.status);
 const v=body.value;
 if(Object.keys(v).some(k=>!['id','expectedRevision','title','priceKes','status'].includes(k))||!isIssueId(v.id)||!Number.isSafeInteger(v.expectedRevision))return reply({error:'invalid_request'},400);
 if(v.title!==undefined&&(typeof v.title!=='string'||v.title.trim().length<4||v.title.length>140||/[\u0000-\u001f]/.test(v.title)))return reply({error:'invalid_title'},400);
 if(v.priceKes!==undefined&&!validPrice(v.priceKes))return reply({error:'invalid_price'},400);
 if(v.status!==undefined&&v.status!=='published'&&v.status!=='unpublished')return reply({error:'invalid_status'},400);
 if(v.title===undefined&&v.priceKes===undefined&&v.status===undefined)return reply({error:'invalid_request'},400);
 try{
  const result=await updateIssue(v.id as string,v.expectedRevision as number,{title:typeof v.title==='string'?v.title.trim():undefined,priceKes:v.priceKes as number|undefined,status:v.status as 'published'|'unpublished'|undefined});
  if(result===null)return reply({error:'not_found'},404);
  if(result==='conflict')return reply({error:'issue_changed'},409);
  if(result==='not_rendered')return reply({error:'issue_not_rendered'},409);
  await audit(req,'magazine_update',{id:v.id,fields:Object.keys(v).filter(k=>k!=='id'&&k!=='expectedRevision'),priceKes:v.priceKes,status:v.status});
  invalidate('magazine-published');
  // A new price or title changes the slides: re-render so the carousel and cover match.
  const render=v.priceKes!==undefined||v.title!==undefined?await dispatchMagazineRender(result.id):undefined;
  return reply({ok:true,issue:await adminView(result),...(render?{render}:{})});
 }catch{return reply({error:'magazine_unavailable'},503)}
}

export async function DELETE(req:Request){
 const blocked=await guard(req,'delete');if(blocked)return blocked;
 const id=new URL(req.url).searchParams.get('id');
 if(!isIssueId(id))return reply({error:'invalid_request'},400);
 try{
  const result=await deleteIssue(id);
  if(result.blocked)return reply({error:result.blocked},409);
  if(!result.deleted)return reply({error:'not_found'},404);
  await deleteMagazineObjects(result.keys);
  await audit(req,'magazine_delete',{id});invalidate('magazine-published');
  return reply({ok:true});
 }catch{return reply({error:'magazine_unavailable'},503)}
}
