import {randomUUID} from 'node:crypto';
import {hasDb,q,qSchema} from '@/lib/server/db';

/**
 * C4: one row per event key, shared by every Urban News lane, plus the engine's
 * pass log. Event keys come from C1 (`lib/shared/news-event-key.ts`):
 * `chart|<appleTrackId>`, `album|<appleAlbumId>`, `url|<normalized url>`,
 * `ent|<entity>|<kind>|<48h bucket>`.
 *
 * `story_ref` names the story that owns the event:
 *  - `/news/<slug>` for a public post (engine or chart lane),
 *  - `/news/brief/<day>/<id>` for a brief,
 *  - `candidate:<uuid>` for a private engine draft that is not public yet.
 * Nothing here deletes an event: a merged story is superseded and redirected, never removed.
 */
export const NEWS_EVENTS_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS urban_news_events(event_key TEXT PRIMARY KEY CHECK(length(event_key) BETWEEN 3 AND 400),
  story_ref TEXT NOT NULL CHECK(length(story_ref) BETWEEN 1 AND 300),lane TEXT NOT NULL CHECK(lane IN ('engine','chart','brief','desk')),
  first_published TIMESTAMPTZ NOT NULL DEFAULT now(),last_updated TIMESTAMPTZ NOT NULL DEFAULT now())`,
 `CREATE INDEX IF NOT EXISTS urban_news_events_ref ON urban_news_events(story_ref)`,
 `CREATE TABLE IF NOT EXISTS urban_news_engine_runs(id UUID PRIMARY KEY,started_at TIMESTAMPTZ NOT NULL DEFAULT now(),finished_at TIMESTAMPTZ,
  state TEXT NOT NULL DEFAULT 'running' CHECK(length(state) BETWEEN 1 AND 60),counts JSONB NOT NULL DEFAULT '{}'::jsonb)`,
 `CREATE INDEX IF NOT EXISTS urban_news_engine_runs_started ON urban_news_engine_runs(started_at DESC)`,
];
let ready:Promise<void>|null=null;
export function ensureNewsEventsSchema():Promise<void>{
 return ready??=qSchema(NEWS_EVENTS_SCHEMA).catch(error=>{ready=null;throw error});
}

export type NewsEventLane='engine'|'chart'|'brief'|'desk';
export type NewsEvent={eventKey:string;storyRef:string;lane:NewsEventLane;firstPublished:string;lastUpdated:string};
type Row={event_key:string;story_ref:string;lane:NewsEventLane;first_published:string|Date;last_updated:string|Date};
const LANES=new Set<NewsEventLane>(['engine','chart','brief','desk']);
const iso=(value:string|Date)=>new Date(value).toISOString();
const event=(row:Row):NewsEvent=>({eventKey:row.event_key,storyRef:row.story_ref,lane:row.lane,firstPublished:iso(row.first_published),lastUpdated:iso(row.last_updated)});

/** `/news/<slug>` for a public post. */
export const postRef=(slug:string)=>'/news/'+slug;
/** `candidate:<uuid>` for a private draft. */
export const candidateRef=(id:string)=>'candidate:'+id;
/** The post slug a ref names, or null for briefs and private drafts. */
export function slugFromRef(ref:string):string|null{const match=/^\/news\/([a-z0-9][a-z0-9-]*)$/.exec(ref);return match&&match[1]!=='brief'?match[1]:null}
/** The candidate id a ref names, or null. */
export function candidateFromRef(ref:string):string|null{const match=/^candidate:([0-9a-f-]{36})$/i.exec(ref);return match?match[1]:null}

function cleanKeys(keys:readonly string[]):string[]{
 return [...new Set(keys.filter(key=>typeof key==='string'&&key.length>=3&&key.length<=400&&/^[a-z]+\|/.test(key)))].slice(0,200);
}
function checkRef(ref:string,lane:NewsEventLane){
 if(typeof ref!=='string'||!ref.trim()||ref.length>300||!LANES.has(lane))throw Error('invalid_news_event');
}

/**
 * The event that already owns any of these keys, oldest first (the original
 * story wins). Null when none does, or when no database is configured.
 */
export async function findEvent(keys:readonly string[]):Promise<NewsEvent|null>{
 const wanted=cleanKeys(keys);
 if(!wanted.length||!hasDb())return null;
 await ensureNewsEventsSchema();
 const rows=await q<Row>('SELECT event_key,story_ref,lane,first_published,last_updated FROM urban_news_events WHERE event_key=ANY($1::text[]) ORDER BY first_published ASC,event_key ASC LIMIT 1',[wanted]);
 return rows[0]?event(rows[0]):null;
}

export type ClaimResult={claimed:true;keys:number}|{claimed:false;event:NewsEvent};
/**
 * Record that `ref` covers these keys. When another story already owns any of
 * them nothing is written and that event is returned, so the caller updates the
 * existing story instead of creating a new one. Keys already owned by `ref`
 * (including a `candidate:` ref that `ref` replaces, see moveEvent) count as claimed.
 */
export async function claimEvent(keys:readonly string[],ref:string,lane:NewsEventLane):Promise<ClaimResult>{
 checkRef(ref,lane);
 const wanted=cleanKeys(keys);
 if(!wanted.length||!hasDb())return {claimed:true,keys:0};
 await ensureNewsEventsSchema();
 const rows=await q<Row&{inserted:boolean}>(`WITH other AS MATERIALIZED (
   SELECT event_key,story_ref,lane,first_published,last_updated FROM urban_news_events WHERE event_key=ANY($1::text[]) AND story_ref<>$2
   ORDER BY first_published ASC,event_key ASC LIMIT 1
  ), inserted AS (
   INSERT INTO urban_news_events(event_key,story_ref,lane) SELECT key,$2,$3 FROM unnest($1::text[]) key WHERE NOT EXISTS(SELECT 1 FROM other)
   ON CONFLICT(event_key) DO NOTHING RETURNING event_key,story_ref,lane,first_published,last_updated
  ) SELECT *,false AS inserted FROM other UNION ALL SELECT *,true AS inserted FROM inserted`,[wanted,ref,lane]);
 const owner=rows.find(row=>!row.inserted);
 return owner?{claimed:false,event:event(owner)}:{claimed:true,keys:rows.length};
}

/**
 * Mark an event updated (a follow-up republished the story): bumps
 * `last_updated` when `ref` owns the key. With `lane`, a key nobody owns yet is
 * also added for `ref` (new coverage of the same story). Returns false when the
 * key is missing (and no lane was given) or another story owns it.
 */
export async function touchEvent(key:string,ref:string,lane?:NewsEventLane):Promise<boolean>{
 const [wanted]=cleanKeys([key]);
 if(!wanted||typeof ref!=='string'||!ref.trim()||ref.length>300||lane!==undefined&&!LANES.has(lane)||!hasDb())return false;
 await ensureNewsEventsSchema();
 const rows=lane
  ?await q<{event_key:string}>(`INSERT INTO urban_news_events(event_key,story_ref,lane) VALUES($1,$2,$3)
    ON CONFLICT(event_key) DO UPDATE SET last_updated=now() WHERE urban_news_events.story_ref=excluded.story_ref RETURNING event_key`,[wanted,ref,lane])
  :await q<{event_key:string}>('UPDATE urban_news_events SET last_updated=now() WHERE event_key=$1 AND story_ref=$2 RETURNING event_key',[wanted,ref]);
 return rows.length>0;
}

/** Re-point every key of one story at another ref (a private draft went public, or a story was merged). Never deletes. */
export async function moveEvent(fromRef:string,toRef:string):Promise<number>{
 if(!hasDb()||typeof fromRef!=='string'||typeof toRef!=='string'||!fromRef||!toRef||toRef.length>300||fromRef===toRef)return 0;
 await ensureNewsEventsSchema();
 const rows=await q<{event_key:string}>('UPDATE urban_news_events SET story_ref=$2,last_updated=now() WHERE story_ref=$1 RETURNING event_key',[fromRef,toRef]);
 return rows.length;
}

// ---------------------------------------------------------------------------
// Engine pass log (urban_news_engine_runs). Counts only, never story text,
// provider keys or response bodies.

export type EngineRunState='running'|'complete'|'failed'|'blocked'|'busy'|string;
export type EngineRunRecord={id:string;startedAt:string;finishedAt:string|null;state:string;counts:Record<string,number|string|boolean>};

/** Opens a pass record. Returns null (and never throws) when storage is unavailable. */
export async function startEngineRun():Promise<string|null>{
 if(!hasDb())return null;
 try{
  await ensureNewsEventsSchema();
  const id=randomUUID();
  await q('INSERT INTO urban_news_engine_runs(id) VALUES($1::uuid)',[id]);
  // Keep the log bounded: about 30 days at one pass every 5 minutes.
  if(Math.random()<0.02)await q("DELETE FROM urban_news_engine_runs WHERE started_at<now()-interval '30 days'").catch(()=>{});
  return id;
 }catch{return null}
}

function safeCounts(counts:Record<string,unknown>):Record<string,number|string|boolean>{
 const out:Record<string,number|string|boolean>={};
 for(const [key,value] of Object.entries(counts).slice(0,60)){
  if(!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(key))continue;
  if(typeof value==='number'&&Number.isFinite(value))out[key]=value;
  else if(typeof value==='boolean')out[key]=value;
  else if(typeof value==='string'&&/^[a-z0-9_:-]{1,80}$/i.test(value))out[key]=value;
 }
 return out;
}

/** Closes a pass record with its state and counts. Never throws. */
export async function finishEngineRun(id:string|null,state:EngineRunState,counts:Record<string,unknown>={}):Promise<void>{
 if(!id||!hasDb())return;
 await q('UPDATE urban_news_engine_runs SET finished_at=now(),state=$2,counts=$3::jsonb WHERE id=$1::uuid',[id,String(state).slice(0,60)||'complete',JSON.stringify(safeCounts(counts))]).catch(()=>{});
}

/** The newest engine passes, newest first (health and the admin desk). */
export async function recentEngineRuns(limit=10):Promise<EngineRunRecord[]>{
 if(!hasDb())return [];
 await ensureNewsEventsSchema();
 const rows=await q<{id:string;started_at:string|Date;finished_at:string|Date|null;state:string;counts:unknown}>('SELECT id,started_at,finished_at,state,counts FROM urban_news_engine_runs ORDER BY started_at DESC LIMIT $1',[Math.max(1,Math.min(100,Math.floor(limit)||10))]);
 return rows.map(row=>({id:row.id,startedAt:iso(row.started_at),finishedAt:row.finished_at?iso(row.finished_at):null,state:row.state,counts:typeof row.counts==='string'?JSON.parse(row.counts):(row.counts as EngineRunRecord['counts'])??{}}));
}

/** When the engine last started a pass (ISO), or null. For `/api/health/news` (`lastEngineRunAt`). */
export async function lastEngineRunAt():Promise<string|null>{
 return (await recentEngineRuns(1).catch(()=>[]))[0]?.startedAt??null;
}
