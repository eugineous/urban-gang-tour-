import {q,qSchema} from '@/lib/server/db';
import {invalidate} from '@/lib/server/microcache';
import {URBAN_NEWS_PUBLIC_PREDICATE} from '@/lib/server/editorial-publication';
import {canonicalNewsUrl} from '@/lib/server/urban-news-policy';
import {ensureUrbanNewsSchema} from '@/lib/server/urban-news-store';
import {storyContextOf,validSourceImage,type NewsSourceImage,type UrbanNewsItem} from '@/lib/shared/urban-news';
import {BYLINES,editionFor} from './editions';
import {normalizeNewsUrl,sourceEventKeys} from './event-keys';
import type {EngineImage} from './images';

/** Engine bookkeeping. Story content stays in the existing candidate/revision/posts tables. */
export const ENGINE_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS urban_news_engine_settings(id BOOLEAN PRIMARY KEY DEFAULT true CHECK(id),value JSONB NOT NULL,
  revision BIGINT NOT NULL DEFAULT 1 CHECK(revision>0),updated_by TEXT NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 `CREATE TABLE IF NOT EXISTS urban_news_engine_sources(source_url TEXT PRIMARY KEY,cluster_key TEXT NOT NULL,candidate_id UUID,
  outcome TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 `CREATE INDEX IF NOT EXISTS urban_news_engine_sources_cluster ON urban_news_engine_sources(cluster_key)`,
 `CREATE TABLE IF NOT EXISTS urban_news_engine_publications(candidate_id UUID PRIMARY KEY,cluster_key TEXT NOT NULL UNIQUE,
  publication_day DATE NOT NULL,method TEXT NOT NULL CHECK(method IN ('fact_brief','ai_draft')),provider TEXT,
  breaking_until TIMESTAMPTZ,breaking_reason TEXT,headline TEXT NOT NULL,slug TEXT NOT NULL,edition TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 `CREATE INDEX IF NOT EXISTS urban_news_engine_breaking ON urban_news_engine_publications(breaking_until DESC)`,
 `ALTER TABLE urban_news_engine_publications ADD COLUMN IF NOT EXISTS subject TEXT`,
 // Group C: normalized URL (no www., bbc.co.uk = bbc.com, no tracking) so a re-linked report is still claimed.
 `ALTER TABLE urban_news_engine_sources ADD COLUMN IF NOT EXISTS normalized_url TEXT`,
 `CREATE INDEX IF NOT EXISTS urban_news_engine_sources_normalized ON urban_news_engine_sources(normalized_url)`,
 // The C1 event key each engine story was published under (a follow-up updates the same row's story).
 `ALTER TABLE urban_news_engine_publications ADD COLUMN IF NOT EXISTS event_key TEXT`,
];
let ready:Promise<void>|null=null;
export function ensureEngineSchema():Promise<void>{
 return ready??=(async()=>{await ensureUrbanNewsSchema();await qSchema(ENGINE_SCHEMA)})().catch(error=>{ready=null;throw error});
}

export type EngineSettings={enabled:boolean;factBriefs:boolean;aiDrafts:boolean;dailyStoryLimit:number;perRunLimit:number};
/** The no-AI fact-brief path is on by default (owner decision). */
export const DEFAULT_ENGINE_SETTINGS:EngineSettings={enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2};
export function parseEngineSettings(value:unknown):EngineSettings{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid_news_engine_settings');
 const v=value as Record<string,unknown>;
 if(Object.keys(v).some(key=>!Object.hasOwn(DEFAULT_ENGINE_SETTINGS,key)))throw Error('invalid_news_engine_settings');
 const merged={...DEFAULT_ENGINE_SETTINGS,...v} as EngineSettings;
 if(typeof merged.enabled!=='boolean'||typeof merged.factBriefs!=='boolean'||typeof merged.aiDrafts!=='boolean'
  ||!Number.isInteger(merged.dailyStoryLimit)||merged.dailyStoryLimit<1||merged.dailyStoryLimit>60
  ||!Number.isInteger(merged.perRunLimit)||merged.perRunLimit<1||merged.perRunLimit>4)throw Error('invalid_news_engine_settings');
 return merged;
}
export async function getEngineSettings():Promise<{settings:EngineSettings;revision:number}>{
 await ensureEngineSchema();
 const row=(await q<{value:unknown;revision:string}>('SELECT value,revision FROM urban_news_engine_settings WHERE id=true'))[0];
 return row?{settings:parseEngineSettings(typeof row.value==='string'?JSON.parse(row.value):row.value),revision:Number(row.revision)}:{settings:{...DEFAULT_ENGINE_SETTINGS},revision:0};
}
export async function saveEngineSettings(value:unknown,actor:string,expectedRevision:number):Promise<{settings:EngineSettings;revision:number}>{
 const settings=parseEngineSettings(value);
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||typeof actor!=='string'||!actor.trim()||actor.length>200)throw Error('invalid_news_engine_settings');
 await ensureEngineSchema();
 const rows=expectedRevision===0
  ?await q<{revision:string}>('INSERT INTO urban_news_engine_settings(id,value,updated_by) VALUES(true,$1::jsonb,$2) ON CONFLICT DO NOTHING RETURNING revision',[JSON.stringify(settings),actor])
  :await q<{revision:string}>('UPDATE urban_news_engine_settings SET value=$1::jsonb,updated_by=$2,updated_at=now(),revision=revision+1 WHERE id=true AND revision=$3 RETURNING revision',[JSON.stringify(settings),actor,expectedRevision]);
 if(!rows[0])throw Error('news_config_changed');
 return {settings,revision:Number(rows[0].revision)};
}

