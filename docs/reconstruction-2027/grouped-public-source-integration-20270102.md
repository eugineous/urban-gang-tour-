# Grouped public source integration — staged defaults

This source candidate stacks the tested About/host/magazine work, static Partnerships/Media, and exact public utility shell fix on the latest original main 3c5cdec976a3004147efe1e5a77e7d663cc31f31. Between the PR340 merge base 16a56f911b6d83287d512be5ff33fef4ff854127 and main, only delivery docs and Meta/social modules/tests changed. Those changes remain untouched. PR336 was based 48362b75 (one later docs commit). No data, business permissions, billing or live provider changes.

Source inputs:
- PR340 e08128c01c44e5567b875c7d72f0cfc7ed49bc73 includes PR334/337 About and PR338 host/Magazine integration. Published-only CMS/SEO and approved event projection or canonical fallback; no buyer/library/issue body or checkout change.
- PR339 23fbf614bc045a3db2d5e4f0973f4cb0b28368c3 static Partnerships and Media.
- PR336 3d1288256b5e1643bad79ef643057572f5917260 exact six utility document scopes.
- Composite tested fixture 322b457bd100a84fe93190a86fc3012934a91f0d, CI 53201460020. Source applies the exact same outer wrapper order, new renderer defaults and releases as the fixture. The canonical source tour-public.mjs uses original main source, not compiled deployed bytes. Worker source injects existing gallery-engagement/runtime.ts runtimeQuery into both trusted projection wrappers. No new DB binding or public arbitrary SQL. New renderer documents default disabled; asset prefixes remain available where bindings are provided.
- next.config.mjs is exact PR340 bytes and retains existing programme release packaging (used by Services) with /__ugt_r_ prefix, plus dedicated About/Dynamic prefixes. Services test adapter uses explicit constructor enable/id options consistent with the exact composite tested source rather than adding environment variables.

Existing evidence and limits:
- PR336 candidate CI 53197800442 job164737745017 passed actual Workerd + 18 Chromium responsive views across six anonymous utility routes. Exact merge-base CI 53198919249 job164741304229 showed identical source suite failures: both 4585 passed / 44 failed / 359 skipped; every normalized failing test hierarchy matched, zero candidate-only and zero baseline-only failures. Whole suite remains red; no full green claim.
- Prior active production CF12ba4a9b-2919-4c3d-97ff-166875bc658e deployd32440f5-7c2e-4a6a-9824-ff974f655014, 82 modules/78 bindings at observed checkpoint. Actual live stage, active records, private renderer package versions, asset hashes, bindings, rollback and production route checks are independent deployment gates. Source branch itself is not proof of publication.
