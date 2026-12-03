import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({rows:vi.fn(),q:vi.fn(),briefs:vi.fn(),find:vi.fn(),claim:vi.fn(),touch:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:state.q,qSchema:vi.fn(async()=>{}),hasDb:()=>true}));
vi.mock('@/lib/server/editorial-schema',()=>({ensureEditorialSchema:async()=>{}}));
vi.mock('@/lib/server/urban-news-market-sources',()=>({marketChartUrl:(country:string)=>'https://rss.marketingtools.apple.com/api/v2/'+country.toLowerCase()+'/music/most-played/10/songs.json',fetchAutomaticChartRows:state.rows}));
vi.mock('@/lib/server/urban-news-briefs',()=>({getBriefEventKeys:state.briefs}));
vi.mock('@/lib/server/news-events',()=>({findEvent:state.find,claimEvent:state.claim,touchEvent:state.touch}));
import {AUTOMATIC_CHART_MARKETS,publishScheduledChartBrief} from '@/lib/server/urban-news-store';
import {chartEntries,chartStoryDraft,chartUpdateLine,decideChartAction,detectChartChanges,groupChartTriggers,nextChartState,possessive,updatedChartDraft,type ChartDecisionContext,type ChartStateRow,type ChartStoryRef,type MarketPositions} from '@/lib/server/urban-news-chart-state';
import {validateUrbanNewsDraft} from '@/lib/server/urban-news-policy';
import type {DiscoveredNews} from '@/lib/shared/urban-news';

const region=new Intl.DisplayNames(['en'],{type:'region'});
const row=(position:number,artist:string,track:string,id:string,country='KE',observedAt='2026-12-03T06:00:00.000Z'):DiscoveredNews=>({
 title:artist+'’s “'+track+'” ranks No. '+position+' on Apple Music’s '+region.of(country)+' songs chart',
 url:'https://music.apple.com/'+country.toLowerCase()+'/album/x/9'+id+'?i='+id,country,publisher:'Apple Music',language:'English',observedAt,provider:'market_chart'});
/** A recorded top 5 for Kenya; positions in order. */
const KE=(observedAt='2026-12-03T06:00:00.000Z',order=['101','102','103','104','105'])=>{
 const names:Record<string,[string,string]>={'101':['Bien','I’ll Be Okay'],'102':['Asake','Forgiveness'],'103':['Wizkid','Come Closer'],'104':['Tems','Love Me JeJe'],'105':['Sauti Sol','Suzanna'],'106':['Bien & Coster Ojwang','Kaumbete'],'107':['Cat Stevens','Wild World']};
 return order.map((id,index)=>row(index+1,names[id][0],names[id][1],id,'KE',observedAt));
};
const seed=(market:string,rows:DiscoveredNews[])=>nextChartState([],chartEntries(market,rows),false);
const positions=(...markets:[string,DiscoveredNews[]][]):MarketPositions=>new Map(markets.map(([market,rows])=>[market,new Map(chartEntries(market,rows).map(entry=>[entry.trackId,entry.position]))]));
const context=(over:Partial<ChartDecisionContext>={}):ChartDecisionContext=>({storyByTrack:new Map(),marketStoryToday:new Map(),storiesToday:0,dailyCap:4,briefKeys:new Map(),otherLane:new Set(),done:new Set(),...over});

beforeEach(()=>{for(const fn of Object.values(state))fn.mockReset();state.briefs.mockResolvedValue(new Map());state.find.mockResolvedValue(null);state.claim.mockResolvedValue({claimed:true,keys:1});state.touch.mockResolvedValue(true);vi.stubEnv('URBAN_NEWS_ENABLED','true')});
afterEach(()=>vi.unstubAllEnvs());

