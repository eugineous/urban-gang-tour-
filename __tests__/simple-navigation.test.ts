// Source/SSR contracts; root performs rendered responsive and interaction checks.
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {expect,it,vi} from 'vitest';
vi.mock('next/navigation',()=>({usePathname:vi.fn()}));
import {usePathname} from 'next/navigation';
import {AppShell} from '@/app/_components/AppShell';
import {FOOTER_NAVIGATION,PRIMARY_NAVIGATION,SITE_HELP_NAVIGATION,SITE_MENU_GROUPS,SITE_UTILITY_NAVIGATION,isNavigationCurrent,menuCurrent,menuGroupsFor} from '@/lib/site-navigation';

it('keeps the tour destinations stable regardless of the old newsroom setting',()=>{
 expect(PRIMARY_NAVIGATION).toEqual([['Home','/'],['Events','/events'],['Gallery','/gallery'],['Shop','/shop'],['About','/about'],['Contact','/book']]);
 expect(SITE_MENU_GROUPS.flatMap(group=>group.items)).toEqual(PRIMARY_NAVIGATION);
 expect(SITE_UTILITY_NAVIGATION).toEqual([['My tickets','/my-tickets'],['Track an order','/orders/track'],['Account','/account']]);
 expect(menuGroupsFor(false)).toEqual(SITE_MENU_GROUPS);
 expect(menuGroupsFor(true)).toEqual(SITE_MENU_GROUPS);
 expect(isNavigationCurrent('/shop/cb-oversized-tee','/shop')).toBe(true);
 expect(isNavigationCurrent('/shopper','/shop')).toBe(false);
 expect(menuCurrent('/news','/news')).toBe('page');
 expect(menuCurrent('/news/east-africa','/news')).toBe('true');
 expect(menuCurrent('/events','/events?kind=ticketed')).toBeUndefined();
 // On /contact-us only the Contact row is current in the drawer, not Book Us too.
 expect(menuCurrent('/contact-us','/contact-us')).toBe('page');
 expect(menuCurrent('/contact-us','/apply')).toBeUndefined();
 expect(menuCurrent('/book','/apply')).toBeUndefined();
 expect(menuCurrent('/apply','/apply')).toBe('page');
});

it('links the header search to /search whether or not the newsroom is on',()=>{
 vi.mocked(usePathname).mockReturnValue('/about');
 for(const newsMode of [false,true]){
  const html=renderToStaticMarkup(createElement(AppShell,{newsMode},createElement('h1',null,'Example')));
  const header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
  expect(header).toContain('class="mobile-search" href="/search"');
  expect(header).not.toContain('#event-search');
 }
 // The header trigger receives focus when the drawer closes.
 const source=readFileSync('app/_components/AppShell.tsx','utf8');
 expect(source.indexOf('trigger.current.focus()')).toBeGreaterThan(source.indexOf('dialog.close()'));
 expect(source.indexOf('trigger.current.focus()')).toBeLessThan(source.indexOf("querySelector<HTMLAnchorElement>('.brand')?.focus()"));
});

it('keeps the public footer focused on the tour, seller access and customer help',()=>{
 expect(FOOTER_NAVIGATION.map(group=>group.title)).toEqual(['Urban Gang Tour','Organisers','Help']);
 const urls=FOOTER_NAVIGATION.flatMap(group=>group.items.map(([,href])=>href));
 expect(urls).toEqual(['/events','/gallery','/shop','/about','/book','/organizer/signup','/organizer/login','/my-tickets','/orders/track','/account','/faq','/accessibility']);
});

