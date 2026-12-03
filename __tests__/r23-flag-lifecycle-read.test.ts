import {beforeEach,expect,it,vi} from 'vitest';
const s=vi.hoisted(()=>({q:vi.fn()}));
vi.mock('@/lib/server/db',()=>({q:s.q,hasDb:()=>true}));
import {readBreakingSetting} from '@/app/api/site-data/breaking/flag';
beforeEach(()=>s.q.mockReset());

it('reads the flag in one query gated on the story still being published (and publicly live for engine flags)',async()=>{
 const flag={id:'engine-abc',headline:'A real headline',url:'/news/story-c3333333',active:true,source:'news-engine'};
 s.q.mockResolvedValue([{value:flag}]);
 expect(await readBreakingSetting()).toEqual(flag);
 expect(s.q).toHaveBeenCalledTimes(1);
 const [sql,params]=s.q.mock.calls[0];
 expect(params).toEqual(['urban-news:breaking']);
 expect(sql).toContain('FROM posts p WHERE p.slug=story.slug AND p.published');
 expect(sql).toContain("s.value->>'source' IS DISTINCT FROM 'news-engine'");
 // Edition and brief pages are not stories, so they are never suppressed.
 expect(sql).toContain("story.slug IN ('east-africa','global','brief')");
});

it('gates engine flags on what readers see, not the editorial stage, so a stage-draft edit of a live story keeps the flag',async()=>{
 // saveUrbanNewsDraft on a live story sets stage='draft' but keeps live_revision,
 // posts.published and urban_news_public.live; hold does the same. The read
 // must therefore not join urban_news_candidates on stage at all.
 s.q.mockResolvedValue([{value:{id:'engine-abc',headline:'A real headline',url:'/news/story-c3333333',source:'news-engine'}}]);
 await readBreakingSetting();
 const [sql]=s.q.mock.calls[0];
 expect(sql).not.toMatch(/stage/);
 expect(sql).not.toContain('urban_news_candidates');
 expect(sql).toContain("to_jsonb(p)->'urban_news_public'->>'live'='true'");
});

it('returns null when the safety net filters the flag out',async()=>{
 s.q.mockResolvedValue([]);
 expect(await readBreakingSetting()).toBeNull();
});
