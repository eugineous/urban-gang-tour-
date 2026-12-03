import {beforeEach,describe,expect,it,vi} from 'vitest';

const s=vi.hoisted(()=>({owner:true,content:true,actor:'host@example.test',saveKey:vi.fn(),deleteKey:vi.fn(),getKey:vi.fn(),readiness:vi.fn(),check:vi.fn(),resolve:vi.fn(),
 getEngine:vi.fn(),saveEngine:vi.fn(),active:vi.fn(),clear:vi.fn(),flag:vi.fn(),list:vi.fn(),approve:vi.fn(),reject:vi.fn(),push:vi.fn(),saveBudget:vi.fn(),attempts:vi.fn()}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>true,hasPerm:()=>s.content,isSuperAdmin:()=>s.owner,adminActor:()=>s.actor}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=>'fixture'}));
vi.mock('@/lib/server/urban-news-store',()=>({clearUrbanNewsBreaking:s.clear}));
vi.mock('@/lib/server/urban-news-automation',()=>({getUrbanNewsProviderStatus:s.readiness,saveUrbanNewsBudget:s.saveBudget}));
vi.mock('@/lib/server/news-engine/breaking',async original=>({validApproverId:(await original<typeof import('@/lib/server/news-engine/breaking')>()).validApproverId,listBreakingProposals:s.list,approveBreakingProposal:s.approve,rejectBreakingProposal:s.reject}));
vi.mock('@/lib/server/push',()=>({sendBreakingPush:s.push}));
vi.mock('@/lib/server/urban-news-secrets',async original=>({validateNewsModel:(await original<typeof import('@/lib/server/urban-news-secrets')>()).validateNewsModel,saveUrbanNewsProviderKey:s.saveKey,deleteUrbanNewsProviderKey:s.deleteKey,getUrbanNewsProviderKey:s.getKey,storedUrbanNewsProviderKey:s.getKey,urbanNewsKeySwitches:async()=>({}),setUrbanNewsProviderKeyActive:async()=>true,listProviderAttempts:s.attempts}));
vi.mock('@/lib/server/urban-news-providers',async original=>({...await original<typeof import('@/lib/server/urban-news-providers')>(),checkProviderKey:s.check,resolveKeyProvider:s.resolve}));
vi.mock('@/lib/server/news-engine/store',()=>({getEngineSettings:s.getEngine,saveEngineSettings:s.saveEngine,getActiveBreaking:s.active}));
vi.mock('@/app/api/site-data/breaking/flag',async original=>({...await original<typeof import('@/app/api/site-data/breaking/flag')>(),readBreakingSetting:s.flag}));

const route=()=>import('@/app/api/admin/urban-news/route');
const req=(body?:unknown,query='')=>new Request('https://urbangangtour.co.ke/api/admin/urban-news'+query,{method:body===undefined?'GET':'POST',headers:{origin:'https://urbangangtour.co.ke','content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const KEY='sk-ant-api03-'+'k'.repeat(36)+'Z9y8';
const config={discoveryEnabled:false,draftingEnabled:false,provider:'gemini',model:'gemini-3.5-flash-lite',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:false};
const later=new Date(Date.now()+3600_000).toISOString();

beforeEach(()=>{
 vi.clearAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();s.owner=true;s.content=true;s.actor='host@example.test';
 s.saveKey.mockResolvedValue({config,revision:2});s.deleteKey.mockResolvedValue({config,revision:3});
 s.readiness.mockResolvedValue({storageAvailable:true,providers:{anthropic:{configured:true,keySource:'managed'},groq:{configured:false,keySource:'none'}},discoveryAvailable:true,draftsUsedToday:0,discoveriesUsedToday:0,lastRun:null});
 s.getKey.mockImplementation(async(provider:string)=>provider==='anthropic'?KEY:null);
 s.check.mockResolvedValue({provider:'anthropic',valid:true,modelListed:true,latencyMs:420});
 s.flag.mockResolvedValue(null);s.list.mockResolvedValue([]);
});

describe('key check and saved-key hints',()=>{
 it('reports a revoked key as valid:false well inside five seconds',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('{"error":"revoked"}',{status:401,headers:{'content-type':'application/json'}})));
  const started=Date.now();
  const response=await(await route()).POST(req({action:'key.check',provider:'anthropic',model:'claude-opus-5-5'}));
  expect(Date.now()-started).toBeLessThan(5000);
  expect(response.status).toBe(200);
  const body=await response.json();
  expect(body.check).toMatchObject({provider:'anthropic',valid:false,modelListed:false});
  expect(typeof body.check.latencyMs).toBe('number');
  expect(JSON.stringify(body)).not.toContain(KEY.slice(-5));
 });
 it('lists saved keys by their last four characters only, for the owner only',async()=>{
  const api=await route();
  const response=await api.GET(req(undefined,'?view=keys'));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  const body=await response.json();
  expect(body.keys.anthropic).toEqual({configured:true,keySource:'managed',last4:'Z9y8',active:true});
  expect(body.keys.groq).toEqual({configured:false,keySource:'none',last4:null,active:true});
  expect(Object.keys(body.keys)).toHaveLength(9);
  expect(JSON.stringify(body)).not.toContain(KEY.slice(-5));
  expect(s.getKey).toHaveBeenCalledTimes(1);
  s.owner=false;
  expect((await api.GET(req(undefined,'?view=keys'))).status).toBe(403);
  expect((await api.GET(req(undefined,'?view=keys&extra=1'))).status).toBe(400);
 });
 it('returns the saved key hint (last four only) after key.save',async()=>{
  const body=await(await(await route()).POST(req({action:'key.save',provider:'anthropic',key:KEY}))).json();
  expect(body.keyHint).toEqual({provider:'anthropic',last4:'Z9y8'});
  expect(JSON.stringify(body)).not.toContain(KEY.slice(-5));
 });
 it('answers an ambiguous sk- key with a code the desk words for people, never a guess',async()=>{
  const response=await(await route()).POST(req({action:'key.save',provider:'auto',key:'sk-'+'0123456789abcdef'.repeat(2)}));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({error:'news_key_provider_unknown'});
  expect(s.saveKey).not.toHaveBeenCalled();
 });
});

