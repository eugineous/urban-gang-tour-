'use client';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {usePathname} from 'next/navigation';
import {CONSENT_EVENT,hasConsentChoice,hasOptionalConsent,hasOptionalReportingConsent, setOptionalConsent} from '@/lib/client/consent';
import {metaAccepted,saveMetaChoice,syncMetaPageView} from '@/lib/client/meta-pixel';
import {campaignsAllowedOn} from '@/lib/marketing-campaigns';
import {privacyMessages} from '@/ui/i18n/catalogues/privacy';
import {useMessages} from '@/ui/i18n/LanguageProvider';
import styles from './PrivacyChoices.module.css';

export function CookieConsent() {
  const t=useMessages(privacyMessages);
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [cleanup, setCleanup] = useState(false);
  const [manualPath, setManualPath] = useState<string | null>(null);
  const automaticAllowed = typeof pathname === 'string' && campaignsAllowedOn(pathname);
  const resolved = useRef(false);
  const dismissed = useRef(false);
  function close(){
    dismissed.current=true;
    try{sessionStorage.setItem('ugt-privacy-closed','1')}catch{}
    setShow(false);
  }
  const analytics=process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?'Google Analytics, Meta Pixel':'Meta Pixel';
  const advertising=process.env.NEXT_PUBLIC_ADSENSE_CLIENT?t('consent.advertising'):'';
  const optionalServices=advertising?t('consent.serviceJoin',{analytics,advertising}):analytics;
  function pageView() {
    if (!hasOptionalReportingConsent()) return;
    void fetch('/api/track', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:location.pathname}),keepalive:true}).catch(()=>{});
  }
  useEffect(() => {
    pageView();
    resolved.current=hasConsentChoice()&&(!hasOptionalConsent()||metaAccepted());
    setManualPath(null);
    setCleanup(false);
    try{
      dismissed.current ||= sessionStorage.getItem('ugt-privacy-closed')==='1';
      if(automaticAllowed&&pathname!=='/about')sessionStorage.setItem('ugt-browsed-public','1');
    }catch{/* Closing remains available when storage is blocked. */}
    setShow(automaticAllowed && !resolved.current && !dismissed.current);
  }, [pathname, automaticAllowed]);
  useEffect(()=>{const sync=()=>{resolved.current=hasConsentChoice()&&(!hasOptionalConsent()||metaAccepted());if(resolved.current)setShow(false)};addEventListener(CONSENT_EVENT,sync);addEventListener('storage',sync);return()=>{removeEventListener(CONSENT_EVENT,sync);removeEventListener('storage',sync)}},[]);
  useEffect(() => {const open = () => {setManualPath(pathname);setShow(true);setCleanup(false)}; addEventListener('ugt-open-cookie-settings',open); return () => removeEventListener('ugt-open-cookie-settings',open)}, [pathname]);
  useEffect(()=>{
    syncMetaPageView();
    addEventListener(CONSENT_EVENT,syncMetaPageView);
    addEventListener('storage',syncMetaPageView);
    addEventListener('pageshow',syncMetaPageView);
    return ()=>{
      removeEventListener(CONSENT_EVENT,syncMetaPageView);
      removeEventListener('storage',syncMetaPageView);
      removeEventListener('pageshow',syncMetaPageView);
    };
  },[pathname]);
  function decide(accepted: boolean) {
    resolved.current = true;
    const loaded = Boolean(document.getElementById('ugt-ga4') || document.getElementById('ugt-adsense') || document.getElementById('ugt-meta-pixel'));
    saveMetaChoice(accepted);
    setOptionalConsent(accepted);
    if (accepted) pageView();
    setCleanup(!accepted && loaded);
    setShow(!accepted && loaded);
  }
  // Render also checks eligibility: route changes must hide a previous panel
  // before effects run. Deliberate preferences belong only to their opener's page.
  if (!show || (manualPath !== null ? manualPath !== pathname : !automaticAllowed)) return null;
  // Automatic home choices sit below the reel. Settings opened from the
  // footer must stay within reach even when the reader has scrolled away.
  const slot=pathname==='/'&&manualPath===null&&!cleanup&&typeof document!=='undefined'
    ?document.getElementById('home-privacy-slot'):null;
  const notice=<aside className={slot?styles.inline:styles.banner} data-privacy-preferences aria-label={t('consent.label')}>
    <div><strong>{t('consent.title')}</strong><button className={styles.close} type="button" onClick={close} aria-label={t('consent.close')}>×</button></div>
    {cleanup ? <><p role="status">{t('consent.cleanup')}</p><div className={styles.actions}><button type="button" onClick={()=>location.reload()}>{t('consent.reload')}</button><button type="button" onClick={()=>setShow(false)}>{t('consent.keepBrowsing')}</button></div></> : <>
      <p>{t('consent.disclosure',{services:optionalServices?t('consent.services',{names:optionalServices}):''})}</p>
      <div className={styles.actions}><button type="button" onClick={()=>decide(false)}>{t('consent.reject')}</button><button type="button" onClick={()=>decide(true)}>{t('consent.accept')}</button></div>
      <details><summary>{t('consent.cookiePolicy')} · {t('consent.privacyPolicy')}</summary><p className={styles.links}><a href="/cookie-policy">{t('consent.cookiePolicy')}</a><a href="/privacy-policy">{t('consent.privacyPolicy')}</a><span>{t('consent.revisit')}</span></p></details>
    </>}
  </aside>;
  return slot?createPortal(notice,slot):notice;
}

export function PrivacyPreferencesButton() {
  const t=useMessages(privacyMessages);
  return <button type="button" className="button secondary" onClick={()=>dispatchEvent(new Event('ugt-open-cookie-settings'))}>{t('consent.settings')}</button>;
}
