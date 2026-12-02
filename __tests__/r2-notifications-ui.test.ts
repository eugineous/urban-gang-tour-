import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationCard } from '@/app/_components/Notify/NotificationCard';
import { plainText } from '@/app/_components/Notify/plain-text';
import { clearNotifications, dismissNotification, MAX_VISIBLE, notificationSnapshot, notify, notifyFromEvent, safeHref } from '@/app/_components/Notify/store';
import { editionTopic, floatingPromptMode, inlinePromptMode, isNewsIndex, isStoryPath, OFFERED_TOPICS, pageEditionTopic, parseEditionTopic, pushEnvironment, pushSnoozed, recordPageView, recordStoryRead, snoozePush, type PushEnvironment } from '@/app/_components/Notify/push-client';
import { OFFLINE_ID, resetAppNotices, syncOfflineNotice, syncUpdateNotice, UPDATE_ID } from '@/app/_components/Notify/AppNotices';
import { initialAnnouncements, nextAnnouncements, type Announcements } from '@/app/_components/Notify/Notifications';
import { topicChoice } from '@/app/_components/PushPrompt';
import { editionTopic as serverEditionTopic } from '@/lib/server/push';

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, data };
}

beforeEach(() => clearNotifications());
afterEach(() => vi.unstubAllGlobals());

describe('notification store', () => {
  it('cleans text, applies tone defaults and replaces a notice that reuses its id', () => {
    notify({ id: 'cart', tone: 'success', title: '**Added** to your bag &amp; saved', body: 'Black tee &#39;Gang&#39;, size M' });
    notify({ id: 'cart', tone: 'success', title: 'Added again' });
    const items = notificationSnapshot();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Added again', duration: 5000 });
    notify({ id: 'boom', tone: 'error', title: 'Payment failed' });
    expect(notificationSnapshot()[1].duration).toBeNull();
    expect(notificationSnapshot()[0].body).toBe('');
  });

  it('caps the stack but never evicts a persistent status like offline', () => {
    notify({ id: 'offline', tone: 'offline', title: 'You are offline', persistent: true });
    for (let i = 0; i < 5; i++) notify({ title: `Notice ${i}` });
    const ids = notificationSnapshot().map(item => item.id);
    expect(ids).toHaveLength(MAX_VISIBLE);
    expect(ids[0]).toBe('offline');
    expect(notificationSnapshot().at(-1)!.title).toBe('Notice 4');
  });

  it('runs onDismiss only when the reader closes the notice', () => {
    const onDismiss = vi.fn();
    notify({ id: 'a', title: 'A', onDismiss });
    dismissNotification('a');
    expect(onDismiss).not.toHaveBeenCalled();
    notify({ id: 'b', title: 'B', onDismiss });
    dismissNotification('b', true);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(notificationSnapshot()).toHaveLength(0);
  });

  it('accepts window events from vanilla scripts with same-site links only', () => {
    notifyFromEvent({ title: 'Update ready', tone: 'update', action: { label: 'Refresh', href: 'https://evil.example' } });
    expect(notificationSnapshot()[0].action).toBeUndefined();
    notifyFromEvent({ title: 'Saved', action: { label: 'View cart', href: '/cart' } });
    expect(notificationSnapshot()[1].action).toMatchObject({ label: 'View cart', href: '/cart' });
    expect(notifyFromEvent({ title: '' })).toBe('');
    expect(notifyFromEvent('nope')).toBe('');
    for (const bad of ['//evil.example', 'javascript:alert(1)', '/\\evil']) expect(safeHref(bad)).toBeUndefined();
  });

  it('strips markdown, tags and entities for readers', () => {
    expect(plainText('__Breaking__: <i>Bien</i> &amp; Aaron &#8217;live&#8217;')).toBe('Breaking: Bien & Aaron ’live’');
    expect(plainText('&amp;amp;')).toBe('&');
    expect(plainText('*emphasis* and _this_ stay words')).toBe('emphasis and this stay words');
  });
});

