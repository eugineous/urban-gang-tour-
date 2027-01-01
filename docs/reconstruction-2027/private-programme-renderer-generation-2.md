# Programme renderer generation 2 (source only)
Base 0488207a4ed736b93e555f1d0eb26bced736492c. The release currently live at 0c7a33ff732acb677f6c remains untouched. Source `lib/programmes.ts` has eight entries and `app/experiences/[slug]/page.tsx` enumerates them with generateStaticParams; membership is exact, not a wildcard.

New release allows the hub and schools, campus, festivals, talent, inspire, production, entertainment, discovery detail paths only. No impact, contact/book, admin, dynamic events, checkout, private API, or scheduled jobs. The mobile dock is candidate-only on all nine documents, with native anchors and no false active selection. SSR tests compare the explicit allowlist with programme source. Workerd and Chromium gates now enumerate all nine static pages, require prefixed static assets, native document transitions and no viewport overflow or RSC.

Retained main runtime settings/binding are unchanged: UGT_PROGRAMME_RENDERER_RELEASE, UGT_PROGRAMME_RENDERER_ENABLED, PROGRAMME_RENDERER remain the first generation and only the two already-live documents. New generation requires independently named private Worker, unique 20-lowercase-hex release matching build prefix, UGT_PROGRAMME_RENDERER_NEXT_RELEASE and PROGRAMME_RENDERER_NEXT on the retained main, with UGT_PROGRAMME_RENDERER_NEXT_ENABLED default off (exact string true promotes). No namespace reuse. Both exact asset prefixes forward irrespective of either HTML flag; collision cannot steal the first prefix. Candidate failures fall back to retained current document if eligible and healthy, otherwise main's document fallback. Cookies/auth/body/query/flight remain stripped from candidate subrequests; existing middleware, main/Shop/Front assets, and data stay untouched.

Release only after exact source commit, fresh local build, reduced full immutable asset set, shared public asset hash comparison, local Workerd and real Chromium gates; compare actual old homepage transitions with retained fixture. Before promotion, deploy new private service (no public URL or credentials) separately and bind it in staged main while NEXT_ENABLED=false. Verify both generation assets, currently live old documents, prohibited paths and old main, then set only NEXT_ENABLED=true. Rollback only NEXT_ENABLED=false; both independent release IDs and bindings must remain available for already-open documents. Keep old enabled flag unchanged. Never overwrite old private Worker or old main asset inventory; no known enumeration API for historical main closure. Later third generation requires explicit new immutable retention slots rather than recycling a retained prefix.

Commands:
- node --test scripts/check-programme-renderer-routing.mjs
- node scripts/check-programme-renderer-navigation.mjs
- npx vitest run __tests__/programme-renderer-native-navigation.test.ts
- scripts/check-programme-renderer-workerd.mjs and scripts/check-programme-renderer-chromium.mjs using actual freshly compiled new private candidate; exact inputs documented in prior release record.

No live deployment, binding change, asset replacement, credentials or customer operations performed in this source-only branch. Actual build/Chromium and staged integration are required proof, not claimed here.


## January 1, 2027 verified generation 2 release and remaining work

**Release status:** Live, scoped to the nine exact programme documents at 09:51 EAT. The source-only statements above describe the original proposal, not the final deployment state. The earlier generation remains retained and serving its own versioned assets; no historical main, Shop, or Front asset inventory has been replaced.

### Source and fixture evidence

| Item | Evidence and limits |
| --- | --- |
| Booking safety | PR307, main `d6690c2258272ab62eea4357687d9fb6684be7e9`. 50 source checks, 17 actual Chromium form checks, five viewport widths and TypeScript 0 errors. Source/test only; this does **not** prove the live booking frontend was changed. |
| Generation 2 programme routing | PR308, main `c18105dcee99d49350783102253c606dee428b7d`. Exact candidate build source `5bc7bec386670e537783ad9514e3a6b38279daf7`; immutable namespace `/__ugt_r_5bc7bec386670e537783/_next/static/`. Existing release `0c7a33ff732acb677f6c` preserved. |
| Retained boundary integration | PR309, main `a117397a599a6d456296b1febdd961e3404a5af7`. Exact fixture uses both independently compiled private Workerd modules, verifies stage, promote, rollback and both HTML flags disabled, exact CSS/JS bytes, credentials/Flight stripping, bad marker and transport fallback, asset failure and collision guard; the underlying prior-main fetch is a sentinel, not actual main SSR. |
| Regression fixture repairs | PR310, file-only test corrections, main `3c1af05eecec3c4050f0d92841afc87593acb538`. Eight test-only fixture fixes; 21 original targeted failure cases now pass on reruns. The full regression suite was still running (session 14241) at this checkpoint; no new overall pass/fail count or blanket assertion is made. |

