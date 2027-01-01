import {hasDb} from '@/lib/server/db';
import {requireOrigin} from '@/lib/server/origin';
import {mediaGet} from '@/lib/server/media';
import {verifyAdminSession,isSuperAdmin,adminActor} from '@/lib/server/session';
import * as store from '@/lib/server/gallery-engagement';
import {galleryAPI} from '@/lib/server/gallery-engagement-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const api=()=>galleryAPI({hasDb,secret:process.env.SESSION_SECRET||'',store,originAllowed:requireOrigin,
 verifyOwner:async(req)=>{if(!await verifyAdminSession(req))return 401;const owner=process.env.CONTROL_ROOM_APPROVER?.trim().toLowerCase();return owner&&isSuperAdmin(req)&&adminActor(req).trim().toLowerCase()===owner?200:403},
 readPhoto:async(p)=>{const asset=await mediaGet(p.url);return asset?{bytes:new Uint8Array(asset.value),mime:asset.metadata.contentType}:null}});
export const GET=(req:Request)=>api().publicGet(req);
export const POST=(req:Request)=>api().publicPost(req);
