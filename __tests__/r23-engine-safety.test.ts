import {describe,expect,it} from 'vitest';
import {ENGINE_BLOCKED,type EngineHeadline} from '@/lib/server/urban-news-market-sources';
import {clusterHeadlines} from '@/lib/server/news-engine/cluster';
import {buildFactBrief} from '@/lib/server/news-engine/facts';
import {autoPublishDecision,breakingDecision} from '@/lib/server/news-engine/policy';
import {headlineKinds,subjectDies,subjectOutcome} from '@/lib/server/news-engine/text';
import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';

// Release 2.3: cases from the post-deploy review that previously auto-published false claims.
const NOW=Math.floor(Date.now()/60_000)*60_000;
const row=(title:string,owner:string,minutesAgo:number,country='KE'):EngineHeadline=>{
 const at=new Date(NOW-minutesAgo*60_000).toISOString();
 return {title,url:'https://'+owner+'.example/'+encodeURIComponent(title),publisher:owner,owner,feedId:owner,country,language:'English',observedAt:at,publishedAt:at,provider:'publisher_feed'};
};
const KHALIGRAPH=[
 row('Khaligraph Jones releases new album Invisible Currency ahead of Nairobi show','tuko',50),
 row('Khaligraph Jones drops his Invisible Currency album','capital',35),
 row('Rapper Khaligraph Jones unveils Invisible Currency, a 14-track album','ghafla',20),
];
const ANY_DRAFT=()=>buildFactBrief(clusterHeadlines(KHALIGRAPH)[0])!.draft;
function neverPublishes(rows:EngineHeadline[],forbidden:RegExp){
 for(const cluster of clusterHeadlines(rows)){
  const brief=buildFactBrief(cluster);
  if(brief)for(const text of [brief.draft.headline,brief.draft.dek,...brief.draft.body])expect(text).not.toMatch(forbidden);
  expect(autoPublishDecision(cluster,brief?.draft??ANY_DRAFT()).publish).toBe(false);
  if(!brief)continue;
  expect(breakingDecision(cluster,NOW).breaking&&autoPublishDecision(cluster,brief.draft).publish).toBe(false);
 }
}

describe('death claims',()=>{
 it('never treats hoax questions, on-screen deaths or figurative deaths as a death',()=>{
  neverPublishes([row('Big Kev dies?','nme',30,'GB'),row('Big Kev dead? Truth behind viral post','vibe',20,'US'),row('Big Kev dies? Viral post explained','guardian',10,'GB')],/has died/i);
  neverPublishes([row('Big Kev dies in new Netflix series finale','nme',30,'GB'),row('Big Kev dies in Netflix drama finale','vibe',20,'US'),row('Big Kev dies in episode six of Netflix hit','guardian',10,'GB')],/has died/i);
  neverPublishes([row('Big Kev dies laughing at Drake diss','nme',30,'GB'),row('Big Kev dies laughing in viral clip','vibe',20,'US'),row('Big Kev dies laughing at roast','guardian',10,'GB')],/has died/i);
  expect(subjectDies('Big Kev dies?','Big Kev')).toBe(false);
  expect(subjectDies('Big Kev dies in Netflix finale','Big Kev')).toBe(false);
  expect(subjectDies('Big Kev dies laughing at roast','Big Kev')).toBe(false);
  expect(subjectDies('"Big Kev dies" post goes viral','Big Kev')).toBe(false);
  expect(subjectDies('Ugandan singer Jose Chameleone dies at 47','Jose Chameleone')).toBe(true);
 });
 it('publishes a death only when three independent outlets confirm it for a public figure (autonomous newsroom, 3 Dec 2026)',()=>{
  const cluster=clusterHeadlines([row('Ugandan singer Jose Chameleone dies at 47','bigeye',60,'UG'),row('Jose Chameleone dies after short illness','softpower',40,'UG'),row('Tributes as Jose Chameleone dies','nilepost',20,'UG')])[0];
  const draft=buildFactBrief(cluster)!.draft;
  expect(autoPublishDecision(cluster,draft)).toEqual({publish:true});
  expect(autoPublishDecision(cluster,{...draft,subjectKind:'organization'})).toEqual({publish:false,reason:'death_needs_public_figure'});
  const two=clusterHeadlines([row('Ugandan singer Jose Chameleone dies at 47','bigeye',60,'UG'),row('Jose Chameleone dies after short illness','softpower',40,'UG')])[0];
  expect(autoPublishDecision(two,buildFactBrief(two)!.draft)).toEqual({publish:false,reason:'death_needs_three_outlets'});
 });
});

describe('betting brands',()=>{
 const brands=['Bet9ja','SportyBet','Bet365','BetPawa','BetKing','Melbet','Parimatch','Helabet','Mozzart Bet','Premierbet'];
 it('blocks every common African and global betting brand in the engine and on public pages',()=>{
  for(const brand of brands){
   expect(ENGINE_BLOCKED.test(`Diamond Platnumz named ${brand} ambassador`),brand).toBe(true);
   if(brand!=='Mozzart Bet')expect(blockedNewsMaterial(`Diamond Platnumz named ${brand} ambassador`),brand).toBe(true);
  }
  expect(ENGINE_BLOCKED.test('Diamond Platnumz wins at the BET Awards')).toBe(false);
 });
 it('never publishes a two-outlet betting ambassador story',()=>{
  neverPublishes([row('Davido unveiled as new Bet9ja ambassador','pulse',30,'NG'),row('Davido signs SportyBet ambassador deal','notjustok',20,'NG')],/ambassador/i);
 });
});

describe('winners',()=>{
 it('never names a runner-up as the winner',()=>{
  expect(subjectOutcome('Tems loses as Burna Boy wins Best African Act','Tems','win')).toBe(false);
  expect(subjectOutcome('Harmonize misses out as Diamond Platnumz wins award','Harmonize','win')).toBe(false);
  expect(subjectOutcome('Burna Boy beats Tems to win Best African Act','Tems','win')).toBe(false);
  expect(subjectOutcome('Burna Boy wins Best African Act','Burna Boy','win')).toBe(true);
  expect(subjectOutcome('Burna Boy, 34, has won Best African Act','Burna Boy','win')).toBe(true);
  // The real winner (Burna Boy) may be reported; the runner-up must never be called the winner.
  for(const cluster of clusterHeadlines([row('Tems loses as Burna Boy wins Best African Act','bbc',30,'GB'),row('Tems misses out as Burna Boy wins at MOBO','guardian',20,'GB')])){
   const brief=buildFactBrief(cluster);
   if(brief)for(const text of [brief.draft.headline,brief.draft.dek,...brief.draft.body])expect(text).not.toMatch(/Tems (?:has )?won|Tems wins|Tems,? [^.]{0,40}winner/i);
  }
 });
});

describe('future releases',()=>{
 it('does not report announced or teased work as already out',()=>{
  for(const title of ['Khaligraph Jones set to release new album next month','Khaligraph Jones to drop new single on Friday','Khaligraph Jones teases new album','Khaligraph Jones new album in March','Will Khaligraph Jones drop a new album?'])
   expect(headlineKinds(title).has('release'),title).toBe(false);
  expect(headlineKinds('Khaligraph Jones drops his Invisible Currency album').has('release')).toBe(true);
  expect(headlineKinds('Festival could be cancelled over storm').has('cancel')).toBe(false);
 });
});
