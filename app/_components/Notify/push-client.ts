// Browser side of Urban News alerts: when the gentle opt-in may appear, and
// the permission + PushManager + /api/push/subscribe sequence. Storage holds
// only counters and a snooze date, never the subscription or any identity.

export type PushTopic = 'ke'|'ea'|'global'|'events';
export const TOPIC_LABELS:Record<PushTopic, string> = {ke:'Kenya', ea:'East Africa', global:'Global', events:'Event drops'};
/**
 * The topics readers are offered: exactly those that have a sender
 * (sendBreakingPush maps the three editions to these). 'events' stays
 * accepted by /api/push/subscribe for a later sender but is not offered,
 * so nobody signs up for alerts that never come.
 */
export const OFFERED_TOPICS = ['ke', 'ea', 'global'] as const satisfies readonly PushTopic[];
export type OfferedTopic = typeof OFFERED_TOPICS[number];
/** Stories read (in any visit) before the floating prompt may appear on a story. */
export const STORIES_BEFORE_PROMPT = 2;
export const SNOOZE_DAYS = 14;
const SNOOZE_KEY = 'ugt-push-snooze-until';
const READS_KEY = 'ugt-push-stories-read';
const VIEWS_KEY = 'ugt-push-page-views';

const EDITION_INDEX = /^\/news(?:\/(east-africa|global))?\/?$/;
const NOT_STORIES = new Set(['east-africa', 'global', 'brief', 'latest']);

export function isNewsIndex(path:string) {return EDITION_INDEX.test(path);}
export function isStoryPath(path:string) {
  const match = /^\/news\/([a-z0-9][a-z0-9-]{0,180})\/?$/.exec(path);
  return Boolean(match && !NOT_STORIES.has(match[1]));
}
/** The edition of an edition front (/news, /news/east-africa, /news/global). */
export function editionTopic(path:string):OfferedTopic {
  const edition = EDITION_INDEX.exec(path)?.[1];
  return edition === 'east-africa' ? 'ea' : edition === 'global' ? 'global' : 'ke';
}

/** Accepts an edition id (ke, ea, global) or slug (kenya, east-africa, global). */
export function parseEditionTopic(value:unknown):OfferedTopic|undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim().toLowerCase();
  return raw === 'ke' || raw === 'kenya' ? 'ke' : raw === 'ea' || raw === 'east-africa' ? 'ea' : raw === 'global' ? 'global' : undefined;
}

type EditionDocument = {querySelector:(selector:string) => {getAttribute:(name:string) => string|null}|null};
/**
 * The edition the reader is in. Story URLs are /news/<slug> for every
 * edition, so a story's edition comes from its article's data-edition
 * attribute; when that is missing the answer is "unknown" (nothing is
 * preselected), never a guessed Kenya.
 */
export function pageEditionTopic(path:string, doc:EditionDocument|undefined = typeof document === 'undefined' ? undefined : document):OfferedTopic|undefined {
  if (isNewsIndex(path)) return editionTopic(path);
  if (!isStoryPath(path) || !doc) return undefined;
  return parseEditionTopic(doc.querySelector('article[data-edition]')?.getAttribute('data-edition'));
}

function read(storage:'local'|'session', key:string):string|null {
  try {return (storage === 'local' ? localStorage : sessionStorage).getItem(key);} catch {return null;}
}
function write(storage:'local'|'session', key:string, value:string) {
  try {(storage === 'local' ? localStorage : sessionStorage).setItem(key, value);} catch {/* storage denied: the prompt simply asks less */}
}

/** Counts page views in this visit. The first page of a visit is never interrupted. */
export function recordPageView():number {
  const next = (Number(read('session', VIEWS_KEY)) || 0) + 1;
  write('session', VIEWS_KEY, String(next));
  return next;
}
export const pageViews = () => Number(read('session', VIEWS_KEY)) || 0;

/** Stories remembered as read on this device (for read/unread marks on /news/latest). Never sent anywhere. */
export const STORIES_READ_LIMIT = 200;
/** Story ids (post slugs and brief ids) read on this device, oldest first. */
export function readStoryIds():string[] {
  try {const parsed = JSON.parse(read('local', READS_KEY) || '[]'); if (Array.isArray(parsed)) return parsed.filter((v):v is string => typeof v === 'string').slice(-STORIES_READ_LIMIT);} catch {/* reset */}
  return [];
}
export function recordStoryRead(slug:string):number {
  let list = readStoryIds();
  if (!list.includes(slug)) list = [...list, slug].slice(-STORIES_READ_LIMIT);
  write('local', READS_KEY, JSON.stringify(list));
  return list.length;
}

const LATEST_SEEN_KEY = 'ugt-news-latest-seen';
/** When this device last opened /news/latest (ms), or 0. Device-only. */
export function latestSeenAt():number {return Number(read('local', LATEST_SEEN_KEY)) || 0;}
export function markLatestSeen(now = Date.now()) {write('local', LATEST_SEEN_KEY, String(now));}

