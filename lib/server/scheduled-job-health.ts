import {q} from './db';

const JOBS = [
  ['payment-reconcile', 'Payment reconciliation'],
  ['ticket-sweeper', 'Ticket sweeper'],
  ['email-delivery', 'Email delivery job'],
  ['editorial', 'Scheduled stories'],
  ['urban-news', 'News engine jobs'],
  ['search-console', 'Search Console'],
  ['news-upkeep', 'Story pictures and expiry'],
  ['news-scout', 'Source scout'],
  ['content-announcements', 'Story announcements'],
  ['magazine', 'Magazine'],
] as const;

const MAX_RUNNING_MS = 15 * 60_000;
const MAX_STALE_MS = 45 * 60_000;
const EAT = 'Africa/Nairobi';

type Run = {
  job: string;
  outcome: string;
  code: string | null;
  started_at: string;
  finished_at: string | null;
};

export type ScheduledJobHealth = {
  key: string;
  label: string;
  state: 'ok' | 'attention' | 'unavailable' | 'running' | 'off';
  detail: string;
};

const timeLabel = new Intl.DateTimeFormat('en-KE', {
  timeZone: EAT, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

export function summarizeScheduledJobs(runs: Run[], now: number): ScheduledJobHealth[] {
  const latest = new Map(runs.map(run => [run.job, run]));
  return JOBS.map(([key, label]) => {
    const run = latest.get(key);
    const started = run ? Date.parse(run.started_at) : NaN;
    const finished = run?.finished_at ? Date.parse(run.finished_at) : NaN;
    if (!run || !Number.isFinite(started)) return {key, label, state: 'unavailable', detail: 'No recent run recorded.'};

    const when = timeLabel.format(started);
    const age = now - started;
    if (!Number.isFinite(finished)) {
      return age >= MAX_RUNNING_MS
        ? {key, label, state: 'attention', detail: `Started ${when}. Completion was never recorded.`}
        : {key, label, state: 'running', detail: `Started ${when}. Waiting for completion.`};
    }

    const code = run.code && /^[a-z0-9_]{1,64}$/.test(run.code) ? run.code : null;
    if (run.outcome === 'failed' || run.outcome === 'held') {
      return {key, label, state: 'attention', detail: `Last run ${run.outcome} ${when}${code ? ` (${code.replaceAll('_', ' ')})` : ''}.`};
    }
    if (run.outcome === 'skipped' && code && /(?:^|_)(disabled|not_configured)$/.test(code)) {
      return {key, label, state: 'off', detail: code.endsWith('not_configured') ? 'Setup required.' : 'Switched off.'};
    }
    if (run.outcome !== 'succeeded' && run.outcome !== 'skipped') {
      return {key, label, state: 'unavailable', detail: 'Recorded outcome is unavailable.'};
    }
    if (run.outcome === 'skipped') {
      return {key, label, state: 'unavailable', detail: `Last run skipped ${when}${code ? ` (${code.replaceAll('_', ' ')})` : ''}.`};
    }

    // The deployed newsroom pauses its publisher between 8 p.m. and 6 a.m. EAT.
    const nairobiHour = (new Date(now).getUTCHours() + 3) % 24;
    const overnight = key === 'urban-news' && (nairobiHour < 6 || nairobiHour >= 20);
    const late = now - finished > MAX_STALE_MS && !overnight;
    return late
      ? {key, label, state: 'attention', detail: `Last completed ${timeLabel.format(finished)}. A recent run is overdue.`}
      : {key, label, state: 'ok', detail: `Last completed ${timeLabel.format(finished)}.`};
  });
}

export async function scheduledJobHealth(): Promise<ScheduledJobHealth[]> {
  const runs = await q<Run>(`
    SELECT DISTINCT ON (job) job,outcome,code,started_at,finished_at
    FROM automation_job_runs
    WHERE job = ANY($1::text[]) AND started_at >= clock_timestamp() - interval '7 days'
    ORDER BY job, started_at DESC, id DESC
  `, [JOBS.map(([job]) => job)]);
  return summarizeScheduledJobs(runs, Date.now());
}
