import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';

const mocks=vi.hoisted(()=>({path:'/news'}));
vi.mock('next/navigation',()=>({usePathname:()=>mocks.path}));
import {AppShell} from '@/app/_components/AppShell';
import BreakingNewsBar,{BREAKING_DISMISSED_ATTR,dismissedBreakingSnapshot,rememberDismissedBreaking} from '@/app/_components/BreakingNewsBar';
import {BREAKING_DISMISSED_BOOTSTRAP,DISMISSED_ATTR,breakingDismissedClearance} from '@/app/_components/BreakingNews';

const live={id:'brk-7',headline:'Sauti Sol announce reunion',url:'/news/sauti-sol-reunion',expiresAt:'2099-12-03T14:00:00.000Z'};
const read=(file:string)=>readFileSync(file,'utf8');
afterEach(()=>{vi.unstubAllGlobals();mocks.path='/news'});

describe('BREAKING bar placement',()=>{
 it('renders inside the fixed/sticky site header, after the header content',()=>{
  const props = {newsMode:true,breaking:createElement(BreakingNewsBar,{initial:live}),children:createElement('h1',null,'News')};
  const html=renderToStaticMarkup(createElement(AppShell,props));
  const header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
  expect(header).toContain('data-breaking-id="brk-7"');
  expect(header.indexOf('data-breaking-id')).toBeGreaterThan(header.indexOf('class="header-content"'));
  expect(html.slice(html.indexOf('</header>'))).not.toContain('data-breaking-id');
 });
 it('still hides on quiet money and ticket paths',()=>{
  mocks.path='/cart';
  const props = {newsMode:true,breaking:createElement(BreakingNewsBar,{initial:live}),children:createElement('h1',null,'Cart')};
  const html=renderToStaticMarkup(createElement(AppShell,props));
  expect(html).not.toContain('data-breaking-id');
 });
});

describe('content clears the bar while it shows',()=>{
 it('sets --breaking-h from the header bar and adds it to every fixed-header clearance',()=>{
  expect(read('app/navigation.css')).toContain('html:has(.site-header [data-breaking-id]){--breaking-h:44px}');
  expect(read('app/_components/BreakingNewsBar.module.css')).toMatch(/\.bar\{[^}]*min-height:44px/);
  const globals=read('app/globals.css');
  expect(globals).toContain('@media(min-width:1024px){html:not([data-phone-viewport=wide]) .detail-offset{padding-top:calc(120px + var(--breaking-h,0px))}}');
  expect(globals).toContain('.current-buybox{margin:0;position:sticky;top:calc(120px + var(--breaking-h,0px))}');
  expect(read('app/_components/HomeFront.module.css')).toContain(':global(html:not([data-phone-viewport=wide])) .hero{padding-top:calc(128px + var(--breaking-h,0px))}');
  const front=read('app/_components/UrbanNewsFrontPage.module.css');
  expect(front).toContain('.page{padding-block-start:calc(89px + var(--breaking-h,0px) + clamp(1.8rem,3.6vw,3.2rem))}');
  expect(front).toContain('scroll-margin-top:calc(var(--nav-top-offset,100px) + var(--breaking-h,0px))');
 });
 it('adds the bar to anchor offsets, outranking design.css and android-mobile.css',()=>{
  const globals=read('app/globals.css');
  // :root (0,1,0) beats design.css html{scroll-padding-top:110px|88px} (0,0,1).
  expect(read('app/design.css')).toContain('html{scroll-behavior:smooth;scroll-padding-top:110px}');
  expect(read('app/design.css')).toContain('(pointer:coarse){html{scroll-padding-top:88px}');
  expect(globals).toContain(':root{scroll-padding-top:calc(110px + var(--breaking-h,0px))}');
  expect(globals).toContain('@media(max-width:700px), (max-device-width:600px) and (pointer:coarse){:root{scroll-padding-top:calc(88px + var(--breaking-h,0px))}');
  // html #main-content [id] (1,1,1) beats android-mobile.css #main-content [id] (1,1,0), which loads later.
  expect(read('app/android-mobile.css')).toContain('#main-content [id] { scroll-margin-top:84px; }');
  expect(globals).toContain('html #main-content [id]{scroll-margin-top:calc(84px + var(--breaking-h,0px))}');
 });
 it('keeps the bar focus ring white over the header focus colour',()=>{
  expect(read('app/_components/BreakingNewsBar.module.css')).toContain('.bar .link:focus-visible,.bar .dismiss:focus-visible{outline:2px solid #fff');
 });
 it('turns the clearance off for a bar the bootstrap hid, keyed to a validated id',()=>{
  expect(DISMISSED_ATTR).toBe(BREAKING_DISMISSED_ATTR);
  expect(breakingDismissedClearance('brk-7')).toBe('html[data-breaking-dismissed="brk-7"]{--breaking-h:0px!important}');
  expect(breakingDismissedClearance('x"]{}body{display:none')).toBe('');
  const attrs:Record<string,string>={},styles:string[]=[];
  const document={cookie:'',head:{appendChild:(el:{textContent:string})=>styles.push(el.textContent)},createElement:()=>({textContent:''}),documentElement:{setAttribute:(name:string,value:string)=>{attrs[name]=value}}};
  new Function('localStorage','document',BREAKING_DISMISSED_BOOTSTRAP)({getItem:()=>'brk-7'},document);
  expect(styles).toEqual(['[data-breaking-id="brk-7"]{display:none!important}']);
  expect(attrs).toEqual({'data-breaking-dismissed':'brk-7'});
 });
});

