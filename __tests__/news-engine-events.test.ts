import {beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import type {NewsConfigState,UrbanNewsDraft,UrbanNewsItem} from '@/lib/shared/urban-news';
import type {EngineHeadline} from '@/lib/server/urban-news-market-sources';

const s=vi.hoisted(()=>({headlines:vi.fn(),create:vi.fn(),get:vi.fn(),save:vi.fn(),settings:vi.fn(),allowance:vi.fn(),claimed:vi.fn(),claim:vi.fn(),publish:vi.fn(),
 story:vi.fn(),update:vi.fn(),related:vi.fn(),find:vi.fn(),claimEvent:vi.fn(),touch:vi.fn()}));
vi.mock('@/lib/server/urban-news-market-sources',async original=>({...await original<typeof import('@/lib/server/urban-news-market-sources')>(),readEngineHeadlines:s.headlines}));
vi.mock('@/lib/server/urban-news-store',()=>({createUrbanNewsCandidate:s.create,getUrbanNewsItem:s.get,saveUrbanNewsDraft:s.save}));
vi.mock('@/lib/server/news-engine/store',()=>({getEngineSettings:s.settings,remainingEngineAllowance:s.allowance,claimedSourceUrls:s.claimed,claimClusterSources:s.claim,publishEngineStory:s.publish,
 engineStoryBySlug:s.story,updateEngineStory:s.update,relatedEngineSlugs:s.related,recentEngineSubjects:async()=>[],ensureEngineSchema:async()=>{}}));
vi.mock('@/lib/server/news-events',()=>({findEvent:s.find,claimEvent:s.claimEvent,touchEvent:s.touch,postRef:(slug:string)=>'/news/'+slug,candidateRef:(id:string)=>'candidate:'+id,slugFromRef:(ref:string)=>/^\/news\/([a-z0-9][a-z0-9-]*)$/.exec(ref)?.[1]??null}));

const H=3600_000,BUCKET=48*H;
// Day one sits just before a 48-hour bucket boundary and the later coverage just after it (both in the past).
const BOUNDARY=(()=>{const start=Math.floor(Date.now()/BUCKET)*BUCKET;return Date.now()-start<3*H?start-BUCKET:start})();
const DAY1=BOUNDARY-4*H;
const row=(title:string,url:string,owner:string,publisher:string,at:number,country='KE'):EngineHeadline=>({title,url,owner,publisher,feedId:owner,country,language:'English',observedAt:new Date(at).toISOString(),publishedAt:new Date(at).toISOString(),provider:'publisher_feed'});
const first=[
 row('Khaligraph Jones releases new album Invisible Currency ahead of Nairobi show','https://www.tuko.co.ke/entertainment/1-k','tuko','Tuko',DAY1),
 row('Khaligraph Jones drops his Invisible Currency album','https://capitalfm.africa/k/','capital-group','Capital FM',DAY1+15*60_000),
];
const third=row('Rapper Khaligraph Jones unveils Invisible Currency, a 14-track album','https://www.ghafla.co.ke/k/','ghafla','Ghafla Kenya',DAY1+30*60_000);
const nextDay=[
 row('Khaligraph Jones releases Invisible Currency album at packed Nairobi launch','https://nation.africa/kenya/life/k-1','nation-media','Nation',BOUNDARY+60*60_000),
 row('Khaligraph Jones releases Invisible Currency album in Nairobi','https://www.kenyans.co.ke/news/k-2','kenyans','Kenyans.co.ke',BOUNDARY+90*60_000),
];

describe('stable event identity',()=>{
 it('keeps the cluster key when later coverage is added',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const two=clusterHeadlines(first)[0],three=clusterHeadlines([...first,third])[0];
  expect(three.items).toHaveLength(3);
  expect(three.key).toBe(two.key);
  expect(three.eventKey).toBe(two.eventKey);
  expect(two.key).toMatch(/^[a-f0-9]{24}$/);
  expect(two.eventKey).toMatch(/^ent\|khaligraph jones\|release\|\d+$/);
 });
 it('looks next-day coverage up under the neighbouring bucket and every normalized source URL',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {clusterLookupKeys}=await import('@/lib/server/news-engine/event-keys');
  const original=clusterHeadlines(first)[0],later=clusterHeadlines(nextDay)[0];
  expect(later.eventKey).not.toBe(original.eventKey);
  const keys=clusterLookupKeys(later);
  expect(keys).toContain(original.eventKey);
  expect(keys).toContain('url|https://kenyans.co.ke/news/k-2');
 });
 it('normalizes URLs as C1 does and reads Apple ids',async()=>{
  const {normalizeNewsUrl,appleIds,sourceEventKeys}=await import('@/lib/server/news-engine/event-keys');
  expect(normalizeNewsUrl('https://www.bbc.co.uk/news/x?utm_source=a&b=2#top')).toBe('https://bbc.com/news/x?b=2');
  expect(normalizeNewsUrl('https://WWW.BBC.COM/news/x?b=2')).toBe('https://bbc.com/news/x?b=2');
  expect(appleIds(['https://music.apple.com/ke/album/finale/1790000001?i=1790000002'])).toEqual({tracks:['1790000002'],albums:[]});
  expect(sourceEventKeys(['https://music.apple.com/ke/album/finale/1790000001?i=1790000002'])).toEqual(expect.arrayContaining(['chart|1790000002']));
  expect(sourceEventKeys(['https://music.apple.com/ke/album/finale/1790000001'])).toEqual(expect.arrayContaining(['album|1790000001']));
  // Engine keys are the C1 keys, so a brief citing the same article matches.
  const {eventKeys}=await import('@/lib/shared/news-event-key');
  expect(sourceEventKeys(['https://www.bbc.co.uk/news/x'])).toEqual(eventKeys({headline:'',urls:['https://www.bbc.co.uk/news/x']}));
 });
});

