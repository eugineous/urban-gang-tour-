import {beforeEach,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({q:vi.fn(),invalidate:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:s.q,qSchema:async()=>undefined,hasDb:()=>true}));
vi.mock('@/lib/server/editorial-schema',()=>({ensureEditorialSchema:async()=>undefined}));
vi.mock('@/lib/server/microcache',()=>({invalidate:s.invalidate,cached:async(_k:string,_t:number,fn:()=>unknown)=>fn()}));

const id='c3333333-3333-4333-8333-333333333333';
const row=(extra:Record<string,unknown>={})=>({id,revision:3,live_revision:null,stage:'retracted',draft:{headline:'h'},draft_hash:'f'.repeat(64),slug:'story-c3333333',published_at:null,correction_note:null,created_at:'2026-12-03T00:00:00Z',updated_at:'2026-12-03T00:00:00Z',...extra});
const store=()=>import('@/lib/server/urban-news-store');
beforeEach(()=>{s.q.mockReset();s.invalidate.mockReset()});

it('retracting a story deactivates a breaking flag that points at it in the same statement',async()=>{
 const {retractUrbanNews}=await store();
 s.q.mockResolvedValue([row({breaking_cleared:true})]);
 const item=await retractUrbanNews(id,2,'Facts did not hold up.','owner');
 expect(item).toMatchObject({id,stage:'retracted'});
 const [sql,params]=s.q.mock.calls.at(-1)!;
 // Only the unpublishing projection feeds the flag update, and only for that story's /news/<slug> URL.
 expect(sql).toMatch(/projection AS \([\s\S]*RETURNING urban_news_id,slug/);
 expect(sql).toContain("UPDATE settings SET value=jsonb_set(value,'{active}','false'::jsonb)");
 expect(sql).toContain("WHERE key='urban-news:breaking' AND value->>'url' IN(SELECT '/news/'||slug FROM projection)");
 expect(sql).toContain('EXISTS(SELECT 1 FROM flag) AS breaking_cleared');
 expect(params).toEqual([id,2,'Facts did not hold up.','owner','retracted']);
 expect(s.invalidate).toHaveBeenCalledWith('urban-news:breaking');
 expect(s.invalidate).toHaveBeenCalledWith('urban-news:breaking:render');
});

it('a hold that leaves the live version up does not touch the breaking caches',async()=>{
 const {holdUrbanNews}=await store();
 s.q.mockResolvedValue([row({stage:'held',live_revision:2,breaking_cleared:false})]);
 await holdUrbanNews(id,2,'Checking a detail first.','owner');
 expect(s.invalidate).not.toHaveBeenCalledWith('urban-news:breaking');
 expect(s.invalidate).toHaveBeenCalledWith('site-posts');
});

it('a stale withdraw clears nothing and still reports a conflict',async()=>{
 const {retractUrbanNews}=await store();
 s.q.mockResolvedValueOnce([]).mockResolvedValueOnce([row()]);
 await expect(retractUrbanNews(id,1,'Facts did not hold up.','owner')).rejects.toThrow('news_conflict');
 expect(s.invalidate).not.toHaveBeenCalledWith('urban-news:breaking');
});

it('clearing the banner sets active:false, writes an audit row and drops both cached copies',async()=>{
 const {clearUrbanNewsBreaking}=await store();
 s.q.mockResolvedValue([{id:7}]);
 expect(await clearUrbanNewsBreaking('owner@example.test')).toEqual({cleared:true});
 const [sql,params]=s.q.mock.calls.find(call=>String(call[0]).includes('audit_log'))!;
 expect(sql).toContain("WHERE key='urban-news:breaking' AND value->>'active' IS DISTINCT FROM 'false'");
 // Release 5: clearing the banner also ends any open engine breaking window.
 expect(String(s.q.mock.calls.at(-1)![0])).toContain('UPDATE urban_news_engine_publications SET breaking_until=now() WHERE breaking_until>now()');
 expect(sql).toContain("INSERT INTO audit_log(actor,action,detail) SELECT $1,'urbanNews.breaking.clear'");
 expect(params).toEqual(['owner@example.test']);
 expect(s.invalidate).toHaveBeenCalledWith('urban-news:breaking');
 expect(s.invalidate).toHaveBeenCalledWith('urban-news:breaking:render');
 s.q.mockResolvedValue([]);
 expect(await clearUrbanNewsBreaking('owner@example.test')).toEqual({cleared:false});
 await expect(clearUrbanNewsBreaking('')).rejects.toThrow('invalid_news_actor');
});
