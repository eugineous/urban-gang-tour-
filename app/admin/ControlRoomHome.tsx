'use client';

import { useEffect, useState } from 'react';
import { fetchWithTimeout } from '@/lib/client/fetch-with-timeout';
import type { ScheduledJobHealth } from '@/lib/server/scheduled-job-health';

// Control Room home. Every figure here comes from an existing admin endpoint
// the signed-in account is already allowed to read; a card whose source is
// missing, forbidden or failing says so instead of showing a made-up zero.
//
// Sources (all GET, all server-gated):
//   /api/admin/data?view=stats|worklist      any admin (server filters fields)
//   /api/admin/data?view=today               'orders' perm (aggregate only)
//   /api/admin/urban-news?stage=review       'content' perm
//   /api/admin/urban-news?view=engine        'content' perm
//   /api/admin/email-delivery                super_admin
//   /api/admin/scheduled-jobs                super_admin

type Scope = 'super_admin' | 'crew_admin';
type Props = { stats: any; scope?: Scope; perms: string[]; onOpen: (tab: string) => void };

type QueueItem = { key: string; label: string; target: string; count: number };
type QueueSource = { key: string; label: string; state: 'ready' | 'unavailable' };
type Queue = { period: string; generatedAt: string; items: QueueItem[]; sources: QueueSource[] };

type Load<T> = { state: 'off' | 'loading' | 'ready' | 'error'; data?: T };
const JOB_STATES = new Set(['ok', 'attention', 'unavailable', 'running', 'off']);
export function parseScheduledHealth(data: unknown): ScheduledJobHealth[] | null {
  if (!object(data) || data.ok !== true || !Array.isArray(data.jobs) || !data.jobs.length) return null;
  return data.jobs.every((job) => object(job) && typeof job.key === 'string' && typeof job.label === 'string'
    && typeof job.detail === 'string' && typeof job.state === 'string' && JOB_STATES.has(job.state))
    ? data.jobs as ScheduledJobHealth[] : null;
}

export const EAT = 'Africa/Nairobi';
const ORDER_WINDOW = 500;
const TICKET_WINDOW = 2000;
const PAID = new Set(['paid', 'fulfilled']);

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const nullableCount = (value: unknown): number | null => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null);
const count = (value: unknown) => nullableCount(value) ?? 0;
const n = (value: unknown) => Number(value || 0).toLocaleString('en-KE');

/** Calendar day in East Africa Time as YYYY-MM-DD, or null for an unreadable timestamp. */
export function eatDay(value: Date | string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: EAT, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function greetingFor(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: EAT, hour: '2-digit', hourCycle: 'h23' }).format(now));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export type TodaySales = {
  day: string;
  paidOrders: number;
  revenue: number;
  pendingOrders: number;
  ticketsIssued: number | null;
  complimentaryTickets: number | null;
  partial: boolean;
};

/**
 * Today's sales from the Orders ledger rows the admin already reads.
 * Revenue counts paid or fulfilled orders whose payment (or, for older rows,
 * creation) falls on today's EAT date. Complimentary orders are never revenue.
 * `partial` is true when the newest-first window is entirely today, so the
 * real total may be higher than what the window shows.
 */
export function summariseTodaySales(orders: unknown, tickets: unknown, now = new Date()): TodaySales | null {
  if (!Array.isArray(orders)) return null;
  const day = eatDay(now) as string;
  const comp = new Set<string>();
  let paidOrders = 0, revenue = 0, pendingOrders = 0;
  for (const row of orders) {
    if (!object(row)) continue;
    const id = String(row.id ?? '');
    const status = String(row.status ?? '');
    if (row.pay_method === 'comp') comp.add(id);
    if (PAID.has(status) && row.pay_method !== 'comp') {
      if (eatDay((row.ticket_payment_received_at as string) || (row.created_at as string)) !== day) continue;
      const total = Number(row.total);
      if (!Number.isFinite(total) || total < 0) continue;
      paidOrders++;
      revenue += total;
    } else if (status === 'pending' && eatDay(row.created_at as string) === day) pendingOrders++;
  }
  const oldest = (rows: unknown[]) => (object(rows[rows.length - 1]) ? eatDay((rows[rows.length - 1] as Record<string, unknown>).created_at as string) : null);
  let partial = orders.length >= ORDER_WINDOW && oldest(orders) === day;
  let ticketsIssued: number | null = null, complimentaryTickets: number | null = null;
  if (Array.isArray(tickets)) {
    ticketsIssued = 0;
    complimentaryTickets = 0;
    for (const ticket of tickets) {
      if (!object(ticket) || eatDay(ticket.created_at as string) !== day) continue;
      if (comp.has(String(ticket.order_id ?? ''))) complimentaryTickets++;
      else ticketsIssued++;
    }
    partial = partial || (tickets.length >= TICKET_WINDOW && oldest(tickets) === day);
  }
  return { day, paidOrders, revenue, pendingOrders, ticketsIssued, complimentaryTickets, partial };
}

