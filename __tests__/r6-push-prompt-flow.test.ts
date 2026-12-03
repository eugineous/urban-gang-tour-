import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Drives the real PushPrompt effects (story reading, purchase confirmation,
// value-moment events) without a DOM renderer: effects run immediately and
// window/document are small stubs. A spy on Notification.requestPermission
// proves no step but the panel's "Turn on" click can ask for permission.
const path = { current: '/news/story-b' };
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useEffect: (effect: () => void) => { effect(); },
    useLayoutEffect: (effect: () => void) => { effect(); },
    useState: (value: unknown) => [typeof value === 'function' ? (value as () => unknown)() : value, vi.fn()],
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
    useRef: (value: unknown) => ({ current: value }),
    useId: () => 'id',
  };
});
vi.mock('next/navigation', () => ({ usePathname: () => path.current }));

const KEY = 'B' + 'x'.repeat(86);
const listeners = new Map<string, (event: unknown) => void>();
const docListeners = new Map<string, () => void>();
let requestPermission: ReturnType<typeof vi.fn>;
let observers: Array<() => void> = [];
let successOnPage = false;

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
}

function stubBrowser(options: { ua?: string; standalone?: boolean; configured?: boolean } = {}) {
  listeners.clear(); docListeners.clear(); observers = []; successOnPage = false;
  requestPermission = vi.fn(() => Promise.resolve('default'));
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
  vi.stubGlobal('Notification', { permission: 'default', requestPermission });
  vi.stubGlobal('PushManager', function PushManager() {});
  vi.stubGlobal('navigator', { userAgent: options.ua ?? 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130', platform: 'Linux', maxTouchPoints: 0, standalone: options.standalone ?? false, serviceWorker: {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('addEventListener', (name: string, callback: (event: unknown) => void) => listeners.set(name, callback));
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.stubGlobal('dispatchEvent', (event: { type: string }) => { listeners.get(event.type)?.(event); return true; });
  vi.stubGlobal('scrollY', 0);
  vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('location', { get pathname() { return path.current; } });
  vi.stubGlobal('MutationObserver', class { constructor(private callback: () => void) { observers.push(callback); } observe() {} disconnect() {} });
  vi.stubGlobal('document', {
    hidden: false,
    body: {},
    activeElement: null,
    documentElement: { scrollHeight: 2000 },
    addEventListener: (name: string, callback: () => void) => docListeners.set(name, callback),
    removeEventListener: vi.fn(),
    querySelector: (selector: string) => (selector === '[data-payment-state="success"]' && successOnPage ? {} : null),
  });
  const body = options.configured === false ? { enabled: false } : { enabled: true, publicKey: KEY };
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => body })));
}

async function mountOn(at: string) {
  path.current = at;
  const prompt = await import('@/app/_components/PushPrompt');
  const ui = await import('@/lib/client/push-prompt');
  prompt.PushPrompt();
  return ui;
}

async function flush() { for (let i = 0; i < 10; i++) await vi.advanceTimersByTimeAsync(0); }

/** Scroll past 60% of the story. */
async function readStory() {
  vi.stubGlobal('scrollY', 1000);
  listeners.get('scroll')?.({});
  await flush();
}

// Each case re-imports the component tree after resetModules.
vi.setConfig({ testTimeout: 30_000 });
// Warm the transform cache once: the first cold import of the component tree is slow.
beforeAll(async () => { stubBrowser(); await import('@/app/_components/PushPrompt'); vi.unstubAllGlobals(); }, 120_000);
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(Date.UTC(2026, 11, 3, 9)); stubBrowser(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('soft prompt flow', () => {
  it('never asks for permission or opens the prompt on a first page view', async () => {
    const ui = await mountOn('/news/story-a');
    await readStory();
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('opens the soft prompt after the second story is read, still without a permission request', async () => {
    sessionStorage.setItem('ugt-push-page-views', '1');
    localStorage.setItem('ugt-push-stories-read', JSON.stringify(['story-a']));
    const ui = await mountOn('/news/story-b');
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
    await readStory();
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('push');
    expect(panel.open && panel.origin).toBe('auto');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('stays hidden for 14 days after Not now, then may return', async () => {
    const { snoozePush } = await import('@/app/_components/Notify/push-client');
    snoozePush();
    sessionStorage.setItem('ugt-push-page-views', '1');
    localStorage.setItem('ugt-push-stories-read', JSON.stringify(['story-a']));
    let ui = await mountOn('/news/story-b');
    await readStory();
    expect(ui.pushUiSnapshot().panel.open).toBe(false);

    vi.setSystemTime(Date.UTC(2026, 11, 3, 9) + 13 * 86_400_000);
    vi.resetModules(); stubBrowser();
    snoozePush(Date.UTC(2026, 11, 3, 9));
    sessionStorage.setItem('ugt-push-page-views', '1');
    localStorage.setItem('ugt-push-stories-read', JSON.stringify(['story-a']));
    ui = await mountOn('/news/story-c');
    await readStory();
    expect(ui.pushUiSnapshot().panel.open).toBe(false);

    vi.setSystemTime(Date.UTC(2026, 11, 3, 9) + 15 * 86_400_000);
    vi.resetModules(); stubBrowser();
    snoozePush(Date.UTC(2026, 11, 3, 9));
    sessionStorage.setItem('ugt-push-page-views', '1');
    localStorage.setItem('ugt-push-stories-read', JSON.stringify(['story-a']));
    ui = await mountOn('/news/story-d');
    await readStory();
    expect(ui.pushUiSnapshot().panel.open).toBe(true);
  });

  it('shows the iOS coach-mark instead of a permission request in Safari outside the Home Screen', async () => {
    stubBrowser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1' });
    sessionStorage.setItem('ugt-push-page-views', '1');
    localStorage.setItem('ugt-push-stories-read', JSON.stringify(['story-a']));
    const ui = await mountOn('/news/story-b');
    await readStory();
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('install-hint');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('shows nothing when the server says push is not configured', async () => {
    stubBrowser({ configured: false });
    sessionStorage.setItem('ugt-push-page-views', '1');
    localStorage.setItem('ugt-push-stories-read', JSON.stringify(['story-a']));
    const ui = await mountOn('/news/story-b');
    await readStory();
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
  });

  it('opens after a paid ticket confirmation on /pay/success, preselecting Event drops only when offered', async () => {
    const ui = await mountOn('/pay/success');
    expect(observers).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
    successOnPage = true;
    observers[0]();
    await vi.advanceTimersByTimeAsync(1500);
    await flush();
    const panel = ui.pushUiSnapshot().panel;
    expect(panel.open && panel.mode).toBe('push');
    expect(panel.open && panel.preselect).toEqual([]);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('opens when another surface reports following an event, once per visit', async () => {
    const ui = await mountOn('/events/nairobi-night');
    const { announceValueMoment, closePushPanel } = ui;
    announceValueMoment('event-follow');
    await flush();
    expect(ui.pushUiSnapshot().panel.open).toBe(true);
    closePushPanel();
    announceValueMoment('event-follow');
    await flush();
    expect(ui.pushUiSnapshot().panel.open).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('never opens automatically inside checkout or admin', async () => {
    for (const at of ['/checkout', '/admin']) {
      vi.resetModules(); stubBrowser();
      const ui = await mountOn(at);
      ui.announceValueMoment('purchase');
      await flush();
      expect(ui.pushUiSnapshot().panel.open, at).toBe(false);
    }
  });
});
