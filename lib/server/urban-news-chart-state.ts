/**
 * Chart lane state (plan of 3 Dec 2026, Group B).
 *
 * A snapshot of every automatic chart market is kept in urban_news_chart_state so
 * that only a real change on Apple Music's chart can create a story:
 *  - the market's No. 1 changes;
 *  - a Kenyan, Ugandan or Tanzanian act enters a market's top 10 for the first time;
 *  - a song reaches a new peak of No. 3 or better.
 * The first snapshot of a market only seeds the table ("first seen" is not "new").
 *
 * Everything in this file except the small SQL helpers at the end is pure, so the
 * rules are unit-tested against recorded chart fixtures.
 */
import {NEWS_MARKETS} from '@/lib/shared/news-preferences';
import type {DiscoveredNews,NewsChartContext,NewsEvidence,UrbanNewsDraft} from '@/lib/shared/urban-news';
import {q,qSchema} from './db';
import {marketChartUrl} from './urban-news-market-sources';

/** At most this many new chart stories a Nairobi day; `dailyPublicationLimit` stays a ceiling above it. */
export const CHART_DAILY_STORY_CAP=4;
/** In-place updates a Nairobi day, across all chart stories. */
export const CHART_DAILY_UPDATE_CAP=8;
/** Each market is fetched about once an hour (the scheduler ticks every 15 minutes or less). */
export const CHART_FETCH_INTERVAL_MINUTES=55;
/** Update lines kept at the top of one story. */
const MAX_UPDATE_LINES=5;
export const CHART_DISCLOSURE='Source: Apple Music’s public chart data.';

// ---------------------------------------------------------------- parsing

/** Artist, track and position from the title chartRows() builds from Apple's own feed row. */
export function parseChartTitle(title:string):{artist:string;track:string;position:number}|null{
 const ranked=/^(.+)’s “(.+)” ranks No\. (\d{1,2}) on Apple Music’s .+ songs chart$/u.exec(title);
 if(ranked)return {artist:ranked[1],track:ranked[2],position:Number(ranked[3])};
 const lead=/^(.+)’s “(.+)” leads Apple Music’s .+ songs chart$/u.exec(title);
 return lead?{artist:lead[1],track:lead[2],position:1}:null;
}
export type ChartEntry={market:string;trackId:string;albumId:string|null;artist:string;track:string;position:number;url:string;observedAt:string;lead:DiscoveredNews};
/** Apple catalogue ids from a song link: `/xx/album/<slug>/<album id>?i=<track id>`. */
export function appleSongIds(url:string):{trackId:string|null;albumId:string|null}{
 try{const parsed=new URL(url);const album=/\/album\/[^/]+\/(\d{1,24})$/.exec(parsed.pathname)?.[1]??null;const track=parsed.searchParams.get('i');return {trackId:track&&/^\d{1,24}$/.test(track)?track:null,albumId:album}}catch{return {trackId:null,albumId:null}}
}
export function chartEntries(market:string,rows:DiscoveredNews[]):ChartEntry[]{
 const seen=new Set<string>();
 return rows.flatMap(lead=>{
  const song=parseChartTitle(lead.title),ids=appleSongIds(lead.url);
  if(!song||!ids.trackId||seen.has(ids.trackId)||song.position<1||song.position>10)return [];
  seen.add(ids.trackId);
  return [{market,trackId:ids.trackId,albumId:ids.albumId,artist:song.artist,track:song.track,position:song.position,url:lead.url,observedAt:lead.observedAt,lead}];
 });
}
/** Event keys in the shared C1 format (lib/shared/news-event-key.ts): one key per song across all markets. */
export const chartEventKey=(trackId:string)=>'chart|'+trackId;
export const albumEventKey=(albumId:string)=>'album|'+albumId;

// ---------------------------------------------------------------- copy helpers

