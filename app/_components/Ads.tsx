'use client';
import {MessageText} from '@/ui/i18n/MessageText';
import {shellMessages} from '@/ui/i18n/catalogues/shell';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {usePathname} from 'next/navigation';
import {hasOptionalConsent, CONSENT_EVENT} from '@/lib/client/consent';
import {campaignsAllowedOn} from '@/lib/marketing-campaigns';
import {AD_FILL_LABELS, AD_FORMATS, EMPTY_AD_INVENTORY, adsAllowedOn, pickAdFill, type AdFill, type AdFormat, type AdInventory} from '@/lib/shared/ad-placement';
import styles from './Ads.module.css';

// Google AdSense, consent-gated and fully dormant until configured.
//
// Two gates must BOTH be true before any Google ad script loads:
//   1. NEXT_PUBLIC_ADSENSE_CLIENT is set (the ca-pub-XXXX publisher id, which
//      only exists after the owner creates and is approved for an AdSense
//      account). Unset = nothing here does anything.
//   2. The visitor accepted cookies (localStorage 'ugt-consent' === 'yes').
//      This keeps the site's "no third-party trackers unless you consent"
//      promise honest. Legal compliance also requires operational review.
//
// The loader also drives AdSense Auto Ads, so Google can place ads across the
// eligible public pages without manual slot markup on each page.
//
// Release 6 slots (InArticleAd, InFeedAd, LeaderboardAd, SidebarAd,
// MobileAnchorAd) decide what they show during server rendering, so nothing
// appears or collapses after paint:
//   - AdSense configured with a slot id: the slot reserves its full height
//     before load and shows a real house promotion until Google fills it.
//   - AdSense dormant: the slot shows a real house promotion or a real
//     'Sponsored' campaign at its final size, or renders nothing at all.
// No slot ever renders on checkout, pay, tickets, my-tickets, organizer or
// admin routes (adsAllowedOn).

const CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT || '';

function hasConsent(): boolean {
  try {
    return hasOptionalConsent();
  } catch {
    return false;
  }
}

// Reactively track cookie consent: reads it on mount, and re-checks when the
// consent banner dispatches CONSENT_EVENT, so ads (and any other consent-
// gated script, e.g. GoogleAnalytics.tsx) switch on the instant a visitor
// clicks Accept without needing a page reload.
export function useConsent(): boolean {
  return useConsentState().consent;
}

/**
 * Consent plus whether it has been read yet. `known` is false during server
 * rendering and the first client render, so callers can keep a reserved frame
 * until the real answer is in, then collapse it if consent stays false.
 */
