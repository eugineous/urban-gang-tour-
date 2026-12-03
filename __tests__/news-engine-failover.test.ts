import {describe,expect,it,vi} from 'vitest';
import {FALL_THROUGH_CODES,runProviderChain,type ChainCandidate,type ChainDeps} from '@/lib/server/news-engine/failover';

const candidate=(provider:ChainCandidate['provider'],skip:string|null=null):ChainCandidate=>({provider,model:provider+'-model',reservedCents:3,skip});
function deps(outcomes:Record<string,Error|string>){
 const log:string[]=[];
 const d={
  start:vi.fn(async()=>1),finish:vi.fn(async()=>{}),skip:vi.fn(async()=>{}),log:(line:string)=>log.push(line),
  call:vi.fn(async(c:ChainCandidate)=>{const outcome=outcomes[c.provider];if(outcome instanceof Error)throw outcome;return {value:outcome,usage:{inputTokens:10,outputTokens:5}}}),
 } satisfies ChainDeps<string>;
 return {d,log};
}

describe('provider chain',()=>{
 it('falls through on 429, 5xx and unsafe finish, logging each reason, and reports who answered',async()=>{
  const {d,log}=deps({anthropic:Error('provider_rate_limited'),openai:Error('provider_unavailable'),gemini:Error('provider_finish_unsafe'),deepseek:'draft'});
  const result=await runProviderChain(candidate('anthropic'),async()=>[candidate('openai'),candidate('gemini'),candidate('deepseek')],d);
  expect(result).toMatchObject({ok:true,provider:'deepseek',value:'draft',reservedCents:12});
  expect(result.attempts.map(row=>[row.provider,row.outcome,row.code])).toEqual([['anthropic','failed','provider_rate_limited'],['openai','failed','provider_unavailable'],['gemini','failed','provider_finish_unsafe'],['deepseek','succeeded',null]]);
  expect(log.join('\n')).toMatch(/anthropic.*provider_rate_limited[\s\S]*openai.*provider_unavailable[\s\S]*gemini.*provider_finish_unsafe/);
  expect(d.start).toHaveBeenCalledTimes(4);
  expect([...FALL_THROUGH_CODES].sort()).toEqual(['provider_finish_unsafe','provider_rate_limited','provider_unavailable']);
 });
 it('skips a capped provider with no request at all',async()=>{
  const {d}=deps({anthropic:'never',openai:'draft'});
  const result=await runProviderChain(candidate('anthropic','provider_daily_cap'),async()=>[candidate('openai')],d);
  expect(result).toMatchObject({ok:true,provider:'openai'});
  expect(d.call).toHaveBeenCalledTimes(1);
  expect(d.call.mock.calls[0][0].provider).toBe('openai');
  expect(d.start).toHaveBeenCalledTimes(1);
  expect(d.skip).toHaveBeenCalledWith(expect.objectContaining({provider:'anthropic'}),'provider_daily_cap');
 });
 it('stops on a content failure instead of shopping the story around',async()=>{
  const {d}=deps({anthropic:Error('provider_copying_detected'),openai:'draft'});
  const fallbacks=vi.fn(async()=>[candidate('openai')]);
  const result=await runProviderChain(candidate('anthropic'),fallbacks,d);
  expect(result).toMatchObject({ok:false,code:'provider_copying_detected',exhausted:false});
  expect(fallbacks).not.toHaveBeenCalled();
  expect(d.call).toHaveBeenCalledTimes(1);
 });
 it('does not read fallbacks when the primary succeeds, and is exhausted when everyone fails',async()=>{
  const ok=deps({anthropic:'draft'});
  const fallbacks=vi.fn(async()=>[candidate('openai')]);
  expect(await runProviderChain(candidate('anthropic'),fallbacks,ok.d)).toMatchObject({ok:true});
  expect(fallbacks).not.toHaveBeenCalled();
  const bad=deps({anthropic:Error('provider_rate_limited'),openai:Error('provider_unavailable')});
  // The primary listed again among the fallbacks is never tried twice.
  const result=await runProviderChain(candidate('anthropic'),async()=>[candidate('anthropic'),candidate('openai')],bad.d);
  expect(result).toMatchObject({ok:false,exhausted:true,code:'provider_unavailable'});
  expect(bad.d.call).toHaveBeenCalledTimes(2);
 });
 it('never starts a request when the ledger write fails',async()=>{
  const {d}=deps({anthropic:'draft'});
  d.start.mockRejectedValue(Error('news_storage_unavailable'));
  await expect(runProviderChain(candidate('anthropic'),async()=>[],d)).rejects.toThrow('news_storage_unavailable');
  expect(d.call).not.toHaveBeenCalled();
 });
});
