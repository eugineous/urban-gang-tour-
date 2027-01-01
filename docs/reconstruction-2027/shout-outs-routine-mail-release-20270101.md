# Routine inbox replies and compact TV Shout-outs — 2027-01-01

Owner authorized deployment at 17:58 EAT after seeing the revised previews. No approved public routes or records were removed.

## Release evidence
- Routine email PR #323 head 94b553bd790728386d46821fa8e0a2e8b16f7169, CI 53154175723 success (26 offline tests, 2 four-width Chromium suites, exact reproducible bundle). Merge c2a6046e93d9945aa7d106c69066ef37cb3d0a23. Worker version 9530a3fd-9ac0-4073-8a8e-6a95af2dc253, deployment 839e1fef-22b0-42ef-8553-3c93191627a9.
- Shout-outs PR #321 approved runtime unchanged after merging latest main into draft; exact head f6cae159f5b8a88ee514046dba312772c4906a66, CI 53155510096 success; merge 8c29c4aecfb0538fd11041dcb82854202ada65c8. Worker active version c6fffc91-fc71-4840-be04-29a846007801, deployment d88af4e1-0ea4-48a5-8942-1d125e2568b0, 100%.
- 71→72→74 modules; exact unchanged bytes for all unrelated modules. 77 bindings (64 variables), asset runtime, compatibility, migrations and named handlers identical across versions. No billing change. Rollback to 9530a3fd if Shout-outs defect; previous baseline d42610f9-a5cb-401c-9849-e07fb55e34e0 for routine-mail defect, only after checking subsequent deployments.

## Exact changed active modules
- mail/providers.mjs: 26540 bytes, SHA256 e9b732ff4ca1fb2fcf94c0b29d845b27f30f12b3ac0289c8d43ff0ca052c075b
- mail/routine-reply.mjs: 16025 bytes, SHA256 3b4ab558d108ee716855a77e075042299b90c9e85e0b01a0c714d7e12e2fe2cd
- mail/service.mjs: 26740 bytes, SHA256 c49dbc386f6d02e18dd5247981dc4946d24b05478becb9d7a5519425adc48e20
- mail/ui.mjs: 41282 bytes, SHA256 59957952f19c55525ce7ad278577c1b015c66135dc86a53ba0736024a1988f1b
- social/conversation-desk.mjs: 5206 bytes, SHA256 4bb9dcd65aa18254ef29d338633b3cbe13f609f18e1749e51790a2e1faaaee7b
- social/gateway.mjs: 7617 bytes, SHA256 50a2e1b49979ecb3ce0815d231ec0a528ccb8cdbb4c6c717aa6ac6f7caee6e66
- social/screen.mjs: 46703 bytes, SHA256 c34520eae33f744a76a4e8678ed5ed61b177261c6d172251418326415c1a4cb0
- social/service.mjs: 73798 bytes, SHA256 33164a53043adb704a4a04df87feaa30d9ac30de6a73bd3c1ec049d996b9d570
- social/shout-outs-screen.mjs: 22993 bytes, SHA256 7aba4b99c42d06e47935340b8f0b29061f23bb902fd7367077d79fdc9e867822
- social/shout-outs.mjs: 11125 bytes, SHA256 c9cd7b649a1e3ad81b81b0b98910db2aa5cfe2bbd1878329ed552e42c3003e19
- ugt-ai-ops-runtime.mjs: 99204 bytes, SHA256 d5f17b20a3bd9433ae2eafaa3887bf7c28414b50c3f375e10f652da9ff56c928

## Live checks
HTTP 200: /, /events, /book, /shop, /experiences/schools, three public catalogue APIs and both OAuth discovery endpoints. Admin Mail, AI Ops, Social and Shout-outs redirect unauthenticated requests; unauthenticated MCP tools/list POST HTTP 401. No authenticated real fan content or real sends accessed. No fabricated records. Shout-outs source supports two-tap confirmation, pin/unpin important archive and EAT show date; validated in synthetic browser fixtures. Routine mail sending defaults off until explicit per-mailbox grant and ChatGPT consent; direct private plugin still not installed at 18:00 EAT. No real messages sent. OAuth consent copy clarification is a separate upcoming patch, before activating routine sends.

Gallery PR #324 preview delivered separately; not deployed without owner approval.
