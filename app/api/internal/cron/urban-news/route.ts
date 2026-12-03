import {NextResponse} from 'next/server';
import {runUrbanNewsAutomation} from '@/lib/server/urban-news-automation';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {resumeApprovedBreakingPushes} from '@/lib/server/news-engine/push-resume';
import {runBreakingAutopilot} from '@/lib/server/news-engine/autopilot';
import {cronSecretMatches,parsePublisherRequest,publisherCounts} from './counts';

export const dynamic='force-dynamic';
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
/**
 * POST /api/internal/cron/urban-news — scheduler only (GitHub Actions urban-news-publisher.yml, every 10 min).
 * Roles: none. Auth: x-ugt-cron must equal UGT_CRON_SECRET (constant-time, 401 otherwise); no admin or public role may call it.
 * Body: empty, or exactly {"job":"publisher"} (400 invalid_request for anything else, unknown fields included).
 * Runs, under one lease: approved releases, discovery, chart briefs, the Release 2 news engine
 * (feed intake -> clustering -> AI draft or fact brief -> automatic publication policy in
 * lib/server/news-engine/policy.ts -> breaking proposal) and private model drafting. This route
 * adds no publication path of its own. Since the owner's autonomy decision (3 Dec 2026) the
 * autopilot (lib/server/news-engine/autopilot.ts) then approves open proposals for stories that
 * are already live: at most 3 banners per edition per Nairobi day, 90 minutes apart, with the
 * push skipped 22:00-07:00 EAT; set URBAN_NEWS_AUTOPILOT=off to return to host approval. After
 * that it finishes approved pushes left unfinished (lib/server/news-engine/push-resume.ts).
 * 200 {ok,state,released,automaticPublished,engine:{...},counts:{intake,deduped,corroborated,drafted,readyForReview,published,held,breaking,proposals,failed,released,discovered},autopilot:{enabled,approved,pushed,skipped}|null,pushResume:{stories,delivered,completed}|null}.
 * state may also be 'needs_human' (every AI provider failed; the story is held for a host) or 'blocked'.
 * 503 when the run failed or its outcome is unknown (body is count/code only, never upstream text).
 */
export async function POST(request:Request){
 const secret=process.env.UGT_CRON_SECRET||'';
 if(!secret)return reply({error:'news_scheduler_not_configured'},503);
 if(!cronSecretMatches(request.headers.get('x-ugt-cron'),secret))return reply({error:'unauthorized'},401);
 if(!rateLimit('urban-news-cron:'+clientIp(request),12,60_000))return reply({error:'too_many_requests'},429);
 const body=await request.text().catch(()=>null);
 if(body===null||!parsePublisherRequest(body))return reply({error:'invalid_request'},400);
 try{
  const result=await runUrbanNewsAutomation();
  // Autonomous newsroom (owner decision, 3 Dec 2026): the autopilot approves the engine's own
  // breaking proposals within caps and quiet hours. Neither step changes the pass result.
  const autopilot=await runBreakingAutopilot().catch(()=>null);
  const pushResume=await resumeApprovedBreakingPushes().catch(()=>null);
  return reply({...result,counts:publisherCounts(result),autopilot,pushResume},result.state==='failed'||result.state==='unknown'?503:200);
 }catch{return reply({ok:false,state:'failed',code:'news_job_unavailable'},503)}
}
