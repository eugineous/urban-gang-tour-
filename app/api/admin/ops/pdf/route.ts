import { NextResponse } from 'next/server';
import { q, hasDb } from '@/lib/server/db';
import { isSuperAdmin, hasPerm, verifyAdminSession } from '@/lib/server/session';
import { ensureOpsSchema, opsAudit } from '@/lib/server/ops';
import { printLogo } from '@/lib/tickets/brand-logo';
import {
  renderOutboundPdf, renderBudgetSheetPdf, renderEventReportPdf,
  type OutboundDoc, type EventReportInput,
} from '@/lib/server/ops-document-pdf';
import type { BudgetData } from '@/lib/ops/budget-calc';

// Branded Control Room PDFs. GET only.
//   ?type=doc&id=N         -> quotation / invoice / receipt (OUTBOUND: no internal costs)
//   ?type=budget&id=N      -> internal budget sheet for a saved budget version
//   ?type=report&eventId=N -> internal event financial report
//
// Roles (checked before any database read):
//   anonymous / no valid admin session -> 401
//   doc    -> super_admin, or crew_admin with the ops_invoices module
//   budget -> super_admin, or crew_admin with the ops_budgeter module
//   report -> super_admin only (it combines every ledger for the event)
//   anything else -> 400; unknown query parameters -> 400
//
// Rendering is jsPDF (lib/server/ops-document-pdf.ts), which runs on the
// Cloudflare Worker. The previous @react-pdf/renderer path compiled WebAssembly
// at render time, which workerd forbids, so every download returned 500.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_PARAMS = new Set(['type', 'id', 'eventId']);
const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', 'Cloudflare-CDN-Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: PRIVATE_HEADERS });
}

function safePdfName(x: string): string {
  return x.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'document';
}

/** Positive integer id from a query string, or 0. "1e3", "-4", "7.5" and "" are all rejected. */
function idParam(v: string | null): number {
  if (!v || !/^[1-9]\d{0,14}$/.test(v)) return 0;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : 0;
}

function json<T>(v: unknown, fallback: T): T {
  if (v === null || v === undefined) return fallback;
  if (typeof v !== 'string') return v as T;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}

function pdfResponse(bytes: Uint8Array, filename: string) {
  return new NextResponse(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      ...PRIVATE_HEADERS,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safePdfName(filename.replace(/\.pdf$/i, ''))}.pdf"`,
    },
  });
}

export async function GET(req: Request) {
  if (!(await verifyAdminSession(req))) return bad('unauthorized', 401);
  const url = new URL(req.url);
  for (const key of url.searchParams.keys()) if (!ALLOWED_PARAMS.has(key)) return bad('unknown_parameter');
  const type = url.searchParams.get('type') || '';
  if (type === 'doc' && !hasPerm(req, 'ops_invoices')) return bad('forbidden', 403);
  if (type === 'budget' && !hasPerm(req, 'ops_budgeter')) return bad('forbidden', 403);
  if (type === 'report' && !isSuperAdmin(req)) return bad('forbidden', 403);
  if (!['doc', 'budget', 'report'].includes(type)) return bad('unknown_type');
  const id = idParam(url.searchParams.get('id'));
  const eventId = idParam(url.searchParams.get('eventId'));
  if (type === 'report' ? !eventId : !id) return bad(type === 'report' ? 'missing_eventId' : 'missing_id');
  if (!hasDb()) return bad('db_not_configured', 503);

  try {
    await ensureOpsSchema();
    const logo = printLogo;

    if (type === 'doc') {
      const rows = await q<any>(`
        SELECT d.*, COALESCE((SELECT SUM(p.amount) FROM ops_payments p WHERE p.invoice_id=d.id),0) AS paid
        FROM ops_documents d WHERE d.id=$1`, [id]);
      if (!rows.length) return bad('not_found', 404);
      const r = rows[0];
      const doc: OutboundDoc = {
        doc_type: r.doc_type,
        doc_number: r.doc_number,
        bill_to: json(r.bill_to, {}),
        lines: json(r.lines, []),
        payment_terms: r.payment_terms || '',
        due_date: r.due_date,
        pay_details: r.pay_details || '',
        notes: r.notes || '',
        created_at: r.created_at,
        paid: Number(r.paid || 0),
      };
      const bytes = renderOutboundPdf(doc, logo);
      await opsAudit('ops.pdf.doc', { id, doc_number: r.doc_number });
      return pdfResponse(bytes, String(r.doc_number));
    }

    if (type === 'budget') {
      const rows = await q<any>(`SELECT b.*, e.name AS event_name FROM ops_budgets b JOIN ops_events e ON e.id=b.event_id WHERE b.id=$1`, [id]);
      if (!rows.length) return bad('not_found', 404);
      const r = rows[0];
      const data = json<BudgetData | null>(r.data, null);
      if (!data) return bad('budget_unreadable', 422);
      const bytes = renderBudgetSheetPdf({ data, eventName: r.event_name, version: Number(r.version), createdAt: r.created_at, logo });
      await opsAudit('ops.pdf.budget', { id, eventId: r.event_id, version: r.version });
      return pdfResponse(bytes, `UGT-budget-${r.event_name}-v${r.version}`);
    }

    const ev = await q<any>(`SELECT * FROM ops_events WHERE id=$1`, [eventId]);
    if (!ev.length) return bad('not_found', 404);
    const [latest, payments, payouts, expenses] = await Promise.all([
      q<any>(`SELECT version, data FROM ops_budgets WHERE event_id=$1 ORDER BY version DESC LIMIT 1`, [eventId]),
      q<any>(`SELECT amount, paid_on, method, reference FROM ops_payments WHERE event_id=$1 ORDER BY paid_on, id`, [eventId]),
      q<any>(`SELECT person, role, amount, paid, paid_on FROM ops_crew_payouts WHERE event_id=$1 ORDER BY id`, [eventId]),
      q<any>(`SELECT label, category, amount, spent_on FROM ops_expenses WHERE event_id=$1 ORDER BY spent_on, id`, [eventId]),
    ]);
    const budgetData = latest.length ? json<BudgetData | null>(latest[0].data, null) : null;
    const input: EventReportInput = {
      event: ev[0],
      budget: latest.length && budgetData ? { version: Number(latest[0].version), data: budgetData } : null,
      payments, payouts, expenses,
    };
    const bytes = renderEventReportPdf(input, logo);
    await opsAudit('ops.pdf.report', { eventId });
    return pdfResponse(bytes, `UGT-event-report-${ev[0].name}`);
  } catch (e: any) {
    if (String(e?.message) === 'db_not_configured') return bad('db_not_configured', 503);
    // Never echo database or renderer internals to the browser.
    console.error('[ops-pdf]', type, e?.name || 'Error');
    return bad('pdf_failed', 500);
  }
}