/**
 * C2: event key -> brief href for every brief we carry (latest, archive and
 * bundled). Loaded lazily so the engine keeps working before the brief lane
 * ships it; an empty map means "no brief known".
 */
export async function briefEventKeys():Promise<Map<string,string>>{
 const briefs=await import('@/lib/server/urban-news-briefs').catch(()=>null) as {getBriefEventKeys?:()=>Promise<Map<string,string>>}|null;
 const keys=briefs?.getBriefEventKeys?await briefs.getBriefEventKeys().catch(()=>null):null;
 return keys instanceof Map?keys:new Map();
}

/**
 * Source URLs the engine, the desk or a brief has already turned into a story.
 * Matches the exact URL, the normalized URL (no `www.`, `bbc.co.uk` = `bbc.com`,
 * no tracking parameters) and the URLs and Apple ids our briefs cite (C2).
 */
export async function claimedSourceUrls(urls:string[]):Promise<Set<string>>{
 if(!urls.length)return new Set();
 await ensureEngineSchema();
 const normalized=urls.map(url=>normalizeNewsUrl(url)??url);
 const rows=await q<{url:string;normalized:string|null}>(`SELECT source_url AS url,normalized_url AS normalized FROM urban_news_engine_sources WHERE source_url=ANY($1::text[]) OR normalized_url=ANY($2::text[])
  UNION SELECT canonical_url AS url,NULL AS normalized FROM urban_news_candidates WHERE canonical_url=ANY($1::text[]) AND (stage<>'discovered' OR live_revision IS NOT NULL)`,[urls,normalized]);
 const raw=new Set(rows.map(row=>row.url)),seen=new Set([...rows.map(row=>row.normalized),...rows.map(row=>normalizeNewsUrl(row.url))].filter((value):value is string=>!!value));
 const briefs=await briefEventKeys();
 return new Set(urls.filter((url,index)=>raw.has(url)||seen.has(normalized[index])||sourceEventKeys([url]).some(key=>briefs.has(key))));
}
export async function claimClusterSources(clusterKey:string,urls:string[],candidateId:string|null,outcome:string):Promise<void>{
 await ensureEngineSchema();
 await q(`INSERT INTO urban_news_engine_sources(source_url,cluster_key,candidate_id,outcome,normalized_url) SELECT url,$2,$3::uuid,$4,normalized FROM unnest($1::text[],$5::text[]) AS src(url,normalized)
  ON CONFLICT(source_url) DO UPDATE SET outcome=excluded.outcome,candidate_id=COALESCE(excluded.candidate_id,urban_news_engine_sources.candidate_id),normalized_url=excluded.normalized_url
  WHERE urban_news_engine_sources.cluster_key=excluded.cluster_key`,[urls,clusterKey,candidateId,outcome.slice(0,60),urls.map(url=>normalizeNewsUrl(url)??url)]);
}

