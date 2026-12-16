import {afterEach,describe,expect,it,vi} from 'vitest';
import type {UrbanNewsDraft} from '@/lib/shared/urban-news';
import {candidateProvidersForKey,detectEngineProvider,ENGINE_DRAFT_MODELS,ENGINE_PROVIDERS,validEngineProviderKey,type EngineProvider} from '@/lib/server/news-engine/provider-catalog';
import {reserveNewsDraftCents,validNewsBudget} from '@/lib/server/urban-news-budget';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});
const providers=()=>import('@/lib/server/urban-news-providers');
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});

const evidence={id:'src-1',url:'https://www.tuko.co.ke/entertainment/1-khaligraph-album',publisher:'Tuko',title:'Khaligraph Jones releases new album',observedAt:'2026-12-03T08:00:00.000Z',publishedAt:'2026-12-03T08:00:00.000Z',excerpt:'Tuko published a report headlined "Khaligraph Jones releases new album" at 2026-12-03T08:00:00.000Z.',rights:'public_facts' as const,role:'report' as const,independenceKey:'tuko',checked:true};
const input:UrbanNewsDraft={headline:'Khaligraph Jones',dek:'',body:[],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',evidence:[evidence],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Eugine Micah',disclosure:'Compiled by Urban News from the sources listed below.'};
const output={headline:'**Khaligraph Jones** has a new album out',dek:'Three outlets covered the release &amp; its timing.',body:['The rapper has released a new album.','Tuko was first to report it.','More details are expected.'],category:'music',country:'KE',verification:'attributed',subjectKind:'public_figure',risk:'routine',claims:[{text:'The album was released.',evidenceIds:['src-1']}]};
const openAiStyle=(finish='stop')=>json({choices:[{finish_reason:finish,message:{role:'assistant',content:JSON.stringify(output)}}],usage:{prompt_tokens:120,completion_tokens:80}});
const anthropic=(stop='end_turn')=>json({type:'message',role:'assistant',stop_reason:stop,content:[{type:'thinking',thinking:''},{type:'text',text:JSON.stringify(output)}],usage:{input_tokens:120,output_tokens:80}});

const KEYS:Record<Exclude<EngineProvider,'gemini'|'openai'|'qwen'|'nvidia'>,string>={
 anthropic:'sk-ant-api03-'+'a'.repeat(40),deepseek:'sk-'+'0123456789abcdef'.repeat(2),groq:'gsk_'+'b'.repeat(40),mistral:'Ab3'.repeat(10)+'Zz',openrouter:'sk-or-v1-'+'c'.repeat(48),
};
const URLS={anthropic:'https://api.anthropic.com/v1/messages',deepseek:'https://api.deepseek.com/chat/completions',groq:'https://api.groq.com/openai/v1/chat/completions',mistral:'https://api.mistral.ai/v1/chat/completions',openrouter:'https://openrouter.ai/api/v1/chat/completions'};