/** "Stevens’", "Bien’s". */
export function possessive(name:string):string{return /s$/i.test(name.trim())?name.trim()+'’':name.trim()+'’s'}
const named=(artist:string,track:string)=>possessive(artist)+' “'+track+'”';
const definiteArticle=new Set(['US','GB','NL','AE','PH','CZ','DO','BS','GM','CD','CG','CF','KM','MV','MH','SB','SC','VA']);
const regionName=new Intl.DisplayNames(['en'],{type:'region',fallback:'code'});
export function marketPlace(code:string){
 const name=NEWS_MARKETS.find(m=>m.code===code)?.name??(/^[A-Z]{2}$/.test(code)?regionName.of(code)??code:code);
 return (definiteArticle.has(code)?'the ':'')+name;
}
const longDate=new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:'Africa/Nairobi'});
const shortDate=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'Africa/Nairobi'});
const dayKey=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Africa/Nairobi'});
/** "1 December 2026" (no raw ISO dates in reader copy). */
export const humanDate=(iso:string)=>longDate.format(new Date(iso));
export const nairobiDay=(iso:string)=>dayKey.format(new Date(iso));
/** Apple's row as a source title, with a correct possessive ("Stevens’", not "Stevens’s"). */
export const chartSourceTitle=(entry:Pick<ChartEntry,'artist'|'track'|'position'|'market'>)=>named(entry.artist,entry.track)+' ranks No. '+entry.position+' on Apple Music’s '+regionName.of(entry.market)+' songs chart';
const list=(items:string[])=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items.at(-1);

/**
 * Kenyan, Ugandan and Tanzanian music acts (credited artist names as Apple lists them).
 * A starter list from the engine watch-list; the owner extends it. Used only for the
 * "first time in a top 10" trigger.
 */
export const EAST_AFRICAN_CHART_ARTISTS:Readonly<Record<string,'KE'|'UG'|'TZ'>>={
 'bien':'KE','sauti sol':'KE','khaligraph jones':'KE','nyashinski':'KE','otile brown':'KE','nadia mukami':'KE','akothee':'KE','willy paul':'KE','bahati':'KE','wahu':'KE',
 'nameless':'KE','jua cali':'KE','mejja':'KE','femi one':'KE','savara':'KE','wakadinali':'KE','nviiri the storyteller':'KE','bensoul':'KE','fena gitu':'KE','sanaipei tande':'KE',
 'avril':'KE','ssaru':'KE','trio mio':'KE','mbuzi gang':'KE','boutross':'KE','coster ojwang':'KE','nikita kering':'KE','bey t':'KE','charisma':'KE','iyanii':'KE','toxic lyrikali':'KE',
 'diamond platnumz':'TZ','harmonize':'TZ','zuchu':'TZ','rayvanny':'TZ','alikiba':'TZ','ali kiba':'TZ','nandy':'TZ','marioo':'TZ','jux':'TZ','mbosso':'TZ','lady jaydee':'TZ','vanessa mdee':'TZ','ibraah':'TZ','kusah':'TZ','d voice':'TZ','jay melody':'TZ','phina':'TZ',
 'eddy kenzo':'UG','sheebah':'UG','azawi':'UG','jose chameleone':'UG','bebe cool':'UG','spice diana':'UG','joshua baraka':'UG','vinka':'UG','winnie nwagi':'UG','fik fameica':'UG','racheal magoola':'UG',
};
export function creditedArtists(artist:string):string[]{
 return artist.split(/\s*,\s*|\s+&\s+|\s+(?:feat\.?|ft\.?|featuring|x|and|na)\s+/i).map(name=>name.trim()).filter(Boolean);
}
export function eastAfricanArtist(artist:string):{name:string;country:'KE'|'UG'|'TZ'}|null{
 for(const name of creditedArtists(artist)){const country=EAST_AFRICAN_CHART_ARTISTS[name.toLowerCase()];if(country)return {name,country}}
 return null;
}

// ---------------------------------------------------------------- state and triggers

