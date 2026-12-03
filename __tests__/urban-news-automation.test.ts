import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {UrbanNewsConfig,UrbanNewsItem} from '@/lib/shared/urban-news';
it('explicit manual actions work while scheduled discovery and drafting remain disabled',async()=>{const api=await automation();state.config.mockResolvedValue({...config,discoveryEnabled:false,draftingEnabled:false});state.draft.mockResolvedValue({draft:{...item.draft,body:['Fixture reporting.'],claims:[{text:'Fixture report',evidenceIds:['primary']}]},usage:{inputTokens:5,outputTokens:5}});state.fetch.mockResolvedValue([]);state.ingest.mockResolvedValue({added:0,duplicates:0});expect(await api.generateUrbanNewsDraft(item.id,2,'manual-draft','owner',manualSelection)).toMatchObject({ok:true,state:'complete'});expect(await api.discoverUrbanNews('manual-discovery','owner')).toMatchObject({ok:true,state:'complete'});expect(state.reserve).toHaveBeenCalledTimes(2)});
const state=vi.hoisted(()=>({autoChart:vi.fn(),chartBackup:vi.fn(),market:vi.fn(),country:vi.fn(),candidates:vi.fn(),readiness:vi.fn(),config:vi.fn(),configState:vi.fn(),dispatchDraft:vi.fn(),key:vi.fn(),reserve:vi.fn(),read:vi.fn(),dispatch:vi.fn(),finish:vi.fn(),fetch:vi.fn(),draft:vi.fn(),get:vi.fn(),save:vi.fn(),hold:vi.fn(),ingest:vi.fn(),release:vi.fn(),overview:vi.fn(),lease:vi.fn(),heartbeat:vi.fn(),unlease:vi.fn(),ping:vi.fn()}));
vi.mock('@/lib/server/indexnow',()=>({pingNewsStories:state.ping}));
vi.mock('@/lib/server/urban-news-market-sources',()=>({discoverMarketSources:state.market,fetchKenyaChartBackup:state.chartBackup,eligibleGlobalNewsLead:()=>true}));
vi.mock('@/lib/server/urban-news-market-queue',()=>({chooseDiscoveryCountry:state.country,listReadyMarketDrafts:state.candidates}));
vi.mock('@/lib/server/urban-news-secrets',async original=>({...await original<typeof import('@/lib/server/urban-news-secrets')>(),pausedUrbanNewsProviders:async()=>[],getUrbanNewsProviderStatus:state.readiness,getUrbanNewsConfig:state.config,chartEditionConfig:state.configState,getUrbanNewsConfigState:state.configState,dispatchUrbanNewsDraftRun:state.dispatchDraft,getUrbanNewsProviderKey:state.key,reserveUrbanNewsRun:state.reserve,readUrbanNewsRun:state.read,dispatchUrbanNewsRun:state.dispatch,finishUrbanNewsRun:state.finish,claimUrbanNewsLease:state.lease,heartbeatUrbanNewsLease:state.heartbeat,releaseUrbanNewsLease:state.unlease,newsRunFingerprint:(v:unknown)=>JSON.stringify(v),safeNewsError:(e:unknown)=>e instanceof Error&&['provider_timeout','provider_evidence_invalid'].includes(e.message)?e.message:'provider_unavailable'}));
vi.mock('@/lib/server/urban-news-providers',async original=>({...await original<typeof import('@/lib/server/urban-news-providers')>(),fetchKenyaMusicLead:async()=>{throw Error('fixture_feed_unavailable')},fetchDiscoveredNews:state.fetch,draftFromEvidence:state.draft}));
vi.mock('@/lib/server/urban-news-store',()=>({publishScheduledChartBrief:state.autoChart,getUrbanNewsItem:state.get,saveUrbanNewsDraft:state.save,holdUrbanNews:state.hold,ingestUrbanNewsCandidates:state.ingest,releaseApprovedUrbanNews:state.release,getUrbanNewsOverview:state.overview}));
const config:UrbanNewsConfig={discoveryEnabled:true,draftingEnabled:true,provider:'gemini',model:'gemini-3.5-flash-lite',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:true};
const manualSelection={configRevision:1,provider:config.provider,model:config.model,mode:'manual' as const};
const item:UrbanNewsItem={id:'a1111111-1111-4111-8111-111111111111',revision:2,liveRevision:null,draftHash:'hash-fixture',stage:'draft',createdAt:'2026-11-17T10:00:00Z',updatedAt:'2026-11-17T10:00:00Z',slug:null,publishedAt:null,correctionNote:null,draft:{headline:'New album announcement',dek:'',body:[],category:'music',country:'Global',verification:'attributed',subjectKind:'public_figure',risk:'routine',evidence:[{id:'primary',url:'https://artist.example/announcement',publisher:'Artist',title:'Album',observedAt:'2026-11-17T10:00:00Z',publishedAt:null,excerpt:'The artist has announced a new album in this fixture evidence.',rights:'public_facts',role:'primary',independenceKey:'artist',checked:true}],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Urban News',disclosure:''}};
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');for(const fn of Object.values(state))fn.mockReset();state.config.mockResolvedValue({...config});state.configState.mockImplementation(async()=>({config:await state.config(),revision:1}));state.dispatchDraft.mockImplementation(async(id)=>await state.dispatch(id)?{ok:true}:{ok:false,code:'provider_outcome_unknown'});state.key.mockResolvedValue('fixture-key');state.read.mockResolvedValue(null);state.reserve.mockResolvedValue({ok:true,state:'prepared',id:'run-1'});state.dispatch.mockResolvedValue(true);state.finish.mockImplementation(async(_id,result)=>result);state.get.mockResolvedValue(structuredClone(item));state.save.mockResolvedValue(item);state.hold.mockResolvedValue(item);state.ingest.mockResolvedValue({added:1,duplicates:0});state.release.mockResolvedValue({released:0,slugs:[]});state.fetch.mockResolvedValue([]);state.chartBackup.mockRejectedValue(Error('chart_unavailable'));state.country.mockResolvedValue('Kenya');state.market.mockResolvedValue([]);state.lease.mockResolvedValue('lease-fixture');state.heartbeat.mockResolvedValue(true);state.unlease.mockResolvedValue(undefined);state.candidates.mockResolvedValue([]);state.ping.mockResolvedValue(undefined)});
afterEach(()=>vi.unstubAllEnvs());
function automation(){return import('@/lib/server/urban-news-automation')}
it('permits public-source discovery on a keyless desk while requiring consent for model drafts',async()=>{
 const api=await automation();
 state.key.mockResolvedValue(null);
 expect(await api.generateUrbanNewsDraft(item.id,2,'request-a','owner',manualSelection)).toMatchObject({state:'blocked',code:'news_key_unavailable'});
 state.config.mockResolvedValue({...config,termsConfirmed:false});
 expect(await api.generateUrbanNewsDraft(item.id,2,'request-b','owner',manualSelection)).toMatchObject({state:'blocked',code:'news_terms_required'});
 expect(state.reserve).not.toHaveBeenCalled();
 expect(await api.discoverUrbanNews('request-c','owner')).toMatchObject({state:'complete'});
 expect(state.market).toHaveBeenCalledWith('Kenya',5);
 expect(state.reserve).toHaveBeenCalledTimes(1);
 expect(state.draft).not.toHaveBeenCalled();
});
it('makes durable reservation and send claim before provider I/O and persists a private draft only',async()=>{const api=await automation();const generated={...item.draft,body:['Original fixture draft.'],claims:[{text:'An album was announced',evidenceIds:['primary']}]};state.draft.mockImplementation(async()=>{expect(state.dispatch).toHaveBeenCalledWith('run-1');expect(state.reserve).toHaveBeenCalledTimes(1);return {draft:generated,usage:{inputTokens:10,outputTokens:20}}});expect(await api.generateUrbanNewsDraft(item.id,2,'request-a','owner',manualSelection)).toMatchObject({ok:true,state:'complete',drafted:1});expect(state.save).toHaveBeenCalledWith(item.id,2,generated,'owner');expect(state.release).not.toHaveBeenCalled()});
it('replays terminal response loss before fetching changed revisions and never resends unknown jobs',async()=>{const api=await automation();state.read.mockResolvedValue({ok:true,state:'complete',drafted:1,id:'run-1'});state.get.mockRejectedValue(Error('should-not-read-new-revision'));expect(await api.generateUrbanNewsDraft(item.id,2,'request-a','owner',manualSelection)).toMatchObject({state:'complete',drafted:1});state.read.mockResolvedValue({ok:false,state:'unknown',code:'provider_outcome_unknown'});expect(await api.generateUrbanNewsDraft(item.id,2,'request-a','owner',manualSelection)).toMatchObject({state:'unknown'});expect(state.draft).not.toHaveBeenCalled();expect(state.reserve).not.toHaveBeenCalled()});
it('holds invalid evidence or model IDs and keeps timeout outcomes unknown instead of retrying',async()=>{const api=await automation();state.draft.mockRejectedValue(Error('provider_evidence_invalid'));expect(await api.generateUrbanNewsDraft(item.id,2,'request-a','owner',manualSelection)).toMatchObject({state:'failed',code:'provider_evidence_invalid'});expect(state.hold).toHaveBeenCalledWith(item.id,2,'provider_evidence_invalid','owner');state.draft.mockRejectedValue(Error('provider_timeout'));expect(await api.generateUrbanNewsDraft(item.id,2,'request-b','owner',manualSelection)).toMatchObject({state:'unknown',code:'provider_timeout'});expect(state.draft).toHaveBeenCalledTimes(2)});
it('does not send after losing the dispatch claim, or generate from discovery metadata alone',async()=>{const api=await automation();state.dispatch.mockResolvedValue(false);expect(await api.discoverUrbanNews('request-a','owner')).toMatchObject({state:'unknown'});expect(state.fetch).not.toHaveBeenCalled();state.get.mockResolvedValue({...item,draft:{...item.draft,evidence:[]}});expect(await api.generateUrbanNewsDraft(item.id,2,'request-b','owner',manualSelection)).toMatchObject({state:'blocked',code:'insufficient_evidence'});expect(state.draft).not.toHaveBeenCalled()});
it('scheduler releases approved snapshots but does not send with all automation flags off',async()=>{const api=await automation();state.config.mockResolvedValue({...config,discoveryEnabled:false,draftingEnabled:false,termsConfirmed:false});state.release.mockResolvedValue({released:1,slugs:['approved-story']});expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:true,released:1});expect(state.fetch).not.toHaveBeenCalled();expect(state.draft).not.toHaveBeenCalled();expect(state.unlease).toHaveBeenCalledWith('lease-fixture');expect(state.ping).toHaveBeenCalledWith(['approved-story'])});
it('pings IndexNow once, after the lease is released, for every story the run made live',async()=>{
 const api=await automation();
 state.config.mockResolvedValue({...config,discoveryEnabled:false,draftingEnabled:false,automaticChartBriefs:true});
 state.release.mockResolvedValue({released:2,slugs:['released-a','released-b']});
 state.autoChart.mockImplementation(async(_revision:number,_lease:string,_tick:number,onPublished?:(slug:string)=>void)=>{onPublished?.('chart-brief-ke');onPublished?.('released-a');return 1});
 state.unlease.mockImplementation(async()=>{expect(state.ping).not.toHaveBeenCalled()});
 expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:true,released:2,automaticPublished:1});
 expect(state.ping).toHaveBeenCalledTimes(1);
 expect(state.ping).toHaveBeenCalledWith(['released-a','released-b','chart-brief-ke']);
 // Nothing live: no IndexNow request at all. A failing ping never fails the run.
 state.ping.mockClear();state.release.mockResolvedValue({released:0,slugs:[]});state.autoChart.mockResolvedValue(0);
 expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:true});
 expect(state.ping).not.toHaveBeenCalled();
 state.release.mockResolvedValue({released:1,slugs:['x-story']});state.ping.mockRejectedValue(Error('offline'));
 expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:true,released:1});
});
it('failed correction generation never holds or withdraws the existing live snapshot',async()=>{const api=await automation();state.get.mockResolvedValue({...item,liveRevision:1,stage:'live'});state.draft.mockRejectedValue(Error('provider_evidence_invalid'));expect(await api.generateUrbanNewsDraft(item.id,2,'correction-request','owner',manualSelection)).toMatchObject({state:'failed'});expect(state.hold).not.toHaveBeenCalled();expect(state.save).not.toHaveBeenCalled()});

