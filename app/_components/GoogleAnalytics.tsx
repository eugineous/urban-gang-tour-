'use client';

import { useEffect, useRef } from 'react';
import { useConsent } from './Ads';
import {usePathname} from 'next/navigation';
import {hasOptionalReportingConsent,syncOptionalConsentServices} from '@/lib/client/consent';

// Real Google Analytics (GA4). Same two-gate pattern as AdSenseLoader:
//   1. NEXT_PUBLIC_GA_MEASUREMENT_ID must be set (the owner's real
//      Measurement ID) - unset means nothing here does anything.
//   2. The visitor accepted cookies. This is a genuine third-party tracker,
//      so it must respect the same consent gate as AdSense, or the site's
//      cookie banner ("no third-party trackers" / disclose which ones)
//      stops being true. See CookieConsent.tsx.
const ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || '';

export function GoogleAnalytics() {
  const consent = useConsent();
  const injected = useRef(false);
  const pathname=usePathname();

  useEffect(() => {
    const allowed = consent && hasOptionalReportingConsent(pathname);
    syncOptionalConsentServices(pathname);
    if (!allowed) return;
    if (!ID || !consent || injected.current) return;
    if (document.getElementById('ugt-ga4')) { injected.current = true; return; }
    injected.current = true;

    const s = document.createElement('script');
    s.id = 'ugt-ga4';
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ID)}`;
    document.head.appendChild(s);

    const w = window as any;
    w.dataLayer = w.dataLayer || [];
    function gtag(...args: unknown[]) { w.dataLayer.push(args); }
    w.gtag = w.gtag || gtag;
    w.gtag('js', new Date());
    w.gtag('config', ID);
  }, [consent,pathname]);

  // Measure intent, never send the share URL, message or customer details.
  useEffect(()=>{
    if(!ID||!consent||!pathname?.startsWith('/news/'))return;
    const clicked=(event:MouseEvent)=>{
      if(event.defaultPrevented||location.pathname!==pathname||!hasOptionalReportingConsent())return;
      const target=event.target instanceof Element?event.target.closest('a,button'):null;
      if(!target||!document.querySelector('article.news-article'))return;
      if(target.closest('.share-actions')){
        window.gtag?.('event','story_share_click',{method:target.matches('a[href^="https://wa.me/"]')?'whatsapp':'share_control'});
      }else if(target.matches('a[href="/events"],a[href^="/events/"],a[href^="/events?"]')){
        window.gtag?.('event','story_to_events');
      }
    };
    document.addEventListener('click',clicked,true);
    return ()=>document.removeEventListener('click',clicked,true);
  },[consent,pathname]);

  return null;
}