export type ChartStateRow={market:string;trackId:string;albumId:string|null;artist:string;track:string;url:string;position:number|null;previousPosition:number|null;peak:number;daysOn:number;firstSeen:string;lastSeen:string;lastStoryAt:string|null;sinceSeed:boolean};
export type ChartTriggerKind='new_no1'|'new_peak'|'first_top10';
export type ChartTrigger={kind:ChartTriggerKind;entry:ChartEntry;previous:number|null;peakBefore:number|null;state:ChartStateRow;displaced:{artist:string;track:string}|null;leader:{artist:string;track:string}|null};
const TRIGGER_ORDER:Record<ChartTriggerKind,number>={new_no1:0,new_peak:1,first_top10:2};
/** Kenya first, then the other East African editions. */
export const MARKET_ORDER=['KE','UG','TZ','NG','SO'];
const marketRank=(market:string)=>{const index=MARKET_ORDER.indexOf(market);return index<0?MARKET_ORDER.length:index};

/** The market's rows after this snapshot, including songs that dropped off (position null). */
export function nextChartState(previous:ChartStateRow[],entries:ChartEntry[],seeded:boolean):ChartStateRow[]{
 const before=new Map(previous.map(row=>[row.trackId,row])),now=new Set(entries.map(entry=>entry.trackId));
 const rows=entries.map((entry):ChartStateRow=>{
  const row=before.get(entry.trackId);
  return {market:entry.market,trackId:entry.trackId,albumId:entry.albumId,artist:entry.artist,track:entry.track,url:entry.url,position:entry.position,
   previousPosition:row?row.position:null,peak:row?Math.min(row.peak,entry.position):entry.position,
   daysOn:row?row.daysOn+(nairobiDay(row.lastSeen)!==nairobiDay(entry.observedAt)?1:0):1,
   firstSeen:row?.firstSeen??entry.observedAt,lastSeen:entry.observedAt,lastStoryAt:row?.lastStoryAt??null,sinceSeed:row?row.sinceSeed:!seeded};
 });
 for(const row of previous)if(!now.has(row.trackId)&&row.position!==null)rows.push({...row,previousPosition:row.position,position:null});
 return rows;
}

/** Only a change can create a story. An unseeded market never triggers anything. */
export function detectChartChanges(previous:ChartStateRow[],entries:ChartEntry[],seeded:boolean):ChartTrigger[]{
 if(!seeded||!entries.length)return [];
 const before=new Map(previous.map(row=>[row.trackId,row])),next=new Map(nextChartState(previous,entries,seeded).map(row=>[row.trackId,row]));
 const oldLeader=previous.find(row=>row.position===1)??null,leaderEntry=entries.find(entry=>entry.position===1)??null;
 const leader=leaderEntry?{artist:leaderEntry.artist,track:leaderEntry.track}:null;
 const triggers:ChartTrigger[]=[];
 for(const entry of entries){
  const row=before.get(entry.trackId),state=next.get(entry.trackId)!;
  const base={entry,previous:row?.position??null,peakBefore:row?.peak??null,state,leader};
  if(entry.position===1&&oldLeader?.trackId!==entry.trackId){triggers.push({...base,kind:'new_no1',displaced:oldLeader?{artist:oldLeader.artist,track:oldLeader.track}:null});continue}
  if(entry.position<=3&&(!row||row.peak>entry.position)){triggers.push({...base,kind:'new_peak',displaced:null});continue}
  if(!row&&eastAfricanArtist(entry.artist))triggers.push({...base,kind:'first_top10',displaced:null});
 }
 return triggers.sort((a,b)=>TRIGGER_ORDER[a.kind]-TRIGGER_ORDER[b.kind]||a.entry.position-b.entry.position);
}