/** Today's sales from the server aggregate GET /api/admin/data?view=today, or null when the reply is unusable. */
export function parseTodaySales(data: unknown): TodaySales | null {
  if (!object(data) || data.ok !== true || !object(data.today)) return null;
  const t = data.today;
  if (typeof t.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t.day)) return null;
  const money = typeof t.revenue === 'number' && Number.isFinite(t.revenue) && t.revenue >= 0 ? t.revenue : 0;
  const ticketsIssued = nullableCount(t.ticketsIssued);
  return { day: t.day, paidOrders: count(t.paidOrders), revenue: money, pendingOrders: count(t.pendingOrders), ticketsIssued, complimentaryTickets: ticketsIssued === null ? null : nullableCount(t.complimentaryTickets), partial: t.partial === true };
}

export type NewsRun = { at: string; state: string; code: string | null };
export type NewsDesk = { review: number; held: number; approved: number; headlines: { id: string; headline: string }[]; lastRun: NewsRun | null };

/** Host review queue from GET /api/admin/urban-news?stage=review (counts cover every stage). */
export function summariseNewsDesk(data: unknown): NewsDesk | null {
  if (!object(data) || data.ok !== true || !object(data.counts)) return null;
  const counts = data.counts;
  const headlines = (Array.isArray(data.items) ? data.items : [])
    .filter((item): item is Record<string, any> => object(item) && item.stage === 'review' && typeof item.id === 'string' && object(item.draft) && typeof item.draft.headline === 'string' && item.draft.headline.trim().length > 0)
    .slice(0, 3)
    .map((item) => ({ id: item.id as string, headline: String(item.draft.headline).trim().slice(0, 160) }));
  const run = object(data.providers) && object(data.providers.lastRun) ? data.providers.lastRun : null;
  const lastRun = run && typeof run.at === 'string' && Number.isFinite(Date.parse(run.at)) && typeof run.state === 'string'
    ? { at: run.at, state: run.state.slice(0, 40), code: typeof run.code === 'string' ? run.code.slice(0, 80) : null }
    : null;
  return { review: count(counts.review), held: count(counts.held), approved: count(counts.approved), headlines, lastRun };
}

export type BreakingState = { active: { headline: string; href: string; expiresAt: string } | null; proposals: number | null };

/**
 * Breaking state from GET /api/admin/urban-news?view=engine: `breaking` is the
 * live public banner (the stored flag readers see) and `breakingProposals` the
 * open proposals waiting for a host. When the server cannot count proposals it
 * sends null and the card points to the news desk rather than guessing.
 */
export function summariseBreaking(data: unknown): BreakingState | null {
  if (!object(data) || data.ok !== true) return null;
  const b = data.breaking;
  const active = object(b) && typeof b.headline === 'string' && typeof b.href === 'string' && /^\/news\/[A-Za-z0-9_-]+$/.test(b.href) && typeof b.expiresAt === 'string'
    ? { headline: b.headline.slice(0, 160), href: b.href, expiresAt: b.expiresAt }
    : null;
  const proposals = typeof data.breakingProposals === 'number' && Number.isSafeInteger(data.breakingProposals) && data.breakingProposals >= 0 ? data.breakingProposals : null;
  return { active, proposals };
}

