import {sameOrigin} from '@/lib/server/origin';
import {clientIp,PUBLIC_READ_NETWORK_LIMIT,rateLimit} from '@/lib/server/ratelimit';
import {readTextBounded} from '@/lib/server/json-body';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {isBotUserAgent,recordNewsRead} from '@/lib/server/news-reads';
import {publicStoryIds} from '@/app/_lib/news-desk';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};
const STORY_ID=/^[a-z0-9][a-z0-9-]{0,199}$/;

/**
 * POST /api/news/read — public, anonymous engaged-read beacon (Trending).
 * Body: exactly {"id":"<post slug or brief id>"}; any other field is a 400.
 * 403 cross-origin, 400 malformed or not a public story, 429 rate-limited,
 * 204 counted (or quietly ignored for crawlers). Stores only an hourly total
 * per story: no IP, cookie, device id or user id (lib/server/news-reads.ts).
 * The client IP and device cookie are only used, in memory, by the rate limiter.
 */
export async function POST(req:Request){
  if(!sameOrigin(req))return Response.json({error:'bad_origin'},{status:403,headers});
  if(!urbanNewsEnabled())return Response.json({error:'not_found'},{status:404,headers});
  if(!rateLimit('read:'+clientIp(req),30,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return Response.json({error:'too_many_requests'},{status:429,headers});
  const body=await readTextBounded(req,256);
  if(!body.ok)return Response.json({error:body.error},{status:body.status,headers});
  let value:unknown;
  try{value=JSON.parse(body.value)}catch{return Response.json({error:'invalid_request'},{status:400,headers})}
  if(!value||typeof value!=='object'||Array.isArray(value))return Response.json({error:'invalid_request'},{status:400,headers});
  const keys=Object.keys(value);
  const id=(value as {id?:unknown}).id;
  if(keys.length!==1||keys[0]!=='id'||typeof id!=='string'||!STORY_ID.test(id))return Response.json({error:'invalid_request'},{status:400,headers});
  if(isBotUserAgent(req.headers.get('user-agent')))return new Response(null,{status:204,headers});
  const stories=await publicStoryIds().catch(()=>null);
  if(!stories)return Response.json({error:'unavailable'},{status:503,headers});
  if(!stories.ids.has(id))return Response.json({error:'unknown_story'},{status:400,headers});
  try{await recordNewsRead(id)}
  catch(error){console.warn('[urban-news] read counter unavailable',error instanceof Error?error.name:'error');return Response.json({error:'unavailable'},{status:503,headers})}
  return new Response(null,{status:204,headers});
}
