import {beforeEach,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({owner:true,saveKey:vi.fn(),deleteKey:vi.fn(),readiness:vi.fn(),check:vi.fn(),resolve:vi.fn(),getEngine:vi.fn(),saveEngine:vi.fn(),breaking:vi.fn()}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>true,hasPerm:()=>true,isSuperAdmin:()=>s.owner,adminActor:()=>'fixture-owner'}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=>'fixture'}));
vi.mock('@/lib/server/urban-news-store',()=>({}));
vi.mock('@/lib/server/urban-news-automation',()=>({getUrbanNewsProviderStatus:s.readiness}));
vi.mock('@/lib/server/urban-news-secrets',()=>({saveUrbanNewsProviderKey:s.saveKey,deleteUrbanNewsProviderKey:s.deleteKey}));
vi.mock('@/lib/server/urban-news-providers',async original=>({...await original<typeof import('@/lib/server/urban-news-providers')>(),checkProviderKey:s.check,resolveKeyProvider:s.resolve}));
vi.mock('@/lib/server/news-engine/store',()=>({getEngineSettings:s.getEngine,saveEngineSettings:s.saveEngine}));
vi.mock('@/app/api/site-data/breaking/flag',async original=>({...await original<typeof import('@/app/api/site-data/breaking/flag')>(),readBreakingSetting:s.breaking}));
vi.mock('@/lib/server/news-engine/breaking',async original=>({...await original<typeof import('@/lib/server/news-engine/breaking')>(),listBreakingProposals:async()=>[]}));

const route=()=>import('@/app/api/admin/urban-news/route');
const req=(body?:unknown,query='')=>new Request('https://urbangangtour.co.ke/api/admin/urban-news'+query,{method:body===undefined?'GET':'POST',headers:{origin:'https://urbangangtour.co.ke','content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
const KEY='sk-ant-api03-'+'k'.repeat(40);
beforeEach(()=>{
 vi.clearAllMocks();s.owner=true;
 s.saveKey.mockResolvedValue({config:{discoveryEnabled:false,draftingEnabled:false,provider:'gemini',model:'gemini-3.5-flash-lite',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:false},revision:2});
 s.readiness.mockResolvedValue({storageAvailable:true,providers:{anthropic:{configured:true,keySource:'managed',key:KEY}},discoveryAvailable:true,draftsUsedToday:0,discoveriesUsedToday:0,lastRun:null,budget:{monthlyLimitCents:500,reservedCents:0,revision:1,enabledProviders:{qwen:true,gemini:false,openai:false,anthropic:true}}});
 s.check.mockResolvedValue({provider:'anthropic',valid:true,modelListed:true,latencyMs:420});
});

it('saves a new-provider key, runs the instant check and never echoes the key',async()=>{
 const response=await(await route()).POST(req({action:'key.save',provider:'anthropic',key:KEY}));
 expect(response.status).toBe(200);
 expect(s.saveKey).toHaveBeenCalledWith('anthropic',KEY,'fixture-owner');
 expect(s.check).toHaveBeenCalledWith('anthropic',KEY);
 const body=await response.json();
 expect(body.check).toEqual({provider:'anthropic',valid:true,modelListed:true,latencyMs:420});
 expect(body.providers.providers.anthropic).toEqual({configured:true,keySource:'managed'});
 expect(body.providers.budget.enabledProviders.anthropic).toBe(true);
 expect(JSON.stringify(body)).not.toContain(KEY.slice(4));
});
it('auto-detects the provider of a pasted key',async()=>{
 s.resolve.mockResolvedValue({provider:'groq',check:{provider:'groq',valid:true,modelListed:true,latencyMs:300}});
 const key='gsk_'+'b'.repeat(40);
 const body=await(await(await route()).POST(req({action:'key.save',provider:'auto',key}))).json();
 expect(s.saveKey).toHaveBeenCalledWith('groq',key,'fixture-owner');
 expect(s.check).not.toHaveBeenCalled();
 expect(body.check).toMatchObject({provider:'groq',valid:true});
 s.resolve.mockResolvedValue(null);
 const unknown=await(await route()).POST(req({action:'key.save',provider:'auto',key:'zz'.repeat(15)}));
 expect(unknown.status).toBe(422);
});
it('never sends an admin or ambiguous key to any vendor, and asks the owner to pick',async()=>{
 const actual=await vi.importActual<typeof import('@/lib/server/urban-news-providers')>('@/lib/server/urban-news-providers');
 s.resolve.mockImplementation(actual.resolveKeyProvider);
 const fetch=vi.fn(async()=>new Response('{"data":[]}',{status:200,headers:{'Content-Type':'application/json'}}));
 vi.stubGlobal('fetch',fetch);
 try{
  const api=await route();
  for(const key of ['sk-ant-admin01-'+'a'.repeat(40),'sk-admin-'+'a'.repeat(40),'sk-or-'+'c'.repeat(48)]){
   expect((await api.POST(req({action:'key.save',provider:'auto',key}))).status).toBe(400);
   expect((await api.POST(req({action:'key.save',provider:'openai',key}))).status).toBe(400);
  }
  const ambiguous=await api.POST(req({action:'key.save',provider:'auto',key:'sk-'+'0123456789abcdef'.repeat(2)}));
  expect(ambiguous.status).toBe(422);
  expect(await ambiguous.json()).toEqual({error:'news_key_provider_unknown'});
  expect(fetch).not.toHaveBeenCalled();
  expect(s.saveKey).not.toHaveBeenCalled();
 }finally{vi.unstubAllGlobals()}
});
it('keeps a prefix-identified key when its vendor is rate limited',async()=>{
 s.resolve.mockResolvedValue({provider:'anthropic',check:{provider:'anthropic',valid:false,modelListed:false,latencyMs:20,code:'provider_rate_limited'}});
 const response=await(await route()).POST(req({action:'key.save',provider:'auto',key:KEY}));
 expect(response.status).toBe(200);
 expect(s.saveKey).toHaveBeenCalledWith('anthropic',KEY,'fixture-owner');
 expect((await response.json()).check).toMatchObject({provider:'anthropic',code:'provider_rate_limited'});
});
it('rejects a key whose prefix belongs to another provider',async()=>{
 const response=await(await route()).POST(req({action:'key.save',provider:'openai',key:KEY}));
 expect(response.status).toBe(400);
 expect(s.saveKey).not.toHaveBeenCalled();
});
it('lets only the owner change the engine switch, and shows the active breaking story',async()=>{
 const api=await route();
 s.owner=false;
 expect((await api.POST(req({action:'engine.save',settings:{enabled:false},expectedRevision:0}))).status).toBe(403);
 s.owner=true;
 s.saveEngine.mockResolvedValue({settings:{enabled:false,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:1});
 const saved=await(await api.POST(req({action:'engine.save',settings:{enabled:false},expectedRevision:0}))).json();
 expect(saved).toMatchObject({ok:true,engine:{enabled:false},engineRevision:1});
 expect(s.saveEngine).toHaveBeenCalledWith({enabled:false},'fixture-owner',0);
 s.getEngine.mockResolvedValue({settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},revision:1});
 s.breaking.mockResolvedValue({id:'engine-story-1',headline:'Story headline',url:'/news/story-1',expiresAt:new Date(Date.now()+3600_000).toISOString(),active:true,source:'news-engine'});
 const view=await(await api.GET(req(undefined,'?view=engine'))).json();
 expect(view).toMatchObject({ok:true,engine:{enabled:true},breaking:{href:'/news/story-1'},breakingProposals:0});
});