/** Triggers for one song across markets, best first. A song gets one story across all markets. */
export type ChartTriggerGroup={trackId:string;triggers:ChartTrigger[]};
export function groupChartTriggers(triggers:ChartTrigger[]):ChartTriggerGroup[]{
 const groups=new Map<string,ChartTrigger[]>();
 for(const trigger of triggers){const list=groups.get(trigger.entry.trackId)??[];list.push(trigger);groups.set(trigger.entry.trackId,list)}
 const order=(a:ChartTrigger,b:ChartTrigger)=>TRIGGER_ORDER[a.kind]-TRIGGER_ORDER[b.kind]||marketRank(a.entry.market)-marketRank(b.entry.market)||a.entry.position-b.entry.position;
 return [...groups].map(([trackId,list])=>({trackId,triggers:list.sort(order)})).sort((a,b)=>order(a.triggers[0],b.triggers[0]));
}

// ---------------------------------------------------------------- decisions

/** A published chart story. `updatable` is false once a host has held, retracted or is re-editing it. */
export type ChartStoryRef={candidateId:string;slug:string;market:string;trackId:string|null;revision:number;draft:UrbanNewsDraft;publicView:Record<string,unknown>;updatable:boolean};
export type ChartDecisionContext={
 /** Existing chart story per Apple track id (any market, any day). */
 storyByTrack:Map<string,ChartStoryRef>;
 /** Today's (Nairobi) new chart story per market. */
 marketStoryToday:Map<string,ChartStoryRef>;
 storiesToday:number;dailyCap:number;
 /** C2: event keys already covered by a brief. */
 briefKeys:{has(key:string):boolean};
 /** Tracks whose event another lane (engine, brief) has claimed (C4). */
 otherLane:Set<string>;
 /** `market|track|trigger` already acted on today (story or update): retries never repeat a line. */
 done:Set<string>;
};
export const doneKey=(market:string,trackId:string,kind:string)=>market+'|'+trackId+'|'+kind;
export type ChartAction=
 |{type:'create';trigger:ChartTrigger;group:ChartTriggerGroup}
 |{type:'update';trigger:ChartTrigger;group:ChartTriggerGroup;story:ChartStoryRef;reason:'same_song'|'same_market_day'}
 |{type:'skip';trigger:ChartTrigger;group:ChartTriggerGroup;reason:'done'|'held'|'brief'|'other_lane'|'daily_cap'};
export function decideChartAction(input:ChartTriggerGroup,context:ChartDecisionContext):ChartAction{
 const pending=input.triggers.filter(trigger=>!context.done.has(doneKey(trigger.entry.market,trigger.entry.trackId,trigger.kind)));
 if(!pending.length)return {type:'skip',trigger:input.triggers[0],group:input,reason:'done'};
 const group={...input,triggers:pending},first=pending[0],{entry}=first;
 const story=context.storyByTrack.get(group.trackId);
 if(story)return story.updatable?{type:'update',trigger:first,group,story,reason:'same_song'}:{type:'skip',trigger:first,group,reason:'held'};
 if(context.briefKeys.has(chartEventKey(entry.trackId))||entry.albumId&&context.briefKeys.has(albumEventKey(entry.albumId)))return {type:'skip',trigger:first,group,reason:'brief'};
 if(context.otherLane.has(group.trackId))return {type:'skip',trigger:first,group,reason:'other_lane'};
 const open=pending.find(trigger=>!context.marketStoryToday.has(trigger.entry.market));
 if(!open){const today=context.marketStoryToday.get(first.entry.market)!;return today.updatable?{type:'update',trigger:first,group,story:today,reason:'same_market_day'}:{type:'skip',trigger:first,group,reason:'held'}}
 if(context.storiesToday>=context.dailyCap)return {type:'skip',trigger:open,group,reason:'daily_cap'};
 return {type:'create',trigger:open,group};
}

// ---------------------------------------------------------------- story copy

