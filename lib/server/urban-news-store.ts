import {deskForNewsLead} from '@/lib/shared/urban-news-intake';
import {createHash,randomUUID} from 'node:crypto';
import {NEWS_MARKETS} from '@/lib/shared/news-preferences';
import {marketChartUrl,fetchAutomaticChartRows} from './urban-news-market-sources';
import {q,qSchema,hasDb} from './db';
import {ensureEditorialSchema} from './editorial-schema';
import {invalidate} from './microcache';
import {URBAN_NEWS_PUBLIC_PREDICATE} from './editorial-publication';
import {canonicalNewsUrl,isNewsInstant,urbanNewsDraftHash,validateUrbanNewsDraft,validateNewsPublication} from './urban-news-policy';
import {getBriefEventKeys} from './urban-news-briefs';
import {claimEvent,findEvent,touchEvent} from './news-events';
import {chartSourceTitle,CHART_DAILY_STORY_CAP,CHART_DAILY_UPDATE_CAP,CHART_DISCLOSURE,albumEventKey,chartEntries,chartEventKey,chartStoryDraft,chartUpdateLine,creditedArtists,decideChartAction,detectChartChanges,dueChartMarkets,ensureChartStateSchema,groupChartTriggers,humanDate,loadChartState,marketPlace,nextChartState,otherMarketPositions,chartBlock,doneKey,parseChartTitle,possessive,saveChartState,touchChartSnapshot,updatedChartDraft,whyItMatters,type ChartAction,type ChartDecisionContext,type ChartEntry,type ChartStateRow,type ChartStoryRef,type ChartTrigger,type MarketPositions} from './urban-news-chart-state';
import {NEWS_CATEGORIES,storyContextOf,type DiscoveredNews,type UrbanNewsDraft,type UrbanNewsItem,type UrbanNewsOverview,type NewsPublication,type NewsStage,type PublicNewsSource,type NewsCategory} from '@/lib/shared/urban-news';

export const URBAN_NEWS_SCHEMA=`
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS urban_news_id UUID;
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS urban_news_revision INTEGER;
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS urban_news_hash TEXT;
 ALTER TABLE posts ADD COLUMN IF NOT EXISTS urban_news_public JSONB;
 CREATE UNIQUE INDEX IF NOT EXISTS posts_urban_news_identity ON posts(urban_news_id) WHERE urban_news_id IS NOT NULL;
 CREATE TABLE IF NOT EXISTS urban_news_candidates (
  id UUID PRIMARY KEY,canonical_url TEXT NOT NULL UNIQUE,request_key TEXT NOT NULL UNIQUE,
  source JSONB NOT NULL,revision INTEGER NOT NULL DEFAULT 1,live_revision INTEGER,
  stage TEXT NOT NULL DEFAULT 'discovered' CHECK(stage IN ('discovered','draft','review','approved','live','held','retracted','archived')),
  draft JSONB NOT NULL,draft_hash TEXT NOT NULL,slug TEXT UNIQUE,approval JSONB,
  discovery_slot SMALLINT CHECK(discovery_slot BETWEEN 1 AND 500),
  published_at TIMESTAMPTZ,correction_note TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
 );
 CREATE UNIQUE INDEX IF NOT EXISTS urban_news_discovery_slot ON urban_news_candidates(discovery_slot) WHERE stage='discovered';
 CREATE INDEX IF NOT EXISTS urban_news_inbox ON urban_news_candidates(updated_at DESC,id DESC);
 CREATE TABLE IF NOT EXISTS urban_news_revisions (
  candidate_id UUID NOT NULL REFERENCES urban_news_candidates(id),revision INTEGER NOT NULL,
  draft JSONB NOT NULL,draft_hash TEXT NOT NULL,actor TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(candidate_id,revision)
 );
 CREATE TABLE IF NOT EXISTS urban_news_evidence (
  candidate_id UUID NOT NULL,revision INTEGER NOT NULL,evidence_id TEXT NOT NULL,record JSONB NOT NULL,
  PRIMARY KEY(candidate_id,revision,evidence_id),FOREIGN KEY(candidate_id,revision) REFERENCES urban_news_revisions(candidate_id,revision)
 );
 CREATE TABLE IF NOT EXISTS urban_news_chart_publications (
  candidate_id UUID PRIMARY KEY REFERENCES urban_news_candidates(id),market_track TEXT NOT NULL UNIQUE,
  publication_day DATE NOT NULL,ordinal SMALLINT NOT NULL CHECK(ordinal BETWEEN 1 AND 15),
  tick BIGINT NOT NULL UNIQUE,UNIQUE(publication_day,ordinal)
 );
 CREATE TABLE IF NOT EXISTS urban_news_audit (
  id BIGSERIAL PRIMARY KEY,candidate_id UUID NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,revision INTEGER NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,created_at TIMESTAMPTZ NOT NULL DEFAULT now()
 );
 CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value JSONB NOT NULL,updated_at TIMESTAMPTZ DEFAULT now());
`;
let ready:Promise<void>|null=null;
export async function ensureUrbanNewsSchema():Promise<void>{
 if(!hasDb())throw Error('db_not_configured');
 if(!ready)ready=(async()=>{await ensureEditorialSchema();await qSchema(URBAN_NEWS_SCHEMA)})().catch(error=>{ready=null;throw error});
 return ready;
}
type Row={id:string;revision:number|string;live_revision:number|string|null;stage:NewsStage;draft:UrbanNewsDraft;draft_hash:string;slug:string|null;published_at:string|null;correction_note:string|null;created_at:string;updated_at:string;breaking_cleared?:boolean};
const fields='id,revision,live_revision,stage,draft,draft_hash,slug,published_at,correction_note,created_at,updated_at';
const item=(row:Row):UrbanNewsItem=>({id:row.id,revision:Number(row.revision),liveRevision:row.live_revision===null?null:Number(row.live_revision),stage:row.stage,draft:row.draft,draftHash:row.draft_hash,slug:row.slug,publishedAt:row.published_at?new Date(row.published_at).toISOString():null,correctionNote:row.correction_note,createdAt:new Date(row.created_at).toISOString(),updatedAt:new Date(row.updated_at).toISOString()});
const isId=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
function identity(id:string,revision?:number){if(!isId(id)||revision!==undefined&&(!Number.isSafeInteger(revision)||revision<1||revision>1000000000))throw Error('invalid_news_revision')}
function actorId(actor:string){if(typeof actor!=='string'||!actor.trim()||actor.length>300)throw Error('invalid_news_actor')}
/** The settings key of the one site-wide breaking flag (see app/api/site-data/breaking/flag.ts). */
const BREAKING_KEY='urban-news:breaking';
function refreshBreaking(){invalidate(BREAKING_KEY);invalidate(BREAKING_KEY+':render')}
function refreshPublic(){for(const key of ['blog-published-posts','blog-published-post-summaries','blog-published-posts:urban-news','blog-published-post-summaries:urban-news','site-posts'])invalidate(key)}
async function resultOrConflict(rows:Row[],id:string):Promise<UrbanNewsItem>{if(rows[0])return item(rows[0]);if(!await getUrbanNewsItem(id))throw Error('news_not_found');throw Error('news_conflict')}

