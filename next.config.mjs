import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';

// Provide simulated Cloudflare bindings during local development.
if(process.env.NODE_ENV==='development')initOpenNextCloudflareForDev();

// Explicit build-time release id; empty means the existing main build.
const publicDynamicRelease=process.env.NEXT_PUBLIC_UGT_PUBLIC_DYNAMIC_RENDERER_RELEASE||'';
if(publicDynamicRelease&&(!/^[a-f0-9]{20}$/.test(publicDynamicRelease)||['NEXT_PUBLIC_UGT_ABOUT_RENDERER_RELEASE','NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE','NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE','NEXT_PUBLIC_UGT_GALLERY_RENDERER_RELEASE','NEXT_PUBLIC_UGT_EVENTS_RENDERER_RELEASE','NEXT_PUBLIC_UGT_BOOKING_RENDERER_RELEASE'].some(k=>process.env[k])||process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true'))throw Error('invalid_public_dynamic_renderer_release');
const aboutRelease=process.env.NEXT_PUBLIC_UGT_ABOUT_RENDERER_RELEASE||'';
if(aboutRelease&&(!/^[a-f0-9]{20}$/.test(aboutRelease)||['NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE','NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE','NEXT_PUBLIC_UGT_GALLERY_RENDERER_RELEASE','NEXT_PUBLIC_UGT_EVENTS_RENDERER_RELEASE','NEXT_PUBLIC_UGT_BOOKING_RENDERER_RELEASE'].some(k=>process.env[k])||process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true'))throw Error('invalid_about_renderer_release');
const programmeRelease=process.env.NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE||'';
const homeRelease=process.env.NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE||'';
const galleryRelease=process.env.NEXT_PUBLIC_UGT_GALLERY_RENDERER_RELEASE||'';
if(galleryRelease&&(!/^[a-f0-9]{20}$/.test(galleryRelease)||homeRelease||programmeRelease||process.env.NEXT_PUBLIC_UGT_EVENTS_RENDERER_RELEASE||process.env.NEXT_PUBLIC_UGT_BOOKING_RENDERER_RELEASE||process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true'))throw Error('invalid_gallery_renderer_release');
const eventsRelease=process.env.NEXT_PUBLIC_UGT_EVENTS_RENDERER_RELEASE||'';
const bookingRelease=process.env.NEXT_PUBLIC_UGT_BOOKING_RENDERER_RELEASE||'';
if(eventsRelease&&(!/^[a-f0-9]{20}$/.test(eventsRelease)||bookingRelease||programmeRelease||homeRelease||process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true')) throw Error('invalid_events_renderer_release');
if(bookingRelease&&(!/^[a-f0-9]{20}$/.test(bookingRelease)||programmeRelease||homeRelease||
  process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true'))
  throw Error('invalid_booking_renderer_release');
if(homeRelease&&(!/^[a-f0-9]{20}$/.test(homeRelease)||programmeRelease||
  process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true'))
  throw Error('invalid_home_renderer_release');
if(programmeRelease&&(!/^[a-f0-9]{20}$/.test(programmeRelease)||
  process.env.UGT_SHOP_RENDERER==='true'||process.env.UGT_FRONT_RENDERER==='true'))
  throw Error('invalid_programme_renderer_release');
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  ...(publicDynamicRelease||aboutRelease||homeRelease||bookingRelease||eventsRelease||galleryRelease ? {
    assetPrefix: publicDynamicRelease?'/_ugt_public_dynamic_r'+publicDynamicRelease:aboutRelease?'/_ugt_about_r'+aboutRelease:galleryRelease?'/_ugt_gallery_r'+galleryRelease:eventsRelease?'/_ugt_events_r'+eventsRelease:bookingRelease?'/_ugt_book_r'+bookingRelease:'/_ugt_home_r'+homeRelease,
    experimental:{cpus:1},
    webpack(config){config.cache=false;return config},
  } : {}),
  ...(programmeRelease ? {assetPrefix: '/__ugt_r_'+programmeRelease} : {}),
  ...(process.env.UGT_SHOP_RENDERER === 'true' ? {assetPrefix: '/__ugt_shop'} : {}),
  ...(process.env.UGT_FRONT_RENDERER === 'true' ? {assetPrefix: '/__ugt_front'} : {}),
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  poweredByHeader: false,
  // Send complete metadata and page HTML in the initial document to every
  // visitor. A streamed Suspense placeholder needs JavaScript to become the
  // real page, which made otherwise server-rendered routes look blank.
  htmlLimitedBots: /.*/,
  // @react-pdf/renderer is no longer imported by any route (PDFs use jsPDF);
  // kept external until the dependency itself is removed from package.json.
  serverExternalPackages: ['@react-pdf/renderer'],
  // Owned media live in /assets and are copied into /public/assets at build time
  // by scripts/sync-assets.mjs so we never have to move 77MB of media in git.
  // 301s: friendly aliases + legacy URLs → canonical routes
  async redirects() {
    return [
      { source: '/home', destination: '/', permanent: true },
      { source: '/blog/:path*', destination: '/news/:path*', permanent: true },
      { source: '/urban-news', destination: '/news', permanent: true },
      { source: '/tickets', destination: '/events', permanent: true },
      { source: '/contact', destination: '/contact-us', permanent: true },
      { source: '/tour', destination: '/experience', permanent: true },
      // /the-gang was a second copy of About; its page file was removed in
      // Release 3. Both legacy aliases go straight to /about (no redirect chain).
      { source: '/gang', destination: '/about', permanent: true },
      { source: '/the-gang', destination: '/about', permanent: true },
      { source: '/merch', destination: '/shop', permanent: true },
      // The /shop/available page file (a redirect-only shim) was removed in Release 3.
      { source: '/shop/available', destination: '/shop', permanent: true },
      { source: '/v25-template', destination: '/', permanent: true },
      { source: '/v25-template.html', destination: '/', permanent: true },
    ];
  },
  // NOTE: the old preview-era rewrite that proxied missing /assets/* to the
  // live domain was removed: on production it proxied to ITSELF, so any
  // missing asset produced a 508 request loop instead of a clean 404.
  async headers() {
    // Security headers were entirely missing sitewide (checked 2026-07-14) —
    // this site takes real payments and has an admin login, so basic
    // clickjacking/XSS/MIME-sniffing hardening matters. CSP is scoped to what
    // the app actually loads client-side (checked against the real code, not
    // guessed): Google Sign-In script, Google Fonts and a YouTube embed. Optional
    // Paystack Inline only needs additional origins on checkout.
    // Keep advertising origins dormant until a valid publisher is configured.
    // The loader separately requires optional consent and an eligible page.
    const adsConfigured = /^ca-pub-\d{16}$/.test(process.env.NEXT_PUBLIC_ADSENSE_CLIENT || '');
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval' " : ""}https://accounts.google.com https://www.googletagmanager.com https://connect.facebook.net${adsConfigured ? ' https://pagead2.googlesyndication.com' : ''}`,
      // accounts.google.com is here too: the GIS button loads its own
      // stylesheet (https://accounts.google.com/gsi/style) separately from
      // the script - found live while testing the connect-src fix above.
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      // Google Identity Services makes its own credential/config fetches
      // directly from the client library (not just the script-src/frame-src
      // load) — Google's own CSP guidance requires connect-src to allow
      // accounts.google.com or the Sign-In button fails with a generic
      // "malformed request" error on Google's side. Missed in the original
      // evidence-gathering pass since a page-load check doesn't exercise it —
      // only an actual login attempt does.
      // GA4's gtag.js reports hits to google-analytics.com (and regional
      // subdomains like region1.google-analytics.com) plus analytics.google.com
      // - tested against a real config with NEXT_PUBLIC_GA_MEASUREMENT_ID set,
      // not guessed, learning from the connect-src gap Google Sign-In hit today.
      `connect-src 'self' https://connect.facebook.net https://www.facebook.com https://accounts.google.com https://*.google-analytics.com https://*.analytics.google.com https://urban-gang-tour-events.euginemicah.workers.dev${adsConfigured ? ' https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net' : ''}`,
      `frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://accounts.google.com${adsConfigured ? ' https://googleads.g.doubleclick.net https://tpc.googlesyndication.com' : ''}`,
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self'",
    ].join('; ');
    const inlineCheckoutCsp = csp.replace(/script-src [^;]+/, '$& https://js.paystack.co')
      .replace(/frame-src [^;]+/, '$& https://checkout.paystack.com https://standard.paystack.co')
      .replace(/connect-src [^;]+/, '$& https://api.paystack.co https://checkout.paystack.com https://standard.paystack.co');
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          // Stage HSTS for one day; do not preload or affect subdomains until
          // every hostname and rollback path has been independently verified.
          ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=86400' }] : []),
        ],
      },
      ...['/admin/:path*', '/account/:path*', '/organizer/:path*', '/api/admin/:path*', '/api/account/:path*', '/api/auth/:path*', '/api/organizer/:path*', '/api/orders/:path*', '/api/bookings/:path*', '/api/checkout/:path*', '/api/receipts/:path*', '/api/tickets/:path*', '/api/internal/:path*'].map(source => ({
        source,
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Cloudflare-CDN-Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      })),
      ...(process.env.NEXT_PUBLIC_PAYSTACK_INLINE==='true'?[{source:'/checkout',headers:[{key:'Content-Security-Policy',value:inlineCheckoutCsp}]}]:[]),
      { source: '/search', headers: [{key:'Referrer-Policy',value:'no-referrer'}] },
      { source: '/admin/gate', headers: [{key:'Permissions-Policy',value:'camera=(self), microphone=(), geolocation=()'}] },
      { source: '/verify/:path*', headers: [{key:'Cache-Control',value:'private, no-store'},{key:'Referrer-Policy',value:'no-referrer'}] },
      { source: '/receipt/:path*', headers: [{key:'Cache-Control',value:'private, no-store'},{key:'Cloudflare-CDN-Cache-Control',value:'no-store'},{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex, nofollow'}] },
      { source: '/tickets/:path*', headers: [{key:'Cache-Control',value:'private, no-store'},{key:'Cloudflare-CDN-Cache-Control',value:'no-store'},{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex, nofollow'}] },
      { source: '/t/:path*', headers: [{key:'Cache-Control',value:'private, no-store'},{key:'Cloudflare-CDN-Cache-Control',value:'no-store'},{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex, nofollow'}] },
      { source: '/my-tickets/:path*', headers: [{key:'Cache-Control',value:'private, no-store'},{key:'Cloudflare-CDN-Cache-Control',value:'no-store'},{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex, nofollow'}] },
      // Unhashed release files: never cached by a browser or the edge, so a
      // deploy reaches installed apps on their next check (worker-runtime.mjs
      // enforces the same on Cloudflare; this covers `next start`).
      ...['/sw.js', '/manifest.json', '/release-client.js'].map(source => ({
        source,
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Cloudflare-CDN-Cache-Control', value: 'no-store' },
        ],
      })),
      {
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;