describe('chart triggers (recorded chart fixture)',()=>{
 it('seeds a market on its first snapshot without any trigger',()=>{
  expect(detectChartChanges([],chartEntries('KE',KE()),false)).toEqual([]);
  const seeded=seed('KE',KE());
  expect(seeded).toHaveLength(5);expect(seeded.every(row=>row.sinceSeed&&row.daysOn===1&&row.peak===row.position)).toBe(true);
 });
 it('an unchanged chart produces no story',()=>{
  const previous=seed('KE',KE());
  expect(detectChartChanges(previous,chartEntries('KE',KE('2026-12-03T07:00:00.000Z')),true)).toEqual([]);
 });
 it('walking down the chart is not news: a new No. 6 or a drop never triggers',()=>{
  const previous=seed('KE',KE());
  expect(detectChartChanges(previous,chartEntries('KE',KE('2026-12-03T07:00:00.000Z',['101','102','103','105','104'])),true)).toEqual([]);
 });
 it('a No. 1 change produces exactly one trigger',()=>{
  const previous=seed('KE',KE());
  const triggers=detectChartChanges(previous,chartEntries('KE',KE('2026-12-03T07:00:00.000Z',['102','101','103','104','105'])),true);
  expect(triggers.map(t=>[t.kind,t.entry.trackId])).toEqual([['new_no1','102']]);
  expect(triggers[0].displaced).toEqual({artist:'Bien',track:'I’ll Be Okay'});
 });
 it('a new peak of No. 3 or better triggers; a first top 10 for an East African act triggers',()=>{
  const previous=seed('KE',KE());
  const triggers=detectChartChanges(previous,chartEntries('KE',KE('2026-12-04T07:00:00.000Z',['101','102','104','103','106'])),true);
  expect(triggers.map(t=>[t.kind,t.entry.trackId])).toEqual([['new_peak','104'],['first_top10','106']]);
  const next=nextChartState(previous,chartEntries('KE',KE('2026-12-04T07:00:00.000Z',['101','102','104','103','106'])),true);
  expect(next.find(r=>r.trackId==='104')).toMatchObject({position:3,previousPosition:4,peak:3,daysOn:2});
  expect(next.find(r=>r.trackId==='105')).toMatchObject({position:null,previousPosition:5});
 });
});

describe('chart decisions and caps',()=>{
 const changed=()=>{const previous=seed('KE',KE());return detectChartChanges(previous,chartEntries('KE',KE('2026-12-03T07:00:00.000Z',['102','101','103','104','105'])),true)};
 const ref=(over:Partial<ChartStoryRef>={}):ChartStoryRef=>({candidateId:'00000000-0000-4000-8000-000000000001',slug:'bien-i-ll-be-okay-no-1-ke-apple-music-chart-00000000',market:'KE',trackId:'101',revision:2,draft:chartStoryDraft(changed()[0],new Map()).draft,publicView:{},updatable:true,...over});
 it('creates one story for a No. 1 change',()=>{
  const [group]=groupChartTriggers(changed());
  expect(decideChartAction(group,context()).type).toBe('create');
 });
 it('a second change in the same market that day updates that post instead of creating one',()=>{
  const [group]=groupChartTriggers(changed());
  const action=decideChartAction(group,context({marketStoryToday:new Map([['KE',ref()]]),storiesToday:1}));
  expect(action).toMatchObject({type:'update',reason:'same_market_day'});
 });
 it('a later change for a published song updates it in place (one story per song)',()=>{
  const [group]=groupChartTriggers(changed());
  expect(decideChartAction(group,context({storyByTrack:new Map([['102',ref({trackId:'102'})]])}))).toMatchObject({type:'update',reason:'same_song'});
  expect(decideChartAction(group,context({storyByTrack:new Map([['102',ref({trackId:'102',updatable:false})]])}))).toMatchObject({type:'skip',reason:'held'});
 });
 it('a track already covered by a brief produces no story (song or album key)',()=>{
  const [group]=groupChartTriggers(changed());
  expect(decideChartAction(group,context({briefKeys:new Map([['chart|102','/news/brief/2026-11-27/x']])}))).toMatchObject({type:'skip',reason:'brief'});
  expect(decideChartAction(group,context({briefKeys:new Map([['album|9102','/news/brief/2026-11-27/x']])}))).toMatchObject({type:'skip',reason:'brief'});
 });
 it('stops at the daily total, and never repeats a trigger already acted on today',()=>{
  const [group]=groupChartTriggers(changed());
  expect(decideChartAction(group,context({storiesToday:4}))).toMatchObject({type:'skip',reason:'daily_cap'});
  expect(decideChartAction(group,context({done:new Set(['KE|102|new_no1'])}))).toMatchObject({type:'skip',reason:'done'});
 });
 it('the same track in KE and NG makes one story that shows both positions',()=>{
  const ke=KE('2026-12-03T07:00:00.000Z',['102','101','103','104','105']);
  const ngPrev=[row(1,'Burna Boy','Higher','201','NG'),row(2,'Asake','Forgiveness','102','NG')];
  const ngNow=[row(1,'Asake','Forgiveness','102','NG','2026-12-03T07:00:00.000Z'),row(2,'Burna Boy','Higher','201','NG','2026-12-03T07:00:00.000Z')];
  const triggers=[...detectChartChanges(seed('KE',KE()),chartEntries('KE',ke),true),...detectChartChanges(seed('NG',ngPrev),chartEntries('NG',ngNow),true)];
  const groups=groupChartTriggers(triggers);
  expect(groups).toHaveLength(1);expect(groups[0].triggers.map(t=>t.entry.market)).toEqual(['KE','NG']);
  const action=decideChartAction(groups[0],context());
  expect(action).toMatchObject({type:'create'});
  const {draft}=chartStoryDraft(action.trigger,positions(['KE',ke],['NG',ngNow]));
  expect(draft.chart).toMatchObject({market:'KE',position:1,previous:2,otherMarkets:[{market:'NG',position:1}]});
  expect(draft.body.join(' ')).toContain('In our other markets it is No. 1 in Nigeria.');
  // and when Kenya already has today's story, the same song goes out for Nigeria instead
  expect(decideChartAction(groups[0],context({marketStoryToday:new Map([['KE',ref()]])}))).toMatchObject({type:'create',trigger:{entry:{market:'NG'}}});
 });
});

