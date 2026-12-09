import {LanguageProvider} from '@/ui/i18n/LanguageProvider';
import {MessageText} from '@/ui/i18n/MessageText';
import {shellMessages} from '@/ui/i18n/catalogues/shell';
import {PerformanceVitals} from './_components/PerformanceVitals';
import ReferralCapture from '@/ui/components/ReferralCapture';
import {MEDIA_LIFECYCLE_BOOTSTRAP} from '@/lib/client/media-lifecycle';

import {VIEWPORT_BOOTSTRAP} from '@/lib/client/viewport-bootstrap';
import {DISPLAY_PREFERENCES_BOOTSTRAP} from '@/lib/client/display-preferences';
import {PAGE_ENTRY_BOOTSTRAP} from '@/lib/client/page-entry-scroll';
import type { Metadata, Viewport } from 'next';
import './tokens.css';
import './globals.css';
import './design.css';
import './modern.css';
import './refinements.css';
import './mobile-experience.css';
import './reconstruction.css';
import './android-mobile.css';
import './concise-media.css';
import './international.css';
import './responsive-continuation.css';
import './premium-implementation.css';
import './navigation.css';
import './brand-palette.css';
import './mobile-app.css';
import './interaction-foundations.css';
import { AppShell } from './_components/AppShell';
import BreakingNews from './_components/BreakingNews';
import { SITE } from '@/lib/site';
import { JsonLd } from './_components/JsonLd';
import { CookieConsent } from './_components/CookieConsent';
import { AdSenseLoader } from './_components/Ads';
import { GoogleAnalytics } from './_components/GoogleAnalytics';
import { InstallableApp } from './_components/InstallableApp';
import { ORG, WEBSITE } from './_lib/jsonld';
import { SITE_ROBOTS_CONTENT } from './_lib/seo';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {requestTime} from '@/lib/server/request-time';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.domain),
  // Dual positioning: Urban News (the newsroom) and Urban Gang Tour events.
  // Only a fallback - every route still sets its own unique title.
  title: {
    default: 'Urban Gang Tour — Urban News & Live Events in Kenya',
    template: '%s',
  },
  description:
    'Urban News covers entertainment, music and culture across Kenya, East Africa and the world. Urban Gang Tour runs school, campus and live events - find an event, get tickets or book us.',
  applicationName: SITE.name,
  manifest: '/manifest.json',
  icons: {
    // Real multi-size .ico first (the PNG served at this path before was
    // mislabeled, which is why the site's icon never appeared in Google
    // search results the way Instagram/YouTube's do). Google's own guidance
    // wants a square icon sized a multiple of 48px - 48/96/144 cover that.
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icon-96.png', sizes: '96x96', type: 'image/png' },
      { url: '/icon-144.png', sizes: '144x144', type: 'image/png' },
    ],
    apple: '/icon-192.png',
  },
  other: { 'apple-mobile-web-app-capable': 'yes' },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Urban Gang',
  },
  openGraph: {
    type: 'website',
    siteName: SITE.name,
    images: [{ url: SITE.defaultOg }],
    locale: 'en_KE',
  },
  twitter: { card: 'summary_large_image', images: [SITE.defaultOg] },
};

