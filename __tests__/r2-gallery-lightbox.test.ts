// Interaction tests for the gallery lightbox. The repo has no DOM test
// environment (no jsdom/happy-dom), so this drives the real component through
// a minimal hook runtime: React's hooks are replaced by a slot store, the
// returned element tree is walked to find handlers, and refs are attached to
// small fakes for <dialog>, the thumbnail buttons and document.body.
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {ReactElement} from 'react';

type EffectRecord = {deps?: unknown[]; cleanup?: void | (() => void)};
const runtime = vi.hoisted(() => ({slots: [] as unknown[], cursor: 0, pending: [] as Array<() => void>}));

vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>();
  const slot = <T,>(init: () => T): [number, T] => {
    const index = runtime.cursor++;
    if (!(index in runtime.slots)) runtime.slots[index] = init();
    return [index, runtime.slots[index] as T];
  };
  return {
    ...actual,
    useState: (initial: unknown) => {
      const [index, value] = slot(() => typeof initial === 'function' ? (initial as () => unknown)() : initial);
      return [value, (next: unknown) => {
        runtime.slots[index] = typeof next === 'function' ? (next as (value: unknown) => unknown)(runtime.slots[index]) : next;
      }];
    },
    useRef: (initial: unknown) => slot(() => ({current: initial}))[1],
    useCallback: (fn: unknown) => fn,
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => {
      const index = runtime.cursor++;
      const previous = runtime.slots[index] as EffectRecord | undefined;
      if (previous && deps && previous.deps && deps.every((dep, k) => Object.is(dep, previous.deps![k]))) return;
      const record: EffectRecord = {deps, cleanup: previous?.cleanup};
      runtime.slots[index] = record;
      runtime.pending.push(() => {
        if (typeof record.cleanup === 'function') record.cleanup();
        record.cleanup = effect();
      });
    },
  };
});
vi.mock('@/ui/i18n/LanguageProvider', () => ({
  useMessages: () => (key: string, values?: Record<string, string | number>) =>
    key === 'index' && values ? `${values.index} of ${values.count}` : key,
}));

import {GalleryLightbox, createSwipeTracker, lockScroll, returnFocus, wrapIndex} from '@/ui/components/GalleryLightbox';
import {galleryCollection} from '@/data/gallery-collections';

type Props = Record<string, unknown> & {children?: unknown};
type Element = ReactElement<Props>;

function elements(node: unknown, out: Element[] = []): Element[] {
  if (Array.isArray(node)) { for (const child of node) elements(child, out); return out; }
  if (!node || typeof node !== 'object' || !('props' in node)) return out;
  const element = node as Element;
  out.push(element);
  if (typeof element.type !== 'function') elements(element.props.children, out);
  return out;
}

const images = galleryCollection('tour-archive')!.images;
const props = {images, title: 'Tour archive'};
let tree: Element[] = [];
let body: {style: {overflow: string}};
let preloaded: string[];
const openerFocus = images.map(() => vi.fn());
const dialogElement = {
  open: false,
  showModal() { this.open = true; },
  close() { if (!this.open) return; this.open = false; dialog().props.onClose?.call(null); render(); },
};

function render() {
  for (let pass = 0; pass < 5; pass++) {
    runtime.cursor = 0;
    tree = elements((GalleryLightbox as (p: typeof props) => unknown)(props));
    const ref = dialog().props.ref as {current: unknown};
    ref.current = dialogElement;
    openers().forEach((button, index) => (button.props.ref as (el: unknown) => void)({focus: openerFocus[index]}));
    const effects = runtime.pending.splice(0);
    if (!effects.length) return;
    for (const run of effects) run();
  }
}
const dialog = () => tree.find(element => element.type === 'dialog')!;
const openers = () => tree.filter(element => element.type === 'button' && element.props['aria-haspopup'] === 'dialog');
const counter = () => tree.find(element => element.type === 'span' && element.props['aria-live'] === 'polite')?.props.children;
const shownImage = () => tree.find(element => element.type === 'img')?.props.src;
const call = (handler: string, event: object) => { (dialog().props[handler] as (e: object) => void)(event); render(); };
const key = (name: string) => call('onKeyDown', {key: name, preventDefault: vi.fn()});
const pointer = (handler: string, pointerId: number, clientX: number, isPrimary = true) => call(handler, {pointerId, clientX, isPrimary});

beforeEach(() => {
  runtime.slots = []; runtime.cursor = 0; runtime.pending = [];
  dialogElement.open = false;
  for (const focus of openerFocus) focus.mockClear();
  body = {style: {overflow: 'auto'}};
  preloaded = [];
  vi.stubGlobal('document', {body});
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 0; });
  vi.stubGlobal('Image', class { sizes = ''; srcset = ''; set src(value: string) { preloaded.push(value); } });
  render();
});
afterEach(() => vi.unstubAllGlobals());

