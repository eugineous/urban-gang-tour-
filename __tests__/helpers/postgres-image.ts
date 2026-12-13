// CI uses its pinned Postgres version. For offline development, support the
// cached 17 image and put the disposable cluster on a bounded memory disk.
// Both paths use the fixture's network-none isolation and fixed local socket.
export const fixturePostgresArgs = process.env.UGT_FIXTURE_POSTGRES_MAJOR === '17'
  ? ['--tmpfs', '/var/lib/postgresql/data:rw,size=160m', 'postgres:17-alpine']
  : ['postgres:16-alpine'];
