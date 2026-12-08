import {describe,expect,it} from 'vitest';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';
import {clusterHeadlines} from '@/lib/server/news-engine/cluster';
import {bylineFor,editionFor,COMPILED_LINE} from '@/lib/server/news-engine/editions';
import {cleanReaderText,hasFormattingResidue,longestSharedRun,namedEntities} from '@/lib/server/news-engine/text';

describe('reader text cleaning',()=>{
 it('removes markdown, HTML and entity residue so raw marks never reach readers',()=>{
  expect(cleanReaderText('**Bold** claim &amp; __more__ &#39;quoted&#39; <b>tag</b> [link](https://x.example)')).toBe("Bold claim & more 'quoted' tag link");
  expect(cleanReaderText('Double &amp;#39;escaped&amp;#39; &amp;amp; value')).toBe("Double 'escaped' & value");
  expect(cleanReaderText('## Heading\n> quote with `code`')).toBe('Heading quote with code');
  for(const raw of ['**a**','__b__','&amp;','&#39;','<p>x</p>'])expect(hasFormattingResidue(cleanReaderText(raw))).toBe(false);
  expect(hasFormattingResidue('Some **raw** text')).toBe(true);
 });
 it('extracts multi-word proper names but not sentence-start function words or countries',()=>{
  expect(namedEntities('Khaligraph Jones drops his Invisible Currency album')).toEqual(['Khaligraph Jones','Invisible Currency']);
  expect(namedEntities('Kenya celebrates as Nairobi hosts festival')).toEqual(['Nairobi']);
 });
 it('measures the longest shared run of words for copy detection',()=>{
  expect(longestSharedRun('one two three four five six','zero two three four nine')).toBe(3);
 });
});

describe('editions and bylines (owner rule)',()=>{
 it('maps exactly three editions',()=>{
  expect(editionFor('KE')).toBe('kenya');
  for(const code of ['UG','TZ','RW','BI','SS','SO','ET'])expect(editionFor(code)).toBe('east-africa');
  for(const code of ['NG','US','GB','ZA','Global'])expect(editionFor(code)).toBe('global');
 });
 it('assigns Eugine Micah or Lucy Ogunde deterministically and never Newsroom',()=>{
  expect(bylineFor('KE','celebrity').name).toBe('Eugine Micah');
  expect(bylineFor('US','music').name).toBe('Eugine Micah');
  expect(bylineFor('UG','sport').name).toBe('Eugine Micah');
  expect(bylineFor('UG','celebrity').name).toBe('Lucy Ogunde');
  expect(bylineFor('KE','screen').name).toBe('Lucy Ogunde');
  expect(bylineFor('GB','style').href).toBe('/author/lucy-ogunde');
  expect(bylineFor('KE','music').href).toBe('/author/eugine-micah');
  expect(COMPILED_LINE).toBe('Compiled by Urban News from the sources listed below.');
 });
});

describe('clustering',()=>{
 it('groups different outlets reporting the same event and keeps unrelated stories apart',()=>{
  const clusters=clusterHeadlines([...UNRELATED,...KHALIGRAPH]);
  const story=clusters[0];
  expect(story.items).toHaveLength(3);
  expect(story.outlets).toEqual(['tuko','capital-group','ghafla']);
  expect(story.entities[0]).toBe('Khaligraph Jones');
  expect(story.country).toBe('KE');
  expect(story.category).toBe('music');
  expect(clusters.filter(cluster=>cluster.items.length===1)).toHaveLength(2);
 });
 it('is independent of input order',()=>{
  const a=clusterHeadlines([...KHALIGRAPH,...UNRELATED]).map(cluster=>cluster.key).sort();
  const b=clusterHeadlines([...UNRELATED].reverse().concat([...KHALIGRAPH].reverse())).map(cluster=>cluster.key).sort();
  expect(a).toEqual(b);
 });
 it('does not join reports outside the time window',()=>{
  const old=headline({title:'Khaligraph Jones drops his Invisible Currency album',url:'https://old.example/k',owner:'old',publisher:'Old',minutesAgo:60*72});
  const clusters=clusterHeadlines([KHALIGRAPH[0],old]);
  expect(clusters).toHaveLength(2);
 });
 it('prefers the local edition when outlet countries tie',()=>{
  const ug=headline({title:'Khaligraph Jones drops his Invisible Currency album',url:'https://bigeye.ug/k/',owner:'bigeye',publisher:'Bigeye',country:'UG',minutesAgo:10});
  const us=headline({title:'Khaligraph Jones releases Invisible Currency album',url:'https://www.billboard.com/k/',owner:'penske',publisher:'Billboard',country:'US',minutesAgo:5});
  expect(clusterHeadlines([ug,us])[0].country).toBe('UG');
 });
});

