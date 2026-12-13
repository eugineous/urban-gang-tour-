// Release 3 group B: MOOKH/Nixtio desktop header, the 404-safe shell and the
// first-visit onboarding. Source/SSR contracts plus pure-function checks.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {afterEach,describe,expect,it,vi} from 'vitest';
vi.mock('next/navigation',()=>({usePathname:vi.fn()}));
import {usePathname} from 'next/navigation';
import {AppShell} from '@/app/_components/AppShell';
import Onboarding,{ONBOARDING_KEY,ONBOARDING_IDLE_MS,onboardingBlocked,onboardingEligible,onboardingMessages} from '@/app/_components/Onboarding';
import {HeaderScroll} from '@/app/_components/HeaderScroll';
import {HEADER_CTA,ONBOARDING_EXCLUDED} from '@/lib/site-navigation';
import {INTERFACE_LOCALES} from '@/lib/i18n/locale';

const navigation=readFileSync('app/navigation.css','utf8');
const onboardingCss=readFileSync('app/_components/Onboarding.module.css','utf8');
const onboardingSource=readFileSync('app/_components/Onboarding.tsx','utf8');

describe('desktop header',()=>{
 it('renders the Get Tickets pill, cart and My tickets as real links with the breaking slot after the header content',()=>{
  vi.mocked(usePathname).mockReturnValue('/');
  const props = {breaking:createElement('div',{'data-breaking-id':'x'}),children:createElement('h1',null,'Home')};
  const html=renderToStaticMarkup(createElement(AppShell,props));
  const header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
  // The pill opens ticketed events so it never repeats the Events link beside it.
  expect(HEADER_CTA).toEqual({label:'Get Tickets',href:'/events?kind=ticketed'});
  expect(header).toContain('class="start-link" href="/events?kind=ticketed" data-header-cta="true"');
  expect(header.match(/href="\/events"/g)).toHaveLength(1);
  expect(header).toContain('<span>Get Tickets</span><span aria-hidden="true">Get Tickets</span>');
  expect(header).toContain('class="cart-link" href="/cart"');
  expect(header).toContain('class="tickets-link" href="/my-tickets"');
  expect(header.indexOf('data-breaking-id')).toBeGreaterThan(header.indexOf('class="header-content"'));
  // Elevation is a client-only attribute; the server header starts transparent.
  expect(header).not.toContain('data-elevated');
  expect(header).not.toContain('--nav-compact-width');
 });
 it('elevates through a passive scroll listener without React state or layout reads',()=>{
  expect(renderToStaticMarkup(createElement(HeaderScroll,{target:{current:null}}))).toBe('');
  const source=readFileSync('app/_components/HeaderScroll.tsx','utf8');
  expect(source).toContain("{passive:true}");
  expect(source).toContain('requestAnimationFrame');
  expect(source).toContain("header.setAttribute('data-elevated'");
  expect(source).not.toMatch(/getBoundingClientRect|useState|offsetHeight/);
  const shell=readFileSync('app/_components/AppShell.tsx','utf8');
  expect(shell).toContain('<HeaderScroll target={header}/>');
  expect(shell).not.toContain('ResizeObserver');
 });
 it('styles the desktop header transparent at the top and frosted once elevated',()=>{
  const root=postcss.parse(navigation);
  const declarations=new Map<string,string>();
  root.walkAtRules('media',at=>{
   if(at.params!=='screen and (min-width:1024px)')return;
   at.walkRules(rule=>rule.walkDecls(decl=>{declarations.set(rule.selector.replace(/\s+/g,' ')+'|'+decl.prop,decl.value)}));
  });
  const p='html:not([data-phone-viewport=wide]) .site-header';
  expect(declarations.get(p+'[data-public-surface]|background')).toBe('transparent');
  expect(declarations.get(p+'[data-public-surface][data-elevated=true]|background')).toBe('rgba(255,255,255,.85)');
  expect(declarations.get(p+'[data-public-surface][data-elevated=true]|backdrop-filter')).toBe('blur(12px)');
  expect(declarations.get(p+' .header-content|padding')).toBe('28px 32px');
  expect(declarations.get(p+'[data-elevated=true] .header-content|padding-block')).toBe('12px');
  expect(declarations.get(p+' .header-content|transition')).toContain('padding .3s');
  expect(declarations.get(p+'[data-public-surface] .desktop-nav|height')).toBe('40px');
  expect(declarations.get(p+'[data-public-surface] .desktop-nav|border-radius')).toBe('999px');
  expect(declarations.get(p+'[data-public-surface] .desktop-nav a|min-height')).toBe('44px');
  expect(declarations.get(p+' .start-link|background')).toBe('var(--primary,#c60073)');
  expect(declarations.get(p+' .start-link|height')).toBe('44px');
 });
 it('flips the CTA label only for hover pointers with motion allowed',()=>{
  let gated=false;
  postcss.parse(navigation).walkRules(rule=>{
   if(!/\.start-link:hover .header-rolling-label/.test(rule.selector))return;
   const media=rule.parent as postcss.AtRule;
   expect(media.type).toBe('atrule');
   expect(media.params).toBe('(hover:hover) and (prefers-reduced-motion:no-preference)');
   gated=true;
  });
  expect(gated).toBe(true);
  expect(navigation).toContain('translateY(52%) rotateX(-90deg)');
  expect(navigation).toContain('translateY(-52%) rotateX(90deg)');
  expect(navigation).not.toMatch(/\.start-link:is\(:hover,:focus-visible\)/);
 });
});