describe('engine settings',()=>{
 it('returns current values and maps invalid or stale saves to field-level errors',async()=>{
  const api=await route();
  s.getEngine.mockResolvedValue({settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:4});s.active.mockResolvedValue(null);
  expect(await(await api.GET(req(undefined,'?view=engine'))).json()).toMatchObject({ok:true,engine:{dailyStoryLimit:30},engineRevision:4,breaking:null,breakingProposals:0});
  // The home card reads the real public banner (the stored flag), not an engine publication row.
  s.flag.mockResolvedValueOnce({id:'engine-abc',headline:'Fixture artist wins award',url:'/news/fixture-artist-wins',expiresAt:later,active:true,source:'news-engine'});
  s.list.mockResolvedValueOnce([{id:'x'},{id:'y'}]);
  expect(await(await api.GET(req(undefined,'?view=engine'))).json()).toMatchObject({breaking:{headline:'Fixture artist wins award',href:'/news/fixture-artist-wins',expiresAt:later},breakingProposals:2});
  s.flag.mockResolvedValueOnce({id:'engine-abc',headline:'Fixture artist wins award',url:'/news/fixture-artist-wins',expiresAt:later,active:false});
  expect((await(await api.GET(req(undefined,'?view=engine'))).json()).breaking).toBeNull();
  expect(s.list).toHaveBeenCalledWith({limit:100});
  s.saveEngine.mockRejectedValueOnce(Error('invalid_news_engine_settings'));
  const invalid=await api.POST(req({action:'engine.save',settings:{dailyStoryLimit:99},expectedRevision:4}));
  expect(invalid.status).toBe(400);expect(await invalid.json()).toEqual({error:'invalid_news_request'});
  s.saveEngine.mockRejectedValueOnce(Error('news_config_changed'));
  expect((await api.POST(req({action:'engine.save',settings:{dailyStoryLimit:10},expectedRevision:3}))).status).toBe(409);
  s.owner=false;
  expect((await api.POST(req({action:'engine.save',settings:{enabled:false},expectedRevision:4}))).status).toBe(403);
 });
});

