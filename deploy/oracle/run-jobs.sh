#!/usr/bin/env bash
# The server's scheduler uses the same job list and schedule as its release.
set -euo pipefail
set -a
. /etc/ugt/ugt.env
set +a

# The lock is owned by the ugt account and follows the host, not a release.
exec flock -n /srv/ugt/storage/.scheduled-tick.lock bash -o pipefail -c '
  /opt/node/bin/node /srv/ugt/current/deploy/oracle/run-scheduled-tick.mjs 2>&1 |
    logger -t ugt-jobs
'