describe('NotificationCard', () => {
  it('renders a polite status card with an icon, title, one line and an action', () => {
    const html = renderToStaticMarkup(createElement(NotificationCard, { tone: 'success', title: 'You’re subscribed', body: 'We’ll email you.', action: { label: 'View', href: '/account' }, onDismiss: () => {} }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('data-tone="success"');
    expect(html).toContain('href="/account"');
    expect(html).toContain('aria-label="Dismiss"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('uses role=alert for failures and nothing for stacked cards announced by the viewport', () => {
    expect(renderToStaticMarkup(createElement(NotificationCard, { tone: 'error', title: 'Failed' }))).toContain('role="alert"');
    expect(renderToStaticMarkup(createElement(NotificationCard, { tone: 'info', title: 'Quiet', live: 'none' }))).not.toContain('role=');
  });
});

describe('push opt-in timing', () => {
  const ready: PushEnvironment = { supported: true, permission: 'default', iosNeedsInstall: false };
  const base = { path: '/news/sauti-sol-reunion', views: 2, storyRead: false, storiesRead: 1, env: ready, snoozed: false, popupShown: false };

  it('recognises stories and edition fronts', () => {
    expect(isStoryPath('/news/sauti-sol-reunion')).toBe(true);
    for (const path of ['/news', '/news/east-africa', '/news/global', '/news/brief', '/news/brief/2026-12-03', '/shop']) expect(isStoryPath(path), path).toBe(false);
    expect(isNewsIndex('/news/east-africa')).toBe(true);
    expect(editionTopic('/news/east-africa')).toBe('ea');
    expect(editionTopic('/news/global')).toBe('global');
    expect(editionTopic('/news')).toBe('ke');
  });

  it('never appears on the first page of a visit and waits for a second story read', () => {
    expect(floatingPromptMode(base)).toBe('hidden');
    // First story read: not yet the value moment.
    expect(floatingPromptMode({ ...base, storyRead: true, storiesRead: 1 })).toBe('hidden');
    expect(floatingPromptMode({ ...base, storyRead: true, storiesRead: 2 })).toBe('push');
    // A visitor landing on a story from search never sees it on that first page, however much they read.
    expect(floatingPromptMode({ ...base, views: 1, storyRead: true, storiesRead: 5 })).toBe('hidden');
    expect(floatingPromptMode({ ...base, path: '/news', views: 1 })).toBe('hidden');
    expect(floatingPromptMode({ ...base, path: '/news', views: 2 })).toBe('push');
    expect(floatingPromptMode({ ...base, path: '/shop', views: 9, storyRead: true, storiesRead: 9 })).toBe('hidden');
  });

  it('respects decisions, snoozes, the shared pop-up budget and iOS install rules', () => {
    const read = { ...base, storyRead: true, storiesRead: 2 };
    expect(floatingPromptMode({ ...read, env: { ...ready, permission: 'granted' } })).toBe('hidden');
    expect(floatingPromptMode({ ...read, env: { ...ready, permission: 'denied' } })).toBe('hidden');
    expect(floatingPromptMode({ ...read, env: { ...ready, supported: false } })).toBe('hidden');
    expect(floatingPromptMode({ ...read, snoozed: true })).toBe('hidden');
    expect(floatingPromptMode({ ...read, popupShown: true })).toBe('hidden');
    expect(floatingPromptMode({ ...read, env: { supported: false, permission: 'unsupported', iosNeedsInstall: true } })).toBe('install-hint');
    expect(inlinePromptMode(ready, false)).toBe('push');
    expect(inlinePromptMode(ready, true)).toBe('hidden');
  });

  it('snoozes for 14 days and counts visits and reads in local storage only', () => {
    const local = storage(), session = storage();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
    const now = Date.UTC(2026, 11, 3);
    expect(pushSnoozed(now)).toBe(false);
    snoozePush(now);
    expect(pushSnoozed(now + 13 * 86_400_000)).toBe(true);
    expect(pushSnoozed(now + 15 * 86_400_000)).toBe(false);
    expect(recordPageView()).toBe(1);
    expect(recordPageView()).toBe(2);
    expect(recordStoryRead('a')).toBe(1);
    expect(recordStoryRead('a')).toBe(1);
    expect(recordStoryRead('b')).toBe(2);
  });

  it('survives blocked storage and detects iOS outside the Home Screen', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(pushSnoozed()).toBe(false);
    expect(() => snoozePush()).not.toThrow();
    const env = pushEnvironment({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 }, matchMedia: () => ({ matches: false }) } as unknown as typeof globalThis);
    expect(env).toEqual({ supported: false, permission: 'unsupported', iosNeedsInstall: true });
  });
});

describe('opt-in editions', () => {
  it('offers exactly the topics that have a sender, with nothing extra', () => {
    const sent = new Set((['kenya', 'east-africa', 'global'] as const).map(serverEditionTopic));
    expect(new Set(OFFERED_TOPICS)).toEqual(sent);
    expect(OFFERED_TOPICS).not.toContain('events');
  });

  it('reads a story edition from the page and preselects nothing when it is unknown', () => {
    const page = (edition: string | null) => ({ querySelector: (selector: string) => selector === 'article[data-edition]' && edition !== null ? { getAttribute: () => edition } : null });
    expect(pageEditionTopic('/news/sauti-sol-reunion', page('ea'))).toBe('ea');
    expect(pageEditionTopic('/news/sauti-sol-reunion', page('global'))).toBe('global');
    expect(pageEditionTopic('/news/sauti-sol-reunion', page('kenya'))).toBe('ke');
    // Story URLs carry no edition, so an unmarked story is unknown, not Kenya.
    expect(pageEditionTopic('/news/sauti-sol-reunion', page(null))).toBeUndefined();
    expect(pageEditionTopic('/news/sauti-sol-reunion', page('mars'))).toBeUndefined();
    expect(pageEditionTopic('/news/sauti-sol-reunion', undefined)).toBeUndefined();
    expect(pageEditionTopic('/news/east-africa', page(null))).toBe('ea');
    expect(pageEditionTopic('/shop', page('ke'))).toBeUndefined();
    expect(parseEditionTopic('East-Africa')).toBe('ea');
  });

  it('requires a choice before turning alerts on and keeps editions in a stable order', () => {
    const choice = topicChoice([]);
    expect(choice.require()).toBeNull();
    expect(choice.get().missing).toBe(true);
    choice.toggle('global', true);
    choice.toggle('ke', true);
    expect(choice.get()).toEqual({ topics: ['ke', 'global'], missing: false });
    expect(choice.require()).toEqual(['ke', 'global']);
    expect(topicChoice(['events' as never, 'ea']).get().topics).toEqual(['ea']);
  });

  it('keeps a notice open after an action that asks to, and never for links', () => {
    notify({ id: 'p', title: 'Pick', action: { label: 'Turn on', onAction: () => {}, keepOpen: true } });
    expect(notificationSnapshot()[0].action?.keepOpen).toBe(true);
    notify({ id: 'l', title: 'Link', action: { label: 'Go', href: '/news', keepOpen: true } });
    expect(notificationSnapshot()[1].action?.keepOpen).toBe(false);
  });
});

describe('app notices', () => {
  const offline = { title: 'You are offline', body: 'Saved pages still open.' };
  const failed = { title: 'The update did not finish', action: 'Refresh' };
  const update = { ready: true, online: true, path: '/news', update: 'ready' as const, updateFailed: false, release: 'ugt-v6', blocked: false };
  beforeEach(() => resetAppNotices());

  it('shows one offline card across many publishes, keystrokes and route changes', () => {
    syncOfflineNotice({ ready: true, online: false }, offline);
    const first = notificationSnapshot()[0];
    for (let i = 0; i < 20; i++) syncOfflineNotice({ ready: true, online: false }, { ...offline });
    expect(notificationSnapshot()).toHaveLength(1);
    // Same object: the card is not replaced, so it does not remount or re-animate.
    expect(notificationSnapshot()[0]).toBe(first);
    expect(first).toMatchObject({ id: OFFLINE_ID, tone: 'offline', persistent: true, duration: null });
  });

  it('remembers a reader dismissal until the connection comes back', () => {
    syncOfflineNotice({ ready: true, online: false }, offline);
    dismissNotification(OFFLINE_ID, true);
    for (let i = 0; i < 5; i++) syncOfflineNotice({ ready: true, online: false }, offline);
    expect(notificationSnapshot()).toHaveLength(0);
    syncOfflineNotice({ ready: true, online: true }, offline);
    syncOfflineNotice({ ready: true, online: false }, offline);
    expect(notificationSnapshot().map(item => item.id)).toEqual([OFFLINE_ID]);
    syncOfflineNotice({ ready: true, online: true }, offline);
    expect(notificationSnapshot()).toHaveLength(0);
  });

  it('updates the offline card in place when the interface language changes', () => {
    syncOfflineNotice({ ready: true, online: false }, offline);
    syncOfflineNotice({ ready: true, online: false }, { title: 'Uko nje ya mtandao', body: 'Kurasa zilizohifadhiwa bado zinafunguka.' });
    expect(notificationSnapshot()).toHaveLength(1);
    expect(notificationSnapshot()[0].title).toBe('Uko nje ya mtandao');
  });

  it('keeps waiting updates silent, including on checkout and with a typed form', () => {
    for (const state of [update, { ...update, blocked: true }, { ...update, path: '/checkout', blocked: true }, { ...update, update: 'activated' as const }]) {
      syncUpdateNotice(state, failed, () => {});
      expect(notificationSnapshot(), JSON.stringify(state)).toHaveLength(0);
    }
  });

  it('reports a failed update once, never inside a protected flow, and honours a dismissal', () => {
    const refresh = vi.fn();
    syncUpdateNotice({ ...update, updateFailed: true }, failed, refresh);
    const card = notificationSnapshot()[0];
    expect(card).toMatchObject({ id: UPDATE_ID, tone: 'error', title: failed.title });
    for (let i = 0; i < 10; i++) syncUpdateNotice({ ...update, updateFailed: true, path: '/news/' + i }, failed, refresh);
    expect(notificationSnapshot()).toHaveLength(1);
    expect(notificationSnapshot()[0]).toBe(card);
    card.action?.onAction?.();
    expect(refresh).toHaveBeenCalledTimes(1);
    syncUpdateNotice({ ...update, updateFailed: true, path: '/checkout', blocked: true }, failed, refresh);
    expect(notificationSnapshot()).toHaveLength(0);
    syncUpdateNotice({ ...update, updateFailed: true }, failed, refresh);
    dismissNotification(UPDATE_ID, true);
    syncUpdateNotice({ ...update, updateFailed: true, path: '/events' }, failed, refresh);
    expect(notificationSnapshot()).toHaveLength(0);
    syncUpdateNotice({ ...update, updateFailed: true, path: '/app' }, failed, refresh);
    expect(notificationSnapshot()).toHaveLength(0);
  });
});

describe('notification live regions', () => {
  const step = (state: Announcements) => nextAnnouncements(state, notificationSnapshot());

  it('announces additions and content changes only, and clears instead of repeating older notices', () => {
    let state = initialAnnouncements();
    notify({ id: OFFLINE_ID, tone: 'offline', title: 'You are offline', persistent: true });
    state = step(state);
    expect(state.polite.text).toBe('You are offline');
    notify({ id: 'cart', tone: 'success', title: 'Added to your bag' });
    state = step(state);
    expect(state.polite.text).toBe('Added to your bag');
    dismissNotification('cart');
    state = step(state);
    // Not "You are offline" again.
    expect(state.polite.text).toBe('');
    notify({ id: 'pay', tone: 'error', title: 'Payment failed', body: 'Try again.' });
    state = step(state);
    expect(state.alert.text).toBe('Payment failed. Try again.');
    expect(state.polite.text).toBe('');
    // Re-sending identical content (same id) is not a new announcement.
    const before = state.alert;
    notify({ id: 'pay', tone: 'error', title: 'Payment failed', body: 'Try again.' });
    state = step(state);
    expect(state.alert).toBe(before);
    notify({ id: 'pay', tone: 'error', title: 'Payment failed', body: 'Check your M-Pesa PIN.' });
    state = step(state);
    expect(state.alert.text).toBe('Payment failed. Check your M-Pesa PIN.');
    dismissNotification('pay');
    expect(step(state).alert.text).toBe('');
  });
});
