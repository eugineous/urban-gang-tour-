import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';

const db=vi.hoisted(()=>({q:vi.fn(),schema:vi.fn(),alert:vi.fn(),invalidate:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:db.q,qSchema:db.schema,hasDb:()=>true}));
vi.mock('@/lib/server/alert',()=>({alertCritical:db.alert}));
vi.mock('@/lib/server/microcache',()=>({invalidate:db.invalidate,cached:vi.fn()}));
vi.mock('@/lib/server/urban-news-store',()=>({ensureUrbanNewsSchema:async()=>{}}));

const NOW=Date.parse('2026-12-03T09:00:00.000Z');
const row=(title:string,url:string,owner:string,minutesAgo:number,country='KE'):EngineHeadline=>{const at=new Date(NOW-minutesAgo*60_000).toISOString();return {title,url,owner,publisher:owner,feedId:owner,country,language:'English',observedAt:at,publishedAt:at,provider:'publisher_feed'}};
// Four independent outlets inside 20 minutes about a watch-listed artist.
const FOUR=[
 row('Khaligraph Jones releases new album Invisible Currency','https://www.tuko.co.ke/k1','tuko',22),
 row('Khaligraph Jones drops his Invisible Currency album','https://capitalfm.africa/k2','capital-group',15),
 row('Rapper Khaligraph Jones unveils Invisible Currency album','https://www.ghafla.co.ke/k3','ghafla',8),
 row('Khaligraph Jones Invisible Currency album is out','https://www.standardmedia.co.ke/k4','standard-group',2),
];
const ID='c3333333-3333-4333-8333-333333333333';
const PROPOSAL='d4444444-4444-4444-8444-444444444444';

async function engine(){
 const breaking=await import('@/lib/server/news-engine/breaking');
 const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
 return {...breaking,clusterHeadlines};
}
beforeEach(()=>{for(const fn of Object.values(db))fn.mockReset();db.schema.mockResolvedValue(undefined);db.alert.mockResolvedValue(undefined)});

