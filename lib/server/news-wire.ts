// Short-lived news desk, independent of the article database and AI spending.
// Only the scheduler can fetch sources or write. Readers see a filtered projection.
import {ENGINE_FEEDS,ENGINE_BLOCKED,ENGINE_SENSITIVE,taggedEngineRows,readFeed,fetchAutomaticChartRows,type EngineHeadline} from './urban-news-market-sources';
import {clusterHeadlines} from './news-engine/cluster';
import {buildFactBrief,corroboratingReports} from './news-engine/facts';
import {autoPublishDecision} from './news-engine/policy';
import {blockedNewsMaterial} from '../shared/urban-news-editing';
import {deskForNewsLead} from '../shared/urban-news-intake';
import {editionFor} from './news-engine/editions';
import retracted from '../../data/urban-news-retractions.json';
import {createHash} from 'node:crypto';

const hour=3600000;
const key='urban-news:wire-v1';
const holds=new Set<string>(retracted.ids);
const excluded=/\b(?:illness|hospital\w*|diagnos\w*|cancer|health|disease|medical|stroke|heart attack|dispute|lawsuit|sues|conflict|war|sacked|fired|accident|safety|government|politic\w*|parliament|MP|elections?|president|minister|governor|senator|ruto|gachagua|sifuna|campaign|death|dead|died|dies|mourning|tribute|children|minor|teen\w*|kids?|son|daughter|school|family|wife|husband|dating|wedding|divorce|romance|rumou?rs?|claims?|alleg\w*|accus\w*|victims?|crime|police|court|jail|prison|arrest\w*|violence|killed|murder|crash|injur\w*|scandal|controvers\w*|reportedly|sponsored|promo\w*|tickets?|discount|register|giveaway|win cash|brand ambassador|prayer|pastor|mausoleum|funeral|obituary|memorial|nude|sex\w*|under-?18|\d+-year-old)\b|[<>?]/i;
const beat=/\b(?:polo|football|rugby|games|tournament|league|champion\w*|title|cup|match|athletics|marathon|concert|performance|festival|music|album|song|track|tour|film|cinema|premiere|trailer|award\w*|fashion|art|dance|comedy|show|stage|singer|rapper|artists?|season|single|studio|streaming|soundtrack|producer\w*|series|gigs?|theatre|score\w*|release\w*)\b/i;
const safe=(s:string)=>!excluded.test(s)&&!ENGINE_BLOCKED.test(s)&&!ENGINE_SENSITIVE.test(s)&&!blockedNewsMaterial(s);
type Chart={title:string;url:string;observedAt:string};
type Snapshot={checked:number;rows:EngineHeadline[];chart:Chart[]};
type Store={get:(name:string,format:'json')=>Promise<Snapshot|null>;put:(name:string,value:string,opts:{expirationTtl:number})=>Promise<void>};
type Env={UGT_MEDIA?:Store;URBAN_NEWS_ENABLED?:string;URBAN_NEWS_AUTOPILOT?:string};
const enabled=(env:Env)=>env.URBAN_NEWS_ENABLED==='true'&&!/^(off|false|0|no)$/i.test((env.URBAN_NEWS_AUTOPILOT||'').trim());
const current=(date:string,now:number,ttl:number)=>Date.parse(date)<=now&&Date.parse(date)>now-ttl;
function eligible(row:EngineHeadline,now:number){
 return current(row.publishedAt,now,24*hour)&&row.language==='English'&&safe(row.title)&&beat.test(row.title)
  &&!blockedNewsMaterial(row.url)&&!ENGINE_BLOCKED.test(row.url)&&!holds.has(createHash('sha256').update(row.url).digest('hex').slice(0,24));
}
export function mergeWire(previous:Snapshot|null,rows:EngineHeadline[],chart:Chart[],now:number):Snapshot|null{
 const fresh=rows.filter(row=>eligible(row,now));
 const songs=chart.filter(c=>current(c.observedAt,now,48*hour)&&safe(c.title));
 if(!fresh.length&&!songs.length)return null;
 const seen=new Set<string>();
 const combined=[...fresh,...(previous?.rows||[])].filter(row=>{
  if(!eligible(row,now)||seen.has(row.url))return false;
  seen.add(row.url);return true;
 }).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 return {checked:now,rows:combined.slice(0,100),chart:(songs.length?songs:previous?.chart||[]).slice(0,5)};
}
export function projectWire(snapshot:Snapshot,now:number){
 const rows=snapshot.rows.filter(row=>eligible(row,now));
 const items=clusterHeadlines(rows).flatMap(group=>{
  const first=group.items[0];
  const fact=group.outlets.length>=2?buildFactBrief(group):null;
  const approved=fact&&fact.kind!=='news'&&autoPublishDecision(group,fact.draft).publish;
  // A single outlet is shown only as a named press headline, never as our reporting.
  const reports=approved?corroboratingReports(group):[first];
  const desk=first.desk||deskForNewsLead(first)||group.category;
  return [{headline:approved?fact.draft.headline:first.title,body:approved?fact.draft.body:[],
   category:desk,edition:editionFor(group.country),date:approved?group.lastSeen:first.publishedAt,
   sources:reports.map(row=>({name:row.publisher,url:row.url}))}];
 }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 return {checked:snapshot.checked,items,chart:snapshot.chart.filter(row=>current(row.observedAt,now,48*hour))};
}
export async function refreshWire(env:Env,scheduledTime:number){
 const kv=env.UGT_MEDIA;
 if(!enabled(env)||!kv)return;
 const previous=await kv.get(key,'json');
 if(previous&&previous.checked>=scheduledTime)return;
 const start=Math.floor(scheduledTime/300000)*6;
 const feeds=[...new Set([ENGINE_FEEDS[0],ENGINE_FEEDS[1],...Array.from({length:6},(_,i)=>ENGINE_FEEDS[(start+i)%ENGINE_FEEDS.length])])];
 const [sources,chart]=await Promise.all([
  Promise.all(feeds.map(async feed=>{
   try{return taggedEngineRows(await readFeed(feed.url,'xml'),feed,24*hour)}catch{return []}
  })),
  fetchAutomaticChartRows('KE').catch(()=>[])
 ]);
 const snapshot=mergeWire(previous,sources.flat(),chart.map(({title,url,observedAt})=>({title,url,observedAt})),Date.now());
 if(snapshot)await kv.put(key,JSON.stringify({...snapshot,public:projectWire(snapshot,snapshot.checked)}),{expirationTtl:86400});
 console.log('[news-wire]',JSON.stringify({feeds:sources.filter(r=>r.length).length,rows:snapshot?.rows.length??0,chart:snapshot?.chart.length??0}));
}
export async function wireResponse(env:Env){
 const snapshot=enabled(env)&&env.UGT_MEDIA?await env.UGT_MEDIA.get(key,'json').catch(()=>null):null;
 const data=(snapshot as (Snapshot&{public?:ReturnType<typeof projectWire>})|null)?.public;
 const now=Date.now();
 if(!data||now-data.checked>hour)return Response.json({available:false},{status:503,headers:{'Cache-Control':'no-store'}});
 return Response.json({checked:data.checked,items:data.items.filter(i=>current(i.date,now,24*hour)),chart:data.chart.filter(i=>current(i.observedAt,now,48*hour))},{headers:{'Cache-Control':'public, max-age=30, s-maxage=60'}});
}

// Run the legacy jobs on their original quarter hours only. Extra ticks must
// never multiply billing, notification, model, or payment jobs.
export async function wireTick(env:Env,time:number){
 try{await refreshWire(env,time)}catch{console.warn('[news-wire] update failed')}
}