const config:NewsConfigState={revision:7,config:{discoveryEnabled:true,draftingEnabled:false,provider:'qwen',model:'qwen-flash',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:true}};
const ID='b2222222-2222-4222-8222-222222222222',SLUG='khaligraph-jones-has-new-work-out-what-we-know-b2222222';
const deps=()=>({generateDraft:vi.fn(async()=>({ok:false,state:'blocked' as const})),hasProviderKey:vi.fn(async()=>false),heartbeat:vi.fn(async()=>true),proposeBreaking:vi.fn(async()=>null),onPublished:vi.fn()});

// Load the engine module graph once, outside the per-test timeout (it is large).
beforeAll(async()=>{await import('@/lib/server/news-engine/run')},60_000);
beforeEach(()=>{
 for(const fn of Object.values(s))fn.mockReset();
 s.settings.mockResolvedValue({settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:0});
 s.allowance.mockResolvedValue(5);
 s.claimed.mockResolvedValue(new Set());
 s.related.mockResolvedValue([]);
 s.find.mockResolvedValue(null);
 s.claimEvent.mockResolvedValue({claimed:true,keys:1});
 s.touch.mockResolvedValue(true);
 s.save.mockImplementation(async(id:string,revision:number,draft:UrbanNewsDraft)=>({...live(draft),id,revision:revision+1,draftHash:'h'+(revision+1),stage:'draft'}));
});
function live(draft:UrbanNewsDraft):UrbanNewsItem{
 return {id:ID,revision:3,draftHash:'h3',liveRevision:3,stage:'live',slug:SLUG,publishedAt:new Date(DAY1+H).toISOString(),correctionNote:null,createdAt:new Date(DAY1).toISOString(),updatedAt:new Date(DAY1+H).toISOString(),draft};
}