/** C3 `chart` block (lib/shared/urban-news.ts). */
export type ChartStoryBlock=NewsChartContext;
export type ChartStoryExtras={eventKey:string;storyType:'chart';whyItMatters:string;chart:ChartStoryBlock;relatedSlugs?:string[]};
/** Current positions of one song in the other automatic markets (fresh snapshot first, then stored state). */
export type MarketPositions=Map<string,Map<string,number>>;
export function otherMarketPositions(positions:MarketPositions,trackId:string,market:string):{market:string;position:number}[]{
 return MARKET_ORDER.filter(code=>code!==market).flatMap(code=>{const position=positions.get(code)?.get(trackId);return position?[{market:code,position}]:[]});
}
const placeList=(others:{market:string;position:number}[])=>list(others.map(other=>'No. '+other.position+' in '+marketPlace(other.market)));
export function chartBlock(state:ChartStateRow,others:{market:string;position:number}[]):ChartStoryBlock{
 return {market:state.market,position:state.position??0,...(state.previousPosition?{previous:state.previousPosition}:{}),peak:state.peak,daysOn:state.daysOn,otherMarkets:others};
}
export function whyItMatters(trigger:ChartTrigger):string{
 const {entry}=trigger,song=named(entry.artist,entry.track),place=marketPlace(entry.market);
 if(trigger.kind==='new_no1')return trigger.displaced?'A new No. 1: '+song+' has replaced '+named(trigger.displaced.artist,trigger.displaced.track)+' as the most-played song on Apple Music in '+place+'.':'A new No. 1: '+song+' is the most-played song on Apple Music in '+place+'.';
 if(trigger.kind==='new_peak')return song+' has reached a new high of No. '+entry.position+' on Apple Music in '+place+(trigger.previous?', up from No. '+trigger.previous:'')+'.';
 const act=eastAfricanArtist(entry.artist);
 return (act?act.name+' ('+marketPlace(act.country)+')':entry.artist)+' breaks into Apple Music’s top 10 in '+place+' for the first time with “'+entry.track+'”.';
}
export function chartHeadline(trigger:ChartTrigger):string{
 const {entry}=trigger,song=named(entry.artist,entry.track),place=marketPlace(entry.market);
 if(trigger.kind==='new_no1')return song+' is the new No. 1 on Apple Music in '+place;
 if(trigger.kind==='new_peak')return trigger.previous?song+' climbs to No. '+entry.position+' on Apple Music in '+place:song+' enters Apple Music’s '+place+' chart at No. '+entry.position;
 return song+' enters Apple Music’s top 10 in '+place+' at No. '+entry.position;
}
function evidenceFor(market:string,id:string,entry:Pick<ChartEntry,'observedAt'|'artist'|'track'|'position'>):NewsEvidence{
 return {id,url:marketChartUrl(market),publisher:'Apple Music',title:'Apple Music most-played songs: '+marketPlace(market),observedAt:entry.observedAt,publishedAt:null,
  excerpt:named(entry.artist,entry.track)+' at No. '+entry.position+' in the chart snapshot dated '+humanDate(entry.observedAt)+'.',rights:'public_facts',role:'primary',independenceKey:'music.apple.com',checked:true};
}
/** A first-party chart story: Apple's own rankings plus our snapshot history. No other publisher's text. The C3 fields ride on the draft. */
export function chartStoryDraft(trigger:ChartTrigger,positions:MarketPositions):{draft:UrbanNewsDraft;extras:ChartStoryExtras}{
 const {entry,state}=trigger,song=named(entry.artist,entry.track),place=marketPlace(entry.market),date=humanDate(entry.observedAt);
 const others=otherMarketPositions(positions,entry.trackId,entry.market);
 const lead=trigger.kind==='new_no1'
  ?song+' is the new No. 1 on Apple Music’s most-played songs chart in '+place+', according to Apple’s '+date+' update.'+(trigger.displaced?' It takes the top spot from '+named(trigger.displaced.artist,trigger.displaced.track)+'.':'')+(trigger.previous?' It was No. '+trigger.previous+' in the previous update.':'')
  :trigger.kind==='new_peak'
   ?(trigger.previous?song+' has climbed to No. '+entry.position+' on Apple Music’s most-played songs chart in '+place+', its highest position so far, in Apple’s '+date+' update. It was No. '+trigger.previous+' in the previous update.'
    :song+' enters Apple Music’s most-played songs chart in '+place+' at No. '+entry.position+' in Apple’s '+date+' update.')
   :song+' has entered Apple Music’s top 10 most-played songs in '+place+' at No. '+entry.position+', in Apple’s '+date+' update.';
 const history='It has been on the chart for '+(state.sinceSeed?'at least ':'')+state.daysOn+' day'+(state.daysOn===1?'':'s')+', with a peak of No. '+state.peak+'.';
 const body=[lead,history];
 const evidence:NewsEvidence[]=[{...evidenceFor(entry.market,'discovery',entry),title:chartSourceTitle(entry)}];
 const claims=[{text:lead,evidenceIds:['discovery']},{text:history,evidenceIds:['discovery']}];
 if(others.length){
  const line='In our other markets it is '+placeList(others)+'.';body.push(line);
  for(const other of others)evidence.push(evidenceFor(other.market,'chart-'+other.market,{...entry,position:other.position}));
  claims.push({text:line,evidenceIds:others.map(other=>'chart-'+other.market)});
 }
 if(entry.position!==1&&trigger.leader){const line='The chart is led by '+named(trigger.leader.artist,trigger.leader.track)+'.';body.push(line);claims.push({text:line,evidenceIds:['discovery']})}
 body.push('The ranking counts plays on Apple Music in '+place+' only. It does not measure radio, sales or other streaming services.');
 const extras:ChartStoryExtras={eventKey:chartEventKey(entry.trackId),storyType:'chart',whyItMatters:whyItMatters(trigger),chart:chartBlock(state,others)};
 const draft:UrbanNewsDraft={headline:chartHeadline(trigger),dek:song+' is No. '+entry.position+' on Apple Music’s most-played songs chart in '+place+' for '+date+'.',body,category:'music',country:entry.market,
  verification:'attributed',subjectKind:'organization',risk:'routine',evidence,claims,image:'',imageAlt:'',imageRights:'none',author:'Urban News',disclosure:CHART_DISCLOSURE,...extras};
 return {draft,extras};
}

