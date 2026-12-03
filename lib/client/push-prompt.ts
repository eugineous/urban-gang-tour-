// Soft-ask decisions for Urban News alerts (Release 6): which value moment
// may open the prompt, where it may never appear, what the header bell opens,
// when the install banner may show, and the one panel store the prompt, the
// bell and the onboarding share. Pure logic plus a tiny external store, so it
// is unit-tested without a DOM. Notification.requestPermission is never called
// from here: only the panel's "Turn on" click handler asks.

import {floatingPromptMode, OFFERED_TOPICS, type PushEnvironment, type PushTopic} from '@/app/_components/Notify/push-client';

/** Display order for topic toggles. */
export const TOPIC_ORDER = ['ke', 'ea', 'global', 'events'] as const satisfies readonly PushTopic[];
/** Stories read before the install banner may show. */
export const INSTALL_STORIES = 2;
export const INSTALL_SNOOZE_DAYS = 14;

const READS_KEY = 'ugt-push-stories-read';
const TOPICS_KEY = 'ugt-push-topics';

function readLocal(key:string):string|null {
  try {return localStorage.getItem(key);} catch {return null;}
}
function writeLocal(key:string, value:string|null) {
  try {if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);} catch {/* storage denied: nothing is remembered */}
}

// ---------------------------------------------------------------------------
// Where prompts may appear

const TRANSACTION = /^\/(checkout|cart|pay|admin|organizer|account|my-tickets|tickets|receipt|t|verify|book|orders|shop\/(?:checkout|cart))(\/|$)/;
const PURCHASE_DONE = /^\/pay\/success\/?$/;

/**
 * The soft prompt and the header bell never appear inside a payment, ticket,
 * admin or organizer flow. The one exception is the paid confirmation on
 * /pay/success, which is itself a value moment.
 */
export function pushPromptAllowedOn(path:string):boolean {
  if (PURCHASE_DONE.test(path)) return true;
  return !TRANSACTION.test(path);
}

/** The install banner is stricter: never on any checkout, pay, ticket or admin route. */
export function installBannerAllowedOn(path:string):boolean {
  return !TRANSACTION.test(path);
}

// ---------------------------------------------------------------------------
// Value moments

export type ValueMoment =
  | {kind:'story-read'; storiesRead:number; views:number}
  | {kind:'purchase'}
  | {kind:'event-follow'};

export type SoftPromptContext = {
  path:string;
  env:PushEnvironment;
  snoozed:boolean;
  popupShown:boolean;
  /** /api/push/config answered enabled with a key. */
  configured:boolean;
};
export type SoftPromptMode = 'hidden'|'push'|'install-hint';

/**
 * Whether an automatic soft prompt may open now. A story needs the second
 * story read (and never the first page of a visit); a completed purchase or
 * following an event is a value moment on its own. Never when push is not
 * configured, snoozed, decided, already-shown this visit, or on a blocked route.
 */
export function softPromptMode(moment:ValueMoment, ctx:SoftPromptContext):SoftPromptMode {
  if (!ctx.configured || !pushPromptAllowedOn(ctx.path)) return 'hidden';
  if (moment.kind === 'story-read') {
    return floatingPromptMode({path:ctx.path, views:moment.views, storyRead:true, storiesRead:moment.storiesRead, env:ctx.env, snoozed:ctx.snoozed, popupShown:ctx.popupShown});
  }
  if (ctx.snoozed || ctx.popupShown) return 'hidden';
  if (ctx.env.iosNeedsInstall) return 'install-hint';
  return ctx.env.supported && ctx.env.permission === 'default' ? 'push' : 'hidden';
}

export const VALUE_MOMENT_EVENT = 'ugt:value-moment';
export type ExternalMoment = 'purchase'|'event-follow';

/**
 * Other surfaces (an event "Follow" control, the paid confirmation) report a
 * value moment with this. It never asks for permission; it may open the soft prompt.
 */
