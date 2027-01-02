import {db} from '@/lib/server/db';
import {adminActor,verifyAdminSession} from '@/lib/server/session';
import {requireOrigin,sameOrigin} from '@/lib/server/origin';
import {createSchoolDocumentDraftHandler,schoolDocumentAccountId} from '@/school-documents/draft-api.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const fetchCache='force-no-store';

// Deliberately source-only. No activation until verified recovery, reviewed
// schema/role mapping, canonical provider and private geometry/artwork
// storage are approved. No new Worker binding or environment variable.
const SCHOOL_DOCUMENT_DRAFTS_RELEASED=false;
const handle=createSchoolDocumentDraftHandler({
 enabled:()=>SCHOOL_DOCUMENT_DRAFTS_RELEASED,
 authenticate:async(req:Request)=>{
  if(!(await verifyAdminSession(req)))return null;
  const accountId=schoolDocumentAccountId(adminActor(req));
  return accountId?{accountId,active:true}:null;
 },
 requireOrigin:(req:Request)=>requireOrigin(req)&&req.headers.get('origin')===new URL(req.url).origin,
 sameOrigin:(req:Request)=>sameOrigin(req)&&(!req.headers.has('origin')||req.headers.get('origin')===new URL(req.url).origin),
 openPool:async()=>SCHOOL_DOCUMENT_DRAFTS_RELEASED?db():null,
 // No private source provider configured: no asset/public URL fallback.
 resolveManifest:async()=>null,
});
export const GET=(req:Request)=>handle(req);
export const POST=(req:Request)=>handle(req);
export const HEAD=(req:Request)=>handle(req);
