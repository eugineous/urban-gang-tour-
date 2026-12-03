import {hasDb,q} from '@/lib/server/db';
import {AUTOPILOT_PUSH_APPROVER,ensurePushSchema,sendBreakingPush,type BreakingStory} from '@/lib/server/push';
import {NEWS_AUTHORS,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';
import {ensureBreakingSchema} from './breaking';
import {AUTOPILOT_ACTOR} from './autopilot';

/** A public alert is only worth finishing for this long after the host approved it. */
const RESUME_WINDOW_HOURS=6;
/** Batches per story per scheduler tick (sendBreakingPush delivers one batch of up to 200 per call). */
const BATCHES_PER_STORY=5;
const STORIES_PER_TICK=3;

export type PushResumeResult={stories:number;delivered:number;completed:number};

/**
 * Finishes host-approved breaking pushes that the approval request left
 * unfinished (the desk sends at most 5 batches of 200 inline). Only sends that
 * already exist in push_sends with status 'sending', for a proposal a named host
 * approved (decided_host is set) in the last 6 hours, are resumed. Nothing new
 * is ever started here, and the approver is the stored host, never the scheduler.
 */
export async function resumeApprovedBreakingPushes(send:(story:BreakingStory)=>ReturnType<typeof sendBreakingPush>=sendBreakingPush):Promise<PushResumeResult>{
 const result:PushResumeResult={stories:0,delivered:0,completed:0};
 if(!hasDb())return result;
 await Promise.all([ensureBreakingSchema(),ensurePushSchema()]);
 const rows=await q<{candidate_id:string;decided_host:string|null;autopilot:boolean;edition:string;slug:string|null;title:string|null}>(`SELECT DISTINCT ON (p.candidate_id) p.candidate_id::text AS candidate_id,p.decided_host,(p.decided_by=$3) AS autopilot,p.edition,
   live.slug,COALESCE(live.headline,p.headline) AS title
  FROM urban_news_breaking_proposals p
  JOIN push_sends s ON s.story_id=p.candidate_id::text AND s.status='sending' AND s.created_at>now()-make_interval(hours=>$1)
  LEFT JOIN LATERAL (SELECT posts.slug,posts.headline FROM posts WHERE posts.urban_news_id=p.candidate_id AND posts.published
   AND to_jsonb(posts)->'urban_news_public'->>'live'='true' ORDER BY posts.updated_at DESC NULLS LAST LIMIT 1) live ON true
  WHERE p.status='approved' AND (p.decided_host IS NOT NULL OR p.decided_by=$3) AND p.decided_at>now()-make_interval(hours=>$1)
  ORDER BY p.candidate_id,p.decided_at DESC LIMIT $2`,[RESUME_WINDOW_HOURS,STORIES_PER_TICK,AUTOPILOT_ACTOR]);
 for(const row of rows){
  const host=row.decided_host as NewsAuthorSlug|null;
  // The approver is whoever really approved it: the stored host, or the autopilot (owner decision, 3 Dec 2026).
  const approvedBy=host&&Object.hasOwn(NEWS_AUTHORS,host)?NEWS_AUTHORS[host].name:row.autopilot===true?AUTOPILOT_PUSH_APPROVER:null;
  // A story that is no longer live is never pushed.
  if(!approvedBy||!row.slug||!row.title||!['kenya','east-africa','global'].includes(row.edition))continue;
  result.stories++;
  for(let batch=0;batch<BATCHES_PER_STORY;batch++){
   const sent=await send({id:row.candidate_id,slug:row.slug,title:row.title.slice(0,180),edition:row.edition as BreakingStory['edition'],approvedBy}).catch(()=>null);
   if(!sent||!sent.ok){if(sent&&sent.reason==='already_sent')result.completed++;break}
   result.delivered+=sent.delivered;
   if(sent.done){result.completed++;break}
  }
 }
 return result;
}
