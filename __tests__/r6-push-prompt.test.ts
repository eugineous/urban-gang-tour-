import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PushEnvironment } from '@/app/_components/Notify/push-client';
import {
  bellPanelMode, closePushPanel, installBannerAllowedOn, offeredTopics, openPushPanel, orderTopics, parseValueMoment,
  pushPromptAllowedOn, pushUiSnapshot, rememberTopics, resetPushUi, savedTopics, softPromptMode, storiesRead, forgetTopics,
} from '@/lib/client/push-prompt';
import { parsePushConfig, resetPushConfig, turnOnAlerts, updateAlertTopics } from '@/lib/client/push-subscription';
import { PanelSurface, PushBell, PushOptInCard, TITLE, topicChoice } from '@/app/_components/PushPrompt';
import { recordStoryRead } from '@/app/_components/Notify/push-client';

const KEY = 'B' + 'x'.repeat(86);
const ready: PushEnvironment = { supported: true, permission: 'default', iosNeedsInstall: false };
const ios: PushEnvironment = { supported: false, permission: 'unsupported', iosNeedsInstall: true };
const ctx = { path: '/news/sauti-sol-reunion', env: ready, snoozed: false, popupShown: false, configured: true };

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); }, data };
}

beforeEach(() => { resetPushUi(); resetPushConfig(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('soft prompt value moments', () => {
  it('waits for the second story read and never shows on the first page of a visit', () => {
    expect(softPromptMode({ kind: 'story-read', storiesRead: 1, views: 3 }, ctx)).toBe('hidden');
    expect(softPromptMode({ kind: 'story-read', storiesRead: 2, views: 3 }, ctx)).toBe('push');
    expect(softPromptMode({ kind: 'story-read', storiesRead: 4, views: 1 }, ctx)).toBe('hidden');
  });

  it('treats a paid ticket confirmation and following an event as value moments', () => {
    expect(softPromptMode({ kind: 'purchase' }, { ...ctx, path: '/pay/success' })).toBe('push');
    expect(softPromptMode({ kind: 'event-follow' }, { ...ctx, path: '/events/nairobi-night' })).toBe('push');
  });

  it('never shows when push is not configured, snoozed, decided or already used this visit', () => {
    for (const moment of [{ kind: 'purchase' } as const, { kind: 'story-read', storiesRead: 3, views: 3 } as const]) {
      expect(softPromptMode(moment, { ...ctx, path: moment.kind === 'purchase' ? '/pay/success' : ctx.path, configured: false })).toBe('hidden');
      expect(softPromptMode(moment, { ...ctx, path: moment.kind === 'purchase' ? '/pay/success' : ctx.path, snoozed: true })).toBe('hidden');
      expect(softPromptMode(moment, { ...ctx, path: moment.kind === 'purchase' ? '/pay/success' : ctx.path, popupShown: true })).toBe('hidden');
      expect(softPromptMode(moment, { ...ctx, path: moment.kind === 'purchase' ? '/pay/success' : ctx.path, env: { ...ready, permission: 'granted' } })).toBe('hidden');
      expect(softPromptMode(moment, { ...ctx, path: moment.kind === 'purchase' ? '/pay/success' : ctx.path, env: { ...ready, permission: 'denied' } })).toBe('hidden');
    }
  });

  it('offers the Add to Home Screen coach-mark on iOS Safari outside the Home Screen app', () => {
    expect(softPromptMode({ kind: 'story-read', storiesRead: 2, views: 2 }, { ...ctx, env: ios })).toBe('install-hint');
    expect(softPromptMode({ kind: 'purchase' }, { ...ctx, path: '/pay/success', env: ios })).toBe('install-hint');
  });

  it('keeps every prompt out of checkout, pay, ticket, organizer and admin flows except the paid confirmation', () => {
    for (const path of ['/checkout', '/checkout/abc', '/cart', '/pay', '/pay/', '/admin', '/admin/news', '/organizer/dashboard', '/tickets/abc', '/my-tickets', '/t/abc', '/receipt/abc', '/shop/checkout']) {
      expect(pushPromptAllowedOn(path), path).toBe(false);
      expect(softPromptMode({ kind: 'purchase' }, { ...ctx, path }), path).toBe('hidden');
    }
    expect(pushPromptAllowedOn('/pay/success')).toBe(true);
    expect(pushPromptAllowedOn('/news/sauti-sol-reunion')).toBe(true);
    expect(pushPromptAllowedOn('/settings/notifications')).toBe(true);
    expect(installBannerAllowedOn('/pay/success')).toBe(false);
    expect(installBannerAllowedOn('/shop')).toBe(true);
  });

  it('accepts only known value-moment events', () => {
    expect(parseValueMoment({ kind: 'purchase' })).toBe('purchase');
    expect(parseValueMoment({ kind: 'event-follow' })).toBe('event-follow');
    expect(parseValueMoment({ kind: 'story-read' })).toBeNull();
    expect(parseValueMoment('purchase')).toBeNull();
    expect(parseValueMoment(null)).toBeNull();
  });
});

describe('header bell', () => {
  it('is hidden until push is configured and on browsers that cannot receive alerts', () => {
    expect(bellPanelMode(ready, false, false)).toBeNull();
    expect(bellPanelMode({ ...ready, supported: false, permission: 'unsupported' }, false, true)).toBeNull();
  });
  it('opens the soft ask, the iOS coach-mark, the blocked notice or topic management', () => {
    expect(bellPanelMode(ready, false, true)).toBe('push');
    expect(bellPanelMode(ios, false, true)).toBe('install-hint');
    expect(bellPanelMode({ ...ready, permission: 'denied' }, false, true)).toBe('blocked');
    expect(bellPanelMode({ ...ready, permission: 'granted' }, true, true)).toBe('manage');
    // Granted but this browser has no subscription (e.g. removed after a 410): offer it again.
    expect(bellPanelMode({ ...ready, permission: 'granted' }, false, true)).toBe('push');
  });
  it('renders nothing on the server, so the header never shows a bell for unconfigured push', () => {
    expect(renderToStaticMarkup(createElement(PushBell, { path: '/news' }))).toBe('');
    expect(renderToStaticMarkup(createElement(PushOptInCard, {}))).toBe('');
  });
  it('keeps retired news bell out of the header while retaining commerce actions', () => {
    const shell = readFileSync('app/_components/AppShell.tsx', 'utf8');
    const actions = shell.slice(shell.indexOf('<div className="header-actions">'), shell.indexOf('className="cart-link"'));
    expect(shell).not.toContain('<PushBell');
    expect(actions).toContain('className="mobile-search"');
    expect(shell).toContain('className="tickets-link" href="/my-tickets"');
    expect(shell).toContain('className="cart-link" href="/cart"');
  });
});

describe('topics', () => {
  it('offers the three editions unless the server lists topics with a sender', () => {
    expect(offeredTopics(undefined)).toEqual(['ke', 'ea', 'global']);
    expect(offeredTopics([])).toEqual(['ke', 'ea', 'global']);
    expect(offeredTopics(['events', 'global', 'ke', 'ea'])).toEqual(['ke', 'ea', 'global', 'events']);
    expect(offeredTopics(['mars'])).toEqual(['ke', 'ea', 'global']);
  });
  it('lets the panel offer Event drops only when offered', () => {
    const withEvents = topicChoice(['events'], ['ke', 'ea', 'global', 'events']);
    expect(withEvents.get().topics).toEqual(['events']);
    withEvents.toggle('ke', true);
    expect(withEvents.require()).toEqual(['ke', 'events']);
    expect(topicChoice(['events']).get().topics).toEqual([]);
    expect(orderTopics(['global', 'nope', 'ke'])).toEqual(['ke', 'global']);
  });
  it('mirrors saved topics in local storage and survives blocked storage', () => {
    const local = storage();
    vi.stubGlobal('localStorage', local);
    expect(savedTopics()).toBeNull();
    rememberTopics(['global', 'ke']);
    expect(savedTopics()).toEqual(['ke', 'global']);
    forgetTopics();
    expect(savedTopics()).toBeNull();
    local.setItem('ugt-push-topics', '{bad');
    expect(savedTopics()).toBeNull();
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
    expect(() => rememberTopics(['ke'])).not.toThrow();
    expect(savedTopics()).toBeNull();
    expect(storiesRead()).toBe(0);
  });
  it('counts stories from the same list the story reader records', () => {
    vi.stubGlobal('localStorage', storage());
    recordStoryRead('a'); recordStoryRead('b'); recordStoryRead('a');
    expect(storiesRead()).toBe(2);
  });
});

describe('push config and subscription', () => {
  it('treats anything but an enabled, well-formed key as "not configured"', () => {
    expect(parsePushConfig({ enabled: false })).toBeNull();
    expect(parsePushConfig({ enabled: true })).toBeNull();
    expect(parsePushConfig({ enabled: true, publicKey: 'short' })).toBeNull();
    expect(parsePushConfig(null)).toBeNull();
    expect(parsePushConfig({ enabled: true, publicKey: KEY })).toEqual({ publicKey: KEY, topics: ['ke', 'ea', 'global'] });
    expect(parsePushConfig({ enabled: true, publicKey: KEY, topics: ['ke', 'events'] })).toEqual({ publicKey: KEY, topics: ['ke', 'events'] });
  });

  it('asks for permission synchronously inside the Turn on call, before any await', () => {
    const requestPermission = vi.fn(() => Promise.resolve('denied' as NotificationPermission));
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    const result = turnOnAlerts(KEY, ['ke']);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    return expect(result).resolves.toBe('denied');
  });

  it('changes topics by re-posting the same subscription with exactly the allowed fields', async () => {
    vi.stubGlobal('localStorage', storage());
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => { void url; void init; return new Response('{"ok":true}', { status: 200 }); });
    const subscription = { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }) } as unknown as PushSubscription;
    expect(await updateAlertTopics(['global', 'ke'], fetcher as unknown as typeof fetch, subscription)).toBe('saved');
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('/api/push/subscribe');
    expect(JSON.parse(String(init?.body))).toEqual({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }, topics: ['ke', 'global'] });
    expect(savedTopics()).toEqual(['ke', 'global']);
    expect(await updateAlertTopics(['ke'], fetcher as unknown as typeof fetch, null)).toBe('not-subscribed');
    expect(await updateAlertTopics([], fetcher as unknown as typeof fetch, subscription)).toBe('failed');
    const failing = vi.fn(async () => new Response('{}', { status: 503 }));
    expect(await updateAlertTopics(['ke'], failing as unknown as typeof fetch, subscription)).toBe('failed');
  });
});

