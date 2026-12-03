import {NextResponse,after} from 'next/server';
import {cronSecretMatches} from '@/lib/server/cron-auth';
import {hasDb,q} from '@/lib/server/db';
import {buildMagazineIssue} from '@/lib/server/magazine/build';
import {completeIssueRender,ensureMagazineSchema,getIssue,recordIssuePdf,recordIssueSlide} from '@/lib/server/magazine/store';
import {magazineHtml,slideHtml} from '@/lib/server/magazine/layout';
import {deleteMagazineObjects,magazineObjectKey,magazineStorageConfigured,putMagazineObject} from '@/lib/server/magazine/storage';
import {postIssueCarousel} from '@/lib/server/magazine/instagram';
import {invalidate} from '@/lib/server/microcache';
import {PDF_MAX_BYTES,isIssueId,isPdf,slideProblem} from '@/lib/shared/magazine';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

/**
 * Render hand-off for .github/workflows/magazine.yml (scripts/magazine/render.mjs).
 * Roles: none. Auth: x-ugt-cron = UGT_CRON_SECRET (constant-time) on every method -> 401.
 *  GET  ?issue=YYYY-MM[&ensure=1]  -> {ok,issue:{id,revision,status}|null,magazine?:html,slides?:[{n,html}]}
 *       (no issue param: the oldest built issue awaiting render; ensure=1 builds a missing issue first)
 *  PUT  ?issue=&revision=&kind=pdf|slide[&n=]  raw bytes (application/pdf <=24 MB; image/jpeg 1080x1350 <400 KB)
 *       -> {ok,key}. 409 issue_changed when the issue was rebuilt/edited mid-render.
 *  POST ?issue=&revision=  -> marks the render complete; publishes unless the owner unpublished it,
 *       then auto-posts the Instagram carousel when configured. {ok,status,slides}.
 * The PDF is stored under a private prefix and is never served publicly.
 */
async function guard(req:Request){
 const secret=process.env.UGT_CRON_SECRET||'';
 if(!secret)return reply({error:'magazine_not_configured'},503);
 if(!cronSecretMatches(req.headers.get('x-ugt-cron'),secret))return reply({error:'unauthorized'},401);
 if(!hasDb())return reply({error:'magazine_not_configured'},503);
 return null;
}
function params(req:Request){const url=new URL(req.url);return {issue:url.searchParams.get('issue'),revision:Number(url.searchParams.get('revision')),kind:url.searchParams.get('kind'),n:Number(url.searchParams.get('n')),ensure:url.searchParams.get('ensure')==='1'}}

export async function GET(req:Request){
 const blocked=await guard(req);if(blocked)return blocked;
 const p=params(req);
 try{
  await ensureMagazineSchema();
  let id=p.issue;
  if(id!==null&&!isIssueId(id))return reply({error:'invalid_issue'},400);
  if(!id){const rows=await q<{id:string}>(`SELECT id FROM magazine_issues WHERE status='built' ORDER BY id ASC LIMIT 1`);id=rows[0]?.id??null}
  if(!id)return reply({ok:true,issue:null});
  let issue=await getIssue(id);
  if(!issue&&p.ensure){const built=await buildMagazineIssue(id);if(!built.ok)return reply({ok:false,error:built.code},409);issue=await getIssue(id)}
  if(!issue)return reply({error:'not_found'},404);
  if(issue.status==='building')return reply({ok:false,error:'build_in_progress'},409);
  return reply({ok:true,issue:{id:issue.id,revision:issue.revision,status:issue.status},magazine:magazineHtml(issue),slides:slideHtml(issue)});
 }catch{return reply({error:'render_payload_unavailable'},503)}
}

export async function PUT(req:Request){
 const blocked=await guard(req);if(blocked)return blocked;
 const p=params(req);
 if(!p.issue||!isIssueId(p.issue)||!Number.isSafeInteger(p.revision)||!['pdf','slide'].includes(p.kind||''))return reply({error:'invalid_request'},400);
 if(p.kind==='slide'&&(!Number.isSafeInteger(p.n)||p.n<1||p.n>10))return reply({error:'invalid_slide'},400);
 if(!magazineStorageConfigured())return reply({error:'magazine_storage_not_configured'},503);
 const max=p.kind==='pdf'?PDF_MAX_BYTES:400*1024;
 const declared=Number(req.headers.get('content-length')||0);
 if(declared>max)return reply({error:'too_large'},413);
 let bytes:Uint8Array;
 try{const buffer=await req.arrayBuffer();if(buffer.byteLength>max)return reply({error:'too_large'},413);bytes=new Uint8Array(buffer)}catch{return reply({error:'invalid_body'},400)}
 if(p.kind==='pdf'&&!isPdf(bytes))return reply({error:'not_pdf'},400);
 if(p.kind==='slide'){const problem=slideProblem(bytes);if(problem)return reply({error:problem},400)}
 try{
  const issue=await getIssue(p.issue);
  if(!issue)return reply({error:'not_found'},404);
  if(issue.revision!==p.revision||issue.status==='building')return reply({error:'issue_changed'},409);
  const key=magazineObjectKey(issue.id,p.kind as 'pdf'|'slide',bytes,p.n||0);
  await putMagazineObject(key,bytes,p.kind==='pdf'?'application/pdf':'image/jpeg');
  const previous=p.kind==='pdf'?issue.pdfKey:issue.slides.find(s=>s.n===p.n)?.key??null;
  const saved=p.kind==='pdf'?await recordIssuePdf(issue.id,key,bytes.byteLength):await recordIssueSlide(issue.id,{n:p.n,key,bytes:bytes.byteLength});
  if(!saved)return reply({error:'issue_changed'},409);
  if(previous&&previous!==key)await deleteMagazineObjects([previous]);
  return reply({ok:true,key:key.split('/').pop()});
 }catch{return reply({error:'magazine_storage_unavailable'},503)}
}

export async function POST(req:Request){
 const blocked=await guard(req);if(blocked)return blocked;
 const p=params(req);
 if(!p.issue||!isIssueId(p.issue)||!Number.isSafeInteger(p.revision))return reply({error:'invalid_request'},400);
 try{
  const issue=await getIssue(p.issue);
  if(!issue)return reply({error:'not_found'},404);
  if(issue.revision!==p.revision||issue.status==='building')return reply({error:'issue_changed'},409);
  const expected=slideHtml(issue).length;
  const complete=!!issue.pdfKey&&issue.slides.length===expected&&issue.slides.every((s,i)=>s.n===i+1);
  if(!complete)return reply({error:'render_incomplete',pdf:!!issue.pdfKey,slides:issue.slides.length,expected},409);
  const done=await completeIssueRender(issue.id);
  if(!done)return reply({error:'issue_changed'},409);
  invalidate('magazine-published');
  if(done.status==='published'){
   try{after(async()=>{await postIssueCarousel(done).catch(()=>{})})}catch{/* the admin desk can retry the post */}
  }
  return reply({ok:true,status:done.status,slides:done.slides.length,revision:done.revision});
 }catch{return reply({error:'magazine_storage_unavailable'},503)}
}