/** "Update 3 Dec: now No. 2 in Kenya; also No. 3 in Nigeria." */
export function chartUpdateLine(action:Extract<ChartAction,{type:'update'}>,positions:MarketPositions,at:string):string{
 const {trigger,story}=action,{entry}=trigger,stamp='Update '+shortDate.format(new Date(at))+': ';
 if(action.reason==='same_song'){
  const others=otherMarketPositions(positions,entry.trackId,entry.market);
  return stamp+'now No. '+entry.position+' in '+marketPlace(entry.market)+(others.length?'; also '+placeList(others):'')+'.';
 }
 const verb=trigger.kind==='new_no1'?'has taken No. 1':trigger.kind==='new_peak'?'has climbed to No. '+entry.position:'has entered the top 10 at No. '+entry.position;
 const own=story.trackId?positions.get(story.market)?.get(story.trackId):undefined;
 return stamp+named(entry.artist,entry.track)+' '+verb+' in '+marketPlace(entry.market)+(own?'; this song is now No. '+own:'')+'.';
}
/** The story's draft with the update line on top (older update lines kept, oldest dropped past five). */
export function updatedChartDraft(story:ChartStoryRef,action:Extract<ChartAction,{type:'update'}>,line:string):UrbanNewsDraft{
 const {entry}=action.trigger,draft=story.draft;
 const evidenceId=entry.market===draft.country&&draft.evidence.some(row=>row.id==='discovery')?'discovery':'chart-'+entry.market;
 const evidence=draft.evidence.filter(row=>row.id!==evidenceId||evidenceId==='discovery');
 if(evidenceId!=='discovery')evidence.push(evidenceFor(entry.market,evidenceId,entry));
 const updates=draft.body.filter(paragraph=>paragraph.startsWith('Update ')),rest=draft.body.filter(paragraph=>!paragraph.startsWith('Update '));
 const kept=[line,...updates].slice(0,MAX_UPDATE_LINES);
 const claims=[{text:line,evidenceIds:[evidenceId]},...draft.claims.filter(claim=>!claim.text.startsWith('Update ')||kept.includes(claim.text))];
 return {...draft,body:[...kept,...rest],evidence,claims,disclosure:CHART_DISCLOSURE};
}