const clock=`SELECT (now() AT TIME ZONE 'Africa/Nairobi')::date AS day,extract(epoch FROM (now() AT TIME ZONE 'Africa/Nairobi')::time)/86400 AS fraction`;
/** Stories left today, paced across the Nairobi day so publication runs all day rather than in one burst. */
export async function remainingEngineAllowance(limit:number):Promise<number>{
 await ensureEngineSchema();
 const row=(await q<{used:string;fraction:string}>(`SELECT (SELECT count(*) FROM urban_news_engine_publications WHERE publication_day=clock.day) AS used,clock.fraction FROM (${clock}) clock`))[0];
 const used=Number(row?.used??0),fraction=Number(row?.fraction??0);
 const paced=Math.min(limit,Math.floor(fraction*limit)+2);
 return Math.max(0,paced-used);
}

function slugFor(headline:string,id:string){
 return headline.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'')+'-'+id.slice(0,8);
}
function refreshPublic(){for(const key of ['blog-published-posts','blog-published-post-summaries','blog-published-posts:urban-news','blog-published-post-summaries:urban-news','site-posts','urban-news:breaking','urban-news:breaking:render'])invalidate(key)}

/** Subjects the engine published recently, so one event is not republished from a later cluster. */
export async function recentEngineSubjects(hours=24):Promise<string[]>{
 await ensureEngineSchema();
 return (await q<{subject:string}>("SELECT subject FROM urban_news_engine_publications WHERE subject IS NOT NULL AND created_at>now()-make_interval(hours=>$1)",[hours])).map(row=>row.subject);
}

export type EnginePublication={item:UrbanNewsItem;clusterKey:string;eventKey?:string;subject?:string;method:'fact_brief'|'ai_draft';provider?:string|null;image:EngineImage|null;/** Used only when there is no library image. */sourceImage?:NewsSourceImage|null;breaking:{expiresAt:string;reason:string}|null;lease:string;dailyLimit:number};

/** The public snapshot (`urban_news_public`) of an engine story revision, including the C3 context. */
function engineSnapshot(item:UrbanNewsItem,image:EngineImage|null,byline:{name:string;href:string}){
 const draft=item.draft;
 return {revision:item.revision,approvedRevision:item.revision,hash:item.draftHash,approvedHash:item.draftHash,live:true,
  sources:draft.evidence.map(source=>({id:source.id,url:canonicalNewsUrl(source.url),title:source.title,publisher:source.publisher,publishedAt:source.publishedAt})),
  verification:draft.verification,country:draft.country,edition:editionFor(draft.country),correction:null,author:byline.name,authorHref:byline.href,disclosure:draft.disclosure,
  imageAlt:image?.alt??'',imageRights:image?'licensed':'none',...(image?{imageCredit:{credit:image.credit,license:image.license,licenseLabel:image.licenseLabel,source:image.source}}:{}),
  ...storyContextOf(draft)};
}

/**
 * Automatic publication of one corroborated cluster story. The insert is fenced
 * by the scheduler lease, the exact private revision and hash, and the daily cap,
 * in one statement. Returns the public slug, or null when any fence fails.
 */