export function snoozePush(now = Date.now()) {write('local', SNOOZE_KEY, String(now + SNOOZE_DAYS * 86_400_000));}
export function pushSnoozed(now = Date.now()) {return (Number(read('local', SNOOZE_KEY)) || 0) > now;}

export type PushEnvironment = {supported:boolean; permission:NotificationPermission|'unsupported'; iosNeedsInstall:boolean};

export function pushEnvironment(win:typeof globalThis = globalThis):PushEnvironment {
  const nav = (win as {navigator?:Navigator}).navigator;
  const ios = !!nav && (/iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1));
  const standalone = !!nav && (Boolean((nav as Navigator & {standalone?:boolean}).standalone) || Boolean((win as {matchMedia?:typeof matchMedia}).matchMedia?.('(display-mode: standalone)').matches));
  const supported = !!nav && 'serviceWorker' in nav && 'PushManager' in win && 'Notification' in win;
  // iOS/iPadOS 16.4+ offers Web Push only inside a Home Screen app.
  const iosNeedsInstall = ios && !standalone;
  const permission = 'Notification' in win ? (win as {Notification:typeof Notification}).Notification.permission : 'unsupported';
  return {supported, permission, iosNeedsInstall};
}

export type PromptContext = {
  path:string;
  views:number;
  storyRead:boolean;
  /** Distinct stories this browser has read (recordStoryRead), including this one once read. */
  storiesRead:number;
  env:PushEnvironment;
  snoozed:boolean;
  popupShown:boolean;
};

/**
 * Floating opt-in: never on the first page of a visit, never when the reader
 * has decided (granted or denied), snoozed, or already saw another automatic
 * pop-up this visit. On a story it waits for the value moment: this story was
 * actually read and it is at least the second story read. On an edition front
 * it needs a second page in the visit.
 */
export function floatingPromptMode(ctx:PromptContext):'hidden'|'push'|'install-hint' {
  if (ctx.snoozed || ctx.popupShown || ctx.views < 2) return 'hidden';
  const moment = isStoryPath(ctx.path) ? ctx.storyRead && ctx.storiesRead >= STORIES_BEFORE_PROMPT : isNewsIndex(ctx.path);
  if (!moment) return 'hidden';
  if (ctx.env.iosNeedsInstall) return 'install-hint';
  if (!ctx.env.supported || ctx.env.permission !== 'default') return 'hidden';
  return 'push';
}

/** In-flow card (end of a story): no pop-up budget, same decision otherwise. */
export function inlinePromptMode(env:PushEnvironment, snoozed:boolean):'hidden'|'push'|'install-hint' {
  if (snoozed) return 'hidden';
  if (env.iosNeedsInstall) return 'install-hint';
  return env.supported && env.permission === 'default' ? 'push' : 'hidden';
}

export function applicationServerKey(base64url:string):Uint8Array {
  const clean = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

let config:Promise<string|null>|undefined;
/** The VAPID public key, or null when the owner has not configured push. */
export function pushPublicKey():Promise<string|null> {
  config ??= fetch('/api/push/config', {headers:{Accept:'application/json'}})
    .then(r => r.ok ? r.json() : null)
    .then((b:{enabled?:boolean; publicKey?:unknown}|null) => b?.enabled && typeof b.publicKey === 'string' && /^[A-Za-z0-9_-]{80,100}$/.test(b.publicKey) ? b.publicKey : null)
    .catch(() => {config = undefined; return null;});
  return config;
}

export type EnableResult = 'subscribed'|'denied'|'dismissed'|'failed';

/**
 * Call directly from the click handler: requestPermission runs before any
 * await so Firefox and Safari see the user gesture.
 */
export async function enablePush(publicKey:string, topics:PushTopic[]):Promise<EnableResult> {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'dismissed';
  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('sw_timeout')), 10_000)),
    ]);
    const key = applicationServerKey(publicKey);
    let subscription = await registration.pushManager.getSubscription();
    // A subscription made with another key cannot receive our messages.
    const existing = subscription?.options?.applicationServerKey;
    if (subscription && existing && !sameBytes(new Uint8Array(existing), key)) {await subscription.unsubscribe(); subscription = null;}
    subscription ??= await registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:key});
    const json = subscription.toJSON();
    const response = await fetch('/api/push/subscribe', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({subscription:{endpoint:json.endpoint, expirationTime:json.expirationTime ?? null, keys:json.keys}, topics}),
    });
    return response.ok ? 'subscribed' : 'failed';
  } catch {return 'failed';}
}

export async function disablePush():Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return true;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await fetch('/api/push/unsubscribe', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({endpoint})});
    return true;
  } catch {return false;}
}

function sameBytes(a:Uint8Array, b:Uint8Array) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}
