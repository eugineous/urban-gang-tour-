import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Release 6.1: phones reach Breaking News alerts through the first row of the
// menu drawer (PushMenuEntry). jsdom is not installed in this repo, so this
// drives the real component with a tiny hooks runtime (state slots, effects
// with cleanups, refs) and small window/document stubs. A spy on
// Notification.requestPermission proves the entry never asks for permission.

type Cleanup = void | (() => void);
const hooks = { slots: [] as unknown[], ran: new Set<number>(), cleanups: [] as Array<() => void>, i: 0 };
function resetHooks() { hooks.slots = []; hooks.ran = new Set(); hooks.cleanups = []; hooks.i = 0; }
function slot<T>(init: () => T): [number, T] {
  const i = hooks.i++;
  if (!(i in hooks.slots)) hooks.slots[i] = init();
  return [i, hooks.slots[i] as T];
}
function effect(run: () => Cleanup) {
  const i = hooks.i++;
  if (hooks.ran.has(i)) return;
  hooks.ran.add(i);
  const cleanup = run();
  if (typeof cleanup === 'function') hooks.cleanups.push(cleanup);
}
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (init: unknown) => {
      const [i, value] = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      return [value, (next: unknown) => { hooks.slots[i] = typeof next === 'function' ? (next as (v: unknown) => unknown)(hooks.slots[i]) : next; }];
    },
    useRef: (init: unknown) => slot(() => ({ current: init }))[1],
    useId: () => 'id',
    useEffect: effect,
    useLayoutEffect: effect,
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  };
});
vi.mock('next/navigation', () => ({ usePathname: () => '/news' }));

const KEY = 'B' + 'x'.repeat(86);
const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1';
const docListeners = new Map<string, (event: unknown) => void>();
let requestPermission: ReturnType<typeof vi.fn>;
let fetchSpy: ReturnType<typeof vi.fn>;
let activeElement: unknown = null;

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
}

type Options = { ua?: string; body?: unknown; permission?: NotificationPermission; subscribed?: boolean; bellVisible?: boolean };
function stubBrowser(options: Options = {}) {
  docListeners.clear(); activeElement = null;
  requestPermission = vi.fn(() => Promise.resolve('default'));
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
  vi.stubGlobal('Notification', { permission: options.permission ?? 'default', requestPermission });
  vi.stubGlobal('PushManager', function PushManager() {});
  const registration = { pushManager: { getSubscription: async () => (options.subscribed ? { endpoint: 'https://push.example/abc' } : null) } };
  vi.stubGlobal('navigator', { userAgent: options.ua ?? CHROME, platform: 'Linux', maxTouchPoints: 5, standalone: false, serviceWorker: { getRegistration: async () => registration } });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.stubGlobal('innerWidth', 375);
  vi.stubGlobal('location', { pathname: '/news' });
  const bell = { getClientRects: () => (options.bellVisible ? [1] : []), getBoundingClientRect: () => ({ bottom: 60, right: 340 }), focus: vi.fn() };
  vi.stubGlobal('document', {
    body: { nodeName: 'BODY' },
    get activeElement() { return activeElement; },
    addEventListener: (name: string, callback: (event: unknown) => void) => docListeners.set(name, callback),
    removeEventListener: (name: string) => docListeners.delete(name),
    querySelector: (selector: string) => (selector === '[data-push-bell]' ? bell : null),
  });
  vi.stubGlobal('HTMLElement', class {});
  const body = options.body ?? { enabled: true, publicKey: KEY };
  fetchSpy = vi.fn(async () => ({ ok: true, json: async () => body }));
  vi.stubGlobal('fetch', fetchSpy);
}

async function flush() { for (let i = 0; i < 10; i++) await Promise.resolve(); await new Promise(resolve => setTimeout(resolve, 0)); }

async function load() {
  const prompt = await import('@/app/_components/PushPrompt');
  const ui = await import('@/lib/client/push-prompt');
  return { prompt, ui };
}

/** Mounts the entry, lets its config check settle, and renders it again. */
async function mountEntry(path = '/news', onOpen = vi.fn()) {
  const { prompt, ui } = await load();
  resetHooks();
  hooks.i = 0; prompt.PushMenuEntry({ path, onOpen });
  await flush();
  hooks.i = 0;
  const element = prompt.PushMenuEntry({ path, onOpen }) as ReactElement<Record<string, unknown>> | null;
  return { element, onOpen, prompt, ui };
}

function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join(' ');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as ReactElement<{ children?: ReactNode; 'aria-hidden'?: string }>).props;
    return props['aria-hidden'] === 'true' ? '' : text(props.children);
  }
  return '';
}

function click(element: ReactElement<Record<string, unknown>>, init: Partial<Record<'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', number | boolean>> = {}) {
  const event = { defaultPrevented: false, button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init, preventDefault: vi.fn() };
  (element.props.onClick as (event: unknown) => void)(event);
  return event;
}

