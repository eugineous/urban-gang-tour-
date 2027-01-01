import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-expect-error Independently testable production Worker ES module.
import {createWorker} from '../worker-runtime.mjs';
import {fetchNewsSnapshot,newsroomArchive} from '../news-snapshot.mjs';
import {newsArchiveHref,newsArchiveQuery} from '@/lib/shared/news-archive';

const app={fetch:vi.fn()},context={waitUntil:vi.fn()},worker=createWorker(app);
const news={URBAN_NEWS_ENABLED:'true'};
const get=(path:string,method='GET')=>new Request('https://urbangangtour.co.ke'+path,{method});
const day='2026-12-02',id='aeabf3d6ec367e105547c735';
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('caches',{default:{match:vi.fn(),put:vi.fn()}});app.fetch.mockResolvedValue(new Response('page',{headers:{'Content-Type':'text/html'}}));});
afterEach(()=>vi.unstubAllGlobals());

describe('#6 news snapshot transport works on workerd',()=>{
 it('asks for manual redirects (workerd rejects "error") and fails closed on any redirect',async()=>{
  const fetch=vi.fn(async()=>new Response(null,{status:302,headers:{Location:'https://elsewhere.example/'}}));vi.stubGlobal('fetch',fetch);
  await expect(fetchNewsSnapshot('latest-briefs.json',1000)).rejects.toThrow('news_edition_unavailable');
  expect(fetch).toHaveBeenCalledWith(newsroomArchive+'latest-briefs.json',expect.objectContaining({redirect:'manual'}));
 });
 it('tells a missing edition (404) apart from a failed read',async()=>{
  vi.stubGlobal('fetch',async()=>new Response('nope',{status:404}));
  await expect(fetchNewsSnapshot('editions/2026-12-02.json',1000)).rejects.toThrow('news_edition_missing');
  vi.stubGlobal('fetch',async()=>new Response('[]',{status:200}));
  expect(await fetchNewsSnapshot('latest-briefs.json',1000)).toBe('[]');
 });
});

describe('#53 malformed story slugs',()=>{
 it('returns 404, not a 503 retry, for broken percent-encoding',async()=>{
  const response=await worker.fetch(get('/news/%E0%A4%A'),news,context);
  expect(response.status).toBe(404);expect(response.headers.get('Retry-After')).toBeNull();expect(app.fetch).not.toHaveBeenCalled();
 });
});

describe('#14/#32/#51 one Kenya edition URL',()=>{
 it('builds /news for Kenya and keeps other editions explicit',()=>{
  expect(newsArchiveHref({q:'',category:'all',page:1,country:'KE'})).toBe('/news');
  // Release 2: a legacy country resolves to its edition path (East Africa / Global), never ?country=.
  expect(newsArchiveHref({q:'',category:'all',page:2,country:'UG'})).toBe('/news/east-africa?page=2');
  expect(newsArchiveHref({q:'',category:'all',page:1,edition:'global'})).toBe('/news/global');
 });
 it('maps legacy country filters onto the three editions',()=>{
  expect(newsArchiveQuery({country:'ZZ'},{newsMode:true}).edition).toBe('global');
  expect(newsArchiveQuery({country:'not a code'},{newsMode:true}).edition).toBe('ke');
  expect(newsArchiveQuery({country:'TZ'},{newsMode:true}).edition).toBe('ea');
  expect(newsArchiveQuery({country:'gb'},{newsMode:true}).edition).toBe('global');
  expect(newsArchiveQuery({country:'global'},{newsMode:true}).edition).toBe('global');
 });
 it.each(['?country=KE','?country=ke&page=2&utm_source=x'])('308s %s to the canonical /news URL at the edge',async query=>{
  const response=await worker.fetch(get('/news'+query),news,context);
  expect(response.status).toBe(308);
  const location=new URL(response.headers.get('Location')!);
  expect(location.pathname).toBe('/news');expect(location.searchParams.has('country')).toBe(false);
  if(query.includes('page'))expect(location.search).toBe('?page=2&utm_source=x');
  expect(app.fetch).not.toHaveBeenCalled();
 });
 it('308s other countries to their edition and leaves legacy mode alone',async()=>{
  const response=await worker.fetch(get('/news?country=UG'),news,context);
  expect(response.status).toBe(308);expect(response.headers.get('Location')).toBe('https://urbangangtour.co.ke/news/east-africa');
  expect((await worker.fetch(get('/news?country=KE'),{},context)).status).toBe(200);
 });
});

describe('#25 brief pages get real HTTP status',()=>{
 it.each(['/news/brief/2026-13-02/'+id,'/news/brief/'+day+'/not-an-id','/news/brief/'+day])('404s a malformed brief URL %s without rendering',async path=>{
  const response=await worker.fetch(get(path),news,context);
  expect(response.status).toBe(404);expect(response.headers.get('X-Robots-Tag')).toBe('noindex');expect(app.fetch).not.toHaveBeenCalled();
 });
 it('renders a well-formed brief path with a single Next render (no lookup round trip), and never touches photo routes',async()=>{
  app.fetch.mockImplementation(async()=>new Response('page',{headers:{'Content-Type':'text/html'}}));
  expect((await worker.fetch(get('/news/brief/'+day+'/'+id),news,context)).status).toBe(200);
  expect(app.fetch).toHaveBeenCalledTimes(1);
  expect(new URL((app.fetch.mock.calls[0][0] as Request).url).pathname).toBe('/news/brief/'+day+'/'+id);
  app.fetch.mockClear();app.fetch.mockResolvedValue(new Response('img',{headers:{'Content-Type':'image/webp'}}));
  expect((await worker.fetch(get('/news/brief/'+day+'/'+id+'/photo/960'),news,context)).status).toBe(200);
  expect(app.fetch).toHaveBeenCalledTimes(1);
 });
});

describe('retired scheduled snapshot mirror',()=>{
 it('never fetches, writes or logs retired snapshot work even with old flags',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try{
   const external=vi.fn(async()=>new Response('private detail',{status:500})),put=vi.fn();
   vi.stubGlobal('fetch',external);
   await worker.scheduled({}, {URBAN_NEWS_ENABLED:'true',GH_DISPATCH_TOKEN:'fixture-token',UGT_MEDIA:{put}});
   expect(external).not.toHaveBeenCalled();expect(put).not.toHaveBeenCalled();
   expect(warn).not.toHaveBeenCalled();
  }finally{warn.mockRestore()}
 });
});