describe('soft prompt panel', () => {
  const panel = (mode: 'push' | 'install-hint' | 'manage' | 'blocked', origin: 'auto' | 'bell' = 'auto') =>
    ({ open: true as const, mode, origin, publicKey: KEY, topics: ['ke', 'ea', 'global', 'events'] as const, preselect: ['ke'] as const, opened: 1 });

  it('renders the copy, topic toggles, Turn on (primary) and Not now (ghost) without asking for permission', () => {
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    const html = renderToStaticMarkup(createElement(PanelSurface, { panel: { ...panel('push'), topics: [...panel('push').topics], preselect: ['ke'] } }));
    expect(html).toContain(TITLE);
    expect(html).toContain('Get Breaking News alerts from Urban News');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="false"');
    expect(html).toMatch(/aria-labelledby="[^"]+"/);
    expect(html).toContain('id="push-panel"');
    for (const label of ['Kenya', 'East Africa', 'Global', 'Event drops']) expect(html).toContain(`<span>${label}</span>`);
    expect(html.match(/role="switch"/g)).toHaveLength(4);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/class="[^"]*primary[^"]*"[^>]*>Turn on</);
    expect(html).toMatch(/class="[^"]*ghost[^"]*"[^>]*>Not now</);
    expect(html).toContain('aria-label="Close alerts panel"');
    expect(html).toContain('href="/settings/notifications"');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('shows the Share then Add to Home Screen coach-mark on iOS with no toggles and no Turn on', () => {
    const html = renderToStaticMarkup(createElement(PanelSurface, { panel: { ...panel('install-hint'), topics: ['ke', 'ea', 'global'], preselect: [] } }));
    expect(html).toContain('Get Breaking News alerts on iPhone');
    expect(html.indexOf('<strong>Share</strong>')).toBeGreaterThan(-1);
    expect(html.indexOf('<strong>Add to Home Screen</strong>')).toBeGreaterThan(html.indexOf('<strong>Share</strong>'));
    expect(html).not.toContain('role="switch"');
    expect(html).not.toContain('>Turn on<');
    expect(html).toContain('>Got it<');
  });

  it('manages topics and turning off once alerts are on, and explains a block', () => {
    const manage = renderToStaticMarkup(createElement(PanelSurface, { panel: { ...panel('manage', 'bell'), topics: ['ke', 'ea', 'global'], preselect: [] } }));
    expect(manage).toContain('Breaking News alerts are on');
    expect(manage).toContain('>Save topics<');
    expect(manage).toContain('>Turn off alerts<');
    const blocked = renderToStaticMarkup(createElement(PanelSurface, { panel: { ...panel('blocked', 'bell'), topics: ['ke'], preselect: [] } }));
    expect(blocked).toContain('Alerts are blocked');
    expect(blocked).not.toContain('role="switch"');
  });

  it('opens and closes through one store shared by the prompt, bell and onboarding', () => {
    openPushPanel({ mode: 'push', origin: 'bell', publicKey: KEY, topics: ['ke', 'ea', 'global'], preselect: ['events', 'ea'] });
    const state = pushUiSnapshot().panel;
    expect(state.open && state.preselect).toEqual(['ea']);
    closePushPanel();
    expect(pushUiSnapshot().panel.open).toBe(false);
  });

  it('keeps 44px targets and respects reduced motion', () => {
    const css = readFileSync('app/_components/PushPrompt.module.css', 'utf8');
    expect(css).toMatch(/\.bell\{[^}]*width:44px;height:44px/);
    expect(css).toMatch(/\.close\{width:44px;height:44px/);
    expect(css).toMatch(/\.primary,\.ghost\{[^}]*min-height:48px/);
    expect(css).toMatch(/\.toggle\{[^}]*min-height:48px/);
    expect(css).toMatch(/\.manage\{[^}]*min-height:44px/);
    expect(css).toContain('prefers-reduced-motion:reduce');
    expect(css).toContain('width:min(360px,calc(100vw - 32px))');
    expect(css).not.toMatch(/\.site-header|\.header-actions/);
  });
});
