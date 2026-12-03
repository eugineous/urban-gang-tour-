import {randomUUID} from 'node:crypto';
import {alertCritical} from '@/lib/server/alert';
import {q,qSchema} from '@/lib/server/db';
import {invalidate} from '@/lib/server/microcache';
import {ENGINE_BLOCKED} from '@/lib/server/urban-news-market-sources';
import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import type {NewsCluster} from './cluster';
import {editionFor,type NewsEdition} from './editions';
import {BREAKING_TTL_MS} from './policy';
import {BREAKING_SETTING_KEY,ensureEngineSchema} from './store';
import {normalizeTitle} from './text';
import {BREAKING_WATCHLIST} from './watchlist';

/**
 * Release 5 breaking detection. Every intake cluster gets a score from:
 *  - source velocity: >= 3 independent outlets (feed owner groups) inside 30 minutes;
 *  - recency: the newest report is under 60 minutes old;
 *  - entity weight: a Kenyan or East African name on the watch-list;
 *  - optionally, a cheap model's yes/no + probability ("is this breaking entertainment news?").
 * At or above 0.8 the engine files a breaking PROPOSAL (a priority draft plus a
 * proposed flag) and sends the hosts an urgent admin alert. Nothing here sets the
 * public banner: only approveBreakingProposal does, and only with the id of the
 * approving host user.
 */
export const BREAKING_THRESHOLD=0.8;
export const BREAKING_SIGNAL_WEIGHTS={velocity:0.45,recency:0.25,entity:0.3} as const;
/** The model's share of the final score when it answered. A confident "no" keeps even a perfect heuristic below the threshold. */
export const BREAKING_MODEL_WEIGHT=0.25;
/**
 * What the model's `probability` means: its confidence in its own yes/no
 * answer, from 0.5 (a coin toss) to 1 (certain). The classifier prompt in
 * lib/server/urban-news-providers.ts asks for exactly this, and scoreBreaking
 * converts it to P(breaking) = breaking ? p : 1-p. A value below 0.5 is not a
 * valid confidence (it is probably a P(breaking) from a model ignoring the
 * prompt), so that answer is ignored and the heuristic decides alone.
 */
export const BREAKING_MODEL_MIN_CONFIDENCE=0.5;
export const VELOCITY_WINDOW_MS=30*60_000;
export const RECENCY_WINDOW_MS=60*60_000;
/** A proposal no host has acted on stops being breaking after this. */
export const PROPOSAL_TTL_MS=3*3600_000;
const FUTURE_SKEW_MS=5*60_000;

export type BreakingModelOpinion={breaking:boolean;probability:number;provider?:string};
export type BreakingSignals={outletsIn30:number;newestAgeMinutes:number|null;watchlisted:string[];entityWeight:number;heuristic:number;model:BreakingModelOpinion|null;excluded:boolean};
export type BreakingScore={score:number;proposal:boolean;signals:BreakingSignals};

const time=(item:NewsCluster['items'][number])=>Date.parse(item.publishedAt||item.observedAt);
const round=(value:number)=>Math.round(value*1000)/1000;

/** Most distinct outlets (owner groups) reporting inside any window of `windowMs`. Future-dated reports are ignored. */
export function outletsWithin(cluster:NewsCluster,windowMs=VELOCITY_WINDOW_MS,now=Date.now()):number{
 const rows=cluster.items.map(item=>({owner:item.owner,at:time(item)})).filter(row=>Number.isFinite(row.at)&&row.at<=now+FUTURE_SKEW_MS).sort((a,b)=>a.at-b.at);
 let best=0;
 for(let i=0;i<rows.length;i++){
  const owners=new Set<string>();
  for(let j=i;j<rows.length&&rows[j].at-rows[i].at<=windowMs;j++)owners.add(rows[j].owner);
  best=Math.max(best,owners.size);
 }
 return best;
}

/** Watch-list names a cluster's headlines mention. Single-word names must appear capitalised as a whole word. */
export function watchlistMatches(cluster:NewsCluster,watchlist:readonly string[]=BREAKING_WATCHLIST):string[]{
 const titles=cluster.items.map(item=>item.title);
 const normalized=titles.map(title=>' '+normalizeTitle(title)+' ');
 return watchlist.filter(name=>{
  const key=normalizeTitle(name);
  if(!key)return false;
  if(!normalized.some(title=>title.includes(' '+key+' ')))return false;
  if(key.includes(' '))return true;
  const word=new RegExp('(?:^|[^\\p{L}\\p{N}])'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^\\p{L}\\p{N}])','u');
  return titles.some(title=>word.test(title));
 });
}

