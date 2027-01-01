
'use client';

import {useEffect, useId, useState, useSyncExternalStore} from 'react';
import {usePathname} from 'next/navigation';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import {appMessages} from '@/ui/i18n/catalogues/app';
import {automaticPopupWasShown, markAutomaticPopupShown} from '@/lib/client/automatic-popup';
import {dismissInstallBanner, installBannerDismissed} from '@/lib/client/pwa-update-dismissal';
import {pushUiServerSnapshot, pushUiSnapshot, subscribePushUi} from '@/lib/client/push-prompt';
import {currentInstallSection, currentInstallOffer, recordInstallSection} from '@/lib/client/install-offer';
import styles from '@/app/app/App.module.css';
import banner from './InstallableApp.module.css';

type InstallPrompt = Event & {prompt:() => Promise<void>; userChoice:Promise<{outcome:'accepted'|'dismissed'}>};
type AppState = {ready:boolean; online:boolean; installed:boolean; ios:boolean; prompt:InstallPrompt|null; installing:boolean; installResult:'none'|'dismissed'|'accepted'|'failed'; update:'none'|'ready'|'activated'; release:string|null; updating:boolean; updateFailed:boolean; dirty:boolean};
const initial:AppState = {ready:false, online:true, installed:false, ios:false, prompt:null, installing:false, installResult:'none', update:'none', release:null, updating:false, updateFailed:false, dirty:false};
let state = initial;
const dirtyScopes = new Set<Element>();
const listeners = new Set<() => void>();
function publish(change:Partial<AppState>) {state = {...state, ...change}; listeners.forEach(listener => listener());}
const subscribe = (listener:() => void) => {listeners.add(listener); return () => {listeners.delete(listener);};};
export const useInstallableApp = () => useSyncExternalStore(subscribe, () => state, () => initial);

export async function installApp() {
  const prompt = state.prompt;
  if (!prompt || state.installing) return;
  publish({installing:true, prompt:null, installResult:'none'});
  try {
    await prompt.prompt();
    const {outcome} = await prompt.userChoice;
    publish({installResult:outcome});
  } catch {publish({installResult:'failed'});}
  finally {publish({installing:false});}
}

const protectedPath = (path:string) => /^\/(shop|checkout|pay|cart|admin|organizer|account|my-tickets|tickets|receipt|t|verify)(\/|$)/.test(path);
export function refreshBlocked(path:string) {return state.dirty || protectedPath(path) || !state.online;}

/** Call only after this form's save has succeeded, never merely on submit. */
export function acknowledgeSavedForm(form:HTMLFormElement) {
  dirtyScopes.delete(form);
  publish({dirty:dirtyScopes.size > 0});
}

function eventRelease(event?:Event):string|null {
  if (!event) return state.release;
  const release = (event as CustomEvent<{release?:unknown}>).detail?.release;
  return typeof release === 'string' && /^[a-z0-9][a-z0-9._:-]{0,159}$/i.test(release) ? release : null;
}

/** Automatic updates use the same form/payment guards as an explicit refresh. */
export async function updateApp(automatic=false) {
  if (refreshBlocked(location.pathname) || state.updating) return;
  const release=state.release;
  if(automatic){
    if(!release||document.hidden||document.activeElement?.closest('form,input,textarea,select,[contenteditable="true"]'))return;
    try{if(sessionStorage.getItem('ugt-auto-update-applied')===release)return}catch{return}
  }
  const reload=()=>{
    if(refreshBlocked(location.pathname)||automatic&&(document.hidden||document.activeElement?.closest('form,input,textarea,select,[contenteditable="true"]'))){publish({updating:false});return}
    if(automatic)try{sessionStorage.setItem('ugt-auto-update-applied',release!)}catch{publish({updating:false});return}
    location.reload();
  };
  publish({updating:true, updateFailed:false});
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (refreshBlocked(location.pathname)) {publish({updating:false}); return;}
    if (!registration?.waiting) {
      if (state.update === 'activated') {reload(); return;}
      publish({updating:false, updateFailed:true}); return;
    }
    const applied = () => {
      clearTimeout(timeout);
      if (refreshBlocked(location.pathname)) {publish({updating:false}); return;}
      reload();
    };
    const timeout = setTimeout(() => {navigator.serviceWorker.removeEventListener('controllerchange', applied); publish({updating:false, updateFailed:true});}, 15000);
    navigator.serviceWorker.addEventListener('controllerchange', applied, {once:true});
    registration.waiting.postMessage({type:'SKIP_WAITING'});
  } catch {publish({updating:false, updateFailed:true});}
}

export function AppUpdate({path}:{path:string}) {
  const app = useInstallableApp(), t = useMessages(appMessages);
  if (app.update === 'none') return null;
  return <div className={styles.update} data-app-update>
    <p><strong>{t(app.update === 'activated' ? 'update.activated' : 'update.ready')}</strong></p>
    <p>{t(refreshBlocked(path) ? app.online ? 'update.finish' : 'update.offline' : 'update.description')}</p>
    <button type="button" disabled={refreshBlocked(path) || app.updating} onClick={() => void updateApp()}>{t(app.updating ? 'update.applying' : app.update === 'activated' ? 'update.refresh' : 'update.action')}</button>
    {app.updateFailed && <p role="alert">{t('update.failed')}</p>}
  </div>;
}

