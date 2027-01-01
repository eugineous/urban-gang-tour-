import {validSchoolAlbum} from '@/lib/shared/school-albums';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import QRCode from 'qrcode';
import {q,hasDb} from '@/lib/server/db';
import {verifyAdminSession,isSuperAdmin,adminActor} from '@/lib/server/session';
import {sqlSchoolPhotoAuthority,privateSchoolPhotoObjects} from '@/school-photos/authority.mjs';
import {createSchoolPhotoOwnerReview} from '@/school-photos/owner-review.mjs';
import {createSchoolPhotoOwnerDesk} from '@/school-photos/owner-desk.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
function safeDb(){try{return hasDb()}catch{return false}}
async function route(req){
 let env;try{env=getCloudflareContext().env;}catch{}
 const owner=String(env?.CONTROL_ROOM_APPROVER||'').trim().toLowerCase();
 const enabled=env?.UGT_SCHOOL_PHOTOS_ENABLED==='true'&&env?.UGT_SCHOOL_PHOTOS_SCHEMA_VERIFIED==='v1'&&!!env?.UGT_MEDIA&&safeDb()&&typeof env?.SCHOOL_PHOTO_SECRET==='string'&&env.SCHOOL_PHOTO_SECRET.length>=32;
 // The outer MAIN control wrapper additionally insists on valid durable v2
 // owner session and replaces all browser-supplied admin credentials with the
 // bridge. Re-check current backend authority and exact owner identity here.
 const verifyOwner=async request=>!!owner&&await verifyAdminSession(request)&&isSuperAdmin(request)&&adminActor(request).toLowerCase()===owner;
 const authority=sqlSchoolPhotoAuthority(q);
 const review=createSchoolPhotoOwnerReview({authority,verifyOwner,validAlbum:validSchoolAlbum,secret:env?.SCHOOL_PHOTO_SECRET,enabled,invitationFragmentEnabled:env?.UGT_SCHOOL_PHOTO_FRAGMENT_VERIFIED==='true'});
 const handler=createSchoolPhotoOwnerDesk({enabled,verifyOwner,validAlbum:validSchoolAlbum,review,authority,objects:env?.UGT_MEDIA?privateSchoolPhotoObjects(env.UGT_MEDIA):null,qrImage:async url=>QRCode.toDataURL(url,{type:'image/png',width:256,margin:2,errorCorrectionLevel:'M'})});
 return await handler(req)??new Response('Not found',{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
}
export const GET=route;
export const POST=route;