describe('follow-ups update the same story',()=>{
 it('next-day coverage of the same event republishes the existing item instead of creating a story',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  const original=buildFactBrief(clusterHeadlines([...first,third])[0])!.draft;
  s.headlines.mockResolvedValue([...first,third,...nextDay]);
  s.find.mockResolvedValue({eventKey:original.eventKey,storyRef:'/news/'+SLUG,lane:'engine',firstPublished:new Date(DAY1+H).toISOString(),lastUpdated:new Date(DAY1+H).toISOString()});
  s.story.mockResolvedValue({candidateId:ID,method:'fact_brief',clusterKey:'k-original',updatedAt:new Date(DAY1+H).toISOString()});
  s.get.mockResolvedValue(live(original));
  s.update.mockResolvedValue(SLUG);
  const d=deps();
  const result=await runNewsEngine(config,'lease-1',100,d);
  expect(result).toMatchObject({published:0,updated:1,attempted:0});
  expect(s.create).not.toHaveBeenCalled();
  expect(s.publish).not.toHaveBeenCalled();
  const saved=s.save.mock.calls[0];
  expect(saved.slice(0,2)).toEqual([ID,3]);
  const draft=saved[2] as UrbanNewsDraft;
  expect(draft.evidence.map(e=>e.independenceKey)).toEqual(['tuko','capital-group','ghafla','nation-media','kenyans']);
  expect(draft.body.at(-1)).toMatch(/^Update, \d{1,2} \w+: Nation and Kenyans\.co\.ke have since reported it, bringing the number of independent outlets covering the story to 5\.$/);
  expect(draft.claims.at(-1)!.evidenceIds.length).toBe(2);
  expect(draft.eventKey).toBe(original.eventKey);
  expect(s.update.mock.calls[0][0]).toMatchObject({clusterKey:'k-original',lease:'lease-1',item:{id:ID,revision:4}});
  expect(d.onPublished).toHaveBeenCalledWith(SLUG);
 });
 it('does not republish when the new coverage adds no independent outlet',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  const original=buildFactBrief(clusterHeadlines([...first,third])[0])!.draft;
  s.headlines.mockResolvedValue([...first,third]);
  s.find.mockResolvedValue({eventKey:original.eventKey,storyRef:'/news/'+SLUG,lane:'engine',firstPublished:new Date(DAY1).toISOString(),lastUpdated:new Date(DAY1).toISOString()});
  s.story.mockResolvedValue({candidateId:ID,method:'fact_brief',clusterKey:'k-original',updatedAt:new Date(DAY1).toISOString()});
  s.get.mockResolvedValue(live(original));
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({published:0,updated:0,covered:1});
  expect(s.save).not.toHaveBeenCalled();
 });
 it('a model-written story keeps its text and gains the new evidence plus a dated update line',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {followUpDraft}=await import('@/lib/server/news-engine/run');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const base=buildFactBrief(clusterHeadlines([...first,third])[0])!.draft;
  const ai:UrbanNewsDraft={...base,headline:'Khaligraph Jones opens a new chapter',body:['One.','Two.','Three.'],claims:[{text:'One.',evidenceIds:['src-1','src-2']}]};
  const next=followUpDraft(ai,'ai_draft',clusterHeadlines(nextDay)[0],'k',DAY1+22*H)!;
  expect(next.draft.headline).toBe(ai.headline);
  expect(next.draft.body.slice(0,3)).toEqual(['One.','Two.','Three.']);
  expect(next.draft.evidence.map(e=>e.id)).toEqual(['src-1','src-2','src-3','src-4','src-5']);
  expect(next.draft.claims.at(-1)).toEqual({text:next.draft.body.at(-1),evidenceIds:['src-4','src-5']});
 });
 it('skips an event a chart story, a brief or the desk owns',async()=>{
  const {runNewsEngine}=await import('@/lib/server/news-engine/run');
  s.headlines.mockResolvedValue([...first,third]);
  s.find.mockResolvedValue({eventKey:'chart|1',storyRef:'/news/brief/2026-12-02/abc',lane:'brief',firstPublished:new Date(DAY1).toISOString(),lastUpdated:new Date(DAY1).toISOString()});
  expect(await runNewsEngine(config,'lease-1',100,deps())).toMatchObject({published:0,covered:1,attempted:0});
  expect(s.create).not.toHaveBeenCalled();
 });
});