describe('chart story copy',()=>{
 it('is first-party, readable and passes the draft validator',()=>{
  const previous=seed('KE',KE());
  const ke=KE('2026-12-03T07:00:00.000Z',['107','101','103','104','105']);
  const [trigger]=detectChartChanges(previous,chartEntries('KE',ke),true);
  const {draft}=chartStoryDraft(trigger,positions(['KE',ke]));
  expect(draft.headline).toBe('Cat Stevens’ “Wild World” is the new No. 1 on Apple Music in Kenya');
  expect(JSON.stringify(draft)).not.toContain('Stevens’s');
  expect(draft.body.join(' ')+draft.dek).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  expect(draft.body.join(' ')).toContain('3 December 2026');
  expect(draft.disclosure).toBe('Source: Apple Music’s public chart data.');
  expect(draft.body.filter(p=>/Source:/.test(p))).toHaveLength(0);
  expect(draft.verification).toBe('attributed');
  expect(draft).toMatchObject({storyType:'chart',eventKey:'chart|107',whyItMatters:expect.stringContaining('A new No. 1')});
  expect(()=>validateUrbanNewsDraft(draft)).not.toThrow();
  expect(possessive('Bien')).toBe('Bien’s');expect(possessive('Stevens')).toBe('Stevens’');
 });
 it('writes a dated update line and keeps the draft valid',()=>{
  const previous=seed('KE',KE());
  const ke=KE('2026-12-03T07:00:00.000Z',['102','101','103','104','105']);
  const [trigger]=detectChartChanges(previous,chartEntries('KE',ke),true);
  const story:ChartStoryRef={candidateId:'00000000-0000-4000-8000-000000000001',slug:'s',market:'TZ',trackId:'102',revision:2,draft:{...chartStoryDraft(trigger,new Map()).draft,country:'TZ'},publicView:{},updatable:true};
  const action={type:'update' as const,trigger,group:{trackId:'102',triggers:[trigger]},story,reason:'same_song' as const};
  const line=chartUpdateLine(action,positions(['KE',ke],['NG',[row(3,'Asake','Forgiveness','102','NG')]]),'2026-12-03T09:00:00.000Z');
  expect(line).toBe('Update 3 Dec: now No. 1 in Kenya; also No. 3 in Nigeria.');
  const updated=updatedChartDraft(story,action,line);
  expect(updated.body[0]).toBe(line);expect(updated.evidence.some(e=>e.id==='chart-KE')).toBe(true);
  expect(()=>validateUrbanNewsDraft(updated)).not.toThrow();
 });
});

/** A small SQL router for the publish pass. */
function database(options:{snapshots?:{market:string;observed_at:string;fetched_at:string}[];chartState?:ChartStateRow[];refs?:unknown[]}={}){
 const calls:string[]=[];
 state.q.mockImplementation(async(sql:string)=>{
  calls.push(sql);
  if(sql.includes('FOR SHARE OF settings,lease')&&sql.trimStart().startsWith('SELECT'))return [{day_text:'2026-12-03',daily_cap:4}];
  if(sql.includes('FROM urban_news_chart_snapshots WHERE'))return options.snapshots??[];
  if(sql.includes('FROM urban_news_chart_state WHERE'))return (options.chartState??[]).map(r=>({market:r.market,track_id:r.trackId,album_id:r.albumId,artist:r.artist,track:r.track,url:r.url,position:r.position,previous_position:r.previousPosition,peak:r.peak,days_on:r.daysOn,first_seen:r.firstSeen,last_seen:r.lastSeen,last_story_at:r.lastStoryAt,since_seed:r.sinceSeed}));
  if(sql.includes('WITH refs AS'))return options.refs??[];
  if(sql.includes('FROM urban_news_chart_stories WHERE publication_day'))return [];
  if(sql.includes('INSERT INTO urban_news_candidates'))return [{id:'00000000-0000-4000-8000-00000000abcd',revision:1,live_revision:null,stage:'discovered',draft:{},draft_hash:'x',slug:null,published_at:null,correction_note:null,created_at:'2026-12-03T07:00:00Z',updated_at:'2026-12-03T07:00:00Z'}];
  if(sql.includes('UPDATE urban_news_candidates c SET source='))return [{revision:2}];
  if(sql.includes("'automatic_chart_publication'"))return [{id:'00000000-0000-4000-8000-00000000abcd'}];
  return [];
 });
 return calls;
}