export async function getUrbanNewsItem(id:string):Promise<UrbanNewsItem|null>{
 identity(id);await ensureUrbanNewsSchema();const rows=await q<Row>(`SELECT ${fields} FROM urban_news_candidates WHERE id=$1`,[id]);return rows[0]?item(rows[0]):null;
}
export async function getUrbanNewsOverview(cursor?:string,query?:{q?:string;stage?:NewsStage|'all';category?:NewsCategory|'all'}):Promise<UrbanNewsOverview>{
 const stages=['discovered','draft','review','approved','live','held','retracted','archived'];
 if(query&&(Object.keys(query).some(key=>!['q','stage','category'].includes(key))||query.q!==undefined&&(typeof query.q!=='string'||query.q.length>100)||query.stage!==undefined&&query.stage!=='all'&&!stages.includes(query.stage)||query.category!==undefined&&query.category!=='all'&&!NEWS_CATEGORIES.includes(query.category)))throw Error('invalid_news_query');
 const search=query?.q?.trim()||'',stage=query?.stage||'all',category=query?.category||'all';
 const filter=createHash('sha256').update(JSON.stringify([search,stage,category])).digest('hex').slice(0,16);
 let at:string|null=null,id:string|null=null;
 if(cursor!==undefined){try{if(cursor.length>300||!/^[A-Za-z0-9_-]+$/.test(cursor))throw Error();const parsed=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));if(!Array.isArray(parsed)||parsed.length!==3||parsed[2]!==filter||typeof parsed[0]!=='string'||!Number.isFinite(Date.parse(parsed[0]))||!isId(parsed[1]))throw Error();[at,id]=parsed}catch{throw Error('invalid_news_cursor')}}
 await ensureUrbanNewsSchema();
 const [rows,totals]=await Promise.all([q<Row>(`SELECT ${fields} FROM urban_news_candidates WHERE ($1::timestamptz IS NULL OR (updated_at,id)<($1::timestamptz,$2::uuid)) AND ($3='' OR position(lower($3) in lower((draft->>'headline')||' '||(draft->>'dek')))>0) AND ($4='all' OR stage=$4) AND ($5='all' OR draft->>'category'=$5) ORDER BY updated_at DESC,id DESC LIMIT 51`,[at,id,search,stage,category]),q<{stage:NewsStage;count:string}>(`SELECT stage,count(*)::text AS count FROM urban_news_candidates GROUP BY stage`)]);
 const visible=rows.slice(0,50),last=visible.at(-1),counts:Record<NewsStage,number>={discovered:0,draft:0,review:0,approved:0,live:0,held:0,retracted:0,archived:0};for(const row of totals)counts[row.stage]=Number(row.count);
 return {items:visible.map(item),counts,nextCursor:rows.length>50&&last?Buffer.from(JSON.stringify([last.updated_at,last.id,filter])).toString('base64url'):null};
}
function discovered(value:DiscoveredNews):DiscoveredNews{
 if(!value||typeof value!=='object'||Object.keys(value).some(key=>!['url','title','publisher','country','language','observedAt','publishedAt','provider'].includes(key))||value.publishedAt!==undefined&&(typeof value.publishedAt!=='string'||!isNewsInstant(value.publishedAt)||Date.parse(value.publishedAt)>Date.now()+60000)||typeof value.title!=='string'||!value.title.trim()||value.title.length>500||typeof value.publisher!=='string'||!value.publisher.trim()||value.publisher.length>300||typeof value.country!=='string'||value.country.length>80||typeof value.language!=='string'||value.language.length>30||typeof value.observedAt!=='string'||!Number.isFinite(Date.parse(value.observedAt))||Date.parse(value.observedAt)>Date.now()+60000||!['gdelt','manual','apple_chart','market_chart','publisher_feed'].includes(value.provider))throw Error('invalid_news_candidate');
 return {...value,url:canonicalNewsUrl(value.url)};
}
function initialDraft(source:DiscoveredNews):UrbanNewsDraft{return {headline:source.title,dek:'',body:[],category:deskForNewsLead(source)??'celebrity',country:NEWS_MARKETS.find(m=>m.code===source.country||m.name===source.country)?.code??(/^[A-Z]{2}$/.test(source.country)?source.country:'Global'),verification:'developing',subjectKind:'unknown',risk:'unknown',evidence:[{id:'discovery',url:source.url,publisher:source.publisher,title:source.title,observedAt:source.observedAt,publishedAt:source.publishedAt??null,excerpt:'',rights:'unknown',role:'report',independenceKey:new URL(source.url).hostname,checked:false}],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Urban News',disclosure:''}}

/** Automatic chart briefs run only for markets with an Urban News edition desk (see the outlets in urban-news-briefs), never US/UK/SE/NL/KZ/IN. */
export const AUTOMATIC_CHART_MARKETS=['KE','UG','TZ','SO','NG'] as const;
export {marketPlace};
/** Artist, track and position from the title chartRows() builds from Apple's own feed row. */
export const chartTrack=parseChartTitle;
const songKey=(title:string)=>{const song=chartTrack(title);return song?(song.artist+'’s “'+song.track+'”').toLowerCase():null};

export function discoveryDraft(source:DiscoveredNews,leader?:DiscoveredNews):UrbanNewsDraft{
 const draft=initialDraft(source);
 if(source.provider==='apple_chart'||source.provider==='market_chart'){
  draft.category='music';draft.country=source.country;draft.subjectKind='organization';draft.verification='attributed';draft.risk='routine';
  const date=humanDate(source.observedAt);
  const place=marketPlace(source.country);
  const song=chartTrack(source.title),top=leader&&leader.url!==source.url?chartTrack(leader.title):null;
  if(song){
   const named=possessive(song.artist)+' “'+song.track+'”';
   draft.dek=named+' is No. '+song.position+' on Apple Music’s most-played songs chart in '+place+' for '+date+'.';
   draft.body=[named+' sits at No. '+song.position+' in Apple’s '+date+' update of the most-played songs in '+place+'.'+
    (song.position===1?' It is the most-played song on Apple Music there.':top&&top.position===1?' The chart is led by '+possessive(top.artist)+' “'+top.track+'”.':''),
    'The ranking counts plays on Apple Music in '+place+' only. It does not measure radio, sales or other streaming services.'];
  }else{
   draft.dek=source.title+' in Apple’s '+date+' update.';
   draft.body=[source.title+' in Apple’s '+date+' update. The ranking covers listening on Apple Music in '+place+'.'];
  }
  draft.claims=[{text:source.title+' on '+date+'.',evidenceIds:['discovery']}];
  draft.disclosure=CHART_DISCLOSURE;
  draft.evidence[0]={...draft.evidence[0],url:marketChartUrl(source.country),role:'primary',rights:'public_facts',checked:true,excerpt:source.title+' in the chart snapshot dated '+date+'.',independenceKey:'music.apple.com'};
 }
 return draft;
}

async function createCandidate(input:DiscoveredNews,actor:string,requestId:string,leader?:DiscoveredNews,prepared?:UrbanNewsDraft):Promise<{item:UrbanNewsItem;added:boolean}>{
 const source=discovered(input);actorId(actor);if(typeof requestId!=='string'||!requestId.trim()||requestId.length>200)throw Error('invalid_news_request');await ensureUrbanNewsSchema();
 const id=randomUUID(),draft=prepared??discoveryDraft(source,leader);
 const hash=urbanNewsDraftHash(draft),requestKey=createHash('sha256').update(actor+'\0'+requestId).digest('hex');
 for(let attempt=0;attempt<5;attempt++){
  const rows=await q<Row>(`WITH saved AS (
   INSERT INTO urban_news_candidates(id,canonical_url,request_key,source,draft,draft_hash,discovery_slot)
   SELECT $1::uuid,$2,$3,$4::jsonb,$5::jsonb,$6,slot FROM generate_series(1,500) slot
   WHERE NOT EXISTS(SELECT 1 FROM urban_news_candidates WHERE stage='discovered' AND discovery_slot=slot)
   ORDER BY random() LIMIT 1 ON CONFLICT DO NOTHING RETURNING *
  ), history AS (
   INSERT INTO urban_news_revisions(candidate_id,revision,draft,draft_hash,actor) SELECT id,revision,draft,draft_hash,$7 FROM saved RETURNING candidate_id
  ), evidence AS (
   INSERT INTO urban_news_evidence(candidate_id,revision,evidence_id,record) SELECT id,revision,record->>'id',record FROM saved CROSS JOIN LATERAL jsonb_array_elements(saved.draft->'evidence') record WHERE id IN(SELECT candidate_id FROM history) RETURNING candidate_id
  ), audit AS (
   INSERT INTO urban_news_audit(candidate_id,actor,action,revision) SELECT id,$7,'discover',revision FROM saved RETURNING candidate_id
  ) SELECT ${fields} FROM saved`,[id,source.url,requestKey,JSON.stringify(source),JSON.stringify(draft),hash,actor]);
  if(rows[0])return {item:item(rows[0]),added:true};
  const existing=await q<Row&{canonical_url:string;request_key:string}>(`SELECT ${fields},canonical_url,request_key FROM urban_news_candidates WHERE canonical_url=$1 OR request_key=$2`,[source.url,requestKey]);
  const replay=existing.find(row=>row.request_key===requestKey);if(replay&&replay.canonical_url!==source.url)throw Error('news_conflict');if(existing[0])return {item:item(existing[0]),added:false};
 }
 throw Error('news_capacity_reached');
}
export async function createUrbanNewsCandidate(input:DiscoveredNews,actor:string,requestId:string):Promise<UrbanNewsItem>{return (await createCandidate(input,actor,requestId)).item}
export async function ingestUrbanNewsCandidates(items:DiscoveredNews[],runId:string):Promise<{added:number;duplicates:number;limited?:boolean}>{
 if(!Array.isArray(items)||items.length>50||typeof runId!=='string'||!runId||runId.length>150)throw Error('invalid_news_batch');
 const validated=items.map(discovered);await ensureUrbanNewsSchema();let added=0,duplicates=0;
 for(const source of validated){
  try{
   const created=await createCandidate(source,'discovery:'+runId,createHash('sha256').update(source.url).digest('hex'));
   if(created.added)added++;else duplicates++;
  }catch(error){
   if(error instanceof Error&&error.message==='news_capacity_reached'&&(added||duplicates))return {added,duplicates,limited:true};
   throw error;
  }
 }
 return {added,duplicates};
}

export async function saveUrbanNewsDraft(id:string,expectedRevision:number,value:UrbanNewsDraft,actor:string):Promise<UrbanNewsItem>{
 identity(id,expectedRevision);actorId(actor);const draft=validateUrbanNewsDraft(value),hash=urbanNewsDraftHash(draft);await ensureUrbanNewsSchema();
 const rows=await q<Row>(`WITH eligible AS MATERIALIZED (
  SELECT candidate.*,EXISTS(SELECT 1 FROM posts WHERE urban_news_id=candidate.id AND ${URBAN_NEWS_PUBLIC_PREDICATE}) AS has_live
  FROM urban_news_candidates candidate WHERE id=$1 AND revision=$2 AND stage<>'archived' FOR UPDATE
 ), saved AS (
  UPDATE urban_news_candidates candidate SET draft=$3::jsonb,draft_hash=$4,revision=candidate.revision+1,stage='draft',discovery_slot=NULL,approval=NULL,
   live_revision=CASE WHEN eligible.has_live THEN candidate.live_revision ELSE NULL END,
   published_at=CASE WHEN eligible.has_live OR candidate.published_at<=now() THEN candidate.published_at ELSE NULL END,updated_at=clock_timestamp()
  FROM eligible WHERE candidate.id=eligible.id RETURNING candidate.*
 ), projection AS (
  UPDATE posts SET published=false,social_automation_enabled=false,urban_news_public=jsonb_set(urban_news_public,'{live}','false'::jsonb),updated_at=now()
  WHERE urban_news_id IN(SELECT id FROM saved WHERE live_revision IS NULL) RETURNING urban_news_id
 ), history AS (
  INSERT INTO urban_news_revisions(candidate_id,revision,draft,draft_hash,actor) SELECT id,revision,draft,draft_hash,$5 FROM saved RETURNING candidate_id,revision
 ), evidence AS (
  INSERT INTO urban_news_evidence(candidate_id,revision,evidence_id,record)
  SELECT saved.id,saved.revision,record->>'id',record FROM saved CROSS JOIN LATERAL jsonb_array_elements(saved.draft->'evidence') record
  JOIN history ON history.candidate_id=saved.id AND history.revision=saved.revision RETURNING candidate_id
 ), audit AS (
  INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail) SELECT id,$5,'save_draft',revision,jsonb_build_object('hash',draft_hash) FROM saved RETURNING candidate_id
 ) SELECT ${fields} FROM saved`,[id,expectedRevision,JSON.stringify(draft),hash,actor]);
 if(rows[0]){refreshPublic();return item(rows[0]);}
 // Repeating an interrupted save cannot create a second revision.
 const current=await getUrbanNewsItem(id);if(current&&current.revision===expectedRevision+1&&current.draftHash===hash&&current.stage==='draft')return current;
 return resultOrConflict([],id);
}

function publicationSlug(current:UrbanNewsItem){
 return current.draft.headline.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,110).replace(/-$/,'')+'-'+current.id.slice(0,8);
}
/** New chart publications only: truncate the artist/track part, never the position and market. */
export function chartSlug(id:string,title:string,country:string):string|null{
 const song=chartTrack(title);
 if(!song||!/^[A-Z]{2}$/.test(country))return null;
 const part=(song.artist+' '+song.track).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60).replace(/-$/,'');
 return (part?part+'-':'')+'no-'+song.position+'-'+country.toLowerCase()+'-apple-music-chart-'+id.slice(0,8);
}
function publicSnapshot(draft:UrbanNewsDraft,revision:number,hash:string,note:string|null){
 const sources:PublicNewsSource[]=draft.evidence.map(source=>({id:source.id,url:canonicalNewsUrl(source.url),title:source.title,publisher:source.publisher,publishedAt:source.publishedAt}));
 return {revision,approvedRevision:revision,hash,approvedHash:hash,live:true,sources,verification:draft.verification,country:draft.country,correction:note,author:draft.author,disclosure:draft.disclosure,imageAlt:draft.imageAlt,imageRights:draft.imageRights,...storyContextOf(draft)};
}
export async function publishUrbanNews(input:NewsPublication,actor:string):Promise<UrbanNewsItem>{
 if(!input||typeof input!=='object'||Object.keys(input).some(key=>!['id','expectedRevision','expectedLiveRevision','approvedHash','scheduledAt','correctionNote','checks'].includes(key)))throw Error('invalid_news_publication');
 identity(input.id,input.expectedRevision);actorId(actor);
 if(input.expectedLiveRevision!==null&&(!Number.isSafeInteger(input.expectedLiveRevision)||input.expectedLiveRevision<1)||typeof input.approvedHash!=='string'||!/^[a-f0-9]{64}$/.test(input.approvedHash)||input.correctionNote!==undefined&&(typeof input.correctionNote!=='string'||input.correctionNote.length>2000)||input.scheduledAt!==undefined&&!isNewsInstant(input.scheduledAt))throw Error('invalid_news_publication');
 const current=await getUrbanNewsItem(input.id);if(!current)throw Error('news_not_found');
 if(current.revision!==input.expectedRevision||current.liveRevision!==input.expectedLiveRevision||current.draftHash!==input.approvedHash||current.stage==='archived')throw Error('news_conflict');
 validateNewsPublication(current.draft,input.checks);
 const correction=input.correctionNote?.trim()||null;if(current.publishedAt!==null&&Date.parse(current.publishedAt)<=Date.now()&&!correction)throw Error('news_correction_note_required');
 const slug=current.slug||publicationSlug(current);
 const snapshot=publicSnapshot(current.draft,current.revision,current.draftHash,correction);
 const rows=await q<Row>(`WITH eligible AS MATERIALIZED (
  SELECT candidate.*,EXISTS(SELECT 1 FROM posts WHERE urban_news_id=candidate.id AND ${URBAN_NEWS_PUBLIC_PREDICATE}) AS has_live
  FROM urban_news_candidates candidate WHERE id=$1 AND revision=$2 AND live_revision IS NOT DISTINCT FROM $3::int AND draft_hash=$4 AND stage<>'archived' FOR UPDATE
 ), projection AS (
  INSERT INTO posts(slug,headline,section,image,dek,body,published,date,editorial_status,editorial_managed,social_automation_enabled,urban_news_id,urban_news_revision,urban_news_hash,urban_news_public,updated_at)
  SELECT $5,draft->>'headline',draft->>'category',draft->>'image',draft->>'dek',draft->'body',true,
   (COALESCE(CASE WHEN published_at<=now() THEN published_at END,GREATEST(COALESCE($7::timestamptz,now()),now())) AT TIME ZONE 'Africa/Nairobi')::date,'live',false,false,id,revision,draft_hash,
   $6::jsonb||jsonb_build_object('scheduledAt',GREATEST(COALESCE($7::timestamptz,now()),now()),'publishedAt',COALESCE(CASE WHEN published_at<=now() THEN published_at END,GREATEST(COALESCE($7::timestamptz,now()),now())),'modifiedAt',GREATEST(COALESCE($7::timestamptz,now()),now())),now()
  FROM eligible WHERE NOT(has_live AND COALESCE($7::timestamptz>now(),false))
  ON CONFLICT(slug) DO UPDATE SET headline=excluded.headline,section=excluded.section,image=excluded.image,dek=excluded.dek,body=excluded.body,published=true,date=excluded.date,editorial_status='live',social_automation_enabled=false,
   urban_news_revision=excluded.urban_news_revision,urban_news_hash=excluded.urban_news_hash,urban_news_public=excluded.urban_news_public,updated_at=excluded.updated_at
  WHERE posts.urban_news_id=excluded.urban_news_id RETURNING urban_news_id,urban_news_public
 ), saved AS (
  UPDATE urban_news_candidates candidate SET live_revision=CASE WHEN eligible.has_live AND $7::timestamptz>now() THEN eligible.live_revision ELSE candidate.revision END,
   stage=CASE WHEN $7::timestamptz>now() THEN 'approved' ELSE 'live' END,
   slug=$5,published_at=COALESCE(CASE WHEN candidate.published_at<=now() THEN candidate.published_at END,GREATEST(COALESCE($7::timestamptz,now()),now())),
   correction_note=CASE WHEN eligible.has_live AND $7::timestamptz>now() THEN candidate.correction_note ELSE $8 END,
   approval=jsonb_build_object('actor',$9::text,'hash',$4::text,'revision',$2::int,'previousLiveRevision',$3::int,'checks',$10::jsonb,'approvedAt',now(),'scheduledAt',GREATEST(COALESCE($7::timestamptz,now()),now()),'public',$6::jsonb),discovery_slot=NULL,updated_at=clock_timestamp()
  FROM eligible WHERE candidate.id=eligible.id AND (EXISTS(SELECT 1 FROM projection WHERE urban_news_id=candidate.id) OR (eligible.has_live AND $7::timestamptz>now())) RETURNING candidate.*
 ), audit AS (
  INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail) SELECT id,$9,'approve_publication',revision,jsonb_build_object('hash',draft_hash,'previousLiveRevision',$3::int,'correction',$8::text,'checks',$10::jsonb) FROM saved RETURNING candidate_id
 ) SELECT ${fields} FROM saved`,[input.id,input.expectedRevision,input.expectedLiveRevision,input.approvedHash,slug,JSON.stringify(snapshot),input.scheduledAt||null,correction,actor,JSON.stringify(input.checks)]);
 const result=await resultOrConflict(rows,input.id);refreshPublic();return result;
}

