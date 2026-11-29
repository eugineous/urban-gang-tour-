import {readNewsDesk} from '@/app/_lib/news-desk';
import {newsArchiveQuery} from '@/lib/shared/news-archive';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {clientIp,deviceId,PUBLIC_READ_NETWORK_LIMIT,rateLimit} from '@/lib/server/ratelimit';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};

export async function GET(req:Request) {
  if(!urbanNewsEnabled())return new Response(null,{status:404});
  const budget=deviceId(req)?60:PUBLIC_READ_NETWORK_LIMIT;
  if(!rateLimit('site-news-desk:'+clientIp(req),budget,60_000,req,PUBLIC_READ_NETWORK_LIMIT)){
    return Response.json({error:'too_many_requests'},{status:429,headers});
  }
  const params=new URL(req.url).searchParams;
  const query=newsArchiveQuery(Object.fromEntries([...new Set(params.keys())].map(key=>{const values=params.getAll(key);return [key,values.length===1?values[0]:values]})),{newsMode:true});
  const archive=await readNewsDesk(query);
  const count={pageCount:archive.pageCount};
  if(!archive.current&&query.page>archive.pageCount)return Response.json(count,{status:503,headers});
  if(params.get('include')!=='cards')return Response.json(count,{headers});
  if(query.page>archive.pageCount)return Response.json(count,{status:404,headers});
  const stories=archive.visible.map(({href,headline,summary,section,image,imageAlt,imageSrcSet,newsCountry,datePublished})=>({
    href,headline,summary,section,image,imageAlt,imageSrcSet,newsCountry,datePublished,
  }));
  return Response.json({...count,stories},{headers});
}