it('routes the cart symbol to the basket and preserves canonical discovery links',()=>{
 vi.mocked(usePathname).mockReturnValue('/shop/example');
 const html=renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Example')));
 expect(html).toContain('class="cart-link" href="/cart"');
 expect(html).not.toContain('aria-label="View your cart"');
 // Phone order in the DOM too: menu, logo (Home), search, cart; the empty badge is marked for hiding.
 const header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
 expect(header.indexOf('class="menu-toggle"')).toBeLessThan(header.indexOf('class="brand"'));
 expect(header.indexOf('class="mobile-search"')).toBeLessThan(header.indexOf('class="cart-link"'));
 expect(header).toContain('class="cart-count" data-empty="true"');
 const menu=html.slice(html.indexOf('<div class="menu-groups">'),html.indexOf('<div class="menu-bottom">'));
 // Newsroom off (the default here): News, Events + 3 event types, Gallery + Watch, Shop, Book Us.
 expect(menu.match(/<a\s/g)).toHaveLength(6);
 expect(menu).toContain('href="/gallery"');
 const desktop=html.slice(html.indexOf('<nav class="desktop-nav"'),html.indexOf('</nav>',html.indexOf('<nav class="desktop-nav"')));
 expect(desktop.match(/<a\s/g)).toHaveLength(6);
 expect(desktop).toContain('href="/gallery"');
 expect(menu).not.toContain('<h2');
 // About & help is collapsed, not deleted.
 const bottom=html.slice(html.indexOf('<div class="menu-bottom">'),html.indexOf('</dialog>'));
 expect(bottom).toContain('<details class="menu-more">');
 expect(bottom).not.toContain('<details class="menu-more" open');
 for(const [,href] of [...SITE_UTILITY_NAVIGATION,...SITE_HELP_NAVIGATION])expect(bottom).toContain('href="'+href+'"');
 expect(html).toContain('class="tickets-link" href="/my-tickets"');
 expect(html).not.toContain('role="search" action="/shop" method="get"');
 expect(html.match(/<header class="site-header"/g)).toHaveLength(1);
 expect(html.match(/<main(?:\s|>)/g)).toHaveLength(1);
 expect(readFileSync('app/_components/AppShell.tsx','utf8')).toContain('<ShoppingCart size={21}');
});

it('keeps invitations out of Home and checkout',()=>{
 vi.mocked(usePathname).mockReturnValue('/');
 expect(renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Home')))).not.toContain('data-host-invitation');
 vi.mocked(usePathname).mockReturnValue('/checkout');
 expect(renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Checkout')))).not.toContain('data-host-invitation');
 const source=readFileSync('app/_components/AppShell.tsx','utf8');
 expect(source).not.toContain('<LanguageChooser');
 expect(source).toContain('if(dialog.open)dialog.close()');
 expect(source).toContain('document.body.style.overflow=previous');
 expect(source).toContain('trigger.current.focus()');
});

it('keeps explicit native language selection in the footer with no header language button',()=>{
 vi.mocked(usePathname).mockReturnValue('/about');
 const html=renderToStaticMarkup(createElement(AppShell,null,createElement('h1',null,'Example')));
 const header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
 expect(header).not.toContain('data-language-control');
 expect(html.match(/data-language-control/g)).toHaveLength(1);
 expect(html.indexOf('data-language-control')).toBeGreaterThan(html.indexOf('data-site-footer'));
 expect(html).toContain('Your choice applies immediately.');
 expect(html.match(/<option\b/g)).toHaveLength(6);
 expect(html).not.toContain('value="auto"');
});

it('shows desktop navigation by viewport width, including touch laptops, without an overflow-menu fallback',()=>{
 const css=readFileSync('app/navigation.css','utf8'),root=postcss.parse(css);
 expect(css).not.toContain('@media(min-width:1024px) and (hover:hover)');
 expect(css).not.toContain('@container public-header (max-width:960px)');
 let desktop=false;
 root.walkAtRules('media',at=>{
  if(at.params!=='(min-width:1024px)')return;
  const values=new Map<string,string>();
  at.walkRules(rule=>rule.walkDecls('display',decl=>{values.set(rule.selector,decl.value)}));
  expect(values.get('.desktop-nav')).toBe('flex');
  expect(values.get('.site-header .menu-toggle')).toBe('none');
  desktop=true;
 });
 expect(desktop).toBe(true);
 expect(css).toContain('dialog.menu-panel:not([open]){display:none}');
 expect(css).toContain('.header-rolling-label>span');
 expect(css).toContain('@media(prefers-reduced-motion:reduce)');
});

it('keeps short-screen primary links in a compact two-column menu and preserves touch targets',()=>{
 const css=readFileSync('app/navigation.css','utf8');
 let short=false;
 postcss.parse(css).walkAtRules('media',at=>{
  if(at.params!=='(max-height:500px)')return;
  const rules=new Map<string,string>();at.walkRules(rule=>{rules.set(rule.selector,rule.toString())});
  expect(rules.get('.menu-groups nav')).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
  expect(rules.get('.menu-groups nav a')).toContain('min-height:44px');
  short=true;
 });
 expect(short).toBe(true);
 expect(css).toContain('overflow:auto;overscroll-behavior:contain');
});