async function withdraw(id:string,expectedRevision:number,reason:string,actor:string,stage:'held'|'retracted'):Promise<UrbanNewsItem>{
 identity(id,expectedRevision);actorId(actor);if(typeof reason!=='string'||!reason.trim()||reason.length>2000)throw Error('invalid_news_reason');await ensureUrbanNewsSchema();
 const rows=await q<Row>(`WITH eligible AS MATERIALIZED (
  SELECT candidate.*,EXISTS(SELECT 1 FROM posts WHERE urban_news_id=candidate.id AND published
   AND urban_news_public->>'live'='true' AND (urban_news_public->>'scheduledAt')::timestamptz<=now()
   AND (urban_news_public->>'publishedAt')::timestamptz<=now()) AS has_live
  FROM urban_news_candidates candidate WHERE id=$1 AND revision=$2 AND stage<>'archived' FOR UPDATE
 ), saved AS (
  UPDATE urban_news_candidates candidate SET stage=$5,revision=candidate.revision+1,
   live_revision=CASE WHEN $5='held' AND eligible.has_live THEN eligible.live_revision ELSE NULL END,
   approval=NULL,discovery_slot=NULL,published_at=CASE WHEN eligible.has_live OR candidate.published_at<=now() THEN candidate.published_at ELSE NULL END,updated_at=clock_timestamp()
  FROM eligible WHERE candidate.id=eligible.id RETURNING candidate.*
 ), projection AS (
  UPDATE posts SET published=false,social_automation_enabled=false,urban_news_public=jsonb_set(urban_news_public,'{live}','false'::jsonb),updated_at=now()
  WHERE urban_news_id IN(SELECT id FROM saved WHERE live_revision IS NULL) RETURNING urban_news_id,slug
 ), flag AS (
  UPDATE settings SET value=jsonb_set(value,'{active}','false'::jsonb),updated_at=now()
  WHERE key='${BREAKING_KEY}' AND value->>'url' IN(SELECT '/news/'||slug FROM projection) RETURNING key
 ), history AS (
  INSERT INTO urban_news_revisions(candidate_id,revision,draft,draft_hash,actor) SELECT id,revision,draft,draft_hash,$4 FROM saved RETURNING candidate_id
 ), evidence AS (
  INSERT INTO urban_news_evidence(candidate_id,revision,evidence_id,record)
  SELECT saved.id,saved.revision,record->>'id',record FROM saved CROSS JOIN LATERAL jsonb_array_elements(saved.draft->'evidence') record
  WHERE saved.id IN(SELECT candidate_id FROM history) RETURNING candidate_id
 ), audit AS (
  INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail) SELECT id,$4,$5,revision,jsonb_build_object('reason',$3::text) FROM saved RETURNING candidate_id
 ) SELECT ${fields},EXISTS(SELECT 1 FROM flag) AS breaking_cleared FROM saved`,[id,expectedRevision,reason.trim(),actor,stage]);
 const result=await resultOrConflict(rows,id);refreshPublic();if(rows[0]?.breaking_cleared)refreshBreaking();return result;
}
/** Owner control: take the site-wide breaking banner down, whoever raised it. */
export async function clearUrbanNewsBreaking(actor:string):Promise<{cleared:boolean}>{
 actorId(actor);if(!hasDb())throw Error('db_not_configured');
 const rows=await q<{id:number}>(`WITH cleared AS (
  UPDATE settings SET value=jsonb_set(value,'{active}','false'::jsonb),updated_at=now()
  WHERE key='${BREAKING_KEY}' AND value->>'active' IS DISTINCT FROM 'false' RETURNING value
 ) INSERT INTO audit_log(actor,action,detail) SELECT $1,'urbanNews.breaking.clear',jsonb_build_object('id',value->>'id','url',value->>'url','source',value->>'source') FROM cleared RETURNING id`,[actor]);
 // There is one site-wide banner: once it is down, no engine story is still "breaking". End every open
 // breaking window too, so nothing that reads urban_news_engine_publications reports a banner that is gone.
 // (The table only exists once the news engine has run; its absence is not an error here.)
 if(rows.length)await Promise.resolve().then(()=>q(`UPDATE urban_news_engine_publications SET breaking_until=now() WHERE breaking_until>now()`)).catch(()=>{});
 refreshBreaking();return {cleared:rows.length>0};
}
export const holdUrbanNews=(id:string,expectedRevision:number,reason:string,actor:string)=>withdraw(id,expectedRevision,reason,actor,'held');
export const retractUrbanNews=(id:string,expectedRevision:number,reason:string,actor:string)=>withdraw(id,expectedRevision,reason,actor,'retracted');

