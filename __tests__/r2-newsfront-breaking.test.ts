import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';

const mocks=vi.hoisted(()=>({setting:null as unknown,budget:vi.fn(()=>true),fail:false,path:'/news'}));
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:async()=>{if(mocks.fail)throw Error('db down');return mocks.setting===null?[]:[{value:mocks.setting}]}}));
vi.mock('@/lib/server/microcache',()=>({cached:(_key:string,_ttl:number,fn:()=>Promise<unknown>)=>fn()}));
vi.mock('@/lib/server/ratelimit',()=>({clientIp:()=>'',deviceId:()=>'device',PUBLIC_READ_NETWORK_LIMIT:600,rateLimit:mocks.budget}));
vi.mock('next/navigation',()=>({usePathname:()=>mocks.path}));
import {GET} from '@/app/api/site-data/breaking/route';
import {breakingStoryUrl,publicBreaking} from '@/app/api/site-data/breaking/flag';
import BreakingNewsBar,{BREAKING_DISMISS_COOKIE,BREAKING_DISMISS_STORAGE_KEY,BREAKING_QUIET_PATHS,isBreakingFlag} from '@/app/_components/BreakingNewsBar';
import BreakingNews,{BREAKING_DISMISSED_BOOTSTRAP,DISMISS_COOKIE,DISMISS_STORAGE_KEY} from '@/app/_components/BreakingNews';
import {readLiveBreaking} from '@/app/api/site-data/breaking/flag';

const now=Date.parse('2026-12-03T10:00:00Z');
const flag={id:'brk-1',headline:'**Sauti Sol** announce reunion &amp; tour',url:'/news/sauti-sol-reunion',expiresAt:'2026-12-03T14:00:00Z',active:true,editorNote:'private'};
const request=()=>new Request('https://urbangangtour.co.ke/api/site-data/breaking');
beforeEach(()=>{vi.stubEnv('URBAN_NEWS_ENABLED','true');mocks.setting=null;mocks.fail=false;mocks.path='/news';vi.useFakeTimers({now,toFake:['Date']})});
afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();mocks.budget.mockReturnValue(true)});

describe('breaking flag API',()=>{
 it('returns only the public shape of a live flag, cleaned',()=>{
  expect(publicBreaking(flag,now)).toEqual({id:'brk-1',headline:'Sauti Sol announce reunion & tour',url:'/news/sauti-sol-reunion',expiresAt:'2026-12-03T14:00:00.000Z'});
 });
 it('rejects inactive, expired, future, off-site, unsafe and gambling flags',()=>{
  expect(publicBreaking({...flag,active:false},now)).toBeNull();
  expect(publicBreaking({...flag,expiresAt:'2026-12-03T09:59:59Z'},now)).toBeNull();
  expect(publicBreaking({...flag,startsAt:'2026-12-03T11:00:00Z'},now)).toBeNull();
  expect(publicBreaking({...flag,url:'https://evil.example/news/x'},now)).toBeNull();
  expect(publicBreaking({...flag,url:'javascript:alert(1)'},now)).toBeNull();
  expect(publicBreaking({...flag,id:'<script>'},now)).toBeNull();
  expect(publicBreaking({...flag,headline:'Tushinde Bingo winners named'},now)).toBeNull();
  expect(publicBreaking({...flag,expiresAt:'2026-12-09T10:00:00Z'},now)).toBeNull();
  expect(publicBreaking({...flag,expiresAt:undefined,startsAt:'2026-12-03T09:00:00Z'},now)?.expiresAt).toBe('2026-12-03T13:00:00.000Z');
  expect(breakingStoryUrl('https://urbangangtour.co.ke/news/a?x=1')).toBe('/news/a?x=1');
  expect(breakingStoryUrl('//evil.example/news')).toBeNull();
 });
 it('serves the flag or null with a short public cache',async()=>{
  let response=await GET(request());
  expect(await response.json()).toBeNull();
  expect(response.headers.get('Cache-Control')).toMatch(/max-age=15/);
  mocks.setting=flag;
  response=await GET(request());
  const body=await response.json();
  expect(body).toEqual({id:'brk-1',headline:'Sauti Sol announce reunion & tour',url:'/news/sauti-sol-reunion',expiresAt:'2026-12-03T14:00:00.000Z'});
  expect(body).not.toHaveProperty('editorNote');
 });
 it('rate limits, fails closed on a read error and stays off before the news cutover',async()=>{
  mocks.budget.mockReturnValueOnce(false);
  expect((await GET(request())).status).toBe(429);
  mocks.fail=true;
  expect((await GET(request())).status).toBe(503);
  vi.stubEnv('URBAN_NEWS_ENABLED','false');mocks.setting=flag;mocks.fail=false;
  expect(await (await GET(request())).json()).toBeNull();
 });
});

