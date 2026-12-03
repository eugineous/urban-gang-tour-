import {detectNewsProvider} from '@/lib/shared/news-provider-key';
import {NEWS_DRAFT_MODELS,type NewsProvider} from '@/lib/shared/urban-news';

/**
 * Release 2 drafting providers. The four original providers keep their shared
 * definitions; the five additions live here until lib/shared/urban-news.ts widens
 * NewsProvider. Every name below is identical after that widening, so callers
 * compile before and after it.
 */
export const EXTRA_NEWS_PROVIDERS=['anthropic','deepseek','groq','mistral','openrouter'] as const;
export type ExtraNewsProvider=typeof EXTRA_NEWS_PROVIDERS[number];
export type EngineProvider=NewsProvider|ExtraNewsProvider;
export const ENGINE_PROVIDERS:readonly EngineProvider[]=['gemini','openai','qwen','nvidia',...EXTRA_NEWS_PROVIDERS];

export const ENGINE_DRAFT_MODELS:Record<EngineProvider,readonly string[]>={
 ...(NEWS_DRAFT_MODELS as Record<NewsProvider,readonly string[]>),
 anthropic:['claude-opus-5-5','claude-sonnet-5-5','claude-haiku-5-5'],
 deepseek:['deepseek-chat'],
 groq:['openai/gpt-oss-120b','llama-3.3-70b-versatile'],
 mistral:['mistral-small-latest','mistral-medium-latest'],
 openrouter:['openrouter/auto','meta-llama/llama-3.3-70b-instruct'],
};

/** Worker secret names. Managed (encrypted) keys always take precedence. */
export const PROVIDER_ENV:Record<EngineProvider,string>={
 gemini:'GEMINI_API_KEY',openai:'OPENAI_API_KEY',qwen:'QWEN_API_KEY',nvidia:'NVIDIA_API_KEY',
 anthropic:'ANTHROPIC_API_KEY',deepseek:'DEEPSEEK_API_KEY',groq:'GROQ_API_KEY',mistral:'MISTRAL_API_KEY',openrouter:'OPENROUTER_API_KEY',
};

export function isEngineProvider(value:unknown):value is EngineProvider{
 return typeof value==='string'&&(ENGINE_PROVIDERS as readonly string[]).includes(value);
}

/** Local prefix recognition. Returns null when a key is ambiguous or unknown. */
export function detectEngineProvider(key:string):EngineProvider|null{
 if(typeof key!=='string')return null;
 if(key.startsWith('sk-ant-admin'))return null;
 if(key.startsWith('sk-ant-'))return 'anthropic';
 if(key.startsWith('sk-or-v1-'))return 'openrouter';
 if(key.startsWith('gsk_'))return 'groq';
 return detectNewsProvider(key) as EngineProvider|null;
}

/** Admin and management credentials, and malformed vendor prefixes, are never stored or probed. */
export function forbiddenProviderKey(key:unknown):boolean{
 return typeof key!=='string'||/^sk-(?:ant-admin|admin-)/.test(key)||key.startsWith('sk-or-')&&!key.startsWith('sk-or-v1-');
}

/**
 * The one provider a pasted key can be sent to for a read-only check. A secret
 * is only ever sent to the vendor that issued it, so this returns a single
 * provider or none: a prefix-identified key, or Mistral's bare 32-character
 * format. A generic `sk-` key is shared by DeepSeek, Qwen and OpenAI; it is
 * never probed against other vendors, and the owner picks the provider instead.
 */
export function candidateProvidersForKey(key:string):EngineProvider[]{
 if(forbiddenProviderKey(key)||key.startsWith('sk-ant-')&&!detectEngineProvider(key))return [];
 const detected=detectEngineProvider(key);
 if(detected)return [detected];
 if(/^[A-Za-z0-9]{32}$/.test(key))return ['mistral'];
 return [];
}

/** Shape check before a key is stored. It never contacts the provider. */
export function validEngineProviderKey(provider:EngineProvider,key:unknown):key is string{
 if(typeof key!=='string'||key.length<20||key.length>4096||!/^[A-Za-z0-9_./+=-]+$/.test(key)||/(?:\.{3}|x{8})/i.test(key))return false;
 if(forbiddenProviderKey(key))return false;
 const detected=detectEngineProvider(key);
 if(detected&&detected!==provider)return false;
 if(key.startsWith('AIza'))return provider==='gemini'&&/^AIza[\w-]{35}$/.test(key);
 if(provider==='anthropic')return key.startsWith('sk-ant-');
 if(provider==='openrouter')return key.startsWith('sk-or-v1-');
 if(provider==='groq')return key.startsWith('gsk_');
 if(key.startsWith('sk-'))return provider==='openai'||provider==='qwen'||provider==='deepseek';
 if(provider==='mistral')return /^[A-Za-z0-9]{32}$/.test(key);
 return provider==='gemini'||provider==='nvidia'||provider==='qwen';
}

/** Conservative per-dispatch allowance in US cents, not a price quotation. */
export function reserveEngineDraftCents(provider:EngineProvider,model:string):number{
 switch(provider){
  case 'qwen':return model==='qwen-flash'?2:25;
  case 'gemini':return 25;
  case 'openai':case 'nvidia':return 50;
  case 'anthropic':return model==='claude-haiku-5-5'?3:model==='claude-sonnet-5-5'?12:20;
  case 'deepseek':return 3;
  case 'groq':return 3;
  case 'mistral':return model==='mistral-small-latest'?3:10;
  case 'openrouter':return 15;
 }
 throw Error('invalid_news_provider');
}
