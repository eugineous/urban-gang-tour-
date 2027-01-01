# Homepage reference refinement — 1 January 2027

Runtime remains 4ed72b88912f2b37f9dab31551713030e030fca5. This note is documentation only. No changes to the code under test, no deployment.

Owner clarified: Nixtio is the primary website visual direction. Mookh contributes only event discovery, search, typography/grid/buttons where necessary. No esports, invented poster style, borrowed artwork/branding, or AI alteration of hosts.

## Reference audit and evidence limits

A further attempt to load the official Nixtio visual page in Chromium timed out after 300 seconds. Prior browser accessibility state did identify the cinematic hero showreel, concise introduction, featured projects and subsequent sections; its screenshot failed with the generic loading error. The official indexed homepage https://nixtio.com/ corroborates this sequence, including a showreel poster, editorial introduction, featured projects, results/services, and conversion CTA. Official agency profiles on Dribbble/Behance showcase client work, not reliable screenshots of the agency's own current homepage. Thus precise visual measurements of Nixtio itself and its responsive phone/tablet layouts remain unverified; no matching claim.

Previously observed Mookh desktop at 1363×936: 24px page margin, 1310px headline width, 112.5px font at weight 500, 210px tall two-line headline. Search 1310×44 with radius 15. Featured heading 15px; approximately 272×363 poster card with 12px gaps, full artwork with date/title and venue/price readable against a scrim. Separate Explore grid below has four cards around 319×425. No verified Mookh reference phone/tablet geometry; do not infer it from UGT or claim visual matching.

## Precision assessment of existing UGT candidate

- Nixtio primary: retain UGT's actual own cinematic opening, editorial white headline on genuine video/poster, restrained text and conversion links, portfolio after discovery. Desktop stage measured 1354×672 with x6 outer margin; native Cabinet Grotesk headline uses weight 500, line-height .95 and responsive sizing. This is our own adaptation of verified hierarchy, not certified pixel parity.
- Mookh event area only: candidate desktop x24 margin, search 1318×52, 18px radius, cards 267×356, 12px gaps, 3:4 ratio. Reference geometry is extremely close for first rail (card width differs by around 5px); search is intentionally 8px taller for accessibility. Candidate display heading CSS weight500, max100px, line-height.98; reference headline 112.5px. Candidate section title 22–32px vs reference 15px; appropriate UGT hierarchy pending actual runtime screenshot, no arbitrary site-wide type replacement. Candidate discovery header is intentionally after cinematic hero rather than at Mookh's absolute y112.
- Buttons: search/category controls are at least 44px, outline with small radii and clear active state; action button black. CTA links in hero remain rounded and branded, not copied from Mookh. Desktop hover scales artwork slightly and darkens overlay. Reduced motion disables nonessential transitions/entrance. Touch targets measured at least 44px; no reference-site touch/hover verification.
- Existing candidate Chromium markup/CSS fixture measured zero viewport overflow at 320, 360, 390, 768, 1366. Search widths 294/331/359/707/1318 respectively; heights 56px below desktop, 52 on desktop. Card 210×280 below desktop, 267×356 desktop. These are OUR responsive tests, not source reference measurements; actual framework SSR/hydration and route checks are separate.
- Real events only; archived events cannot imply active admission. All own assets and routes preserved. Existing poster quality is not claimed upgraded. No reason to add further design change without definitive reference visual evidence or an actual runtime screenshot revealing a defect.

See home-nixtio-mookh-candidate-20270101.md for original candidate measurements and regression checks.