describe('BreakingNewsBar',()=>{
 const live={id:'brk-1',headline:'Sauti Sol announce reunion',url:'/news/sauti-sol-reunion',expiresAt:'2026-12-03T14:00:00.000Z'};
 it('renders a red BREAKING pill, the linked headline and a 44px dismiss button',()=>{
  const html=renderToStaticMarkup(createElement(BreakingNewsBar,{initial:live}));
  expect(html).toContain('role="region" aria-label="Breaking news"');
  expect(html).toContain('href="/news/sauti-sol-reunion"');
  expect(html).toContain('>Breaking</span>');
  expect(html).toContain('Sauti Sol announce reunion');
  expect(html).toContain('aria-label="Dismiss breaking news"');
 });
 it('renders nothing when expired, absent, or on checkout and admin screens',()=>{
  expect(renderToStaticMarkup(createElement(BreakingNewsBar,{initial:{...live,expiresAt:'2026-12-03T09:00:00.000Z'}}))).toBe('');
  expect(renderToStaticMarkup(createElement(BreakingNewsBar,{}))).toBe('');
  for(const path of ['/checkout','/pay/abc','/admin','/cart','/orders/42','/receipt/abc','/my-tickets','/tickets/123','/t/abc','/account','/organizer/x']){mocks.path=path;expect(renderToStaticMarkup(createElement(BreakingNewsBar,{initial:live}))).toBe('')}
 });
 it('validates API payloads before showing them',()=>{
  expect(isBreakingFlag(live)).toBe(true);
  expect(isBreakingFlag({...live,url:'//evil.example'})).toBe(false);
  expect(isBreakingFlag(null)).toBe(false);
 });
 it('uses #DB0000 on ink and stops the pulse under reduced motion',()=>{
  const css=readFileSync('app/_components/BreakingNewsBar.module.css','utf8');
  expect(css).toContain('--breaking-red:#DB0000');
  expect(css).toContain('--breaking-ink:#0a0a0a');
  expect(css).toMatch(/@media\(prefers-reduced-motion:reduce\)\{\.dot\{animation:none\}\}/);
  expect(css).toMatch(/\.dismiss\{[^}]*width:44px;height:44px/);
 });
});

describe('BreakingNews server render (no layout shift)',()=>{
 it('puts a live flag into the first server-rendered HTML',async()=>{
  mocks.setting=flag;
  const html=renderToStaticMarkup(await BreakingNews());
  expect(html).toContain('data-breaking-id="brk-1"');
  expect(html).toContain('Sauti Sol announce reunion &amp; tour');
  expect(html).toContain('<script>');
  expect(await readLiveBreaking(now)).toEqual({id:'brk-1',headline:'Sauti Sol announce reunion & tour',url:'/news/sauti-sol-reunion',expiresAt:'2026-12-03T14:00:00.000Z'});
 });
 it('renders nothing (and no script) without a live flag, on a failed read, before the cutover, or on a quiet path',async()=>{
  expect(renderToStaticMarkup(await BreakingNews())).toBe('');
  mocks.setting=flag;mocks.fail=true;
  expect(await readLiveBreaking(now)).toBeNull();
  mocks.fail=false;vi.stubEnv('URBAN_NEWS_ENABLED','false');
  expect(await readLiveBreaking(now)).toBeNull();
  vi.stubEnv('URBAN_NEWS_ENABLED','true');mocks.path='/checkout/abc';
  expect(renderToStaticMarkup(await BreakingNews())).not.toContain('aria-label="Breaking news"');
 });
 it('hides an already dismissed flag before paint with a validated id',()=>{
  expect(DISMISS_STORAGE_KEY).toBe(BREAKING_DISMISS_STORAGE_KEY);
  expect(DISMISS_COOKIE).toBe(BREAKING_DISMISS_COOKIE);
  const head={appended:[] as {textContent:string}[]};
  const run=(stored:string|null,cookie='')=>{
   head.appended=[];
   const localStorage={getItem:()=>stored};
   const document={cookie,head:{appendChild:(el:{textContent:string})=>head.appended.push(el)},createElement:()=>({textContent:''})};
   new Function('localStorage','document',BREAKING_DISMISSED_BOOTSTRAP)(localStorage,document);
   return head.appended.map(el=>el.textContent);
  };
  expect(run('brk-1')).toEqual(['[data-breaking-id="brk-1"]{display:none!important}']);
  expect(run(null,'a=1; ugt_brk_dismissed=brk-2')).toEqual(['[data-breaking-id="brk-2"]{display:none!important}']);
  expect(run('x"]{}body{display:none')).toEqual([]);
  expect(run(null)).toEqual([]);
 });
 it('keeps money and ticket screens quiet but not similar-looking story paths',()=>{
  for(const path of ['/cart','/orders','/receipt/1','/my-tickets','/tickets','/t/x','/pay','/checkout'])expect(BREAKING_QUIET_PATHS.test(path)).toBe(true);
  for(const path of ['/news','/tour','/tickets-guide','/events','/'])expect(BREAKING_QUIET_PATHS.test(path)).toBe(false);
 });
});
