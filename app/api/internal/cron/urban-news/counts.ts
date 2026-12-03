import type {NewsJobResult} from '@/lib/shared/urban-news';

/**
 * Count-only summary of one scheduled Urban News pass, printed by the
 * urban-news-publisher GitHub Actions workflow. Never carries story text,
 * source URLs, provider output or error details beyond a short code.
 *
 * intake         feed headlines the news engine read this tick
 * deduped        distinct story clusters left after de-duplication
 * corroborated   clusters with at least two agreeing independent outlets
 * drafted        AI drafts + fact briefs (engine) + private drafting lane drafts
 * readyForReview drafts the engine saved for a host to approve
 * published      stories the existing Release 2 policy published (policy.ts)
 * held           clusters held for a host (sensitive, deaths, policy refusals)
 * breaking       clusters that scored as breaking news this tick
 * proposals      new breaking proposals filed for a host (nothing public until a host approves)
 */
export type PublisherCounts={intake:number;deduped:number;corroborated:number;drafted:number;readyForReview:number;published:number;held:number;breaking:number;proposals:number;failed:number;released:number;discovered:number};

const ENGINE_FIELDS=['headlines','clusters','corroborated','aiDrafted','factBriefs','review','published','held','breaking','proposals','failed'] as const;
const n=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>0?Math.floor(value):0;

export function publisherCounts(result:NewsJobResult&{engine?:unknown}):PublisherCounts{
 const engine=result.engine&&typeof result.engine==='object'?result.engine as Record<string,unknown>:{};
 const e=Object.fromEntries(ENGINE_FIELDS.map(key=>[key,n(engine[key])])) as Record<typeof ENGINE_FIELDS[number],number>;
 return {
  intake:e.headlines,
  deduped:e.clusters,
  corroborated:e.corroborated,
  drafted:e.aiDrafted+e.factBriefs+n(result.drafted),
  readyForReview:e.review,
  published:e.published+n(result.automaticPublished),
  held:e.held,
  breaking:e.breaking,
  proposals:e.proposals,
  failed:e.failed,
  released:n(result.released),
  discovered:n(result.added),
 };
}

/** Constant-time secret check, shared by every internal cron route (lib/server/cron-auth.ts). */
export {cronSecretMatches} from '@/lib/server/cron-auth';

export type PublisherRequest={job:'publisher'};
/**
 * Strict body schema. An empty body (legacy callers: the Worker scheduled
 * handler) and {job:'publisher'} run the same single pass. Unknown fields, any
 * other job value, non-JSON and bodies over 256 bytes are rejected.
 */
export function parsePublisherRequest(raw:string):PublisherRequest|null{
 if(raw.length>256)return null;
 if(!raw.trim())return {job:'publisher'};
 let value:unknown;try{value=JSON.parse(raw)}catch{return null}
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 if(Object.keys(value).some(key=>key!=='job'))return null;
 return (value as {job?:unknown}).job==='publisher'?{job:'publisher'}:null;
}
