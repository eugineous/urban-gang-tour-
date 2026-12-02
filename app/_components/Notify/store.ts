// One notification queue for every public toast, pop-up and status notice.
// React code calls notify(); vanilla scripts (release-client.js, legacy
// widgets) dispatch `ugt-notify` on window with the same plain fields.
import type {ReactNode} from 'react';
import {plainText} from './plain-text';

export type NotificationTone = 'info'|'success'|'error'|'update'|'offline';
/** keepOpen: the viewport does not close the notice after this action runs (the action closes it itself when done). */
export type NotificationAction = {label:string; href?:string; onAction?:() => void; keepOpen?:boolean};
export type NotificationInput = {
  /** Reusing an id replaces that notification in place (no duplicate stack). */
  id?:string;
  tone?:NotificationTone;
  title:string;
  body?:string;
  action?:NotificationAction;
  /** A quieter second choice, e.g. "Not now". */
  secondaryAction?:NotificationAction;
  /** Extra interactive content under the copy (e.g. topic toggles). */
  extra?:ReactNode;
  /** Runs when the reader closes it (close button, Escape or the secondary action), not on timeout. */
  onDismiss?:() => void;
  /** Milliseconds before auto-dismiss. null keeps it until dismissed. Defaults by tone. */
  duration?:number|null;
  /** Never evicted by newer notices (e.g. offline). Readers can still close it. */
  persistent?:boolean;
};
export type AppNotification = Required<Pick<NotificationInput,'id'|'tone'|'title'>> & {body:string; action?:NotificationAction; secondaryAction?:NotificationAction; extra?:ReactNode; onDismiss?:() => void; duration:number|null; persistent:boolean; createdAt:number};

export const MAX_VISIBLE = 3;
const DEFAULT_DURATION:Record<NotificationTone, number|null> = {info:6000, success:5000, error:null, update:null, offline:null};

let items:AppNotification[] = [];
let sequence = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

export function subscribeNotifications(listener:() => void) {listeners.add(listener); return () => {listeners.delete(listener);};}
export const notificationSnapshot = () => items;
const EMPTY:AppNotification[] = [];
export const serverNotificationSnapshot = () => EMPTY;

/** Same-origin paths only: a notification can never send a reader off-site. */
export function safeHref(href:unknown):string|undefined {
  return typeof href === 'string' && /^\/(?!\/)[^\s\\]{0,300}$/.test(href) ? href : undefined;
}

export function notify(input:NotificationInput):string {
  const title = plainText(input.title, 90);
  if (!title) return '';
  const tone:NotificationTone = input.tone && input.tone in DEFAULT_DURATION ? input.tone : 'info';
  const id = input.id && /^[\w:.-]{1,80}$/.test(input.id) ? input.id : `n${++sequence}`;
  const label = input.action ? plainText(input.action.label, 32) : '';
  const href = input.action ? safeHref(input.action.href) : undefined;
  const action = label && (href || input.action?.onAction) ? {label, href, onAction:input.action?.onAction, keepOpen:!href && input.action?.keepOpen === true} : undefined;
  const secondaryLabel = input.secondaryAction ? plainText(input.secondaryAction.label, 32) : '';
  const secondaryAction = secondaryLabel ? {label:secondaryLabel, href:safeHref(input.secondaryAction?.href), onAction:input.secondaryAction?.onAction} : undefined;
  const duration = input.duration === undefined ? DEFAULT_DURATION[tone] : input.duration === null ? null : Math.min(60_000, Math.max(2000, Number(input.duration) || 0));
  const next:AppNotification = {id, tone, title, body:plainText(input.body, 240), action, secondaryAction, extra:input.extra, onDismiss:input.onDismiss, duration, persistent:Boolean(input.persistent), createdAt:Date.now()};
  const existing = items.findIndex(item => item.id === id);
  if (existing >= 0) items = items.map((item, index) => index === existing ? next : item);
  else {
    items = [...items, next];
    // Drop the oldest dismissible notices first; persistent status stays.
    while (items.length > MAX_VISIBLE) {
      const drop = items.findIndex(item => !item.persistent);
      items = items.filter((_, index) => index !== (drop >= 0 ? drop : 0));
    }
  }
  emit();
  return id;
}

/** byReader: the reader closed it, so its onDismiss runs (timeouts and actions do not). */
export function dismissNotification(id:string, byReader = false) {
  const item = items.find(entry => entry.id === id);
  if (!item) return;
  if (byReader) item.onDismiss?.();
  items = items.filter(item => item.id !== id);
  emit();
}

/** Test helper and route-change reset. */
export function clearNotifications() {items = []; emit();}

/** Accepts only plain serialisable fields from untyped window events. */
export function notifyFromEvent(detail:unknown):string {
  if (!detail || typeof detail !== 'object') return '';
  const d = detail as Record<string, unknown>;
  const action = d.action && typeof d.action === 'object' ? d.action as Record<string, unknown> : null;
  return notify({
    id:typeof d.id === 'string' ? d.id : undefined,
    tone:typeof d.tone === 'string' ? d.tone as NotificationTone : undefined,
    title:typeof d.title === 'string' ? d.title : '',
    body:typeof d.body === 'string' ? d.body : undefined,
    duration:typeof d.duration === 'number' || d.duration === null ? d.duration as number|null : undefined,
    action:action && typeof action.label === 'string' && safeHref(action.href) ? {label:action.label, href:safeHref(action.href)} : undefined,
  });
}