it('does not switch an in-flight scheduled draft to a newly paused provider',async()=>{const api=await automation();state.config.mockResolvedValueOnce({...config,discoveryEnabled:false,provider:'openai',model:'gpt-4.1-mini'}).mockResolvedValue({...config,discoveryEnabled:false,draftingEnabled:false,provider:'qwen',model:'qwen3.8-flash'});state.candidates.mockResolvedValue([item]);state.draft.mockResolvedValue({draft:item.draft,usage:{inputTokens:1,outputTokens:1}});const result=await api.runUrbanNewsAutomation();expect(result).toMatchObject({ok:false,state:'blocked',code:'news_config_changed'});expect(state.draft).not.toHaveBeenCalled();expect(state.reserve).not.toHaveBeenCalled()});

it('rejects a manual provider selection that differs from saved settings before reserving or reading a key',async()=>{const api=await automation();state.config.mockResolvedValue({...config,provider:'openai',model:'gpt-4.1-mini'});state.draft.mockResolvedValue({draft:item.draft,usage:{inputTokens:1,outputTokens:1}});const result=await api.generateUrbanNewsDraft(item.id,2,'manual-config-race','owner',{configRevision:1,provider:'qwen',model:'qwen3.8-flash',mode:'manual'});expect(result).toMatchObject({ok:false,state:'blocked',code:'news_config_changed'});expect(state.key).not.toHaveBeenCalled();expect(state.reserve).not.toHaveBeenCalled();expect(state.draft).not.toHaveBeenCalled()});