export async function publishEngineStory(input:EnginePublication):Promise<string|null>{
 const {item,image}=input,draft=item.draft;
 await ensureEngineSchema();
 const slug=item.slug||slugFor(draft.headline,item.id);
 const edition=editionFor(draft.country);
 const byline=Object.values(BYLINES).find(value=>value.name===draft.author);
 if(!byline)return null;
 const snapshot={...engineSnapshot(item,image,byline),...(!image&&input.sourceImage&&validSourceImage(input.sourceImage)?{sourceImage:input.sourceImage}:{}),
  publicationMethod:'automatic_cluster',...(input.breaking?{breaking:{active:true,expiresAt:input.breaking.expiresAt,reason:input.breaking.reason}}:{})};
 const rows=await q<{slug:string}>(`WITH allowance AS MATERIALIZED (
  SELECT clock.day FROM (${clock}) clock JOIN urban_news_provider_lease lease ON lease.id AND lease.token=$1 AND lease.expires_at>clock_timestamp()
  WHERE (SELECT count(*) FROM urban_news_engine_publications WHERE publication_day=clock.day)<$2 FOR SHARE OF lease
 ), eligible AS MATERIALIZED (
  SELECT c.id FROM urban_news_candidates c WHERE c.id=$3 AND c.revision=$4 AND c.draft_hash=$5 AND c.live_revision IS NULL
   AND c.published_at IS NULL AND c.stage='draft' AND EXISTS(SELECT 1 FROM allowance) FOR UPDATE
 ), reserved AS (
  INSERT INTO urban_news_engine_publications(candidate_id,cluster_key,publication_day,method,provider,breaking_until,breaking_reason,headline,slug,edition,subject,event_key)
  SELECT eligible.id,$6,(SELECT day FROM allowance),$7,$8,$9::timestamptz,$10,$11,$12,$13,$16,$17 FROM eligible ON CONFLICT DO NOTHING RETURNING candidate_id
 ), projection AS (
  INSERT INTO posts(slug,headline,section,image,dek,body,published,date,editorial_status,editorial_managed,social_automation_enabled,urban_news_id,urban_news_revision,urban_news_hash,urban_news_public,updated_at)
  SELECT $12,c.draft->>'headline',c.draft->>'category',$14,c.draft->>'dek',c.draft->'body',true,(now() AT TIME ZONE 'Africa/Nairobi')::date,'live',false,false,
   c.id,c.revision,c.draft_hash,$15::jsonb||jsonb_build_object('scheduledAt',now(),'publishedAt',now(),'modifiedAt',now()),now()
  FROM urban_news_candidates c JOIN reserved ON reserved.candidate_id=c.id ON CONFLICT(slug) DO NOTHING RETURNING urban_news_id
 ), saved AS (
  UPDATE urban_news_candidates SET stage='live',live_revision=revision,slug=$12,published_at=now(),discovery_slot=NULL,
   approval=jsonb_build_object('method','automatic_cluster','actor','scheduler:news-engine','revision',revision,'hash',draft_hash,'clusterKey',$6::text),updated_at=clock_timestamp()
  WHERE id IN(SELECT urban_news_id FROM projection) RETURNING id,revision
 ) INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail)
  SELECT id,'scheduler:news-engine','automatic_cluster_publication',revision,jsonb_build_object('hash',$5::text,'clusterKey',$6::text,'method',$7::text,'provider',$8::text,'breaking',$9::text,'sources',jsonb_array_length($15::jsonb->'sources'))
  FROM saved RETURNING candidate_id`,
  [input.lease,input.dailyLimit,item.id,item.revision,item.draftHash,input.clusterKey,input.method,input.provider??null,input.breaking?.expiresAt??null,input.breaking?.reason??null,draft.headline.slice(0,300),slug,edition,image?.path??'',JSON.stringify(snapshot),input.subject?.slice(0,200)??null,input.eventKey?.slice(0,400)??null]);
 if(!rows.length)return null;
 refreshPublic();
 return slug;
}