export function excludedFromBreaking(cluster:NewsCluster):boolean{
 const titles=cluster.items.map(item=>item.title);
 return titles.some(title=>ENGINE_BLOCKED.test(title))||blockedNewsMaterial(...titles,...cluster.items.map(item=>item.url));
}

/** The deterministic part of the score (0..1) and the facts behind it. */
export function breakingHeuristic(cluster:NewsCluster,now=Date.now(),watchlist:readonly string[]=BREAKING_WATCHLIST):Omit<BreakingSignals,'model'>&{gates:boolean}{
 const outletsIn30=outletsWithin(cluster,VELOCITY_WINDOW_MS,now);
 const times=cluster.items.map(time).filter(at=>Number.isFinite(at)&&at<=now+FUTURE_SKEW_MS);
 const newest=times.length?Math.max(...times):NaN;
 const newestAgeMinutes=Number.isFinite(newest)?Math.max(0,Math.round((now-newest)/60_000)):null;
 const recent=Number.isFinite(newest)&&now-newest<=RECENCY_WINDOW_MS;
 const watchlisted=watchlistMatches(cluster,watchlist);
 const edition=editionFor(cluster.country);
 const entityWeight=watchlisted.length?1:edition==='kenya'||edition==='east-africa'?0.3:0;
 const velocity=outletsIn30>=3?1:outletsIn30===2?1/3:0;
 const excluded=excludedFromBreaking(cluster);
 const heuristic=excluded?0:round(BREAKING_SIGNAL_WEIGHTS.velocity*velocity+BREAKING_SIGNAL_WEIGHTS.recency*(recent?1:0)+BREAKING_SIGNAL_WEIGHTS.entity*entityWeight);
 return {outletsIn30,newestAgeMinutes,watchlisted,entityWeight,heuristic,excluded,gates:!excluded&&outletsIn30>=3&&recent};
}

/** True when a model answer could move this cluster across the threshold either way, so the check is worth paying for. */
export function needsModelOpinion(heuristic:{heuristic:number;gates:boolean}):boolean{
 return heuristic.gates&&heuristic.heuristic>=(BREAKING_THRESHOLD-BREAKING_MODEL_WEIGHT)/(1-BREAKING_MODEL_WEIGHT);
}

/**
 * Final score. Velocity and recency are hard requirements: a cluster with fewer
 * than three outlets in 30 minutes, or nothing in the last hour, is never a
 * proposal whatever the model says.
 */
export function scoreBreaking(cluster:NewsCluster,now=Date.now(),model:BreakingModelOpinion|null=null,watchlist:readonly string[]=BREAKING_WATCHLIST):BreakingScore{
 const {gates,...base}=breakingHeuristic(cluster,now,watchlist);
 const opinion=model&&typeof model.breaking==='boolean'&&Number.isFinite(model.probability)&&model.probability>=BREAKING_MODEL_MIN_CONFIDENCE&&model.probability<=1?model:null;
 const score=base.excluded?0:opinion?round((1-BREAKING_MODEL_WEIGHT)*base.heuristic+BREAKING_MODEL_WEIGHT*(opinion.breaking?opinion.probability:1-opinion.probability)):base.heuristic;
 return {score,proposal:gates&&score>=BREAKING_THRESHOLD,signals:{...base,model:opinion}};
}

/** Headline metadata for the optional model check: title, outlet and time only. */
export function breakingHeadlines(cluster:NewsCluster){
 return cluster.items.slice(0,12).map(item=>({title:item.title,publisher:item.publisher,publishedAt:new Date(time(item)).toISOString()}));
}

// ---------------------------------------------------------------------------
// Proposals: stored privately, listed for the admin desk, decided by a host.

