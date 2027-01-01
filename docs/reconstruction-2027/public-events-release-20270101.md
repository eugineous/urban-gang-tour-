# Public Events precision release — January 1 2027

Owner-approved visual preview. Draft PR322 merged at 8dec0e4c79529d27065b494951f540bd183a5cf0; final active source c1651b502a3279472f4f9281ead299418eed0208. Independent CI https://github.com/eugineous/urban-gang-tour-/actions/runs/53153026147 completed successfully, private-runtime earlier CI 53152527555 passed. Local actual packaged Chromium 320/390/768/1366 all passed, 13 published artworks decoded and 16 actual archived records, native search/period/list filters, no fake prices.

Private Events Worker version e0bb63fa-2a9d-45fb-8619-03308784dbf0 (25,215,724 bytes; SHA256 0d67d1e2c7f6a459412926649a45d0e57496d98ba2d122c8f9f2b85e90b82481); 397 immutable assets, 5,934,896 bytes; workers.dev and preview URLs disabled, only ASSETS and LIVE_CATALOGUE service binding, no DB credentials. Stage e1ce989e-5df2-4111-9f7c-3302b5781d80 retains old Events HTML and new pinned assets for rollback.

Live at 14:43 UTC (17:43 EAT): version d42610f9-a5cb-401c-9849-e07fb55e34e0 deployment ec19ca3d-d47b-4fa9-80c3-b7bd915c287d, 100% traffic. 71 exact modules, 77 bindings including one new EVENTS_RENDERER service, 64 variables unchanged, no billing changes. Stage→promote changed only compiled event enable flag.

Live /events 200, x-ugt-events-renderer e6561ef02143d7ea5a72, 27 referenced assets exact BLAKE3 content/extension matches. Native query search/date and list view route 200, legacy event query retained main. Homepage, booking, shop, schools, public health/catalogue/gallery and OAuth discovery remained healthy. No real purchases, sends, or data deletion. Rollback to stage retains both asset generations.