describe('the bar survives path-keyed remounts',()=>{
 it('reads the dismissal from a shared store synchronously, with a null server snapshot',()=>{
  const source=read('app/_components/BreakingNewsBar.tsx');
  expect(source).toContain('useSyncExternalStore(subscribeDismissed,dismissedBreakingSnapshot,serverDismissed)');
  expect(source).toContain('const serverDismissed=()=>null;');
  expect(source).not.toMatch(/setDismissed\(readDismissedBreaking\(\)\)/);
  expect(source).toContain('latestFlag?latestFlag.flag:initial');
 });
 it('updates the shared snapshot the moment a reader dismisses',()=>{
  const store=new Map<string,string>();
  vi.stubGlobal('window',{localStorage:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)},addEventListener(){},removeEventListener(){}});
  vi.stubGlobal('document',{cookie:''});
  vi.stubGlobal('location',{protocol:'https:'});
  expect(dismissedBreakingSnapshot()).toBeNull();
  rememberDismissedBreaking('brk-7');
  expect(dismissedBreakingSnapshot()).toBe('brk-7');
  expect(store.get('ugt:breaking-dismissed')).toBe('brk-7');
 });
 it('server render ignores any client dismissal so hydration matches',()=>{
  expect(renderToStaticMarkup(createElement(BreakingNewsBar,{initial:live}))).toContain('data-breaking-id="brk-7"');
 });
});

describe('44px tap targets',()=>{
 it('sizes notification actions, close and topic chips to 44px',()=>{
  const css=read('app/_components/Notify/Notify.module.css');
  expect(css).toMatch(/\.action,\.ghost\{[^}]*min-height:44px/);
  expect(css).toMatch(/\.close\{[^}]*width:44px;height:44px;margin:-8px -4px 0 0/);
  expect(css).toMatch(/\.topic\{[^}]*padding-block:6px/);
  expect(css).toMatch(/\.topic input\{position:absolute;inset:0/);
  expect(css).toMatch(/\.topics\{[^}]*gap:8px/);
 });
 it('gives gallery breadcrumbs a 44px row',()=>{
  expect(read('ui/components/Gallery.module.css')).toMatch(/\.crumbs a\{display:inline-flex;align-items:center;min-height:44px/);
 });
});