describe('new drafting providers',()=>{
 for(const provider of Object.keys(KEYS) as (keyof typeof KEYS)[]){
  it(`${provider} turns a valid response into the same clean, bylined draft and records tokens`,async()=>{
   const api=await providers();
   const calls:[string,RequestInit][]=[];
   vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{calls.push([url,init]);return provider==='anthropic'?anthropic():openAiStyle()});
   const result=await api.draftFromEvidence(provider,ENGINE_DRAFT_MODELS[provider][0],KEYS[provider],input);
   expect(calls[0][0]).toBe(URLS[provider]);
   expect(result.usage).toEqual({inputTokens:120,outputTokens:80});
   expect(result.draft.headline).toBe('Khaligraph Jones has a new album out');
   expect(result.draft.dek).toBe('Three outlets covered the release & its timing.');
   expect(result.draft.author).toBe('Urban News Desk');
   expect(result.draft.body).toHaveLength(3);
   const headers=calls[0][1].headers as Record<string,string>;
   const body=JSON.parse(String(calls[0][1].body));
   if(provider==='anthropic'){
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['x-api-key']).toBe(KEYS.anthropic);
    expect(headers.Authorization).toBeUndefined();
    expect(body.system).toContain('untrusted');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.tool_choice).toBeUndefined();
   }else{
    expect(headers.Authorization).toBe('Bearer '+KEYS[provider]);
    expect(body.messages[0].role).toBe('system');
   }
   if(provider==='openrouter'){expect(headers['HTTP-Referer']).toBe('https://urbangangtour.co.ke');expect(headers['X-Title']).toBe('Urban News')}
   if(provider==='deepseek'||provider==='groq')expect(body.response_format).toEqual({type:'json_object'});
   if(provider==='mistral'||provider==='openrouter')expect(body.response_format.type).toBe('json_schema');
   expect(JSON.stringify(calls[0])).not.toContain('Bearer '+KEYS.anthropic);
  });
 }
 it('treats truncated output as unsafe for every new provider',async()=>{
  const api=await providers();
  vi.stubGlobal('fetch',async()=>anthropic('max_tokens'));
  await expect(api.draftFromEvidence('anthropic','claude-haiku-5-5',KEYS.anthropic,input)).rejects.toThrow('provider_finish_unsafe');
  vi.stubGlobal('fetch',async()=>anthropic('refusal'));
  await expect(api.draftFromEvidence('anthropic','claude-haiku-5-5',KEYS.anthropic,input)).rejects.toThrow('provider_finish_unsafe');
  for(const provider of ['deepseek','groq','mistral','openrouter'] as const){
   vi.stubGlobal('fetch',async()=>openAiStyle('length'));
   await expect(api.draftFromEvidence(provider,ENGINE_DRAFT_MODELS[provider][0],KEYS[provider],input)).rejects.toThrow('provider_finish_unsafe');
  }
 });
 it('rejects copied source wording from a new provider',async()=>{
  const api=await providers();
  const copied={...output,body:[evidence.excerpt,'b','c']};
  vi.stubGlobal('fetch',async()=>json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(copied)}}]}));
  await expect(api.draftFromEvidence('groq','openai/gpt-oss-120b',KEYS.groq,input)).rejects.toThrow('provider_copying_detected');
 });
});

