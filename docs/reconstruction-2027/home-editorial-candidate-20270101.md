# Homepage editorial candidate — 2027-01-01

Status: **source candidate, not deployed**. Runtime revision a385d182329ff8223b0f92de1ef2f4a09088a9f9; branch dot/homepage-editorial-20270101; base d2ffc3d8c0de747061da5f1a7e6f37e9216d5e77.

The owner's supplied esports posters, Nixtio editorial movement, Mookh discovery patterns and youth-focused asymmetric reference informed an original UGT composition. Source changes are scoped to `app/_components/HomeHero.tsx` and `HomeFront.module.css`. Existing HomeFront catalogue, projection, native navigation, booking and backend contracts are unchanged. Existing presenter images are the repository's original `/assets/team/eugine.jpg` and `/assets/team/lucy.jpg` (640×640), displayed without filtering, face or body editing or image upsampling. The existing CampusMoment showreel remains intact. The new font is the existing bundled `/assets/fonts/shop/bebas.woff2`, scoped to the editorial headline. No new media, dates, claims, partner logos or unverified event/stock copy added.

## Observed isolated browser fixture

Actual Chromium 158 (free packaged Chromium) rendered matching compact hero markup with the exact final HomeFront stylesheet, existing Studio stylesheet, original repository JPEGs and bundled font embedded from files, and existing showreel poster. Reduced-motion mode. The CSS fixture does not execute Next.js, hydration, real checkout, the live catalogue or private renderer boundary. It tests the candidate's layout, not production integration.

| viewport px | document scroll width | smallest control px | font loaded | host images displayed square px | natural source width/filter |
|---:|---:|---:|---|---|---|
|320|320|44|yes|119 × 119 (both)|640 / none|
|360|360|44|yes|139 × 139 (both)|640 / none|
|390|390|44|yes|159 × 159 (both)|640 / none|
|768|768|44|yes|351 × 351 (both)|640 / none|
|1366|1366|44|yes|243 × 243 (both)|640 / none|

All seven visible links/buttons met the 44 px minimum, no horizontal document overflow. Actual visual inspection at 390 and 1366 confirmed readable vector arrows, unaltered portraits, the loaded condensed headline and the poster-style magenta treatment. The initial missing arrow glyph in the system browser font was fixed by inline SVG. Screenshots generated locally for all five widths; not a physical-device test.

Two new actual component SSR regression cases in `__tests__/r3-home-front.test.ts` guard original source photos, route destinations, one H1, reduced-data showreel and honest availability. Full Next build, SSR test execution and actual retained Worker/asset-continuity verification remain root release gates; no production activation or independently claimed pass. Old live homepage generation must stay reachable during rollback. No real user data, hosted writes, provider calls or paid actions.