export function InstallableApp() {
  // Offline and update status render through Notify/AppNotices; this keeps the PWA wiring only.
  const path = usePathname();
  useEffect(() => {
    const display = matchMedia('(display-mode: standalone)');
    const sync = () => publish({ready:true, online:navigator.onLine, installed:state.installed || display.matches || Boolean((navigator as Navigator & {standalone?:boolean}).standalone), ios:/iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1});
    const prompt = (event:Event) => {event.preventDefault(); publish({prompt:event as InstallPrompt, installResult:'none'});};
    const installed = () => publish({installed:true, prompt:null, installResult:'none'});
    const ready = (event?:Event) => publish({update:'ready', release:eventRelease(event), updateFailed:false});
    const activated = (event:Event) => publish({update:'activated', release:eventRelease(event), updating:false});
    const dirty = (event:Event) => {
      const scope = event.target instanceof Element ? event.target.closest('form, [contenteditable="true"]') : null;
      if (scope) {dirtyScopes.add(scope); publish({dirty:true});}
    };
    const reset = (event:Event) => {
      const form = event.target;
      // A later reset listener can cancel the native reset. Check after dispatch.
      queueMicrotask(() => {if (!event.defaultPrevented && form instanceof HTMLFormElement) acknowledgeSavedForm(form);});
    };
    sync();
    addEventListener('beforeinstallprompt', prompt); addEventListener('appinstalled', installed);
    addEventListener('online', sync); addEventListener('offline', sync);
    addEventListener('ugt-release-ready', ready); addEventListener('ugt-release-activated', activated);
    document.addEventListener('input', dirty, true); document.addEventListener('change', dirty, true); document.addEventListener('reset', reset, true);
    display.addEventListener('change', sync);
    if (!document.querySelector('script[data-ugt-release]')) {
      const script = document.createElement('script'); script.src = '/release-client.js'; script.dataset.ugtRelease = 'true'; document.head.appendChild(script);
    }
    // The release client identifies the waiting worker before announcing it.
    // An eager anonymous notice here would flash again after a saved dismissal.
    return () => {
      removeEventListener('beforeinstallprompt', prompt); removeEventListener('appinstalled', installed);
      removeEventListener('online', sync); removeEventListener('offline', sync);
      removeEventListener('ugt-release-ready', ready); removeEventListener('ugt-release-activated', activated);
      document.removeEventListener('input', dirty, true); document.removeEventListener('change', dirty, true); document.removeEventListener('reset', reset, true);
      display.removeEventListener('change', sync);
    };
  }, []);
  useEffect(() => {dirtyScopes.clear(); publish({dirty:false});}, [path]);
  useEffect(()=>{
    let lastActivity=Date.now();
    const activity=()=>{lastActivity=Date.now()};
    const consider=()=>{if(Date.now()-lastActivity>=3000&&state.update!=='none'&&!state.updateFailed&&!refreshBlocked(location.pathname))void updateApp(true)};
    const timer=setInterval(consider,3000);
    window.addEventListener('pointerdown',activity,{passive:true});window.addEventListener('keydown',activity);window.addEventListener('scroll',activity,{passive:true});
    return()=>{clearInterval(timer);window.removeEventListener('pointerdown',activity);window.removeEventListener('keydown',activity);window.removeEventListener('scroll',activity)};
  },[path]);
  return <InstallBanner path={path || '/'} />;
}

/**
 * Install banner for browsers that fire beforeinstallprompt. It appears only
 * after two distinct current public landing destinations this visit, never on checkout, pay,
 * ticket, organizer or admin routes, never while the alerts panel is open, and
 * shares the visit's single automatic pop-up budget. "Not now" lasts 14 days.
 * It never takes focus; Escape inside it means "Not now".
 */
const INSTALL_SETTLE_MS = 1200;
export function InstallBanner({path}:{path:string}) {
  const app = useInstallableApp(),t=useMessages(appMessages);
  const {panel} = useSyncExternalStore(subscribePushUi, pushUiSnapshot, pushUiServerSnapshot);
  const [eligiblePath, setEligiblePath] = useState('');
  const [publicSections,setPublicSections]=useState(0);
  const [closed, setClosed] = useState(false);
  const titleId = useId();
  useEffect(()=>{let storage:Storage|null=null;try{storage=sessionStorage}catch{}setPublicSections(recordInstallSection(storage,path))},[path]);
  useEffect(() => {
    if (eligiblePath || !app.prompt || app.installed || !app.online || app.dirty || !currentInstallSection(path)) return;
    // Decide after the page has settled, never during the first paint.
    const timer = setTimeout(() => {
      const visible = currentInstallOffer({path,publicSections,hasPrompt:!!state.prompt,online:state.online,installed:state.installed,dirty:state.dirty,dismissed:installBannerDismissed(),panelOpen:pushUiSnapshot().panel.open,popupShown:automaticPopupWasShown()});
      if (!visible) return;
      markAutomaticPopupShown();
      setEligiblePath(path);
    }, INSTALL_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [eligiblePath, app.prompt, app.installed, app.online, app.dirty, path, publicSections]);
  if (eligiblePath!==path || closed || !app.prompt || app.installed || !app.online || app.dirty || panel.open || !currentInstallSection(path)) return null;
  const notNow = () => {dismissInstallBanner(); setClosed(true);};
  return <section className={banner.banner} aria-labelledby={titleId} data-install-banner="" onKeyDown={event => {if (event.key === 'Escape') notNow();}}>
    {/* Inline phone glyph: this component is in the root layout on every route, so no icon library. */}
    <span className={banner.icon} aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg></span>
    <div className={banner.copy}>
      <h2 id={titleId} className={banner.title}>{t('page.title')}</h2>
      <p className={banner.body}>{t('page.description')}</p>
    </div>
    <div className={banner.actions}>
      <button type="button" className={banner.primary} disabled={app.installing} onClick={() => {
        // A declined install is not offered again for 14 days either.
        dismissInstallBanner();
        void installApp();
      }}>{t(app.installing?'install.pending':'install.action')}</button>
      <button type="button" className={banner.ghost} onClick={notNow}>{t('install.notNow')}</button>
    </div>
  </section>;
}
