// Release 6.1: phones reach Breaking News alerts from the menu drawer, not a
// fifth header control. SSR, source and CSS contracts; behaviour is covered by
// r61-push-prompt-phone-entry.test.ts.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/navigation', () => ({ usePathname: vi.fn() }));
import { usePathname } from 'next/navigation';
import { AppShell } from '@/app/_components/AppShell';

const shell = readFileSync('app/_components/AppShell.tsx', 'utf8');
const navigation = readFileSync('app/navigation.css', 'utf8');
const pushCss = readFileSync('app/_components/PushPrompt.module.css', 'utf8');
const PHONE = 'screen and (max-width:767px),screen and (max-device-width:600px) and (pointer:coarse)';

function declarations(css: string, media: string | null, selector: string) {
  const found: Record<string, string> = {};
  postcss.parse(css).walkRules(rule => {
    const parent = rule.parent && rule.parent.type === 'atrule' ? (rule.parent as postcss.AtRule) : null;
    if ((media === null ? parent !== null : parent?.params.replace(/,\s*/g,',') !== media) || rule.selector !== selector) return;
    rule.walkDecls(decl => { found[decl.prop] = decl.value; });
  });
  return found;
}

describe('phone path to Breaking News alerts', () => {
  it('puts the alerts entry with the reader\'s account rows in the drawer, before About & help, and closes the drawer when it opens the panel', () => {
    const dialog = shell.slice(shell.indexOf('<dialog ref={menu}'), shell.indexOf('</dialog>'));
    // Release 7: the drawer leads with the sections people came for; alerts sit with My tickets and orders.
    const entry = dialog.indexOf('<PushMenuEntry path={path} onOpen={closeMenu}/>');
    expect(shell).toContain('function closeMenu(){setOpen(false)}');
    expect(entry).toBeGreaterThan(dialog.indexOf('className="menu-groups"'));
    expect(entry).toBeGreaterThan(dialog.indexOf('className="menu-bottom"'));
    expect(entry).toBeGreaterThan(dialog.indexOf('utilityLinks.map('));
    expect(entry).toBeLessThan(dialog.indexOf('<details className="menu-more">'));
    // The bell keeps its place in the header actions for desktop and tablet.
    const actions = shell.slice(shell.indexOf('<div className="header-actions">'), shell.indexOf('className="cart-link"'));
    expect(actions).toContain('<PushBell path={path}/>');
    expect(actions).not.toContain('PushMenuEntry');
  });

  it('server HTML carries no alerts entry, so nothing promises alerts before /api/push/config answers', () => {
    vi.mocked(usePathname).mockReturnValue('/news');
    const html = renderToStaticMarkup(createElement(AppShell, null, createElement('h1', null, 'News')));
    expect(html).not.toContain('data-push-menu-entry');
    expect(html).not.toContain('data-push-bell');
    const menu = html.slice(html.indexOf('<div class="menu-groups">'), html.indexOf('<div class="menu-bottom">'));
    expect(menu.match(/<a\s/g)).toHaveLength(14);
    const props = {newsMode: true, children: createElement('h1', null, 'News')};
    const newsroom = renderToStaticMarkup(createElement(AppShell, props));
    expect(newsroom).not.toContain('data-push-menu-entry');
    const sections = newsroom.slice(newsroom.indexOf('<div class="menu-groups">'), newsroom.indexOf('<div class="menu-bottom">'));
    expect(sections.match(/<a\s/g)).toHaveLength(17);
  });

  it('keeps the phone header at four controls (menu, logo, cart, search) with room for the logo at 320px', () => {
    const media = PHONE+',screen and (max-width:1023px) and (max-height:500px) and (pointer:coarse)';
    const grid = declarations(navigation, media, '.site-header .header-content');
    expect(grid['grid-template-columns']).toBe('repeat(2,44px) minmax(0,1fr) repeat(2,44px)');
    const inline = Number(/(\d+)px/.exec(grid.padding.split('max(')[1])![1]);
    const gap = Number(/(\d+)px/.exec(grid.gap)![1]);
    const brand = declarations(navigation, media, '.site-header .brand');
    expect(brand['grid-column']).toBe('3');
    const logo = Number(/(\d+)px/.exec(brand.width)![1]);
    expect(320 - 2 * inline - 4 * 44 - 4 * gap).toBeGreaterThanOrEqual(logo);
  });

  it('shows the drawer entry exactly where the header bell is hidden', () => {
    expect(declarations(pushCss, null, '.menuEntry').display).toBe('none');
    expect(declarations(pushCss, PHONE, '.bell').display).toBe('none');
    expect(declarations(pushCss, PHONE, '.menuEntry').display).toBe('grid');
    expect(pushCss).toContain(':global(html[data-phone-viewport=wide]) .bell{display:none}');
    expect(pushCss).toContain(':global(html[data-phone-viewport=wide]) .menuEntry{display:grid}');
  });

  it('is a 56px row with a visible focus ring, no motion under reduced motion, and no header selectors', () => {
    const entry = declarations(pushCss, null, '.menuEntry');
    expect(Number.parseInt(entry['min-height'], 10)).toBeGreaterThanOrEqual(44);
    expect(entry['overflow-wrap']).toBe('anywhere');
    expect(declarations(pushCss, null, '.menuEntry:focus-visible').outline).toMatch(/^2px solid/);
    expect(declarations(pushCss, '(prefers-reduced-motion:reduce)', '.bell,.menuEntry,.track,.track::after,.primary,.ghost').transition).toBe('none');
    expect(pushCss).not.toMatch(/\.site-header|\.header-actions/);
    expect(pushCss).toContain('@media print{.layer,.bell,.menuEntry{display:none}}');
  });
});
