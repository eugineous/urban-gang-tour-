import {hasDb} from '@/lib/server/db';
import {clientIp,rateLimit} from '@/lib/server/ratelimit';
import {scheduledJobHealth} from '@/lib/server/scheduled-job-health';
import {isSuperAdmin,verifyAdminSession} from '@/lib/server/session';

export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store'};

// Owner-only status metadata. No job payloads, customer data or manual execution.
export async function GET(req: Request) {
  if (!await verifyAdminSession(req) || !isSuperAdmin(req)) {
    return Response.json({error:'forbidden'}, {status:403, headers});
  }
  if (!rateLimit('scheduled-job-health:'+clientIp(req),60,60_000,req)) {
    return Response.json({error:'too_many_requests'}, {status:429, headers});
  }
  if (!hasDb()) return Response.json({error:'scheduled_job_health_unavailable'}, {status:503, headers});
  try {
    return Response.json({ok:true, jobs:await scheduledJobHealth()}, {headers});
  } catch {
    return Response.json({error:'scheduled_job_health_unavailable'}, {status:503, headers});
  }
}