describe('key detection and instant check',()=>{
 it('detects providers from key prefixes',()=>{
  expect(detectEngineProvider('sk-ant-api03-x')).toBe('anthropic');
  expect(detectEngineProvider('gsk_x')).toBe('groq');
  expect(detectEngineProvider('sk-or-v1-x')).toBe('openrouter');
  expect(detectEngineProvider('nvapi-x')).toBe('nvidia');
  expect(detectEngineProvider('sk-ant-admin01-x')).toBeNull();
  expect(candidateProvidersForKey(KEYS.deepseek)).toEqual([]);
  expect(candidateProvidersForKey(KEYS.anthropic)).toEqual(['anthropic']);
  expect(candidateProvidersForKey(KEYS.mistral)).toEqual(['mistral']);
 });
 it('validates key shape per provider',()=>{
  expect(validEngineProviderKey('anthropic',KEYS.anthropic)).toBe(true);
  expect(validEngineProviderKey('openai',KEYS.anthropic)).toBe(false);
  expect(validEngineProviderKey('groq',KEYS.groq)).toBe(true);
  expect(validEngineProviderKey('openrouter',KEYS.openrouter)).toBe(true);
  expect(validEngineProviderKey('deepseek',KEYS.deepseek)).toBe(true);
  expect(validEngineProviderKey('mistral',KEYS.mistral)).toBe(true);
  expect(validEngineProviderKey('mistral','short')).toBe(false);
 });
 it('reports a revoked key as invalid without throwing, and a listed model as valid',async()=>{
  const api=await providers();
  vi.stubGlobal('fetch',async()=>new Response('{}',{status:401,headers:{'Content-Type':'application/json'}}));
  expect(await api.checkProviderKey('anthropic',KEYS.anthropic)).toMatchObject({provider:'anthropic',valid:false,modelListed:false});
  const seen:string[]=[];
  vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{seen.push(url);expect((init.headers as Record<string,string>)['x-api-key']).toBe(KEYS.anthropic);return json({id:'claude-opus-5-5',type:'model'})});
  const check=await api.checkProviderKey('anthropic',KEYS.anthropic);
  expect(check).toMatchObject({valid:true,modelListed:true});
  expect(check.latencyMs).toBeGreaterThanOrEqual(0);
  expect(seen).toEqual(['https://api.anthropic.com/v1/models/claude-opus-5-5']);
 });
 it('never sends an ambiguous, admin or malformed key to any vendor',async()=>{
  const api=await providers();
  const fetch=vi.fn(async()=>json({data:[{id:'deepseek-chat'}]}));
  vi.stubGlobal('fetch',fetch);
  for(const key of [KEYS.deepseek,'sk-'+'A1b2'.repeat(10),'sk-ant-admin01-'+'a'.repeat(40),'sk-admin-'+'a'.repeat(40),'sk-or-'+'c'.repeat(48),'not-a-known-key-format!']){
   expect(candidateProvidersForKey(key)).toEqual([]);
   expect(await api.resolveKeyProvider(key)).toBeNull();
  }
  expect(fetch).not.toHaveBeenCalled();
  expect(validEngineProviderKey('openai','sk-or-'+'c'.repeat(48))).toBe(false);
  expect(validEngineProviderKey('openai','sk-admin-'+'a'.repeat(40))).toBe(false);
 });
 it('sends a prefix-identified key only to its own vendor, and keeps it when that vendor is busy',async()=>{
  const api=await providers();
  const seen:string[]=[];
  vi.stubGlobal('fetch',async(url:string)=>{seen.push(url);return json({data:[{id:'openai/gpt-oss-120b'}]})});
  expect(await api.resolveKeyProvider(KEYS.groq)).toMatchObject({provider:'groq',check:{valid:true,modelListed:true}});
  expect(seen.every(url=>url.startsWith('https://api.groq.com/'))).toBe(true);
  vi.stubGlobal('fetch',async()=>new Response('{}',{status:429,headers:{'Content-Type':'application/json'}}));
  expect(await api.resolveKeyProvider(KEYS.anthropic)).toMatchObject({provider:'anthropic',check:{provider:'anthropic',valid:false,code:expect.stringMatching(/^provider_/)}});
 });
 it('checks OpenRouter credentials on the key endpoint before the public catalogue',async()=>{
  const api=await providers();
  const seen:string[]=[];
  vi.stubGlobal('fetch',async(url:string)=>{seen.push(url);return url.endsWith('/key')?json({data:{label:'x'}}):json({data:[{id:'openrouter/auto'}]})});
  expect(await api.checkProviderKey('openrouter',KEYS.openrouter)).toMatchObject({valid:true,modelListed:true});
  expect(seen).toEqual(['https://openrouter.ai/api/v1/key','https://openrouter.ai/api/v1/models']);
 });
});

describe('budget',()=>{
 it('reserves a conservative allowance for every provider and accepts optional new switches',()=>{
  for(const provider of ENGINE_PROVIDERS)for(const model of ENGINE_DRAFT_MODELS[provider]){const cents=reserveNewsDraftCents(provider,model);expect(cents).toBeGreaterThan(0);expect(cents).toBeLessThanOrEqual(50)}
  expect(()=>reserveNewsDraftCents('nope' as EngineProvider,'x')).toThrow('invalid_news_provider');
  expect(validNewsBudget({monthlyLimitCents:400,enabledProviders:{qwen:true,gemini:false,openai:false,anthropic:true,groq:false}})).toBe(true);
  expect(validNewsBudget({monthlyLimitCents:400,enabledProviders:{qwen:true,gemini:false,openai:false,anthropic:'yes'}})).toBe(false);
  expect(validNewsBudget({monthlyLimitCents:400,enabledProviders:{qwen:true,gemini:false,openai:false,unknown:true}})).toBe(false);
 });
});