it('does not contact a model after atomic dispatch rejects a late configuration change',async()=>{const api=await automation();state.dispatchDraft.mockResolvedValue({ok:false,code:'news_config_changed'});state.draft.mockResolvedValue({draft:item.draft,usage:{inputTokens:1,outputTokens:1}});expect(await api.generateUrbanNewsDraft(item.id,2,'late-config-race','owner',{configRevision:1,provider:config.provider,model:config.model,mode:'manual'})).toMatchObject({ok:false,state:'blocked',code:'news_config_changed'});expect(state.draft).not.toHaveBeenCalled()});

it('dispatches approved, configured writers concurrently on different revisions, preserving a sibling success after a timeout',async()=>{
 const api=await automation();
 state.config.mockResolvedValue({...config,discoveryEnabled:false,parallelProviders:['qwen','nvidia','openai'],dailyMarketTarget:5,voice:'Use short paragraphs.'});
 state.readiness.mockResolvedValue({storageAvailable:true,budget:{reservedCents:0,monthlyLimitCents:500,enabledProviders:{gemini:true,qwen:true,nvidia:false,openai:true}},providers:{gemini:{configured:true},qwen:{configured:true},openai:{configured:false}}});
 const second={...item,id:'b2222222-2222-4222-8222-222222222222'};
 state.candidates.mockResolvedValue([item,second]);
 state.get.mockImplementation(async id=>id===item.id?item:second);
 let unblock!:()=>void;
 const otherStarted=new Promise<void>(resolve=>{unblock=resolve});
 state.draft.mockImplementation(async(provider,model,_key,_draft,voice)=>{
  expect(voice).toBe('Use short paragraphs.');
  if(provider==='gemini'){await otherStarted;throw Error('provider_timeout')}
  expect([provider,model]).toEqual(['qwen','qwen-flash']);
  unblock();
  return {draft:second.draft,usage:{inputTokens:8,outputTokens:3}};
 });
 expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:false,state:'unknown',code:'provider_timeout',drafted:1});
 expect(state.candidates).toHaveBeenCalledWith(5,2);
 expect(state.draft).toHaveBeenCalledTimes(2);
 expect(state.save).toHaveBeenCalledWith(second.id,2,second.draft,'scheduler');
 expect(new Set(state.reserve.mock.calls.map(call=>call[1])).size).toBe(2);
 expect(new Set(state.reserve.mock.calls.map(call=>call[2])).size).toBe(2);
});
it('retains a bounded market candidate when the headline source fills the batch',async()=>{
 const api=await automation();
 state.config.mockResolvedValue({...config,dailyMarketTarget:5});
 state.country.mockResolvedValue('Nigeria');
 state.market.mockResolvedValue([{title:'Regional lead'}]);
 state.fetch.mockResolvedValue(Array(50).fill({title:'Headline'}));
 expect(await api.discoverUrbanNews('market-fixture','owner')).toMatchObject({ok:true});
 expect(state.market).toHaveBeenCalledWith('Nigeria',5);
 expect(state.ingest.mock.calls[0][0].length).toBeLessThanOrEqual(4);
 expect(state.ingest.mock.calls[0][0]).toContainEqual({title:'Regional lead'});
});

it('runs factual chart publication only under its own owner setting and isolates a feed failure from model work',async()=>{
 const api=await automation();
 state.config.mockResolvedValue({...config,discoveryEnabled:false});
 await api.runUrbanNewsAutomation();
 expect(state.autoChart).not.toHaveBeenCalled();
 state.config.mockResolvedValue({...config,discoveryEnabled:false,automaticChartBriefs:true,draftingEnabled:false});
 state.autoChart.mockResolvedValue(1);
 expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:true,automaticPublished:1});
 expect(state.autoChart).toHaveBeenCalledWith(1,'lease-fixture',expect.any(Number),expect.any(Function));
 expect(state.key).not.toHaveBeenCalled();
 state.config.mockResolvedValue({...config,discoveryEnabled:false,automaticChartBriefs:true});
 state.autoChart.mockRejectedValue(Error('provider_timeout'));
 state.candidates.mockResolvedValue([item]);
 state.draft.mockResolvedValue({draft:item.draft,usage:{inputTokens:2,outputTokens:2}});
 expect(await api.runUrbanNewsAutomation()).toMatchObject({ok:false,code:'provider_timeout',automaticPublished:0,drafted:1});
});
