// Release 6: IndexNow on story publish and update.
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {newsStoryIndexPaths,pingIndexNow,pingNewsStories} from '@/lib/server/indexnow';

const origin='https://urbangangtour.co.ke';
const fetchMock=vi.fn<typeof fetch>();
const info=vi.fn(),warn=vi.fn();
beforeEach(()=>{
 fetchMock.mockReset().mockResolvedValue(new Response(null,{status:202}));
 vi.stubGlobal('fetch',fetchMock);
 info.mockReset();warn.mockReset();
 vi.spyOn(console,'info').mockImplementation(info);
 vi.spyOn(console,'warn').mockImplementation(warn);
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()});

it('submits the story, the edition fronts, the news sitemap and the feed',async()=>{
 await pingNewsStories(['fresh-story',null,'']);
 expect(fetchMock).toHaveBeenCalledOnce();
 expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).urlList).toEqual([
  origin+'/news/fresh-story',origin+'/news',origin+'/news/east-africa',origin+'/news/global',origin+'/news-sitemap.xml',origin+'/feed.xml',
 ]);
});

it('does nothing without a live slug and drops malformed slugs',async()=>{
 expect(newsStoryIndexPaths([])).toEqual([]);
 expect(newsStoryIndexPaths([null,undefined,''])).toEqual([]);
 await pingNewsStories([]);
 expect(fetchMock).not.toHaveBeenCalled();
 await pingNewsStories(['../admin','Bad Slug']);
 const urls=JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).urlList as string[];
 expect(urls.some(url=>url.includes('admin')||url.includes('Bad'))).toBe(false);
});

it.each([200,202])('logs an accepted HTTP %d delivery with only the status and count',async status=>{
 fetchMock.mockResolvedValue(new Response(null,{status}));
 await pingIndexNow(['/news/fresh-story']);
 expect(info).toHaveBeenCalledWith('[indexnow] delivered',{status,urls:1});
 expect(JSON.stringify(info.mock.calls)).not.toContain('fresh-story');
 expect(warn).not.toHaveBeenCalled();
});

it('accepts the ownership page as a public URL',async()=>{
 await pingIndexNow(['/ownership']);
 expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).urlList).toEqual([origin+'/ownership']);
});
