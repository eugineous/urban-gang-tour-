import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {execFileSync} from 'node:child_process';
import {MobileAppNavigation} from '@/app/_components/MobileAppNavigation';
import DocumentLink from '@/ui/components/DocumentLink';
vi.mock('next/navigation',()=>({usePathname:vi.fn(),notFound:vi.fn()}));
import {usePathname} from 'next/navigation';
import {AppShell} from '@/app/_components/AppShell';

const release='a77388423a1e335af7d9';
import {experiences} from '@/lib/programmes';
import {programmeRendererPaths} from '../programme-renderer-paths.mjs';
const routes=['/experiences',...experiences.map(([slug])=>'/experiences/'+slug)];
const links=['/events','/gallery','/','/shop','/book'];
afterEach(()=>vi.unstubAllEnvs());
describe('private programme document navigation',()=>{
 it('passes the route and shared-control AST boundary check',()=>{
  const audit=JSON.parse(execFileSync('node',['scripts/check-programme-renderer-navigation.mjs'],{encoding:'utf8'}));
  expect(audit.programmeRoutes).toEqual(routes);
  expect(programmeRendererPaths).toEqual(routes);
  expect(audit.dockTargets).toEqual(links);
  expect(audit.files).toBeGreaterThan(15);
 });
 it('keeps normal main programme dock behavior unchanged',()=>{
  vi.stubEnv('NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE','');
  for(const path of routes)expect(renderToStaticMarkup(createElement(MobileAppNavigation,{path}))).toBe('');
  const home=renderToStaticMarkup(createElement(MobileAppNavigation,{path:'/'}));
  expect(home).toContain('href="/" data-home="true" aria-current="page"');
 });
 it('provides 5 genuine native destination anchors on every exact static candidate programme page',()=>{
  vi.stubEnv('NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE',release);
  for(const path of routes){
   const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path}));
   expect(html).toContain('data-mobile-app-navigation');
   expect([...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map(match=>match[1])).toEqual(links);
   expect(html).not.toContain('aria-current="page"');
  }
  for(const path of ['/experiences/unlisted','/experiences/schools/','/experiences/schools/private','/admin','/checkout','/account','/my-tickets'])expect(renderToStaticMarkup(createElement(MobileAppNavigation,{path}))).toBe('');
 });
 it('keeps native shell navigation and footer policies on candidate pages',()=>{
  vi.stubEnv('NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE',release);
  for(const path of routes){
   vi.mocked(usePathname).mockReturnValue(path);
   const html=renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Programme')));
   for(const href of ['/','/events','/gallery','/shop','/book','/my-tickets','/account','/cart','/search','/privacy-policy'])
    expect(html,href).toContain('href="'+href+'"');
   expect(html).toContain('data-mobile-app-navigation');
  }
 });
 it('preserves ordinary anchor semantics for same-origin, hash, external and new-tab links',()=>{
  const html=renderToStaticMarkup(createElement(DocumentLink,{href:'https://urbangangtour.co.ke/book?type=school#booking-enquiry'},'Ask'));
  expect(html).toBe('<a href="/book?type=school#booking-enquiry">Ask</a>');
  expect(renderToStaticMarkup(createElement(DocumentLink,{href:'#main-content'},'Skip'))).toBe('<a href="#main-content">Skip</a>');
  expect(renderToStaticMarkup(createElement(DocumentLink,{href:'https://example.invalid/',target:'_blank',rel:'noopener noreferrer'},'External'))).toContain('target="_blank"');
 });
});
