# UGT build spec · 3 December 2026

Generated from the research in research-2026-12-03.json (MOOKH, Little, Nixtio, news-station, growth/SEO, codebase map).

## Release 2: Newsroom — three editions, red breaking banner, full-length bylined stories

Turn Urban News from a 15-market brief feed into a station-style newsroom with exactly three editions (Kenya, East Africa, Global entertainment), one CMS-driven red BREAKING banner, only full-length stories in public lists, and every published story carrying a real host byline (Eugine Micah or Lucy Ogunde) that links to a journalist author page with Person schema.

- **Collapse the 15 NEWS_MARKETS into three editions. Add `NEWS_EDITIONS = ['ke','ea','global']` with a map from story.newsCountry to an edition: KE -> ke; UG, TZ, RW, SO (plus BI, SS, ET if they appear) -> ea; everything else -> global. A story may belong to more than one edition (an EA story also shows in Global, and a KE story also shows in EA when tagged regional). Keep NEWS_MARKETS only as an internal source attribute. Update the archive parser so ?country is replaced by the path editions /news (Kenya, the default), /news/east-africa and /news/global. Old ?country=UG|TZ|... URLs 308-redirect to /news/east-africa, and the other markets redirect to /news/global.**
  - Files: `lib/shared/news-preferences.ts`, `lib/shared/news-archive.ts`, `app/_lib/news-desk.ts`, `app/news/page.tsx`, `app/news/east-africa/page.tsx (new)`, `app/news/global/page.tsx (new)`, `__tests__/news-archive.test.ts`, `__tests__/news-edition-route.test.ts`
  - Done when: Vitest: editionFor('UG') === 'ea', editionFor('US') === 'global', editionFor('KE') === 'ke'. GET /news?country=TZ returns 308 to /news/east-africa. GET /news/global returns 200 with a unique <title> ('Urban News | Global entertainment') and a self-canonical. Each edition page sets hreflang alternates. No route still renders a 15-item country dropdown.
