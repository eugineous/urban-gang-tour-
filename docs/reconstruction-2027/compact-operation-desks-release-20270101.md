# Compact Control Room desks release — Jan 1 2027

Owner explicitly approved previews at 17:12 EAT. Main merge `ecba8b78f766075249df0109a8cf287bafb1dba7`; production version `e0845866-6dcd-476f-831c-890386f22d72`, deployment `89be6ce3-1f23-4802-9b7a-930585bb27ad` at 100%, prior rollback `20993f25-00fb-49b9-91f4-174dd116e2a2`.

PR319 exact final head 04e8f55ea755cc337c69951784ff62282c8fb801; CI https://github.com/eugineous/urban-gang-tour-/actions/runs/53149501234 and exact-runtime Node/Chromium at 320/390/768/1280 passed. Compact event/ticket tabs, status timestamps, evidence-aware attention queue, existing catalogue filters and direct gate/receipt/order links. Receipt/hold status not invented.

PR320 exact head 7c27426ea874f86c551e3e3b79a7d6e25b92a11c; CI https://github.com/eugineous/urban-gang-tour-/actions/runs/53149454066 passed 25 offline checks and both browser suites at four widths; compact split Social/Mail inboxes with source status, action-needed counts, retained activity, original mail branding, existing authorization and review.

69 modules verified before stage, 10 exact replacements, 76 bindings, 64 free-plan variables, asset metadata, compatibility flags, migration tag and handlers unchanged.
- ugt-event-desk-runtime.mjs: fb991457847710a20bfd4166256631842855495aeb88996c27f63dd973295c05
- commerce-workspaces/dashboard.mjs: 0d76842f247ef51273b815b9a749e2d97d5e88dce40b206729d63b9115334cd6
- social/conversation-desk.mjs: a0834b382dfb63487f1981d6efbdb59ce08fdc6d22f486b3f2d5c73c6a2d2cc7
- social/conversation-desk-screen.mjs: d793374ce626e748f78f2a1729f34afed7adfe9e5eb15ce8f7b57435c9a1c164
- social/screen.mjs: 879d5d7259d5037ef398c23a70315423158c8f9518d6535b08f1937c58e123c3
- social/service.mjs: a98c6b965a3f65b31d3b14c18cdc21f7c21fc55856c1e2c626793dfcf009a334
- mail/gateway.mjs: 64e9fb3f165df41db29d9776d6d45cfc9df234fb377f49864036bab5650d1f6c
- mail/service.mjs: ee2ca6beae8b91999a746ae18ac7966f7b58d5f89dd1f7a5fe8bc4b8709093db
- mail/screen.mjs: 6412d4416392756ede105bef8ee584cd5fa84452d3d9f845b356cef6c27a6257
- mail/ui.mjs: ad98b98c2f4de94cc395e6d719675894a6619dcc017eec1195d68b62aae4ba7c

Live verification: root 200 original home 4ed72b88912f2b37f9da, booking 200 559a6e315948e51082c6, schools 200 programme5bc7..., events, shop, admin events shell 200. Anonymous standalone owner ticketing GET 404 intentionally hidden; ticket snapshot401; Mail/Social/AI Ops 303 signin; anonymous MCP401; health/events/products/gallery and OAuth discovery valid JSON200; trivia remains 410. No authenticated production provider action or real transaction exercised. No paid plan change.
