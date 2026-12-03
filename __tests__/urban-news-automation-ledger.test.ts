import {beforeEach,expect,it,vi} from 'vitest';

const db=vi.hoisted(()=>({q:vi.fn(),schema:vi.fn(),has:true}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>db.has,q:db.q,qSchema:db.schema,db:()=>null}));
const secrets=()=>import('@/lib/server/urban-news-secrets');
beforeEach(()=>{db.q.mockReset();db.schema.mockReset();db.schema.mockResolvedValue(undefined);db.has=true});

it('creates the attempt ledger and the daily-cap column with the provider schema',async()=>{
 const api=await secrets();
 db.q.mockResolvedValue([]);
 await api.providerAttemptStats();
 const statements=(db.schema.mock.calls[0][0] as string[]).join('\n');
 expect(statements).toContain('CREATE TABLE IF NOT EXISTS urban_news_provider_attempts');
 expect(statements).toContain('ADD COLUMN IF NOT EXISTS daily_caps');
});
it('writes an attempt before the request and never stores a key, and reads caps and backoff',async()=>{
 const api=await secrets();
 db.q.mockResolvedValueOnce([{id:'7'}]);
 expect(await api.startProviderAttempt({job:'draft',runId:'run-1',candidateId:'a1111111-1111-4111-8111-111111111111',provider:'anthropic',model:'claude-opus-5-5',reservedCents:20})).toBe(7);
 const [sql,params]=db.q.mock.calls[0] as [string,unknown[]];
 expect(sql).toMatch(/INSERT INTO urban_news_provider_attempts[\s\S]*'started'/);
 expect(params).toEqual(['draft','run-1','a1111111-1111-4111-8111-111111111111','anthropic','claude-opus-5-5',20]);
 await expect(api.startProviderAttempt({job:'draft',provider:'anthropic',model:'../../evil',reservedCents:1})).rejects.toThrow('invalid_news_run');
 db.q.mockResolvedValueOnce([{provider:'groq',used:'200',limited:true},{provider:'mistral',used:'3',limited:false},{provider:'nope',used:'9',limited:true}]);
 expect(await api.providerAttemptStats()).toEqual({used:{groq:200,mistral:3},backoff:['groq']});
 db.has=false;
 expect(await api.providerAttemptStats()).toEqual({used:{},backoff:[]});
 expect(await api.startProviderAttempt({job:'classification',provider:'groq',model:'llama-3.3-70b-versatile',reservedCents:1})).toBeNull();
});
it('finishes a needs_human run as failed in the ledger, keeps the reason and charges the whole chain',async()=>{
 const api=await secrets();
 db.q.mockResolvedValue([]);
 const result=await api.finishUrbanNewsRun('run-1',{ok:false,state:'needs_human',code:'needs_human',attempts:[{provider:'openai',model:'gpt-4.1-mini',outcome:'failed',code:'provider_rate_limited'},{provider:'evil',model:'x',outcome:'failed',code:null} as never]},undefined,{provider:'anthropic',model:'claude-opus-5-5',reservedCents:70});
 expect(result).toEqual({ok:false,state:'needs_human',code:'needs_human',id:'run-1',attempts:[{provider:'openai',model:'gpt-4.1-mini',outcome:'failed',code:'provider_rate_limited'}]});
 const [sql,params]=db.q.mock.calls.at(-1) as [string,unknown[]];
 expect(sql).toContain('reserved_cost_cents=$5,provider=$6,model=$7');
 expect(params[1]).toBe('failed');
 expect(params.slice(4)).toEqual([70,'anthropic','claude-opus-5-5']);
 // A drafting provider is kept on a successful run for the audit.
 expect(await api.finishUrbanNewsRun('run-2',{ok:true,state:'complete',drafted:1,provider:'anthropic',model:'claude-opus-5-5'},{inputTokens:5,outputTokens:6})).toMatchObject({provider:'anthropic',model:'claude-opus-5-5',drafted:1});
});