describe('breaking detection score',()=>{
 it('proposes a cluster with 4 outlets in 20 minutes about a watch-listed artist',async()=>{
  const {scoreBreaking,clusterHeadlines,BREAKING_THRESHOLD}=await engine();
  const clusters=clusterHeadlines(FOUR);
  expect(clusters).toHaveLength(1);
  const score=scoreBreaking(clusters[0],NOW);
  expect(score.proposal).toBe(true);
  expect(score.score).toBeGreaterThanOrEqual(BREAKING_THRESHOLD);
  expect(score.signals).toMatchObject({outletsIn30:4,watchlisted:['Khaligraph Jones'],entityWeight:1,newestAgeMinutes:2,excluded:false});
 });
 it('does not propose a single-outlet cluster, whatever the model says',async()=>{
  const {scoreBreaking,clusterHeadlines}=await engine();
  const single=clusterHeadlines([FOUR[0]])[0];
  expect(scoreBreaking(single,NOW).proposal).toBe(false);
  expect(scoreBreaking(single,NOW,{breaking:true,probability:1}).proposal).toBe(false);
 });
 it('needs the burst inside 30 minutes and a report from the last hour',async()=>{
  const {scoreBreaking,clusterHeadlines}=await engine();
  const spread=[row('Khaligraph Jones releases new album Invisible Currency','https://a.example/1','tuko',100),row('Khaligraph Jones drops Invisible Currency album','https://b.example/2','capital-group',60),row('Khaligraph Jones unveils Invisible Currency album','https://c.example/3','ghafla',20)];
  expect(scoreBreaking(clusterHeadlines(spread)[0],NOW).signals.outletsIn30).toBeLessThan(3);
  expect(scoreBreaking(clusterHeadlines(spread)[0],NOW).proposal).toBe(false);
  // The same burst three hours later is no longer breaking.
  expect(scoreBreaking(clusterHeadlines(FOUR)[0],NOW+3*3600_000).proposal).toBe(false);
 });
 it('lets a confident model "no" veto, and a confident "yes" lift a Kenyan story without a watch-list name',async()=>{
  const {scoreBreaking,clusterHeadlines,needsModelOpinion,breakingHeuristic}=await engine();
  const cluster=clusterHeadlines(FOUR)[0];
  expect(scoreBreaking(cluster,NOW,{breaking:false,probability:0.95}).proposal).toBe(false);
  const unknown=clusterHeadlines(FOUR.map(item=>({...item,title:item.title.replace('Khaligraph Jones','Otieno Kamau')})))[0];
  expect(scoreBreaking(unknown,NOW).proposal).toBe(false);
  expect(needsModelOpinion(breakingHeuristic(unknown,NOW))).toBe(true);
  expect(scoreBreaking(unknown,NOW,{breaking:true,probability:0.95}).proposal).toBe(true);
  // A global story with no watch-list name cannot reach the threshold, so no model call is spent on it.
  const global=clusterHeadlines(FOUR.map(item=>({...item,country:'US',title:item.title.replace('Khaligraph Jones','Otieno Kamau')})))[0];
  expect(needsModelOpinion(breakingHeuristic(global,NOW))).toBe(false);
 });
 it('reads the model probability as confidence in its answer, as the classifier prompt asks',async()=>{
  const {scoreBreaking,clusterHeadlines,BREAKING_MODEL_MIN_CONFIDENCE}=await engine();
  const {CLASSIFIER_PROMPT}=await import('@/lib/server/urban-news-providers');
  // The prompt and the scoring rule must agree on what probability means.
  expect(CLASSIFIER_PROMPT).toMatch(/probability \(0\.5 to 1, your confidence in your own breaking answer/);
  expect(CLASSIFIER_PROMPT).not.toMatch(/confidence that it is breaking/);
  expect(BREAKING_MODEL_MIN_CONFIDENCE).toBe(0.5);
  const cluster=clusterHeadlines(FOUR)[0];
  const heuristicOnly=scoreBreaking(cluster,NOW);
  // A "no" given with a P(breaking)-style 0.1 is not a valid confidence: it is ignored, never read as a 0.9 "yes".
  const ignored=scoreBreaking(cluster,NOW,{breaking:false,probability:0.1});
  expect(ignored.signals.model).toBeNull();expect(ignored.score).toBe(heuristicOnly.score);
  const unknown=clusterHeadlines(FOUR.map(item=>({...item,title:item.title.replace('Khaligraph Jones','Otieno Kamau')})))[0];
  expect(scoreBreaking(unknown,NOW,{breaking:true,probability:0.2}).proposal).toBe(false);
 });
 it('never proposes gambling or betting stories',async()=>{
  const {scoreBreaking,clusterHeadlines}=await engine();
  const betting=clusterHeadlines(FOUR.map(item=>({...item,title:item.title+' with Betika jackpot'})))[0];
  expect(scoreBreaking(betting,NOW)).toMatchObject({proposal:false,score:0,signals:{excluded:true}});
 });
 it('matches single-word watch-list names only as a capitalised whole word',async()=>{
  const {watchlistMatches,clusterHeadlines}=await engine();
  expect(watchlistMatches(clusterHeadlines([row('Bien announces solo tour dates','https://x.example/1','tuko',5)])[0])).toEqual(['Bien']);
  expect(watchlistMatches(clusterHeadlines([row('Tout va bien for the festival crowd','https://x.example/2','tuko',5)])[0])).toEqual([]);
 });
});

describe('breaking proposals never touch the public banner without a host',()=>{
 it('files a proposal without writing the settings flag',async()=>{
  const {createBreakingProposal,scoreBreaking,clusterHeadlines}=await engine();
  db.q.mockResolvedValue([{id:PROPOSAL}]);
  const cluster=clusterHeadlines(FOUR)[0];
  const id=await createBreakingProposal({candidateId:ID,clusterKey:cluster.key,headline:'Khaligraph Jones has a new album out',edition:'kenya',score:scoreBreaking(cluster,NOW),now:NOW});
  expect(id).toBe(PROPOSAL);
  const sql=db.q.mock.calls.map(call=>String(call[0])).join('\n');
  expect(sql).toContain('INSERT INTO urban_news_breaking_proposals');
  expect(sql).not.toMatch(/INSERT INTO settings/);
  await expect(createBreakingProposal({candidateId:ID,clusterKey:cluster.key,headline:'x',edition:'kenya',score:{...scoreBreaking(cluster,NOW),proposal:false}})).rejects.toThrow('invalid_breaking_proposal');
 });
 it('refuses approval without a real approving user id, before any query',async()=>{
  const {approveBreakingProposal,rejectBreakingProposal}=await engine();
  for(const actor of ['','admin','ADMIN','scheduler','scheduler:news-engine','cron','news-engine','system',' padded ']){
   expect(await approveBreakingProposal(PROPOSAL,actor as string)).toEqual({ok:false,code:'invalid_breaking_request'});
   expect(await rejectBreakingProposal(PROPOSAL,actor as string)).toEqual({ok:false,code:'invalid_breaking_request'});
  }
  expect(await approveBreakingProposal('not-a-uuid','admin-42')).toEqual({ok:false,code:'invalid_breaking_request'});
  expect(db.q).not.toHaveBeenCalled();
 });
 it('will not raise the banner for a story that is not live yet',async()=>{
  const {approveBreakingProposal}=await engine();
  db.q.mockResolvedValueOnce([{id:PROPOSAL,candidate_id:ID,status:'proposed',open:true,live_slug:null,headline:'H',edition:'kenya'}]);
  expect(await approveBreakingProposal(PROPOSAL,'admin-42',null,NOW)).toEqual({ok:false,code:'story_not_live'});
  expect(db.q).toHaveBeenCalledTimes(1);
 });
 it('approves in one statement that records the approving user on the flag, proposal and audit',async()=>{
  const {approveBreakingProposal}=await engine();
  db.q.mockResolvedValueOnce([{id:PROPOSAL,candidate_id:ID,status:'proposed',open:true,live_slug:'khaligraph-jones-new-album-c3333333',live_headline:'Khaligraph Jones has a new album out',headline:'Draft headline',edition:'kenya'}])
   .mockResolvedValueOnce([{decided:'1',flagged:'1'}]);
  const result=await approveBreakingProposal(PROPOSAL,'admin-42',null,NOW);
  expect(result).toMatchObject({ok:true,proposalId:PROPOSAL,flag:{url:'/news/khaligraph-jones-new-album-c3333333',headline:'Khaligraph Jones has a new album out',expiresAt:'2026-12-03T13:00:00.000Z'},story:{id:ID,slug:'khaligraph-jones-new-album-c3333333',edition:'kenya'}});
  const [sql,params]=db.q.mock.calls[1] as [string,unknown[]];
  expect(sql).toMatch(/UPDATE urban_news_breaking_proposals[\s\S]*status='approved'[\s\S]*INSERT INTO settings[\s\S]*INSERT INTO urban_news_audit/);
  expect(params[1]).toBe('admin-42');
  expect(JSON.parse(String(params[3]))).toMatchObject({active:true,approvedBy:'admin-42',proposalId:PROPOSAL,url:'/news/khaligraph-jones-new-album-c3333333'});
  expect(db.invalidate).toHaveBeenCalledWith('urban-news:breaking');
 });
 it('stores the host it was approved as, and never replaces a live owner-set banner',async()=>{
  const {approveBreakingProposal,rejectBreakingProposal}=await engine();
  const live={id:PROPOSAL,candidate_id:ID,status:'proposed',open:true,live_slug:'khaligraph-jones-new-album-c3333333',live_headline:'Khaligraph Jones has a new album out',headline:'H',edition:'kenya'};
  db.q.mockResolvedValueOnce([live]).mockResolvedValueOnce([{decided:'1',flagged:'1',blocked:'0'}]);
  expect(await approveBreakingProposal(PROPOSAL,'eugine@example.test','eugine-micah',NOW)).toMatchObject({ok:true});
  const [sql,params]=db.q.mock.calls[1] as [string,unknown[]];
  expect(sql).toMatch(/decided_host=\$8/);
  expect(sql).toMatch(/ON CONFLICT\(key\) DO UPDATE SET value=excluded\.value,updated_at=now\(\) WHERE \(settings\.value->>'source'='news-engine'/);
  // An audit or flag write that did not happen aborts the statement.
  expect(sql).toMatch(/\(SELECT count\(\*\) FROM decided\)\/\(\(SELECT count\(\*\) FROM flag\)\*\(SELECT count\(\*\) FROM audit\)\)/);
  expect(params[7]).toBe('eugine-micah');
  expect(JSON.parse(String(params[3]))).toMatchObject({approvedBy:'eugine@example.test',approvedHost:'eugine-micah'});
  db.q.mockResolvedValueOnce([live]).mockResolvedValueOnce([{decided:'0',flagged:'0',blocked:'1'}]);
  expect(await approveBreakingProposal(PROPOSAL,'eugine@example.test','eugine-micah',NOW)).toEqual({ok:false,code:'banner_in_use'});
  expect(await approveBreakingProposal(PROPOSAL,'eugine@example.test','Eugine Micah; DROP',NOW)).toEqual({ok:false,code:'invalid_breaking_request'});
  db.q.mockResolvedValueOnce([{decided:'1'}]);
  expect(await rejectBreakingProposal(PROPOSAL,'lucy@example.test','lucy-ogunde')).toEqual({ok:true,proposalId:PROPOSAL});
  expect(db.q.mock.calls.at(-1)![1]).toEqual([PROPOSAL,'lucy@example.test','lucy-ogunde']);
 });
 it('reports a proposal decided elsewhere and lists open proposals priority first',async()=>{
  const {approveBreakingProposal,rejectBreakingProposal,listBreakingProposals}=await engine();
  db.q.mockResolvedValueOnce([{id:PROPOSAL,candidate_id:ID,status:'approved',open:true,live_slug:'s',headline:'H',edition:'kenya'}]);
  expect(await approveBreakingProposal(PROPOSAL,'admin-42',null,NOW)).toEqual({ok:false,code:'proposal_decided'});
  db.q.mockResolvedValueOnce([{decided:'0'}]).mockResolvedValueOnce([]);
  expect(await rejectBreakingProposal(PROPOSAL,'admin-42')).toEqual({ok:false,code:'proposal_not_found'});
  db.q.mockResolvedValueOnce([{decided:'1'}]);
  expect(await rejectBreakingProposal(PROPOSAL,'admin-42')).toEqual({ok:true,proposalId:PROPOSAL});
  db.q.mockResolvedValueOnce([{id:PROPOSAL,candidate_id:ID,headline:'H',edition:'kenya',score:'0.95',signals:{outletsIn30:4},status:'proposed',priority:true,expires_at:'2026-12-03T12:00:00Z',created_at:'2026-12-03T09:00:00Z',decided_by:null,decided_at:null,live_slug:null}]);
  const list=await listBreakingProposals();
  expect(list[0]).toMatchObject({id:PROPOSAL,score:0.95,priority:true,status:'proposed',story:{live:false,slug:null,href:null}});
  expect(String(db.q.mock.calls.at(-1)![0])).toMatch(/ORDER BY p\.priority DESC,p\.created_at DESC/);
  expect(db.q.mock.calls.at(-1)![1]).toEqual(['open',20]);
 });
});