export function announceValueMoment(kind:ExternalMoment) {
  if (typeof dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  dispatchEvent(new CustomEvent(VALUE_MOMENT_EVENT, {detail:{kind}}));
}

export function parseValueMoment(detail:unknown):ExternalMoment|null {
  const kind = detail && typeof detail === 'object' ? (detail as {kind?:unknown}).kind : undefined;
  return kind === 'purchase' || kind === 'event-follow' ? kind : null;
}

// ---------------------------------------------------------------------------
// Header bell

export type PanelMode = 'push'|'install-hint'|'manage'|'blocked';

/**
 * What the bell opens. null hides the bell: push not configured, or a browser
 * that cannot receive alerts at all (and is not an iPhone that could after
 * Add to Home Screen).
 */
export function bellPanelMode(env:PushEnvironment, subscribed:boolean, configured:boolean):PanelMode|null {
  if (!configured) return null;
  if (env.iosNeedsInstall) return 'install-hint';
  if (!env.supported) return null;
  if (env.permission === 'denied') return 'blocked';
  if (env.permission === 'granted' && subscribed) return 'manage';
  return 'push';
}

// ---------------------------------------------------------------------------
// Topics

/**
 * Topics offered to readers. /api/push/config may list the topics that have a
 * sender (topics: [...]); without that list only the three editions with a
 * breaking sender are offered, so nobody opts in to alerts that never come.
 */
export function offeredTopics(fromConfig?:unknown):PushTopic[] {
  if (Array.isArray(fromConfig)) {
    const listed = TOPIC_ORDER.filter(topic => fromConfig.includes(topic));
    if (listed.length) return listed;
  }
  return [...OFFERED_TOPICS];
}

/** Keeps only offered topics, in display order. */
export function orderTopics(topics:readonly unknown[], offered:readonly PushTopic[] = TOPIC_ORDER):PushTopic[] {
  return TOPIC_ORDER.filter(topic => offered.includes(topic) && topics.includes(topic));
}

/** This device's last saved topics (a mirror of what it sent to /api/push/subscribe). */
export function savedTopics():PushTopic[]|null {
  const raw = readLocal(TOPICS_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const topics = orderTopics(parsed);
    return topics.length ? topics : null;
  } catch {return null;}
}
export function rememberTopics(topics:readonly PushTopic[]) {writeLocal(TOPICS_KEY, JSON.stringify(orderTopics(topics)));}
export function forgetTopics() {writeLocal(TOPICS_KEY, null);}

/** Distinct stories read on this device (the list recordStoryRead keeps). */
export function storiesRead():number {
  try {
    const parsed = JSON.parse(readLocal(READS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(value => typeof value === 'string').length : 0;
  } catch {return 0;}
}

// ---------------------------------------------------------------------------
// Install banner

export type InstallBannerContext = {
  path:string;
  hasPrompt:boolean;
  installed:boolean;
  storiesRead:number;
  dismissed:boolean;
  panelOpen:boolean;
  popupShown:boolean;
};

/** beforeinstallprompt is offered only after two stories, never in a transaction or admin flow. */
export function installBannerVisible(ctx:InstallBannerContext):boolean {
  return ctx.hasPrompt && !ctx.installed && !ctx.dismissed && !ctx.panelOpen && !ctx.popupShown
    && ctx.storiesRead >= INSTALL_STORIES && installBannerAllowedOn(ctx.path);
}

// ---------------------------------------------------------------------------
// The one panel (bottom sheet on phones, 360px card under the bell on desktop)

export type PanelOrigin = 'auto'|'bell'|'onboarding';
export type PanelState =
  | {open:false}
  | {open:true; mode:PanelMode; origin:PanelOrigin; publicKey:string; topics:PushTopic[]; preselect:PushTopic[]; opened:number};
export type PushUiState = {panel:PanelState; alertsOn:boolean|null};

const CLOSED:PanelState = {open:false};
let ui:PushUiState = {panel:CLOSED, alertsOn:null};
const SERVER:PushUiState = {panel:CLOSED, alertsOn:null};
const listeners = new Set<() => void>();
let opened = 0;
function emit(next:PushUiState) {ui = next; listeners.forEach(listener => listener());}

export const pushUiSnapshot = () => ui;
export const pushUiServerSnapshot = () => SERVER;
export function subscribePushUi(listener:() => void) {listeners.add(listener); return () => {listeners.delete(listener);};}

export function openPushPanel(input:{mode:PanelMode; origin:PanelOrigin; publicKey:string; topics:readonly PushTopic[]; preselect?:readonly PushTopic[]}) {
  const topics = orderTopics(input.topics);
  const preselect = orderTopics(input.preselect ?? [], topics);
  emit({...ui, panel:{open:true, mode:input.mode, origin:input.origin, publicKey:input.publicKey, topics, preselect, opened:++opened}});
}
export function closePushPanel() {if (ui.panel.open) emit({...ui, panel:CLOSED});}
export function setAlertsOn(on:boolean|null) {if (ui.alertsOn !== on) emit({...ui, alertsOn:on});}
/** Test helper. */
export function resetPushUi() {ui = {panel:CLOSED, alertsOn:null};}
