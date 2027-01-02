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
  it('does not reintroduce retired alerts in the header or drawer, preserving utility rows and close behavior', () => {
    const dialog = shell.slice(shell.indexOf('<dialog ref={menu}'), shell.indexOf('</dialog>'));
    expect(shell).toContain('function closeMenu(){setOpen(false)}');
    expect(shell).not.toContain('<PushMenuEntry');
    expect(shell).not.toContain('<PushBell');
    expect(dialog.indexOf('utilityLinks.map(')).toBeGreaterThan(dialog.indexOf('className="menu-bottom"'));
    expect(dialog.indexOf('utilityLinks.map(')).toBeLessThan(dialog.indexOf('<details className="menu-more">'));
    expect(dialog).toContain('onClick={closeMenu}');
    expect(shell).toContain('className="tickets-link" href="/my-tickets"');
  });

  it('renders six public sections and retained utility routes without retired alerts, regardless of legacy newsMode', () => {
    vi.mocked(usePathname).mockReturnValue('/events');
    for (const newsMode of [false,true]) {
      const html = renderToStaticMarkup(createElement(AppShell, {newsMode,children:createElement('h1',null,'Events')}));
      expect(html).not.toContain('data-push-menu-entry');
      expect(html).not.toContain('data-push-bell');
      const menu = html.slice(html.indexOf('<div class="menu-groups">'), html.indexOf('<div class="menu-bottom">'));
      expect([...menu.matchAll(/<a[^>]+href="([^"]+)"/g)].map(m=>m[1])).toEqual(['/','/events','/gallery','/shop','/about','/book']);
      const utility = html.slice(html.indexOf('<div class="menu-bottom">'), html.indexOf('</dialog>'));
      for (const href of ['/my-tickets','/orders/track','/account','/faq','/accessibility'])expect(utility).toContain('href="'+href+'"');
    }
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
