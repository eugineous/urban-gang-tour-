import type {NewsEditionId,NewsPreferences} from './news-preferences';
export type NewsRankReason='home_market'|'followed_market'|'topic'|'global'|'confirmed'|'recent'|'latest'|'diversity';
export type RankableNews={slug?:string;id?:string;headline:string;section?:string;newsCountry?:string;newsVerification?:string;datePublished?:string;date?:string;published?:boolean;status?:string};

/** Explicit inputs only. The caller must supply the existing eligible public DTOs. */
export function rankPublicNews<T extends RankableNews>(items:readonly T[],prefs:NewsPreferences,now:number):{item:T;reasons:NewsRankReason[]}[]{
 const seen=new Set<string>();
 const ranked=items.flatMap(item=>{
  const id=item.slug||item.id,time=Date.parse(item.datePublished||item.date||'');
  if(!id||seen.has(id)||item.published===false||item.status&&item.status!=='published'||!Number.isFinite(time)||time>now)return [];
  seen.add(id);const country=item.newsCountry||'',reasons:NewsRankReason[]=[];let score=0;
  if(country===prefs.homeMarket){score+=30;reasons.push('home_market')}
  else if(prefs.followedMarkets.includes(country as never)){score+=20;reasons.push('followed_market')}
  if(prefs.topics.includes(item.section as never)){score+=10;reasons.push('topic')}
  if(country==='Global'){score+=5;reasons.push('global')}
  if(item.newsVerification==='confirmed'){score+=10;reasons.push('confirmed')}
  else if(item.newsVerification==='attributed')score+=6;
  const age=Math.max(0,now-time);score+=12*Math.exp(-age/(7*86400000));if(age<2*86400000)reasons.push('recent');
  if(!reasons.length)reasons.push('latest');
  return [{item,reasons,score,time,id,country,category:item.section||''}];
 }).sort((a,b)=>b.score-a.score||b.time-a.time||a.id.localeCompare(b.id));
 const output:typeof ranked=[];
 while(ranked.length&&output.length<24){
  const lastCountry=output.slice(-4),lastTopic=output.slice(-3);
  const country=lastCountry.length===4&&lastCountry.every(row=>row.country===lastCountry[0].country)?lastCountry[0].country:null;
  const topic=lastTopic.length===3&&lastTopic.every(row=>row.category===lastTopic[0].category)?lastTopic[0].category:null;
  let index=country!==null||topic!==null?ranked.findIndex(row=>(country===null||row.country!==country)&&(topic===null||row.category!==topic)):0;
  if(index<0&&country!==null)index=ranked.findIndex(row=>row.country!==country);
  if(index<0)index=0;
  const [next]=ranked.splice(index,1);if(index>0)next.reasons=[...next.reasons,'diversity'];output.push(next);
 }
 return output.concat(ranked).map(({item,reasons})=>({item,reasons}));
}

/** A missing-coverage fallback means literal newest-first, not weighted ranking. */
export function selectNewsEdition<T extends RankableNews>(items:readonly T[],prefs:NewsPreferences,now:number){
 const ranked=rankPublicNews(items,prefs,now);
 const matchingCoverage=ranked.some(row=>row.reasons.some(reason=>reason==='home_market'||reason==='followed_market'||reason==='topic'));
 if(matchingCoverage)return{ranked,matchingCoverage};
 return{matchingCoverage,ranked:ranked.sort((a,b)=>Date.parse(b.item.datePublished||b.item.date||'')-Date.parse(a.item.datePublished||a.item.date||'')||(a.item.slug||a.item.id||'').localeCompare(b.item.slug||b.item.id||'')).map(row=>({item:row.item,reasons:['latest'] as NewsRankReason[]}))};
}
type RankableStory = {
  href:string;
  headline:string;
  section:string;
  datePublished:string;
  sourceCount:number;
  newsVerification?:string;
  sourceDate?:string;
  kind?:string;
  /** Post slug or brief id: the id the read beacon counts. */
  slug?:string;
  /** An automated chart story (at most one in Top Stories). */
  chart?:boolean;
};

const HOUR = 3600_000;

/** Anonymous engaged-read totals for one story (lib/server/news-reads.ts): decayed score and the last 24 hours' count. */
export type StoryReads={score:number;last24h:number};
/** Below this many reads in 24 hours a story is ranked by the editorial formula alone. */
export const TRENDING_MIN_READS=20;
const EDITORIAL_MAX=70+3*12+12;
export type TrendingOptions={
  limit?:number;
  /** Hrefs already shown on the page (Top Stories, the headline strip): never repeated in Trending. */
  exclude?:Iterable<string>;
  /** Reads by story slug/id. Missing or thin counts fall back to the editorial score. */
  reads?:ReadonlyMap<string,StoryReads>;
};

/**
 * Trending: stories reported within the past week. The editorial score is
 * freshness plus independent sources and confirmation. A story with at least
 * TRENDING_MIN_READS engaged reads in 24 hours blends 0.7 of its share of the
 * busiest story's decayed reads with 0.3 of its editorial score. Reads are
 * anonymous hourly totals; nothing about a reader is used.
 */
