import {cached} from './microcache';
import {hasDb,q,qSchema} from './db';
import type {StoryReads} from '@/lib/shared/news-ranking';

/**
 * Anonymous engaged-read counter for Trending (owner decision, 3 Dec 2026).
 *
 * The table holds hourly totals per public story and nothing else: no IP
 * address, cookie, device id, user id or user agent is ever written. A story
 * id is a public post slug or brief id (checked against the public story set
 * by /api/news/read before anything is counted).
 */
export const NEWS_READS_SCHEMA=[
  `CREATE TABLE IF NOT EXISTS news_reads(
    story_id TEXT NOT NULL CHECK(length(story_id) BETWEEN 1 AND 200),
    hour TIMESTAMPTZ NOT NULL,
    reads INTEGER NOT NULL DEFAULT 0 CHECK(reads>=0),
    PRIMARY KEY(story_id,hour))`,
  `CREATE INDEX IF NOT EXISTS news_reads_hour ON news_reads(hour)`,
];
/** Hourly totals older than this are deleted (Trending looks back 48 hours). */
export const NEWS_READS_RETENTION_DAYS=30;
/** Half-life of a read in the Trending score, in hours. */
export const READ_HALF_LIFE_HOURS=8;

let ready:Promise<void>|null=null;
export function ensureNewsReadsSchema():Promise<void>{
  return ready??=qSchema(NEWS_READS_SCHEMA).catch(error=>{ready=null;throw error});
}

/** Count one engaged read of a public story in the current hour. */
export async function recordNewsRead(storyId:string):Promise<void>{
  if(!hasDb())return;
  await ensureNewsReadsSchema();
  await q(`INSERT INTO news_reads(story_id,hour,reads) VALUES($1,date_trunc('hour',now()),1)
    ON CONFLICT(story_id,hour) DO UPDATE SET reads=news_reads.reads+1`,[storyId]);
  // Keep the table small without a scheduled job.
  if(Math.random()<0.01)await q(`DELETE FROM news_reads WHERE hour<now()-make_interval(days=>$1)`,[NEWS_READS_RETENTION_DAYS]).catch(()=>{});
}

type ScoreRow={story_id:string;score:number|string|null;last24h:number|string|null};
/**
 * Decayed read score (Σ reads_h · 0.5^(age_h / 8) over 48 hours) and the last
 * 24 hours' total per story, cached for 5 minutes. Never throws: no database
 * or a failed read is an empty map, and Trending falls back to its editorial
 * formula.
 */
export function trendingReads():Promise<ReadonlyMap<string,StoryReads>>{
  if(!hasDb())return Promise.resolve(new Map());
  return cached('urban-news:trending-reads',5*60_000,async()=>{
    await ensureNewsReadsSchema();
    const rows=await q<ScoreRow>(`SELECT story_id,
        sum(reads*power(0.5,extract(epoch FROM now()-hour)/3600/$1))::float8 AS score,
        COALESCE(sum(reads) FILTER (WHERE hour>now()-interval '24 hours'),0)::int AS last24h
      FROM news_reads WHERE hour>now()-interval '48 hours' GROUP BY story_id`,[READ_HALF_LIFE_HOURS]);
    return new Map(rows.map(row=>[row.story_id,{score:Number(row.score)||0,last24h:Number(row.last24h)||0}]));
  },true).catch(()=>new Map());
}

const BOT=/bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|embedly|whatsapp|telegram|skype|curl|wget|python|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|scrapy|phantom|puppeteer|playwright|selenium/i;
/** Crawlers, link previews and scripts are never counted. A missing user agent counts as a script. */
export function isBotUserAgent(userAgent:string|null):boolean{
  return !userAgent||userAgent.length<10||BOT.test(userAgent);
}
