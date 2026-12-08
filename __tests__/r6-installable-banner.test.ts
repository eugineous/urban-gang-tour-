import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installBannerVisible, INSTALL_STORIES } from '@/lib/client/push-prompt';
import { dismissInstallBanner, installBannerDismissed, INSTALL_SNOOZE_MS, resetInstallDismissal } from '@/lib/client/pwa-update-dismissal';
import { InstallBanner } from '@/app/_components/InstallableApp';

const base = { path: '/news', hasPrompt: true, installed: false, storiesRead: 2, dismissed: false, panelOpen: false, popupShown: false };

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
}

beforeEach(() => resetInstallDismissal());
afterEach(() => vi.unstubAllGlobals());

describe('install banner', () => {
  it('appears only after two stories have been read', () => {
    expect(INSTALL_STORIES).toBe(2);
    expect(installBannerVisible({ ...base, storiesRead: 0 })).toBe(false);
    expect(installBannerVisible({ ...base, storiesRead: 1 })).toBe(false);
    expect(installBannerVisible(base)).toBe(true);
  });

  it('never appears on checkout, pay, ticket, organizer or admin routes', () => {
    for (const path of ['/checkout', '/checkout/step', '/pay', '/pay/success', '/cart', '/admin', '/admin/news', '/organizer/dashboard', '/tickets/abc', '/my-tickets', '/receipt/x', '/shop/checkout']) {
      expect(installBannerVisible({ ...base, path }), path).toBe(false);
    }
    expect(installBannerVisible({ ...base, path: '/shop' })).toBe(true);
  });

  it('needs a real beforeinstallprompt and stays away once installed, dismissed, or while another prompt is up', () => {
    expect(installBannerVisible({ ...base, hasPrompt: false })).toBe(false);
    expect(installBannerVisible({ ...base, installed: true })).toBe(false);
    expect(installBannerVisible({ ...base, dismissed: true })).toBe(false);
    expect(installBannerVisible({ ...base, panelOpen: true })).toBe(false);
    expect(installBannerVisible({ ...base, popupShown: true })).toBe(false);
  });

  it('remembers Not now for 14 days and survives blocked storage', () => {
    vi.stubGlobal('localStorage', storage());
    const now = Date.UTC(2026, 11, 3);
    expect(installBannerDismissed(now)).toBe(false);
    dismissInstallBanner(now);
    expect(INSTALL_SNOOZE_MS).toBe(14 * 86_400_000);
    expect(installBannerDismissed(now + 13 * 86_400_000)).toBe(true);
    expect(installBannerDismissed(now + 15 * 86_400_000)).toBe(false);
    resetInstallDismissal();
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(installBannerDismissed(now)).toBe(false);
    expect(() => dismissInstallBanner(now)).not.toThrow();
    // Storage is denied, so this document remembers instead.
    expect(installBannerDismissed(now + 86_400_000)).toBe(true);
  });

  it('renders nothing on the server and is never an app-status notice', () => {
    expect(renderToStaticMarkup(createElement(InstallBanner, { path: '/news' }))).toBe('');
    const source = readFileSync('app/_components/InstallableApp.tsx', 'utf8');
    const bannerSource = source.slice(source.indexOf('export function InstallBanner'));
    expect(bannerSource).toContain('data-install-banner');
    expect(bannerSource).not.toContain('App status');
    // The native install prompt only ever runs from the Install button.
    expect(source.match(/void installApp\(\)/g)).toHaveLength(1);
    expect(bannerSource).toContain('void installApp()');
    expect(source.match(/\.prompt\(\)/g)).toHaveLength(1);
  });

  it('keeps 44px buttons, sits above the dock on phones and respects reduced motion', () => {
    const css = readFileSync('app/_components/InstallableApp.module.css', 'utf8');
    expect(css).toMatch(/\.primary,\.ghost\{[^}]*min-height:44px/);
    expect(css).toContain('bottom:var(--phone-overlay-bottom)');
    const layout = readFileSync('app/mobile-app.css', 'utf8');
    expect(layout).toContain('--phone-overlay-bottom:var(--phone-dock-reserve)');
    expect(css).toContain('prefers-reduced-motion:reduce');
  });
});
