import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
// @ts-expect-error Independently testable production Worker ES module.
import {createWorker} from '../worker-runtime.mjs';
import {newsDeskCardsHref} from '@/lib/shared/news-archive';

const app={fetch:vi.fn()},context={waitUntil:vi.fn()},worker=createWorker(app);
const news={URBAN_NEWS_ENABLED:'true'};
const origin='https://urbangangtour.co.ke';
const get=(path:string,method='GET')=>new Request(origin+path,{method});
const calledPaths=()=>app.fetch.mock.calls.map(([req])=>new URL((req as Request).url));
beforeEach(()=>{
 vi.clearAllMocks();vi.stubGlobal('caches',{default:{match:vi.fn(),put:vi.fn()}});
 app.fetch.mockImplementation(async(req:Request)=>{
  const url=new URL(req.url);
  if(url.pathname==='/api/site-data/news-desk')return Response.json({pageCount:url.searchParams.get('edition')==='east-africa'?3:1});
  if(url.pathname==='/api/site-data/posts')return Response.json({ok:true,posts:[]});
  return new Response('edition front',{headers:{'Content-Type':'text/html'}});
 });
});
afterEach(()=>vi.unstubAllGlobals());

describe('old ?country links answer a real HTTP 308 at the edge',()=>{
 it.each([
  ['/news?country=TZ','/news/east-africa'],
  ['/news?country=US&category=music','/news/global?category=music'],
  ['/news?country=global&page=2','/news/global?page=2'],
  ['/news?country=KE&utm_source=x','/news?utm_source=x'],
  ['/news/east-africa?country=GB','/news/global'],
  ['/news/global?country=not-a-code','/news/global'],
  ['/news?country=UG&country=US','/news/east-africa'],
 ])('%s -> %s',async(from,to)=>{
  for(const method of ['GET','HEAD']){
   const response=await worker.fetch(get(from,method),news,context);
   expect(response.status).toBe(308);
   expect(response.headers.get('Location')).toBe(origin+to);
  }
  expect(app.fetch).not.toHaveBeenCalled();
 });
 it('keeps the pre-edition behaviour when Urban News is off',async()=>{
  expect((await worker.fetch(get('/news?country=TZ'),{},context)).status).toBe(200);
 });
});

describe('edition fronts are not mistaken for story slugs',()=>{
 it.each(['/news/global','/news/east-africa','/news/east-africa/'])('%s renders instead of the story 404',async path=>{
  const response=await worker.fetch(get(path),news,context);
  expect(response.status).toBe(200);
  expect(calledPaths().map(url=>url.pathname)).not.toContain('/api/site-data/posts');
 });
 it('checks a later East Africa page against the East Africa page count',async()=>{
  const response=await worker.fetch(get('/news/east-africa?page=2'),news,context);
  expect(response.status).toBe(200);
  const desk=calledPaths().find(url=>url.pathname==='/api/site-data/news-desk')!;
  expect(desk.searchParams.get('edition')).toBe('east-africa');
  expect(desk.searchParams.get('page')).toBe('2');
 });
 it('404s a Global page beyond its own page count',async()=>{
  const response=await worker.fetch(get('/news/global?page=2'),news,context);
  expect(response.status).toBe(404);
  const desk=calledPaths().find(url=>url.pathname==='/api/site-data/news-desk')!;
  expect(desk.searchParams.get('edition')).toBe('global');
 });
 it('still 404s an edition path through the story guard when Urban News is off',async()=>{
  expect((await worker.fetch(get('/news/global'),{},context)).status).toBe(404);
 });
});

describe('infinite scroll stays inside its edition',()=>{
 const base={q:'',category:'all',page:1};
 it('carries edition=east-africa for East Africa and edition=global for Global',()=>{
  const ea=new URL(newsDeskCardsHref({...base,edition:'ea'},2),origin);
  expect(ea.pathname).toBe('/api/site-data/news-desk');
  expect(ea.searchParams.get('edition')).toBe('east-africa');
  expect(ea.searchParams.get('page')).toBe('2');
  expect(ea.searchParams.get('include')).toBe('cards');
  expect(new URL(newsDeskCardsHref({...base,edition:'global',category:'music'},3),origin).search).toBe('?category=music&page=3&edition=global&include=cards');
 });
 it('leaves Kenya on the default edition',()=>{
  expect(newsDeskCardsHref({...base,edition:'ke'},2)).toBe('/api/site-data/news-desk?page=2&include=cards');
 });
});