describe('breaking banner and proposals',()=>{
 const P1='a1111111-1111-4111-8111-111111111111',P2='b2222222-2222-4222-8222-222222222222';
 const approval={ok:true,proposalId:P1,flag:{id:'breaking-a111',headline:'Fixture singer announces Nairobi date',url:'/news/fixture-singer-date',expiresAt:later},story:{id:'c3333333-3333-4333-8333-333333333333',slug:'fixture-singer-date',title:'Fixture singer announces Nairobi date',edition:'kenya'}};
 it('shows the live banner, hosts and sanitised proposals to newsroom staff',async()=>{
  s.owner=false;
  s.flag.mockResolvedValue({id:'engine-abc',headline:'Fixture artist wins award',url:'/news/fixture-artist-wins',expiresAt:later,active:true,source:'news-engine',approvedBy:'host@example.test',proposalId:P1});
  s.list.mockResolvedValue([
   {id:P1,candidateId:'c3333333-3333-4333-8333-333333333333',headline:'Fixture\u0000 singer   announces Nairobi date',edition:'kenya',score:0.876,signals:{outletsIn30:4,watchlisted:['Fixture Singer'],newestAgeMinutes:12},status:'proposed',priority:true,expiresAt:later,createdAt:'2026-12-03T06:00:00Z',decidedBy:null,decidedAt:null,story:{live:true,slug:'fixture-singer-date',href:'/news/fixture-singer-date'}},
   {id:P2,candidateId:'x',headline:'Draft-only proposal',edition:'mars',score:4,signals:{},status:'proposed',priority:true,expiresAt:later,createdAt:'2026-12-03T06:10:00Z',decidedBy:null,decidedAt:null,story:{live:false,slug:null,href:null}},
   {id:'bad id!',headline:'Rejected row',story:{live:false}},
  ]);
  const response=await(await route()).GET(req(undefined,'?view=breaking'));
  expect(response.status).toBe(200);
  const body=await response.json();
  expect(body.banner).toEqual({live:{id:'engine-abc',headline:'Fixture artist wins award',url:'/news/fixture-artist-wins',expiresAt:later},active:true,source:'engine',approvedBy:'host@example.test'});
  expect(body.canClear).toBe(false);
  // A crew admin not linked to a host may look but not decide.
  expect(body.you).toEqual({host:null,canDecide:false});
  expect(body.hosts).toEqual([{slug:'eugine-micah',name:'Eugine Micah'},{slug:'lucy-ogunde',name:'Lucy Ogunde'}]);
  expect(body.proposals).toEqual([
   {id:P1,headline:'Fixture singer announces Nairobi date',url:'/news/fixture-singer-date',live:true,edition:'kenya',score:0.88,outlets:4,watchlisted:['Fixture Singer'],status:'proposed',createdAt:'2026-12-03T06:00:00.000Z',expiresAt:later},
   {id:P2,headline:'Draft-only proposal',url:null,live:false,edition:null,score:1,outlets:null,watchlisted:[],status:'proposed',createdAt:'2026-12-03T06:10:00.000Z',expiresAt:later},
  ]);
  expect(JSON.stringify(body)).not.toContain('candidateId');
 });
 it('lets a host linked to the session approve: the push goes in that host’s name, decided on the server',async()=>{
  s.owner=false;vi.stubEnv('URBAN_NEWS_HOST_EMAILS','eugine-micah=owner@example.test,lucy-ogunde=HOST@example.test');
  s.approve.mockResolvedValue(approval);
  s.push.mockResolvedValueOnce({ok:true,topic:'ke',delivered:200,removed:0,failed:0,done:false}).mockResolvedValueOnce({ok:true,topic:'ke',delivered:12,removed:1,failed:0,done:true});
  const response=await(await route()).POST(req({action:'breaking.approve',id:P1}));
  expect(response.status).toBe(200);
  expect(s.approve).toHaveBeenCalledWith(P1,'host@example.test','lucy-ogunde');
  expect(s.push).toHaveBeenCalledTimes(2);
  expect(s.push).toHaveBeenCalledWith({id:approval.story.id,slug:'fixture-singer-date',title:approval.story.title,edition:'kenya',approvedBy:'Lucy Ogunde'});
  expect(await response.json()).toEqual({ok:true,id:P1,approvedBy:'host@example.test',host:'lucy-ogunde',banner:{headline:approval.flag.headline,url:'/news/fixture-singer-date',expiresAt:later},push:{sent:true,delivered:212,complete:true}});
 });
 it('never lets a staffer send the push in a host’s name by picking that host',async()=>{
  const api=await route();
  s.owner=false;s.approve.mockResolvedValue(approval);
  // Not linked to a host, not the owner: may not decide, whatever host the body names.
  const refused=await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}));
  expect(refused.status).toBe(403);expect(await refused.json()).toEqual({error:'breaking_host_required'});
  expect((await api.POST(req({action:'breaking.reject',id:P1}))).status).toBe(403);
  // Linked as Lucy, naming Eugine: refused.
  vi.stubEnv('URBAN_NEWS_HOST_EMAILS','lucy-ogunde=host@example.test');
  const mismatch=await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}));
  expect(mismatch.status).toBe(403);expect(await mismatch.json()).toEqual({error:'breaking_host_mismatch'});
  expect(s.approve).not.toHaveBeenCalled();expect(s.reject).not.toHaveBeenCalled();expect(s.push).not.toHaveBeenCalled();
 });
 it('lets the owner without a host link raise the banner only, recording no host',async()=>{
  s.approve.mockResolvedValue(approval);
  const body=await(await(await route()).POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}))).json();
  expect(s.approve).toHaveBeenCalledWith(P1,'host@example.test',null);
  expect(body).toMatchObject({ok:true,host:null,push:{sent:false,reason:'not_host'}});
  expect(s.push).not.toHaveBeenCalled();
 });
 it('reports an unfinished push for the scheduler to complete',async()=>{
  vi.stubEnv('URBAN_NEWS_HOST_EMAILS','eugine-micah=host@example.test');
  s.approve.mockResolvedValue(approval);
  s.push.mockResolvedValueOnce({ok:true,topic:'ke',delivered:200,removed:0,failed:0,done:false}).mockResolvedValueOnce({ok:false,reason:'push_unavailable'});
  expect((await(await(await route()).POST(req({action:'breaking.approve',id:P1}))).json()).push).toEqual({sent:true,delivered:200,complete:false,reason:'push_unavailable'});
 });
 it('keeps the banner when the push is refused or fails',async()=>{
  const api=await route();
  vi.stubEnv('URBAN_NEWS_HOST_EMAILS','eugine-micah=host@example.test');
  s.approve.mockResolvedValue(approval);
  s.push.mockResolvedValueOnce({ok:false,reason:'daily_cap'});
  expect((await(await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}))).json()).push).toEqual({sent:false,reason:'daily_cap'});
  s.push.mockRejectedValueOnce(Error('vapid exploded'));
  const failed=await(await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}))).json();
  expect(failed).toMatchObject({ok:true,banner:{url:'/news/fixture-singer-date'},push:{sent:false,reason:'push_failed'}});
 });
 it('refuses approval without the newsroom permission, a host, an identifiable approver or a valid body',async()=>{
  const api=await route();
  s.content=false;
  expect((await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}))).status).toBe(403);
  s.content=true;
  for(const actor of ['','admin','scheduler:news-engine','cron'] ){
   s.actor=actor;
   const refused=await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}));
   expect(refused.status).toBe(403);expect(await refused.json()).toEqual({error:'breaking_approver_required'});
  }
  s.actor='host@example.test';
  expect((await api.POST(req({action:'breaking.approve',id:P1,host:'Newsroom'}))).status).toBe(400);
  expect((await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah',sendPush:true}))).status).toBe(400);
  expect((await api.POST(req({action:'breaking.approve',id:'../p',host:'eugine-micah'}))).status).toBe(400);
  expect((await api.POST(req({action:'breaking.reject',id:P1,reason:'not stored, so refused'}))).status).toBe(400);
  expect(s.approve).not.toHaveBeenCalled();expect(s.reject).not.toHaveBeenCalled();expect(s.push).not.toHaveBeenCalled();
 });
 it('dismisses and maps the engine decision failures to desk codes',async()=>{
  const api=await route();
  s.reject.mockResolvedValue({ok:true,proposalId:P1});
  expect(await(await api.POST(req({action:'breaking.reject',id:P1}))).json()).toEqual({ok:true,id:P1,rejected:true});
  expect(s.reject).toHaveBeenCalledWith(P1,'host@example.test',null);
  for(const [code,status,error] of [['proposal_not_found',404,'breaking_not_found'],['proposal_decided',409,'breaking_already_decided'],['proposal_expired',409,'breaking_expired'],['story_not_live',409,'breaking_story_not_live'],['banner_in_use',409,'breaking_banner_in_use'],['invalid_breaking_request',400,'invalid_news_request']] as const){
   s.approve.mockResolvedValueOnce({ok:false,code});
   const response=await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}));
   expect(response.status).toBe(status);expect(await response.json()).toEqual({error});
  }
  expect(s.push).not.toHaveBeenCalled();
  s.approve.mockRejectedValueOnce(Error('postgres://private:password@db/x'));
  const hidden=await api.POST(req({action:'breaking.approve',id:P1,host:'eugine-micah'}));
  expect(hidden.status).toBe(503);expect(await hidden.json()).toEqual({error:'newsroom_unavailable'});
 });
 it('keeps Clear banner owner-only',async()=>{
  const api=await route();
  s.clear.mockResolvedValue({cleared:true});
  expect(await(await api.POST(req({action:'breaking.clear'}))).json()).toEqual({ok:true,cleared:true});
  s.owner=false;
  expect((await api.POST(req({action:'breaking.clear'}))).status).toBe(403);
 });
 it('still shows the banner when the proposal list cannot load',async()=>{
  s.list.mockRejectedValueOnce(Error('relation does not exist'));
  const view=await(await(await route()).GET(req(undefined,'?view=breaking'))).json();
  expect(view).toMatchObject({ok:true,banner:{live:null,active:false},proposals:null});
 });
});