export const BREAKING_PROPOSAL_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS urban_news_breaking_proposals(id UUID PRIMARY KEY,candidate_id UUID NOT NULL,cluster_key TEXT NOT NULL UNIQUE,
  headline TEXT NOT NULL,edition TEXT NOT NULL CHECK(edition IN ('kenya','east-africa','global')),score NUMERIC(4,3) NOT NULL,signals JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','approved','rejected')),priority BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ NOT NULL,decided_by TEXT,decided_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 'CREATE INDEX IF NOT EXISTS urban_news_breaking_proposals_open ON urban_news_breaking_proposals(status,priority DESC,created_at DESC)',
 // Release 5 repair: the host (author slug) a decision was made as, beside the acting admin's id.
 'ALTER TABLE urban_news_breaking_proposals ADD COLUMN IF NOT EXISTS decided_host TEXT',
 // One remembered model opinion per cluster, so a held cluster is not re-classified (and re-billed) every tick.
 `CREATE TABLE IF NOT EXISTS urban_news_breaking_checks(cluster_key TEXT PRIMARY KEY,outlets INTEGER NOT NULL,opinion JSONB NOT NULL,checked_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];
/** A remembered classification is reused for this long while the cluster's outlet count is unchanged. */
export const BREAKING_CHECK_TTL_MS=60*60_000;
let ready:Promise<void>|null=null;
export function ensureBreakingSchema():Promise<void>{
 return ready??=(async()=>{await ensureEngineSchema();await qSchema(BREAKING_PROPOSAL_SCHEMA)})().catch(error=>{ready=null;throw error});
}

/** The remembered model opinion for a cluster, while it is fresh and the cluster has the same number of outlets. */
export async function cachedBreakingOpinion(clusterKey:string,outlets:number):Promise<BreakingModelOpinion|null>{
 if(!/^[\w-]{1,80}$/.test(clusterKey))return null;
 await ensureBreakingSchema();
 const row=(await q<{opinion:unknown}>(`SELECT opinion FROM urban_news_breaking_checks WHERE cluster_key=$1 AND outlets=$2 AND checked_at>now()-make_interval(secs=>$3)`,[clusterKey,outlets,BREAKING_CHECK_TTL_MS/1000]))[0];
 const value=row&&(typeof row.opinion==='string'?JSON.parse(row.opinion):row.opinion);
 return value&&typeof value==='object'&&typeof value.breaking==='boolean'&&Number.isFinite(value.probability)?{breaking:value.breaking,probability:Number(value.probability),...(typeof value.provider==='string'?{provider:value.provider.slice(0,40)}:{})}:null;
}
/** Remembers a paid model opinion for a cluster (replacing an older one). */
export async function rememberBreakingOpinion(clusterKey:string,outlets:number,opinion:BreakingModelOpinion):Promise<void>{
 if(!/^[\w-]{1,80}$/.test(clusterKey)||!Number.isSafeInteger(outlets))return;
 await ensureBreakingSchema();
 await q(`INSERT INTO urban_news_breaking_checks(cluster_key,outlets,opinion,checked_at) VALUES($1,$2,$3::jsonb,now())
  ON CONFLICT(cluster_key) DO UPDATE SET outlets=excluded.outlets,opinion=excluded.opinion,checked_at=now()`,[clusterKey,outlets,JSON.stringify({breaking:opinion.breaking,probability:opinion.probability,...(opinion.provider?{provider:opinion.provider}:{})})]);
 // Old checks are useless after the TTL; keep the table small.
 await Promise.resolve().then(()=>q(`DELETE FROM urban_news_breaking_checks WHERE checked_at<now()-interval '1 day'`)).catch(()=>{});
}

export type BreakingProposalStatus='proposed'|'approved'|'rejected';
export type BreakingProposal={id:string;candidateId:string;headline:string;edition:NewsEdition;score:number;signals:Partial<BreakingSignals>;status:BreakingProposalStatus;
 priority:boolean;expiresAt:string;createdAt:string;decidedBy:string|null;decidedHost:string|null;decidedAt:string|null;story:{live:boolean;slug:string|null;href:string|null}};
export type NewBreakingProposal={candidateId:string;clusterKey:string;headline:string;edition:NewsEdition;score:BreakingScore;now?:number};

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const text=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';

/** Files one proposal per cluster. Returns the new id, or null when this cluster already has one. Never touches the public banner. */
export async function createBreakingProposal(input:NewBreakingProposal):Promise<string|null>{
 const headline=text(input.headline,180);
 if(!UUID.test(input.candidateId)||!headline||typeof input.clusterKey!=='string'||!/^[\w-]{1,80}$/.test(input.clusterKey)||!['kenya','east-africa','global'].includes(input.edition)||!input.score.proposal)throw Error('invalid_breaking_proposal');
 await ensureBreakingSchema();
 const id=randomUUID(),expiresAt=new Date((input.now??Date.now())+PROPOSAL_TTL_MS).toISOString();
 const rows=await q<{id:string}>(`INSERT INTO urban_news_breaking_proposals(id,candidate_id,cluster_key,headline,edition,score,signals,expires_at)
  VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7::jsonb,$8::timestamptz) ON CONFLICT(cluster_key) DO NOTHING RETURNING id`,
  [id,input.candidateId,input.clusterKey,headline,input.edition,input.score.score,JSON.stringify(input.score.signals),expiresAt]);
 return rows[0]?String(rows[0].id):null;
}

/** Urgent alert emails per rolling hour; later proposals in that hour wait on the desk without an email. */
export const BREAKING_ALERTS_PER_HOUR=3;
export async function breakingProposalsInLastHour():Promise<number>{
 await ensureBreakingSchema();
 const rows=await q<{n:string}>(`SELECT count(*) AS n FROM urban_news_breaking_proposals WHERE created_at>now()-interval '1 hour'`);
 return Number(rows[0]?.n)||0;
}

/** Urgent alert to the hosts' admin inbox. Carries the headline and the desk link, never source text or keys. */
export async function alertBreakingProposal(proposal:{id:string;headline:string;edition:NewsEdition;score:BreakingScore}):Promise<void>{
 const {signals}=proposal.score;
 await alertCritical('Urban News breaking proposal: '+text(proposal.headline,140),[
  'A story looks like breaking news and needs a host decision.',
  'Score: '+proposal.score.score.toFixed(2)+' (threshold '+BREAKING_THRESHOLD+')',
  'Outlets in 30 minutes: '+signals.outletsIn30+'; newest report '+(signals.newestAgeMinutes??'?')+' minutes ago',
  'Watch-list: '+(signals.watchlisted.join(', ')||'none'),
  'Edition: '+proposal.edition,
  'Nothing is public yet. Approve or reject it on the Urban News desk: https://urbangangtour.co.ke/admin?tab=Urban%20News',
  'Proposal id: '+proposal.id,
 ].join('\n'));
}

function proposalRow(row:Record<string,unknown>):BreakingProposal{
 const signals=typeof row.signals==='string'?JSON.parse(row.signals):row.signals;
 const slug=typeof row.live_slug==='string'&&row.live_slug?row.live_slug:null;
 return {id:String(row.id),candidateId:String(row.candidate_id),headline:String(row.headline),edition:row.edition as NewsEdition,score:Number(row.score),
  signals:signals&&typeof signals==='object'?signals as Partial<BreakingSignals>:{},status:row.status as BreakingProposalStatus,priority:row.priority===true,
  expiresAt:new Date(String(row.expires_at)).toISOString(),createdAt:new Date(String(row.created_at)).toISOString(),
  decidedBy:row.decided_by?String(row.decided_by):null,decidedHost:typeof row.decided_host==='string'&&row.decided_host?row.decided_host:null,decidedAt:row.decided_at?new Date(String(row.decided_at)).toISOString():null,
  story:{live:!!slug,slug,href:slug?'/news/'+slug:null}};
}
const LIVE_POST=`LEFT JOIN LATERAL (SELECT posts.slug AS live_slug,posts.headline AS live_headline FROM posts WHERE posts.urban_news_id=p.candidate_id AND posts.published
  AND to_jsonb(posts)->'urban_news_public'->>'live'='true' ORDER BY posts.updated_at DESC NULLS LAST LIMIT 1) live ON true`;

/**
 * Proposals for the admin desk, priority first then newest. By default only
 * open ones (status 'proposed', not expired). Admin-only data: the route must
 * restrict it to the Urban News desk.
 */
export async function listBreakingProposals(options:{status?:'open'|'all';limit?:number}={}):Promise<BreakingProposal[]>{
 await ensureBreakingSchema();
 const limit=Number.isInteger(options.limit)&&options.limit!>0?Math.min(options.limit!,100):20;
 const rows=await q<Record<string,unknown>>(`SELECT p.*,live.live_slug FROM urban_news_breaking_proposals p ${LIVE_POST}
  WHERE $1::text='all' OR (p.status='proposed' AND p.expires_at>now()) ORDER BY p.priority DESC,p.created_at DESC LIMIT $2`,[options.status==='all'?'all':'open',limit]);
 return rows.map(proposalRow);
}

/**
 * An approving host is a real admin user id: never a scheduler, cron job or
 * automated pipeline, and never the bare 'admin' that adminActor() returns for
 * the shared access-code login (no individual identity).
 */
export function validApproverId(value:unknown):value is string{
 return typeof value==='string'&&value.trim()===value&&value.length>=1&&value.length<=200&&!/[\u0000-\u001f\u007f]/.test(value)
  &&value.toLowerCase()!=='admin'
  &&!/^(?:scheduler|system|cron|automation|automatic|news-engine|engine|bot|anonymous|public)(?:$|[:\s_-])/i.test(value);
}
const HOST_SLUG=/^[a-z][a-z0-9-]{1,40}$/;

export type BreakingDecisionFailure={ok:false;code:'invalid_breaking_request'|'proposal_not_found'|'proposal_decided'|'proposal_expired'|'story_not_live'|'banner_in_use'};
/**
 * A stored flag an approval may replace: one the engine raised, an inactive or
 * expired one, or one without a usable expiry. A live owner/desk-set banner is
 * never overwritten (same rule as store.ts raiseEngineBreakingFlag).
 */
const replaceableFlag=(alias:string)=>`(${alias}.value->>'source'='news-engine' OR ${alias}.value->>'active'='false' OR NOT (${alias}.value ? 'expiresAt')
  OR CASE WHEN ${alias}.value->>'expiresAt' ~ '^\\d{4}-\\d{2}-\\d{2}T' THEN (${alias}.value->>'expiresAt')::timestamptz<=now() ELSE true END)`;
export type BreakingApproval={ok:true;proposalId:string;flag:{id:string;headline:string;url:string;expiresAt:string};
 /** Everything a host-approved push needs; sending it stays a separate, host-approved call (lib/server/push.ts sendBreakingPush). */
 story:{id:string;slug:string;title:string;edition:NewsEdition}}|BreakingDecisionFailure;

/**
 * One-tap host approval: raises the public Breaking banner for the proposal's
 * live story, recording the approving user id and the host it was approved as
 * (`host`, an author slug decided by the route from the session, or null) on the
 * flag, the proposal and the audit log, in one statement. The story must already
 * be published; this never publishes anything. Expired, decided or unpublished
 * proposals are refused, and a live owner-set banner is never replaced
 * (banner_in_use). If the audit row cannot be written the whole statement fails
 * and nothing changes.
 */
export async function approveBreakingProposal(id:string,actorUserId:string,host:string|null=null,now=Date.now()):Promise<BreakingApproval>{
 if(typeof id!=='string'||!UUID.test(id)||!validApproverId(actorUserId)||host!==null&&(typeof host!=='string'||!HOST_SLUG.test(host)))return {ok:false,code:'invalid_breaking_request'};
 await ensureBreakingSchema();
 const row=(await q<Record<string,unknown>>(`SELECT p.*,live.live_slug,live.live_headline,(p.expires_at>now()) AS open FROM urban_news_breaking_proposals p ${LIVE_POST} WHERE p.id=$1::uuid`,[id]))[0];
 if(!row)return {ok:false,code:'proposal_not_found'};
 if(row.status!=='proposed')return {ok:false,code:'proposal_decided'};
 if(row.open!==true)return {ok:false,code:'proposal_expired'};
 const slug=typeof row.live_slug==='string'?row.live_slug:'';
 if(!slug)return {ok:false,code:'story_not_live'};
 const headline=text(row.live_headline,180)||text(row.headline,180);
 const expiresAt=new Date(now+BREAKING_TTL_MS).toISOString();
 const flag={id:'breaking-'+id.replace(/-/g,'').slice(0,24),headline,url:'/news/'+slug,expiresAt};
 const stored={...flag,startsAt:new Date(now).toISOString(),active:true,source:'news-engine',approvedBy:actorUserId,...(host?{approvedHost:host}:{}),approvedAt:new Date(now).toISOString(),proposalId:id};
 // `checked` divides by zero (aborting the whole statement, so nothing is
 // decided or shown) when a decision was made but its flag or audit row was not written.
 const result=(await q<{decided:string;flagged:string;blocked:string}>(`WITH owner_banner AS (
   SELECT 1 FROM settings s WHERE s.key=$3 AND NOT ${replaceableFlag('s')}
  ), decided AS (
   UPDATE urban_news_breaking_proposals p SET status='approved',decided_by=$2,decided_host=$8,decided_at=now()
   WHERE p.id=$1::uuid AND p.status='proposed' AND p.expires_at>now() AND NOT EXISTS(SELECT 1 FROM owner_banner)
    AND EXISTS(SELECT 1 FROM posts WHERE posts.urban_news_id=p.candidate_id AND posts.published AND posts.slug=$5 AND to_jsonb(posts)->'urban_news_public'->>'live'='true')
   RETURNING p.candidate_id
  ), flag AS (
   INSERT INTO settings(key,value,updated_at) SELECT $3,$4::jsonb,now() FROM decided
   ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now() WHERE ${replaceableFlag('settings')} RETURNING key
  ), publication AS (
   UPDATE urban_news_engine_publications SET breaking_until=$6::timestamptz,breaking_reason='host_approved' WHERE candidate_id IN (SELECT candidate_id FROM decided) RETURNING candidate_id
  ), audit AS (
   INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail)
   SELECT d.candidate_id,$2,'breaking_approved',COALESCE(c.revision,0),jsonb_build_object('proposalId',$1::text,'expiresAt',$6::text,'url',$7::text,'host',$8::text)
   FROM decided d LEFT JOIN urban_news_candidates c ON c.id=d.candidate_id RETURNING candidate_id
  ) SELECT (SELECT count(*) FROM decided) AS decided,(SELECT count(*) FROM flag) AS flagged,(SELECT count(*) FROM owner_banner) AS blocked,
   CASE WHEN (SELECT count(*) FROM decided)=0 THEN 0 ELSE (SELECT count(*) FROM decided)/((SELECT count(*) FROM flag)*(SELECT count(*) FROM audit)) END AS checked`,
  [id,actorUserId,BREAKING_SETTING_KEY,JSON.stringify(stored),slug,expiresAt,flag.url,host]))[0];
 if(!result||Number(result.decided)!==1||Number(result.flagged)!==1)return {ok:false,code:Number(result?.blocked)>0?'banner_in_use':'proposal_decided'};
 invalidate('urban-news:breaking');invalidate('urban-news:breaking:render');
 return {ok:true,proposalId:id,flag,story:{id:String(row.candidate_id),slug,title:headline,edition:row.edition as NewsEdition}};
}

/** A host declines the proposal. Nothing public changes; the decision and the user id are recorded. */
export async function rejectBreakingProposal(id:string,actorUserId:string,host:string|null=null):Promise<{ok:true;proposalId:string}|BreakingDecisionFailure>{
 if(typeof id!=='string'||!UUID.test(id)||!validApproverId(actorUserId)||host!==null&&(typeof host!=='string'||!HOST_SLUG.test(host)))return {ok:false,code:'invalid_breaking_request'};
 await ensureBreakingSchema();
 const rows=await q<{decided:string}>(`WITH decided AS (
   UPDATE urban_news_breaking_proposals SET status='rejected',decided_by=$2,decided_host=$3,decided_at=now() WHERE id=$1::uuid AND status='proposed' RETURNING candidate_id
  ), audit AS (
   INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail)
   SELECT d.candidate_id,$2,'breaking_rejected',COALESCE(c.revision,0),jsonb_build_object('proposalId',$1::text,'host',$3::text) FROM decided d LEFT JOIN urban_news_candidates c ON c.id=d.candidate_id RETURNING candidate_id
  ) SELECT (SELECT count(*) FROM decided) AS decided,
   CASE WHEN (SELECT count(*) FROM decided)=0 THEN 0 ELSE (SELECT count(*) FROM decided)/(SELECT count(*) FROM audit) END AS checked`,[id,actorUserId,host]);
 if(Number(rows[0]?.decided)===1)return {ok:true,proposalId:id};
 const exists=(await q('SELECT 1 FROM urban_news_breaking_proposals WHERE id=$1::uuid',[id])).length>0;
 return {ok:false,code:exists?'proposal_decided':'proposal_not_found'};
}