// Fixtures
const FIXTURE_NOW=Math.floor(Date.now()/60_000)*60_000;
function headline(input:Partial<EngineHeadline>&{title:string;url:string;owner:string;publisher:string;minutesAgo:number;now?:number}):EngineHeadline{
 const now=input.now??FIXTURE_NOW;
 const at=new Date(now-input.minutesAgo*60_000).toISOString();
 return {title:input.title,url:input.url,publisher:input.publisher,owner:input.owner,feedId:input.feedId??input.owner,country:input.country??'KE',language:'English',observedAt:at,publishedAt:at,provider:'publisher_feed',...(input.desk?{desk:input.desk}:{})};
}

const KHALIGRAPH=[
 headline({title:'Khaligraph Jones releases new album Invisible Currency ahead of Nairobi show',url:'https://www.tuko.co.ke/entertainment/1-khaligraph-album',owner:'tuko',publisher:'Tuko',minutesAgo:50}),
 headline({title:'Khaligraph Jones drops his Invisible Currency album',url:'https://capitalfm.africa/khaligraph-invisible-currency/',owner:'capital-group',publisher:'Capital FM',minutesAgo:35}),
 headline({title:'Rapper Khaligraph Jones unveils Invisible Currency, a 14-track album',url:'https://www.ghafla.co.ke/khaligraph-jones-invisible-currency/',owner:'ghafla',publisher:'Ghafla Kenya',minutesAgo:20}),
];
const UNRELATED=[
 headline({title:'Sauti Sol announce reunion tour dates for Mombasa and Kisumu',url:'https://www.standardmedia.co.ke/entertainment/sauti-sol-tour',owner:'standard-group',publisher:'The Standard',minutesAgo:300}),
 headline({title:'Lupita Nyong’o cast in new Netflix thriller series',url:'https://variety.com/2026/tv/lupita-netflix/',owner:'penske',publisher:'Variety',country:'US',minutesAgo:400}),
];

import {buildFactBrief,eventKind} from '@/lib/server/news-engine/facts';
import {autoPublishDecision,breakingDecision,BREAKING_TTL_MS} from '@/lib/server/news-engine/policy';
import {libraryImageFor} from '@/lib/server/news-engine/images';
import {validateUrbanNewsDraft} from '@/lib/server/urban-news-policy';

const NOW=FIXTURE_NOW;