export async function releaseApprovedUrbanNews(limit=10):Promise<{released:number;slugs:string[]}>{
 await ensureUrbanNewsSchema();const bounded=Math.max(1,Math.min(25,Math.floor(limit)||10));
 const rows=await q<{slug:string}>(`WITH eligible AS MATERIALIZED (
  SELECT candidate.id FROM urban_news_candidates candidate JOIN posts ON posts.urban_news_id=candidate.id
  WHERE candidate.stage='approved' AND candidate.approval->>'revision'=candidate.revision::text AND candidate.approval->>'hash'=candidate.draft_hash
   AND posts.published AND posts.urban_news_revision=candidate.live_revision
   AND posts.urban_news_public->>'live'='true' AND posts.urban_news_public->>'approvedHash'=posts.urban_news_hash
   AND posts.urban_news_public->>'approvedRevision'=posts.urban_news_revision::text AND (candidate.approval->>'scheduledAt')::timestamptz<=now()
  ORDER BY candidate.updated_at LIMIT $1 FOR UPDATE OF candidate SKIP LOCKED
 ), projection AS (
  UPDATE posts SET headline=candidate.draft->>'headline',section=candidate.draft->>'category',dek=candidate.draft->>'dek',body=candidate.draft->'body',
   image=candidate.draft->>'image',
   urban_news_revision=candidate.revision,urban_news_hash=candidate.draft_hash,
   urban_news_public=(candidate.approval->'public')||jsonb_build_object('scheduledAt',candidate.approval->>'scheduledAt','publishedAt',LEAST(candidate.published_at,now()),'modifiedAt',CASE WHEN posts.urban_news_revision=candidate.revision THEN posts.urban_news_public->>'modifiedAt' ELSE now()::text END),
   social_automation_enabled=false,updated_at=now()
  FROM urban_news_candidates candidate WHERE posts.urban_news_id=candidate.id AND candidate.id IN(SELECT id FROM eligible) RETURNING candidate.id
 ), saved AS (
  UPDATE urban_news_candidates SET stage='live',live_revision=revision,correction_note=approval->'public'->>'correction',updated_at=clock_timestamp() WHERE id IN(SELECT id FROM projection) AND stage='approved' RETURNING id,revision,slug
 ), audit AS (
  INSERT INTO urban_news_audit(candidate_id,actor,action,revision) SELECT id,'scheduler','release',revision FROM saved RETURNING candidate_id
 ) SELECT slug FROM saved`,[bounded]);
 if(rows.length)refreshPublic();return {released:rows.length,slugs:rows.map(row=>row.slug)};
}