export function rankTrending<T extends RankableStory>(stories:readonly T[],now:number,options:number|TrendingOptions=5):T[]{
  const {limit=5,exclude=[],reads}=typeof options==='number'?{limit:options}:options;
  const excluded=new Set(exclude);
  const eligible=stories.flatMap(story=>{
    const published=Date.parse(story.datePublished);
    const sourceDate=story.sourceDate?Date.parse(story.sourceDate):published;
    const age=(now-Math.min(published,sourceDate))/HOUR;
    if(excluded.has(story.href)||!Number.isFinite(age)||age<0||age>7*24||published>now||sourceDate>now||story.kind==='feature'||story.sourceCount<1||story.newsVerification==='developing')return [];
    const editorial=70*Math.exp(-age/36)+Math.min(story.sourceCount-1,3)*12+(story.newsVerification==='confirmed'?12:0);
    const read=story.slug?reads?.get(story.slug):undefined;
    return [{story,editorial,read:read&&read.last24h>=TRENDING_MIN_READS?read.score:null}];
  });
  const busiest=Math.max(0,...eligible.map(row=>row.read??0));
  const ranked=eligible.map(row=>{
    const editorial=row.editorial/EDITORIAL_MAX*100;
    return {story:row.story,score:row.read!==null&&busiest>0?0.7*(row.read/busiest*100)+0.3*editorial:editorial};
  }).sort((a,b)=>b.score-a.score||a.story.href.localeCompare(b.story.href));
  const result:T[]=[];
  const seen=new Set<string>();
  for(const {story} of ranked){
    const topic=story.headline.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    if(seen.has(story.href)||seen.has(topic))continue;
    seen.add(story.href);seen.add(topic);
    result.push(story);
    if(result.length===limit)break;
  }
  return result;
}

/** A story whose source is older than this can never lead the front. */
export const LEAD_MAX_SOURCE_AGE=7*24*HOUR;
/** Chart stories allowed in Top Stories. */
export const TOP_CHART_LIMIT=1;

// A pick changes placement only. Match an already-public story, never fetch
// a record by slug or revive one filtered out of the edition.
export function kenyaLeadPick(story:{slug?:string;datePublished?:unknown;sourceDate?:string;chart?:boolean;kind?:string;newsVerification?:string},now:number){
  if(story.slug!=='nikita-kering-skips-wizkid-show-after-soundcheck-snub-ad2dcce0'||story.chart||story.kind==='feature'||story.newsVerification==='developing')return false;
  const published=Date.parse(String(story.datePublished));
  const source=story.sourceDate?Date.parse(story.sourceDate):published;
  return published>=Date.parse('2026-12-15T05:00:00Z')&&published<=now&&source<=now&&now-source<=LEAD_MAX_SOURCE_AGE
    &&now<Date.parse('2026-12-17T00:00:00+03:00');
}

type FrontStory=Pick<RankableStory,'href'|'section'|'kind'|'sourceDate'|'datePublished'|'chart'|'slug'|'newsVerification'>
  & {headline?:string;summary?:string;authorSlug?:string};
const cultureDesk=/^(music|culture|screen|film|style|fashion|creators|celebrity|events?|entertainment)$/i;
const localAngle=/\b(?:kenya(?:n|ns)?|nairobi|eldoret|kisumu|nakuru|mombasa|naivasha|machakos|kiambu|thika|malindi|kilifi|kakamega|detty dezemba)\b/i;

/** Kenya gives recent local culture priority over a country tag alone.
 * A saved, non-compiled host credit takes precedence within that group.
 * Unselected items stay in the chronological list, including other desks. */
export function selectNewsFront<T extends FrontStory>(stories:readonly T[],feature=true,now?:number,edition?:NewsEditionId){
  if(!feature||!stories.length)return {top:[],latest:stories};
  const limit=Math.min(4,Math.max(1,Math.floor(stories.length/2)));
  const published=(story:T)=>Date.parse(story.datePublished);
  const sourceTime=(story:T)=>Date.parse(story.sourceDate||story.datePublished);
  const clock=now??Math.max(...stories.map(story=>published(story)||0));
  const score=(story:T)=>Math.exp(-(clock-published(story))/(24*HOUR))+0.5*Math.exp(-(clock-sourceTime(story))/(72*HOUR));
  const priority=(story:T)=>{
    if(edition!=='ke'||clock-published(story)>72*HOUR)return 0;
    const local=localAngle.test([story.headline,story.summary].join(' '));
    return (local?2:0)+(story.authorSlug?1:0);
  };
  const candidates=stories.filter(story=>story.kind!=='feature'&&story.newsVerification!=='developing'
    &&published(story)<=clock&&sourceTime(story)<=clock&&clock-Math.min(sourceTime(story),published(story))<=LEAD_MAX_SOURCE_AGE
    &&(edition!=='ke'||cultureDesk.test(story.section)||kenyaLeadPick(story,clock)))
    .sort((a,b)=>priority(b)-priority(a)||score(b)-score(a)||published(b)-published(a));
  const picked=edition==='ke'?candidates.find(story=>kenyaLeadPick(story,clock)):undefined;
  const lead=picked??candidates.find(story=>!story.chart)??candidates[0];
  if(!lead)return {top:[],latest:stories};
  let charts=lead.chart?1:0;
  const topics=new Set([lead.section.toLowerCase()]);
  const top=[lead];
  for(const story of candidates){
    if(top.length>=limit)break;
    const topic=story.section.toLowerCase();
    if(story===lead||topics.has(topic)||story.chart&&charts>=TOP_CHART_LIMIT)continue;
    if(edition==='ke'&&priority(story)<priority(candidates[0]))break;
    topics.add(topic);
    if(story.chart)charts++;
    top.push(story);
  }
  const selected=new Set(top.map(story=>story.href));
  for(const story of candidates){
    if(top.length>=limit)break;
    if(selected.has(story.href)||story.chart&&charts>=TOP_CHART_LIMIT)continue;
    if(story.chart)charts++;
    selected.add(story.href);
    top.push(story);
  }
  return {top,latest:stories.filter(story=>!selected.has(story.href))};
}