describe('not-found status',()=>{
 it('does not wrap page content in a shell Suspense boundary',()=>{
  const shell=readFileSync('app/_components/AppShell.tsx','utf8');
  expect(shell).not.toMatch(/<Suspense\b/);
  vi.mocked(usePathname).mockReturnValue('/events/missing');
  const html=renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Missing')));
  expect(html).toContain('<main id="main-content"');
  expect(html).not.toContain('data-route-placeholder');
 });
});

describe('first-visit onboarding',()=>{
 const original={window:(globalThis as {window?:unknown}).window,getComputedStyle:(globalThis as {getComputedStyle?:unknown}).getComputedStyle};
 afterEach(()=>{(globalThis as {window?:unknown}).window=original.window;(globalThis as {getComputedStyle?:unknown}).getComputedStyle=original.getComputedStyle});
 function fakeWindow({stored=null,webdriver=false,throws=false}:{stored?:string|null;webdriver?:boolean;throws?:boolean}={}){
  const storage={getItem:(key:string)=>{if(throws)throw new Error('blocked');return key===ONBOARDING_KEY?stored:null},setItem:()=>{if(throws)throw new Error('blocked')}};
  const win={localStorage:storage,navigator:{webdriver}} as unknown as Window;
  (globalThis as {window?:unknown}).window=win;
  return win;
 }

 it('never renders on the server',()=>{
  expect(renderToStaticMarkup(createElement(Onboarding,{path:'/'}))).toBe('');
  vi.mocked(usePathname).mockReturnValue('/');
  expect(renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Home')))).not.toContain('data-onboarding');
 });
 it.each(['/admin','/admin/news','/checkout','/pay','/pay/success','/verify','/tickets/ABC','/t/abc','/receipt/1','/organizer/dashboard','/cart','/account','/my-tickets','/book','/book/status','/orders/track','/apply'])('stays off %s',path=>{
  expect(ONBOARDING_EXCLUDED.test(path)).toBe(true);
  fakeWindow();
  expect(onboardingEligible(path)).toBe(false);
 });
 it.each(['/','/news','/news/global','/events','/shop','/gallery','/about','/watch','/bookmarks','/payments-help'])('may appear on public page %s',path=>{
  expect(ONBOARDING_EXCLUDED.test(path)).toBe(false);
  fakeWindow();
  expect(onboardingEligible(path)).toBe(true);
 });
 it('shows once per device, skips automation and stays quiet when storage is blocked',()=>{
  expect(ONBOARDING_KEY).toBe('ugt:onboarded:v1');
  expect(ONBOARDING_IDLE_MS).toBe(1200);
  fakeWindow({stored:'2026-12-03T00:00:00.000Z'});expect(onboardingEligible('/')).toBe(false);
  fakeWindow({webdriver:true});expect(onboardingEligible('/')).toBe(false);
  fakeWindow({throws:true});expect(onboardingEligible('/')).toBe(false);
  expect(onboardingSource).toMatch(/try\{return window\.localStorage\.getItem/);
  expect(onboardingSource).toMatch(/try\{window\.localStorage\.setItem/);
 });
 it('waits while a consent banner or another modal is visible, but ignores its own dialog',()=>{
  (globalThis as {getComputedStyle?:unknown}).getComputedStyle=()=>({visibility:'visible'});
  const element=(own:boolean,visible=true)=>({hasAttribute:(name:string)=>own&&name==='data-onboarding',getClientRects:()=>visible?[{}]:[]});
  const doc=(elements:unknown[])=>({querySelectorAll:(selector:string)=>{expect(selector).toContain('[data-privacy-preferences]');return elements}}) as unknown as Document;
  expect(onboardingBlocked(doc([element(false)]))).toBe(true);
  expect(onboardingBlocked(doc([element(true)]))).toBe(false);
  expect(onboardingBlocked(doc([element(false,false)]))).toBe(false);
  expect(onboardingBlocked(doc([]))).toBe(false);
 });
 it('is a focus-trapped modal with Escape, Skip, three snap cards, edition links and an alerts event',()=>{
  expect(onboardingSource).toContain('aria-modal="true"');
  expect(onboardingSource).toContain('showModal()');
  expect(onboardingSource).toContain("event.key!=='Tab'");
  expect(onboardingSource).toMatch(/onCancel=\{event=>\{event\.preventDefault\(\);close\(\)\}\}/);
  expect(onboardingSource).toContain("new CustomEvent('ugt:push-prompt')");
  expect(onboardingSource).not.toMatch(/requestPermission/);
  const en=onboardingMessages.en;
  expect(en['events.title']).toBe('Events, tickets and merch from Urban Gang Tour');
  expect(en['news.title']).toBe('Urban News: Kenya, East Africa and Global entertainment');
  expect(en['alerts.title']).toBe('Get breaking alerts and your tickets on your phone');
  expect(en['alerts.on']).toBe('Turn on alerts');expect(en.start).toBe('Start exploring');expect(en.skip).toBe('Skip');
  for(const href of ["'/news'","'/news/east-africa'","'/news/global'"])expect(onboardingSource).toContain(href);
  for(const locale of INTERFACE_LOCALES)expect(Object.keys(onboardingMessages[locale]).sort()).toEqual(Object.keys(en).sort());
  // No invented statistics in the copy.
  for(const locale of INTERFACE_LOCALES)for(const message of Object.values(onboardingMessages[locale]))expect(String(message).replace(/\{\w+\}/g,'')).not.toMatch(/\d/);
 });
 it('is a bottom sheet on phones, a 440px card on desktop, with 44px targets and reduced motion',()=>{
  expect(onboardingCss).toContain('scroll-snap-type:x mandatory');
  expect(onboardingCss).toContain('scroll-snap-align:start');
  expect(onboardingCss).toContain('inset:auto 0 0 0');
  expect(onboardingCss).toContain('width:min(440px,calc(100vw - 32px))');
  expect(onboardingCss).toContain('max(16px,env(safe-area-inset-bottom))');
  expect(onboardingCss.match(/min-height:44px/g)?.length).toBeGreaterThanOrEqual(3);
  let reduced=false;
  postcss.parse(onboardingCss).walkAtRules('media',at=>{if(at.params==='(prefers-reduced-motion:reduce)'){reduced=true;expect(at.toString()).toContain('animation:none')}});
  expect(reduced).toBe(true);
  // Slides themselves never start hidden; only the client-only dialog animates in.
  postcss.parse(onboardingCss).walkRules(/\.slide$/,rule=>rule.walkDecls('opacity',decl=>{expect(decl.value).not.toBe('0')}));
 });
});
