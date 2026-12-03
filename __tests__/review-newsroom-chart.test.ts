import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({rows:vi.fn(),q:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:state.q,qSchema:vi.fn(async()=>{}),hasDb:()=>true}));
vi.mock('@/lib/server/editorial-schema',()=>({ensureEditorialSchema:async()=>{}}));
vi.mock('@/lib/server/urban-news-briefs',()=>({getBriefEventKeys:async()=>new Map()}));
vi.mock('@/lib/server/news-events',()=>({findEvent:async()=>null,claimEvent:async()=>({claimed:true,keys:1}),touchEvent:async()=>true}));
vi.mock('@/lib/server/urban-news-market-sources',()=>({marketChartUrl:(country:string)=>'https://rss.marketingtools.apple.com/api/v2/'+country.toLowerCase()+'/music/most-played/10/songs.json',fetchAutomaticChartRows:state.rows}));
import {AUTOMATIC_CHART_MARKETS,chartSlug,chartTrack,discoveryDraft,marketPlace,publishScheduledChartBrief} from '@/lib/server/urban-news-store';
import {validateUrbanNewsDraft} from '@/lib/server/urban-news-policy';
import type {DiscoveredNews} from '@/lib/shared/urban-news';

const observedAt='2026-12-01T09:00:00.000Z';
const lead=(position:number,artist:string,track:string,country='KE',i=String(1000+position)):DiscoveredNews=>({title:artist+'’s “'+track+'” ranks No. '+position+' on Apple Music’s '+new Intl.DisplayNames(['en'],{type:'region'}).of(country)+' songs chart',url:'https://music.apple.com/'+country.toLowerCase()+'/album/x/1?i='+i,country,publisher:'Apple Music',language:'English',observedAt,provider:'market_chart'});
beforeEach(()=>{state.q.mockReset();state.rows.mockReset();vi.stubEnv('URBAN_NEWS_ENABLED','true');});
afterEach(()=>vi.unstubAllEnvs());

describe('#13/#27 chart brief copy',()=>{
 it('writes a dek and body specific to each song, with a readable date',()=>{
  const leader=lead(1,'Bien','Kaumbete'),a=discoveryDraft(lead(4,'Asake','Gratitude'),leader),b=discoveryDraft(lead(5,'Asake','Forgiveness'),leader);
  expect(a.dek).toBe('Asake’s “Gratitude” is No. 4 on Apple Music’s most-played songs chart in Kenya for 1 December 2026.');
  expect(a.dek).not.toBe(b.dek);
  expect(a.body[0]).toContain('The chart is led by Bien’s “Kaumbete”.');
  expect(discoveryDraft(leader,leader).body[0]).toContain('It is the most-played song on Apple Music there.');
  expect(a.body.join(' ')).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  expect(()=>validateUrbanNewsDraft(a)).not.toThrow();
 });
 it('uses "the" for countries that take it',()=>{
  expect(marketPlace('NL')).toBe('the Netherlands');expect(marketPlace('US')).toBe('the United States');expect(marketPlace('GB')).toBe('the United Kingdom');
  expect(marketPlace('KE')).toBe('Kenya');expect(marketPlace('NG')).toBe('Nigeria');
  expect(discoveryDraft(lead(2,'Justice','Tame Impala','NL')).body.join(' ')).toContain('Apple Music in the Netherlands only');
 });
 it('keeps the position and market in new chart slugs even for long titles',()=>{
  expect(chartTrack(lead(3,'A','B').title)).toEqual({artist:'A',track:'B',position:3});
  const slug=chartSlug('d0845f5f-0000-4000-8000-000000000000',lead(3,'Grand Theft Auto VI Composers','Grand Theft Auto VI (Original Score) Theme of a Very Long Name').title,'KE')!;
  expect(slug).toMatch(/-no-3-ke-apple-music-chart-d0845f5f$/);expect(slug.length).toBeLessThanOrEqual(110);expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
 });
});

describe('automatic chart publishing scope',()=>{
 it('fetches only markets with an Urban News edition, once each per pass',async()=>{
  state.q.mockImplementation(async(sql:string)=>sql.includes('FOR SHARE OF settings,lease')?[{day_text:'2026-12-01',daily_cap:4}]:[]);state.rows.mockResolvedValue([]);
  await publishScheduledChartBrief(1,'lease',0);
  const countries=state.rows.mock.calls.map(([country])=>country);
  expect([...countries].sort()).toEqual([...AUTOMATIC_CHART_MARKETS].sort());
  for(const excluded of ['US','GB','KZ','IN','SE','NL'])expect(countries.includes(excluded)).toBe(false);
 });
 it('updates, never duplicates, a song already published in another market (same Apple id or same artist and title)',async()=>{
  const before=[lead(1,'Bien','Kaumbete','KE','111'),lead(2,'Justice','Neverender','KE','555')].map(row=>({...row,observedAt:'2026-12-01T08:00:00.000Z'}));
  const after=[lead(1,'Justice','Neverender','KE','555'),lead(2,'Bien','Kaumbete','KE','111')];
  state.rows.mockImplementation(async(country:string)=>country==='KE'?after:[]);
  const legacy=discoveryDraft(lead(1,'Justice','Neverender','NG','555'));
  state.q.mockImplementation(async(sql:string)=>{
   if(sql.includes('FOR SHARE OF settings,lease')&&sql.trimStart().startsWith('SELECT'))return [{day_text:'2026-12-01',daily_cap:4}];
   if(sql.includes('FROM urban_news_chart_snapshots WHERE'))return [{market:'KE',observed_at:'2026-12-01T08:00:00.000Z',fetched_at:'2026-12-01T08:00:00.000Z'}];
   if(sql.includes('FROM urban_news_chart_state WHERE'))return before.map((row,index)=>({market:'KE',track_id:new URL(row.url).searchParams.get('i'),album_id:'1',artist:chartTrack(row.title)!.artist,track:chartTrack(row.title)!.track,url:row.url,position:index+1,previous_position:null,peak:index+1,days_on:1,first_seen:row.observedAt,last_seen:row.observedAt,last_story_at:null,since_seed:true}));
   if(sql.includes('WITH refs AS'))return [{id:'00000000-0000-4000-8000-000000000555',market:'NG',track_id:'555',day:'2026-11-30',revision:2,slug:'justice-neverender-no-1-ng-apple-music-chart-00000000',draft:legacy,title:lead(1,'Justice','Neverender','NG','555').title,public_view:{sources:[{id:'chart-track'}]},updatable:true}];
   if(sql.includes('INSERT INTO urban_news_candidates'))throw Error('should not create a duplicate song');
   if(sql.includes("'automatic_chart_update'"))return [{slug:'justice-neverender-no-1-ng-apple-music-chart-00000000'}];
   return [];
  });
  expect(await publishScheduledChartBrief(1,'lease',0)).toBe(1);
  const update=state.q.mock.calls.find(([sql])=>String(sql).includes("'automatic_chart_update'"))!;
  const draft=JSON.parse(String(update[1][5]));
  expect(draft.body[0]).toMatch(/^Update \d{1,2} [A-Z][a-z]{2}: now No\. 1 in Kenya\.$/);
  expect(update[1].slice(3,5)).toEqual(['00000000-0000-4000-8000-000000000555',2]);
 });
});