/**
 * The gate every chart write re-checks: the owner's switch is on, the config revision and the lease are
 * current, and this is the tick the caller holds. There is no time-of-day pacing: only a chart change
 * can create a story (urban-news-chart-state.ts), within the caps below.
 */
const chartGate=`SELECT (now() AT TIME ZONE 'Africa/Nairobi')::date AS day,(now() AT TIME ZONE 'Africa/Nairobi')::date::text AS day_text,
 LEAST(${CHART_DAILY_STORY_CAP},coalesce((settings.value->>'dailyPublicationLimit')::int,10)) AS daily_cap
 FROM urban_news_provider_config settings
 JOIN urban_news_provider_lease lease ON lease.id AND lease.token=$2 AND lease.expires_at>clock_timestamp()
 WHERE settings.id AND settings.revision=$1 AND settings.value->'automaticChartBriefs'='true'::jsonb
 AND floor(extract(epoch FROM now())/900)::bigint=$3
 FOR SHARE OF settings,lease`;
/** New-table chart stories plus pre-plan ledger rows, so a song published before this release is updated, not repeated. */
const chartStoryRefs=`WITH refs AS (
 SELECT DISTINCT ON (candidate_id) candidate_id,market,track_id,publication_day FROM (
  SELECT candidate_id,market,track_id,publication_day,0 AS pref FROM urban_news_chart_stories WHERE kind='story'
  UNION ALL SELECT candidate_id,split_part(market_track,':',1),split_part(market_track,':',2),publication_day,1 FROM urban_news_chart_publications
 ) ledger ORDER BY candidate_id,pref
) SELECT refs.candidate_id::text AS id,refs.market,refs.track_id,refs.publication_day::text AS day,c.revision,c.slug,c.draft,c.source->>'title' AS title,
 (SELECT urban_news_public FROM posts WHERE posts.urban_news_id=c.id AND posts.slug=c.slug LIMIT 1) AS public_view,
 (c.stage='live' AND c.live_revision=c.revision AND c.slug IS NOT NULL AND EXISTS(SELECT 1 FROM posts WHERE posts.urban_news_id=c.id AND posts.slug=c.slug AND ${URBAN_NEWS_PUBLIC_PREDICATE})) AS updatable
 FROM refs JOIN urban_news_candidates c ON c.id=refs.candidate_id
 WHERE refs.track_id=ANY($1::text[]) OR lower(split_part(c.source->>'title',' ranks No. ',1))=ANY($2::text[]) OR refs.publication_day=(now() AT TIME ZONE 'Africa/Nairobi')::date`;