describe('fact briefs (no AI key)',()=>{
 it('builds at least three distinct factual paragraphs with attribution and never copies a source sentence',()=>{
  const cluster=clusterHeadlines(KHALIGRAPH)[0];
  const brief=buildFactBrief(cluster)!;
  expect(brief).not.toBeNull();
  const {draft}=brief;
  expect(()=>validateUrbanNewsDraft(draft)).not.toThrow();
  expect(new Set(draft.body).size).toBeGreaterThanOrEqual(3);
  expect(draft.body[0]).toContain('Khaligraph Jones');
  expect(draft.body[1]).toMatch(/^Tuko reported it first, at \d{1,2}:\d{2} [ap]m East Africa Time\. Capital FM reported it at /);
  expect(draft.body.join(' ')).toContain('Ghafla Kenya');
  expect(draft.author).toBe('Eugine Micah');
  expect(draft.disclosure).toBe('Compiled by Urban News from the sources listed below.');
  expect(draft.evidence.map(e=>e.independenceKey)).toEqual(['tuko','capital-group','ghafla']);
  for(const text of [draft.headline,draft.dek,...draft.body]){
   expect(text).not.toMatch(/\*\*|__|&amp;|&#39;|<[a-z]/i);
   for(const item of KHALIGRAPH)expect(longestSharedRun(text,item.title)).toBeLessThan(6);
  }
  expect(brief.kind).toBe('release');
 });
 it('refuses a single-source story',()=>{
  expect(buildFactBrief(clusterHeadlines([KHALIGRAPH[0]])[0])).toBeNull();
 });
 it('counts outlets by parent so sister titles do not corroborate each other',()=>{
  const sisters=[
   headline({title:'Taylor Swift announces Nairobi stadium concert',url:'https://variety.com/a/',owner:'penske',publisher:'Variety',country:'US',minutesAgo:30}),
   headline({title:'Taylor Swift announces Nairobi stadium concert date',url:'https://www.billboard.com/a/',owner:'penske',publisher:'Billboard',country:'US',minutesAgo:20}),
  ];
  const cluster=clusterHeadlines(sisters)[0];
  expect(cluster.items).toHaveLength(2);
  expect(buildFactBrief(cluster)).toBeNull();
 });
 it('classifies the event from all headlines',()=>{
  expect(eventKind(['Star wins best new artist award','Star won award'])).toBe('win');
  expect(eventKind(['Star nominated for best new artist award','Star earns award nomination'])).toBe('nomination');
  expect(eventKind(['Festival cancelled after storm','Festival called off'])).toBe('cancel');
 });
});

describe('automatic publication policy',()=>{
 it('publishes a corroborated, clean, bylined brief',()=>{
  const cluster=clusterHeadlines(KHALIGRAPH)[0];
  expect(autoPublishDecision(cluster,buildFactBrief(cluster)!.draft)).toEqual({publish:true});
 });
 it('never publishes gambling, betting or Tushinde Bingo material',()=>{
  const bingo=[
   headline({title:'Tushinde Bingo crowns Khaligraph Jones fan as winner',url:'https://a.example/1',owner:'a',publisher:'A',minutesAgo:10}),
   headline({title:'Khaligraph Jones fan wins Tushinde Bingo jackpot',url:'https://b.example/2',owner:'b',publisher:'B',minutesAgo:5}),
  ];
  const cluster=clusterHeadlines(bingo)[0];
  const draft=buildFactBrief(clusterHeadlines(KHALIGRAPH)[0])!.draft;
  expect(autoPublishDecision(cluster,draft)).toMatchObject({publish:false});
 });
 it('holds sensitive topics and requires three outlets for a death',()=>{
  const arrest=[
   headline({title:'Musician Nadia Mukami arrested in Nairobi',url:'https://a.example/3',owner:'a',publisher:'A',minutesAgo:10}),
   headline({title:'Nadia Mukami arrested over club incident',url:'https://b.example/4',owner:'b',publisher:'B',minutesAgo:5}),
  ];
  const arrestCluster=clusterHeadlines(arrest)[0];
  expect(autoPublishDecision(arrestCluster,buildFactBrief(clusterHeadlines(KHALIGRAPH)[0])!.draft)).toEqual({publish:false,reason:'sensitive_needs_three_outlets'});
  const death=[
   headline({title:'Ugandan singer Jose Chameleone dies at 47',url:'https://bigeye.ug/x/',owner:'bigeye',publisher:'Bigeye',country:'UG',minutesAgo:40}),
   headline({title:'Jose Chameleone dies, family confirms',url:'https://softpower.ug/x/',owner:'softpower',publisher:'SoftPower',country:'UG',minutesAgo:30}),
  ];
  const two=clusterHeadlines(death)[0];
  const twoBrief=buildFactBrief(two)!;
  expect(twoBrief.draft.author).toBe('Eugine Micah');
  expect(autoPublishDecision(two,twoBrief.draft)).toEqual({publish:false,reason:'death_needs_three_outlets'});
  const three=clusterHeadlines([...death,headline({title:'Tributes as Jose Chameleone dies',url:'https://nilepost.co.ug/x',owner:'nile-post',publisher:'Nile Post',country:'UG',minutesAgo:20})])[0];
  // Autonomous newsroom (owner decision, 3 Dec 2026): three independent outlets and a public figure are the gate; no host step.
  expect(autoPublishDecision(three,buildFactBrief(three)!.draft)).toEqual({publish:true});
 });
 it('rejects drafts with a non-host byline or raw formatting',()=>{
  const cluster=clusterHeadlines(KHALIGRAPH)[0];
  const draft=buildFactBrief(cluster)!.draft;
  expect(autoPublishDecision(cluster,{...draft,author:'Newsroom'})).toEqual({publish:false,reason:'byline_required'});
  expect(autoPublishDecision(cluster,{...draft,body:[...draft.body.slice(0,3),'**raw** text']})).toEqual({publish:false,reason:'incomplete_or_unclean'});
 });
});

describe('breaking detection',()=>{
 it('marks three outlets inside sixty minutes as breaking with a four-hour expiry',()=>{
  const decision=breakingDecision(clusterHeadlines(KHALIGRAPH)[0],NOW);
  expect(decision.breaking).toBe(true);
  expect(decision.reason).toBe('velocity');
  expect(Date.parse(decision.expiresAt!)-NOW).toBe(BREAKING_TTL_MS);
  expect(BREAKING_TTL_MS).toBe(4*3600_000);
 });
 it('uses high-signal terms when coverage is slower, and ignores stale clusters',()=>{
  const slow=[
   headline({title:'Sauti Sol win Album of the Year at the AFRIMA awards',url:'https://a.example/5',owner:'a',publisher:'A',minutesAgo:200}),
   headline({title:'Sauti Sol win Album of the Year award',url:'https://b.example/6',owner:'b',publisher:'B',minutesAgo:100}),
  ];
  expect(breakingDecision(clusterHeadlines(slow)[0],NOW)).toMatchObject({breaking:true,reason:'high_signal'});
  const quiet=[
   headline({title:'Sauti Sol share studio photos',url:'https://a.example/7',owner:'a',publisher:'A',minutesAgo:200}),
   headline({title:'Sauti Sol share new studio photos',url:'https://b.example/8',owner:'b',publisher:'B',minutesAgo:100}),
  ];
  expect(breakingDecision(clusterHeadlines(quiet)[0],NOW).breaking).toBe(false);
  expect(breakingDecision(clusterHeadlines(slow)[0],NOW+6*3600_000).breaking).toBe(false);
 });
});

describe('images',()=>{
 it('uses only the licensed photo library, matching full names',()=>{
  expect(libraryImageFor(['Khaligraph Jones'])).toMatchObject({path:expect.stringMatching(/^\/news\/photos\//),license:expect.stringContaining('creativecommons')});
  expect(libraryImageFor(['Unknown Artist'])).toBeNull();
  expect(libraryImageFor(['Diamond'])).toBeNull();
 });
});

import {credibleSubject} from '@/lib/server/news-engine/facts';
import {sharedEntities} from '@/lib/server/news-engine/cluster';

describe('subjects',()=>{
 it('trusts one-word subjects only when a sentence-case headline names them mid-sentence',()=>{
  expect(credibleSubject('Seniors',['WhiteCap Lager Backs Uganda Seniors Golf Tournament','Uganda Seniors Golf Tournament Tees Off'])).toBe(false);
  expect(credibleSubject('Stonebwoy',['Ghana star Stonebwoy releases a new album today'])).toBe(true);
  expect(credibleSubject('Sauti Sol',['Sauti Sol Announce Tour'])).toBe(true);
 });
 it('shows the form of a name most headlines use and ignores Title Case filler words',()=>{
  expect(sharedEntities(['Why did Channel 4 pull the Huw Edwards doc?','Channel 4 withdraws Huw Edwards documentary','Channel 4 U-turn on Edwards documentary'])).toContain('Huw Edwards');
  expect(sharedEntities(['Here’s Where to Watch the Christmas Special Live Online','Where to Stream the Christmas Show Live'])).toEqual([]);
 });
});

// Regression: facts must be true, not only well formed (reviewer probe, Release 2).
import {analyseEvent} from '@/lib/server/news-engine/facts';
import type {NewsCluster} from '@/lib/server/news-engine/cluster';

const ANY_DRAFT=()=>buildFactBrief(clusterHeadlines(KHALIGRAPH)[0])!.draft;
/** Every cluster built from these rows: no brief states the forbidden claim, and none publishes. */
function neverPublishes(rows:EngineHeadline[],forbidden:RegExp){
 const clusters=clusterHeadlines(rows);
 for(const cluster of clusters){
  const brief=buildFactBrief(cluster);
  if(brief)for(const text of [brief.draft.headline,brief.draft.dek,...brief.draft.body])expect(text).not.toMatch(forbidden);
  expect(autoPublishDecision(cluster,brief?.draft??ANY_DRAFT()).publish).toBe(false);
 }
 return clusters;
}
const row=(title:string,owner:string,minutesAgo:number,country='KE')=>headline({title,url:'https://'+owner+'.example/'+encodeURIComponent(title),owner,publisher:owner[0].toUpperCase()+owner.slice(1),country,minutesAgo});

describe('death reports apply only to the subject',()=>{
 it('never turns a celebrity mourning a relative into a death of that celebrity',()=>{
  const rows=[
   row('Diamond Platnumz mourns his grandmother','tuko',60,'TZ'),
   row('Diamond Platnumz pays tribute to grandmother after funeral','mwananchi',40,'TZ'),
   row('Diamond Platnumz grandmother laid to rest in Tandale','globalpublishers',20,'TZ'),
  ];
  const clusters=neverPublishes(rows,/died/i);
  const main=clusters.find(cluster=>cluster.items.length===3)!;
  expect(main).toBeDefined();
  expect(analyseEvent(main).kind).toBe('loss');
  expect(buildFactBrief(main)).toBeNull();
  expect(autoPublishDecision(main,ANY_DRAFT())).toEqual({publish:false,reason:'death_unconfirmed'});
  expect(breakingDecision(main,NOW).reason).not.toBe('high_signal');
 });
 it('treats a relative’s funeral and an RIP post as bereavement, not a death',()=>{
  const rows=[
   row('Bien Aime remembers late father: RIP dad','tuko',90),
   row('Bien Aime buries father in Kisumu','nation',60),
   row('Bien Aime at father funeral in Kisumu','standard',30),
  ];
  for(const cluster of neverPublishes(rows,/died/i))if(cluster.items.length>1)expect(analyseEvent(cluster).kind).toBe('loss');
 });
 it('rejects a possessive death headline even when three outlets carry it',()=>{
  const rows=[
   row('Jose Chameleone’s mother dies','bigeye',60,'UG'),
   row('Jose Chameleone’s mother dies aged 70','softpower',40,'UG'),
   row('Jose Chameleone mother dies in Kampala','nilepost',20,'UG'),
  ];
  const clusters=neverPublishes(rows,/died/i);
  expect(clusters.some(cluster=>analyseEvent(cluster).kind==='death')).toBe(false);
 });
 it('holds a death hoax for the desk',()=>{
  neverPublishes([
   row('Jose Chameleone dies, reports claim','bigeye',60,'UG'),
   row('Jose Chameleone dies: family says reports are fake','softpower',40,'UG'),
   row('Jose Chameleone dies? Manager says singer is alive','nilepost',20,'UG'),
  ],/has died/i);
 });
 it('still reports a death when three outlets say the subject died',()=>{
  const cluster=clusterHeadlines([
   row('Ugandan singer Jose Chameleone dies at 47','bigeye',60,'UG'),
   row('Jose Chameleone dies after short illness','softpower',40,'UG'),
   row('Tributes as Jose Chameleone dies','nilepost',20,'UG'),
  ])[0];
  expect(cluster.items).toHaveLength(3);
  expect(analyseEvent(cluster).kind).toBe('death');
  expect(autoPublishDecision(cluster,buildFactBrief(cluster)!.draft)).toEqual({publish:true});
 });
});

describe('outcome wording needs agreeing outlets',()=>{
 it('never calls a nominee a winner',()=>{
  const cluster=clusterHeadlines([
   row('Sauti Sol nominated for Grammy Awards','nation',90),
   row('Sauti Sol bag Grammy nomination','tuko',60),
   row('Sauti Sol earn first Grammy nomination','standard',30),
  ]).find(item=>item.items.length===3)!;
  expect(analyseEvent(cluster).kind).toBe('nomination');
  const brief=buildFactBrief(cluster)!;
  expect(brief.draft.headline).toBe('Sauti Sol nomination: what we know');
  for(const text of [brief.draft.headline,...brief.draft.body])expect(text).not.toMatch(/winner|\bwon\b|\bwins?\b/i);
 });
 it('never calls an awards host a winner',()=>{
  for(const cluster of clusterHeadlines([
   row('Nadia Mukami to host the AFRIMA Awards in Nairobi','nation',90),
   row('Nadia Mukami named host of AFRIMA Awards','tuko',60),
  ])){
   expect(analyseEvent(cluster).kind).not.toBe('win');
   const brief=buildFactBrief(cluster);
   if(brief)for(const text of [brief.draft.headline,...brief.draft.body])expect(text).not.toMatch(/winner/i);
  }
 });
 it('does not read "drops out" as a new release',()=>{
  for(const cluster of clusterHeadlines([
   row('Otile Brown drops out of Kisumu festival','nation',90),
   row('Otile Brown pulls out of Kisumu festival','tuko',60),
  ])){
   expect(analyseEvent(cluster).kind).not.toBe('release');
   const brief=buildFactBrief(cluster);
   if(brief)expect(brief.draft.body.join(' ')).not.toMatch(/new work/);
  }
 });
 it('treats speculation as no outcome',()=>{
  expect(eventKind(['Sauti Sol could win Album of the Year','Sauti Sol set to win big at AFRIMA'])).not.toBe('win');
 });
});

describe('one person, two events',()=>{
 it('keeps a win and an album by the same artist apart, so neither is corroborated (one report alone needs attributed AI writing)',()=>{
  const clusters=clusterHeadlines([
   row('Diamond Platnumz releases new album Mapenzi','nation',60*5,'TZ'),
   row('Diamond Platnumz wins MTV Europe award in Paris','tuko',30,'TZ'),
  ]);
  expect(clusters).toHaveLength(2);
  for(const cluster of clusters){
   expect(buildFactBrief(cluster)).toBeNull();
   expect(autoPublishDecision(cluster,{...ANY_DRAFT(),verification:'confirmed'})).toEqual({publish:false,reason:'needs_corroboration'});
   expect(autoPublishDecision(cluster,{...ANY_DRAFT(),verification:'attributed'})).toEqual({publish:true});
  }
 });
 it('keeps a gig report and a tour announcement apart',()=>{
  expect(clusterHeadlines([
   row('Otile Brown performs at Nairobi gig','nation',60*10),
   row('Otile Brown announces new tour dates','tuko',30),
  ])).toHaveLength(2);
 });
 it('counts only outlets whose own headline reports the agreed event',()=>{
  const cluster:NewsCluster=clusterHeadlines([
   row('Sauti Sol win Album of the Year at AFRIMA','nation',90),
   row('Sauti Sol win Album of the Year award','tuko',60),
   row('Sauti Sol at AFRIMA Album of the Year night','standard',45),
  ]).find(item=>item.items.length===3)!;
  const analysis=analyseEvent(cluster);
  expect(analysis.kind).toBe('win');
  expect(analysis.reports.map(item=>item.owner).sort()).toEqual(['nation','tuko']);
  expect(buildFactBrief(cluster)!.draft.body[0]).toContain('two independent outlets');
 });
});
