import {q} from './db';
type Row={id:number;sort_order:number|null;url:string;caption:string};
type Cursor={id:number;sort:number|null};
export const SITEMAP_GALLERY_LIMIT=1000;
export const SITEMAP_GALLERY_BATCH=250;
export const SITEMAP_GALLERY_SQL=`SELECT id,sort_order,url,COALESCE(NULLIF(caption,''),alt_text,'') AS caption FROM gallery_photos
 WHERE published=true AND url IS NOT NULL AND to_jsonb(gallery_photos)->>'removed_at' IS NULL
 AND coalesce(to_jsonb(gallery_photos)->>'media_type','photograph')='photograph'
 AND ($1::boolean=false OR CASE WHEN $2::int IS NULL THEN sort_order IS NULL AND id>$3::int
 ELSE (sort_order,id)>($2::int,$3::int) OR sort_order IS NULL END)
 ORDER BY sort_order ASC NULLS LAST,id ASC LIMIT $4`;
/** Stop only after the canonicalized, unique image cap is reached.
 * Preserve the old XML order/caption choice, including NULLs sorted last.
 * A failed intermediate query throws, so callers never use partial DB results.
 */
export async function readGallerySitemapImages(canonicalize:(url:unknown)=>string|undefined){
 const items:{imageUrl:string;title:string}[]=[],seen=new Set<string>();
 let cursor:Cursor|null=null;
 for(;;){
  const rows:Row[]=await q<Row>(SITEMAP_GALLERY_SQL,[cursor!==null,cursor?.sort??null,cursor?.id??null,SITEMAP_GALLERY_BATCH]);
  for(const row of rows){
   const imageUrl=canonicalize(row.url);
   if(imageUrl&&!seen.has(imageUrl)){
    seen.add(imageUrl);items.push({imageUrl,title:row.caption||'Urban Gang Tour Gallery'});
    if(items.length===SITEMAP_GALLERY_LIMIT)return items;
   }
  }
  if(rows.length<SITEMAP_GALLERY_BATCH)return items;
  const last:Row=rows[rows.length-1];
  if(cursor!==null&&cursor.id===last.id&&cursor.sort===last.sort_order)throw Error('non-advancing gallery sitemap cursor');
  cursor={id:last.id,sort:last.sort_order};
 }
}
