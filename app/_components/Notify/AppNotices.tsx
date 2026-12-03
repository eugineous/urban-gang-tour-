'use client';

import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {refreshBlocked, updateApp, useInstallableApp} from '@/app/_components/InstallableApp';
import {dismissUpdate, updateWasDismissed} from '@/lib/client/pwa-update-dismissal';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {appMessages} from '@/ui/i18n/catalogues/app';
import {dismissNotification, notificationSnapshot, notify} from './store';

export const OFFLINE_ID = 'app:offline';
export const UPDATE_ID = 'app:update';

// What each notice last showed, so repeated syncs (every InstallableApp
// publish, keystroke or route change) never replace an identical card.
const shown = new Map<string, string>();
let offlineDismissed = false;
let failureDismissed = false;
const onScreen = (id:string) => notificationSnapshot().some(item => item.id === id);
function hide(id:string) {shown.delete(id); dismissNotification(id);}

export type OfflineState = {ready:boolean; online:boolean};
export type OfflineCopy = {title:string; body:string};

/**
 * Idempotent: the offline card appears once per outage. A reader who closes it
 * is not shown it again until the connection has come back and dropped again.
 */
export function syncOfflineNotice(state:OfflineState, copy:OfflineCopy) {
  if (!state.ready) return;
  if (state.online) {offlineDismissed = false; hide(OFFLINE_ID); return;}
  if (offlineDismissed) return;
  const key = `${copy.title}\n${copy.body}`;
  if (shown.get(OFFLINE_ID) === key && onScreen(OFFLINE_ID)) return;
  shown.set(OFFLINE_ID, key);
  notify({id:OFFLINE_ID, tone:'offline', title:copy.title, body:copy.body, duration:null, persistent:true, onDismiss:() => {offlineDismissed = true;}});
}

export type UpdateState = {ready:boolean; online:boolean; path:string; update:'none'|'ready'|'activated'; updateFailed:boolean; release:string|null; blocked:boolean};
export type UpdateCopy = {title:string; action:string};

/**
 * Releases stay silent, as before: an idle page updates itself and /app shows
 * the full update panel. The stack only reports an update that failed, and
 * never while the reader is inside a form, checkout or other protected flow.
 */
export function syncUpdateNotice(state:UpdateState, copy:UpdateCopy, refresh:() => void = () => void updateApp()) {
  if (!state.updateFailed) failureDismissed = false;
  if (!state.ready || !state.online || state.path === '/app' || state.update === 'none' || !state.updateFailed || state.blocked
    || failureDismissed || updateWasDismissed(state.release)) {hide(UPDATE_ID); return;}
  const key = `${state.release ?? ''}\n${copy.title}\n${copy.action}`;
  if (shown.get(UPDATE_ID) === key && onScreen(UPDATE_ID)) return;
  shown.set(UPDATE_ID, key);
  const release = state.release;
  notify({id:UPDATE_ID, tone:'error', title:copy.title, action:{label:copy.action, onAction:refresh}, duration:null,
    onDismiss:() => {failureDismissed = true; dismissUpdate(release);}});
}

/** Test helper: forget remembered dismissals between cases. */
export function resetAppNotices() {shown.clear(); offlineDismissed = false; failureDismissed = false;}

/** Connection and failed-release status, shown through the shared notification stack. */
export function AppNotices() {
  const app = useInstallableApp(), t = useMessages(appMessages), path = usePathname() || '/';
  // Strings, not the translator function: useMessages returns a new function
  // on every render, while these only change with the interface language.
  const offlineTitle = t('offline.title'), offlineBody = t('offline.description');
  const failedTitle = t('update.failed'), refreshLabel = t('update.refresh');
  const blocked = refreshBlocked(path);
  useEffect(() => {
    syncOfflineNotice({ready:app.ready, online:app.online}, {title:offlineTitle, body:offlineBody});
  }, [app.ready, app.online, offlineTitle, offlineBody]);
  useEffect(() => {
    syncUpdateNotice({ready:app.ready, online:app.online, path, update:app.update, updateFailed:app.updateFailed, release:app.release, blocked}, {title:failedTitle, action:refreshLabel});
  }, [app.ready, app.online, app.update, app.updateFailed, app.release, path, blocked, failedTitle, refreshLabel]);
  return null;
}

export default AppNotices;
