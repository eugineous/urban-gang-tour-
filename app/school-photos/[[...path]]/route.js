import {validSchoolAlbum} from '@/lib/shared/school-albums';
import {getCloudflareContext} from '@opennextjs/cloudflare';
import {q,hasDb} from '@/lib/server/db';
import {createSchoolPhotoDelivery} from '@/school-photos/delivery.mjs';
import {sqlSchoolPhotoAuthority,privateSchoolPhotoObjects} from '@/school-photos/authority.mjs';
import {createSchoolPhotoWorkerRate} from '@/school-photos/rate-guard.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
function safeDb(){try{return hasDb()}catch{return false}}
async function route(req){
 let env;try{env=getCloudflareContext().env;}catch{}
 const enabled=env?.UGT_SCHOOL_PHOTOS_ENABLED==='true'&&env?.UGT_SCHOOL_PHOTOS_SCHEMA_VERIFIED==='v1'&&!!env?.UGT_MEDIA&&safeDb();
 const handler=createSchoolPhotoDelivery({enabled,validAlbum:validSchoolAlbum,secret:env?.SCHOOL_PHOTO_SECRET,authority:sqlSchoolPhotoAuthority(q),objects:env?.UGT_MEDIA?privateSchoolPhotoObjects(env.UGT_MEDIA):null,rate:createSchoolPhotoWorkerRate(env)});
 return await handler(req)??new Response('Not found',{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
}
export const GET=route;
export const HEAD=route;
export const POST=route;
