import {cached} from '@/lib/server/microcache';
import {clientIp,deviceId,PUBLIC_READ_NETWORK_LIMIT,rateLimit} from '@/lib/server/ratelimit';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {publicBreaking,readBreakingSetting} from './flag';

/**
 * GET /api/site-data/breaking — public (anon), read-only.
 * 200 {id, headline, url, expiresAt} when a breaking flag is live, else 200 null.
 * Rate limited per device with the wide public-read network backstop; the
 * settings read is coalesced for 15 s and browsers/CDN may reuse it for 15 s.
 * A failed read is reported as 503 so the bar simply stays hidden.
 */
export const dynamic='force-dynamic';
const SHORT_CACHE={'Cache-Control':'public, max-age=15, s-maxage=15, stale-while-revalidate=30'};

export async function GET(req:Request){
  const budget=deviceId(req)?60:PUBLIC_READ_NETWORK_LIMIT;
  if(!rateLimit('site-breaking:'+clientIp(req),budget,60_000,req,PUBLIC_READ_NETWORK_LIMIT)){
    return Response.json({error:'too_many_requests'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':'30'}});
  }
  if(!urbanNewsEnabled())return Response.json(null,{headers:SHORT_CACHE});
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    // Never hold a polling browser open: a slow or stuck read becomes a 503 the bar ignores.
    const stored=await Promise.race([
      cached('urban-news:breaking',15_000,readBreakingSetting,false),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('breaking_timeout')),5_000)}),
    ]);
    return Response.json(publicBreaking(stored),{headers:SHORT_CACHE});
  }catch{
    return Response.json({error:'breaking_unavailable'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'15'}});
  }finally{if(timer)clearTimeout(timer)}
}