type StoryRefRow={id:string;market:string;track_id:string;day:string;revision:number|string;slug:string|null;draft:UrbanNewsDraft;title:string|null;public_view:Record<string,unknown>|string|null;updatable:boolean};
const storyRef=(row:StoryRefRow):ChartStoryRef=>({candidateId:row.id,slug:row.slug??'',market:row.market,trackId:row.track_id||null,revision:Number(row.revision),draft:row.draft,
 publicView:(typeof row.public_view==='string'?JSON.parse(row.public_view):row.public_view)??{},updatable:row.updatable===true&&!!row.slug});

type EventLookup={lane?:unknown}|null|undefined;
/** C4: has another lane (engine story, brief) already claimed this song or album? */
async function claimedByOtherLane(keys:string[]):Promise<boolean>{
 try{
  const found=await findEvent(keys) as unknown as EventLookup|EventLookup[];
  const rows=Array.isArray(found)?found:[found];
  return rows.some(row=>!!row&&typeof row==='object'&&'lane' in row&&row.lane!=='chart');
 }catch{return false/* the brief check (C2) still guards; the event table may not exist yet */}
}
async function chartContext(day:string,dailyCap:number,groups:ReturnType<typeof groupChartTriggers>):Promise<ChartDecisionContext>{
 const tracks=groups.map(group=>group.trackId);
 const names=new Map(groups.flatMap(group=>group.triggers.flatMap(trigger=>{const key=songKey(trigger.entry.lead.title);return key?[[key,group.trackId] as const]:[]})));
 const [rows,ledger]=await Promise.all([
  q<StoryRefRow>(chartStoryRefs,[tracks,[...names.keys()]]),
  q<{market:string;track_id:string;trigger:string}>(`SELECT market,track_id,trigger FROM urban_news_chart_stories WHERE publication_day=$1::date`,[day]),
 ]);
 const storyByTrack=new Map<string,ChartStoryRef>(),marketStoryToday=new Map<string,ChartStoryRef>();let storiesToday=0;
 for(const row of rows){
  const ref=storyRef(row);
  const byName=row.title?names.get(songKey(row.title)??''):undefined;
  for(const track of [row.track_id,byName])if(track&&tracks.includes(track)&&!storyByTrack.has(track))storyByTrack.set(track,ref);
  if(row.day===day){storiesToday++;if(!marketStoryToday.has(row.market))marketStoryToday.set(row.market,ref)}
 }
 let briefKeys:{has(key:string):boolean};
 // Fail closed: without the brief index no new chart story is created (updates still run).
 try{briefKeys=await getBriefEventKeys()}catch{briefKeys={has:()=>true}}
 const other=await Promise.all(groups.map(async group=>{const {entry}=group.triggers[0];return [group.trackId,await claimedByOtherLane([chartEventKey(entry.trackId),...(entry.albumId?[albumEventKey(entry.albumId)]:[])])] as const}));
 return {storyByTrack,marketStoryToday,storiesToday,dailyCap,briefKeys,otherLane:new Set(other.filter(([,claimed])=>claimed).map(([track])=>track)),done:new Set(ledger.map(row=>doneKey(row.market,row.track_id,row.trigger)))};
}
/** Our own earlier stories on the same (first credited) artist. */
async function relatedChartSlugs(artist:string,exclude:string[]):Promise<string[]>{
 const name=creditedArtists(artist)[0];if(!name)return [];
 const pattern='\\m'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\M';
 const rows=await q<{slug:string}>(`SELECT slug FROM posts WHERE ${URBAN_NEWS_PUBLIC_PREDICATE} AND headline ~* $1 AND NOT (slug=ANY($2::text[])) ORDER BY updated_at DESC LIMIT 3`,[pattern,exclude]);
 return rows.map(row=>row.slug);
}
const chartSources=(entry:ChartEntry)=>[{id:'chart-track',publisher:'Apple Music',title:chartSourceTitle(entry),url:entry.url,publishedAt:null}];