export type EngineUpdate={item:UrbanNewsItem;clusterKey:string;image:EngineImage|null;lease:string};
/**
 * Follow-up on a live engine story: the new private revision (already saved
 * with the extra evidence) replaces the public one under the SAME slug, with
 * `approvedRevision`/`approvedHash` set exactly as publication sets them and a
 * bumped `modifiedAt`. `publishedAt` never changes. Fenced by the scheduler
 * lease and the exact revision and hash. Returns the slug, or null when a fence fails.
 */
export async function updateEngineStory(input:EngineUpdate):Promise<string|null>{
 const {item,image}=input,draft=item.draft;
 if(!item.slug||item.liveRevision===null)return null;
 const byline=Object.values(BYLINES).find(value=>value.name===draft.author);
 if(!byline)return null;
 await ensureEngineSchema();
 const snapshot=engineSnapshot(item,image,byline);
 const rows=await q<{candidate_id:string}>(`WITH fence AS MATERIALIZED (
  SELECT 1 FROM urban_news_provider_lease lease WHERE lease.id AND lease.token=$1 AND lease.expires_at>clock_timestamp() FOR SHARE
 ), eligible AS MATERIALIZED (
  SELECT c.id FROM urban_news_candidates c WHERE c.id=$2 AND c.revision=$3 AND c.draft_hash=$4 AND c.live_revision IS NOT NULL AND c.slug=$5
   AND c.stage IN ('draft','live') AND EXISTS(SELECT 1 FROM fence) FOR UPDATE
 ), projection AS (
  UPDATE posts SET headline=c.draft->>'headline',section=c.draft->>'category',image=$6,dek=c.draft->>'dek',body=c.draft->'body',
   urban_news_revision=c.revision,urban_news_hash=c.draft_hash,urban_news_public=posts.urban_news_public||$7::jsonb||jsonb_build_object('modifiedAt',now()),updated_at=now()
  FROM urban_news_candidates c JOIN eligible ON eligible.id=c.id
  WHERE posts.urban_news_id=c.id AND posts.slug=$5 AND posts.published AND posts.urban_news_public->>'live'='true' RETURNING posts.urban_news_id
 ), saved AS (
  UPDATE urban_news_candidates SET stage='live',live_revision=revision,updated_at=clock_timestamp(),
   approval=jsonb_build_object('method','automatic_cluster_update','actor','scheduler:news-engine','revision',revision,'hash',draft_hash,'clusterKey',$8::text)
  WHERE id IN(SELECT urban_news_id FROM projection) RETURNING id,revision
 ) INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail)
  SELECT id,'scheduler:news-engine','automatic_cluster_update',revision,jsonb_build_object('hash',$4::text,'clusterKey',$8::text,'sources',jsonb_array_length($7::jsonb->'sources'))
  FROM saved RETURNING candidate_id`,
  [input.lease,item.id,item.revision,item.draftHash,item.slug,image?.path??'',JSON.stringify(snapshot),input.clusterKey]);
 if(!rows.length)return null;
 refreshPublic();
 return item.slug;
}

/** Engine story behind a post slug (for follow-ups found through urban_news_events). */
export async function engineStoryBySlug(slug:string):Promise<{candidateId:string;method:'fact_brief'|'ai_draft';clusterKey:string;updatedAt:string}|null>{
 if(typeof slug!=='string'||!/^[a-z0-9][a-z0-9-]{0,200}$/.test(slug))return null;
 await ensureEngineSchema();
 const row=(await q<{candidate_id:string;method:'fact_brief'|'ai_draft';cluster_key:string;updated_at:string|Date}>(`SELECT p.candidate_id,p.method,p.cluster_key,c.updated_at
  FROM urban_news_engine_publications p JOIN urban_news_candidates c ON c.id=p.candidate_id WHERE p.slug=$1 LIMIT 1`,[slug]))[0];
 return row?{candidateId:row.candidate_id,method:row.method,clusterKey:row.cluster_key,updatedAt:new Date(row.updated_at).toISOString()}:null;
}

