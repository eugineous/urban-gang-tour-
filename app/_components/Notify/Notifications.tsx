'use client';

import {useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {NotificationCard} from './NotificationCard';
import {dismissNotification, notificationSnapshot, notifyFromEvent, serverNotificationSnapshot, subscribeNotifications, type AppNotification} from './store';
import styles from './Notify.module.css';

export const useNotifications = () => useSyncExternalStore(subscribeNotifications, notificationSnapshot, serverNotificationSnapshot);

/**
 * Count down only while a notice is readable and the visitor is not using it.
 */
function TimedNotification({item}:{item:AppNotification}) {
  const ref = useRef<HTMLLIElement>(null);
  const exit = useRef<Animation | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined');
  const remaining = useRef(item.duration);
  const paused = hovered || focused || !inView;

  useEffect(() => {
    const node = ref.current;
    if (!node || item.duration === null || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting && entry.intersectionRatio >= 0.95);
    }, {root:node.parentElement, threshold:0.95});
    observer.observe(node);
    return () => observer.disconnect();
  }, [item.duration]);

  useEffect(() => {
    remaining.current = item.duration;
    return () => {exit.current?.cancel(); exit.current = null;};
  }, [item]);

  const close = useCallback((byReader = false) => {
    if (exit.current || !notificationSnapshot().includes(item)) return;
    const node = ref.current;
    const motionAllowed = !document.hidden && document.documentElement.dataset.focusView !== 'true' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!motionAllowed || !node?.animate) {
      dismissNotification(item.id, byReader);
      return;
    }
    const animation = node.animate(
      [{opacity:getComputedStyle(node).opacity}, {opacity:0}],
      {duration:140, easing:'ease-out', fill:'forwards'},
    );
    exit.current = animation;
    void animation.finished.then(() => {
      if (notificationSnapshot().includes(item)) dismissNotification(item.id, byReader);
    }, () => { /* A replacement notice cancels this exit. */ });
  }, [item]);

  useEffect(() => {
    if (item.duration === null || paused) return;
    let started = 0;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const run = () => {if (timer) return; started = performance.now(); timer = setTimeout(() => close(), Math.max(0, remaining.current ?? 0));};
    const stop = () => {if (!timer) return; clearTimeout(timer); timer = undefined; remaining.current = Math.max(0, (remaining.current ?? 0) - (performance.now() - started));};
    const visibility = () => {if (document.hidden) stop(); else run();};
    if (!document.hidden) run();
    document.addEventListener('visibilitychange', visibility);
    return () => {stop(); document.removeEventListener('visibilitychange', visibility);};
  }, [item.duration, paused, close]);
  return <li ref={ref} className={styles.enter}
    onPointerEnter={event => {if (event.pointerType === 'mouse') setHovered(true);}} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => {if (!ref.current?.contains(event.relatedTarget as Node|null)) setFocused(false);}}
    onKeyDown={event => {if (event.key === 'Escape') close(true);}}>
    <NotificationCard tone={item.tone} title={item.title} body={item.body} live="none"
      action={item.action ? {...item.action, onAction:() => {if (exit.current) return; item.action?.onAction?.(); if (!item.action?.keepOpen) close();}} : undefined}
      secondaryAction={item.secondaryAction ? {...item.secondaryAction, onAction:() => {if (exit.current) return; item.secondaryAction?.onAction?.(); close(true);}} : undefined}
      onDismiss={() => close(true)}>{item.extra}</NotificationCard>
  </li>;
}

type Spoken = {key:string; text:string};
export type Announcements = {items:readonly AppNotification[]; seen:readonly string[]; polite:Spoken; alert:Spoken};
const SILENT:Spoken = {key:'', text:''};
export const initialAnnouncements = (items:readonly AppNotification[] = []):Announcements => ({items, seen:items.map(contentKey), polite:SILENT, alert:SILENT});
const contentKey = (item:AppNotification) => `${item.id}\u0000${item.title}\u0000${item.body}`;

/**
 * Live-region text only changes when a notice is added or its words change.
 * Removing a notice never falls back to an older one (which would make screen
 * readers repeat it); the region is simply cleared.
 */
export function nextAnnouncements(previous:Announcements, items:readonly AppNotification[]):Announcements {
  const seen = items.map(contentKey);
  const added = items.filter(item => !previous.seen.includes(contentKey(item)));
  const pick = (urgent:boolean, current:Spoken):Spoken => {
    const item = [...added].reverse().find(entry => (entry.tone === 'error') === urgent);
    if (item) return {key:contentKey(item), text:`${item.title}${item.body ? '. ' + item.body : ''}`};
    return current.key && !seen.includes(current.key) ? SILENT : current;
  };
  return {items, seen, polite:pick(false, previous.polite), alert:pick(true, previous.alert)};
}

/**
 * The single notification viewport. Two always-present live regions announce
 * new notices (role=status for routine, role=alert for failures) so screen
 * readers hear them even though the cards themselves are inserted later.
 */
export function Notifications() {
  const items = useNotifications();
  const [spoken, setSpoken] = useState<Announcements>(() => initialAnnouncements(items));
  // Adjusting state while rendering when the snapshot changes (React's
  // documented pattern for deriving from a changed input).
  if (spoken.items !== items) setSpoken(nextAnnouncements(spoken, items));
  useEffect(() => {
    const listener = (event:Event) => {notifyFromEvent((event as CustomEvent).detail);};
    addEventListener('ugt-notify', listener);
    return () => removeEventListener('ugt-notify', listener);
  }, []);
  return <div data-notifications>
    <div className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{spoken.polite.text}</div>
    <div className={styles.srOnly} role="alert" aria-live="assertive" aria-atomic="true">{spoken.alert.text}</div>
    <ul className={styles.viewport} aria-label="Notifications">
      {/* Keyed by id: a notice updated in place keeps its card instead of replaying the entrance. */}
      {[...items].reverse().map(item => <TimedNotification key={item.id} item={item} />)}
    </ul>
  </div>;
}

export default Notifications;