export type HealthRow = { key: string; label: string; state: 'ok' | 'attention' | 'unavailable'; detail: string };

const ATTENTION = new Set(['failed', 'blocked']);
/** Super-admin health rows from the delivery outbox status and the Urban News engine's last run. */
export function summariseHealth(email: unknown, newsRun: NewsRun | null | undefined): HealthRow[] {
  const rows: HealthRow[] = [];
  const ok = object(email) && Array.isArray(email.jobs);
  const errors = ok && object(email.module_errors) ? email.module_errors : {};
  const list = (value: unknown) => (Array.isArray(value) ? value.filter(object) : []);
  const tally = (jobs: Record<string, unknown>[], states: Set<string>) => jobs.filter((job) => states.has(String(job.status))).length;
  const row = (key: string, label: string, available: boolean, issues: number, noun: string) => rows.push(!available
    ? { key, label, state: 'unavailable', detail: 'Status unavailable right now.' }
    : issues ? { key, label, state: 'attention', detail: `${n(issues)} ${noun}${issues === 1 ? '' : 's'} need${issues === 1 ? 's' : ''} attention.` }
      : { key, label, state: 'ok', detail: 'Nothing failed in the latest records.' });
  if (ok && email.configured === false) rows.push({ key: 'email', label: 'Email sending', state: 'attention', detail: 'Email sending is not configured. Receipts and enquiry replies are not being sent.' });
  row('receipts', 'Receipt emails', ok && !('receipts' in errors), ok ? tally(list(email.jobs), ATTENTION) : 0, 'receipt email');
  row('contact', 'Enquiry emails', ok && !('contact' in errors), ok ? tally(list(email.contact_jobs), ATTENTION) : 0, 'enquiry email');
  row('payments', 'Payment follow-ups', ok && !('payments' in errors), ok ? tally(list(email.payment_jobs), new Set(['blocked'])) : 0, 'payment follow-up');
  if (newsRun === undefined) return rows;
  if (!newsRun) rows.push({ key: 'news', label: 'Urban News engine', state: 'ok', detail: 'No automated runs recorded yet.' });
  else {
    const when = new Date(newsRun.at).toLocaleString('en-KE', { timeZone: EAT, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    rows.push(newsRun.state === 'failed'
      ? { key: 'news', label: 'Urban News engine', state: 'attention', detail: `Last run failed ${when}${newsRun.code ? ` (${newsRun.code.replaceAll('_', ' ')})` : ''}.` }
      : newsRun.state === 'unknown'
        ? { key: 'news', label: 'Urban News engine', state: 'attention', detail: `Last run ${when} did not confirm its result.` }
        : { key: 'news', label: 'Urban News engine', state: 'ok', detail: `Last run ${when}.` });
  }
  return rows;
}

export type QuickAction = { key: string; label: string; tab: string; primary?: boolean };
/** The four everyday shortcuts, filtered to the modules this account may open. */
export function quickActionsFor(scope: Scope | undefined, perms: string[]): QuickAction[] {
  const allowed = (perm: string) => scope === 'super_admin' || perms.includes(perm);
  return [
    allowed('events') ? { key: 'event', label: 'New event', tab: 'Events', primary: true } : null,
    allowed('content') ? { key: 'story', label: 'New story', tab: 'Content' } : null,
    allowed('documents') ? { key: 'documents', label: 'Documents', tab: 'Documents' } : null,
    allowed('orders') ? { key: 'receipts', label: 'Receipts', tab: 'Orders' } : null,
  ].filter(Boolean) as QuickAction[];
}

async function getJson(url: string): Promise<{ status: number; data: unknown }> {
  const response = await fetchWithTimeout(url, { cache: 'no-store' });
  return { status: response.status, data: await response.json().catch(() => null) };
}

function Status({ children }: { children: React.ReactNode }) {
  return <p className="cr-card-status" role="status">{children}</p>;
}
function Failure({ children }: { children: React.ReactNode }) {
  // role=status, not alert: several cards can fail together and must not fire a burst of alerts.
  return <p className="cr-card-error" role="status">{children}</p>;
}

export default function ControlRoomHome({ stats, scope, perms, onOpen }: Props) {
  const allowed = (perm: string) => scope === 'super_admin' || perms.includes(perm);
  const owner = scope === 'super_admin';
  const canOrders = allowed('orders'), canContent = allowed('content');
  const [queue, setQueue] = useState<Queue | null>(null);
  const [queueError, setQueueError] = useState('');
  const [sales, setSales] = useState<Load<TodaySales>>({ state: canOrders ? 'loading' : 'off' });
  const [news, setNews] = useState<Load<NewsDesk>>({ state: canContent ? 'loading' : 'off' });
  const [breaking, setBreaking] = useState<Load<BreakingState>>({ state: canContent ? 'loading' : 'off' });
  const [health, setHealth] = useState<Load<unknown>>({ state: owner ? 'loading' : 'off' });
  const [scheduledHealth, setScheduledHealth] = useState<Load<ScheduledJobHealth[]>>({ state: owner ? 'loading' : 'off' });
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const has = (key: string) => Object.prototype.hasOwnProperty.call(stats || {}, key);
  const overview = [
    has('new_bookings') ? ['New bookings', n(stats?.new_bookings)] : null,
    has('revenue') ? ['Paid revenue, all time', `KES ${n(stats?.revenue)}`] : null,
    has('posts') ? ['Published stories', n(stats?.posts)] : null,
    has('hits_7d') ? ['Page views, 7 days', n(stats?.hits_7d)] : null,
  ].filter(Boolean) as [string, string][];
  const actions = quickActionsFor(scope, perms);
  const permKey = perms.join('|');

  useEffect(() => {
    let live = true;
    let jobStatusTimer: ReturnType<typeof setInterval> | undefined;
    setNow(new Date());
    setQueue(null);
    setQueueError('');
    getJson('/api/admin/data?view=worklist')
      .then(({ status, data }) => {
        if (!live) return;
        const d = data as any;
        if (status !== 200 || !object(d) || d.error || !Array.isArray(d.items) || !Array.isArray(d.sources) || typeof d.period !== 'string' || typeof d.generatedAt !== 'string' || !Number.isFinite(Date.parse(d.generatedAt))) setQueueError('Queue report unavailable');
        else setQueue(d as Queue);
      })
      .catch(() => live && setQueueError('Queue report unavailable'));

    if (canOrders) {
      setSales({ state: 'loading' });
      // One server-side aggregate: no order or ticket rows (or contact details) are downloaded to count today's sales.
      getJson('/api/admin/data?view=today')
        .then(({ status, data }) => {
          if (!live) return;
          const summary = status === 200 ? parseTodaySales(data) : null;
          setSales(summary ? { state: 'ready', data: summary } : { state: 'error' });
        })
        .catch(() => live && setSales({ state: 'error' }));
    } else setSales({ state: 'off' });

    if (canContent) {
      setNews({ state: 'loading' });
      setBreaking({ state: 'loading' });
      getJson('/api/admin/urban-news?stage=review')
        .then(({ status, data }) => { if (!live) return; const desk = status === 200 ? summariseNewsDesk(data) : null; setNews(desk ? { state: 'ready', data: desk } : { state: 'error' }); })
        .catch(() => live && setNews({ state: 'error' }));
      getJson('/api/admin/urban-news?view=engine')
        .then(({ status, data }) => { if (!live) return; const state = status === 200 ? summariseBreaking(data) : null; setBreaking(state ? { state: 'ready', data: state } : { state: 'error' }); })
        .catch(() => live && setBreaking({ state: 'error' }));
    } else { setNews({ state: 'off' }); setBreaking({ state: 'off' }); }

    if (owner) {
      setHealth({ state: 'loading' });
      // 503 still carries a readable body when email is unconfigured or one
      // outbox is down; only an unreadable body is a load failure.
      getJson('/api/admin/email-delivery')
        .then(({ status, data }) => { if (!live) return; setHealth((status === 200 || status === 503) && object(data) && Array.isArray(data.jobs) ? { state: 'ready', data } : { state: 'error' }); })
        .catch(() => live && setHealth({ state: 'error' }));
      setScheduledHealth({ state: 'loading' });
      const refreshScheduledJobs = () => getJson('/api/admin/scheduled-jobs')
        .then(({ status, data }) => {
          if (!live) return;
          const jobs = status === 200 ? parseScheduledHealth(data) : null;
          setScheduledHealth(jobs ? { state: 'ready', data: jobs } : { state: 'error' });
        })
        .catch(() => live && setScheduledHealth({ state: 'error' }));
      void refreshScheduledJobs();
      jobStatusTimer = setInterval(() => {
        if (document.visibilityState === 'visible') void refreshScheduledJobs();
      }, 60_000);
    } else {
      setHealth({ state: 'off' });
      setScheduledHealth({ state: 'off' });
    }
    return () => { live = false; clearInterval(jobStatusTimer); };
  }, [scope, permKey, canOrders, canContent, owner, refresh]);

  const attention = (queue?.items || []).filter((item) => item.count > 0);
  const readySources = (queue?.sources || []).filter((source) => source.state === 'ready');
  const unavailableSources = (queue?.sources || []).filter((source) => source.state === 'unavailable');
  const dateLabel = new Intl.DateTimeFormat('en-KE', { timeZone: EAT, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const loading = [sales, news, breaking, health, scheduledHealth].some((item) => item.state === 'loading') || (!queue && !queueError);
  // The engine row appears only once the news desk answered; a failed desk
  // check is already reported on its own card.
  const healthRows = health.state === 'ready' ? summariseHealth(health.data, news.state === 'ready' ? news.data!.lastRun : undefined) : [];
  const jobRows = scheduledHealth.data ?? [];
  const healthAttention = [...healthRows, ...jobRows].filter((row) => row.state !== 'ok').length;
  const healthLoaded = health.state === 'ready' && scheduledHealth.state === 'ready';
  const healthUnavailable = health.state === 'error' || scheduledHealth.state === 'error';

  return <div className="cr-home">
    <section className="cr-home-hero" aria-labelledby="cr-home-title">
      <div className="cr-home-intro">
        <p className="cr-eyebrow">{dateLabel}</p>
        <h1 id="cr-home-title">{greetingFor(now)}</h1>
        <p>What needs you today, straight from the ledger and the news desk. Nothing here is estimated.</p>
      </div>
      <div className="cr-home-tools">
        {actions.length > 0 && <nav className="cr-quick-row" aria-label="Quick actions">
          {actions.map((action) => <button key={action.key} type="button" className={action.primary ? 'cr-pill cr-pill-primary' : 'cr-pill'} onClick={() => onOpen(action.tab)}>{action.label}</button>)}
        </nav>}
        <button type="button" className="cr-text-link" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>{loading ? 'Checking…' : 'Refresh'}</button>
      </div>
    </section>

    <div className="cr-bento">
      {canOrders && <section className="cr-card cr-card-dark cr-wide" aria-labelledby="cr-home-sales">
        <header className="cr-card-head"><h2 id="cr-home-sales">Today&apos;s sales</h2><span className="cr-chip">East Africa Time</span></header>
        {sales.state === 'loading' && <Status>Checking today&apos;s orders…</Status>}
        {sales.state === 'error' && <Failure>Today&apos;s sales could not be loaded. The ledger itself is unaffected; open Tickets to check it.</Failure>}
        {sales.state === 'ready' && sales.data && (sales.data.paidOrders || sales.data.pendingOrders || sales.data.ticketsIssued || sales.data.complimentaryTickets || sales.data.ticketsIssued === null || sales.data.complimentaryTickets === null
          ? <>
            <p className="cr-figure"><span className="cr-figure-unit">KES</span> <data value={sales.data.revenue}>{n(sales.data.revenue)}</data></p>
            <p className="cr-figure-label">paid today{sales.data.partial ? ' (at least)' : ''}</p>
            <dl className="cr-metrics">
              <div><dt>Paid orders</dt><dd><data value={sales.data.paidOrders}>{n(sales.data.paidOrders)}</data></dd></div>
              <div><dt>Tickets issued</dt><dd>{sales.data.ticketsIssued === null ? 'Unavailable' : <data value={sales.data.ticketsIssued}>{n(sales.data.ticketsIssued)}</data>}</dd></div>
              <div><dt>Awaiting payment</dt><dd><data value={sales.data.pendingOrders}>{n(sales.data.pendingOrders)}</data></dd></div>
            </dl>
            {sales.data.complimentaryTickets === null && <p className="cr-card-note">Complimentary tickets: Unavailable.</p>}
            {sales.data.complimentaryTickets !== null && sales.data.complimentaryTickets > 0 && <p className="cr-card-note">{n(sales.data.complimentaryTickets)} complimentary ticket{sales.data.complimentaryTickets === 1 ? '' : 's'} issued today, not counted as sales.</p>}
            {sales.data.partial && <p className="cr-card-note">Today is busier than the latest records this card reads, so the true totals are higher. Open Tickets for the full ledger.</p>}
          </>
          : <div className="cr-card-empty"><p className="cr-figure-label">No paid orders yet today.</p><p className="cr-card-note">Sales appear here as soon as a payment is confirmed.</p></div>)}
        <p className="cr-card-foot">Paid or fulfilled orders by payment date. Refunded and complimentary orders are not revenue.</p>
        <div className="cr-card-actions"><button type="button" className="cr-pill cr-pill-light" onClick={() => onOpen('Orders')}>Open tickets &amp; orders</button></div>
      </section>}

      {canContent && <section className="cr-card" aria-labelledby="cr-home-review">
        <header className="cr-card-head"><h2 id="cr-home-review">Waiting for a host</h2></header>
        {news.state === 'loading' && <Status>Checking the news desk…</Status>}
        {news.state === 'error' && <Failure>The news desk could not be checked. Open Urban News to see the queue.</Failure>}
        {news.state === 'ready' && news.data && <>
          {news.data.review
            ? <><p className="cr-figure"><data value={news.data.review}>{n(news.data.review)}</data></p><p className="cr-figure-label">stor{news.data.review === 1 ? 'y' : 'ies'} ready for host review</p></>
            : <p className="cr-figure-label">No stories are waiting for review.</p>}
          {news.data.headlines.length > 0 && <ul className="cr-headlines">{news.data.headlines.map((item) => <li key={item.id}>{item.headline}</li>)}</ul>}
          <ul className="cr-mini-stats">
            <li><b>{n(news.data.held)}</b> newsroom candidates on hold</li>
            <li><b>{n(news.data.approved)}</b> approved, not live</li>
          </ul>
        </>}
        <p className="cr-card-foot">Open Urban News for the reason a candidate is on hold.</p>
        <div className="cr-card-actions"><button type="button" className="cr-pill" onClick={() => onOpen('Urban News')}>Open news desk</button></div>
      </section>}

      {canContent && <section className="cr-card" aria-labelledby="cr-home-breaking">
        <header className="cr-card-head"><h2 id="cr-home-breaking">Breaking</h2>{breaking.state === 'ready' && breaking.data?.active && <span className="cr-chip cr-chip-live">Live</span>}</header>
        {breaking.state === 'loading' && <Status>Checking breaking news…</Status>}
        {breaking.state === 'error' && <Failure>Breaking status could not be checked. Open the news desk to review it.</Failure>}
        {breaking.state === 'ready' && breaking.data && <>
          {breaking.data.proposals !== null && (breaking.data.proposals
            ? <><p className="cr-figure"><data value={breaking.data.proposals}>{n(breaking.data.proposals)}</data></p><p className="cr-figure-label">proposal{breaking.data.proposals === 1 ? '' : 's'} waiting for approval</p></>
            : <p className="cr-figure-label">No breaking proposals waiting.</p>)}
          {breaking.data.active
            ? <p className="cr-card-note">Banner live: <a href={breaking.data.active.href} target="_blank" rel="noopener noreferrer">{breaking.data.active.headline}</a> until {new Date(breaking.data.active.expiresAt).toLocaleTimeString('en-KE', { timeZone: EAT, hour: '2-digit', minute: '2-digit' })}.</p>
            : <p className="cr-card-note">No breaking banner is live.</p>}
          {breaking.data.proposals === null && <p className="cr-card-note">Breaking proposals wait on the news desk.</p>}
        </>}
        <p className="cr-card-foot">The public banner and any push alert need one tap from a host.</p>
        <div className="cr-card-actions"><button type="button" className="cr-pill" onClick={() => onOpen('Urban News')}>Review on news desk</button></div>
      </section>}

      {owner && <section className="cr-card" aria-labelledby="cr-home-health">
        <header className="cr-card-head"><h2 id="cr-home-health">System health</h2>{(healthLoaded || healthUnavailable) && <span className={healthAttention || healthUnavailable ? 'cr-chip cr-chip-warn' : 'cr-chip cr-chip-ok'}>{healthUnavailable ? 'Checks incomplete' : healthAttention ? `${healthAttention} to check` : 'All clear'}</span>}</header>
        {(health.state === 'loading' || scheduledHealth.state === 'loading') && <Status>Checking jobs and deliveries…</Status>}
        {health.state === 'error' && <Failure>Delivery status could not be loaded.</Failure>}
        {health.state === 'ready' && <ul className="cr-health">
          {healthRows.map((row) => <li key={row.key} data-state={row.state}><i aria-hidden="true" /><span><b>{row.label}</b>{row.detail}</span></li>)}
        </ul>}
        {scheduledHealth.state === 'error' && <Failure>Scheduled job status could not be verified.</Failure>}
        {scheduledHealth.state === 'ready' && <details open={jobRows.some((row) => row.state === 'attention') || undefined}>
          <summary>Scheduled jobs</summary>
          <ul className="cr-health">
            {jobRows.map((row) => <li key={row.key} data-state={row.state}><i aria-hidden="true" /><span><b>{row.label}</b>{row.detail}</span></li>)}
          </ul>
        </details>}
        <div className="cr-card-actions"><a className="cr-pill" href="/admin/email-delivery">Delivery status</a><button type="button" className="cr-pill" onClick={() => onOpen('System')}>System</button></div>
      </section>}

      <section className="cr-card" aria-labelledby="cr-home-queue">
        <header className="cr-card-head"><h2 id="cr-home-queue">Your queue</h2></header>
        {queueError && <Failure>{queueError}. Open your assigned desk directly and try again later.</Failure>}
        {!queue && !queueError && <Status>Loading live queue status…</Status>}
        {queue && !queue.sources.length && <p className="cr-card-note">No queue sources are assigned to this account yet. Use the menu to choose the next task.</p>}
        {queue && !!queue.sources.length && <div className="cr-worklist">
          {attention.map((item) => <div className="cr-work-item" key={item.key}><i className="cr-work-dot" aria-hidden="true" /><span><b>{n(item.count)}</b> {item.label.toLowerCase()}</span><button type="button" onClick={() => onOpen(item.target)}>Open</button></div>)}
          {!attention.length && <p className="cr-card-note">Nothing in your assigned queue needs action right now.</p>}
          <p className="cr-card-foot">Checked {new Date(queue.generatedAt).toLocaleTimeString('en-KE', { timeZone: EAT, hour: '2-digit', minute: '2-digit' })}. Sources: {readySources.length ? `${readySources.map((source) => source.label).join(', ')} ready` : 'none ready'}{unavailableSources.length ? `. Unavailable: ${unavailableSources.map((source) => source.label).join(', ')}` : ''}.</p>
        </div>}
      </section>

      <section className="cr-card" aria-labelledby="cr-home-glance">
        <header className="cr-card-head"><h2 id="cr-home-glance">At a glance</h2></header>
        {overview.length ? <div className="cr-stat-list">
          {overview.map(([label, value]) => <div key={label} className="cr-stat-row"><span>{label}</span><strong>{value}</strong></div>)}
        </div> : <p className="cr-card-note">{stats ? 'Totals appear here only for work assigned to your role.' : 'Totals are not available yet.'}</p>}
      </section>
    </div>
  </div>;
}
