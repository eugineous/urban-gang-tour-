import type {NewsProvider} from './urban-news';

/** Local prefix recognition. Generic sk- keys are used by multiple vendors. */
export function detectNewsProvider(key:string):NewsProvider|null {
 if(key.startsWith('nvapi-'))return 'nvidia';
 if(key.startsWith('AIza')||key.startsWith('AQ.'))return 'gemini';
 if(key.startsWith('sk-ws-')||key.startsWith('sk-sp-'))return 'qwen';
 if(/^sk-(?:proj|svcacct)-/.test(key))return 'openai';
 return null;
}

export function validNewsProviderKey(provider:NewsProvider,key:unknown):key is string {
 if(typeof key!=='string'||key.length<20||key.length>4096||!/^[A-Za-z0-9_./+=-]+$/.test(key)||/(?:\.{3}|x{8})/i.test(key))return false;
 if(/^sk-(?:ant-|or-|admin-|sp-)/.test(key))return false;
 const detected=detectNewsProvider(key);
 if(detected&&detected!==provider)return false;
 if(key.startsWith('AIza'))return /^AIza[\w-]{35}$/.test(key);
 if(key.startsWith('sk-'))return provider==='openai'||provider==='qwen';
 return true;
}

/**
 * Release 5: every provider the key field can store, in the same order as the
 * server catalogue (lib/server/news-engine/provider-catalog.ts ENGINE_PROVIDERS).
 * Client code cannot import that server module, so the names, default check
 * models and shape rules are mirrored here; __tests__/r5-news-admin.test.ts
 * asserts the two stay identical.
 */
export const KEY_PROVIDERS=['gemini','openai','qwen','nvidia','anthropic','deepseek','groq','mistral','openrouter'] as const;
export type KeyProvider=typeof KEY_PROVIDERS[number];
export const KEY_PROVIDER_NAMES:Record<KeyProvider,string>={gemini:'Google Gemini',openai:'OpenAI',qwen:'QwenCloud · Singapore',nvidia:'NVIDIA',anthropic:'Anthropic',deepseek:'DeepSeek',groq:'Groq',mistral:'Mistral',openrouter:'OpenRouter'};
/** The model each provider's read-only key check looks for (the first drafting model in the server catalogue). */
export const KEY_CHECK_MODELS:Record<KeyProvider,string>={gemini:'gemini-3.5-flash-lite',openai:'gpt-4.1-mini',qwen:'qwen-flash',nvidia:'nvidia/nemotron-3.5-lightning-30b-a3b',anthropic:'claude-opus-5-5',deepseek:'deepseek-chat',groq:'openai/gpt-oss-120b',mistral:'mistral-small-latest',openrouter:'openrouter/auto'};
/** A plain `sk-` key is issued by any of these; the owner picks, the server never guesses. */
export const AMBIGUOUS_SK_PROVIDERS:readonly KeyProvider[]=['openai','deepseek','qwen'];

export function isKeyProvider(value:unknown):value is KeyProvider{
 return typeof value==='string'&&(KEY_PROVIDERS as readonly string[]).includes(value);
}

/** Admin and management credentials, and malformed vendor prefixes, are never stored or checked. */
export function forbiddenKeyFormat(key:string):boolean{
 return /^sk-(?:ant-admin|admin-)/.test(key)||key.startsWith('sk-or-')&&!key.startsWith('sk-or-v1-');
}

/** Prefix-only detection, run on the device as the owner types or pastes. Ambiguous or unknown keys give null. */
export function detectProvider(key:string):KeyProvider|null{
 if(typeof key!=='string'||forbiddenKeyFormat(key))return null;
 if(key.startsWith('sk-ant-'))return 'anthropic';
 if(key.startsWith('sk-or-v1-'))return 'openrouter';
 if(key.startsWith('gsk_'))return 'groq';
 return detectNewsProvider(key);
}

export type KeyDetection=
 |{state:'empty'}
 |{state:'forbidden'}
 |{state:'detected';provider:KeyProvider;basis:'prefix'|'shape'}
 |{state:'ambiguous';candidates:readonly KeyProvider[]}
 |{state:'unknown'};

/** What the key field shows for a paste. It never contacts any provider. */
export function classifyProviderKey(raw:string):KeyDetection{
 const key=typeof raw==='string'?raw.trim():'';
 if(!key)return {state:'empty'};
 if(forbiddenKeyFormat(key))return {state:'forbidden'};
 const provider=detectProvider(key);
 if(provider)return {state:'detected',provider,basis:'prefix'};
 if(key.startsWith('sk-'))return {state:'ambiguous',candidates:AMBIGUOUS_SK_PROVIDERS};
 if(/^[A-Za-z0-9]{32}$/.test(key))return {state:'detected',provider:'mistral',basis:'shape'};
 return {state:'unknown'};
}

/** Shape check before a key is sent for saving. Mirrors validEngineProviderKey on the server. */
export function validProviderKey(provider:KeyProvider,key:unknown):key is string{
 if(typeof key!=='string'||key.length<20||key.length>4096||!/^[A-Za-z0-9_./+=-]+$/.test(key)||/(?:\.{3}|x{8})/i.test(key))return false;
 if(forbiddenKeyFormat(key))return false;
 const detected=detectProvider(key);
 if(detected&&detected!==provider)return false;
 if(key.startsWith('AIza'))return provider==='gemini'&&/^AIza[\w-]{35}$/.test(key);
 if(provider==='anthropic')return key.startsWith('sk-ant-');
 if(provider==='openrouter')return key.startsWith('sk-or-v1-');
 if(provider==='groq')return key.startsWith('gsk_');
 if(key.startsWith('sk-'))return provider==='openai'||provider==='qwen'||provider==='deepseek';
 if(provider==='mistral')return /^[A-Za-z0-9]{32}$/.test(key);
 return provider==='gemini'||provider==='nvidia'||provider==='qwen';
}

/** The only part of a saved key that may ever leave the server: its last four characters. */
export function keyLastFour(key:unknown):string|null{
 if(typeof key!=='string'||key.length<12)return null;
 const tail=key.slice(-4);
 return /^[A-Za-z0-9_./+=-]{4}$/.test(tail)?tail:null;
}
