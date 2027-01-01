# Urban Gang Tour

Urban Gang Tour produces live events across Kenya. Visitors can find events, browse tour galleries, shop, learn about the team and contact the organisers. Customers can recover tickets at `/my-tickets` and check orders at `/orders/track`.

## Run the website locally

Use Node.js 24 and npm in a clean checkout. The public empty states and route checks work without database, payment or messaging credentials.

```sh
npm ci
npm run dev:doctor
npm run dev:app
```

Open the loopback address printed after **Urban Gang Tour app ready**. The first address belongs to the underlying Next.js server. The app address includes the installed app, retired-route protection and public routing rules. Plain `npm run dev` bypasses those Worker rules.

## Check changes

```sh
node scripts/check-tour-public.mjs
node scripts/check-operational-scheduler.mjs
node scripts/check-supabase-worker.mjs
npm run dev:smoke
npm run build
```

The smoke test runs an isolated local app without project secrets. It checks public pages, protected endpoints and closed routes. The scheduler test simulates internal responses. Neither verifies a live transaction. General news publishing is retired. Keep historical staff records private.

## Data and releases

Use [.env.local.example](.env.local.example) for the list of optional settings. Keep credentials out of source control. Read the [database guide](docs/reconstruction-2027/supabase.md) and [recovery procedure](docs/reconstruction-2027/recovery.md) before any migration. Never direct local tests at production.

The release target is Cloudflare from GitHub main. A Next.js build alone does not update the deployed Worker. Verify the active commerce bundle, service bindings, payment callbacks and rollback path before switching traffic.

[Reconstruction plan](docs/reconstruction-2027/README.md) · [Route inventory](docs/reconstruction-2027/routes.md) · [Delivery and verification](docs/reconstruction-2027/delivery.md)