export function useConsentState(): { consent: boolean; known: boolean } {
  const [consent, setConsent] = useState(false);
  const [known, setKnown] = useState(false);
  useEffect(() => {
    const sync = () => { setConsent(hasConsent()); setKnown(true); };
    sync();
    window.addEventListener(CONSENT_EVENT, sync);
    window.addEventListener('storage', sync); // consent changed in another tab
    return () => {
      window.removeEventListener(CONSENT_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return { consent, known };
}

/**
 * Units AdSense Auto Ads placed outside the React tree: in-page auto units,
 * anchor overlays and vignettes (full-screen interstitials). Removed when the
 * reader moves client-side onto an ad-free route, where pausing new requests
 * alone would leave an already-placed overlay on the page.
 */
export const AUTO_PLACED_AD_SELECTOR = '.google-auto-placed, ins.adsbygoogle[data-anchor-status], ins.adsbygoogle[data-anchor-shown], ins.adsbygoogle[data-vignette-loaded], iframe[id^="google_ads_iframe"][data-vignette-loaded]';
export function removeAutoPlacedAds(root: ParentNode = document): number {
  let removed = 0;
  try {
    root.querySelectorAll(AUTO_PLACED_AD_SELECTOR).forEach(element => { element.remove(); removed++; });
  } catch { /* nothing to clean up */ }
  return removed;
}

// Site-wide loader: injects the AdSense script exactly once, only when both
// gates pass. Mount this once in the root layout.
export function AdSenseLoader() {
  const consent = useConsent();
  const injected = useRef(false);
  const pathname=usePathname();

  useEffect(() => {
    if (!CLIENT) return;
    const allowed=consent&&typeof pathname==='string'&&campaignsAllowedOn(pathname)&&adsAllowedOn(pathname);
    const target=window as unknown as {adsbygoogle?: unknown[]&{pauseAdRequests?:number}};
    const queue=target.adsbygoogle||(target.adsbygoogle=[]);
    queue.pauseAdRequests = allowed ? 0 : 1;
    // Ad-free routes (checkout, pay, tickets, my-tickets, organizer, admin) are
    // also reachable by client-side navigation from a page Auto Ads already
    // filled: pausing stops new requests, and this removes what was placed.
    // Owner step: also list these paths under AdSense Auto ads 'Excluded pages'.
    if (!allowed) removeAutoPlacedAds();
    if (!allowed || injected.current) return;
    if (document.getElementById('ugt-adsense')) { injected.current = true; return; }
    injected.current = true;
    const s = document.createElement('script');
    s.id = 'ugt-adsense';
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(CLIENT)}`;
    document.head.appendChild(s);
  }, [consent,pathname]);

  return null;
}

// A single responsive ad unit. Renders nothing unless AdSense is configured,
// consent is given, AND a slot id is supplied (create ad units in the AdSense
// dashboard, then set their slot ids in env - see the slot props below). Safe
// to place anywhere in React-owned pages; it simply stays invisible until the
// account is live.
export function AdSlot({ slot, label = true, style }: { slot?: string; label?: boolean; style?: React.CSSProperties }) {
  const consent = useConsent();
  const pathname=usePathname();
  const allowed=consent&&typeof pathname==='string'&&campaignsAllowedOn(pathname)&&adsAllowedOn(pathname);
  const ref = useRef<HTMLModElement>(null);
  const pushed = useRef(false);

  useEffect(() => {
    if (!CLIENT || !slot || !allowed || pushed.current) return;
    try {
      // AdSense reads the <ins> we rendered and fills it.
      // @ts-expect-error adsbygoogle is injected by the loader script
      (window.adsbygoogle = window.adsbygoogle || []).push({});
      pushed.current = true;
    } catch { /* loader not ready yet; a later render will retry */ }
  }, [allowed, slot]);

  if (!CLIENT || !slot || !allowed) return null;

  return (
    <div style={{ margin: '24px 0', textAlign: 'center', ...style }}>
      {label && (
        <div className={styles.legacyLabel}>
          <MessageText catalogue={shellMessages} message="advertising.label"/>
        </div>
      )}
      <ins
        ref={ref}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}

// Convenience slots reading their ids from env, so placements across the app
// stay dormant until each unit is created in the AdSense dashboard and its id
// is included in the Cloudflare build. Missing env id = the slot renders nothing.
export function ArticleAd() {
  return <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE} />;
}
export function FeedAd() {
  return <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_FEED} />;
}

// ---- Release 6: reserved, server-decided slots ---------------------------

const AdInventoryContext = createContext<AdInventory>(EMPTY_AD_INVENTORY);

/**
 * Supplies server-loaded fills (live campaigns, upcoming events) to the slots
 * below it. Pass the result of loadAdInventory(path) from lib/server/ad-inventory.
 * Without a provider, slots use the static house promotions only.
 */
export function AdInventoryProvider({ inventory, children }: { inventory: AdInventory | null | undefined; children: ReactNode }) {
  return <AdInventoryContext.Provider value={inventory || EMPTY_AD_INVENTORY}>{children}</AdInventoryContext.Provider>;
}

/** A real house promotion or 'Sponsored' campaign, as one link with a 44px CTA. */
export function AdFillCard({ fill, layout = 'stack' }: { fill: AdFill; layout?: 'stack' | 'row' }) {
  return <a className={styles.card} data-layout={layout} data-has-image={fill.image ? true : undefined} href={fill.href} data-ad-fill-id={fill.id} lang="en-KE">
    {fill.image && <img className={styles.image} src={fill.image} alt="" width={300} height={169} loading="lazy" decoding="async"/>}
    <span className={styles.copy}>
      <strong className={styles.headline}>{fill.headline}</strong>
      {fill.description && <span className={styles.description}>{fill.description}</span>}
      <span className={styles.cta}>{fill.ctaLabel}<span aria-hidden="true"> →</span></span>
    </span>
  </a>;
}

function FillLabel({ kind }: { kind: AdFill['kind'] }) {
  return <p className={styles.label} data-ad-label={kind}>{AD_FILL_LABELS[kind]}</p>;
}

/** One AdSense unit at a fixed size inside an already-reserved frame. */
function AdSenseUnit({ slot, format }: { slot: string; format: AdFormat }) {
  const pushed = useRef(false);
  useEffect(() => {
    if (pushed.current) return;
    try {
      const target = window as unknown as { adsbygoogle?: unknown[] };
      (target.adsbygoogle = target.adsbygoogle || []).push({});
      pushed.current = true;
    } catch { /* the loader is not ready; AdSense also scans on load */ }
  }, [slot]);
  const size = AD_FORMATS[format];
  return <ins className={`adsbygoogle ${styles.unit}`} style={{ display: 'inline-block', width: size.width, height: size.height }} data-ad-client={CLIENT} data-ad-slot={slot}/>;
}

/**
 * The shared frame. `slot` is the AdSense unit id for this format (or empty).
 * When AdSense is configured the frame reserves its full height on the server;
 * the house fill sits on top of the unit until Google marks it filled.
 */
function ReservedSlot({ format, slot, fill }: { format: Exclude<AdFormat, 'anchor'>; slot: string; fill: AdFill | null }) {
  const { consent, known } = useConsentState();
  const pathname = usePathname();
  const adsense = Boolean(CLIENT && slot);
  if (!adsAllowedOn(pathname) || (!adsense && !fill)) return null;
  // With no house or sponsored fill, the frame only ever shows a Google unit:
  // keep its height reserved until consent is read, then collapse it for a
  // reader who has not consented rather than leave an empty grey box.
  if (!fill && known && !consent) return null;
  const live = adsense && consent;
  // The accessible name follows what is on screen: the fill's own label for a
  // promotion, 'Advertisement' for a Google-only unit. While both are present
  // (the promotion covers the unit until Google marks it filled) the frame
  // takes no name of its own and the visible labels inside are read instead.
  const name = fill && live ? undefined : fill ? AD_FILL_LABELS[fill.kind] : 'Advertisement';
  return <aside className={styles.slot} data-ad-format={format} data-reserved={adsense || undefined} data-ad-fill={fill?.kind ?? 'adsense'} aria-label={name}>
    <div className={styles.stage}>
      {live && <p className={styles.label} data-ad-label="adsense"><MessageText catalogue={shellMessages} message="advertising.label"/></p>}
      {live && <AdSenseUnit slot={slot} format={format}/>}
      {fill && <FillLabel kind={fill.kind}/>}
      {fill && <div className={styles.fill}><AdFillCard fill={fill} layout={format === 'leaderboard' ? 'row' : 'stack'}/></div>}
    </div>
  </aside>;
}

function useFill(slotIndex: number) {
  const inventory = useContext(AdInventoryContext);
  const pathname = usePathname();
  return pickAdFill(slotIndex, inventory, pathname);
}

/**
 * In-article slot n (0-based). Place it straight after body[index] for each
 * index planInArticleAds() returns. 300x250 with min-height calc(250px + 36px)
 * when AdSense is configured; otherwise a real promotion at its final size.
 */
export function InArticleAd({ slotIndex }: { slotIndex: number }) {
  const fill = useFill(slotIndex);
  return <ReservedSlot format="inArticle" slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE || ''} fill={fill}/>;
}

/** In-feed slot for news and event lists; same rules as InArticleAd. */
export function InFeedAd({ slotIndex = 0 }: { slotIndex?: number }) {
  const fill = useFill(slotIndex);
  return <ReservedSlot format="feed" slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_FEED || ''} fill={fill}/>;
}

/** 728x90, desktop only (hidden below 1024px). Dormant until its AdSense slot id is set. */
export function LeaderboardAd({ slotIndex = 0 }: { slotIndex?: number }) {
  const fill = useFill(slotIndex);
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT_LEADERBOARD || '';
  if (!CLIENT || !slot) return null;
  return <ReservedSlot format="leaderboard" slot={slot} fill={fill}/>;
}

/** 300x600, sticky at top 144px, desktop only. Dormant until its AdSense slot id is set. */
export function SidebarAd({ slotIndex = 0 }: { slotIndex?: number }) {
  const fill = useFill(slotIndex);
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT_SIDEBAR || '';
  if (!CLIENT || !slot) return null;
  return <ReservedSlot format="sidebar" slot={slot} fill={fill}/>;
}

const ANCHOR_DISMISSED = 'ugt-ad-anchor-dismissed';

/**
 * Mobile anchor: fixed to the bottom, at most 60px tall, dismissible for the
 * session. AdSense only (no house anchors), so it is fixed-position and cannot
 * shift the page. Hidden at 768px and wider.
 */
export function MobileAnchorAd() {
  const consent = useConsent();
  const pathname = usePathname();
  const [state, setState] = useState<'pending' | 'open' | 'closed'>('pending');
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT_ANCHOR || '';
  useEffect(() => {
    let closed = false;
    try { closed = sessionStorage.getItem(ANCHOR_DISMISSED) === '1'; } catch { /* storage blocked: show once */ }
    const frame = requestAnimationFrame(() => setState(closed ? 'closed' : 'open'));
    return () => cancelAnimationFrame(frame);
  }, []);
  if (!CLIENT || !slot || !consent || state !== 'open' || !adsAllowedOn(pathname)) return null;
  function dismiss() {
    try { sessionStorage.setItem(ANCHOR_DISMISSED, '1'); } catch { /* still closes for this view */ }
    setState('closed');
  }
  return <aside className={styles.anchor} data-ad-format="anchor" aria-label="Advertisement">
    <p className={styles.anchorLabel}><MessageText catalogue={shellMessages} message="advertising.label"/></p>
    <AdSenseUnit slot={slot} format="anchor"/>
    <button className={styles.anchorClose} type="button" onClick={dismiss} aria-label="Close advertisement">×</button>
  </aside>;
}