/** Our own recent public stories about a subject, newest first (for relatedSlugs). Headlines and slugs only. */
export async function relatedEngineSlugs(subject:string,exclude:string|null=null,limit=4):Promise<{slug:string;headline:string}[]>{
 if(typeof subject!=='string'||subject.trim().length<4)return [];
 await ensureEngineSchema();
 const pattern='%'+subject.trim().replace(/[\\%_]/g,match=>'\\'+match).slice(0,120)+'%';
 return q<{slug:string;headline:string}>(`SELECT slug,headline FROM posts WHERE ${URBAN_NEWS_PUBLIC_PREDICATE} AND headline ILIKE $1 AND ($2::text IS NULL OR slug<>$2)
  ORDER BY (urban_news_public->>'publishedAt')::timestamptz DESC LIMIT $3`,[pattern,exclude,Math.max(1,Math.min(8,limit))]);
}

/** The CMS breaking flag read by /api/site-data/breaking (app/api/site-data/breaking/flag.ts). */
export const BREAKING_SETTING_KEY='urban-news:breaking';
/**
 * Raise the red banner for an engine story. An owner-set flag that is still live
 * is never replaced; only an expired, inactive or engine-raised flag is.
 * @deprecated Release 5: the engine no longer calls this. The public banner
 * needs an approving host user id - use approveBreakingProposal (./breaking.ts).
 */
export async function raiseEngineBreakingFlag(input:{candidateId:string;headline:string;slug:string;expiresAt:string}):Promise<boolean>{
 const value={id:'engine-'+input.candidateId.replace(/[^a-f0-9]/gi,'').slice(0,24),headline:input.headline.slice(0,180),url:'/news/'+input.slug,expiresAt:input.expiresAt,startsAt:new Date().toISOString(),active:true,source:'news-engine'};
 const rows=await q(`INSERT INTO settings(key,value,updated_at) VALUES($1,$2::jsonb,now()) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()
  WHERE settings.value->>'source'='news-engine' OR settings.value->>'active'='false' OR NOT (settings.value ? 'expiresAt')
  OR CASE WHEN settings.value->>'expiresAt' ~ '^\\d{4}-\\d{2}-\\d{2}T' THEN (settings.value->>'expiresAt')::timestamptz<=now() ELSE true END RETURNING key`,[BREAKING_SETTING_KEY,JSON.stringify(value)]);
 if(rows.length){invalidate('urban-news:breaking');invalidate('urban-news:breaking:render')}
 return rows.length>0;
}

export type ActiveBreaking={headline:string;slug:string;href:string;edition:string;expiresAt:string;publishedAt:string};
/**
 * The newest live engine story still inside its 4-hour breaking window, for the
 * red banner. Expired or withdrawn stories never qualify.
 */
export async function getActiveBreaking():Promise<ActiveBreaking|null>{
 await ensureEngineSchema();
 const row=(await q<{headline:string;slug:string;edition:string;expires_at:string;created_at:string}>(`SELECT p.headline,p.slug,p.edition,p.breaking_until AS expires_at,p.created_at
  FROM urban_news_engine_publications p JOIN posts ON posts.urban_news_id=p.candidate_id AND posts.published AND posts.urban_news_public->>'live'='true'
  JOIN urban_news_candidates c ON c.id=p.candidate_id AND c.stage='live'
  WHERE p.breaking_until>now() ORDER BY p.created_at DESC LIMIT 1`))[0];
 return row?{headline:row.headline,slug:row.slug,href:'/news/'+row.slug,edition:row.edition,expiresAt:new Date(row.expires_at).toISOString(),publishedAt:new Date(row.created_at).toISOString()}:null;
}