describe('story context (C3) and publication gates',()=>{
 it('autoPublishDecision checks disclosure alongside its publication inputs',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const {autoPublishDecision}=await import('@/lib/server/news-engine/policy');
  const cluster=clusterHeadlines([...first,third])[0];
  const draft=buildFactBrief(cluster)!.draft;
  expect(draft).toMatchObject({storyType:'release',eventKey:cluster.eventKey});
  const read=new Set<string>();
  const watched=new Proxy(draft,{get(target,key,receiver){if(typeof key==='string')read.add(key);return Reflect.get(target,key,receiver)}});
  expect(autoPublishDecision(cluster,watched)).toEqual({publish:true});
  expect([...read].sort()).toMatchInlineSnapshot(`
    [
      "author",
      "body",
      "claims",
      "dek",
      "disclosure",
      "evidence",
      "headline",
      "image",
      "risk",
      "subjectKind",
      "verification",
    ]
  `);
 });
 it('the fact brief leads with the event and carries sourced context only',async()=>{
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const {validateUrbanNewsDraft}=await import('@/lib/server/urban-news-policy');
  const draft=buildFactBrief(clusterHeadlines([...first,third])[0])!.draft;
  expect(draft.body[0]).toMatch(/^Khaligraph Jones has released new work, according to three independent outlets/);
  expect(draft.whatWeKnow?.length).toBeGreaterThanOrEqual(2);
  expect(draft.whatWeDontKnow?.length).toBeGreaterThanOrEqual(1);
  expect(draft.kenyaAngle).toContain('Tuko');
  const ids=new Set(draft.evidence.map(e=>e.id));
  expect(draft.quickFacts!.every(fact=>ids.has(fact.sourceId))).toBe(true);
  expect(()=>validateUrbanNewsDraft(draft)).not.toThrow();
 });
 it('drops unsourced quick facts and foreign related slugs, and holds sensitive context',async()=>{
  const {sanitizeContext,contextDecision}=await import('@/lib/server/news-engine/context');
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const base=buildFactBrief(clusterHeadlines([...first,third])[0])!.draft;
  const clean=sanitizeContext({...base,relatedSlugs:['ours-1','theirs'],quickFacts:[{label:'Age',value:'35',sourceId:'made-up'},{label:'Earlier',value:'Our story',sourceId:'archive:ours-1'},{label:'Outlets',value:'3',sourceId:'src-1'}]},['ours-1']);
  expect(clean.relatedSlugs).toEqual(['ours-1']);
  expect(clean.quickFacts!.map(fact=>fact.sourceId)).toEqual(['archive:ours-1','src-1']);
  expect(contextDecision(clean)).toEqual({publish:true});
  expect(contextDecision({...clean,whyItMatters:'The singer was arrested after the show.'})).toEqual({publish:false,reason:'sensitive_topic'});
  expect(contextDecision({...clean,kenyaAngle:'Sponsored by a betting firm.'})).toMatchObject({publish:false});
 });
 it('validates C3 fields strictly',async()=>{
  const {validateUrbanNewsDraft}=await import('@/lib/server/urban-news-policy');
  const {clusterHeadlines}=await import('@/lib/server/news-engine/cluster');
  const {buildFactBrief}=await import('@/lib/server/news-engine/facts');
  const base=buildFactBrief(clusterHeadlines([...first,third])[0])!.draft;
  const chart={market:'KE',position:2,previous:5,peak:2,daysOn:4,otherMarkets:[{market:'TZ',position:3}]};
  expect(()=>validateUrbanNewsDraft({...base,chart,supersededBy:'other-story-1',storyType:'chart'})).not.toThrow();
  expect(()=>validateUrbanNewsDraft({...base,chart:{...chart,extra:1}})).toThrow('invalid_news_context');
  expect(()=>validateUrbanNewsDraft({...base,quickFacts:[{label:'a',value:'b',sourceId:'src-1',url:'https://x.example'}]})).toThrow('invalid_news_context');
  expect(()=>validateUrbanNewsDraft({...base,storyType:'gossip'})).toThrow('invalid_news_context');
  expect(()=>validateUrbanNewsDraft({...base,surprise:true})).toThrow('invalid_news_draft');
 });
});