describe('the publish pass',()=>{
 it('fetches every edition market once and seeds the state table on the first run without publishing',async()=>{
  const calls=database();
  state.rows.mockImplementation(async(market:string)=>market==='KE'?KE():[]);
  expect(await publishScheduledChartBrief(1,'lease',Math.floor(Date.now()/900000))).toBe(0);
  expect(state.rows.mock.calls.map(([market])=>market).sort()).toEqual([...AUTOMATIC_CHART_MARKETS].sort());
  expect(calls.some(sql=>sql.includes('INSERT INTO urban_news_chart_state'))).toBe(true);
  expect(calls.some(sql=>sql.includes('INSERT INTO posts'))).toBe(false);
  expect(calls.some(sql=>sql.includes('INSERT INTO urban_news_candidates'))).toBe(false);
 });
 it('does nothing between hourly fetches',async()=>{
  database({snapshots:AUTOMATIC_CHART_MARKETS.map(market=>({market,observed_at:'2026-12-03T06:00:00Z',fetched_at:new Date().toISOString()}))});
  expect(await publishScheduledChartBrief(1,'lease',0)).toBe(0);
  expect(state.rows).not.toHaveBeenCalled();
 });
 it('an unchanged chart publishes nothing; a No. 1 change publishes one story with the chart block',async()=>{
  const old=new Date(Date.now()-2*3600_000).toISOString();
  const snapshots=[{market:'KE',observed_at:'2026-12-03T06:00:00Z',fetched_at:old}];
  state.rows.mockImplementation(async(market:string)=>market==='KE'?KE('2026-12-03T06:00:00.000Z'):[]);
  let calls=database({snapshots,chartState:seed('KE',KE())});
  expect(await publishScheduledChartBrief(1,'lease',0)).toBe(0);
  expect(calls.some(sql=>sql.includes('INSERT INTO urban_news_candidates'))).toBe(false);

  state.rows.mockImplementation(async(market:string)=>market==='KE'?KE('2026-12-03T07:00:00.000Z',['102','101','103','104','105']):[]);
  calls=database({snapshots,chartState:seed('KE',KE())});
  const published:string[]=[];
  expect(await publishScheduledChartBrief(1,'lease',0,slug=>published.push(slug))).toBe(1);
  expect(published).toEqual(['asake-forgiveness-no-1-ke-apple-music-chart-00000000']);
  const publish=state.q.mock.calls.find(([sql])=>String(sql).includes("'automatic_chart_publication'"))!;
  expect(String(publish[0])).toContain("INSERT INTO urban_news_chart_stories");
  const snapshot=JSON.parse(String(publish[1][9]));
  expect(snapshot).toMatchObject({publicationMethod:'automatic_chart',storyType:'chart',eventKey:'chart|102',chart:{market:'KE',position:1,previous:2},disclosure:'Source: Apple Music’s public chart data.',approvedRevision:2,revision:2});
  expect(snapshot.approvedHash).toBe(snapshot.hash);
  expect(state.claim).toHaveBeenCalledWith(['chart|102'],'/news/'+published[0],'chart');
  const saved=calls.filter(sql=>sql.includes('INSERT INTO urban_news_chart_state'));expect(saved).toHaveLength(1);
 });
 it('does not create a story when the brief index cannot be read (fails closed)',async()=>{
  state.briefs.mockRejectedValue(Error('archive unavailable'));
  state.rows.mockImplementation(async(market:string)=>market==='KE'?KE('2026-12-03T07:00:00.000Z',['102','101','103','104','105']):[]);
  const calls=database({snapshots:[{market:'KE',observed_at:'2026-12-03T06:00:00Z',fetched_at:new Date(Date.now()-7200_000).toISOString()}],chartState:seed('KE',KE())});
  expect(await publishScheduledChartBrief(1,'lease',0)).toBe(0);
  expect(calls.some(sql=>sql.includes('INSERT INTO urban_news_candidates'))).toBe(false);
 });
});
