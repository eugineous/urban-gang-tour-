# Urban Gang Tour full flow sweep

## Local mobile checks

From the application root, run `npm run dev:app` and open the URL printed after “Urban Gang Tour app ready”. That listener runs the installed app and public Worker routing in front of Next.js. Use it instead of the temporary Next port. Restart it after editing worker modules.

Trivia was retired on 1 January 2027. Run `node scripts/check-trivia-retirement.mjs` and `node scripts/check-trivia-retirement-browser.mjs` to verify closed routes, historical storage isolation, surviving membership assets and the retained renderer at mobile/desktop widths. No live service or provider writes are performed. Run `npm run dev:smoke` separately for the isolated route checks.

## Production bundle checks

Uses TesterArmy's `e2e` SDK and `@e2e-dev/web` browser engine from https://github.com/tester-army/e2e. Deterministic assertions need no AI model or paid provider; telemetry is disabled for these runs.

1. From the application root run `npm run cf:build`, then `node scripts/prepare-flow-runtime.mjs /tmp/ugt-flow-runtime`. Start the direct Miniflare runtime using the command it prints. Preparation performs a dry-run bundle only; it never deploys. The frozen copy avoids source watchers, and direct Miniflare avoids the Wrangler preview proxy crash observed during this sweep.
2. From this folder run `npm ci` and start a fresh Chromium profile in a separate terminal with `chromium --headless --no-sandbox --remote-debugging-port=9224 --user-data-dir=/tmp/ugt-flow-browser`.
3. Run `E2E_TELEMETRY_DISABLED=1 npx e2e run --output results`.

Do not reuse a browser profile carrying a previous run’s service workers: the SDK can attach to a stale worker target during the first homepage snapshot. A fresh CDP browser resolves that test-adapter failure. Keep service-worker unit coverage and native browser checks separate.

Targets: 390, 820 and 1440 pixels. All backend writes are intercepted with fictional data or blocked. This suite verifies browser interactions and access UI, not a real bank charge or delivery to an inbox. Actual server ownership, signature, settlement and inventory boundaries are covered separately by the root Vitest suite. Full route/link inventory: `node scripts/full-flow-inventory.mjs` from the root. Run `scripts/live-commerce-regression.mjs`, existing auth, admin and Reels regression scripts alongside this suite; their fixtures protect the real backend.

For Safari-engine coverage install the matching Playwright WebKit browser and its system libraries, then run `node scripts/safari-flow-smoke.mjs` from the application root. Device widths simulate layouts; they do not substitute for physical iOS/Android device checks.

## Mobile and desktop layout checks

After preparing a fresh Worker as above, start it with `FLOW_OFFLINE=1 node scripts/serve-flow-runtime.mjs /tmp/ugt-flow-runtime` to simulate upstream outages. In a separate terminal from the application root run `node scripts/check-page-layouts.mjs`. Set `CHROMIUM_PATH` if using a system Chromium. Both commands use loopback port 4184 by default and accept `FLOW_PORT`.

The check discovers static page routes and exercises selected dynamic routes, the installed app entry and retired trivia responses. It checks a 320px standalone mobile simulation and a 1440px desktop for error screens, script errors, broken local assets and overflow. Staff pages are checked signed out. Run the interaction tests separately.
