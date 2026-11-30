import {afterEach,expect,it,vi} from 'vitest';
import {fetchNewsSnapshot,newsSnapshotKey,storePublicNewsSnapshot} from '../news-snapshot.mjs';

afterEach(()=>vi.unstubAllGlobals());
it('copies only the last public archives with a bounded lifetime',async()=>{
 const fetch=vi.fn(async()=>Response.json([{headline:'Fixture'}]));
 const put=vi.fn();
 vi.stubGlobal('fetch',fetch);
 await storePublicNewsSnapshot({put});
 expect(put.mock.calls.map(([key,,options])=>[key,options.expirationTtl])).toEqual([
   [newsSnapshotKey('latest-briefs.json'),259200],
   [newsSnapshotKey('archive-briefs.json'),259200],
 ]);
 expect(fetch).toHaveBeenCalledTimes(2);
});
it('protects the last mirror from a bad or oversized response',async()=>{
 const put=vi.fn();
 vi.stubGlobal('fetch',async()=>Response.json({error:'fixture error'}));
 await expect(storePublicNewsSnapshot({put})).rejects.toThrow('news_edition_invalid');
 expect(put).not.toHaveBeenCalled();
 await expect(fetchNewsSnapshot('latest-briefs.json',2)).rejects.toThrow('news_edition_too_large');
});
