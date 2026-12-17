// Release 2 integration gate for the new menus. These checks need two edits
// outside the home-nav group (app/_components/AppShell.tsx and
// ui/i18n/catalogues/shell.ts); they must pass before lib/site-navigation.ts
// ships, so production (URBAN_NEWS_ENABLED=true) never shows duplicate menu
// links or English-only labels to sw, fr, zh-Hans, ru and es readers.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
vi.mock('next/navigation',()=>({usePathname:vi.fn(()=>'/')}));
import {AppShell} from '@/app/_components/AppShell';
import {formatMessage} from '@/lib/i18n/messages';
import {navigationGroupKey,navigationMessageKey,shellMessages} from '@/ui/i18n/catalogues/shell';
import {FOOTER_NAVIGATION,PRIMARY_NAVIGATION,SITE_MENU_GROUPS,SITE_UTILITY_NAVIGATION,menuGroupsFor} from '@/lib/site-navigation';

const LOCALES=['en','sw','fr','zh-Hans','ru','es'] as const;
// AppShell translates these through the Urban News discovery catalogue instead.
const DISCOVERY_HREFS=new Set(['/watch','/search']);
const hrefs=(html:string)=>[...html.matchAll(/<a\s[^>]*href="([^"]+)"/g)].map(match=>match[1]);

describe('Release 2 menus in production news mode',()=>{
  it('shows each destination once in the phone menu and uses the shared desktop links',()=>{
    for(const newsMode of [false,true]){
      const props = {newsMode,children:createElement('h1',null,'Home')};
      const html=renderToStaticMarkup(createElement(AppShell,props));
      const menu=html.slice(html.indexOf('<div class="menu-groups">'),html.indexOf('<div class="menu-bottom">'));
      const menuLinks=hrefs(menu);
      expect(menuLinks.length).toBeGreaterThan(0);
      expect(new Set(menuLinks).size).toBe(menuLinks.length);
      // Newsroom-only shortcuts (editions, Trending) are left out while the newsroom is off.
      expect(menuLinks).toEqual([...menuGroupsFor(newsMode).flatMap(group=>group.items.map(([,href])=>href)),
        '/experiences','/impact','/media','/partnerships','/our-work']);
      expect(menu).not.toMatch(/href="\/(?:for-you|news-preferences|book)"/);
      const desktopStart=html.indexOf('<nav class="desktop-nav"');
      const desktop=html.slice(desktopStart,html.indexOf('</nav>',desktopStart));
      expect(hrefs(desktop)).toEqual(PRIMARY_NAVIGATION.map(([,href])=>href));
    }
  });
});

describe('Release 2 menu labels are translated',()=>{
  it('has a message for every header, menu and footer destination and group',()=>{
    const items=[...SITE_MENU_GROUPS.flatMap(group=>group.items),...SITE_UTILITY_NAVIGATION,...FOOTER_NAVIGATION.flatMap(group=>group.items)];
    for(const [label,href] of items){
      if(DISCOVERY_HREFS.has(href))continue;
      expect(navigationMessageKey(href),label+' ('+href+')').toBeDefined();
    }
    for(const title of [...SITE_MENU_GROUPS,...FOOTER_NAVIGATION].map(group=>group.title))expect(navigationGroupKey(title),title).toBeDefined();
  });
  it('resolves Home, Book Us, Partners and More in every interface language',()=>{
    expect(navigationMessageKey('/')).toBe('nav.home');
    expect(navigationMessageKey('/apply')).toBe('nav.bookUs');
    expect(navigationMessageKey('/partners')).toBe('nav.partners');
    expect(navigationGroupKey('More')).toBe('nav.more');
    for(const locale of LOCALES)for(const key of ['/','/apply','/partners'].map(href=>navigationMessageKey(href)!).concat(navigationGroupKey('More')!)){
      const message=formatMessage(shellMessages,locale,key);
      expect(message.fallback,locale+' '+key).toBe(false);
      expect(message.text.trim()).not.toBe('');
    }
    expect(formatMessage(shellMessages,'en',navigationMessageKey('/apply')!).text).toBe('Book Us');
  });
});