vi.setConfig({ testTimeout: 30_000 });
beforeAll(async () => { stubBrowser(); await import('@/app/_components/PushPrompt'); vi.unstubAllGlobals(); }, 120_000);
beforeEach(() => { vi.resetModules(); resetHooks(); stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('phone menu entry for Breaking News alerts', () => {
  it('stays hidden while /api/push/config says push is not configured (today’s production answer)', async () => {
    stubBrowser({ body: { enabled: false, reason: 'push_not_configured' } });
    const { element } = await mountEntry();
    expect(fetchSpy).toHaveBeenCalledWith('/api/push/config', expect.anything());
    expect(element).toBeNull();
  });

  it('renders nothing before the config answers, so server HTML never carries the entry', async () => {
    const { prompt } = await load();
    resetHooks();
    expect(prompt.PushMenuEntry({ path: '/news' })).toBeNull();
  });

  it('is never offered inside checkout, pay, ticket or admin routes and does not even ask the server there', async () => {
    for (const path of ['/checkout', '/cart', '/my-tickets', '/admin/news']) {
      vi.resetModules(); stubBrowser();
      const { element } = await mountEntry(path);
      expect(element, path).toBeNull();
      expect(fetchSpy, path).not.toHaveBeenCalled();
    }
  });

  it('is a labelled link to /settings/notifications that opens the alerts dialog', async () => {
    const { element, prompt } = await mountEntry();
    expect(element).not.toBeNull();
    const props = element!.props;
    expect(element!.type).toBe('a');
    expect(props.href).toBe('/settings/notifications');
    expect(props.href).toBe(prompt.SETTINGS_PATH);
    expect(props['aria-haspopup']).toBe('dialog');
    expect(props['data-push-menu-entry']).toBe('');
    expect(props['data-state']).toBe('off');
    const name = text(props.children as ReactNode).replace(/\s+/g, ' ').trim();
    expect(name.startsWith(prompt.MENU_ENTRY_LABEL)).toBe(true);
    expect(name).toBe('Breaking News alerts Only the biggest stories, by topic');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('closes the drawer first, then opens the same panel as the bell, without a permission request', async () => {
    const opened: boolean[] = [];
    const { element, ui } = await mountEntry('/news', vi.fn(() => { opened.push(ui.pushUiSnapshot().panel.open); }));
    const event = click(element!);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(opened).toEqual([false]);
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('push');
    expect(panel.open && panel.origin).toBe('bell');
    expect(panel.open && panel.publicKey).toBe(KEY);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('lets a modified or middle click follow the real link instead', async () => {
    const { element, onOpen, ui } = await mountEntry();
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const event = click(element!, init);
      expect(event.preventDefault, JSON.stringify(init)).not.toHaveBeenCalled();
    }
    expect(onOpen).not.toHaveBeenCalled();
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
  });

  it('shows the Add to Home Screen coach-mark on iPhone Safari outside the Home Screen app', async () => {
    stubBrowser({ ua: IPHONE });
    const { element, ui } = await mountEntry();
    expect(text(element!.props.children as ReactNode)).toContain('Add Urban News to your Home Screen');
    click(element!);
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('install-hint');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('says alerts are on and opens topic management when this browser is subscribed', async () => {
    stubBrowser({ permission: 'granted', subscribed: true });
    const { element, ui } = await mountEntry();
    expect(element!.props['data-state']).toBe('on');
    expect(text(element!.props.children as ReactNode)).toContain('On. Change topics or turn off');
    click(element!);
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('manage');
  });

  it('explains a block instead of asking again when notifications are denied', async () => {
    stubBrowser({ permission: 'denied' });
    const { element, ui } = await mountEntry();
    expect(text(element!.props.children as ReactNode)).toContain('Blocked in this browser');
    click(element!);
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('blocked');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('hides on browsers that cannot receive alerts at all', async () => {
    stubBrowser();
    delete (globalThis as { PushManager?: unknown }).PushManager;
    const { element } = await mountEntry();
    expect(element).toBeNull();
  });

  it('reads /api/push/config once for the bell and the menu entry together', async () => {
    const { prompt } = await load();
    resetHooks();
    prompt.PushBell({ path: '/news' });
    prompt.PushMenuEntry({ path: '/news' });
    await flush();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('panel opened from the phone menu', () => {
  async function openPanel() {
    const { element, prompt, ui } = await mountEntry();
    // The drawer's cleanup has already returned focus to the menu button.
    const menuButton = { focus: vi.fn(), isConnected: true, getClientRects: () => [1] };
    Object.setPrototypeOf(menuButton, (globalThis as unknown as { HTMLElement: { prototype: object } }).HTMLElement.prototype);
    activeElement = menuButton;
    click(element!);
    const panel = ui.pushUiSnapshot().panel;
    if (!panel.open) throw new Error('panel did not open');
    resetHooks();
    const surface = prompt.PanelSurface({ panel }) as ReactElement<Record<string, unknown>>;
    return { surface, ui, menuButton };
  }

  it('renders as a labelled dialog with Turn on as the only permission path', async () => {
    const { surface } = await openPanel();
    const section = (surface.props.children as ReactElement<Record<string, unknown>>);
    expect(section.props.role).toBe('dialog');
    expect(section.props['aria-labelledby']).toBeTruthy();
    expect(section.props['data-origin']).toBe('bell');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('closes on Escape without snoozing (the reader asked for it) and returns focus to the menu button', async () => {
    const { ui, menuButton } = await openPanel();
    docListeners.get('keydown')?.({ key: 'Escape', defaultPrevented: false });
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
    const { pushSnoozed } = await import('@/app/_components/Notify/push-client');
    expect(pushSnoozed()).toBe(false);
    for (const cleanup of hooks.cleanups) cleanup();
    expect(menuButton.focus).toHaveBeenCalledTimes(1);
  });
});
