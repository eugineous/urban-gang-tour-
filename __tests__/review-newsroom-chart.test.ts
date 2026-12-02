import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({rows:vi.fn(),q:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:state.q,qSchema:vi.fn(async()=>{}),hasDb:()=>true}));
vi.mock('@/lib/server/editorial-schema',()=>({ensureEditorialSchema:async()=>{}}));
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
 it('rotates only through markets with an Urban News edition',async()=>{
  state.q.mockResolvedValue([{day:'2026-12-01'}]);state.rows.mockResolvedValue([]);
  for(let tick=0;tick<20;tick++)await publishScheduledChartBrief(1,'lease',tick);
  const countries=new Set(state.rows.mock.calls.map(([country])=>country));
  expect([...countries].sort()).toEqual([...AUTOMATIC_CHART_MARKETS].sort());
  for(const excluded of ['US','GB','KZ','IN','SE','NL'])expect(countries.has(excluded)).toBe(false);
 });
 it('skips a song already published in another market (same Apple id or same artist and title)',async()=>{
  const sameId=lead(1,'Justice','Neverender','KE','555'),sameName=lead(2,'Asake','Gratitude','KE','777');
  state.rows.mockResolvedValue([sameId,sameName]);
  state.q.mockImplementation(async(sql:string)=>{
   if(sql.includes('FROM urban_news_chart_publications p JOIN'))return [{market_track:'NG:555',title:'Justice’s “Neverender” ranks No. 1 on Apple Music’s Nigeria songs chart'},{market_track:'UG:999',title:'Asake’s “Gratitude” ranks No. 3 on Apple Music’s Uganda songs chart'}];
   if(sql.includes('SELECT canonical_url,'))return [];
   if(sql.includes('INSERT INTO urban_news_candidates'))throw Error('should not create a duplicate song');
   return [{day:'2026-12-01'}];
  });
  expect(await publishScheduledChartBrief(1,'lease',0)).toBe(0);
  const dedupe=state.q.mock.calls.find(([sql])=>String(sql).includes('FROM urban_news_chart_publications p JOIN'))!;
  expect(dedupe[1]).toEqual([['KE:555','KE:777'],['555','777'],['justice’s “neverender”','asake’s “gratitude”']]);
 });
});