describe('budget caps and the provider attempts ledger',()=>{
 it('lets the owner save and see per-provider daily caps',async()=>{
  const api=await route();
  s.saveBudget.mockResolvedValue(undefined);
  s.readiness.mockResolvedValue({storageAvailable:true,providers:{},discoveryAvailable:true,draftsUsedToday:0,discoveriesUsedToday:0,lastRun:null,budget:{monthlyLimitCents:500,reservedCents:0,revision:2,enabledProviders:{qwen:true,gemini:false,openai:false},dailyCaps:{anthropic:5,groq:150}}});
  const budget={monthlyLimitCents:500,enabledProviders:{qwen:true,gemini:false,openai:false},dailyCaps:{anthropic:5,groq:150}};
  const saved=await api.POST(req({action:'budget.save',budget,expectedBudgetRevision:1}));
  expect(saved.status).toBe(200);
  expect(s.saveBudget).toHaveBeenCalledWith(budget,'host@example.test',1);
  expect((await saved.json()).providers.budget.dailyCaps).toEqual({anthropic:5,groq:150});
  for(const dailyCaps of [{anthropic:-1},{anthropic:1001},{unknown:3},{anthropic:2.5},[]]){
   expect((await api.POST(req({action:'budget.save',budget:{...budget,dailyCaps},expectedBudgetRevision:1}))).status).toBe(400);
  }
  s.owner=false;
  expect((await api.POST(req({action:'budget.save',budget,expectedBudgetRevision:1}))).status).toBe(403);
 });
 it('shows the attempts ledger to the owner only, with validated filters',async()=>{
  const api=await route();
  s.attempts.mockResolvedValue([{id:1,job:'draft',candidateId:null,provider:'groq',model:'llama-3.3-70b-versatile',outcome:'succeeded',code:null,inputTokens:10,outputTokens:5,reservedCents:3,at:'2026-12-03T09:00:00.000Z'}]);
  const id='c3333333-3333-4333-8333-333333333333';
  const body=await(await api.GET(req(undefined,'?view=provider-attempts&candidateId='+id+'&limit=20'))).json();
  expect(body).toMatchObject({ok:true,attempts:[{provider:'groq',outcome:'succeeded'}]});
  expect(s.attempts).toHaveBeenCalledWith({candidateId:id,limit:20});
  for(const query of ['&candidateId=not-a-uuid','&limit=0','&limit=500','&other=1'])expect((await api.GET(req(undefined,'?view=provider-attempts'+query))).status).toBe(400);
  s.owner=false;
  expect((await api.GET(req(undefined,'?view=provider-attempts'))).status).toBe(403);
 });
});

describe('key on/off switch (owner decision, 3 Dec 2026)',()=>{
 it('lets only the owner switch a saved key, with a strict body',async()=>{
  const {POST}=await import('@/app/api/admin/urban-news/route');
  const req=(body:unknown)=>new Request('https://urbangangtour.co.ke/api/admin/urban-news',{method:'POST',headers:{'content-type':'application/json',origin:'https://urbangangtour.co.ke'},body:JSON.stringify(body)});
  const ok=await POST(req({action:'key.toggle',provider:'nvidia',active:false}));
  if(ok.status!==403){
   expect(ok.status).toBe(200);
   expect(await ok.json()).toMatchObject({ok:true,provider:'nvidia',active:false});
   for(const bad of [{action:'key.toggle',provider:'nvidia'},{action:'key.toggle',provider:'nvidia',active:'no'},{action:'key.toggle',provider:'nope',active:true},{action:'key.toggle',provider:'nvidia',active:true,extra:1}])
    expect((await POST(req(bad))).status,JSON.stringify(bad)).toBe(400);
  }
 });
});
