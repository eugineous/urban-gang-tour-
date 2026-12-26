import {q} from './db';

export const PHOTO_BATCH=40;
type Row={id:number;url:string;caption:string|null;alt_text:string|null;category:string|null;sort_order:number};
export function photoCursor(raw:string|null){
 if(raw===null||raw==='')return null;
 const parts=/^(-?\d{1,10}):([1-9]\d{0,9})$/.exec(raw);
 if(!parts)throw Error('invalid_photo_cursor');
 const sort=Number(parts[1]),id=Number(parts[2]);
 if(sort< -2147483648||sort>2147483647||id>2147483647)throw Error('invalid_photo_cursor');
 return {sort,id};
}
// Read only the current public window. Removed photos must disappear even on
// older schemas with a missing media_type column. No bootstrap writes on GET.
export async function photoWindow(after:string|null,query:string){
 const cursor=photoCursor(after);
 const term=query.trim().slice(0,100);
 const rows=await q<Row>(`
  SELECT id,url,caption,alt_text,category,sort_order
  FROM gallery_photos AS g
  WHERE published IS TRUE AND url IS NOT NULL AND url<>''
    AND (sort_order,id)>($1::int,$2::int)
    AND to_jsonb(g)->>'removed_at' IS NULL
    AND coalesce(to_jsonb(g)->>'media_type','photograph')='photograph'
    AND ($3::text='' OR strpos(lower(concat_ws(' ',category,caption,alt_text)),lower($3))>0)
  ORDER BY sort_order,id LIMIT $4`,[cursor?.sort??-2147483648,cursor?.id??0,term,PHOTO_BATCH+1]);
 const last=rows[PHOTO_BATCH-1];
 return {
  photos:rows.slice(0,PHOTO_BATCH).map(row=>({
    id:String(row.id),url:row.url,caption:row.caption||'',category:row.category||'',altText:row.alt_text||''
  })),
  next:rows.length>PHOTO_BATCH?last.sort_order+':'+last.id:null
 };
}
