// The Worker cron and the loopback Node scheduler share the same job list.
// UGT_JOB_RUNNER=local-node assigns HTTP job execution to the Node host.
// Everything is decided from controller.scheduledTime, the minute the cron
// was due, so a late or repeated invocation of the same tick makes the same
// choices.
//
//   every tick            urban-news ({"job":"publisher"}); the route's own
//                         Postgres lease turns an overlap into news_job_busy.
//   every 15-minute slot  the five site jobs and the public-news KV copy (kept
//                         at 15 minutes even on a */5 cron: KV allows 1,000
//                         writes a day).
//   every 30-minute slot  only when GH_DISPATCH_TOKEN is set: a
//                         workflow_dispatch of news-source-refresh.yml. The
//                         workflow's concurrency group (public-news-snapshot)
//                         absorbs any overlap; no Durable Object or KV lock.
//
// A slot is due on the first tick inside its window: minute-of-window below
// SLOT_TOLERANCE_MINUTES. That is exactly one tick per window for a */5 or */15
// cron (offset or not).

export const NEWS_JOB = 'urban-news';
export const SITE_JOBS = ['payment-reconcile', 'ticket-sweeper', 'editorial', 'email-delivery', 'content-announcements', 'magazine', 'search-console'];
export const SLOT_TOLERANCE_MINUTES = 5;
export const GITHUB_DISPATCH_URL = 'https://api.github.com/repos/eugineous/urban-gang-tour-/actions/workflows/news-source-refresh.yml/dispatches';
const SELF_ORIGIN = 'https://urbangangtour.co.ke';
// Each self-binding call also opens downstream connections; keep room for them.
const CONCURRENCY = 2;
const CODE = /^[a-z0-9_]{1,64}$/;

/**
 * Which work is due at this tick. Without a usable scheduledTime (a manual or
 * test invocation) the 15-minute work runs and the GitHub dispatch does not:
 * a dispatch needs a deterministic slot.
 */
export function scheduleSlot(scheduledTime) {
  if (typeof scheduledTime !== 'number' || !Number.isFinite(scheduledTime)) {
    return { minute: null, news: true, every15: true, every30: false };
  }
  const minute = Math.floor(scheduledTime / 60_000);
  return {
    minute,
    news: true,
    every15: minute % 15 < SLOT_TOLERANCE_MINUTES,
    every30: minute % 30 < SLOT_TOLERANCE_MINUTES,
  };
}

/** A short machine code from a job's JSON body; never any other text. */
export function responseCode(text) {
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object') return null;
    for (const key of ['code', 'error']) {
      if (typeof data[key] === 'string' && CODE.test(data[key])) return data[key];
    }
  } catch { /* not JSON: no code */ }
  return null;
}

/**
 * ok | skipped | failed. A job the owner switched off (503 *_disabled or
 * *_not_configured) and a pass that found the lease held (news_job_busy) are
 * skips, not failures.
 */
export function classifyJobResult(status, code) {
  const switchedOff = typeof code === 'string' && /(?:^|_)(?:disabled|not_configured)$/.test(code);
  if (status >= 200 && status < 300) return code === 'news_job_busy' || switchedOff ? 'skipped' : 'ok';
  if (status === 503 && switchedOff) return 'skipped';
  return 'failed';
}

async function selfJob(job, env) {
  try {
    const news = job === NEWS_JOB;
    const response = await env.WORKER_SELF_REFERENCE.fetch(new Request(SELF_ORIGIN + '/api/internal/cron/' + job, {
      method: 'POST',
      headers: news ? { 'x-ugt-cron': env.UGT_CRON_SECRET, 'content-type': 'application/json' } : { 'x-ugt-cron': env.UGT_CRON_SECRET },
      ...(news ? { body: JSON.stringify({ job: 'publisher' }) } : {}),
    }));
    // Job bodies are small count/code JSON. Read it for the code, then drop it.
    const code = responseCode(await response.text().catch(() => ''));
    const outcome = classifyJobResult(response.status, code);
    if (outcome === 'failed') console.warn('[scheduled-job]', job, 'http_failure', response.status, code ?? 'no_code');
    else console.log('[scheduled-job]', job, outcome, response.status, code ?? 'no_code');
    return outcome;
  } catch {
    console.warn('[scheduled-job]', job, 'transport_failure');
    return 'failed';
  }
}

async function githubDispatch(env) {
  const job = 'github-dispatch';
  try {
    const response = await fetch(GITHUB_DISPATCH_URL, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.GH_DISPATCH_TOKEN,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'site-scheduler',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'main' }),
    });
    await response.arrayBuffer().catch(() => undefined);
    if (response.ok) { console.log('[scheduled-job]', job, 'ok', response.status, 'no_code'); return 'ok'; }
    console.warn('[scheduled-job]', job, 'http_failure', response.status, 'no_code');
    return 'failed';
  } catch {
    console.warn('[scheduled-job]', job, 'transport_failure');
    return 'failed';
  }
}

function keepAlive(ctx, promise) {
  try { if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(promise); }
  catch { /* the handler still awaits every promise below */ }
  return promise;
}

/**
 * Run one tick. Every job runs on its own (each registered with
 * ctx.waitUntil); a failure never stops another job. Throws
 * 'scheduled_job_failed' only after everything has finished, and only when a
 * job really failed.
 */
export async function runScheduledTick(controller, env, ctx, { mirror = () => Promise.resolve(), runJobs = true } = {}) {
  const slot = scheduleSlot(controller?.scheduledTime);
  const outcomes = [];
  const configured = runJobs && Boolean(env.UGT_CRON_SECRET && env.WORKER_SELF_REFERENCE);
  const queue = configured ? [...(slot.news ? [NEWS_JOB] : []), ...(slot.every15 ? SITE_JOBS : [])] : [];
  const lanes = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) outcomes.push(await keepAlive(ctx, selfJob(job, env)));
  });
  const work = [...lanes];
  if (slot.every30 && env.GH_DISPATCH_TOKEN) work.push(keepAlive(ctx, githubDispatch(env).then(outcome => { outcomes.push(outcome); })));
  await Promise.all(work);
  if (slot.every15) await mirror();
  if (outcomes.includes('failed')) throw new Error('scheduled_job_failed');
}
