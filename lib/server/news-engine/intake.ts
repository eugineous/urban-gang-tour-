import {q,qSchema} from '@/lib/server/db';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';

/**
 * Engine intake memory (Group C, task 1). Each tick reads a few feeds directly,
 * in rotation, with the position kept in Postgres. Headlines are remembered for
 * 48 hours so a full sweep (about 75 minutes at 8 feeds per 15-minute tick)
 * still lets reports from different outlets meet in one cluster.
 * Stored: headline, link, outlet and times only. Never article text or images.
 * Headlines excluded as sensitive are kept with `sensitive=true`, so their
 * subjects stay tainted (held for the desk) after the feed rotates away.
 */
export const INTAKE_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS urban_news_engine_cursor(id BOOLEAN PRIMARY KEY DEFAULT true CHECK(id),position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 `CREATE TABLE IF NOT EXISTS urban_news_engine_intake(url TEXT PRIMARY KEY CHECK(length(url)<=2000),feed_id TEXT NOT NULL,owner TEXT NOT NULL,publisher TEXT NOT NULL,
  title TEXT NOT NULL CHECK(length(title)<=600),country TEXT NOT NULL,language TEXT NOT NULL,desk TEXT,sensitive BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ NOT NULL,observed_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
 `CREATE INDEX IF NOT EXISTS urban_news_engine_intake_published ON urban_news_engine_intake(published_at DESC)`,
];
let ready:Promise<void>|null=null;
function ensureIntakeSchema():Promise<void>{
 return ready??=qSchema(INTAKE_SCHEMA).catch(error=>{ready=null;throw error});
}

/** Atomically advance the rotation by `count` feeds out of `total`; returns the first feed index for this tick. */
export async function nextFeedPosition(count:number,total:number):Promise<number>{
 await ensureIntakeSchema();
 if(!Number.isSafeInteger(count)||!Number.isSafeInteger(total)||count<0||total<1)throw Error('invalid_news_cursor');
 const rows=await q<{start:number}>(`INSERT INTO urban_news_engine_cursor(id,position) VALUES(true,$1::int % $2::int)
  ON CONFLICT(id) DO UPDATE SET position=(urban_news_engine_cursor.position % $2::int+$1::int) % $2::int,updated_at=now()
  RETURNING ((position-$1::int) % $2::int + $2::int) % $2::int AS start`,[count,total]);
 return Number(rows[0]?.start??0);
}

export type StoredHeadline=EngineHeadline&{sensitive?:boolean};
/** Remember freshly read headlines (first sighting wins) and drop anything older than 48 hours. */
export async function rememberHeadlines(rows:readonly StoredHeadline[]):Promise<void>{
 await ensureIntakeSchema();
 const batch=rows.slice(0,600);
 if(batch.length)await q(`INSERT INTO urban_news_engine_intake(url,feed_id,owner,publisher,title,country,language,desk,sensitive,published_at,observed_at)
  SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[],$7::text[],$8::text[],$9::boolean[],$10::timestamptz[],$11::timestamptz[])
  ON CONFLICT(url) DO UPDATE SET title=excluded.title,sensitive=excluded.sensitive`,
  [batch.map(row=>row.url),batch.map(row=>row.feedId),batch.map(row=>row.owner),batch.map(row=>row.publisher),batch.map(row=>row.title.slice(0,600)),batch.map(row=>row.country),batch.map(row=>row.language||'English'),
   batch.map(row=>row.desk??null),batch.map(row=>!!row.sensitive),batch.map(row=>row.publishedAt),batch.map(row=>row.observedAt)]);
 if(Math.random()<0.1)await q("DELETE FROM urban_news_engine_intake WHERE published_at<now()-interval '48 hours'").catch(()=>{});
}

/** Remembered headlines newer than `maxAgeMs`, newest first (capped). */
export async function recallHeadlines(maxAgeMs:number):Promise<StoredHeadline[]>{
 await ensureIntakeSchema();
 const rows=await q<{url:string;feed_id:string;owner:string;publisher:string;title:string;country:string;language:string;desk:string|null;sensitive:boolean;published_at:string|Date;observed_at:string|Date}>(
  `SELECT url,feed_id,owner,publisher,title,country,language,desk,sensitive,published_at,observed_at FROM urban_news_engine_intake
   WHERE published_at>now()-make_interval(secs=>$1) AND published_at<=now()+interval '1 minute' ORDER BY published_at DESC LIMIT 1500`,[Math.max(60,Math.floor(maxAgeMs/1000))]);
 return rows.map(row=>({url:row.url,title:row.title,publisher:row.publisher,country:row.country,language:row.language,
  observedAt:new Date(row.observed_at).toISOString(),publishedAt:new Date(row.published_at).toISOString(),provider:'publisher_feed' as const,
  feedId:row.feed_id,owner:row.owner,...(row.desk==='sport'?{desk:'sport' as const}:{}),...(row.sensitive?{sensitive:true}:{})}));
}
