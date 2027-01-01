# Owner-approved Control Room release — 2027-01-01

**Live 13:54 UTC / 16:54 EAT**. Main source merge 93a402949c4d56129fab760f42553015e3fccaa0. Cloudflare deployment `37ffd1c9-0335-4392-b1f4-948e28ddc207` version `20993f25-00fb-49b9-91f4-174dd116e2a2` at 100%. Previous rollback `04a43ac7-22c6-4040-ade9-d6c3c3755965`.

- PR316 Trivia retirement: 42 focused tests, TypeScript, Workerd and 4 Chromium widths passed; compare full test names vs exact unchanged base, **zero new failures** (existing 45 failing tests remain). Candidate https://github.com/eugineous/urban-gang-tour-/actions/runs/53146286455; base https://github.com/eugineous/urban-gang-tour-/actions/runs/53146969978.
- PR317 compact Overview: six source verification suites and actual Chromium at 320/390/768/1280; stale/unknown data isolated; 44px touch controls; exact four bounded reads; legacy Trivia link suppressed. https://github.com/eugineous/urban-gang-tour-/actions/runs/53146836758. Synthetic preview, not actual company amounts.
- PR318 single-control activation: 37 tests, actual Workerd gateway/DO/OAuth/atomic access, Chromium 4 widths, retained mail/social/triage/publication checks. https://github.com/eugineous/urban-gang-tour-/actions/runs/53146652992. Owner consent and external-send approval remain necessary; no provider mutations made during release.

### Production compatibility
Exact active 68 module hashes before upload; 10 replacements and one added module (69 total). 76 bindings and 64 free-plan variables, asset metadata, compatibility, migration tag and named Durable Object handlers identical. New exact module SHA256:
- `ugt-workspaces-runtime.mjs`: `7ac2cd4b37ac11dee663db55506f4bf33b28f761fe759def02a31545391588c2`
- `control-workspaces/finance-summary.mjs`: `e9d170d2c73d7b63bb23a04bfa6fb1f4c9b708028335bd6329ebbaee056bf363`
- `activity-timeline/service.mjs`: `5587e3c3bb377aa799373420691b1d142ab2ba9008216c4bc11414d98df4cc7b`
- `commerce-workspaces/dashboard.mjs`: `63d7d5bc49a859a12ab9254b1f675e3cbfb6ea76d45c7cdbd7b251b0bd03f5b2`
- `control-workspaces/daily-overview.mjs`: `c65c981443124d6ac4e8970f73a5e953eb64a8453193486b36ed202a2b4d1f83`
- `fan-trivia-bridge.mjs`: `962051b8e9989851b8b8bfe18087b0be5da014ee8d47f4797b56d687f71b3942`
- `mail/gateway.mjs`: `0afea6716282303c723eaedf537f781da508ab37847190bb89bed3f00c94b0c2`
- `tour-public.mjs`: `3160b202a055b6d6e9c544f35d4162b07a627e581d9c5eabe50ce8e6fff6220f`
- `installed-app-assets.mjs`: `7ba76c57fa3aca16e115ee54c1786269e512635b6acdfb82f2272d2dbf44ffd1`
- `control-room.mjs`: `77e63e1f5452ae202b0cd58f6efc6cd6f28c0fa9689475795844d763ea54edff`
- `ugt-ai-ops-runtime.mjs`: `7dde3f5ad8e2db40929db172028c384aa69a3c6b14732a8f93131cf2ef2b734a`

### Live checks
- Homepage 200, original approved home generation 4ed72b88912f2b37f9da, retirement stylesheet present, booking 559a6e315948e51082c6 and programme 5bc7bec386670e537783 retained.
- Events, shop, schools HTTP200; public health/events/products/gallery and OAuth discovery valid JSON200.
- /play, /trivia, /api/trivia, /api/admin/trivia, /fan-trivia-invite.js HTTP410. /admin/trivia redirects 302 to /admin?workspace=social. Retirement CSS 200, public links hidden. No durable data deleted.
- /admin/ai-ops and /admin/social anonymous 303 sign-in redirects; anonymous MCP tools/list 401.
- Owner-authenticated live data and provider writes not exercised in production; no real test sends or charges. Direct private ChatGPT connector consent still required.
- No paid service or plan change.
