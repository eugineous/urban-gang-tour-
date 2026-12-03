import {describe,expect,it} from 'vitest';
import {AMBIGUOUS_SK_PROVIDERS,KEY_CHECK_MODELS,KEY_PROVIDERS,classifyProviderKey,detectNewsProvider,detectProvider,keyLastFour,validProviderKey} from '@/lib/shared/news-provider-key';
import {ENGINE_DRAFT_MODELS,ENGINE_PROVIDERS,detectEngineProvider,validEngineProviderKey} from '@/lib/server/news-engine/provider-catalog';

const HEX32='0123456789abcdef'.repeat(2);
const FIXTURES=[
 'sk-ant-api03-'+'a'.repeat(40),'sk-ant-admin01-'+'a'.repeat(40),'sk-admin-'+'a'.repeat(40),
 'gsk_'+'b'.repeat(40),'sk-or-v1-'+'c'.repeat(48),'sk-or-'+'c'.repeat(48),
 'nvapi-'+'d'.repeat(40),'AIza'+'G'.repeat(35),'AIza'+'G'.repeat(19),'AQ.fixture-auth-key-12345678',
 'sk-proj-'+'e'.repeat(40),'sk-svcacct-'+'e'.repeat(40),'sk-ws-'+'f'.repeat(30),'sk-sp-'+'f'.repeat(30),
 'sk-'+HEX32,'sk-fixture-ambiguous-12345','A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6','fixture-qwen-private-key-123456',
 'fixture-xxxxxxxx-secret-1234','short-key','x'.repeat(4097),
];

describe('Release 5 key auto-detect (client side, prefix only)',()=>{
 it('names the provider from the prefix as in the spec',()=>{
  expect(detectProvider('sk-ant-api03-x')).toBe('anthropic');
  expect(detectProvider('gsk_x')).toBe('groq');
  expect(detectProvider('sk-or-v1-x')).toBe('openrouter');
  expect(detectProvider('nvapi-x')).toBe('nvidia');
  expect(detectProvider('AIza'+'G'.repeat(35))).toBe('gemini');
  // The original four-provider helper keeps its contract.
  expect(detectNewsProvider('nvapi-x')).toBe('nvidia');
  expect(detectNewsProvider('sk-ant-api03-x')).toBeNull();
 });
 it('treats a plain sk- key as ambiguous and never guesses',()=>{
  expect(detectProvider('sk-'+HEX32)).toBeNull();
  expect(classifyProviderKey('sk-'+HEX32)).toEqual({state:'ambiguous',candidates:AMBIGUOUS_SK_PROVIDERS});
  expect([...AMBIGUOUS_SK_PROVIDERS].sort()).toEqual(['deepseek','openai','qwen']);
  for(const p of AMBIGUOUS_SK_PROVIDERS)expect(validProviderKey(p,'sk-'+HEX32)).toBe(true);
  expect(validProviderKey('anthropic','sk-'+HEX32)).toBe(false);
 });
 it('classifies empty, forbidden, Mistral-shaped and unknown pastes',()=>{
  expect(classifyProviderKey('   ')).toEqual({state:'empty'});
  for(const key of ['sk-ant-admin01-'+'a'.repeat(40),'sk-admin-'+'a'.repeat(40),'sk-or-'+'c'.repeat(48)])expect(classifyProviderKey(key)).toEqual({state:'forbidden'});
  expect(classifyProviderKey(' A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6 ')).toEqual({state:'detected',provider:'mistral',basis:'shape'});
  expect(classifyProviderKey('gsk_'+'b'.repeat(40))).toEqual({state:'detected',provider:'groq',basis:'prefix'});
  expect(classifyProviderKey('fixture-qwen-private-key-123456')).toEqual({state:'unknown'});
 });
 it('mirrors the server catalogue exactly, so the browser and server agree',()=>{
  expect([...KEY_PROVIDERS]).toEqual([...ENGINE_PROVIDERS]);
  for(const p of KEY_PROVIDERS)expect(KEY_CHECK_MODELS[p]).toBe(ENGINE_DRAFT_MODELS[p][0]);
  for(const key of FIXTURES){
   expect(detectProvider(key),key).toBe(detectEngineProvider(key));
   for(const p of KEY_PROVIDERS)expect(validProviderKey(p,key),p+' '+key.slice(0,12)).toBe(validEngineProviderKey(p,key));
  }
 });
 it('exposes at most the last four characters of a key',()=>{
  expect(keyLastFour('sk-ant-api03-'+'k'.repeat(30)+'Z9y8')).toBe('Z9y8');
  expect(keyLastFour('short')).toBeNull();
  expect(keyLastFour(null)).toBeNull();
 });
});