async function createChartStory(authority:unknown[],trigger:ChartTrigger,positions:MarketPositions):Promise<ChartStoryRef|null>{
 const {entry}=trigger,lead=entry.lead,country=entry.market;
 const relatedSlugs=await relatedChartSlugs(entry.artist,[]).catch(():string[]=>[]);
 const draft:UrbanNewsDraft={...chartStoryDraft(trigger,positions).draft,...(relatedSlugs.length?{relatedSlugs}:{})};validateUrbanNewsDraft(draft);
 const hash=urbanNewsDraftHash(draft);
 const created=await createCandidate(lead,'scheduler:chart-feed',createHash('sha256').update(lead.url).digest('hex'),undefined,draft);
 const candidate=created.item;
 if(candidate.stage!=='discovered')return null;
 let revision=candidate.revision;
 if(candidate.draftHash!==hash){
  const refreshed=await q<{revision:number}>(`WITH saved AS (
   UPDATE urban_news_candidates c SET source=$3::jsonb,draft=$4::jsonb,draft_hash=$5,revision=revision+1,updated_at=clock_timestamp()
   WHERE c.id=$1 AND revision=$2 AND stage='discovered' AND live_revision IS NULL AND published_at IS NULL
   AND source->>'provider' IN ('apple_chart','market_chart') AND source->>'url'=$6
   AND NOT EXISTS(SELECT 1 FROM urban_news_revisions r WHERE r.candidate_id=c.id AND r.actor NOT LIKE 'discovery:%' AND r.actor<>'scheduler:chart-feed')
   RETURNING id,revision,draft,draft_hash
  ), history AS (
   INSERT INTO urban_news_revisions(candidate_id,revision,draft,draft_hash,actor)
   SELECT id,revision,draft,draft_hash,'scheduler:chart-feed' FROM saved RETURNING candidate_id
  ), evidence AS (
   INSERT INTO urban_news_evidence(candidate_id,revision,evidence_id,record) SELECT id,revision,record->>'id',record FROM saved CROSS JOIN LATERAL jsonb_array_elements(saved.draft->'evidence') record RETURNING candidate_id
  ) SELECT revision FROM saved`,[candidate.id,revision,JSON.stringify(lead),JSON.stringify(draft),hash,lead.url]);
  if(!refreshed.length)return null;
  revision=Number(refreshed[0].revision);
 }
 // Readers get the song's public Apple Music page; the JSON feed URL stays internal (draft evidence and audit).
 const slug=chartSlug(candidate.id,lead.title,country)??publicationSlug({...candidate,draft});
 const snapshot={...publicSnapshot(draft,revision,hash,null),publicationMethod:'automatic_chart',imageAlt:'',sources:chartSources(entry),disclosure:CHART_DISCLOSURE};
 const rows=await q<{id:string}>(`WITH gate AS MATERIALIZED (${chartGate}), eligible AS MATERIALIZED (
  SELECT c.id FROM urban_news_candidates c JOIN urban_news_revisions r ON r.candidate_id=c.id AND r.revision=$13
  WHERE c.id=$4 AND c.revision=$13 AND c.live_revision IS NULL AND c.published_at IS NULL AND c.stage='discovered'
  AND c.source=$5::jsonb AND c.draft=$6::jsonb AND r.draft=c.draft AND c.draft_hash=$7 AND r.draft_hash=c.draft_hash
  AND (r.actor='scheduler:chart-feed' OR r.actor LIKE 'discovery:%')
  FOR UPDATE OF c
 ), reserved AS (
  INSERT INTO urban_news_chart_stories(candidate_id,market,track_id,position,publication_day,kind,trigger)
  SELECT eligible.id,$14,$15,$16,gate.day,'story',$17 FROM eligible CROSS JOIN gate
  WHERE (SELECT count(*) FROM urban_news_chart_stories s WHERE s.kind='story' AND s.publication_day=gate.day)
   +(SELECT count(*) FROM urban_news_chart_publications l WHERE l.publication_day=gate.day AND NOT EXISTS(SELECT 1 FROM urban_news_chart_stories s WHERE s.candidate_id=l.candidate_id))<gate.daily_cap
  AND NOT EXISTS(SELECT 1 FROM urban_news_chart_publications l WHERE l.publication_day=gate.day AND split_part(l.market_track,':',1)=$14)
  AND NOT EXISTS(SELECT 1 FROM urban_news_chart_publications l WHERE split_part(l.market_track,':',2)=$15)
  ON CONFLICT DO NOTHING RETURNING candidate_id
 ), projection AS (
  INSERT INTO posts(slug,headline,section,image,dek,body,published,date,editorial_status,editorial_managed,social_automation_enabled,urban_news_id,urban_news_revision,urban_news_hash,urban_news_public,updated_at)
  SELECT $9,c.draft->>'headline','music','',c.draft->>'dek',c.draft->'body',true,
   (now() AT TIME ZONE 'Africa/Nairobi')::date,'live',false,false,c.id,$13,c.draft_hash,
   $10::jsonb||jsonb_build_object('scheduledAt',now(),'publishedAt',now(),'modifiedAt',now()),now()
  FROM urban_news_candidates c JOIN reserved ON reserved.candidate_id=c.id RETURNING urban_news_id
 ), saved AS (
  UPDATE urban_news_candidates SET stage='live',live_revision=$13,slug=$9,published_at=now(),discovery_slot=NULL,
   approval=jsonb_build_object('method','automatic_chart','actor','scheduler','revision',$13,'hash',draft_hash,'configRevision',$1::bigint),
   updated_at=clock_timestamp() WHERE id IN(SELECT urban_news_id FROM projection) RETURNING id
 ) INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail)
  SELECT id,'scheduler','automatic_chart_publication',$13,jsonb_build_object('hash',$7::text,'feedUrl',$11::text,'observedAt',$12::text,'marketTrack',$8::text,'trigger',$17::text,'configRevision',$1::bigint)
  FROM saved RETURNING candidate_id AS id`,[...authority,candidate.id,JSON.stringify(lead),JSON.stringify(draft),hash,country+':'+entry.trackId,slug,JSON.stringify(snapshot),marketChartUrl(country),lead.observedAt,revision,country,entry.trackId,entry.position,trigger.kind]);
 if(!rows.length)return null;
 await Promise.resolve().then(()=>claimEvent([chartEventKey(entry.trackId)],'/news/'+slug,'chart')).catch(()=>{});
 return {candidateId:candidate.id,slug,market:country,trackId:entry.trackId,revision,draft,publicView:snapshot,updatable:true};
}