// ---------------------------------------------------------------- storage

export const CHART_STATE_SCHEMA=[
 `CREATE TABLE IF NOT EXISTS urban_news_chart_state(market TEXT NOT NULL,track_id TEXT NOT NULL,album_id TEXT,artist TEXT NOT NULL,track TEXT NOT NULL,url TEXT NOT NULL,
  position SMALLINT CHECK(position BETWEEN 1 AND 100),previous_position SMALLINT,peak SMALLINT NOT NULL,days_on INTEGER NOT NULL DEFAULT 1,
  first_seen TIMESTAMPTZ NOT NULL,last_seen TIMESTAMPTZ NOT NULL,last_story_at TIMESTAMPTZ,since_seed BOOLEAN NOT NULL DEFAULT false,PRIMARY KEY(market,track_id))`,
 'CREATE INDEX IF NOT EXISTS urban_news_chart_state_track ON urban_news_chart_state(track_id)',
 `CREATE TABLE IF NOT EXISTS urban_news_chart_snapshots(market TEXT PRIMARY KEY,observed_at TIMESTAMPTZ NOT NULL,fetched_at TIMESTAMPTZ NOT NULL,seeded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp())`,
 `CREATE TABLE IF NOT EXISTS urban_news_chart_stories(id BIGSERIAL PRIMARY KEY,candidate_id UUID NOT NULL,market TEXT NOT NULL,track_id TEXT NOT NULL,position SMALLINT NOT NULL,
  publication_day DATE NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('story','update')),trigger TEXT NOT NULL,reason TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp())`,
 // UNIQUE(market, publication_day): one new chart story per market per Nairobi day (and so never the same market and rank twice).
 "CREATE UNIQUE INDEX IF NOT EXISTS urban_news_chart_story_market_day ON urban_news_chart_stories(market,publication_day) WHERE kind='story'",
 "CREATE UNIQUE INDEX IF NOT EXISTS urban_news_chart_story_rank_day ON urban_news_chart_stories(market,publication_day,position) WHERE kind='story'",
 // One story per song across all markets; later changes update it in place.
 "CREATE UNIQUE INDEX IF NOT EXISTS urban_news_chart_story_track ON urban_news_chart_stories(track_id) WHERE kind='story'",
 "CREATE UNIQUE INDEX IF NOT EXISTS urban_news_chart_update_once ON urban_news_chart_stories(candidate_id,publication_day,market,track_id,trigger) WHERE kind='update'",
];
let ready:Promise<void>|null=null;
export function ensureChartStateSchema():Promise<void>{return ready??(ready=qSchema(CHART_STATE_SCHEMA).catch(error=>{ready=null;throw error}))}

