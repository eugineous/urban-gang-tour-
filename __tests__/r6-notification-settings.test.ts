import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Page, { metadata } from '@/app/settings/notifications/page';
import { metadata as accountMetadata } from '@/app/account/preferences/page';
import { pushSettingsState } from '@/ui/components/NotificationPreferences';
import type { PushEnvironment } from '@/app/_components/Notify/push-client';

const ready: PushEnvironment = { supported: true, permission: 'default', iosNeedsInstall: false };
const config = { publicKey: 'B' + 'x'.repeat(86), topics: ['ke', 'ea', 'global'] as ('ke' | 'ea' | 'global')[] };

afterEach(() => vi.unstubAllGlobals());

describe('/settings/notifications', () => {
  it('server-renders a unique title, description and canonical, and is never indexed', () => {
    expect(metadata.title).toBe('Notification settings — Urban News');
    expect(metadata.title).not.toBe(accountMetadata.title);
    expect(typeof metadata.description).toBe('string');
    expect(metadata.alternates?.canonical).toBe('https://urbangangtour.co.ke/settings/notifications');
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.openGraph?.url).toBe('https://urbangangtour.co.ke/settings/notifications');
  });

  it('renders the device card without asking for permission on load', () => {
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    const html = renderToStaticMarkup(createElement(Page));
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('Notification settings</h1>');
    expect(html).toContain('data-push-settings="loading"');
    expect(html).toContain('role="status"');
    expect(html).toContain('href="/account/preferences"');
    expect(html).toContain('approves every alert');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('chooses the right state for this browser', () => {
    expect(pushSettingsState({ config: null, env: ready, subscribed: false })).toBe('unconfigured');
    expect(pushSettingsState({ config, env: { supported: false, permission: 'unsupported', iosNeedsInstall: true }, subscribed: false })).toBe('ios-install');
    expect(pushSettingsState({ config, env: { supported: false, permission: 'unsupported', iosNeedsInstall: false }, subscribed: false })).toBe('unsupported');
    expect(pushSettingsState({ config, env: { ...ready, permission: 'denied' }, subscribed: false })).toBe('blocked');
    expect(pushSettingsState({ config, env: ready, subscribed: false })).toBe('off');
    expect(pushSettingsState({ config, env: { ...ready, permission: 'granted' }, subscribed: false })).toBe('off');
    expect(pushSettingsState({ config, env: { ...ready, permission: 'granted' }, subscribed: true })).toBe('on');
  });
});
