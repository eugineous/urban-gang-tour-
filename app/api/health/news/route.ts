import {isFullNewsReport,getPublisherBriefs,getNewsSnapshotHealth} from '@/lib/server/urban-news-briefs';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {URBAN_NEWS_PUBLIC_PREDICATE} from '@/lib/server/editorial-publication';
import {cached} from '@/lib/server/microcache';
import {hasDb,q} from '@/lib/server/db';
import {clientIp,deviceId,PUBLIC_READ_NETWORK_LIMIT,rateLimit} from '@/lib/server/ratelimit';
import {lastEngineRunAt,recentEngineRuns} from '@/lib/server/news-events';
import {frontNewestPublishedAt} from '@/app/_lib/news-desk';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};
const within48h=(value:string|null|undefined)=>!!value&&Date.now()-Date.parse(value)<48*3600_000;

/** Public, anonymous. 503 only when no news lane can be read; a quiet news window is 200 'quiet'. */
export async function GET(req:Request){
  if(!rateLimit('health-news:'+clientIp(req),deviceId(req)?60:PUBLIC_READ_NETWORK_LIMIT,60_000,req,PUBLIC_READ_NETWORK_LIMIT))return Response.json({error:'too_many_requests'},{status:429,headers});
  if(!urbanNewsEnabled())return Response.json({status:'disabled',latest:null,stories:0,sources:[]},{headers});
  const [snapshot,stories,db,front,engine,passes]=await Promise.all([
    getNewsSnapshotHealth(),
    getPublisherBriefs().then(rows=>rows.filter(isFullNewsReport)),
    hasDb()?cached('urban-news:health-db-latest',60_000,async()=>(await q<{latest:string|null}>(`SELECT max((to_jsonb(posts)->'urban_news_public'->>'publishedAt')::timestamptz)::text AS latest FROM posts WHERE ${URBAN_NEWS_PUBLIC_PREDICATE}`))[0]?.latest??null,false)
      .then(latest=>({dbReadable:true,dbLatestPublishedAt:latest}),error=>{console.warn('[urban-news] health: database unreadable',error instanceof Error?error.message:String(error));return {dbReadable:false,dbLatestPublishedAt:null}})
      :{dbReadable:null,dbLatestPublishedAt:null},
    // What readers see: the newest story the edition fronts can list (posts and briefs, one per event).
    frontNewestPublishedAt().catch(()=>null),
    // The engine's pass log (C4); null before the first logged pass or without a database.
    hasDb()?cached('urban-news:health-engine-run',60_000,()=>lastEngineRunAt(),false).catch(()=>null):null,
    // The last few finished passes: state, counts and why stories were held (codes and numbers only).
    hasDb()?cached('urban-news:health-engine-passes',60_000,async()=>(await recentEngineRuns(8)).filter(run=>run.finishedAt).slice(0,3).map(run=>({at:run.startedAt,state:run.state,counts:run.counts})),false).catch(()=>[]):[],
  ]);
  const latest=stories.at(0)?.publishedAt??null;
  const sources=[...new Set(stories.map(story=>story.publisher))];
  const fullReportCurrent=stories.some(story=>story.kind!=='feature'&&within48h(story.sourceDate));
  const fresh48h=fullReportCurrent||within48h(snapshot.snapshotLatestPublishedAt)||within48h(db.dbLatestPublishedAt);
  // 503 only when no lane can be read; one failed lane (or the KV mirror) is 200 'degraded'.
  const unreachable=!snapshot.snapshotReadable&&db.dbReadable!==true;
  const degraded=!snapshot.snapshotReadable||db.dbReadable===false||snapshot.snapshotSource==='kv';
  const status=unreachable?'source_unreachable':degraded?'degraded':fresh48h?'current':'quiet';
  return Response.json({status,...snapshot,gitLatestPublishedAt:snapshot.snapshotLatestPublishedAt,...db,frontNewestPublishedAt:front,lastEngineRunAt:engine,recentEnginePasses:passes,latest,stories:stories.length,sources,fresh48h,fullReportCurrent},
    {status:unreachable?503:200,headers});
}