describe('model output with C3 context',()=>{
 it('keeps sourced quick facts, drops invented ones, and carries the engine-chosen archive and event key',async()=>{
  const {draftFromEvidence}=await import('@/lib/server/urban-news-providers');
  const evidence={id:'src-1',url:'https://www.tuko.co.ke/entertainment/1-khaligraph-album',publisher:'Tuko',title:'Khaligraph Jones releases new album',observedAt:'2026-12-03T08:00:00.000Z',publishedAt:'2026-12-03T08:00:00.000Z',excerpt:'Tuko published a report headlined "Khaligraph Jones releases new album" at 2026-12-03T08:00:00.000Z.',rights:'public_facts' as const,role:'report' as const,independenceKey:'tuko',checked:true};
  const input:UrbanNewsDraft={headline:'Khaligraph Jones',dek:'',body:[],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',evidence:[evidence],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Eugine Micah',disclosure:'x',eventKey:'ent|khaligraph jones|release|1',relatedSlugs:['khaligraph-jones-tour-1a2b3c4d']};
  const output={headline:'Khaligraph Jones has a new album out',dek:'A new album.',body:['The rapper has released a new album.','Tuko was first to report it.','More details are expected.'],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',claims:[{text:'The album was released.',evidenceIds:['src-1']}],
   whyItMatters:'It is his first album in two years.',kenyaAngle:'He is one of Kenya’s best-known rappers.',quickFacts:[{label:'First report',value:'Tuko',sourceId:'src-1'},{label:'Earlier coverage',value:'His tour',sourceId:'archive:khaligraph-jones-tour-1a2b3c4d'},{label:'Age',value:'35',sourceId:'wikipedia'}]};
  let sent='';
  vi.stubGlobal('fetch',async(_url:string,init:RequestInit)=>{sent=String(init.body);return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(output)}}],usage:{prompt_tokens:1,completion_tokens:1}}),{headers:{'Content-Type':'application/json'}})});
  try{
   const {draft}=await draftFromEvidence('groq','openai/gpt-oss-120b','gsk_'+'b'.repeat(40),input);
   expect(draft.quickFacts!.map(fact=>fact.sourceId)).toEqual(['src-1','archive:khaligraph-jones-tour-1a2b3c4d']);
   expect(draft).toMatchObject({whyItMatters:'It is his first album in two years.',eventKey:'ent|khaligraph jones|release|1',relatedSlugs:['khaligraph-jones-tour-1a2b3c4d']});
   expect(JSON.parse(JSON.parse(sent).messages[1].content).archive).toEqual(['khaligraph-jones-tour-1a2b3c4d']);
   // Older model output without the context keys is still accepted.
   const {whyItMatters:_w,kenyaAngle:_k,quickFacts:_q,...legacy}=output;
   vi.stubGlobal('fetch',async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(legacy)}}],usage:{prompt_tokens:1,completion_tokens:1}}),{headers:{'Content-Type':'application/json'}}));
   expect((await draftFromEvidence('groq','openai/gpt-oss-120b','gsk_'+'b'.repeat(40),input)).draft.quickFacts).toBeUndefined();
  }finally{vi.unstubAllGlobals()}
 });
});