- **Replace the NewsDisclosure country dropdown with a segmented edition control in the masthead utility row. It shows three real <a href> links (KENYA | EAST AFRICA | GLOBAL), each 32px tall (44px hit area through padding) with radius 999px. The active segment is filled ink (#0a0a0a) with white text; inactive segments are transparent with ink at 60%. Labels are 12px Inter 600, uppercase, tracking 0.08em, prefixed by a screen-reader-only 'Switch edition between'. Persist the last choice in the existing news-preferences cookie (use-news-preferences), but never redirect automatically away from the URL the reader requested. Mirror the control in the mobile menu dialog.**
  - Files: `app/_components/UrbanNewsFrontPage.tsx`, `app/_components/UrbanNewsFrontPage.module.css`, `app/_components/NewsEdition.tsx`, `lib/client/use-news-preferences.ts`, `ui/components/NewsPreferences.tsx`, `app/_components/AppShell.tsx`, `__tests__/news-preferences-browser.test.ts`
  - Done when: On /news/east-africa the EAST AFRICA segment has aria-current='page'. Every segment is an <a> with an href (it works with JS disabled). Each target is at least 44x44px at a 375px width. Axe reports no contrast failures on the control.
- **Build one CMS-driven breaking flag in place of the headline-prefix heuristic. Store {id, headline, url, edition[], startsAt, expiresAt (default +4h), active} in the news store, with a Breaking toggle and an expiry picker on the admin desk. Render a 44px bar directly under the sticky light header (the header stays light, per the owner decision). The bar is an ink #0a0a0a slab holding a red pill: bg #DB0000, white 12px bold uppercase text, letter-spacing 1.5px, radius 4px, padding 4px 8px. The pill contains an 8px white dot that pulses over 1.7s (opacity 1 to .28 to 1, scale 1 to .92), and the pulse is static under prefers-reduced-motion. Next to it sits the headline: one line, white, 15px/600, ellipsis on mobile, the whole bar is a link. A 44px dismiss X stores the dismissed id in localStorage (wrapped in try/catch), so the bar returns only when a new id is published. The bar shows only for the reader's current edition, or for all editions when edition includes 'global'. Keep NewsHeadlines rotation as the secondary ticker: at most 5 items, a pause button, focusable, and no marquee under reduced motion. Add LIVE (red pill plus dot) and EXCLUSIVE (red text, no pill) label tokens. Red #DB0000 is never used for categories.**
  - Files: `app/_components/NewsHeadlines.tsx`, `app/_components/AppShell.tsx`, `app/navigation.css`, `lib/server/urban-news-store.ts`, `lib/shared/urban-news.ts`, `app/admin/UrbanNewsDesk.tsx`, `app/api/admin/urban-news/route.ts`, `__tests__/news-headlines.test.ts`
  - Done when: Vitest: a story whose headline merely starts with 'Breaking:' and has no active flag does NOT render the banner. An active flag renders it on every public page except /checkout, /pay and /admin. The flag disappears after expiresAt with no deploy. Clicking X hides it across reloads until a new id is set. With prefers-reduced-motion emulated, the dot has animation-name 'none'. The banner adds 0 CLS: its height is reserved server-side when a flag is active.
- **Show only full-length stories in public lists. Define isFullLength(story): body of at least 600 words AND at least 5 paragraphs AND a real cover image (realNewsImage) AND a verified byline (see the next task) AND newsVerification === 'confirmed'. Publisher briefs and stubs are dropped from /news, the edition rivers, HomeNews, NewsPreviewStrip, Trending, ReadNextStories, NewsContinuation, feed.xml, news-sitemap.xml and sitemap.ts. Existing /news/brief/[day]/[id] URLs return 410 if never promoted, or 301 to the promoted full story. Add 'X min read' (words / 230) to the meta row.**
  - Files: `app/_lib/news-desk.ts`, `lib/shared/urban-news-editing.ts`, `lib/server/urban-news-briefs.ts`, `app/news/brief/[day]/[id]/page.tsx`, `app/_components/HomeNews.tsx`, `app/_components/ReadNextStories.tsx`, `app/_components/NewsContinuation.tsx`, `lib/shared/news-ranking.ts`, `app/feed.xml/route.ts`, `app/news-sitemap.xml/route.ts`, `app/sitemap.ts`, `__tests__/newsroom-public-feed.test.ts`
  - Done when: Vitest fixture with one 250-word brief and one 900-word bylined story: every public list, the feed and both sitemaps contain only the 900-word story. GET on an unpromoted brief URL returns 410. scripts/dev-news.mjs prints 0 non-full stories in the public index.
- **Make every story bylined by Eugine Micah or Lucy Ogunde. Add post.authorSlug, constrained to 'eugine-micah' | 'lucy-ogunde', and require it to publish: the admin desk blocks Publish until a host is chosen AND that host has ticked 'I reviewed and approve this story'. Store reviewer and timestamp. Remove the 'Urban Gang Tour Newsroom' fallback. The byline row shows a 32px circular avatar, 'By <Name>' linking to /author/<slug>, the role 'Host, Urban News', the relative time under 24h or else '2 Dec 2026, 16:30 EAT', and 'Updated <time>' only when dateModified is more than 30 minutes after datePublished. Clicking a '+' toggle expands an inline mini-card with the bio line, 3 latest stories and social links. If AI assisted, add a visible disclosure line ('Drafted with AI assistance, reviewed and edited by <Name>').**
  - Files: `app/_lib/blog.ts`, `app/news/[slug]/page.tsx`, `app/_components/UrbanNews.tsx`, `app/_components/StoryReading.module.css`, `app/admin/UrbanNewsDesk.tsx`, `lib/shared/urban-news.ts`, `lib/server/urban-news-policy.ts`, `__tests__/urban-news-admin.test.ts`
  - Done when: Vitest: publishing a story with authorSlug unset, or without the host approval, returns 422 'byline_required'. Rendered story HTML contains <time datetime='...+03:00'>. articleJsonLd emits author as [{'@type':'Person', name:'Eugine Micah', url:'https://urbangangtour.co.ke/author/eugine-micah'}] (name only, never 'By ...'). No public story renders the string 'Newsroom' as an author.
- **Turn /author/eugine-micah and /author/lucy-ogunde into journalist pages while keeping the host booking CTA. Add a 200px (100px mobile) circular photo, name 24px bold, role, bio, an 'Experience' block, socials and a paginated 'Latest stories' list (12 per page) filtered by authorSlug. Emit ProfilePage + Person JSON-LD (jobTitle, worksFor Organization 'Urban News', image, sameAs). Add a 'Book <name>' button below the story list.**
  - Files: `app/author/eugine-micah/page.tsx`, `app/author/lucy-ogunde/page.tsx`, `ui/components/PresenterProfiles.tsx`, `ui/lib/presenter-biography.ts`, `ui/components/PortfolioProfiles.module.css`, `app/_lib/jsonld.ts`, `app/_lib/seo.ts`
  - Done when: Google Rich Results Test (or a Vitest JSON-LD snapshot) shows a valid ProfilePage with a Person mainEntity whose sameAs holds at least 2 URLs. The page lists the author's stories newest first with real <a href> links. The canonical is the /author/<slug> URL.
- **Apply the full-length story anatomy. Order: edition and category kicker (brand colour, 12px uppercase), H1, standfirst, byline row, 16:9 hero (radius 20px) with caption, ShareBar, and a body at 68ch measure (Inter 400 1.125rem/1.6, 24px block gap, H2 24px, H3 21px with 48px top margin). Insert one 'Read also' card after paragraph 4 and a second at about 70% of the body. Ads must not sit directly above or below a Read-also card. The end of the story has tags, NewsSourcePanel (sources, corrections), a 3-card Related grid, and an end-of-story opt-in card for the WhatsApp channel and push alerts (a card, not a modal).**
  - Files: `app/news/[slug]/page.tsx`, `app/_components/ArticleText.tsx`, `app/_components/StoryReading.module.css`, `app/_components/ReadNextStories.tsx`, `lib/shared/news-read-next.ts`, `__tests__/news-read-next.test.ts`
  - Done when: A 1,200-word fixture story renders exactly 2 'Read also' cards, the first after paragraph 4. No .c-adv-like ad element is adjacent to a Read-also element. Body max-width computes to at most 68ch at 1440px. Lighthouse mobile CLS on the story page is under 0.1.

Owner inputs:
- Approval that every published story must carry Eugine Micah or Lucy Ogunde as byline only after that host personally reviews it (the current blog.ts:119 says no verified per-article author exists). Confirm the wording of the AI-assistance disclosure line.
- Confirm the country-to-edition mapping: which countries count as East Africa (KE separate; UG, TZ, RW, BI, SS, SO, ET?) and whether KE regional stories also appear in EA.
- Author assets: high-resolution square portraits of Eugine and Lucy (at least 800x800), a one-line role for each, a 100 to 150 word journalist bio, journalism and TV experience, and social profile URLs for sameAs.
- WhatsApp Channel URL for the end-of-story opt-in card.
- Decide the default breaking-banner expiry (suggested 4h) and who may set the Breaking flag (admin roles).
- Approval to return 410 for unpromoted brief URLs (this removes them from search).

## Release 3: Look & feel — MOOKH + Nixtio header, heroes, type, 16:9 rounded imagery, motion

Consolidate the 15 overlapping global CSS files into one token layer and apply a MOOKH/Nixtio system on desktop (light fixed header with a pill nav, text-led hero with highlighter blobs, dense 0.75x desktop scale, bento 4px gutters, 20 to 25px rounded cards, 16:9 news imagery with scrims). Keep the owner's Eventify mobile dock, the light header and the magenta primary.

- **Create one token file and stop the override cascade. Add app/tokens.css (imported first in layout.tsx) with --bg #f5f5f5, --surface #fff, --inset #F4F3F0, --ink #0a0a0a, --ink-2 rgba(10,10,10,.6), --ink-3 rgba(10,10,10,.4), --line rgba(10,10,10,.1), --dark #0a0a0a, --primary #c60073 (owner magenta), --accent-violet #5b21b6, --accent-cyan #10cddd, --highlight #ffd23f, --live #DB0000, --ok #40a53c. Pastel highlighter set: yellow #FAED89, green #7BE0A3, purple #E8C4FD, pink #FFB8DE. Radii: card 20px, bento 25px, tile 16px, control 12px, pill 999px. Spacing: 4/8/12/16/24/40/96px. Motion: fast 150ms, base 300ms, slow 500ms; ease cubic-bezier(.4,0,.2,1). Add a dark theme under [data-theme=dark] and prefers-color-scheme. Remove :root redefinitions of --magenta, --paper, --radius and --line from design.css, brand-palette.css, mobile-app.css and refinements.css so each token is defined once. Also set themeColor and the manifest colour to the single --primary value.**
  - Files: `app/tokens.css (new)`, `app/layout.tsx`, `app/design.css`, `app/brand-palette.css`, `app/refinements.css`, `app/premium-implementation.css`, `app/mobile-app.css`, `app/interaction-foundations.css`
  - Done when: A grep for ':root' token declarations of --paper, --magenta, --radius and --line finds exactly one definition each (in tokens.css). Playwright visual check: the computed --primary on /, /events and /news is identical. No page has a horizontal scroll at 375px.
- **Typography: self-host Cabinet Grotesk (500/600/700) for display, keep Inter for UI and body (variable, already preloaded), and add one news serif for story H1 and lead headlines only (suggest Source Serif 4, OFL, 600). Use font-display: swap and metric-matched fallback @font-face rules (size-adjust plus ascent/descent overrides) to avoid CLS. Type scale with tracking -0.02em: 14/20, 16/24, 18/24, 20/24, 24/32, 28/28, 32/32, 36/44. Display hero is clamp(34px, 1.4rem + 7vw, 150px) at line-height 0.93 and tracking -0.04em, weight 500 (600 below sm). Section labels are deliberately small (20px semibold). All prices and counters use font-variant-numeric: tabular-nums.**
  - Files: `app/layout.tsx`, `app/tokens.css`, `app/design.css`, `scripts/sync-assets.mjs`, `assets/fonts/ (new woff2 files)`
  - Done when: Lighthouse shows no 'font-display' warnings. CLS from font swap on / is under 0.02 (measured with WebPageTest or a Playwright PerformanceObserver). Story H1 uses the serif, the home hero uses Cabinet Grotesk, and body text uses Inter (checked through computed fontFamily).
- **Desktop header in the MOOKH and Nixtio style, always light. The header is fixed and transparent at the top. After 100px of scroll (data-elevated) it gets a white/85 background with backdrop-blur 12px and a 1px --line bottom border. Padding animates from 28px to 12px over 300ms. Logo on the left. Centre nav is a pill: height 40px, radius 999px, padding 0 32px, gap 40px, background transparent going to --surface on elevate, links Inter 600 15px tracking -0.02em. On the right: edition or currency pill (white, 1px --line, radius 12px, h-44), cart with badge, My tickets, and the primary 'Get Tickets' pill (magenta, white text, h-44, px-24). The CTA hover is the Nixtio 3D label flip: the duplicated label rotates on rotateX ±90deg with translateY ±52%, 150ms in and 300ms out, gated by @media (hover:hover) and turned off under reduced motion. Keep the Eventify black bottom dock on mobile unchanged; the mobile header is logo + cart + search + 44px hamburger.**
  - Files: `app/_components/AppShell.tsx`, `app/navigation.css`, `lib/site-navigation.ts`, `app/_components/MobileAppNavigation.tsx`, `ui/components/MobileMenuToggle.tsx`
  - Done when: At 1440px: at scrollY 0 the header background is transparent; at scrollY 200 it is non-transparent and its height has shrunk. All nav items are real <a href>. At 375px the desktop nav is display:none and the dock is visible. With prefers-reduced-motion emulated, hovering the CTA does not change the label transform.
- **Desktop home hero, text-led in the MOOKH style, inside a Nixtio white card. A white panel (radius 25px, inside the --bg page, padding 56px 70px) holds the Cabinet Grotesk display headline on 2 to 3 lines. Behind 2 or 3 chosen words sit pastel highlighter blobs (absolutely positioned spans, radius 40px, yellow/purple/green at 0.8 opacity, z-index below the text). They are positioned with CSS (inline-block wrappers with ::before), not runtime JS, so the server renders them. Below: a full-width search trigger (white, 1px --line, 52px tall, radius 20px, leading icon in --ink-3) whose placeholder cycles through 'try "Campus Rave"'-style queries every 3s (static under reduced motion). Then a horizontally scrolling chip row with counts (chip radius 12px, 1px ink border, px16 py8; active chip ink with white text; count pill ink/10). The right column holds the next headline event: a 3:4 poster card plus a proof row (tickets sold, campuses, years). Keep HeroMotion video as an optional background only if it stays below the LCP budget. The mobile hero (MobileAppHero) is unchanged.**
  - Files: `ui/components/Site.tsx`, `ui/components/HomeSections.module.css`, `ui/components/HeroMotion.tsx`, `ui/components/HomeDiscovery.tsx`, `app/_components/RenderedPage.tsx`
  - Done when: The desktop LCP element on / is the H1 text (not an image or video), and LCP is under 2.5s on Lighthouse desktop. The highlighter blobs are present in the server HTML (curl / | grep the highlight class). The chip row scrolls horizontally with no page-level overflow.
- **16:9 rounded image component for news and event banners. Build a <MediaCard ratio='16/9'|'3/4'|'1/1'> with radius 20px, overflow hidden and placeholder #E5E5E5. The image uses object-fit cover with focal point from image-focus.json and fades in (opacity 0 to 1 over 500ms). The 16:9 variant has a top scrim (black 70% to transparent, 30% of height) and a bottom scrim (black 85% to transparent, 45% of height), with white type over the image: kicker 12px uppercase, title 20 to 28px Inter 600 line-clamp-2. Desktop hover (hover:hover only): image scale 1.05 over 500ms, an overlay at black/10 over 300ms, and meta shifting 4px right. Replace the ad-hoc news card images and the event detail banner with it. EventPosterCard keeps 3:4 but moves its radius to the 20px token.**
  - Files: `ui/components/MediaCard.tsx (new)`, `ui/components/MediaCard.module.css (new)`, `ui/components/EventPosterCard.tsx`, `ui/components/EventPosterCard.module.css`, `app/_components/NewsDeskCard.tsx`, `app/_components/UrbanNewsFrontPage.tsx`, `app/events/[slug]/page.tsx`, `ui/data/image-focus.json`
  - Done when: Every news card image and story hero computes aspect-ratio 16/9 and border-radius 20px. The scrims never cover more than 45% (bottom) or 30% (top) of the card height. Hover transforms are absent at 375px (touch emulation). Snapshot test of MediaCard markup passes.
- **High-quality small images. Extend build-light-media to emit WebP and AVIF at 320/480/640/960/1440/1920 widths (q72 WebP, q55 AVIF) and three news crops per story (1920x1080 16:9, 1600x1200 4:3, 1200x1200 1:1). Update cfImage/cfSrcSet so each request uses sizes matched to the card ('(max-width:639px) 92vw, (max-width:1023px) 46vw, 380px' for grid cards) and DPR-aware quality (q65 at 2x). Preload the first above-the-fold image with fetchpriority=high and lazy-load the rest. Small thumbnails (64 to 96px) request at least a 2x width and are never upscaled from 480px.**
  - Files: `scripts/build-light-media.mjs`, `lib/img.ts`, `lib/shared/urban-news-editing.ts`, `app/news/brief/[day]/[id]/photo/[width]/route.ts`, `app/layout.tsx`
  - Done when: For a 96px thumbnail at DPR 2, the chosen srcset candidate is at least 192px wide (Playwright currentSrc check). /assets/light-v1 contains .avif and .webp for every width. Lighthouse 'Properly size images' and 'Serve images in next-gen formats' both pass on / and /news.
- **Bento and motion layer. The news front page uses a Nixtio bento: on desktop, rows of 1fr 1fr 2fr with a 4px gap so white 25px-radius tiles read as one slab (lead story wide, edition tiles, featured event tile, ad tile styled as a tile). A full-bleed #0a0a0a band 'This weekend' snap-carousels events (item width calc(100vw - 56px), max 560px, gap 12px, scroll-snap x mandatory). Cards reveal on scroll through IntersectionObserver (opacity .6s, translateY 16px to 0), run once, and are skipped under reduced motion. Buttons use active:scale(.98). Do not add the Nixtio preloader or canvas burn effects; use a CSS crossfade.**
  - Files: `app/_components/UrbanNewsFrontPage.tsx`, `app/_components/UrbanNewsFrontPage.module.css`, `ui/components/HomeMotion.tsx`, `ui/lib/home-motion.ts`, `ui/components/ShowcaseShelf.tsx`, `app/interaction-foundations.css`
  - Done when: INP under 200ms on /news (Lighthouse timespan, scrolling plus a tap). No element on the page starts with opacity 0 when JS is disabled (content stays visible without JS). Under reduced motion no transform transitions run.

Owner inputs:
- Approve adding Cabinet Grotesk (Fontshare free licence; confirm its web-embedding terms) and a news serif (e.g. Source Serif 4, OFL). Or name preferred faces.
- Confirm that magenta #c60073 stays the single primary, and choose which pastel highlighter colours are on-brand next to it.
- Hero headline copy for the desktop hero, the words to highlight, and 3 proof figures (tickets sold, campuses or cities, years running) that are true and verifiable.
- Vector logo (SVG) plus a dark-mode variant. A 1:1 and 16:9 brand fallback image for stories without photos.
- Decide whether the HeroMotion video stays on desktop (it competes with LCP) or is moved below the fold.

## Release 4: MOOKH/Little-style ticketing flow

Paid tickets in 3 screens (event page with stepper, then details and pay, then a live payment-waiting screen) on Paystack card and mobile money (M-Pesa), with server-side 10-minute holds, an inclusive total, guest checkout, and a strong confirmation, ticket wallet and recovery experience. Borrow affiliate codes from Little.

- **Server-side timed holds. On add-to-cart, reserve inventory with holdId and expiryTimestamp (now + 10 min) in ticket-inventory, decrement available stock atomically, and release on expiry through the existing ticket-sweeper cron (site-cron.yml, every 15 min) plus lazy release on read. The checkout session returns expiryTimestamp. Enforce per-order max 10 and the tier per_order_min/max, and handle free tiers.**
  - Files: `lib/server/ticket-inventory.ts`, `lib/server/checkout-session.ts`, `app/api/checkout/session/route.ts`, `app/api/internal/cron/ticket-sweeper/route.ts`, `lib/server/event-truth.ts`, `__tests__/checkout-quote.test.ts`
  - Done when: Vitest: with stock 5, two sessions holding 3 each, the second is refused with 409 'insufficient_stock'. After the clock advances 10m01s, stock returns to 5. qty 11 is rejected with 'max_10_per_order'. Holds survive a page reload (same session id).
- **Event-page ticket panel in the MOOKH style (replace the select-and-redirect). The desktop right column is a sticky (top 100px) white section: radius 28px, padding 32px, gap 20px. Header 'Tickets' 24px semibold with a date line, and a 'Held M:SS' pill when a hold exists (warning #FAEEDA/#854F0B, switching to danger #FCEBEB/#A32D2D under 2:00, aria-live polite, tabular). Each tier is an inset card (#F4F3F0, radius 20px, p 20px) with a colour dot, name 20px medium, a benefits line and a remaining-stock note when under 20 left. Price 24px tabular over 'per ticket'. Stepper: a 'Tickets wanted' group with 56px circular minus and plus buttons (aria-labels 'One fewer ticket' / 'One more ticket'), minus disabled at 0. Selected tiers get a 1.5px --primary border and an '×N' pill. Below: a 2-column summary (Tickets / Total) with a muted 'incl. KES X booking fee' line, so fees are inclusive with no surprise. Then a full-width pill CTA, 64px tall, 20px semibold: 'Select Tickets' (disabled, ink/10) changing to 'Continue to Checkout'. Under it: 'Nothing is charged yet. Your tickets are held for 10 minutes.' Mobile: stacked white cards plus a fixed bottom bar ('Starting from KES X' on the left, a 48px 'Get Tickets' button on the right, safe-area padding) that opens the panel as a bottom sheet. Sold-out tiers show 'Sold out' and a 'Join waitlist' link.**
  - Files: `app/events/[slug]/page.tsx`, `app/_components/TicketPanel.tsx (new)`, `app/_components/TicketPanel.module.css (new)`, `app/_components/MobileEventDate.tsx`, `app/_components/LiveCommerce.tsx`, `__tests__/event-route.test.ts`
  - Done when: Playwright: on a ticketed fixture event, clicking + twice on Regular shows ×2, Total equals 2 x price plus fee, the CTA text changes to 'Continue to Checkout', and the Held pill appears and counts down. At 1:59 the pill has the danger class. At 375px the bottom bar is visible and does not cover the footer content (body padding-bottom equals bar height). Event JSON-LD Offers still match the server tiers.
- **Screen 2: details and pay on one screen (GuidedCheckout reduced to 3 steps: Cart / Details and pay / Confirm). Header: 'Your Cart', a dateline ('1 event · 2 tickets'), the hold pill, and a 3px segmented progress bar (done = --ok, current = ink/70, future = ink/15). Fields: name, email, phone (Kenyan format normalised to 2547XXXXXXXX, at least 10 digits) with autocomplete attributes. Method chooser as radio cards: M-Pesa through Paystack mobile_money (the default for KES), Card through Paystack, Airtel Money if Paystack supports it on the account. The promo code sits behind a dashed 44px 'Have a promo code?' button that expands into an input and an Apply button. An affiliate code is accepted from ?ref= and stored in the session. A custom attendee-questions step appears only when the event defines questions. Optional 'Save my details on this device' tick. The CTA verb follows the method: 'Send M-PESA Request' or 'Pay by Card'. Turnstile guards order creation. Guest-first: no account is required.**
  - Files: `app/_components/GuidedCheckout.tsx`, `app/_components/GuidedCheckout.module.css`, `app/_components/LiveCommerce.tsx`, `app/checkout/page.tsx`, `app/api/checkout/quote/route.ts`, `app/api/paystack/checkout/route.ts`, `lib/server/payment-provider-policy.ts`, `lib/client/paystack-checkout-attempt.ts`, `__tests__/guided-checkout-browser.test.ts`, `__tests__/checkout-payment-options.test.ts`
  - Done when: Playwright guest path: event page to waiting screen takes 2 clicks after entering details, with no login prompt. An invalid phone shows an inline aria-live error. A valid promo reprices the Total. ?ref=ABC persists into the Paystack attempt metadata. The idempotency key prevents double charges on a double-click (one /api/paystack/checkout call).
- **Screen 3: live payment-waiting page. Show a 3-step tracker ('Request sent to 07XX…', 'Enter your M-PESA PIN', 'Ticket released instantly'), a status line with a 9px pulsing dot (static under reduced motion) and 11px uppercase text cycling through 'Waiting for your approval', 'Confirming your payment' and 'Waiting for your connection' when offline. It polls the order every 3s for up to 3 minutes, then falls back to the webhook-confirmed state. An inset amount panel (radius 14px). After 25s with no confirmation, a 'No payment prompt?' panel slides in with: Resend prompt (max 2, then 'Resend limit reached'), Use a different payment method, 'Already paid? Check My Tickets before paying again', and 'Need help? WhatsApp support' with a prefilled order reference.**
  - Files: `app/pay/page.tsx (or existing app/pay route)`, `app/_components/PaymentWaiting.tsx (new)`, `app/api/checkout/recovery/route.ts`, `lib/server/paystack.ts`, `__tests__/checkout-recovery-client.test.ts`
  - Done when: With the Paystack test webhook marking the charge success, the page moves to success within 3s of the webhook, with no manual refresh. The fallback panel appears at 25s (fake timers). A third resend click is disabled. Offline emulation shows 'Waiting for your connection' and resumes polling when back online.
- **Confirmation and ticket wallet. The success page shows 'Order Successful!' (or 'RSVP Confirmed!' for free events), an order summary (dl, tabular numbers), 'Tickets sent to <email>', a 'What happens next' numbered list with 24px step circles, and buttons (48px, radius 16px): View My Tickets, Add to Calendar (Google link plus a .ics download), Share to WhatsApp Status (a 1080x1920 'I'm going' card generated server-side) and View More Events. /my-tickets stays guest-first: look up by email or phone plus a one-time code, then list tickets with a QR, status (Valid / Scanned / Transferred) and PDF download. Add one-time ticket transfer ('the recipient cannot transfer it again'), plus a waitlist for sold-out tiers that emails a 10-minute hold link when stock returns.**
  - Files: `app/pay/success/page.tsx`, `app/receipt/[id]/page.tsx`, `app/my-tickets/page.tsx`, `app/tickets/[code]/page.tsx`, `app/api/tickets/[code]/pdf/route.ts`, `lib/server/tickets.ts`, `app/verify/page.tsx`
  - Done when: The .ics download validates (RFC 5545, DTSTART with TZID Africa/Nairobi). The share card renders as a 1080x1920 PNG under 400KB. Transferring a ticket once succeeds and a second transfer returns 409. The gate check at /verify marks a ticket scanned and a repeat scan shows 'Already scanned at <time>'.
- **Affiliate and promoter codes (from Little). Add an affiliates table {code, ownerName, phone, discountPct|flatKes, rewardKes, cap, active}. The code is applied from ?ref= or the promo field. The reward is credited only on a confirmed paid order, at most one reward per payer phone per event, with fraud flags for self-referral (same phone). An admin view lists sales per code, and CSV export is available.**
  - Files: `lib/server/affiliates.ts (new)`, `app/api/checkout/quote/route.ts`, `app/admin/AdminApp.tsx`, `app/api/admin/affiliates/route.ts (new)`
  - Done when: Vitest: an order paid with code ABC by the same phone as the affiliate's own earns no reward. A second order from the same payer phone for the same event earns no second reward. Rewards appear only after the Paystack webhook marks the order paid.

Owner inputs:
- Confirm the payments stance: Paystack-only (card and mobile_money/M-Pesa) per AGENTS.md. MOOKH-style manual Paybill and 'enter M-PESA code' fallbacks need an owner Paybill/Till and the owner's approval to add a non-Paystack path. They are excluded until approved.
- Paystack account settings: mobile money enabled for KES (M-Pesa, Airtel), live and test keys stored as secrets, and the webhook URL configured. Owner must do this in the Paystack dashboard.
- Booking fee policy per tier (absorbed or passed to the buyer, and the amount or percentage), refund and transfer policy text, and organiser terms.
- Cloudflare Turnstile site key and secret.
- WhatsApp support number and the prefilled message text.
- Affiliate programme rules: discount size, reward per paid ticket, caps, payout method, and who approves affiliates.
- Approval of the 10-minute hold length and the 10-tickets-per-order cap.

## Release 5: Autonomous AI publisher — more providers, key auto-detect, scheduled runs, breaking detection

Extend the existing Gemini/OpenAI/NVIDIA/Qwen drafting pipeline with Anthropic, DeepSeek, Groq, Mistral and OpenRouter. Add instant key detection and a live check. Run discovery, drafting and breaking detection on a GitHub Actions schedule. The publisher works autonomously up to a 'ready for host approval' queue, because AGENTS.md says automation never grants publication; the final publish needs the bylined host's approval (Release 2).

- **Add five providers to the provider adapter. Anthropic: POST https://api.anthropic.com/v1/messages with headers x-api-key and anthropic-version 2023-06-01, the system prompt in 'system', JSON output enforced through a single tool with input_schema = outputSchema and tool_choice forced; check stop_reason === 'tool_use'. DeepSeek: OpenAI-compatible https://api.deepseek.com/chat/completions with response_format json_object and the schema in the system prompt. Groq: https://api.groq.com/openai/v1/chat/completions (json_schema where the model supports it, otherwise json_object). Mistral: https://api.mistral.ai/v1/chat/completions with response_format json_schema. OpenRouter: https://openrouter.ai/api/v1/chat/completions with HTTP-Referer and X-Title headers and json_schema. Reuse the existing finish-reason, refusal and tool-call safety checks and token accounting. Add the read-only metadata check URL for each provider (GET /v1/models or equivalent).**
  - Files: `lib/server/urban-news-providers.ts`, `lib/server/urban-news-budget.ts`, `lib/server/urban-news-secrets.ts`, `__tests__/urban-news-providers.test.ts`
  - Done when: Vitest with mocked fetch: each of the 9 providers turns a valid response into the same draft object. A response with finish/stop reason 'length' or 'max_tokens' throws provider_finish_unsafe. The Anthropic request carries anthropic-version and never sends Authorization: Bearer. The budget ledger records input and output tokens for every provider.
- **Key auto-detect and instant check. Extend detectProvider. 'sk-ant-' -> anthropic. 'gsk_' -> groq. 'sk-or-v1-' -> openrouter. Plain 'sk-' followed by 32 hex characters -> ambiguous between deepseek, qwen and openai; resolve by probing the candidate /models endpoints in parallel with a 4s timeout. Mistral keys (32 alphanumeric characters, no prefix) -> try mistral /v1/models. The admin field detects the provider as the user types or pastes (debounced 300ms, done client-side from the prefix only), then 'Check key' calls the server check. The check returns {provider, valid, modelListed, latencyMs} and shows a green or red state within 5s. Keys never reach the client after save; only the last 4 characters are displayed.**
  - Files: `lib/shared/news-provider-key.ts`, `app/admin/NewsProviderAccess.tsx`, `app/api/admin/urban-news/route.ts`, `lib/server/urban-news-secrets.ts`, `__tests__/news-provider-key.test.ts`
  - Done when: Vitest: detectProvider('sk-ant-api03-x') === 'anthropic', 'gsk_x' -> 'groq', 'sk-or-v1-x' -> 'openrouter', and 'nvapi-x' still -> 'nvidia'. The check endpoint responds in under 5s with valid:false for a revoked key (mocked 401). The saved-keys API response never contains more than the last 4 key characters.
- **Provider routing and failover. Define an ordered provider chain per job (e.g. drafting: Anthropic, then OpenAI, then Gemini, then DeepSeek; cheap classification: Groq, then Mistral, then OpenRouter) with per-provider daily budget caps from urban-news-budget. On provider_finish_unsafe, a 429 or a 5xx, fall through to the next provider and log the reason. A story records which provider drafted it, for audit.**
  - Files: `lib/server/urban-news-automation.ts`, `lib/server/urban-news-budget.ts`, `lib/server/urban-news-providers.ts`, `docs/urban-news-ai-agents-budget-v1.md`, `__tests__/urban-news-automation.test.ts`
  - Done when: Vitest: when the first provider returns 429, the draft is produced by the second and the audit log has both attempts. When a provider's daily cap is reached it is skipped without a network call. When every provider fails, the job ends with status 'needs_human' and no draft.
- **Scheduled autonomous runs on GitHub Actions. Add .github/workflows/urban-news-publisher.yml. It runs on cron every 10 minutes (offset from news-source-refresh) plus workflow_dispatch, with concurrency group 'urban-news-publisher' and cancel-in-progress false, timeout 8 min, and permissions contents: read. It calls POST $SITE_URL/api/internal/cron/urban-news with the x-ugt-cron secret header and a job=publisher body. The endpoint runs, in order: GDELT/feed intake, de-duplication, edition classification, full-length draft generation (at least 600 words, cited sources) and image selection. It then moves each draft to 'ready_for_review', assigned to Eugine or Lucy by beat rota, and notifies them (admin email plus admin push in Release 6). Keep the urban-news-review.yml checks on PRs.**
  - Files: `.github/workflows/urban-news-publisher.yml (new)`, `.github/workflows/site-cron.yml`, `app/api/internal/cron/urban-news/route.ts`, `lib/server/urban-news-automation.ts`, `lib/server/urban-news-market-queue.ts`, `scripts/publish-news-edition.py`
  - Done when: workflow_dispatch run succeeds against staging and the run log shows counts {intake, deduped, drafted, readyForReview}. A request without the x-ugt-cron secret returns 401. No story's status becomes 'published' from this job (integration test asserts publishedBy is always a human).
- **Breaking detection. Score each intake cluster with: source velocity (at least 3 independent outlets in 30 min), recency (under 60 min), entity weight (Kenyan or EA artists on the watch-list in data/urban-news-topic-terms.json) and a cheap-model classification ('is this breaking entertainment news? yes/no + probability'). At or above threshold 0.8, it creates a priority draft with a proposed Breaking flag and sends the hosts an urgent admin alert. Setting the public Breaking banner and sending a public push both need one-tap host approval.**
  - Files: `lib/server/urban-news-automation.ts`, `lib/server/urban-news-market-sources.ts`, `data/urban-news-topic-terms.json`, `app/admin/UrbanNewsDesk.tsx`, `__tests__/urban-news-automation.test.ts`
  - Done when: Vitest fixture: a cluster with 4 outlets in 20 min about a watch-listed artist produces a breaking proposal. A cluster with 1 outlet does not. Proposals never set breaking.active=true without an approving user id. The admin desk shows an 'Approve and send' action with the proposed headline.

Owner inputs:
- Decision: AGENTS.md says 'automation never grants publication'. Confirm that this release stops at 'ready for host approval' (recommended), or explicitly approve a change to fully automatic publishing with stated limits.
- API keys (owner-created accounts) for Anthropic, DeepSeek, Groq, Mistral and OpenRouter, plus monthly spend caps per provider. Keys are stored as Worker or GitHub secrets by the owner.
- GitHub repository secrets: UGT_CRON_SECRET and SITE_URL (already used by site-cron.yml) confirmed for the new workflow. GitHub Actions minutes budget for a 10-minute schedule.
- Beat rota: which host reviews which topics or editions, and their review hours (for overnight breaking items).
- The watch-list of Kenyan and East African artists and personalities for breaking detection, plus banned or sensitive topics.
- Editorial policy for AI-assisted stories (disclosure wording, minimum source count, the corrections process).

## Release 6: PWA push notifications, Google News/Discover SEO, and ads

Ship opt-in web push (soft ask, topics per edition, iOS Home Screen flow) with real delivery receipts. Make Urban News eligible for Google News, Top Stories and Discover through correct structured data, sitemaps, image specs and E-E-A-T pages. Monetise with policy-compliant, CLS-safe AdSense/Ad Manager slots plus a direct-sold sponsor tile.

- **Push backend. Generate VAPID keys (owner-held secret). Add a push_subscriptions store {endpoint, keys, topics: ke|ea|global|events, createdAt, lastSuccessAt, failures}. Add /api/push/subscribe and /api/push/unsubscribe (rate-limited), and a sender using the Web Push protocol (VAPID JWT plus aes128gcm payload encryption, Worker-compatible). Delete subscriptions on 404 or 410. Record a delivery receipt per send. Cap public sends at 3 breaking alerts per day per topic. A send happens only from a host-approved breaking item or event drop.**
  - Files: `lib/server/push.ts (new)`, `app/api/push/subscribe/route.ts (new)`, `app/api/push/unsubscribe/route.ts (new)`, `app/api/internal/cron/content-announcements/route.ts`, `docs/platform-integration-operations.md`
  - Done when: Vitest: a 410 response deletes the subscription. The 4th breaking send in a day for a topic is refused with 'daily_cap'. Sending to a test subscription in Chrome shows the notification, and the receipt row records a 201 status.
- **Service worker push handling and manifest. Add 'push' and 'notificationclick' listeners to sw.js: show the title, body, a 192px icon, a monochrome badge, tag = story id (so updates replace older alerts) and data.url. On click, focus an existing client or open the URL. Bump the CACHE version. Update manifest.json: id, description, screenshots (wide and narrow), shortcuts (Breaking, Events, My Tickets), a separate maskable 512 icon and a monochrome icon. Keep no-store headers on sw.js and manifest.json.**
  - Files: `public/sw.js`, `public/manifest.json`, `public/release-client.js`, `worker-runtime.mjs`, `next.config.mjs`
  - Done when: Chrome DevTools Application > Service Workers 'Push' test message displays a notification, and clicking it opens the story URL in an existing tab if one is open. Lighthouse PWA installability passes. The manifest validates with screenshots present.
- **Soft-ask permission UX. Never call requestPermission on load. After a value moment (a second story read, a completed ticket purchase or following an event), show a soft prompt: a bottom sheet on mobile, or a 360px card under the header bell on desktop. Copy: 'Get Breaking News alerts from Urban News', topic toggles (Kenya, East Africa, Global, Event drops), 'Turn on' (primary) and 'Not now' (ghost). Call Notification.requestPermission() only inside the 'Turn on' click handler (Firefox requires a user gesture). 'Not now' snoozes for 14 days. On iOS Safari when not standalone, show an Add to Home Screen coach-mark (Share, then Add to Home Screen) instead, and offer alerts only inside the installed app. Add a header bell toggle and a /settings/notifications page to manage topics and unsubscribe. Show the install banner (beforeinstallprompt) after 2 stories read.**
  - Files: `app/_components/InstallableApp.tsx`, `app/_components/PushPrompt.tsx (new)`, `app/settings/notifications/page.tsx (new)`, `ui/components/NotificationPreferences.tsx`, `lib/client/pwa-update-dismissal.ts`, `app/_components/AppShell.tsx`
  - Done when: Playwright: a first page view never triggers a permission request (a spy on Notification.requestPermission records 0 calls). After 2 story reads the soft prompt appears. 'Not now' suppresses it for 14 days (fake clock). In iOS UA emulation without standalone, the coach-mark shows and no permission call happens.
- **Google News, Top Stories and Discover SEO. Add <meta name='robots' content='max-image-preview:large'> site-wide. NewsArticle JSON-LD: headline equal to the H1, image array of three crops (16:9, 4:3, 1:1, each at least 1200px wide), datePublished and dateModified with +03:00, author Person(s) with url and sameAs, publisher Organization with a logo. og:image is the 16:9 crop. The news sitemap includes only the last 48h, the original publish time and a title that matches the page, with <news:name>Urban News</news:name>; it is regenerated on publish (5-minute edge cache) and listed in robots.ts. Fire IndexNow on publish and update. Add About, Contact, Editorial Policy, Corrections and Ownership pages linked from the footer. Change the layout default title to dual newsroom and events positioning. Add a 'Add Urban News as a preferred source on Google' link in the story footer and the newsletter. Use LiveBlogPosting only for stories marked live.**
  - Files: `app/layout.tsx`, `app/_lib/blog.ts`, `app/_lib/jsonld.ts`, `app/_lib/seo.ts`, `app/news-sitemap.xml/route.ts`, `app/robots.ts`, `lib/server/indexnow.ts`, `app/news/[slug]/page.tsx`, `app/editorial-policy/page.tsx (new)`, `app/corrections/page.tsx (new)`, `lib/site-navigation.ts`
  - Done when: Rich Results Test validates NewsArticle with 3 images and a Person author on a live story. news-sitemap.xml validates against the sitemap-news 0.9 schema and contains no URL older than 48h. Publishing a story triggers an IndexNow POST that returns 200 or 202 (logged). Every route has a unique title and a canonical (existing SEO test suite passes).
- **Ads that do not ruin reading. Reserve the height of every slot before load (in-article 300x250: min-height calc(250px + 36px), leaderboard 728x90 desktop only, mobile anchor at most 60px and dismissible, sidebar 300x600 sticky top 144px desktop only). Each slot shows an 'Advertisement' label (12px, ink/40) on an #f3f3f3 surface. Placement rules: no ad above the H1 on mobile; the first in-article ad after paragraph 3; then at most one every 4 to 5 paragraphs (about 400 words); never adjacent to Read-also cards; never on checkout, pay, tickets, my-tickets or admin. Keep consent gating and campaignsAllowedOn. Add a first-party 'Sponsor' tile in the news bento and the events band for direct-sold campaigns from CampaignDisplays (labelled 'Sponsored'). Replace the mailto box with an /advertise page (rate card, audience stats, contact form). Serve ads.txt from the existing route with the publisher line.**
  - Files: `app/_components/Ads.tsx`, `lib/marketing-campaigns.ts`, `app/news/[slug]/page.tsx`, `app/_components/UrbanNewsFrontPage.tsx`, `app/_components/CampaignDisplays.tsx`, `app/ads.txt/route.ts`, `app/advertise/page.tsx (new)`, `lib/client/consent.ts`
  - Done when: Lighthouse mobile CLS under 0.1 on a story with ads enabled (test publisher id). A 1,600-word story renders at most 4 in-article slots, the first after paragraph 3. Grep of the rendered /checkout HTML finds no adsbygoogle <ins>. /ads.txt returns 200 text/plain with the google.com, pub-..., DIRECT, f08c47fec0942fa0 line. Ad density on mobile stays under 30% of main content height (Playwright measurement).

Owner inputs:
- VAPID key pair generated and stored by the owner as a Worker secret (docs/platform-integration-operations.md:75), plus approval of the push frequency cap (suggested 3 breaking alerts per day per topic).
- Approval of push notification copy rules and who may trigger a public push (host approval only).
- Google AdSense account (owner aged 18+, Kenyan payment details entered by the owner in AdSense), the publisher ID and slot IDs (NEXT_PUBLIC_ADSENSE_CLIENT, _SLOT_ARTICLE, _SLOT_FEED). Optionally a Google Ad Manager network for direct-sold campaigns.
- Rate card and advertiser contact email for /advertise, and approval of 'Sponsored' tile placements. AGENTS.md says ads must not be invented, so only real campaigns run.
- Google Search Console ownership verification for urbangangtour.co.ke, and submitting the news sitemap there.
- Editorial Policy, Corrections, Ownership and Contact page content (legal owner name, physical address and editorial contact email) as approved by the owner.
- Privacy policy update covering push subscriptions, ad personalisation and the Kenya Data Protection Act. Possibly a CMP decision for EEA/UK readers of the Global edition.
- Brand assets for PWA: a maskable 512 icon, a monochrome badge icon (96px), and app screenshots (wide 1280x720, narrow 750x1334).

## Completeness critique

# Completeness review: gaps, vague items and untestable acceptance criteria (Releases 2 to 6)

I did not edit any files. I could not confirm the file paths in the spec. `C:\Users\eugin\OneDrive\Documents\ugt-site\app\_lib` does not exist, and a glob for `app/{shop,merch,store,search,newsletter}` found nothing. So the paths below are proposed, and an engineer should check them against the real tree before starting. I also could not see Release 1 (the spec starts at Release 2), so anything that depends on Release 1 is unverified.

## A. Owner requests the spec does not cover

**A1. Merch store ("many merch items").** No release covers this.
- **Task:** a MOOKH-style shop.
  - `/shop` grid of 1:1 MediaCards (radius 20px, 4px bento gap on desktop, 2 columns at 375px).
  - Product page with size and colour variant chips (radius 12px, 44px tall; unavailable variants struck through, not hidden) and the 56px circular stepper from the TicketPanel.
  - Stock is held with the same 10-minute hold model as tickets.
  - One cart that can mix tickets and merch, paid through Paystack.
  - Fulfilment choice: pick up at the event (linked to an event ticket) or delivery by Kenyan county with a flat fee table.
  - Order status flow: Paid, Packed, Ready for pickup or Dispatched, Delivered.
  - Product JSON-LD with Offer (price, KES, availability), a merchant listings feed, and a "Merch" item in the nav and the dock.
  - Admin CRUD for products, variants, stock and images.
- **Files:** `app/shop/page.tsx`, `app/shop/[slug]/page.tsx`, `lib/server/merch-inventory.ts`, `lib/server/checkout-session.ts`, `app/api/admin/merch/route.ts`, `app/admin/AdminApp.tsx`, `app/_lib/jsonld.ts`, `app/sitemap.ts`, `__tests__/merch-checkout.test.ts`.
- **Acceptance:**
  - Vitest: a mixed cart (2 tickets + 1 hoodie size M) produces one Paystack attempt whose total equals the sum of lines plus fees.
  - Variant stock of 1 refuses a second hold with 409.
  - Product pages validate as Product with an Offer in a JSON-LD snapshot.
  - At least 24 products render with real images, and none is upscaled (currentSrc width is at least the rendered width x DPR).
- **Owner inputs:** product list, photos, sizes, prices, delivery zones and fees, returns policy.

**A2. Homepage with upcoming events, "progress" and news.** Only the hero is specified.
- **Task:** define the home order below the hero:
  1. "Upcoming" rail of the next 8 events by date.
  2. Each card shows a sales progress bar: 6px, radius 999px, track ink/10, fill --primary, label "72% sold" in tabular nums. Show it only when sold ≥ 30%, and above 90% switch to "Almost sold out" in --live text. Add a countdown "in 3 days" when the event is under 7 days away.
  3. Breaking or latest news strip: 3 MediaCards from the reader's edition.
  4. "This weekend" band.
  5. Merch shelf.
  6. Ad or sponsor tile.
  - "Progress" must also be defined if the owner meant tour or season progress (for example "Stop 4 of 12" campus tour stepper). This is an owner input.
- **Files:** `ui/components/Site.tsx`, `app/_components/HomeNews.tsx`, `app/_components/EventProgress.tsx` (new), `lib/server/event-truth.ts`, `__tests__/home-sections.test.ts`.
- **Acceptance:**
  - Server HTML for / contains, in that order, sections with data-section="upcoming", "news" and "shop".
  - Progress percent = sold / capacity from the server, rounded down.
  - It is hidden when capacity is unknown.
  - No fabricated percentages: a fixture with capacity null renders no bar.

**A3. News updating live on the page ("auto-updating").** Release 5 only drafts content.
- **Task:**
  - `/news` and the edition pages poll `/api/news/latest?edition=&since=` every 60s while the tab is visible, using the Page Visibility API (no polling when hidden).
  - A "N new stories" pill appears: ink with white text, 36px tall, radius 999px, sticky under the header. Clicking it inserts the stories without a page reload.
  - Use ISR or edge cache revalidation of 60s on the edition pages, and purge them on publish.
- **Files:** `app/_components/UrbanNewsFrontPage.tsx`, `app/api/news/latest/route.ts` (new), `lib/client/use-news-poll.ts` (new).
- **Acceptance:**
  - A story published in a test appears on /news/global HTML within 90s with no deploy.
  - The pill appears in the client within 60s.
  - 0 requests while document.hidden.
- **Throughput gap to state explicitly:** with full-length-only lists plus human approval, public updates depend on how fast Eugine and Lucy review. Add a review SLA metric (time from draft to publish) to the admin desk, and set a target as an owner input (for example under 30 min during 07:00 to 23:00 EAT).

**A4. Host approval from a phone.** Autonomy hinges on two people approving.
- **Task:** a mobile-first review queue at `/admin/review` with one card per draft, swipe or buttons for Approve and publish, Edit, and Reject (with a reason), and admin push notifications that deep-link to the draft (reuses Release 6 push with an admin topic).
- **Files:** `app/admin/review/page.tsx`, `lib/server/push.ts`, `app/admin/UrbanNewsDesk.tsx`.
- **Acceptance:** at 375px a host goes from push to published in 3 taps or fewer, and the published story records approverId and approvedAt.

**A5. Breaking graphics outside the banner.** Red social graphics are missing.
- **Task:** server-generated breaking cards (@vercel/og or Satori on the Worker):
  - 1200x630 OG and 1080x1920 Status/Story.
  - Template: ink slab, red #DB0000 "BREAKING" pill with dot, headline in Cabinet Grotesk 600, the Urban News logo bug and a timestamp.
  - Normal stories get a non-red variant.
  - og:image uses the breaking card only while the flag is active.
- **Files:** `app/news/[slug]/opengraph-image.tsx`, `app/api/og/breaking/route.tsx`.
- **Acceptance:** the PNG is under 300KB, the 1080x1920 card is under 400KB, a snapshot hash is stable, and og:image switches after the flag expires.

**A6. News-station identity.** It is only implied.
- **Task:** an Urban News masthead with:
  - a wordmark lockup;
  - a live EAT clock and date: 12px tabular, server-rendered, then client-ticking with no hydration mismatch (suppressHydrationWarning on the time node only);
  - an "ON AIR" or next-show slot if the TV show schedule exists;
  - a "Watch" rail of Urban News video segments (YouTube nocookie embeds through a click-to-load facade, VideoObject JSON-LD);
  - host lower-third styling on story bylines.
- **Files:** `app/_components/UrbanNewsFrontPage.tsx`, `app/_components/VideoRail.tsx` (new), `app/_lib/jsonld.ts`.
- **Acceptance:**
  - The facade loads 0 third-party bytes until clicked (network log).
  - VideoObject validates.
  - The clock shows Africa/Nairobi regardless of the client timezone.

**A7. Growth "like Brave/Firefox."** Only affiliates are covered.
- **Task:**
  - Measurement: Cloudflare Web Analytics plus first-party events (story_read_50, push_optin, ticket_purchase, share). GA4 with Consent Mode v2 only if the owner wants it.
  - UTM capture into orders.
  - Share loops: native Web Share API button and WhatsApp share with a prefilled title and URL plus ?ref=; every share URL carries utm_source.
  - Reader referral: "Invite 3 friends to get alerts, earn a merch discount", using the affiliates table and limited to one reward per phone.
  - Newsletter: double opt-in, an edition choice, and a daily digest built from the published stories.
  - Social auto-posting of approved stories to WhatsApp Channel, X, Instagram and TikTok captions, reusing the PPP TV auto-poster pipeline. Never post unapproved stories.
  - Growth dashboard in admin: DAU, push subscribers by topic, opt-in rate, share-to-visit rate, tickets by source.
- **Files:** `lib/client/analytics.ts`, `app/_components/ShareBar.tsx`, `app/api/newsletter/subscribe/route.ts`, `lib/server/newsletter.ts`, `lib/server/social-autopost.ts`, `app/admin/GrowthDashboard.tsx`.
- **Acceptance:**
  - Every purchase row has a source (direct, utm or ref).
  - The newsletter double-opt-in token expires in 48h.
  - Autopost runs only for status=published (integration test).
  - The dashboard numbers equal raw-event counts in a fixture.

**A8. Native feel.** Beyond the dock, nothing is specified.
- **Task:**
  - Cross-document View Transitions (`@view-transition { navigation: auto }`), with a shared element from card image to story hero.
  - Skeleton loaders that match the final layout (no CLS).
  - Offline fallback page plus "Saved for offline": the service worker caches the last 20 stories read and the ticket QR codes.
  - Pull-to-refresh on /news in standalone mode.
  - navigator.vibrate(10) on stepper taps (Android, guarded).
  - Bottom sheets with drag-to-dismiss.
  - `overscroll-behavior: contain` on sheets and safe-area insets on all fixed bars.
- **Files:** `public/sw.js`, `app/interaction-foundations.css`, `app/offline/page.tsx`, `app/_components/BottomSheet.tsx`.
- **Acceptance:**
  - In airplane-mode emulation, a previously read story and /my-tickets QR codes render.
  - An unvisited route shows /offline.
  - Transitions are disabled under reduced motion.
  - The sheet closes on a drag of more than 30% of its height.

**A9. Storage of stories.** Durability is unspecified.
- **Task:**
  - State where stories, flags, holds, affiliates and push subscriptions live (D1, KV, R2, or the existing store).
  - Add revision history per story (each edit is a version with editor and time).
  - Add a nightly export to R2 or GitHub with 30-day retention and a restore script.
  - Store images in R2 under owned URLs, never hotlinked.
- **Files:** `lib/server/urban-news-store.ts`, `scripts/backup-news.mjs`, `.github/workflows/backup.yml`.
- **Acceptance:** a restore into an empty staging store reproduces the story count and the latest revision hashes. A story edit creates revision n+1 and the earlier text stays retrievable.

**A10. Image rights for AI-selected images.** Release 5 "image selection" is vague and carries legal risk.
- **Task:**
  - Every image stores source, licence (owned, agency, press kit, embed-only) and credit.
  - Publish is blocked without a licence.
  - The caption shows the credit.
  - No AI-generated photorealistic images of real people.
- **Files:** `lib/shared/urban-news.ts`, `lib/server/urban-news-automation.ts`, `app/admin/UrbanNewsDesk.tsx`.
- **Acceptance:** Vitest: publishing with image.licence unset returns 422 'image_rights_required', and the rendered figcaption contains the credit.

**A11. Site search.** The hero has a search trigger, but there are no results.
- **Task:** `/search?q=` across events, stories and merch.
  - Server-rendered results, grouped by type with tabs.
  - Typo-tolerant matching (the Fuse.js index the server builds, or D1 FTS5).
  - A noindex results page, and SearchAction in WebSite JSON-LD.
- **Files:** `app/search/page.tsx`, `lib/server/search-index.ts`.
- **Acceptance:** "campus rave" and "campas rave" both return the event first. The page works with JS disabled.

**A12. Organiser and ops side of ticketing.** MOOKH is two-sided.
- **Task:**
  - Admin sales dashboard per event: sold by tier, revenue net of fees, check-ins over time, CSV export.
  - Gate scanner PWA mode for /verify: camera QR, works offline with a ticket list synced before doors and queued scans, large green or red result, "Already scanned at <time>".
  - Event cancellation or postponement flow that emails and SMSes holders.
  - Refund request flow, following the policy as an owner input.
- **Files:** `app/admin/EventSales.tsx`, `app/verify/page.tsx`, `lib/server/tickets.ts`, `app/api/admin/events/[id]/notify/route.ts`.
- **Acceptance:**
  - 200 offline scans sync without duplicates once back online.
  - The CSV row count equals paid tickets.
  - The postponement notice reaches all fixture holders (mock mailer called N times).

**A13. Ticket delivery channels.** "Tickets sent to <email>" has no sender.
- **Task:** a transactional email provider (Resend, Postmark or Cloudflare Email) with a PDF attachment and a link, plus an SMS fallback with the ticket link for phone-only buyers. Add SPF, DKIM and DMARC.
- **Files:** `lib/server/mailer.ts`, `lib/server/sms.ts`.
- **Acceptance:** the Paystack webhook success triggers exactly one email and one SMS (idempotent on webhook retry). A mail-tester score of at least 9/10 is checked manually and recorded.

**A14. "Everything working."** There is no cross-release quality gate.
- **Task:**
  - Playwright smoke suite over every public route (200 status, unique title, canonical, no console errors, no horizontal scroll at 375px).
  - Lighthouse CI budgets on /, /news, a story, an event and /shop (LCP under 2.5s, CLS under 0.1, TBT under 200ms), plus a broken-link crawler.
  - Error tracking (Sentry or Workers Logpush) and uptime checks on /, /api/checkout/session and the cron endpoints.
  - A feature flag per release for rollback.
- **Files:** `.github/workflows/quality.yml`, `playwright/smoke.spec.ts`, `lighthouserc.json`, `lib/shared/flags.ts`.
- **Acceptance:** CI fails on any budget breach or on a 4xx/5xx internal link. Each release can be switched off by flag without a deploy.

**A15. "Lots of ads."** The spec caps ads, but the owner asked for many. This needs an explicit decision.
- **Task:** an ad inventory map per route (home, /news, editions, story, event page, /shop) giving each slot's size, position and the device it appears on, plus a total-per-page cap. Add an ads.txt and AdSense readiness checklist: AdSense needs enough original content and the policy pages before approval.
- **Owner input:** accept the density ceiling (under 30% of mobile content, the Better Ads standard) or not.

## B. Errors or contradictions in the spec

- **B1. hreflang between editions is wrong** (Release 2, task 1). Kenya, East Africa and Global are different content in the same language, not translations. hreflang alternates would be invalid and may suppress pages.
  - Replace with: a self-canonical per edition, `<html lang="en-KE">`, and no cross-edition hreflang.
  - Acceptance: no `<link rel="alternate" hreflang>` points between edition URLs.
- **B2. The breaking banner can cause layout shift and flicker** (Release 2, task 3).
  - Problem: the server reserves 44px, but dismissal is in localStorage, which the server cannot read. A dismissed bar either flashes and then collapses (CLS) or never reserves space.
  - Fix: store the dismissed id in a cookie (`ugt_brk_dismissed=<id>`, SameSite=Lax, 7 days) so the server omits the bar. Keep a try/catch localStorage write only as a secondary copy.
  - Acceptance: after dismissing and reloading, the server HTML has no banner, and CLS is 0.
- **B3. Lighthouse no longer has a PWA category** (Release 6, task 2), so "Lighthouse PWA installability passes" cannot be tested.
  - Replace with: Chrome DevTools Application > Manifest shows no installability errors, a Playwright check that `beforeinstallprompt` fires in Chromium, and a manifest JSON schema test.
- **B4. Under-specified acceptance criteria:**
  - "Google Rich Results Test (or Vitest snapshot)": make the Vitest JSON-LD schema validation the gate, and the Rich Results Test a manual post-deploy check.
  - "workflow_dispatch against staging": staging may not exist. Add a task to create a staging Worker environment (`wrangler.toml [env.staging]`, separate D1/KV, Paystack test keys), or move the check to a local integration test.
  - "The verified byline (see the next task)": isFullLength depends on the next task. Make the order explicit (implement the byline task first) or a one-release flag window will empty every list.
- **B5. Release 2's full-length-only rule empties public lists on day one** if few existing stories have 600 or more words.
  - Task: a migration report (`scripts/dev-news.mjs --audit`) listing which stories pass, plus a fallback "Latest" empty state ("New full stories are on the way. Turn on alerts") rather than a blank river.
  - Acceptance: the audit prints a pass/fail count, and /news never renders zero cards without the empty-state component.
- **B6. Vague phrases to pin down:**
  - "edition or currency pill": choose edition only, since prices are in KES.
  - "beat rota": needs a data file (`data/urban-news-rota.json` with an owner per edition and the hours).
  - "Related grid": define it as same edition and category, then shared tags, excluding Read-also items, newest first.
  - "Read also at about 70%": define it as the paragraph index ceil(0.7 x paragraphs), moved forward if it would sit next to an ad.
  - The header "Get Tickets" target: /events, or the next event if only one is on sale.
  - "image selection" in Release 5: see A10.
- **B7. Firefox push** needs a VAPID-only flow and a user gesture, which are covered. Safari on macOS and iOS 16.4+ needs the app installed to the Home Screen, which is covered. Missing: a test matrix row for Firefox desktop, Firefox Android, Chrome Android, Edge, Safari macOS, and an installed iOS app.
  - Acceptance: the receipt table records at least one 201 per browser in a manual QA log.
- **B8. Event SEO is absent** apart from Offers.
  - Task: Event JSON-LD with eventStatus (Scheduled, Postponed, Cancelled), eventAttendanceMode, a geo-coded location, performers and an organizer, plus an events sitemap and IndexNow on event changes.
  - Acceptance: a fixture with a postponed event emits EventScheduled to EventPostponed with previousStartDate.

## C. Owner inputs to add

- What "progress" on the homepage means (ticket sales %, or tour or season progress).
- The merch catalogue, delivery zones and fees, and the returns policy.
- Ad density tolerance versus the Better Ads limits.
- Review SLA and hours for Eugine and Lucy, including who covers overnight breaking news.
- Image sourcing and licence policy (agency subscriptions, press kits).
- Whether to auto-post to social channels, and which accounts.
- Email and SMS provider accounts and the sender domain DNS access.
- Whether a staging environment exists or should be created.
- Urban News TV show schedule and video channel URL for the station identity rail.
- Newsletter tool choice and digest send time.