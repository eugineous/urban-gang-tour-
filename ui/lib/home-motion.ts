const NOOP = () => {};
const EASE = 'cubic-bezier(.4,0,.2,1)';

type RevealOptions = {distance?: number; duration?: number};

function motionAllowed(reduced: MediaQueryList) {
  return !reduced.matches && !document.hidden &&
    document.documentElement.dataset.focusView !== 'true' &&
    !(navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData;
}

/**
 * Scroll reveal (opacity plus a 16px rise) that never gates server-rendered content.
 *
 * Nothing is hidden by CSS. Only elements that are still below the fold when this
 * script runs get the hidden state, and this script sets it inline, so with JS off,
 * or before hydration, every card is visible. Elements already on screen are left
 * alone (no flash), each element reveals once, and reduced motion, Save-Data, focus
 * view or a hidden tab skip the effect entirely. Printing, keyboard focus and a
 * switch to reduced motion reveal everything at once.
 */
export function enhanceReveal(root: ParentNode, selector: string, {distance = 16, duration = 600}: RevealOptions = {}) {
  if (typeof IntersectionObserver === 'undefined' || typeof matchMedia !== 'function') return NOOP;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!motionAllowed(reduced)) return NOOP;
  const pending = new Set<HTMLElement>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const settle = (element: HTMLElement, animate: boolean) => {
    if (!pending.delete(element)) return;
    observer.unobserve(element);
    element.dataset.reveal = 'shown';
    if (animate) {
      element.style.transition = `opacity ${duration}ms ${EASE}, transform ${duration}ms ${EASE}`;
      const timer = setTimeout(() => { timers.delete(timer); element.style.removeProperty('transition'); }, duration + 60);
      timers.add(timer);
    }
    element.style.removeProperty('opacity');
    element.style.removeProperty('transform');
  };
  const revealAll = () => { for (const element of [...pending]) settle(element, false); };
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      settle(entry.target as HTMLElement, motionAllowed(reduced));
    }
  }, {threshold: .08, rootMargin: '0px 0px -24px 0px'});
  const fold = window.innerHeight || document.documentElement.clientHeight || 0;
  root.querySelectorAll<HTMLElement>(selector).forEach(element => {
    // Only this script's own states mean "handled"; a bare JSX `data-reveal` marker renders as "true".
    const state = element.dataset.reveal;
    if (pending.has(element) || state === 'pending' || state === 'shown' || typeof element.getBoundingClientRect !== 'function') return;
    // On screen or already scrolled past: never hide what the reader may be looking at.
    if (element.getBoundingClientRect().top < fold) return;
    element.dataset.reveal = 'pending';
    element.style.opacity = '0';
    element.style.transform = `translateY(${distance}px)`;
    pending.add(element);
    observer.observe(element);
  });
  if (!pending.size) { observer.disconnect(); return NOOP; }
  const onFocus = (event: Event) => {
    for (const element of [...pending]) if (element.contains(event.target as Node)) settle(element, false);
  };
  const preferences = () => { if (!motionAllowed(reduced) && !document.hidden) revealAll(); };
  // Backstop: a fast fling or a throttled observer can skip an element entirely. Anything
  // that has reached or passed the bottom of the viewport is shown on the next frame.
  let frame = 0;
  const sweep = () => {
    frame = 0;
    const bottom = window.innerHeight || document.documentElement.clientHeight || 0;
    for (const element of [...pending]) if (element.getBoundingClientRect().top < bottom) settle(element, false);
    if (!pending.size) window.removeEventListener('scroll', onScroll);
  };
  const onScroll = () => { if (!frame) frame = requestAnimationFrame(sweep); };
  window.addEventListener('scroll', onScroll, {passive: true});
  root.addEventListener('focusin', onFocus);
  reduced.addEventListener('change', preferences);
  window.addEventListener('ugt-focus-view', preferences);
  window.addEventListener('beforeprint', revealAll);
  return () => {
    observer.disconnect();
    window.removeEventListener('scroll', onScroll);
    if (frame) cancelAnimationFrame(frame);
    revealAll();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    root.removeEventListener('focusin', onFocus);
    reduced.removeEventListener('change', preferences);
    window.removeEventListener('ugt-focus-view', preferences);
    window.removeEventListener('beforeprint', revealAll);
  };
}

export const HOME_REVEAL_SELECTOR = '[data-home-reveal],.section-title,.home-experiences>.project-card,.portfolio-highlights .collection-card,.institution-strip';

/** Optional entrance motion for the home page. The server content is never hidden or gated by JS. */
export function enhanceHomeMotion(root: HTMLElement) {
  return enhanceReveal(root, HOME_REVEAL_SELECTOR, {duration: 460});
}
