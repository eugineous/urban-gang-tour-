// Browser side of a reader's alert subscription: the server's push config, the
// current PushSubscription, turning alerts on (permission is requested inside
// the caller's click), changing topics and turning alerts off. Contracts used:
//   GET  /api/push/config      -> { enabled:true, publicKey, topics? } | { enabled:false }
//   POST /api/push/subscribe   { subscription:{endpoint, expirationTime, keys}, topics }
//   POST /api/push/unsubscribe { endpoint }
// Changing topics re-posts the same subscription with the new topics (the
// store upserts by endpoint). Nothing here stores an identity.

import {disablePush, enablePush, type EnableResult} from '@/app/_components/Notify/push-client';
import type {PushTopic} from '@/app/_components/Notify/push-client';
import {forgetTopics, offeredTopics, orderTopics, rememberTopics, setAlertsOn} from './push-prompt';

export type PushConfig = {publicKey:string; topics:PushTopic[]};
const KEY_SHAPE = /^[A-Za-z0-9_-]{80,100}$/;

/** Validates a /api/push/config body. null means "not configured": no prompt at all. */
export function parsePushConfig(body:unknown):PushConfig|null {
  if (!body || typeof body !== 'object') return null;
  const value = body as {enabled?:unknown; publicKey?:unknown; topics?:unknown};
  if (value.enabled !== true || typeof value.publicKey !== 'string' || !KEY_SHAPE.test(value.publicKey)) return null;
  return {publicKey:value.publicKey, topics:offeredTopics(value.topics)};
}

let config:Promise<PushConfig|null>|undefined;
export function pushConfig(fetcher:typeof fetch = fetch):Promise<PushConfig|null> {
  config ??= fetcher('/api/push/config', {headers:{Accept:'application/json'}})
    .then(response => response.ok ? response.json() : null)
    .then(parsePushConfig)
    .catch(() => {config = undefined; return null;});
  return config;
}
/** Test helper. */
export function resetPushConfig() {config = undefined;}

function timeout<T>(promise:Promise<T>, ms:number, fallback:T):Promise<T> {
  return Promise.race([promise, new Promise<T>(resolve => setTimeout(() => resolve(fallback), ms))]);
}

/** The browser's current push subscription, or null (no worker, none, or unsupported). */
export async function currentSubscription():Promise<PushSubscription|null> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
    const registration = await timeout(navigator.serviceWorker.getRegistration(), 4000, undefined);
    if (!registration?.pushManager) return null;
    return await timeout(registration.pushManager.getSubscription(), 4000, null);
  } catch {return null;}
}

/**
 * Call synchronously from the "Turn on" click: enablePush asks for permission
 * before its first await, so the browser still sees the user gesture.
 */
export function turnOnAlerts(publicKey:string, topics:PushTopic[]):Promise<EnableResult> {
  const result = enablePush(publicKey, topics);
  return result.then(outcome => {
    if (outcome === 'subscribed') {rememberTopics(topics); setAlertsOn(true);}
    return outcome;
  });
}

export type TopicSave = 'saved'|'not-subscribed'|'failed';

/** Changes this device's topics by re-posting its existing subscription. */
export async function updateAlertTopics(topics:PushTopic[], fetcher:typeof fetch = fetch, subscription?:PushSubscription|null):Promise<TopicSave> {
  const chosen = orderTopics(topics);
  if (!chosen.length) return 'failed';
  const current = subscription === undefined ? await currentSubscription() : subscription;
  if (!current) return 'not-subscribed';
  try {
    const json = current.toJSON();
    const response = await fetcher('/api/push/subscribe', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({subscription:{endpoint:json.endpoint, expirationTime:json.expirationTime ?? null, keys:json.keys}, topics:chosen}),
    });
    if (!response.ok) return 'failed';
    rememberTopics(chosen);
    return 'saved';
  } catch {return 'failed';}
}

/** Unsubscribes in the browser and removes the endpoint on the server. */
export async function turnOffAlerts():Promise<boolean> {
  const ok = await disablePush();
  if (ok) {forgetTopics(); setAlertsOn(false);}
  return ok;
}
