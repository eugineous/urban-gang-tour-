#!/usr/bin/env bash
# The server's own scheduler: runs the site's internal jobs locally every 15
# minutes (see ugt-jobs.cron). The GitHub Actions schedule does the same over
# HTTPS as a backup; every job is lease/lock protected, so overlaps are safe.
set -uo pipefail
set -a; . /etc/ugt/ugt.env; set +a
[ -n "${UGT_CRON_SECRET:-}" ] || { logger -t ugt-jobs "UGT_CRON_SECRET missing"; exit 1; }

for job in payment-reconcile urban-news ticket-sweeper editorial email-delivery content-announcements; do
  code=$(curl -sS -o /tmp/ugt-job.out -w '%{http_code}' --max-time 120 -X POST \
    -H "x-ugt-cron: $UGT_CRON_SECRET" "http://127.0.0.1:3000/api/internal/cron/$job" 2>/dev/null || echo 000)
  logger -t ugt-jobs "$job HTTP $code $(head -c 200 /tmp/ugt-job.out 2>/dev/null)"
done
rm -f /tmp/ugt-job.out
