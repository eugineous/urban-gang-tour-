import {photoCursor,photoWindow,publishedMediaWindow} from '@/lib/server/gallery-window';
import { NextResponse } from 'next/server';
import { hasDb } from '@/lib/server/db';
import { rateLimit, clientIp, PUBLIC_READ_NETWORK_LIMIT } from '@/lib/server/ratelimit';
import { GALLERY_ARCHIVE } from '@/lib/gallery-archive';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const CACHE_HEADERS={'Cache-Control':'no-store'};

// All database responses use bounded keyset pages. Default mixed media
// retains the old DTO including videos and adds an explicit next cursor.
export async function GET(req:Request){
 if(!rateLimit('site-gallery:'+clientIp(req),60,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return NextResponse.json({error:'too_many_requests'},{status:429,headers:CACHE_HEADERS});
 const params=new URL(req.url).searchParams,view=params.get('view')||'all',after=params.get('after'),term=params.get('q')||'';
 if(!['all','photos','films'].includes(view))return NextResponse.json({ok:false,error:'invalid_gallery_view'},{status:400,headers:CACHE_HEADERS});
 try{
  photoCursor(after);
  if(view==='photos')return NextResponse.json({ok:true,verified:true,...await photoWindow(after,term)},{headers:CACHE_HEADERS});
  if(!hasDb()){
   if(view==='all'&&!after&&!term.trim())return NextResponse.json({ok:true,source:'archive',photos:GALLERY_ARCHIVE,next:null},{headers:CACHE_HEADERS});
   throw Error('gallery_unavailable');
  }
  const page=await publishedMediaWindow(after,term,view==='films'?'films':'all');
  return NextResponse.json({ok:true,verified:true,source:'published',...page},{headers:CACHE_HEADERS});
 }catch(error){
  const bad=error instanceof Error&&error.message==='invalid_photo_cursor';
  return NextResponse.json({ok:false,error:bad?'invalid_photo_cursor':'gallery_unavailable'},{status:bad?400:503,headers:CACHE_HEADERS});
 }
}