type SnapshotRow={market:string;observed_at:string;fetched_at:string};
/** Markets not fetched in the last hour. */
export async function dueChartMarkets(markets:readonly string[]):Promise<{due:string[];observed:Map<string,string>}>{
 const rows=await q<SnapshotRow>(`SELECT market,observed_at,fetched_at FROM urban_news_chart_snapshots WHERE market=ANY($1::text[])`,[[...markets]]);
 const observed=new Map(rows.map(row=>[row.market,new Date(row.observed_at).toISOString()]));
 const fresh=new Set(rows.filter(row=>Date.parse(String(row.fetched_at))>Date.now()-CHART_FETCH_INTERVAL_MINUTES*60_000).map(row=>row.market));
 return {due:markets.filter(market=>!fresh.has(market)),observed};
}
type StateDbRow={market:string;track_id:string;album_id:string|null;artist:string;track:string;url:string;position:number|string|null;previous_position:number|string|null;peak:number|string;days_on:number|string;first_seen:string;last_seen:string;last_story_at:string|null;since_seed:boolean};
const iso=(value:string|null)=>value===null?null:new Date(value).toISOString();
const num=(value:number|string|null)=>value===null?null:Number(value);
/** Current rows of the given markets plus every on-chart row elsewhere (for side-by-side positions). */
export async function loadChartState(markets:readonly string[]):Promise<ChartStateRow[]>{
 const rows=await q<StateDbRow>(`SELECT market,track_id,album_id,artist,track,url,position,previous_position,peak,days_on,first_seen,last_seen,last_story_at,since_seed
  FROM urban_news_chart_state WHERE market=ANY($1::text[]) OR position IS NOT NULL`,[[...markets]]);
 return rows.map(row=>({market:row.market,trackId:row.track_id,albumId:row.album_id,artist:row.artist,track:row.track,url:row.url,position:num(row.position),previousPosition:num(row.previous_position),
  peak:Number(row.peak),daysOn:Number(row.days_on),firstSeen:iso(row.first_seen)!,lastSeen:iso(row.last_seen)!,lastStoryAt:iso(row.last_story_at),sinceSeed:row.since_seed===true}));
}
/** Upserts one market's rows and its snapshot marker. `storied` tracks get last_story_at=now(). */
export async function saveChartState(market:string,observedAt:string,rows:ChartStateRow[],storied:string[]):Promise<void>{
 await q(`WITH input AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(track_id TEXT,album_id TEXT,artist TEXT,track TEXT,url TEXT,position SMALLINT,previous_position SMALLINT,peak SMALLINT,days_on INTEGER,first_seen TIMESTAMPTZ,last_seen TIMESTAMPTZ,last_story_at TIMESTAMPTZ,since_seed BOOLEAN)
  ), saved AS (
   INSERT INTO urban_news_chart_state(market,track_id,album_id,artist,track,url,position,previous_position,peak,days_on,first_seen,last_seen,last_story_at,since_seed)
   SELECT $1,track_id,album_id,artist,track,url,position,previous_position,peak,days_on,first_seen,last_seen,CASE WHEN track_id=ANY($4::text[]) THEN clock_timestamp() ELSE last_story_at END,since_seed FROM input
   ON CONFLICT(market,track_id) DO UPDATE SET album_id=excluded.album_id,artist=excluded.artist,track=excluded.track,url=excluded.url,position=excluded.position,previous_position=excluded.previous_position,
    peak=excluded.peak,days_on=excluded.days_on,last_seen=excluded.last_seen,last_story_at=COALESCE(excluded.last_story_at,urban_news_chart_state.last_story_at)
   RETURNING track_id
  ) INSERT INTO urban_news_chart_snapshots(market,observed_at,fetched_at) VALUES($1,$3::timestamptz,clock_timestamp())
  ON CONFLICT(market) DO UPDATE SET observed_at=GREATEST(urban_news_chart_snapshots.observed_at,excluded.observed_at),fetched_at=excluded.fetched_at`,
 [market,JSON.stringify(rows.map(row=>({track_id:row.trackId,album_id:row.albumId,artist:row.artist,track:row.track,url:row.url,position:row.position,previous_position:row.previousPosition,peak:row.peak,days_on:row.daysOn,first_seen:row.firstSeen,last_seen:row.lastSeen,last_story_at:row.lastStoryAt,since_seed:row.sinceSeed}))),observedAt,storied]);
}
/** An unchanged (or older) chart only refreshes the fetch time. */
export async function touchChartSnapshot(market:string):Promise<void>{
 await q('UPDATE urban_news_chart_snapshots SET fetched_at=clock_timestamp() WHERE market=$1',[market]);
}