/** A later change for a published song updates the same post in place: same slug, new revision and hash, bumped modifiedAt. */
async function updateChartStory(authority:unknown[],action:Extract<ChartAction,{type:'update'}>,positions:MarketPositions,stateOf:(market:string,track:string)=>ChartStateRow|undefined):Promise<ChartStoryRef|null>{
 const {story,trigger}=action,{entry}=trigger;
 const line=chartUpdateLine(action,positions,new Date().toISOString());
 const own=story.trackId?stateOf(story.market,story.trackId):undefined;
 const chart=own&&own.position!==null&&story.trackId?{chart:chartBlock(own,otherMarketPositions(positions,story.trackId,story.market))}:{};
 const why=action.reason==='same_song'?{whyItMatters:whyItMatters(trigger)}:{};
 const draft:UrbanNewsDraft={...updatedChartDraft(story,action,line),...(story.trackId?{eventKey:chartEventKey(story.trackId)}:{}),storyType:'chart',...why,...chart};validateUrbanNewsDraft(draft);
 const hash=urbanNewsDraftHash(draft),revision=story.revision+1;
 const sources=Array.isArray(story.publicView.sources)&&story.publicView.sources.length?story.publicView.sources:chartSources(entry);
 const snapshot={...story.publicView,...publicSnapshot(draft,revision,hash,null),publicationMethod:'automatic_chart',imageAlt:'',sources,disclosure:CHART_DISCLOSURE};
 const rows=await q<{slug:string}>(`WITH gate AS MATERIALIZED (${chartGate}), current AS MATERIALIZED (
  SELECT c.id FROM urban_news_candidates c
  WHERE c.id=$4 AND c.revision=$5 AND c.stage='live' AND c.live_revision=c.revision AND c.slug=$14
  AND EXISTS(SELECT 1 FROM posts WHERE posts.urban_news_id=c.id AND posts.slug=c.slug AND ${URBAN_NEWS_PUBLIC_PREDICATE})
  FOR UPDATE OF c
 ), reserved AS (
  INSERT INTO urban_news_chart_stories(candidate_id,market,track_id,position,publication_day,kind,trigger,reason)
  SELECT current.id,$9,$10,$11,gate.day,'update',$12,$13 FROM current CROSS JOIN gate
  WHERE (SELECT count(*) FROM urban_news_chart_stories s WHERE s.kind='update' AND s.publication_day=gate.day)<${CHART_DAILY_UPDATE_CAP}
  ON CONFLICT DO NOTHING RETURNING candidate_id
 ), saved AS (
  UPDATE urban_news_candidates c SET draft=$6::jsonb,draft_hash=$7,revision=c.revision+1,live_revision=c.revision+1,correction_note=NULL,
   approval=jsonb_build_object('method','automatic_chart_update','actor','scheduler','revision',c.revision+1,'hash',$7::text,'configRevision',$1::bigint),updated_at=clock_timestamp()
  FROM reserved WHERE c.id=reserved.candidate_id RETURNING c.id,c.revision,c.slug,c.draft,c.draft_hash
 ), history AS (
  INSERT INTO urban_news_revisions(candidate_id,revision,draft,draft_hash,actor) SELECT id,revision,draft,draft_hash,'scheduler:chart-feed' FROM saved RETURNING candidate_id,revision
 ), evidence AS (
  INSERT INTO urban_news_evidence(candidate_id,revision,evidence_id,record)
  SELECT saved.id,saved.revision,record->>'id',record FROM saved CROSS JOIN LATERAL jsonb_array_elements(saved.draft->'evidence') record
  JOIN history ON history.candidate_id=saved.id AND history.revision=saved.revision RETURNING candidate_id
 ), projection AS (
  INSERT INTO posts(slug,headline,section,image,dek,body,published,date,editorial_status,editorial_managed,social_automation_enabled,urban_news_id,urban_news_revision,urban_news_hash,urban_news_public,updated_at)
  SELECT saved.slug,saved.draft->>'headline','music','',saved.draft->>'dek',saved.draft->'body',true,(now() AT TIME ZONE 'Africa/Nairobi')::date,'live',false,false,saved.id,saved.revision,saved.draft_hash,
   $8::jsonb||jsonb_build_object('scheduledAt',now(),'publishedAt',now(),'modifiedAt',now()),now() FROM saved
  ON CONFLICT(slug) DO UPDATE SET headline=excluded.headline,dek=excluded.dek,body=excluded.body,published=true,editorial_status='live',social_automation_enabled=false,
   urban_news_revision=excluded.urban_news_revision,urban_news_hash=excluded.urban_news_hash,
   urban_news_public=excluded.urban_news_public||jsonb_build_object('scheduledAt',COALESCE(posts.urban_news_public->'scheduledAt',excluded.urban_news_public->'scheduledAt'),'publishedAt',COALESCE(posts.urban_news_public->'publishedAt',excluded.urban_news_public->'publishedAt')),
   updated_at=excluded.updated_at
  WHERE posts.urban_news_id=excluded.urban_news_id RETURNING slug
 ), audit AS (
  INSERT INTO urban_news_audit(candidate_id,actor,action,revision,detail)
  SELECT id,'scheduler','automatic_chart_update',revision,jsonb_build_object('hash',draft_hash,'trigger',$12::text,'reason',$13::text,'marketTrack',$9::text||':'||$10::text,'configRevision',$1::bigint) FROM saved RETURNING candidate_id
 ) SELECT slug FROM projection`,[...authority,story.candidateId,story.revision,JSON.stringify(draft),hash,JSON.stringify(snapshot),entry.market,entry.trackId,entry.position,trigger.kind,action.reason,story.slug]);
 if(!rows.length)return null;
 if(story.trackId)await Promise.resolve().then(()=>touchEvent(chartEventKey(story.trackId!),'/news/'+story.slug)).catch(()=>{});
 return {...story,revision,draft,publicView:snapshot};
}

type ChangedMarket={market:string;observedAt:string;next:ChartStateRow[];triggers:ChartTrigger[]};
/**
 * One pass of the chart lane, inside the automation lease. Each market is fetched about once an hour;
 * a market's first snapshot only seeds the state table. A change creates at most one story per market
 * per Nairobi day and CHART_DAILY_STORY_CAP a day in total; a later change for the same song, or another
 * change in a market that already had its story today, updates the existing post in place.
 * Returns how many posts were published or updated.
 */
export async function publishScheduledChartBrief(configRevision:number,lease:string,tick:number,onPublished?:(slug:string)=>void):Promise<number>{
 if(process.env.URBAN_NEWS_ENABLED!=='true')return 0;
 await ensureUrbanNewsSchema();await ensureChartStateSchema();
 const authority=[configRevision,lease,tick];
 const gate=(await q<{day_text:string;daily_cap:number|string}>(chartGate,authority))[0];
 if(!gate)return 0;
 const {due,observed}=await dueChartMarkets(AUTOMATIC_CHART_MARKETS);
 if(!due.length)return 0;
 const fetched=await Promise.all(due.map(async market=>({market,rows:await fetchAutomaticChartRows(market).catch(():DiscoveredNews[]=>[])})));
 const state=await loadChartState(due);
 const positions:MarketPositions=new Map();
 for(const row of state)if(row.position!==null){const map=positions.get(row.market)??new Map<string,number>();map.set(row.trackId,row.position);positions.set(row.market,map)}
 const changed:ChangedMarket[]=[];
 for(const {market,rows} of fetched){
  const entries:ChartEntry[]=chartEntries(market,rows);
  if(!entries.length)continue;
  const observedAt=entries[0].observedAt,last=observed.get(market);
  // An unchanged chart, or an older archived copy, never changes state.
  if(last&&Date.parse(observedAt)<=Date.parse(last)){await touchChartSnapshot(market);continue}
  const previous=state.filter(row=>row.market===market),seeded=observed.has(market);
  changed.push({market,observedAt,next:nextChartState(previous,entries,seeded),triggers:detectChartChanges(previous,entries,seeded)});
  positions.set(market,new Map(entries.map(entry=>[entry.trackId,entry.position])));
 }
 const index=new Map<string,ChartStateRow>();
 for(const row of state)index.set(row.market+'|'+row.trackId,row);
 for(const market of changed)for(const row of market.next)index.set(row.market+'|'+row.trackId,row);
 const stateOf=(market:string,track:string)=>index.get(market+'|'+track);
 const storied=new Map<string,Set<string>>();
 let published=0;
 const triggers=changed.flatMap(market=>market.triggers);
 if(triggers.length){
  const groups=groupChartTriggers(triggers);
  const context=await chartContext(gate.day_text,Number(gate.daily_cap),groups);
  for(const group of groups){
   const action=decideChartAction(group,context);
   if(action.type==='skip')continue;
   const ref=action.type==='create'?await createChartStory(authority,action.trigger,positions):await updateChartStory(authority,action,positions,stateOf);
   if(!ref){
    if(!(await q(chartGate,authority)).length)return published;// lease or switch lost: retry next tick, state unchanged
    continue;
   }
   published++;refreshPublic();
   try{onPublished?.(ref.slug)}catch{/* a listener never fails publication */}
   for(const trigger of action.group.triggers){
    context.done.add(doneKey(trigger.entry.market,trigger.entry.trackId,trigger.kind));
    const set=storied.get(trigger.entry.market)??new Set<string>();set.add(trigger.entry.trackId);storied.set(trigger.entry.market,set);
   }
   if(action.type==='create'){context.storiesToday++;context.marketStoryToday.set(ref.market,ref);context.storyByTrack.set(group.trackId,ref)}
   else for(const map of [context.storyByTrack,context.marketStoryToday])for(const [key,value] of map)if(value.candidateId===ref.candidateId)map.set(key,ref);
  }
 }
 for(const market of changed)await saveChartState(market.market,market.observedAt,market.next,[...storied.get(market.market)??[]]);
 return published;
}
