import {q,hasDb} from './db';
import {cached} from './microcache';
export type PublicGalleryPhoto={id:string|number;url:string;caption:string;category:string;altText:string;sortOrder:number;mediaType?:'video'|'youtube'};
/** Shared by the public API and server-rendered page. Never returns drafts. */
export async function publishedGallery(options:{strict?:boolean}={}):Promise<PublicGalleryPhoto[]>{
 if(!hasDb()){if(options.strict)throw Error('gallery_unavailable');return []}
 try{
  const snapshot=await cached('site-gallery',5000,async()=>{
   // Public reads must not bootstrap the entire operations schema. Setup or
   // migration belongs to authenticated operational tooling.
   const rows=await q<{id:number;url:string;caption:string;category:string;alt_text:string;sort_order:number;media_type?:string}>(`SELECT id,url,caption,category,alt_text,sort_order,to_jsonb(gallery_photos)->>'media_type' AS media_type FROM gallery_photos WHERE published=true AND to_jsonb(gallery_photos)->>'removed_at' IS NULL ORDER BY sort_order ASC,id ASC`);
   return {photos:rows.map<PublicGalleryPhoto>(row=>({id:row.id,url:row.url||'',caption:row.caption||'',category:row.category||'',altText:row.alt_text||'',sortOrder:Number(row.sort_order)||0,...(row.media_type==='video'||row.media_type==='youtube'?{mediaType:row.media_type}:{} )})),expires:Date.now()+15000};
  },false);
  if(snapshot.expires<=Date.now()){if(options.strict)throw Error('gallery_unavailable');return []}return snapshot.photos;
 }catch(error){if(options.strict)throw error;return []}
}

// The video tab needs no photo metadata, even for very large albums.
// Legacy installations without media_type have no managed films.
export async function publishedFilms():Promise<PublicGalleryPhoto[]>{
 if(!hasDb())return [];
 const rows=await q<{id:number;url:string;caption:string;category:string;alt_text:string;sort_order:number;media_type:'video'|'youtube'}>(`
   SELECT id,url,caption,category,alt_text,sort_order,media_type
   FROM gallery_photos
   WHERE published IS TRUE AND removed_at IS NULL AND media_type IN ('video','youtube')
     AND url IS NOT NULL AND url<>''
   ORDER BY sort_order,id`);
 return rows.map(row=>({id:row.id,url:row.url,caption:row.caption||'',category:row.category||'',
   altText:row.alt_text||'',sortOrder:Number(row.sort_order)||0,mediaType:row.media_type}));
}
