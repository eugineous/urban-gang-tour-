// Preflight only: no storage writes, schema creation, approval mutation or
// public media route. Actual stampSchoolPhoto is the separately reviewed
// PR326 implementation; inject it after that dependency is available.
import {createHash} from 'node:crypto';
const id=/^[a-f0-9]{32}$/;
const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function prepareRestrictedPhoto({album,asset,gallerySlug,original,thumbnail,credits,validAlbum,measure,stampSchoolPhoto,approvedForChannel=false}={}){
 if(!approvedForChannel||!id.test(album||'')||!id.test(asset||'')||!credits||typeof gallerySlug!=='string'||gallerySlug.length>120||!slugPattern.test(gallerySlug)||typeof validAlbum!=='function'||!validAlbum(gallerySlug)||credits.source!=='https://urbangangtour.co.ke/gallery/'+gallerySlug||typeof measure!=='function'||typeof stampSchoolPhoto!=='function')throw Error('restricted_photo_preflight_denied');
 for(const key of ['title','creator','copyrightHolder'])if(typeof credits[key]!=='string'||!credits[key].trim()||credits[key].length>160||/[\u0000-\u001f\u007f]/.test(credits[key]))throw Error('invalid_credit');
 // The owner must independently verify these credits and that title contains
 // no student name, personal metadata or secret; never infer from filename.
 const prepare=(record,variant)=>{
  if(!record||!(record.bytes instanceof Uint8Array)||!record.bytes.length||record.bytes.length>1024*1024||!Object.hasOwn(types,record.mime))throw Error('invalid_restricted_derivative');
  const dimensions=measure(record.bytes,record.mime),result=stampSchoolPhoto(record.bytes,record.mime,credits);
  if(!dimensions||!result||!(result.bytes instanceof Uint8Array)||!result.bytes.length||result.bytes.length>1024*1024||result.extension!==types[record.mime])throw Error('restricted_stamp_unavailable');
  const finalDimensions=measure(result.bytes,record.mime);
  if(!finalDimensions||dimensions.width!==finalDimensions.width||dimensions.height!==finalDimensions.height||!Number.isSafeInteger(dimensions.width)||!Number.isSafeInteger(dimensions.height)||dimensions.width<=0||dimensions.height<=0)throw Error('restricted_dimension_mismatch');
  return {key:'school-restricted-v1/'+album+'/'+asset+'/'+variant,bytes:result.bytes,mime:record.mime,sha256:digest(result.bytes),width:dimensions.width,height:dimensions.height};
 };
 const thumb=prepare(thumbnail,'thumbnail'),full=prepare(original,'original');
 if(thumb.width>full.width||thumb.height>full.height)throw Error('invalid_thumbnail_dimensions');
 return {album,asset,gallerySlug,thumbnail:thumb,original:full,requiredStorageBytes:thumb.bytes.length+full.bytes.length,needsSeparateOwnerStorageApproval:true};
}
