import {q,hasDb} from './db';
import {cached} from './microcache';
import {publishedMediaWindow} from './gallery-window';
export type PublicGalleryPhoto={id:string|number;url:string;caption:string;category:string;altText:string;sortOrder:number;mediaType?:'video'|'youtube'};
/** Shared by the public API and server-rendered page. Never returns drafts. */
export async function publishedGallery(options:{strict?:boolean}={}):Promise<PublicGalleryPhoto[]>{
 if(!hasDb()){if(options.strict)throw Error('gallery_unavailable');return []}
 try{
  const snapshot=await cached('site-gallery',5000,async()=>{
   // Public reads must not bootstrap the entire operations schema. Setup or
   // migration belongs to authenticated operational tooling.
   const page=await publishedMediaWindow(null,'');
   // Array-only legacy callers must not silently receive a truncated gallery.
   if(page.next!==null)throw Error('gallery_window_required');
   return {photos:page.photos,expires:Date.now()+15000};
  },false);
  if(snapshot.expires<=Date.now()){if(options.strict)throw Error('gallery_unavailable');return []}return snapshot.photos;
 }catch(error){if(options.strict)throw error;return []}
}

// The video tab needs no photo metadata, even for very large albums.
// Legacy installations without media_type have no managed films.
export async function publishedFilms(options:{strict?:boolean}={}):Promise<PublicGalleryPhoto[]>{
 if(!hasDb()){if(options.strict)throw Error('gallery_unavailable');return []}
 const rows=await q<{id:number;url:string;caption:string;category:string;alt_text:string;sort_order:number;media_type:'video'|'youtube'}>(`
   SELECT id,url,caption,category,alt_text,sort_order,to_jsonb(g)->>'media_type' AS media_type
   FROM gallery_photos g
   WHERE published IS TRUE AND to_jsonb(g)->>'removed_at' IS NULL AND to_jsonb(g)->>'media_type' IN ('video','youtube')
     AND url IS NOT NULL AND url<>''
   ORDER BY sort_order,id`);
 return rows.map(row=>({id:row.id,url:row.url,caption:row.caption||'',category:row.category||'',
   altText:row.alt_text||'',sortOrder:Number(row.sort_order)||0,mediaType:row.media_type}));
}
