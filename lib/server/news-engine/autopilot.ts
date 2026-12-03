import {hasDb,q} from '@/lib/server/db';
import {AUTOPILOT_PUSH_APPROVER,sendBreakingPush,vapidConfig,type BreakingStory} from '@/lib/server/push';
import {approveBreakingProposal,ensureBreakingSchema,listBreakingProposals,type BreakingProposal} from './breaking';

/**
 * Owner decision, 3 December 2026: Urban News runs autonomously. The engine's
 * own breaking proposals are approved here, by the autopilot, instead of
 * waiting for a host. Hosts keep every manual power (clear the banner, reject a
 * proposal, edit or remove the story) but are never a required step.
 *
 * The approval is recorded truthfully: `decided_by` is this actor, never a
 * host's name, so the audit log always shows whether a person or the autopilot
 * raised a banner.
 */
export const AUTOPILOT_ACTOR='urban-news-autopilot';
/** Automatic safeguards that replace the human gate. */
export const AUTOPILOT_BANNERS_PER_DAY=3;
export const AUTOPILOT_MIN_GAP_MINUTES=90;
/** Batches of up to 200 subscribers sent inline; the cron's push-resume pass finishes the rest. */
const PUSH_BATCHES=5;

export type AutopilotResult={enabled:boolean;approved:number;pushed:number;skipped:Record<string,number>};
type EditionUsage={today:number;lastAt:number};
export type AutopilotDeps={
 enabled?:()=>boolean;
 proposals?:()=>Promise<BreakingProposal[]>;
 usage?:()=>Promise<Map<string,EditionUsage>>;
 approve?:typeof approveBreakingProposal;
 send?:(story:BreakingStory)=>ReturnType<typeof sendBreakingPush>;
 pushConfigured?:()=>boolean;
 now?:()=>number;
};

/** The owner's kill switch: set the Worker variable URBAN_NEWS_AUTOPILOT=off to return to host approval. */
export const autopilotEnabled=(env:Record<string,string|undefined>=process.env)=>!/^(?:off|false|0|no)$/i.test((env.URBAN_NEWS_AUTOPILOT||'').trim());

/** No public alert between 22:00 and 07:00 in Nairobi; the banner still goes up on the site. */
export function quietHours(now:number):boolean{
 const hour=(new Date(now).getUTCHours()+3)%24;
 return hour>=22||hour<7;
}

async function editionUsage():Promise<Map<string,EditionUsage>>{
 await ensureBreakingSchema();
 const rows=await q<{edition:string;today:string;last_at:string|null}>(`SELECT edition,
   count(*) FILTER (WHERE (decided_at AT TIME ZONE 'Africa/Nairobi')::date=(now() AT TIME ZONE 'Africa/Nairobi')::date) AS today,
   max(decided_at) AS last_at
  FROM urban_news_breaking_proposals WHERE status='approved' AND decided_at>now()-interval '2 days' GROUP BY edition`);
 return new Map(rows.map(row=>[row.edition,{today:Number(row.today)||0,lastAt:row.last_at?Date.parse(String(row.last_at)):0}]));
}

/**
 * Approves open breaking proposals whose story is already live (it passed the
 * automatic publication policy), within caps: at most 3 banners per edition per
 * Nairobi day and 90 minutes apart. Each approval raises the public banner and,
 * outside quiet hours and when push keys exist, sends the alert to that
 * edition's subscribers (the push layer adds its own daily cap and content block).
 * Nothing here publishes a story; a proposal for an unpublished story is skipped.
 */
export async function runBreakingAutopilot(deps:AutopilotDeps={}):Promise<AutopilotResult>{
 const result:AutopilotResult={enabled:(deps.enabled??autopilotEnabled)(),approved:0,pushed:0,skipped:{}};
 const skip=(reason:string)=>{result.skipped[reason]=(result.skipped[reason]||0)+1};
 if(!result.enabled)return result;
 if(!deps.proposals&&!hasDb())return result;
 const now=(deps.now??Date.now)();
 const [open,usage]=await Promise.all([(deps.proposals??(()=>listBreakingProposals({limit:20})))(),(deps.usage??editionUsage)()]);
 const approve=deps.approve??approveBreakingProposal,send=deps.send??sendBreakingPush;
 const canPush=(deps.pushConfigured??(()=>!!vapidConfig()))();
 for(const proposal of open){
  if(proposal.status!=='proposed'){skip('decided');continue}
  if(!proposal.story.live){skip('story_not_live');continue}
  const used=usage.get(proposal.edition)??{today:0,lastAt:0};
  if(used.today>=AUTOPILOT_BANNERS_PER_DAY){skip('daily_cap');continue}
  if(used.lastAt&&now-used.lastAt<AUTOPILOT_MIN_GAP_MINUTES*60_000){skip('spacing');continue}
  const approval=await approve(proposal.id,AUTOPILOT_ACTOR,null,now);
  if(!approval.ok){skip(approval.code);continue}
  usage.set(proposal.edition,{today:used.today+1,lastAt:now});
  result.approved++;
  if(!canPush){skip('push_not_configured');continue}
  if(quietHours(now)){skip('quiet_hours');continue}
  try{
   for(let batch=0;batch<PUSH_BATCHES;batch++){
    const sent=await send({...approval.story,approvedBy:AUTOPILOT_PUSH_APPROVER});
    if(!sent.ok){if(batch===0)skip('push_'+sent.reason);break}
    if(batch===0)result.pushed++;
    if(sent.done)break;
   }
  }catch{skip('push_failed')}
 }
 return result;
}
