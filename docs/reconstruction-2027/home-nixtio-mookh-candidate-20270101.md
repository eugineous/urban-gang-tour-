# Homepage reference alignment — January 1, 2027
Status: source-only candidate; runtime 4ed72b88912f2b37f9dab31551713030e030fca5. Branch dot/homepage-nixtio-mookh-20270101, current base d2ffc3d8c0de747061da5f1a7e6f37e9216d5e77. The earlier rejected esports/poster design is not used.

## Reference evidence
- Mookh live desktop browser screenshot and separately measured DOM (1363×936) show x24 margins, thin ~112.5px weight-500 headline across two lines, full-width white search x24 y346 w1310 h44 radius15, outlined category rail, title above the featured posters, poster cards about 272×363 with 12px gaps, date badge at top left and dark scrims with title/venue/price at opposite edges. Explore Events grid follows with four 319×425 cards.
- Nixtio live browser returned HTTP 200 and accessible content identifying cinematic hero showreel, concise brand headline, minimal navigation, project galleries, services and next-step action. Actual screenshot failed with its generic browser loading error after one reported retry. Official site indexing confirmed structure; no exact Nixtio visual or mobile-reference certification is claimed. The existing UGT cinematic showreel and its performance/reduced-motion behavior are preserved.
- UGT design adapts this hierarchy: own footage front door, clear booking/gallery or upcoming CTAs, warm neutral canvas, large restrained existing Cabinet Grotesk display type, magenta (not purple) accent, full-width native search, true category/result counts, recent/upcoming poster rail. No code or branding borrowed, no portrait alterations or new media. Current shared header/navigation and data contracts are unchanged.

## Changes and precision
At a 1366px fixture viewport, initial candidate discovery margin x55/search w1257/card 291×388 was tightened to x24/search w1318/cards 267×356, with actual 12px gaps. Candidate search 52px vs reference 44px, category targets at least 44px vs the reference's 32px; preserve accessible target size over pixel identity. The discovery section follows the retained cinematic hero rather than duplicating the reference's absolute page y coordinates. Candidate current archive cards lead to genuine events, not falsely saleable tickets. Existing loader/price/past/status/count guards remain unchanged. Explicit unavailable state, native GET search and route filters stay functional without script. A dedicated full events destination remains available; no duplicate fake top picks.

## Actual local CSS/markup fixture
Actual Chromium 158, final candidate CSS + existing Studio stylesheet, public UGT Cabinet font, existing public showreel poster, and four existing public 1080px-wide event artworks. One available listing's image failed its public download and was omitted from this test fixture, not from production source. As of Jan 1, public dated listings were past; fixture uses actual dates, venues, archive/completed labels and no selling prices. No user records read, no hosted writes. This is not actual Next SSR/hydration or production-route integration.

| width px | document width px | search width × height px | card dimensions px | min control px | display font loaded |
|---:|---:|---|---|---:|---|
|320|320|294×56|210×280|44|yes|
|360|360|331×56|210×280|44|yes|
|390|390|359×56|210×280|44|yes|
|768|768|707×56|210×280|44|yes|
|1366|1366|1318×52|267×356|44|yes|

All five actual browser widths had zero document overflow, 9 control targets at least 44px, all fixture images loaded, native GET /search action and genuine public links. Desktop hero 1354×672px, title w657×h187. Desktop discovery heading x24/w1318/h98; filter-to-cards relative spacing tightened to ~72px, reference roughly 50px because its heading/targets are smaller. Screenshots at all five widths; visually inspected 390 and 1366. Stronger scrim improves title/venue visibility on bright source posters. Existing public showreel still poster is visibly soft at desktop size (24KB asset); no claim resolution was improved, and no unapproved media substitution.

Three targeted SSR regressions added to existing r3-home-front.test.ts: real controlled reel and CTAs; native search, genuine category/price/date/venue data and unavailable state; no invented events. Root must verify actual build, tests, true responsive SSR/hydration, asset continuity, real live projection and rollback before any production flag update. No production deployment, no paid action.