### Exact immutable private candidate

- Worker `urban-gang-tour-programme-5bc7bec386670e537783`, version `5e753297-29e4-4317-806a-d196bd9d59b8`, active 100%. Only ASSETS and release variable bound; public workers.dev and preview URLs disabled. No provider/session/database secrets or public API/operation access.
- Exact compiled module SHA-256 `82fec46c04c6c85102182ebbbabf2e5fed0e634fec8ba7db1db4320bd66e73bb`, 25,111,743 bytes.
- Immutable static asset manifest: 400 files, 5,902,866 bytes. 206 missing hashes uploaded in 19 batches; matching existing hashes retained. No old namespace overwritten.
- Actual local Workerd: all nine programme documents GET/HEAD/Flight-as-HTML; 28 exact referenced asset bytes verified, protected/unrelated candidate paths 404. Actual Chromium at 320/360/390/768/1366 px: all nine programme documents, no horizontal overflow, cross-build RSC, or browser errors. The fixture exercises isolated navigation and known public asset inputs, not all live APIs or physical devices.

### Main-worker stage, promotion, live evidence, rollback

| Phase | Exact version and verification |
| --- | --- |
| Stage | Main version `9f19dc36-c04f-46b1-aaeb-0b94c6e1db3d`, 100% traffic. Next HTML flag false; previous programme documents retained; 28 new and 28 old exact referenced assets verified. Old and new asset prefixes remained active before promotion. |
| Promotion | Main version `c3230836-4986-4fec-ad3e-adb45f76399b`, 100% traffic. Both HTML flags true. All 64 module hashes identical to stage, all 68 binding names inherited (including 53 secrets and one assets binding). No credential values read or recorded here. |
| Live readback | All nine canonical programme documents HTTP 200, generation 2 marker, no Set-Cookie, no-store/no-transform. Verified 28 new and eight retained old-generation exact assets. Home, book, and health returned HTTP 200; anonymous `/api/admin/me` returned HTTP 401. These statuses are not proof of successful booking submission, main homepage hydration, or authenticated admin operations. |
| Rollback | Exact staged version `9f19dc36-c04f-46b1-aaeb-0b94c6e1db3d` has both asset bindings and old HTML retained; reverting the new HTML activation preserves both immutable prefixes. Do not erase either namespace. |

Promoted main routing module SHA-256 `8776ca80f6bc4ce5eea8aff1ebb158e8570ec74f20770ede6093c056f5ca8e08`; paths module SHA-256 `4744f781cfd05674eb058792e3f410540ef5c06450cf045da61fdb5e31dc0853`.

The nine live paths are `/experiences`, `/experiences/schools`, `/experiences/campus`, `/experiences/festivals`, `/experiences/talent`, `/experiences/inspire`, `/experiences/production`, `/experiences/entertainment`, and `/experiences/discovery`. The scope does not include impact, account, checkout, bookings, admin, dynamic event inventory, or any private API.

### Remaining release and verification gates

- Booking UI and safeguards: PR307 is source-tested only; do not report live booking changes, real submissions, or booking confirmation until a separately authorized and verified release.
- Main homepage and other original public documents: live status was checked and prior homepage-to-programme navigation evidence remains valid for the earlier fixture; current full main SSR/client bundle replacement is not authorized or proven. Existing immutable asset closure cannot be enumerated. No general main asset manifest replacement.
- Full active-source/browser regression suite: ongoing at this evidence checkpoint. Record actual final counts, failures/retired expectations and any additional verified repairs separately; do not claim all tests passed from targeted reruns.
- No real customer/payment writes, provider communications or paid-service changes made by this release. Protected data and credentials retained; only exact public static programme rendering was promoted. User informed at 09:51 EAT.