export const viewport: Viewport = {
  // Single brand primary, same value as --primary in app/tokens.css.
  themeColor: '#c60073',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // The shared header must not wait for the ticket-capacity database. Pages
  // still server-render their own authoritative data; optional lower-page
  // event placements use their existing fresh public-feed request instead.
  const initialNow=requestTime();
  const newsMode=urbanNewsEnabled();
  return (
    <html lang="en-KE" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{__html:PAGE_ENTRY_BOOTSTRAP}}/><script dangerouslySetInnerHTML={{__html:DISPLAY_PREFERENCES_BOOTSTRAP}}/><script dangerouslySetInnerHTML={{__html:MEDIA_LIFECYCLE_BOOTSTRAP}}/><script dangerouslySetInnerHTML={{__html:VIEWPORT_BOOTSTRAP}}/>
        {/* Meta app binding — enables FB share insights + Graph API attribution */}
        <meta property="fb:app_id" content="1338478978482580" />
        {/* Large image previews in Google Discover and Top Stories, on every
            page. A raw tag rather than metadata.robots, which any page's own
            robots field would replace; Google combines it with a page's
            stricter noindex tag where one exists. */}
        <meta name="robots" content={SITE_ROBOTS_CONTENT} />
        <link href="/fonts/inter.woff2" rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Display face for h1/h2 and the home hero (app/tokens.css). */}
        <link href="/assets/fonts/display/cabinet-grotesk-500-v1.woff2" rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link href="/assets/fonts/display/cabinet-grotesk-700-v1.woff2" rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" />
        {/* Device id for rate limiting (lib/server/ratelimit.ts).
            Set here in the browser rather than in middleware on purpose: a
            middleware Set-Cookie lands on the page response, and a response
            carrying Set-Cookie is not edge-cacheable - it would have cost us
            HTML caching sitewide to gain a cookie.
            This is a bucket key, not a credential. A client can rotate it to
            get a fresh per-device budget, which is why the per-network
            backstop in ratelimit.ts still applies underneath it. What it buys
            is the thing IP alone cannot do: telling 1000 people on one venue
            wifi apart from one script hammering the order endpoint. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(!/(?:^|;\\s*)ugt_did=/.test(document.cookie)){var a=new Uint8Array(16);crypto.getRandomValues(a);var s='';for(var i=0;i<16;i++)s+=('0'+a[i].toString(16)).slice(-2);document.cookie='ugt_did='+s+';path=/;max-age=31536000;samesite=lax'+(location.protocol==='https:'?';secure':'');}}catch(e){}})();`,
          }}
        />
        {/* Edge-resizer fallback, installed before any image starts loading.
            Images are served through /cdn-cgi/image/ (see lib/img.ts), which
            makes Cloudflare's resizer a single point of failure for every
            picture on the site - and it does not exist at all on localhost.
            This capture-phase listener swaps a failed resized URL back to the
            original path recorded in data-ugt-src, so the worst case is the
            site looking the way it did before, not a page with no images.
            Inline and in <head><script dangerouslySetInnerHTML={{__html:MEDIA_LIFECYCLE_BOOTSTRAP}}/> deliberately: React mounts too late to catch
            errors from the server-rendered shell. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `document.addEventListener('error',function(e){var t=e.target;if(!t||t.tagName!=='IMG')return;var o=t.getAttribute('data-ugt-src');if(!o||t.getAttribute('data-ugt-fellback'))return;t.setAttribute('data-ugt-fellback','1');t.removeAttribute('srcset');t.removeAttribute('sizes');t.setAttribute('src',o);},true);`,
          }}
        />
      </head>
      <body>
        <LanguageProvider>
        {/* Skip-to-content link — first focusable element on every page.
            Uses CSS :focus-within to stay visually hidden until focused,
            implemented via a className toggled by globals.css so no client
            JS is needed here (layout is a Server Component). */}
        <a
          href="#main-content"
          className="skip-to-content"
        >
          <MessageText catalogue={shellMessages} message="skip.main"/>
        </a>
        {/* Site-wide structured data on every page */}
        <JsonLd data={[ORG, WEBSITE]} />
        <AppShell initialNow={initialNow} newsMode={newsMode} breaking={newsMode?<BreakingNews/>:null}>{children}</AppShell>
        <InstallableApp />
        {/* error beacon: surfaces real visitor errors (iOS Safari especially,
            where we can't attach a debugger) in the server logs */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var n=0,P=/^\\/(api|admin|organizer|account|search|my-tickets|cart|checkout|pay|receipt|receipts|tickets|t|verify|orders|book\\/status)(\\/|$)/,K=/\\b(TKT|ORD)-[A-Z0-9-]+/gi;function rp(p){var m=String(p||'').match(P);return m?'/'+m[1]+(m[2]?'/[redacted]':''):String(p||'')}function ru(s){if(!s)return '';try{var u=new URL(String(s),location.href);return u.origin+rp(u.pathname)}catch(e){return ''}}function send(m,s,l){if(n++>4)return;try{var b=JSON.stringify({msg:String(m).replace(/https?:\\/\\/[^\\s'"<>()]+/g,function(x){return ru(x)||'[url]'}).replace(K,'$1-[redacted]').slice(0,500),src:ru(s).slice(0,200),line:l||0,page:rp(location.pathname),ua:navigator.userAgent});navigator.sendBeacon?navigator.sendBeacon('/api/client-error',b):fetch('/api/client-error',{method:'POST',body:b,keepalive:true});}catch(e){}}window.addEventListener('error',function(e){send(e.message,e.filename,e.lineno);});window.addEventListener('unhandledrejection',function(e){send('unhandledrejection: '+(e.reason&&e.reason.message||e.reason),'',0);});})();`,
          }}
        />
        <ReferralCapture/><PerformanceVitals/><CookieConsent />
        {/* AdSense: dormant until NEXT_PUBLIC_ADSENSE_CLIENT is set, and even
            then loads only after a visitor accepts cookies. Drives Auto Ads
            site-wide. */}
        <AdSenseLoader />
        {/* Google Analytics: same dormant-until-configured, consent-gated
            pattern as AdSense above. */}
        <GoogleAnalytics />
        </LanguageProvider>
      </body>
    </html>
  );
}
