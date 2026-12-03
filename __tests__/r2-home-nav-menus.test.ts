// Release 2 menus: short labels, no duplicates, and every removed link's URL still served.
import {existsSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
import {FOOTER_NAVIGATION,PRIMARY_NAVIGATION,REMOVED_NAVIGATION,SECONDARY_NAVIGATION,SITE_MENU_GROUPS,SITE_UTILITY_NAVIGATION} from '@/lib/site-navigation';
import {ContactFooter} from '@/ui/components/ContactInterface';
import {MobileAppNavigation} from '@/app/_components/MobileAppNavigation';
import publicRoutes from '@/data/public-page-routes.json';

const pageFile=(href:string)=>href==='/'?'app/page.tsx':`app${href}/page.tsx`;
const all=[...SITE_MENU_GROUPS.flatMap(group=>group.items),...SITE_UTILITY_NAVIGATION,...FOOTER_NAVIGATION.flatMap(group=>group.items)];

describe('Release 2 navigation',()=>{
  it('uses the short public names in the header order',()=>{
    expect(PRIMARY_NAVIGATION.map(([label])=>label)).toEqual(['Home','News','Events','Shop','Gallery','Book Us']);
    for(const [label] of [...PRIMARY_NAVIGATION,...SECONDARY_NAVIGATION])expect(label.split(' ').length).toBeLessThanOrEqual(2);
  });
  it('links only to pages that exist in this checkout',()=>{
    for(const [,href] of all)expect(existsSync(pageFile(href)),href).toBe(true);
  });
  it('never repeats a destination inside the menu or inside the footer',()=>{
    const menu=SITE_MENU_GROUPS.flatMap(group=>group.items).map(([,href])=>href);
    expect(new Set(menu).size).toBe(menu.length);
    const footer=FOOTER_NAVIGATION.flatMap(group=>group.items).map(([,href])=>href);
    expect(new Set(footer).size).toBe(footer.length);
  });
  it('keeps every removed link working and out of all menus, with a reason and a route back',()=>{
    expect(REMOVED_NAVIGATION.map(item=>item.href)).toEqual(['/portfolio','/clients','/book','/vendors','/for-you','/news-preferences']);
    const linked=new Set(all.map(([,href])=>href));
    for(const item of REMOVED_NAVIGATION){
      expect(existsSync(pageFile(item.href)),item.href).toBe(true);
      expect(linked.has(item.href)).toBe(false);
      expect(item.reason.length).toBeGreaterThan(20);
      expect(existsSync(pageFile(item.reachableFrom))).toBe(true);
    }
    // /partners links to the three business pages, so it stays in the menu and footer.
    expect(linked.has('/partners')).toBe(true);
  });
  it('lists Book Us (/apply) for crawlers and keeps every Release 1 public route',()=>{
    expect(publicRoutes).toContain('/apply');
    for(const href of ['/portfolio','/clients','/proof','/experience','/tour-stops','/work-with-us','/reels','/affiliates'])expect(publicRoutes).toContain(href);
  });
  it('lists the newsroom trust pages and no retired alias (Release 3 page audit)',()=>{
    for(const href of ['/about','/editorial-policy','/corrections','/contact-us']){expect(publicRoutes).toContain(href);expect(existsSync(pageFile(href)),href).toBe(true);}
    // /the-gang and /shop/available are permanent redirects in next.config.mjs, not pages.
    for(const href of ['/the-gang','/shop/available']){expect(publicRoutes).not.toContain(href);expect(existsSync(pageFile(href)),href).toBe(false);}
    for(const href of publicRoutes)if(!href.startsWith('/gallery/'))expect(existsSync(pageFile(href)),href).toBe(true);
  });
  it('renders the footer labels exactly as written, without raw formatting marks',()=>{
    const html=renderToStaticMarkup(createElement(ContactFooter,{onCookies:()=>{},focusView:false,onFocus:()=>{}}));
    for(const [label,href] of FOOTER_NAVIGATION.flatMap(group=>group.items)){expect(html).toContain('href="'+href+'"');expect(html).toContain('>'+label.replaceAll('&','&amp;')+'<');}
    expect(html).not.toMatch(/\*\*|__|&amp;amp;|&#39;/);
    expect(html).not.toMatch(/bingo|betting/i);
  });
  it('keeps the phone dock to five real links',()=>{
    const html=renderToStaticMarkup(createElement(MobileAppNavigation,{path:'/',newsMode:true}));
    expect([...html.matchAll(/<a[^>]+href="([^"]+)"/g)].map(match=>match[1])).toEqual(['/news','/events','/','/shop','/apply']);
  });
});
vi.mock('next/navigation',()=>({usePathname:()=>'/'}));