describe('gallery lightbox interaction', () => {
  it('opens on a thumbnail, locks page scroll and preloads both neighbours', () => {
    expect(dialogElement.open).toBe(false);
    expect(counter()).toBeUndefined();
    (openers()[2].props.onClick as () => void)();
    render();
    expect(dialogElement.open).toBe(true);
    expect(body.style.overflow).toBe('hidden');
    expect(counter()).toBe(`3 of ${images.length}`);
    expect(shownImage()).toBe(images[2].display);
    expect(preloaded).toEqual(expect.arrayContaining([images[1].display, images[3].display]));
  });

  it('wraps with the arrow keys in both directions', () => {
    (openers()[0].props.onClick as () => void)();
    render();
    key('ArrowLeft');
    expect(counter()).toBe(`${images.length} of ${images.length}`);
    expect(shownImage()).toBe(images[images.length - 1].display);
    key('ArrowRight');
    expect(counter()).toBe(`1 of ${images.length}`);
    key('ArrowRight');
    expect(counter()).toBe(`2 of ${images.length}`);
    key('Enter');
    expect(counter()).toBe(`2 of ${images.length}`);
  });

  it('changes image on a one-finger swipe but not on a pinch, a short drag or a cancelled gesture', () => {
    (openers()[0].props.onClick as () => void)();
    render();
    pointer('onPointerDown', 1, 200); pointer('onPointerUp', 1, 140);
    expect(counter()).toBe(`2 of ${images.length}`);
    pointer('onPointerDown', 1, 140); pointer('onPointerUp', 1, 200);
    expect(counter()).toBe(`1 of ${images.length}`);
    pointer('onPointerDown', 1, 200); pointer('onPointerUp', 1, 180);
    expect(counter()).toBe(`1 of ${images.length}`);
    // Pinch: the second finger abandons the swipe, whichever finger lifts first.
    pointer('onPointerDown', 1, 200); pointer('onPointerDown', 2, 300, false);
    pointer('onPointerUp', 2, 100, false); pointer('onPointerUp', 1, 40);
    expect(counter()).toBe(`1 of ${images.length}`);
    // The browser took over the gesture (pinch-zoom or scroll).
    pointer('onPointerDown', 1, 200); call('onPointerCancel', {pointerId: 1});
    pointer('onPointerUp', 1, 20);
    expect(counter()).toBe(`1 of ${images.length}`);
  });

  it('closes from the close button, restores scroll and returns focus to the opening thumbnail', () => {
    (openers()[4].props.onClick as () => void)();
    render();
    key('ArrowRight');
    const closeButton = tree.find(element => element.type === 'button' && element.props.children === 'close')!;
    (closeButton.props.onClick as () => void)();
    expect(dialogElement.open).toBe(false);
    expect(counter()).toBeUndefined();
    expect(body.style.overflow).toBe('auto');
    expect(openerFocus[5]).toHaveBeenCalledTimes(1);
    expect(openerFocus[4]).not.toHaveBeenCalled();
  });

  it('closes on a backdrop click but not on a click inside the viewer', () => {
    (openers()[1].props.onClick as () => void)();
    render();
    call('onClick', {target: {}, currentTarget: dialogElement});
    expect(dialogElement.open).toBe(true);
    call('onClick', {target: dialogElement, currentTarget: dialogElement});
    expect(dialogElement.open).toBe(false);
    expect(openerFocus[1]).toHaveBeenCalledTimes(1);
  });
});

describe('gallery lightbox helpers', () => {
  it('wraps indexes and tolerates an empty collection', () => {
    expect(wrapIndex(0, -1, 5)).toBe(4);
    expect(wrapIndex(4, 1, 5)).toBe(0);
    expect(wrapIndex(2, 1, 5)).toBe(3);
    expect(wrapIndex(0, 1, 0)).toBe(0);
  });

  it('tracks only the primary pointer that started the swipe', () => {
    const swipe = createSwipeTracker();
    swipe.start({pointerId: 7, isPrimary: true, clientX: 100});
    expect(swipe.end({pointerId: 8, isPrimary: true, clientX: 0})).toBe(0);
    expect(swipe.end({pointerId: 7, isPrimary: true, clientX: 0})).toBe(1);
    expect(swipe.end({pointerId: 7, isPrimary: true, clientX: 0})).toBe(0);
    swipe.start({pointerId: 9, isPrimary: false, clientX: 0});
    expect(swipe.end({pointerId: 9, isPrimary: false, clientX: 300})).toBe(0);
  });

  it('restores the exact previous overflow and skips focus when nothing was open', () => {
    const style = {overflow: 'scroll'};
    const restore = lockScroll(style);
    expect(style.overflow).toBe('hidden');
    restore();
    expect(style.overflow).toBe('scroll');
    const schedule = vi.fn();
    returnFocus([], null, schedule);
    expect(schedule).not.toHaveBeenCalled();
  });
});
