import {parsePlan} from '@/lib/shared/partnership';
import {isRetiredColorBlastProduct} from '@/data/official-merch';
import {ensureProductPresentationSchema,productPresentation,isProductImageUrl} from '@/lib/server/product-presentation';
import {ensureCheckoutFulfillmentSchema} from '@/lib/server/checkout-fulfillment';
import {validateMerchFulfillment,isCompletedMerchFulfillment} from '@/lib/shared/merch-fulfillment';
import { NextResponse, after } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { q, db, hasDb } from "@/lib/server/db";
import {
  isAdmin,
  isSuperAdmin,
  hasPerm,
  adminActor,
  verifyAdminSession,
} from "@/lib/server/session";
import { requireOrigin } from "@/lib/server/origin";
import {
  ensureOpsSchema,
  opsAudit,
  createNumberedDocument,
  DocType,
  LEAD_STAGES,
  DEFAULT_CHECKLIST_TEMPLATE,
} from "@/lib/server/ops";
import { docTotals, DocLine } from "@/lib/ops/budget-calc";
import {
  getCommissionPercent,
  setCommissionPercent,
  sendOrganizerNotification,
  ensureMarketplaceColumns,
} from "@/lib/server/marketplace";
import { paystackCreateSubaccount } from "@/lib/server/paystack";
import { alertCritical } from "@/lib/server/alert";
import { listClientErrors } from "@/lib/server/client-errors";
import { pingIndexNow } from "@/lib/server/indexnow";
import {
  RECOVERED_LEGACY_EVENTS,
  recoveredStatus,
  validateRecoveredEvents,
} from "@/lib/server/recovered-legacy-events";
import { isEventStatus } from "@/lib/server/event-lifecycle";
import { validateEventTiers } from '@/lib/server/event-tier-input';
import { bumpEventPublicTruth } from "@/lib/server/public-cache";
import { changeEventStatus, parseEventStatusChange,EventPublicationError } from '@/lib/server/admin-event-status';
import { EMPTY_PARTNER,parsePartnerDetails,isPartnerDraft,normalizePosterUrl,partnerPublicationError,partnerPublicationIssues } from '@/lib/partner-events';
import {categoryId as isEventCategoryId} from '@/lib/event-categories';
import {ensureEventCategorySchema} from '@/lib/server/event-categories';

// UGT Ops Suite API. One route, view-based GET + kind-based POST, mirroring
// the /api/admin/data + /api/admin/save conventions the admin panel already
// uses. Admin-gated, 503 when DATABASE_URL is missing, audit on mutations.
// Roles: admin only (isAdmin cookie). Public/anon: 401 on everything.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

function slugify(v: string): string {
  return (
    String(v || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      // Cut to length before trimming so a slug can never end in "-".
      .slice(0, 60)
      .replace(/^-+|-+$/g, "") || "item"
  );
}

function s(v: unknown, max = 300): string {
  return String(v ?? "").slice(0, max);
}
function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : null;
}
function dateOrNull(v: unknown): string | null {
  const t = String(v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
}

function positiveAmount(v: unknown): number | null {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function documentLines(raw: unknown): DocLine[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 60) return null;
  const lines = raw.map((line: any) => ({
    label: s(line?.label, 300),
    qty: Number(line?.qty),
    amount: Number(line?.amount),
  }));
  if (
    lines.some(
      (line) =>
        !line.label ||
        !Number.isSafeInteger(line.qty) ||
        line.qty < 1 ||
        !Number.isSafeInteger(line.amount) ||
        line.amount < 0,
    )
  )
    return null;
  const total = docTotals(lines).total;
  return Number.isSafeInteger(total) && total > 0 ? lines : null;
}

async function paidForInvoice(invoiceId: number): Promise<number> {
  const r = await q<{ paid: string }>(
    `SELECT COALESCE(SUM(amount),0) AS paid FROM ops_payments WHERE invoice_id=$1`,
    [invoiceId],
  );
  return Number(r[0]?.paid || 0);
}

function hasAnyPerm(req: Request, keys: string[]): boolean {
  return keys.some((k) => hasPerm(req, k));
}

const CONTACT_TYPES = ["school", "talent", "partner", "media"] as const;
type ContactType = (typeof CONTACT_TYPES)[number];
const CONTACT_STATUSES = ["lead", "active", "partner", "dormant"] as const;

function contactType(v: unknown): ContactType {
  return (CONTACT_TYPES as readonly string[]).includes(String(v))
    ? (v as ContactType)
    : "school";
}

function allowedContactTypes(req: Request): ContactType[] {
  if (hasPerm(req, "ops_contacts")) return [...CONTACT_TYPES];
  const types: ContactType[] = [];
  if (hasPerm(req, "ops_school_contacts")) types.push("school");
  if (hasPerm(req, "ops_talent_partners")) {
    types.push("talent", "partner", "media");
  }
  return types;
}

function canManageContactType(req: Request, type: ContactType): boolean {
  return allowedContactTypes(req).includes(type);
}

// 'event'/'events' are a shared workspace view: Budgeter, Payments, Payouts,
// Expenses, Checklists and Invoices all load the same event header. The data
// behind each tool is intentionally selected *after* its own permission is
// checked below. Do not turn this back into one bundled query: a staff member
// with a checklist-only role must never receive payroll or payment rows just
// because their browser opened an event picker.
const EVENT_WORKSPACE_PERMS = [
  "ops_budgeter",
  "ops_payments",
  "ops_payouts",
  "ops_expenses",
  "ops_checklists",
  "ops_invoices",
];

// Per-view module scoping for GET. The consolidated ops dashboard is handled
// as a super-admin-only view in its case below because it combines financial,
// contact and commercial data from otherwise separate modules.
const VIEW_PERM: Record<string, string[]> = {
  events: EVENT_WORKSPACE_PERMS,
  event: EVENT_WORKSPACE_PERMS,
  eventOps: ["events"],
  budget: ["ops_budgeter"],
  budgets: ["ops_budgeter"],
  documents: ["ops_invoices"],
  payments: ["ops_payments"],
  contacts: ["ops_contacts", "ops_school_contacts", "ops_talent_partners"],
  leads: ["ops_pipeline"],
  promos: ["ops_promos"],
  tourEvents: ["events"],
  products: ["products"],
  merch: ["ops_merch"],
  marketplaceOrganizers: ["marketplace"],
  marketplaceEvents: ["marketplace"],
  marketplaceOrders: ["marketplace"],
  marketplaceCommission: ["marketplace"],
  checklist_templates: ["ops_checklists"],
  suppliers: ["ops_contacts"],
};

// These views combine data that must not be unlocked by accumulating crew
// module permissions. Check them before the database availability response so
// a scoped caller is rejected consistently, even while the Control Room is
// recovering from a database outage.
const SUPER_ADMIN_ONLY_VIEWS = new Set(["dashboard", "clientErrors", "quickStats"]);

export async function GET(req: Request) {
  if (!(await verifyAdminSession(req))) return bad("unauthorized", 401);
  const url = new URL(req.url);
  const view = url.searchParams.get("view") || "";
  const id = intOrNull(url.searchParams.get("id"));
  const eventId = intOrNull(url.searchParams.get("eventId"));
  const requiredPerms = VIEW_PERM[view];
  if (requiredPerms && !hasAnyPerm(req, requiredPerms))
    return bad("forbidden", 403);
  if (SUPER_ADMIN_ONLY_VIEWS.has(view) && !isSuperAdmin(req))
    return bad("forbidden", 403);
  if (!hasDb()) return bad("db_not_configured", 503);
  try {
    await ensureOpsSchema();
    switch (view) {
      case "events": {
        const access = {
          budgets: hasPerm(req, "ops_budgeter"),
          payments: hasPerm(req, "ops_payments"),
          payouts: hasPerm(req, "ops_payouts"),
          expenses: hasPerm(req, "ops_expenses"),
          checklist: hasPerm(req, "ops_checklists"),
          invoices: hasPerm(req, "ops_invoices"),
        };
        // The shared picker needs only an operational header. Financial
        // aggregate columns are included only for the module that owns them.
        const latestBudgetColumn = access.budgets
          ? `(SELECT MAX(version) FROM ops_budgets b WHERE b.event_id=e.id) AS latest_budget_version`
          : `NULL::int AS latest_budget_version`;
        const paidTotalColumn = access.payments
          ? `(SELECT COALESCE(SUM(amount),0) FROM ops_payments p WHERE p.event_id=e.id) AS paid_total`
          : `NULL::int AS paid_total`;
        const rows = await q(`
          SELECT e.id, e.name, e.school, e.event_date::text AS event_date,
            e.distance_band, e.status, e.created_at, e.updated_at,
            ${access.payments ? "e.agreed_amount, e.next_due_date::text AS next_due_date," : ""}
            ${latestBudgetColumn}, ${paidTotalColumn}
          FROM ops_events e ORDER BY e.event_date DESC NULLS LAST, e.id DESC LIMIT 500`);
        return NextResponse.json({ ok: true, rows, access });
      }
      case "eventOps": {
        // Event managers get only operational headers and readiness. Terms,
        // budgets, expenses, payouts and payments remain in their owning
        // modules, each behind its own permission.
        const rows = await q(`
          SELECT e.id, e.name, e.school, e.event_date::text AS event_date,
            e.status, e.created_at, e.updated_at,
            (SELECT COUNT(*)::int FROM ops_checklist_items c WHERE c.event_id=e.id) AS checklist_total,
            (SELECT COUNT(*)::int FROM ops_checklist_items c WHERE c.event_id=e.id AND c.done_at IS NOT NULL) AS checklist_done
          FROM ops_events e
          ORDER BY e.event_date ASC NULLS LAST, e.id DESC LIMIT 500`);
        return NextResponse.json({ ok: true, rows });
      }
      case "event": {
        if (!id) return bad("missing_id");
        const ev = await q(`SELECT * FROM ops_events WHERE id=$1`, [id]);
        if (!ev.length) return bad("not_found", 404);
        const access = {
          budgets: hasPerm(req, "ops_budgeter"),
          payments: hasPerm(req, "ops_payments"),
          payouts: hasPerm(req, "ops_payouts"),
          expenses: hasPerm(req, "ops_expenses"),
          checklist: hasPerm(req, "ops_checklists"),
          invoices: hasPerm(req, "ops_invoices"),
        };
        const [budgets, latest, payments, payouts, expenses, checklist] =
          await Promise.all([
            access.budgets
              ? q(
                  `SELECT id, version, created_at FROM ops_budgets WHERE event_id=$1 ORDER BY version DESC`,
                  [id],
                )
              : Promise.resolve([]),
            access.budgets
              ? q(
                  `SELECT id, version, data FROM ops_budgets WHERE event_id=$1 ORDER BY version DESC LIMIT 1`,
                  [id],
                )
              : Promise.resolve([]),
            access.payments
              ? q(
                  `SELECT * FROM ops_payments WHERE event_id=$1 ORDER BY paid_on DESC, id DESC`,
                  [id],
                )
              : Promise.resolve([]),
            access.payouts
              ? q(
                  `SELECT * FROM ops_crew_payouts WHERE event_id=$1 ORDER BY id`,
                  [id],
                )
              : Promise.resolve([]),
            access.expenses
              ? q(
                  `SELECT * FROM ops_expenses WHERE event_id=$1 ORDER BY spent_on DESC, id DESC`,
                  [id],
                )
              : Promise.resolve([]),
            access.checklist
              ? q(
                  `SELECT * FROM ops_checklist_items WHERE event_id=$1 ORDER BY sort, id`,
                  [id],
                )
              : Promise.resolve([]),
          ]);
        // Contract/payment terms are visible only to the Payments module;
        // every other role receives a schedule-safe event header.
        const { agreed_amount, next_due_date, ...eventHeader } =
          ev[0] as Record<string, unknown>;
        const event = access.payments ? ev[0] : eventHeader;
        return NextResponse.json({
          ok: true,
          event,
          budgets,
          latestBudget: latest[0] || null,
          payments,
          payouts,
          expenses,
          checklist,
          access,
        });
      }
      case "budget": {
        if (!id) return bad("missing_id");
        const rows = await q(
          `SELECT b.*, e.name AS event_name FROM ops_budgets b JOIN ops_events e ON e.id=b.event_id WHERE b.id=$1`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        return NextResponse.json({ ok: true, row: rows[0] });
      }
      case "budgets": {
        if (!eventId) return bad("missing_eventId");
        const rows = await q(
          `SELECT id, version, created_at FROM ops_budgets WHERE event_id=$1 ORDER BY version DESC`,
          [eventId],
        );
        return NextResponse.json({ ok: true, rows });
      }
      case "documents": {
        const type = url.searchParams.get("type");
        const rows = await q(
          `
          SELECT d.*, e.name AS event_name,
            COALESCE((SELECT SUM(p.amount) FROM ops_payments p WHERE p.invoice_id=d.id),0) AS paid
          FROM ops_documents d LEFT JOIN ops_events e ON e.id=d.event_id
          ${type ? "WHERE d.doc_type=$1" : ""}
          ORDER BY d.id DESC LIMIT 500`,
          type ? [s(type, 20)] : [],
        );
        return NextResponse.json({ ok: true, rows });
      }
      case "payments": {
        const rows = await q(`
          SELECT p.*, e.name AS event_name, d.doc_number AS invoice_number
          FROM ops_payments p
          LEFT JOIN ops_events e ON e.id=p.event_id
          LEFT JOIN ops_documents d ON d.id=p.invoice_id
          ORDER BY p.paid_on DESC, p.id DESC LIMIT 500`);
        return NextResponse.json({ ok: true, rows });
      }
      case "contacts": {
        const allowedTypes = allowedContactTypes(req);
        const rows = await q(
          `SELECT * FROM ops_contacts WHERE contact_type = ANY($1::text[]) ORDER BY org, name LIMIT 1000`,
          [allowedTypes],
        );
        return NextResponse.json({ ok: true, rows, allowedTypes });
      }
      case "leads": {
        const rows = await q(
          `SELECT * FROM ops_leads ORDER BY updated_at DESC LIMIT 500`,
        );
        return NextResponse.json({ ok: true, rows });
      }
      case "promos": {
        const rows = await q(
          `SELECT * FROM ops_promos ORDER BY id DESC LIMIT 200`,
        );
        return NextResponse.json({ ok: true, rows });
      }
      case "tourEvents": {
        // event_date::text — plain 'YYYY-MM-DD' for the admin form's <input
        // type="date">, never a local-midnight Date object that would print
        // wrong (see lib/server/db.ts's note on pg's DATE parser).
        const cols = `id, slug, kind, name, event_date::text AS event_date, date_label, event_time, venue, city, accent, status, priority, image, description, tiers, logo, testimonial, recovery, partner_details, previous_start_at, created_at, updated_at::text AS updated_at, to_jsonb(tour_events)->>'category_id' AS category_id, to_jsonb(tour_events) ? 'category_id' AS category_known`;
        const kindFilter = url.searchParams.get("kind");
        const rows = kindFilter
          ? await q(
              `SELECT ${cols} FROM tour_events WHERE kind=$1 ORDER BY priority DESC, event_date ASC NULLS LAST`,
              [s(kindFilter, 20)],
            )
          : await q(
              `SELECT ${cols} FROM tour_events ORDER BY kind, priority DESC, event_date ASC NULLS LAST`,
            );
        // Older schemas may lack category_id; omit the field rather than falsely
        // reporting an unassigned category. The editor preserves unknown assignments.
        return NextResponse.json({ ok: true, rows: rows.map(({category_known,category_id,...row})=>category_known===true?{...row,category_id}:row) });
      }
      case "products": {
        await ensureProductPresentationSchema();
        const rows = await q(`SELECT products.*, updated_at::text AS revision FROM products ORDER BY active DESC, id`);
        return NextResponse.json({ ok: true, rows });
      }
      case "merch": {
        await ensureCheckoutFulfillmentSchema();
        const [
          products,
          suppliers,
          quotes,
          inventoryMoves,
          fulfillments,
          variants,
          purchaseOrders,
        ] = await Promise.all([
          q(
            `SELECT p.id, p.name, p.price, p.active, p.inventory_tracked, p.made_to_order, p.reorder_point,
                    COUNT(m.id)::int AS inventory_move_count,
                    COALESCE(SUM(m.quantity),0)::int AS inventory_on_hand
             FROM products p
             LEFT JOIN merch_inventory_moves m ON m.product_id=p.id
             GROUP BY p.id, p.name, p.price, p.active, p.inventory_tracked, p.reorder_point
             ORDER BY p.active DESC, p.name`,
          ),
          q(`SELECT * FROM merch_suppliers ORDER BY status, name`),
          q(`SELECT q.*, s.name AS supplier_name, p.name AS product_name, p.price AS retail_price,
                    (SELECT COUNT(*)::int FROM merch_purchase_orders po WHERE po.quote_id=q.id) AS purchase_order_count
             FROM merch_supplier_quotes q
             LEFT JOIN merch_suppliers s ON s.id=q.supplier_id
             LEFT JOIN products p ON p.id=q.product_id
             ORDER BY q.updated_at DESC, q.id DESC`),
          q(`SELECT m.*, p.name AS product_name, v.label AS variant_label
             FROM merch_inventory_moves m JOIN products p ON p.id=m.product_id
             LEFT JOIN merch_variants v ON v.id=m.variant_id
             ORDER BY m.created_at DESC, m.id DESC LIMIT 100`),
          q(`SELECT o.id AS order_id, o.name AS customer_name, o.email AS customer_email,
                      o.phone AS customer_phone, o.items, o.total, o.status AS order_status,
                      o.created_at AS order_created_at, COALESCE(f.status,'new') AS status,
                      COALESCE(f.assignee,'') AS assignee, COALESCE(f.handoff_method,'') AS handoff_method,
                      COALESCE(f.reference,'') AS reference, COALESCE(f.note,'') AS note,
                      f.updated_at, d.method AS requested_handoff, d.fee AS delivery_fee, d.address AS delivery_address
               FROM orders o LEFT JOIN merch_fulfillments f ON f.order_id=o.id
               LEFT JOIN order_delivery_preferences d ON d.order_id=o.id
               WHERE o.status IN ('paid','fulfilled')
                 AND EXISTS (
                   SELECT 1 FROM jsonb_array_elements(o.items) AS item
                   WHERE COALESCE(item->>'id','') NOT LIKE 'ticket:%'
                 )
               ORDER BY COALESCE(f.updated_at, o.created_at) DESC, o.created_at DESC LIMIT 300`),
          q(
            `SELECT v.*, p.name AS product_name,
                    COUNT(m.id)::int AS inventory_move_count,
                    COALESCE(SUM(m.quantity),0)::int AS inventory_on_hand
             FROM merch_variants v
             JOIN products p ON p.id=v.product_id
             LEFT JOIN merch_inventory_moves m ON m.variant_id=v.id
             GROUP BY v.id, p.name
             ORDER BY p.name, v.label`,
          ),
          q(
            `SELECT po.*, s.name AS supplier_name, p.name AS product_name,
                    q.production_method, q.unit_cost, q.minimum_quantity
             FROM merch_purchase_orders po
             LEFT JOIN merch_suppliers s ON s.id=po.supplier_id
             LEFT JOIN products p ON p.id=po.product_id
             LEFT JOIN merch_supplier_quotes q ON q.id=po.quote_id
             ORDER BY po.updated_at DESC, po.id DESC LIMIT 300`,
          ),
        ]);
        return NextResponse.json({
          ok: true,
          products,
          suppliers,
          quotes,
          inventoryMoves,
          fulfillments,
          variants,
          purchaseOrders,
        });
      }

      // ---- Third-party ticketing marketplace ----
      case "marketplaceOrganizers": {
        await ensureMarketplaceColumns();
        const rows = await q(`
          SELECT id, business_name, contact_name, email, phone, paystack_subaccount_code, settlement_bank, settlement_account,
                 status, rejection_reason, applied_at, approved_at, created_at,
                 (SELECT COUNT(*) FROM marketplace_events e WHERE e.organizer_id = marketplace_organizers.id) AS event_count
          FROM marketplace_organizers
          ORDER BY (status='pending') DESC, applied_at DESC`);
        return NextResponse.json({ ok: true, rows });
      }
      case "marketplaceEvents": {
        await ensureMarketplaceColumns();
        const rows = await q(`
          SELECT e.*, e.event_date::text AS event_date, o.business_name AS organizer_business_name, o.status AS organizer_status,
                 (SELECT COUNT(*) FROM tickets t WHERE t.marketplace_event_id = e.id) AS tickets_sold
          FROM marketplace_events e JOIN marketplace_organizers o ON o.id = e.organizer_id
          ORDER BY (e.status='pending_review') DESC, e.created_at DESC LIMIT 500`);
        return NextResponse.json({ ok: true, rows });
      }
      case "marketplaceOrders": {
        await ensureMarketplaceColumns();
        const rows = await q(`
          SELECT o.id, o.total, o.status, o.name, o.phone, o.commission_amount, o.organizer_amount, o.created_at,
                 org.business_name AS organizer_business_name, me.name AS event_name
          FROM orders o
          LEFT JOIN marketplace_organizers org ON org.id = o.organizer_id
          LEFT JOIN marketplace_events me ON me.id = o.marketplace_event_id
          WHERE o.source='marketplace'
          ORDER BY o.created_at DESC LIMIT 500`);
        const totals = await q<{
          commission: string;
          organizer_share: string;
          count: string;
        }>(`
          SELECT COALESCE(SUM(commission_amount),0) AS commission, COALESCE(SUM(organizer_amount),0) AS organizer_share, COUNT(*) AS count
          FROM orders WHERE source='marketplace' AND status IN ('paid','fulfilled')`);
        return NextResponse.json({ ok: true, rows, totals: totals[0] });
      }
      case "marketplaceCommission": {
        return NextResponse.json({
          ok: true,
          percent: await getCommissionPercent(),
        });
      }
      case "checklist_templates": {
        const existing = await q(
          `SELECT * FROM ops_checklist_templates ORDER BY sort, id`,
        );
        if (existing.length)
          return NextResponse.json({ ok: true, rows: existing });
        // First run: seed the master template so the tool is usable immediately.
        for (let i = 0; i < DEFAULT_CHECKLIST_TEMPLATE.length; i++) {
          await q(
            `INSERT INTO ops_checklist_templates (label, sort) VALUES ($1,$2)`,
            [DEFAULT_CHECKLIST_TEMPLATE[i], i],
          );
        }
        const rows = await q(
          `SELECT * FROM ops_checklist_templates ORDER BY sort, id`,
        );
        return NextResponse.json({ ok: true, rows });
      }
      case "suppliers": {
        const rows = await q(
          `SELECT * FROM ops_suppliers ORDER BY category, name`,
        );
        return NextResponse.json({ ok: true, rows });
      }
      case "dashboard": {
        // This is a cross-module executive view, not a generic staff landing
        // page. A scoped account must use its explicitly assigned desk.
        if (!isSuperAdmin(req)) return bad("forbidden", 403);
        // One aggregate call powering the executive landing tab.
        const invoices = await q<any>(`
          SELECT d.id, d.lines, d.status, d.due_date,
            COALESCE((SELECT SUM(p.amount) FROM ops_payments p WHERE p.invoice_id=d.id),0) AS paid
          FROM ops_documents d WHERE d.doc_type='invoice' AND d.status <> 'draft'`);
        const today = new Date().toISOString().slice(0, 10);
        let outstanding = 0;
        let overdue = 0;
        for (const inv of invoices) {
          const lines: DocLine[] =
            typeof inv.lines === "string"
              ? JSON.parse(inv.lines)
              : inv.lines || [];
          const balance = docTotals(lines).total - Number(inv.paid || 0);
          if (balance > 0) {
            outstanding += balance;
            const due = inv.due_date
              ? String(
                  inv.due_date instanceof Date
                    ? inv.due_date.toISOString()
                    : inv.due_date,
                ).slice(0, 10)
              : null;
            if (due && due < today) overdue += 1;
          }
        }
        const nextEv = await q<any>(`
          SELECT e.*,
            (SELECT COUNT(*) FROM ops_checklist_items c WHERE c.event_id=e.id) AS checklist_total,
            (SELECT COUNT(*) FROM ops_checklist_items c WHERE c.event_id=e.id AND c.done_at IS NOT NULL) AS checklist_done
          FROM ops_events e WHERE e.event_date >= CURRENT_DATE AND e.status <> 'cancelled'
          ORDER BY e.event_date ASC LIMIT 1`);
        const followups = await q(
          `SELECT id, name, org, phone, next_followup FROM ops_contacts WHERE next_followup IS NOT NULL AND next_followup <= CURRENT_DATE ORDER BY next_followup LIMIT 20`,
        );
        const promo = await q(`
          SELECT * FROM ops_promos WHERE active
            AND (starts_on IS NULL OR starts_on <= CURRENT_DATE)
            AND (ends_on IS NULL OR ends_on >= CURRENT_DATE)
          ORDER BY id DESC LIMIT 1`);
        let pendingReviews = 0;
        try {
          const pr = await q<{ n: string }>(
            `SELECT COUNT(*) AS n FROM product_reviews WHERE NOT approved`,
          );
          pendingReviews = Number(pr[0]?.n || 0);
        } catch {
          /* reviews table may not exist yet */
        }
        const audit = await q(
          `SELECT actor, action, detail, created_at FROM audit_log ORDER BY created_at DESC LIMIT 8`,
        );
        return NextResponse.json({
          ok: true,
          outstanding,
          overdueCount: overdue,
          nextEvent: nextEv[0] || null,
          followups,
          activePromo: promo[0] || null,
          pendingReviews,
          audit,
        });
      }
      case "clientErrors": {
        // Diagnostic/security-adjacent (site health, not a crew module) -
        // isSuperAdmin only, same as the dashboard's audit-log slice above.
        // Not in VIEW_PERM/MODULE_KEYS on purpose: no crew_admin perm should
        // ever unlock this, regardless of what they're scoped to.
        if (!isSuperAdmin(req)) return bad("forbidden", 403);
        const rows = await listClientErrors(30);
        return NextResponse.json({ ok: true, rows });
      }
      case "revenueChart": {
        // Returns last 8 weeks of paid order revenue grouped by week start.
        // Requires the 'orders' permission; isSuperAdmin always passes hasPerm.
        if (!hasPerm(req, "orders")) return bad("forbidden", 403);
        const rows = await q<{ week: string; total: number; count: number }>(`
          SELECT
            to_char(date_trunc('week', created_at), 'Mon DD') AS week,
            COALESCE(SUM(total),0)::int AS total,
            COUNT(*)::int AS count
          FROM orders
          WHERE status = 'paid'
            AND created_at >= now() - interval '8 weeks'
          GROUP BY date_trunc('week', created_at)
          ORDER BY date_trunc('week', created_at) ASC
        `);
        return NextResponse.json({ rows });
      }
      case "ticketStats": {
        // Ticket sales breakdown by event + tier for the last 30 days.
        if (!hasPerm(req, "orders")) return bad("forbidden", 403);
        const rows = await q<{ event_id: string; tier_name: string; count: number }>(`
          SELECT event_id, tier_name, COUNT(*)::int AS count
          FROM tickets
          WHERE created_at >= now() - interval '30 days'
          GROUP BY event_id, tier_name
          ORDER BY count DESC
          LIMIT 20
        `);
        return NextResponse.json({ rows });
      }
      case "quickStats": {
        // Cross-module summary for the ControlRoomHome dashboard panel.
        // Super-admin only (combines financial + ticketing + booking data).
        if (!isSuperAdmin(req)) return bad("forbidden", 403);
        const [orders, tickets, bookings] = await Promise.all([
          q<{ count: number; total: number }>(
            `SELECT COUNT(*)::int AS count, COALESCE(SUM(total),0)::int AS total FROM orders WHERE status='paid' AND created_at >= now() - interval '30 days'`,
          ),
          q<{ count: number }>(
            `SELECT COUNT(*)::int AS count FROM tickets WHERE created_at >= now() - interval '30 days'`,
          ),
          q<{ count: number }>(
            `SELECT COUNT(*)::int AS count FROM bookings WHERE status='new'`,
          ),
        ]);
        return NextResponse.json({
          orders: orders[0] || { count: 0, total: 0 },
          tickets: tickets[0]?.count || 0,
          bookings: bookings[0]?.count || 0,
        });
      }
      default:
        return bad("unknown_view");
    }
  } catch (e: any) {
    if (String(e?.message) === "db_not_configured")
      return bad("db_not_configured", 503);
    return bad(String(e?.message || e).slice(0, 200), 500);
  }
}

// Simple one-perm-required kinds. Kinds needing an OR of several perms, or
// that are always super_admin-only regardless of perms, are handled as
// special cases below (not in this map) - see the CRITICAL EXCEPTIONS note
// in CLAUDE.md: approving/rejecting a marketplace organizer and changing
// the commission percent are financial-trust decisions that stay
// super_admin-only even for a crew_admin holding the 'marketplace' perm.
const KIND_PERM: Record<string, string> = {
  "budget.save": "ops_budgeter",
  "doc.create": "ops_invoices",
  "doc.update": "ops_invoices",
  "doc.status": "ops_invoices",
  "doc.delete": "ops_invoices",
  "payment.delete": "ops_payments",
  "payout.save": "ops_payouts",
  "payout.togglePaid": "ops_payouts",
  "payout.delete": "ops_payouts",
  "expense.save": "ops_expenses",
  "expense.delete": "ops_expenses",
  "checklist.template.save": "ops_checklists",
  "checklist.template.delete": "ops_checklists",
  "checklist.init": "ops_checklists",
  "checklist.item.add": "ops_checklists",
  "checklist.item.toggle": "ops_checklists",
  "checklist.item.delete": "ops_checklists",
  "lead.save": "ops_pipeline",
  "lead.move": "ops_pipeline",
  "lead.convert": "ops_pipeline",
  "lead.delete": "ops_pipeline",
  "promo.save": "ops_promos",
  "promo.delete": "ops_promos",
  "tourEvent.save": "events",
  "tourEvent.status": "events",
  "tourEvent.delete": "events",
  "tourEvent.recoverLegacyEvents": "events",
  "tourEvent.verifyRecovery": "events",
  "product.save": "products",
  "product.delete": "products",
  "product.restore": "products",
  "merchSupplier.save": "ops_merch",
  "merchSupplier.delete": "ops_merch",
  "merchQuote.save": "ops_merch",
  "merchQuote.delete": "ops_merch",
  "merchInventory.record": "ops_merch",
  "merchFulfillment.save": "ops_merch",
  "merchVariant.save": "ops_merch",
  "merchVariant.delete": "ops_merch",
  "merchPurchaseOrder.save": "ops_merch",
  "merchPurchaseOrder.cancel": "ops_merch",
  "eventOps.save": "events",
  "supplier.save": "ops_contacts",
  "supplier.delete": "ops_contacts",
};
// CRITICAL EXCEPTIONS: always super_admin-only, whatever perms a
// crew_admin holds. Approving/rejecting an organizer creates/relies on a
// live Paystack payout subaccount (real money routing); the commission
// percent changes UGT's cut of every future marketplace sale. Suspending an
// organizer, reinstating one, or approving/rejecting/cancelling a marketplace
// event changes public sellability and partner trust, so those also stay with
// the owner until a separate reviewed approval workflow exists.
const SUPER_ADMIN_ONLY_KINDS = new Set([
  "marketplaceOrganizer.approve",
  "marketplaceOrganizer.reject",
  "marketplaceOrganizer.suspend",
  "marketplaceOrganizer.reinstate",
  "marketplaceCommission.save",
  "marketplaceEvent.approve",
  "marketplaceEvent.reject",
  "marketplaceEvent.cancel",
]);

export async function POST(req: Request) {
  if (!(await verifyAdminSession(req))) return bad("unauthorized", 401);
  if (!requireOrigin(req)) return bad("bad_origin", 403);
  let body: any;
  try {
    body = await req.json();
  } catch {
    return bad("invalid_json");
  }
  const kind = s(body?.kind, 60);
  const d = body?.data ?? {};

  if (SUPER_ADMIN_ONLY_KINDS.has(kind)) {
    if (!isSuperAdmin(req)) return bad("forbidden", 403);
  } else if (kind === "event.save") {
    // Only the Payments tool uses this mutation. Budgeter writes its event
    // header through budget.save, so it never needs authority to alter terms.
    if (!hasPerm(req, "ops_payments")) return bad("forbidden", 403);
  } else if (kind === "event.delete") {
    // Deleting an event cascades its budgets, payments, expenses, payouts
    // and checklist. Keep this irreversible operation with the owner.
    if (!isSuperAdmin(req)) return bad("forbidden", 403);
  } else if (kind === "payment.record") {
    // Recorded from both the Payments tab (event deposits) and the
    // Invoices tab (paying down an invoice) - either perm may call it.
    if (!hasAnyPerm(req, ["ops_payments", "ops_invoices"]))
      return bad("forbidden", 403);
  } else if (
    kind === "contact.save" ||
    kind === "contact.delete" ||
    kind === "contact.followup.complete"
  ) {
    // The target record, not merely the screen, defines the authority. This
    // prevents a school liaison from changing a hidden talent/partner row by
    // replaying the request outside the Control Room UI.
    await ensureOpsSchema();
    const id = intOrNull(d.id);
    if (kind !== "contact.save" && !id) return bad("missing_id");
    const existing = id
      ? await q<{ contact_type: string }>(
          `SELECT contact_type FROM ops_contacts WHERE id=$1`,
          [id],
        )
      : [];
    if (id && !existing.length) return bad("not_found", 404);
    const existingType = existing[0]
      ? contactType(existing[0].contact_type)
      : null;
    if (existingType && !canManageContactType(req, existingType))
      return bad("forbidden", 403);
    const type =
      kind === "contact.save" ? contactType(d.contactType) : existingType;
    if (!type || !canManageContactType(req, type)) return bad("forbidden", 403);
  } else if (KIND_PERM[kind]) {
    if (!hasPerm(req, KIND_PERM[kind])) return bad("forbidden", 403);
  }
  // Unknown kinds fall through unscoped and 400 in the switch below, same
  // as before this change - there is nothing sensitive to gate for a kind
  // that doesn't exist.
  if (!hasDb()) return bad("db_not_configured", 503);

  try {
    await ensureOpsSchema();
    switch (kind) {
      // ---- Events ----
      case "event.save": {
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        const fields = [
          name,
          s(d.school, 200),
          dateOrNull(d.eventDate),
          s(d.distanceBand || "near", 10),
          intOrNull(d.agreedAmount),
          dateOrNull(d.nextDueDate),
          s(d.status || "planned", 30),
        ];
        let row;
        if (id) {
          row = await q(
            `UPDATE ops_events SET name=$1, school=$2, event_date=$3, distance_band=$4, agreed_amount=$5, next_due_date=$6, status=$7, updated_at=now() WHERE id=$8 RETURNING *`,
            [...fields, id],
          );
        } else {
          row = await q(
            `INSERT INTO ops_events (name, school, event_date, distance_band, agreed_amount, next_due_date, status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
            fields,
          );
        }
        await opsAudit("ops.event.save", { id: row[0]?.id, name });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "eventOps.save": {
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        const status = s(d.status, 30) || "planned";
        const allowed = new Set([
          "planned",
          "confirmed",
          "in_progress",
          "completed",
          "cancelled",
        ]);
        if (!name || !allowed.has(status)) return bad("invalid_event");
        const fields = [
          name,
          s(d.school, 200),
          dateOrNull(d.eventDate),
          status,
        ];
        const row = id
          ? await q(
              `UPDATE ops_events SET name=$1, school=$2, event_date=$3,
               status=$4, updated_at=now() WHERE id=$5 RETURNING
               id,name,school,event_date::text AS event_date,status,updated_at`,
              [...fields, id],
            )
          : await q(
              `INSERT INTO ops_events (name,school,event_date,status)
               VALUES ($1,$2,$3,$4) RETURNING
               id,name,school,event_date::text AS event_date,status,updated_at`,
              fields,
            );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.event.header.save", {
          id: row[0].id,
          name,
          status,
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "event.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        await q(`DELETE FROM ops_events WHERE id=$1`, [id]);
        await opsAudit("ops.event.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Budgets (versioned: every save is a new immutable version) ----
      case "budget.save": {
        let eventId = intOrNull(d.eventId);
        const data = d.data;
        if (!data || typeof data !== "object") return bad("missing_data");
        if (!eventId) {
          // Create the event from the budget header so the Budgeter can start
          // from a blank sheet. Do not create a made-up event label in the
          // operational ledger when the user has not supplied a real one.
          const name = s(data.eventName, 200);
          if (!name) return bad("missing_event_name");
          const ev = await q(
            `INSERT INTO ops_events (name, school, event_date, distance_band) VALUES ($1,$2,$3,$4) RETURNING id`,
            [
              name,
              s(data.school, 200),
              dateOrNull(data.eventDate),
              s(data.distanceBand || "near", 10),
            ],
          );
          eventId = ev[0].id;
        } else {
          // Keep the event header in sync with the budget sheet.
          await q(
            `UPDATE ops_events SET name=COALESCE(NULLIF($1,''),name), school=$2, event_date=COALESCE($3,event_date), distance_band=$4, updated_at=now() WHERE id=$5`,
            [
              s(data.eventName, 200),
              s(data.school, 200),
              dateOrNull(data.eventDate),
              s(data.distanceBand || "near", 10),
              eventId,
            ],
          );
        }
        const v = await q<{ next: number }>(
          `SELECT COALESCE(MAX(version),0)+1 AS next FROM ops_budgets WHERE event_id=$1`,
          [eventId],
        );
        const version = Number(v[0].next);
        const ins = await q(
          `INSERT INTO ops_budgets (event_id, version, data) VALUES ($1,$2,$3) RETURNING id, version, created_at`,
          [eventId, version, JSON.stringify(data)],
        );
        await opsAudit("ops.budget.save", { eventId, version });
        return NextResponse.json({ ok: true, eventId, row: ins[0] });
      }

      // ---- Documents (quote / invoice; receipts are auto-created) ----
      case "doc.create": {
        const docType = s(d.docType, 20) as DocType;
        if (!["quote", "invoice"].includes(docType)) return bad("bad_doc_type");
        const lines = documentLines(d.lines);
        if (!lines) return bad("invalid_document_lines");
        const eventId = intOrNull(d.eventId);
        const sourceBudgetId = intOrNull(d.sourceBudgetId);
        if (sourceBudgetId) {
          const budget = await q<{ event_id: number }>(
            `SELECT event_id FROM ops_budgets WHERE id=$1`,
            [sourceBudgetId],
          );
          if (!budget.length || !eventId || budget[0].event_id !== eventId)
            return bad("budget_event_mismatch", 409);
        }
        const row = await createNumberedDocument(docType, {
          eventId,
          sourceBudgetId,
          invoiceId: null,
          billTo: {
            name: s(d.billToName, 200),
            org: s(d.billToOrg, 200),
            phone: s(d.billToPhone, 40),
            email: s(d.billToEmail, 200),
            address: s(d.billToAddress, 300),
          },
          lines,
          paymentTerms: s(d.paymentTerms, 1000),
          dueDate: dateOrNull(d.dueDate),
          payDetails: s(d.payDetails, 1000),
          notes: s(d.notes, 1000),
          status: "draft",
        });
        await opsAudit("ops.doc.create", {
          id: row.id,
          doc_number: row.doc_number,
          docType,
        });
        return NextResponse.json({ ok: true, row });
      }
      case "doc.update": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const lines = documentLines(d.lines);
        if (!lines) return bad("invalid_document_lines");
        // Once it has been issued externally, retain the exact factual copy.
        // Corrections require a new numbered document, not a silent rewrite.
        const updated = await q(
          `UPDATE ops_documents SET bill_to=$1, lines=$2, payment_terms=$3, due_date=$4, pay_details=$5, notes=$6, updated_at=now()
           WHERE id=$7 AND status='draft' AND doc_type IN ('quote','invoice') RETURNING id`,
          [
            JSON.stringify({
              name: s(d.billToName, 200),
              org: s(d.billToOrg, 200),
              phone: s(d.billToPhone, 40),
              email: s(d.billToEmail, 200),
              address: s(d.billToAddress, 300),
            }),
            JSON.stringify(lines),
            s(d.paymentTerms, 1000),
            dateOrNull(d.dueDate),
            s(d.payDetails, 1000),
            s(d.notes, 1000),
            id,
          ],
        );
        if (!updated.length) return bad("document_not_editable_after_issue", 409);
        await opsAudit("ops.doc.update", { id });
        return NextResponse.json({ ok: true });
      }
      case "doc.status": {
        const id = intOrNull(d.id);
        const status = s(d.status, 20);
        if (!id) return bad("missing_id");
        const docs = await q<{ doc_type: string; status: string }>(
          `SELECT doc_type, status FROM ops_documents WHERE id=$1`,
          [id],
        );
        if (!docs.length) return bad("not_found", 404);
        const current = docs[0];
        const permitted =
          (current.doc_type === "invoice" && current.status === "draft" && status === "sent") ||
          (current.doc_type === "quote" && current.status === "draft" && status === "sent") ||
          (current.doc_type === "quote" && current.status === "sent" && ["accepted", "declined"].includes(status));
        // Payment-derived statuses and receipts are server-generated only.
        if (!permitted) return bad("invalid_document_status_transition", 409);
        const updated = await q(
          `UPDATE ops_documents SET status=$1, updated_at=now() WHERE id=$2 AND status=$3 RETURNING id`,
          [status, id, current.status],
        );
        if (!updated.length) return bad("document_changed_retry", 409);
        await opsAudit("ops.doc.status", { id, status });
        return NextResponse.json({ ok: true });
      }
      case "doc.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const deleted = await q(
          `DELETE FROM ops_documents WHERE id=$1 AND status='draft'
           AND NOT EXISTS (SELECT 1 FROM ops_payments WHERE invoice_id=$1)
           RETURNING id`,
          [id],
        );
        if (!deleted.length) return bad("document_not_deletable_after_issue", 409);
        await opsAudit("ops.doc.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Payments ----
      case "payment.record": {
        const amount = positiveAmount(d.amount);
        if (!amount) return bad("bad_amount");
        const invoiceId = intOrNull(d.invoiceId);
        let eventId = intOrNull(d.eventId);
        let receipt: { id: number; doc_number: string } | null = null;
        let newStatus: string | null = null;
        if (invoiceId) {
          const inv = await q<any>(
            `SELECT * FROM ops_documents WHERE id=$1 AND doc_type='invoice'`,
            [invoiceId],
          );
          if (!inv.length) return bad("invoice_not_found", 404);
          if (inv[0].status === "draft") return bad("issue_invoice_before_recording_payment", 409);
          if (eventId && inv[0].event_id && eventId !== inv[0].event_id)
            return bad("invoice_event_mismatch", 409);
          if (!eventId) eventId = inv[0].event_id;
          const lines: DocLine[] =
            typeof inv[0].lines === "string"
              ? JSON.parse(inv[0].lines)
              : inv[0].lines || [];
          const total = docTotals(lines).total;
          const paid = await paidForInvoice(invoiceId);
          if (!Number.isSafeInteger(total) || total < 1 || amount > total - paid)
            return bad("payment_exceeds_invoice_balance", 409);
        }
        if (!eventId) return bad("missing_eventId");
        const methods = new Set(["mpesa", "bank", "cash", "cheque", "other"]);
        const method = s(d.method || "mpesa", 30).toLowerCase();
        if (!methods.has(method)) return bad("invalid_payment_method");
        const pay = await q(
          `INSERT INTO ops_payments (event_id, invoice_id, amount, paid_on, method, reference) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [
            eventId,
            invoiceId,
            amount,
            dateOrNull(d.paidOn) || new Date().toISOString().slice(0, 10),
            method,
            s(d.reference, 100),
          ],
        );
        if (invoiceId) {
          const inv = (
            await q<any>(`SELECT * FROM ops_documents WHERE id=$1`, [invoiceId])
          )[0];
          const lines: DocLine[] =
            typeof inv.lines === "string"
              ? JSON.parse(inv.lines)
              : inv.lines || [];
          const total = docTotals(lines).total;
          const paid = await paidForInvoice(invoiceId);
          newStatus = paid >= total ? "paid" : "part-paid";
          await q(
            `UPDATE ops_documents SET status=$1, updated_at=now() WHERE id=$2`,
            [newStatus, invoiceId],
          );
          if (newStatus === "paid") {
            // Full balance settled: auto-issue a receipt referencing the invoice.
            receipt = await createNumberedDocument("receipt", {
              eventId,
              sourceBudgetId: null,
              invoiceId,
              billTo:
                typeof inv.bill_to === "string"
                  ? JSON.parse(inv.bill_to)
                  : inv.bill_to || {},
              lines: [
                {
                  label: `Payment received - invoice ${inv.doc_number}`,
                  qty: 1,
                  amount: total,
                },
              ],
              paymentTerms: "",
              dueDate: null,
              payDetails: "",
              notes: `Settles invoice ${inv.doc_number} in full.`,
              status: "issued",
            });
          }
        }
        await opsAudit("ops.payment.record", {
          id: pay[0].id,
          amount,
          invoiceId,
          receipt: receipt?.doc_number || null,
        });
        return NextResponse.json({
          ok: true,
          row: pay[0],
          invoiceStatus: newStatus,
          receipt,
        });
      }
      case "payment.delete": {
        return bad("payment_records_are_immutable", 409);
      }

      // ---- Contacts ----
      case "contact.save": {
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        const status = s(d.status || "lead", 30);
        if (!(CONTACT_STATUSES as readonly string[]).includes(status))
          return bad("invalid_contact_status");
        const fields = [
          name,
          s(d.org, 200),
          s(d.role, 100),
          s(d.phone, 40),
          s(d.email, 200),
          s(d.notes, 2000),
          dateOrNull(d.nextFollowup),
          status,
          contactType(d.contactType),
        ];
        let row;
        if (id)
          row = await q(
            `UPDATE ops_contacts SET name=$1, org=$2, role=$3, phone=$4, email=$5, notes=$6, next_followup=$7, status=$8, contact_type=$9 WHERE id=$10 RETURNING *`,
            [...fields, id],
          );
        else
          row = await q(
            `INSERT INTO ops_contacts (name, org, role, phone, email, notes, next_followup, status, contact_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
            fields,
          );
        await opsAudit("ops.contact.save", { id: row[0]?.id, name });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "contact.followup.complete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        // This is intentionally not a messaging action. It only records that
        // a staff member completed a relationship touchpoint today and, if
        // they chose one, stores the next follow-up date.
        const row = await q(
          `UPDATE ops_contacts
             SET last_contacted_at=CURRENT_DATE, next_followup=$1
           WHERE id=$2 RETURNING *`,
          [dateOrNull(d.nextFollowup), id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.contact.followup.complete", {
          id,
          nextFollowup: dateOrNull(d.nextFollowup),
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "contact.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        await q(`DELETE FROM ops_contacts WHERE id=$1`, [id]);
        await opsAudit("ops.contact.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Crew payouts ----
      case "payout.save": {
        const id = intOrNull(d.id);
        const eventId = intOrNull(d.eventId);
        const person = s(d.person, 200);
        if (!person) return bad("missing_person");
        if (!id && !eventId) return bad("missing_eventId");
        const payoutAmount = positiveAmount(d.amount);
        if (!payoutAmount) return bad("bad_amount");
        const fields = [
          person,
          s(d.phone, 40),
          s(d.role, 100),
          payoutAmount,
        ];
        let row;
        if (id)
          row = await q(
            `UPDATE ops_crew_payouts SET person=$1, phone=$2, role=$3, amount=$4
             WHERE id=$5 AND paid=false RETURNING *`,
            [...fields, id],
          );
        else
          row = await q(
            `INSERT INTO ops_crew_payouts (event_id, person, phone, role, amount) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
            [eventId, ...fields],
          );
        if (!row.length) return bad("paid_payout_is_immutable", 409);
        await opsAudit("ops.payout.save", { id: row[0]?.id, person });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "payout.togglePaid": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE ops_crew_payouts SET paid=true, paid_on=CURRENT_DATE
           WHERE id=$1 AND paid=false RETURNING *`,
          [id],
        );
        if (!row.length) return bad("payout_already_marked_paid", 409);
        await opsAudit("ops.payout.togglePaid", { id, paid: row[0]?.paid });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "payout.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const deleted = await q(
          `DELETE FROM ops_crew_payouts WHERE id=$1 AND paid=false RETURNING id`,
          [id],
        );
        if (!deleted.length) return bad("paid_payout_is_immutable", 409);
        await opsAudit("ops.payout.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Expenses ----
      case "expense.save": {
        const id = intOrNull(d.id);
        const eventId = intOrNull(d.eventId);
        const label = s(d.label, 300);
        if (!label) return bad("missing_label");
        if (!id && !eventId) return bad("missing_eventId");
        if (id) return bad("expense_records_are_immutable", 409);
        const expenseAmount = positiveAmount(d.amount);
        if (!expenseAmount) return bad("bad_amount");
        const fields = [
          label,
          s(d.category || "general", 100),
          expenseAmount,
          dateOrNull(d.spentOn) || new Date().toISOString().slice(0, 10),
          s(d.note, 500),
        ];
        let row;
        row = await q(
          `INSERT INTO ops_expenses (event_id, label, category, amount, spent_on, note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [eventId, ...fields],
        );
        await opsAudit("ops.expense.save", { id: row[0]?.id, label });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "expense.delete": {
        return bad("expense_records_are_immutable", 409);
      }

      // ---- Checklists ----
      case "checklist.template.save": {
        const id = intOrNull(d.id);
        const label = s(d.label, 300);
        if (!label) return bad("missing_label");
        let row;
        if (id)
          row = await q(
            `UPDATE ops_checklist_templates SET label=$1 WHERE id=$2 RETURNING *`,
            [label, id],
          );
        else {
          const m = await q<{ next: string }>(
            `SELECT COALESCE(MAX(sort),0)+1 AS next FROM ops_checklist_templates`,
          );
          row = await q(
            `INSERT INTO ops_checklist_templates (label, sort) VALUES ($1,$2) RETURNING *`,
            [label, Number(m[0].next)],
          );
        }
        await opsAudit("ops.checklist.template.save", { id: row[0]?.id });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "checklist.template.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        await q(`DELETE FROM ops_checklist_templates WHERE id=$1`, [id]);
        await opsAudit("ops.checklist.template.delete", { id });
        return NextResponse.json({ ok: true });
      }
      case "checklist.init": {
        // Copy the master template onto an event (only items it doesn't have yet).
        const eventId = intOrNull(d.eventId);
        if (!eventId) return bad("missing_eventId");
        const tpl = await q<any>(
          `SELECT label, sort FROM ops_checklist_templates ORDER BY sort, id`,
        );
        const existing = await q<any>(
          `SELECT label FROM ops_checklist_items WHERE event_id=$1`,
          [eventId],
        );
        const have = new Set(existing.map((r: any) => r.label));
        let added = 0;
        for (const t of tpl) {
          if (have.has(t.label)) continue;
          await q(
            `INSERT INTO ops_checklist_items (event_id, label, sort) VALUES ($1,$2,$3)`,
            [eventId, t.label, t.sort],
          );
          added++;
        }
        await opsAudit("ops.checklist.init", { eventId, added });
        return NextResponse.json({ ok: true, added });
      }
      case "checklist.item.add": {
        const eventId = intOrNull(d.eventId);
        const label = s(d.label, 300);
        if (!eventId || !label) return bad("missing_fields");
        const m = await q<{ next: string }>(
          `SELECT COALESCE(MAX(sort),0)+1 AS next FROM ops_checklist_items WHERE event_id=$1`,
          [eventId],
        );
        const row = await q(
          `INSERT INTO ops_checklist_items (event_id, label, sort) VALUES ($1,$2,$3) RETURNING *`,
          [eventId, label, Number(m[0].next)],
        );
        await opsAudit("ops.checklist.item.add", { eventId, id: row[0]?.id });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "checklist.item.toggle": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE ops_checklist_items SET done_at = CASE WHEN done_at IS NULL THEN now() ELSE NULL END WHERE id=$1 RETURNING *`,
          [id],
        );
        await opsAudit("ops.checklist.item.toggle", {
          id,
          done: !!row[0]?.done_at,
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "checklist.item.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        await q(`DELETE FROM ops_checklist_items WHERE id=$1`, [id]);
        await opsAudit("ops.checklist.item.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Leads (booking pipeline) ----
      case "lead.save": {
        const plan = parsePlan(d.partnership);
        if (d.partnership != null && !plan) return bad("invalid_partnership");
        const payload = plan ? JSON.stringify(plan) : null;
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        const fields = [
          name,
          s(d.org, 200),
          s(d.phone, 40),
          s(d.email, 200),
          s(d.note, 2000),
        ];
        let row;
        if (id)
          row = await q(
            // Stage changes must use lead.move below. Keeping ordinary edits
            // out of that path prevents a forged form request from skipping
            // the qualification and contracting workflow.
            `UPDATE ops_leads SET name=$1, org=$2, phone=$3, email=$4, note=$5, partnership=COALESCE($7::jsonb,partnership), updated_at=now() WHERE id=$6 RETURNING *`,
            [...fields, id, payload],
          );
        else
          row = await q(
            `INSERT INTO ops_leads (name, org, phone, email, note, stage, lost_reason, partnership) VALUES ($1,$2,$3,$4,$5,'new','',$6::jsonb) RETURNING *`,
            [...fields, payload],
          );
        if (!row.length && id) return bad("not_found", 404);
        await opsAudit("ops.lead.save", {
          id: row[0]?.id,
          name,
          stage: row[0]?.stage,
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "lead.move": {
        const id = intOrNull(d.id);
        const stage = s(d.stage, 20);
        if (!id) return bad("missing_id");
        if (!(LEAD_STAGES as readonly string[]).includes(stage))
          return bad("bad_stage");
        const existing = await q<{ stage: string }>(
          `SELECT stage FROM ops_leads WHERE id=$1`,
          [id],
        );
        if (!existing.length) return bad("not_found", 404);
        const current = existing[0].stage;
        const currentIndex = LEAD_STAGES.indexOf(current as any);
        const targetIndex = LEAD_STAGES.indexOf(stage as any);
        const canMoveToLost = stage === "lost" && current !== "lost" && current !== "completed";
        const canStep =
          currentIndex >= 0 &&
          targetIndex >= 0 &&
          stage !== "lost" &&
          current !== "lost" &&
          Math.abs(targetIndex - currentIndex) === 1;
        if (!canMoveToLost && !canStep) return bad("invalid_lead_transition");
        const lostReason = stage === "lost" ? s(d.lostReason, 300) : "";
        if (stage === "lost" && !lostReason) return bad("missing_lost_reason");
        const row = await q(
          `UPDATE ops_leads SET stage=$1, lost_reason=$2, updated_at=now() WHERE id=$3 RETURNING *`,
          [stage, lostReason, id],
        );
        await opsAudit("ops.lead.move", { id, stage });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "lead.convert": {
        // Confirmed lead becomes a real ops event, linked back to the lead.
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const lead = await q<any>(`SELECT * FROM ops_leads WHERE id=$1`, [id]);
        if (!lead.length) return bad("not_found", 404);
        if (lead[0].event_id)
          return NextResponse.json({
            ok: true,
            eventId: lead[0].event_id,
            already: true,
          });
        if (!["confirmed", "contracted"].includes(lead[0].stage))
          return bad("lead_not_ready_for_event");
        const ev = await q(
          `INSERT INTO ops_events (name, school, status) VALUES ($1,$2,'planned') RETURNING id`,
          [
            lead[0].org ? `${lead[0].org} event` : `${lead[0].name} event`,
            lead[0].org || "",
          ],
        );
        await q(
          `UPDATE ops_leads SET event_id=$1, updated_at=now() WHERE id=$2`,
          [ev[0].id, id],
        );
        await opsAudit("ops.lead.convert", { id, eventId: ev[0].id });
        return NextResponse.json({ ok: true, eventId: ev[0].id });
      }
      case "lead.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        await q(`DELETE FROM ops_leads WHERE id=$1`, [id]);
        await opsAudit("ops.lead.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Promos ----
      case "promo.save": {
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        const promoType = d.promoType === "fixed" ? "fixed" : "percent";
        const discount = Math.max(0, Number(d.discount) || 0);
        const productIds = Array.isArray(d.productIds)
          ? d.productIds.slice(0, 100).map((x: any) => s(x, 100))
          : [];
        const fields = [
          name,
          promoType,
          discount,
          JSON.stringify(productIds),
          dateOrNull(d.startsOn),
          dateOrNull(d.endsOn),
          s(d.bannerText, 300),
          s(d.code, 60),
          intOrNull(d.maxUses),
          d.active !== false,
        ];
        let row;
        if (id)
          row = await q(
            `UPDATE ops_promos SET name=$1, promo_type=$2, discount=$3, product_ids=$4, starts_on=$5, ends_on=$6, banner_text=$7, code=$8, max_uses=$9, active=$10 WHERE id=$11 RETURNING *`,
            [...fields, id],
          );
        else
          row = await q(
            `INSERT INTO ops_promos (name, promo_type, discount, product_ids, starts_on, ends_on, banner_text, code, max_uses, active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
            fields,
          );
        await opsAudit("ops.promo.save", { id: row[0]?.id, name });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "promo.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        await q(`DELETE FROM ops_promos WHERE id=$1`, [id]);
        await opsAudit("ops.promo.delete", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Tour events (ticketed concerts / school tour stops / past clients) ----
      // The single DB source app/api/site-data/events/route.ts, the shop/ticket
      // checkout pricing layer (lib/server/catalog.ts) and the /events JSON-LD
      // (app/_lib/jsonld.ts eventsFromDb) all read from this same table.
      case "tourEvent.status": {
        const input=parseEventStatusChange(d);
        if(!input)return bad('invalid_status_change');
        try {
          const row=await changeEventStatus(input,adminActor(req));
          bumpEventPublicTruth(input.id);
          return NextResponse.json({ok:true,row});
        } catch(error) {
          const code=error instanceof Error?error.message:'';
          if(error instanceof EventPublicationError)return NextResponse.json({error:code,fields:error.fields},{status:400});
          if(code==='event_conflict')return bad(code,409);
          if(code==='not_found')return bad(code,404);
          if(['event_details_required','event_review_required','invalid_partner_details','partner_details_required','partner_ticket_url_required'].includes(code))return bad(code);
          throw error;
        }
      }
      case "tourEvent.save": {
        const kind = ["ticketed", "school", "past", "partner"].includes(d.kind)
          ? d.kind
          : null;
        const name = s(d.name, 200);
        if (!kind) return bad("bad_kind");
        if (!name) return bad("missing_name");
        // Full lifecycle (lib/server/event-lifecycle.ts). An unrecognised
        // status now falls back to the safest state instead of the most
        // permissive one: a malformed payload must never be able to publish
        // an event or make it sellable.
        const status = isEventStatus(d.status) ? d.status : "draft";
        if(kind==='ticketed'&&['published','ongoing'].includes(status)&&(!dateOrNull(d.eventDate)||!s(d.venue,300)))return bad('event_details_required');
        const tierInput = validateEventTiers(kind === 'ticketed' ? d.tiers : []);
        if (!tierInput.ok) return bad(tierInput.error);
        const tiers = tierInput.tiers;
        const rawPartner=d.partnerDetails??{...EMPTY_PARTNER,admission:'unconfirmed'};
        const partner = kind === 'partner' ? parsePartnerDetails(rawPartner,{draft:isPartnerDraft(status)}) : null;
        if (kind === 'partner') {
          const error = partnerPublicationError(rawPartner, {status, image:d.image, eventDate:dateOrNull(d.eventDate), venue:s(d.venue,300)});
          if (error) return NextResponse.json({error,fields:partnerPublicationIssues(rawPartner,{status,image:d.image,eventDate:dateOrNull(d.eventDate),venue:s(d.venue,300)})},{status:400});
          if(typeof d.image==='string')d.image=normalizePosterUrl(d.image);
        } else if (d.partnerDetails != null) return bad('unexpected_partner_details');
        const priority = intOrNull(d.priority) ?? 0;
        let id = s(d.id, 60);
        if(d.active!==false&&isRetiredColorBlastProduct(id))return bad('product_collection_retired',409);
        const isNew = !id;
        const updatedAt=d.updatedAt===undefined||d.updatedAt===''?null:d.updatedAt;
        if(updatedAt!==null&&(typeof updatedAt!=='string'||updatedAt.length>50||!Number.isFinite(Date.parse(updatedAt))))return bad('invalid_event_version');
        const categorySupplied=d.categoryId!==undefined;
        const category=d.categoryId===null||d.categoryId===''?null:d.categoryId;
        if(categorySupplied){
          if(category!==null&&!isEventCategoryId(category))return bad('invalid_event_category');
          await ensureEventCategorySchema();
          if(category!==null){
            const allowed=await q(`SELECT id FROM event_categories WHERE id=$1 AND (active OR EXISTS(SELECT 1 FROM tour_events WHERE id=$2 AND category_id=$1))`,[category,id||null]);
            if(!allowed.length)return bad('event_category_unavailable');
          }
        }
        if (isNew) {
          const base = slugify(name);
          id = base;
          // Guarantee a free primary key without a race: retry with a numeric
          // suffix until INSERT succeeds (collisions are rare — admin-entered
          // names — so this loop runs once almost every time).
          for (let n = 2; n < 50; n++) {
            const exists = await q(`SELECT 1 FROM tour_events WHERE id=$1`, [
              id,
            ]);
            if (!exists.length) break;
            id = `${base}-${n}`;
          }
        }
        const fields = [
          kind,
          name,
          id,
          dateOrNull(d.eventDate),
          s(d.dateLabel, 60),
          s(d.eventTime, 30),
          s(d.venue, 300),
          s(d.city, 100),
          s(d.accent, 20),
          status,
          priority,
          s(d.image, 400),
          s(d.description, 2000),
          JSON.stringify(tiers),
          s(d.logo, 400),
          s(d.testimonial, 2000),
          partner ? JSON.stringify(partner) : null,
        ];
        let row;
        if (isNew) {
          row = await q(
            `INSERT INTO tour_events (id, kind, name, slug, event_date, date_label, event_time, venue, city, accent, status, priority, image, description, tiers, logo, testimonial, partner_details${categorySupplied?', category_id':''})
             SELECT $3,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb${categorySupplied?',$18::text WHERE $18::text IS NULL OR EXISTS(SELECT 1 FROM event_categories WHERE id=$18 AND active)':''} RETURNING *`,
            categorySupplied?[...fields,category]:fields,
          );
          if(!row.length)return bad('event_category_unavailable');
        } else {
          // Read the current date first so a move can be recorded rather than
          // silently overwritten (previous_start_at, below).
          const before = await q<{ event_date: string | null; kind:string }>(
            `SELECT event_date::text AS event_date,kind FROM tour_events WHERE id=$1`,
            [id],
          );
          if (!before.length) return bad('not_found',404);
          if (before[0].kind !== kind) return bad('event_kind_immutable');
          row = await q(
            `UPDATE tour_events SET kind=$1, name=$2, event_date=$4, date_label=$5, event_time=$6, venue=$7, city=$8, accent=$9,
               status=$10, priority=$11, image=$12, description=$13, tiers=$14, logo=$15, testimonial=$16, partner_details=$17::jsonb${categorySupplied?', category_id=$19::text':''}, updated_at=now()
             WHERE id=$3 AND kind=$1 AND ($18::timestamptz IS NULL OR updated_at=$18::timestamptz)${categorySupplied?' AND ($19::text IS NULL OR category_id=$19::text OR EXISTS(SELECT 1 FROM event_categories WHERE id=$19 AND active))':''} RETURNING *`,
            categorySupplied?[...fields,updatedAt,category]:[...fields,updatedAt],
          );
          if (!row.length) return bad("event_conflict", 409);
          const oldDate = before[0]?.event_date
            ? String(before[0].event_date).slice(0, 10)
            : null;
          const newDate = dateOrNull(d.eventDate);
          if (oldDate && newDate && oldDate !== newDate) {
            // Preserve the old date for buyers and for Google, and count how
            // many ticket holders are affected so staff can see who needs to
            // be told. Nothing is emailed automatically from here.
            await q(
              `UPDATE tour_events SET previous_start_at=$1 WHERE id=$2`,
              [oldDate, id],
            );
            const affected = await q<{ n: string }>(
              `SELECT COUNT(*)::text AS n FROM tickets WHERE event_id=$1`,
              [id],
            );
            row[0].previous_start_at = oldDate;
            row[0].affected_ticket_holders = Number(affected[0]?.n || 0);
          }
        }
        // A recovered row (lib/server/recovered-legacy-events.ts) starts
        // `unverified`. Publishing it IS the human verification act, so record
        // who did it and when — a published recovered event must never still
        // be labelled unverified. This is the whole point of keeping
        // "recovered from history" and "confirmed commercially" apart.
        if (status === "published"||status==='announced') {
          let prior: any = row[0]?.recovery;
          if (typeof prior === "string") {
            try { prior = JSON.parse(prior); } catch { prior = null; }
          }
          if (prior && typeof prior === "object" && prior.recovered_from_commit) {
            const merged = {
              ...prior,
              verification_status: "verified",
              verified_at: new Date().toISOString(),
              verified_by: adminActor(req),
            };
            await q(`UPDATE tour_events SET recovery=$1 WHERE id=$2`, [
              JSON.stringify(merged),
              row[0].id,
            ]);
            row[0].recovery = merged;
          }
        }
        await opsAudit("ops.tourEvent.save", {
          id: row[0]?.id,
          kind,
          name,
          status,
          ...(categorySupplied?{categoryId:category}:{}),
        });
        if (status === "published" ||status==='announced'||status==='completed')
          after(() => pingIndexNow(["/events", "/experience", "/portfolio",`/events/${row[0]?.slug || id}`]));
        // Commercial mutation: the public list, leaf, sitemap and JSON-LD must
        // drop what they were serving now, not on the next deploy.
        bumpEventPublicTruth(row[0]?.id);
        return NextResponse.json({ ok: true, row: row[0] });
      }
      // One-time recovery of the three LEGACY ticketed events that shipped
      // before the DB cutover. See lib/server/recovered-legacy-events.ts:
      // these are evidence recovered from source history, NOT verified
      // commercial facts, so nothing here may publish an event or overwrite
      // an existing row.
      //
      // Atomic: one BEGIN/COMMIT through lib/server/db.ts's Pool (the same
      // pattern as createNumberedDocument), so a failure part-way through
      // rolls the whole batch back rather than leaving half the history
      // restored. Idempotent: ON CONFLICT DO NOTHING means a second run, a
      // concurrent run, or a row staff have since edited or cancelled is
      // never touched and can never be duplicated.
      //
      // Status is never `published`: a past date is recorded as `completed`
      // (history, not sellable), a future date stays `draft` until a human
      // confirms it. See recoveryStatusFor().
      case "tourEvent.recoverLegacyEvents": {
        const check = validateRecoveredEvents();
        if (!check.ok) {
          console.error("[recoverLegacyEvents] invalid recovery data", check.errors);
          return bad("recovery_data_invalid", 500);
        }
        const pool = db();
        if (!pool) return bad("db_not_configured", 503);
        const today = new Date().toISOString().slice(0, 10);
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const recovered: Record<string, string> = {};
          const skipped: string[] = [];
          for (const ev of RECOVERED_LEGACY_EVENTS) {
            const status = recoveredStatus(ev, today);
            const r = await client.query(
              `INSERT INTO tour_events (id, kind, name, slug, event_date, date_label, event_time, venue, city, accent, status, priority, image, description, tiers, logo, testimonial, recovery)
               VALUES ($1,$2,$3,'',$4,'',$5,$6,$7,$8,$9,0,$10,$11,$12,'','',$13)
               ON CONFLICT (id) DO NOTHING RETURNING id`,
              [
                ev.id,
                ev.kind,
                ev.name,
                ev.eventDate,
                ev.eventTime,
                ev.venue,
                ev.city,
                ev.accent,
                status,
                ev.image,
                ev.description,
                JSON.stringify(ev.tiers),
                JSON.stringify(ev.provenance),
              ],
            );
            if (r.rowCount) recovered[ev.id] = status;
            else skipped.push(ev.id);
          }
          await client.query(
            `INSERT INTO audit_log (actor, action, detail) VALUES ($1,$2,$3)`,
            [
              adminActor(req),
              "ops.tourEvent.recoverLegacyEvents",
              JSON.stringify({
                recovered,
                skipped,
                recovered_from_commit:
                  RECOVERED_LEGACY_EVENTS[0]?.provenance.recovered_from_commit || "",
              }),
            ],
          );
          await client.query("COMMIT");
          bumpEventPublicTruth(null);
          return NextResponse.json({ ok: true, recovered, skipped });
        } catch (e: any) {
          await client.query("ROLLBACK").catch(() => {});
          console.error("[tourEvent.recoverLegacyEvents]", e);
          return bad("recovery_failed", 500);
        } finally {
          client.release();
          await pool.end();
        }
      }
      // Records that a human has actually checked a recovered event against
      // reality. Provenance is only meaningful if a person can mark the result
      // and is named for it.
      case "tourEvent.verifyRecovery": {
        const id = s(d.id, 60);
        const decision = s(d.decision, 20);
        if (!id) return bad("missing_id");
        if (!["verified", "rejected"].includes(decision))
          return bad("bad_decision");
        const rows = await q(
          `SELECT id, recovery FROM tour_events WHERE id=$1`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        const prior =
          typeof rows[0].recovery === "string"
            ? JSON.parse(rows[0].recovery)
            : rows[0].recovery;
        if (!prior || typeof prior !== "object" || !prior.recovered_from_commit)
          return bad("not_a_recovered_event", 409);
        const next = {
          ...prior,
          verification_status: decision,
          verified_at: new Date().toISOString(),
          verified_by: adminActor(req),
        };
        await q(`UPDATE tour_events SET recovery=$1, updated_at=now() WHERE id=$2`, [
          JSON.stringify(next),
          id,
        ]);
        await opsAudit("ops.tourEvent.verifyRecovery", { id, decision });
        return NextResponse.json({ ok: true, recovery: next });
      }
      case "tourEvent.delete": {
        // Soft delete: past ticket sales and the admin ledger reference the
        // event by name/id, so the row stays — only its public visibility
        // changes. Use tourEvent.save with status:'published' to restore it.
        const id = s(d.id, 60);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE tour_events SET status='cancelled', updated_at=now() WHERE id=$1 RETURNING id`,
          [id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.tourEvent.delete", { id });
        after(() => pingIndexNow(["/events", "/experience"]));
        // A cancelled event must stop being sellable immediately.
        bumpEventPublicTruth(id);
        return NextResponse.json({ ok: true });
      }

      // ---- Shop products ----
      case "product.save": {
        if(Object.keys(d).some(k=>!["id","name","price","costPrice","image","category","description","active","photos","sizeGuide","nameOnBackEnabled","madeToOrder"].includes(k)))return bad("unexpected_product_field");
        if(d.madeToOrder!==undefined&&typeof d.madeToOrder!=="boolean")return bad("invalid_made_to_order");
        if(d.nameOnBackEnabled!==undefined&&typeof d.nameOnBackEnabled!=="boolean")return bad("invalid_personalization_eligibility");
        let presentation;try{presentation=productPresentation(d)}catch{return bad("invalid_product_presentation")}
        await ensureProductPresentationSchema();
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        if(d.image!==undefined&&d.image!==""&&!isProductImageUrl(d.image))return bad("invalid_product_image");
        const price = Math.max(0, Math.round(Number(d.price) || 0));
        // Cost is owner-recorded and must never exceed the sell price. It is
        // never trusted from the browser beyond a non-negative integer clamp;
        // markup is recomputed server-side for display only.
        const costPrice = Math.max(0, Math.round(Number(d.costPrice) || 0));
        if (costPrice > price) return bad("cost_exceeds_price");
        let id = s(d.id, 60);
        const isNew = !id;
        if(!isNew&&d.madeToOrder===true){const tracked=await q<{inventory_tracked:boolean}>(`SELECT inventory_tracked FROM products WHERE id=$1`,[id]);if(tracked[0]?.inventory_tracked)return bad("stock_tracked_product_cannot_be_made_to_order",409);}
        if (isNew) {
          const base = slugify(name);
          id = base;
          for (let n = 2; n < 50; n++) {
            const exists = await q(`SELECT 1 FROM products WHERE id=$1`, [id]);
            if (!exists.length) break;
            id = `${base}-${n}`;
          }
        }
        const fields = [
          name,
          price,
          s(d.image, 400),
          s(d.category, 100),
          s(d.description, 2000),
          d.active !== false,
          costPrice,
          id,
          JSON.stringify(presentation.photos),
          presentation.sizeGuide,
          d.nameOnBackEnabled ?? null,
          d.madeToOrder ?? null,
        ];
        let row;
        if (isNew) {
          row = await q(
            `INSERT INTO products (name, price, image, category, description, active, cost_price, id, photos, size_guide, name_on_back_enabled,made_to_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::boolean,false),COALESCE($12::boolean,false)) RETURNING *`,
            fields,
          );
        } else {
          row = await q(
            `UPDATE products SET name=$1, price=$2, image=$3, category=$4, description=$5, active=$6, cost_price=$7, photos=$9, size_guide=$10, name_on_back_enabled=COALESCE($11::boolean,name_on_back_enabled), made_to_order=COALESCE($12::boolean,made_to_order), updated_at=now() WHERE id=$8 RETURNING *`,
            fields,
          );
          if (!row.length) return bad("not_found", 404);
        }
        await opsAudit("ops.product.save", { id: row[0]?.id, name, price, costPrice, nameOnBackEnabled:row[0]?.name_on_back_enabled===true });
        if (d.active !== false) after(() => pingIndexNow(["/shop"]));
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "product.restore": {
        // Only flip status, never replace catalogue fields from a stale editor.
        if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!["id","expectedRevision"].includes(k)))return bad("unexpected_product_field");
        if(typeof d.id!=="string"||!d.id||d.id.length>60)return bad("missing_id");
        if(typeof d.expectedRevision!=="string"||!d.expectedRevision||d.expectedRevision.length>100)return bad("invalid_product_revision");
        const id = d.id;
        if(isRetiredColorBlastProduct(id))return bad('product_collection_retired',409);
        const row = await q(
          `UPDATE products SET active=true, updated_at=now() WHERE id=$1 AND active=false AND updated_at::text=$2 RETURNING id, active, updated_at::text AS revision`,
          [id,d.expectedRevision],
        );
        if(!row.length)return bad("product_changed",409);
        await opsAudit("ops.product.restore",{id});
        after(()=>pingIndexNow(["/shop"]));
        return NextResponse.json({ok:true,row:row[0]});
      }
      case "product.delete": {
        // Soft delete: past orders/receipts resolve this id forever (see
        // lib/server/catalog.ts orderLines) — active:false just hides it from
        // the shop and the public site-data/checkout catalog.
        const id = s(d.id, 60);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE products SET active=false, updated_at=now() WHERE id=$1 RETURNING id`,
          [id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.product.delete", { id });
        after(() => pingIndexNow(["/shop"]));
        return NextResponse.json({ ok: true });
      }

      // ---- Private merchandise sourcing and quote comparison ----
      case "merchSupplier.save": {
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        const status = ["prospect", "active", "paused", "archived"].includes(
          s(d.status, 30),
        )
          ? s(d.status, 30)
          : "prospect";
        const fields = [
          name,
          s(d.service, 120),
          s(d.contactName, 200),
          s(d.phone, 40),
          s(d.email, 200),
          s(d.location, 200),
          intOrNull(d.leadDays),
          intOrNull(d.minimumOrder),
          s(d.notes, 2000),
          status,
        ];
        if (
          (fields[6] !== null && (fields[6] as number) < 0) ||
          (fields[7] !== null && (fields[7] as number) < 0)
        )
          return bad("invalid_supplier_terms");
        const row = id
          ? await q(
              `UPDATE merch_suppliers SET name=$1, service=$2, contact_name=$3, phone=$4, email=$5, location=$6, lead_days=$7, minimum_order=$8, notes=$9, status=$10, updated_at=now() WHERE id=$11 RETURNING *`,
              [...fields, id],
            )
          : await q(
              `INSERT INTO merch_suppliers (name, service, contact_name, phone, email, location, lead_days, minimum_order, notes, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
              fields,
            );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.merch.supplier.save", { id: row[0]?.id, name });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "merchSupplier.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        // Archive retains historic quotes and the vendor decision trail.
        const row = await q(
          `UPDATE merch_suppliers SET status='archived', updated_at=now() WHERE id=$1 RETURNING *`,
          [id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.merch.supplier.archive", { id });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "merchQuote.save": {
        const id = intOrNull(d.id);
        const supplierId = intOrNull(d.supplierId);
        const productId = s(d.productId, 60);
        if (!supplierId || !productId)
          return bad("missing_supplier_or_product");
        const supplier = await q(
          `SELECT id FROM merch_suppliers WHERE id=$1 AND status <> 'archived'`,
          [supplierId],
        );
        const product = await q(`SELECT id FROM products WHERE id=$1`, [
          productId,
        ]);
        if (!supplier.length || !product.length)
          return bad("invalid_supplier_or_product");
        const minimumQuantity = intOrNull(d.minimumQuantity);
        const unitCost = intOrNull(d.unitCost);
        const setupCost = intOrNull(d.setupCost);
        if (
          (minimumQuantity !== null && minimumQuantity < 1) ||
          (unitCost !== null && unitCost < 0) ||
          (setupCost !== null && setupCost < 0)
        )
          return bad("invalid_quote_terms");
        if (id) {
          // Once an instruction names a quote, changing or deleting that
          // quote would rewrite the procurement trail. Record a replacement
          // quote instead, then create a new production order if needed.
          const used = await q<{ count: number }>(
            `SELECT COUNT(*)::int AS count FROM merch_purchase_orders WHERE quote_id=$1`,
            [id],
          );
          if (Number(used[0]?.count || 0) > 0)
            return bad("quote_is_used_by_production_order", 409);
        }
        const fields = [
          supplierId,
          productId,
          s(d.productionMethod, 120),
          minimumQuantity,
          unitCost,
          setupCost,
          dateOrNull(d.validUntil),
          s(d.note, 2000),
        ];
        const row = id
          ? await q(
              `UPDATE merch_supplier_quotes SET supplier_id=$1, product_id=$2, production_method=$3, minimum_quantity=$4, unit_cost=$5, setup_cost=$6, valid_until=$7, note=$8, updated_at=now() WHERE id=$9 RETURNING *`,
              [...fields, id],
            )
          : await q(
              `INSERT INTO merch_supplier_quotes (supplier_id, product_id, production_method, minimum_quantity, unit_cost, setup_cost, valid_until, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
              fields,
            );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.merch.quote.save", {
          id: row[0]?.id,
          supplierId,
          productId,
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "merchQuote.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const used = await q<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM merch_purchase_orders WHERE quote_id=$1`,
          [id],
        );
        if (Number(used[0]?.count || 0) > 0)
          return bad("quote_is_used_by_production_order", 409);
        const row = await q(
          `DELETE FROM merch_supplier_quotes WHERE id=$1 RETURNING id`,
          [id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.merch.quote.delete", { id });
        return NextResponse.json({ ok: true });
      }
      case "merchInventory.record": {
        const productId = s(d.productId, 60);
        const variantId = intOrNull(d.variantId);
        const moveType = s(d.moveType, 30);
        const quantity = intOrNull(d.quantity);
        const reorderPoint = intOrNull(d.reorderPoint);
        const positive = new Set(["opening", "received", "return"]);
        const negative = new Set(["event_sale", "damage"]);
        if (!productId || !quantity || quantity <= 0 || quantity > 100000)
          return bad("invalid_stock_quantity");
        if (!positive.has(moveType) && !negative.has(moveType))
          return bad("invalid_stock_movement");
        if (
          reorderPoint !== null &&
          (reorderPoint < 0 || reorderPoint > 100000)
        )
          return bad("invalid_reorder_point");
        const product = await q<{ id: string; inventory_tracked: boolean; made_to_order:boolean }>(`SELECT id, inventory_tracked, made_to_order FROM products WHERE id=$1`, [
          productId,
        ]);
        if (!product.length) return bad("unknown_product", 404);
        if(product[0].made_to_order)return bad("made_to_order_has_no_ready_stock",409);
        if (variantId !== null) {
          const variant = await q(
            `SELECT id FROM merch_variants WHERE id=$1 AND product_id=$2`,
            [variantId, productId],
          );
          if (!variant.length) return bad("variant_product_mismatch", 400);
        }
        const signedQuantity = negative.has(moveType) ? -quantity : quantity;
        if (negative.has(moveType)) {
          // A manual deduction is a confirmed physical event, so do not let
          // it create a fictional negative starting count. Paid online sales
          // are recorded separately by the payment callback to preserve the
          // real order ledger even if a later reconciliation finds a gap.
          if (!product[0].inventory_tracked)
            return bad("stock_not_tracked_record_opening_or_receipt_first", 409);
          const productBalance = await q<{ on_hand: number }>(
            `SELECT COALESCE(SUM(quantity),0)::int AS on_hand
             FROM merch_inventory_moves WHERE product_id=$1`,
            [productId],
          );
          if (Number(productBalance[0]?.on_hand || 0) < quantity)
            return bad("insufficient_inventory", 409);
          if (variantId !== null) {
            const variantBalance = await q<{
              movement_count: number;
              on_hand: number;
            }>(
              `SELECT COUNT(*)::int AS movement_count, COALESCE(SUM(quantity),0)::int AS on_hand
               FROM merch_inventory_moves WHERE variant_id=$1`,
              [variantId],
            );
            if (!Number(variantBalance[0]?.movement_count || 0))
              return bad("variant_stock_not_tracked", 409);
            if (Number(variantBalance[0]?.on_hand || 0) < quantity)
              return bad("variant_out_of_stock", 409);
          }
        }
        const row = await q(
          `INSERT INTO merch_inventory_moves (product_id, variant_id, quantity, move_type, note, reference)
           VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
          [
            productId,
            variantId,
            signedQuantity,
            moveType,
            s(d.note, 1000),
            s(d.reference, 120),
          ],
        );
        await q(
          `UPDATE products SET inventory_tracked=true,
           reorder_point=COALESCE($2, reorder_point), updated_at=now() WHERE id=$1`,
          [productId, reorderPoint],
        );
        await opsAudit("ops.merch.inventory.record", {
          id: row[0]?.id,
          productId,
          variantId,
          moveType,
          quantity: signedQuantity,
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "merchFulfillment.save": {
        const orderId = s(d.orderId, 60);
        const status = s(d.status, 30);
        const handoffMethod = s(d.handoffMethod, 30);
        if(!orderId)return bad("invalid_fulfillment");
        try{validateMerchFulfillment(status,handoffMethod)}catch(error){return bad(error instanceof Error?error.message:'invalid_fulfillment');}
        const row = await q(
          `WITH eligible AS MATERIALIZED (
           SELECT id FROM orders WHERE id=$1 AND status IN ('paid','fulfilled')
            AND EXISTS (SELECT 1 FROM jsonb_array_elements(items) AS item WHERE COALESCE(item->>'id','') NOT LIKE 'ticket:%')
           FOR UPDATE
          ), saved AS (
           INSERT INTO merch_fulfillments (order_id, status, assignee, handoff_method, reference, note)
           SELECT id,$2,$3,$4,$5,$6 FROM eligible
           ON CONFLICT (order_id) DO UPDATE SET status=EXCLUDED.status, assignee=EXCLUDED.assignee,
             handoff_method=EXCLUDED.handoff_method, reference=EXCLUDED.reference, note=EXCLUDED.note, updated_at=now()
           RETURNING *
          ), history AS (
           INSERT INTO merch_fulfillment_events(order_id,status,note,actor) SELECT order_id,status,note,$7 FROM saved RETURNING id
          ), completed AS (
           UPDATE orders SET status='fulfilled' FROM saved WHERE orders.id=saved.order_id AND orders.status='paid' AND $8::boolean RETURNING orders.id
          ) SELECT * FROM saved`,
          [
            orderId,
            status,
            s(d.assignee, 120),
            handoffMethod,
            s(d.reference, 160),
            s(d.note, 2000),
            adminActor(req),
            isCompletedMerchFulfillment(status),
          ],
        );
        if(!row.length)return bad('paid_merch_order_not_found',404);
        await opsAudit("ops.merch.fulfillment.save", { orderId, status });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "merchVariant.save": {
        const id = intOrNull(d.id);
        const productId = s(d.productId, 60);
        const label = s(d.label, 100);
        const adjustment = intOrNull(d.priceAdjustment) ?? 0;
        if (
          !productId ||
          !label ||
          adjustment < -1000000 ||
          adjustment > 1000000
        )
          return bad("invalid_variant");
        const product = await q<{ id: string }>(
          `SELECT id FROM products WHERE id=$1`,
          [productId],
        );
        if (!product.length) return bad("unknown_product", 404);
        if (id) {
          const existing = await q<{ product_id: string; movement_count: number }>(
            `SELECT v.product_id, COUNT(m.id)::int AS movement_count
             FROM merch_variants v LEFT JOIN merch_inventory_moves m ON m.variant_id=v.id
             WHERE v.id=$1 GROUP BY v.id`,
            [id],
          );
          if (!existing.length) return bad("not_found", 404);
          if (
            existing[0].product_id !== productId &&
            Number(existing[0].movement_count || 0) > 0
          )
            return bad("variant_product_locked_after_stock_history", 409);
        }
        const rows = id
          ? await q(
              `UPDATE merch_variants SET product_id=$1,label=$2,sku=$3,price_adjustment=$4,active=$5,updated_at=now() WHERE id=$6 RETURNING *`,
              [
                productId,
                label,
                s(d.sku, 100),
                adjustment,
                d.active !== false,
                id,
              ],
            )
          : await q(
              `INSERT INTO merch_variants (product_id,label,sku,price_adjustment,active) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
              [productId, label, s(d.sku, 100), adjustment, d.active !== false],
            );
        if (!rows.length) return bad("not_found", 404);
        await opsAudit("ops.merch.variant.save", { id: rows[0].id, productId });
        return NextResponse.json({ ok: true, row: rows[0] });
      }
      case "merchVariant.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const rows = await q(
          `UPDATE merch_variants SET active=false,updated_at=now() WHERE id=$1 RETURNING id`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        await opsAudit("ops.merch.variant.delete", { id });
        return NextResponse.json({ ok: true });
      }
      case "merchPurchaseOrder.save": {
        const id = intOrNull(d.id);
        const supplierId = intOrNull(d.supplierId);
        const quoteId = intOrNull(d.quoteId);
        const productId = s(d.productId, 60);
        const quantity = intOrNull(d.quantity);
        const allowed = new Set([
          "draft",
          "approved",
          "sent",
          "in_production",
          "received",
          "cancelled",
        ]);
        const status = s(d.status, 30) || "draft";
        if (
          !supplierId ||
          !quoteId ||
          !productId ||
          !quantity ||
          quantity < 1 ||
          quantity > 100000 ||
          !allowed.has(status)
        )
          return bad("invalid_purchase_order");
        if (!id) {
          // New production instructions are issued only to suppliers marked
          // active by the merch team. Existing orders remain updateable after
          // a supplier is paused so the factual handover trail can be closed.
          const activeSupplier = await q<{ id: number }>(
            `SELECT id FROM merch_suppliers WHERE id=$1 AND status='active'`,
            [supplierId],
          );
          if (!activeSupplier.length) return bad("supplier_not_active", 409);
        }
        // A production instruction is usable only if it preserves the exact
        // verified supplier, product and source quote relationship. It does
        // not copy or approve a payment amount.
        const verifiedQuote = await q<{ id: number; valid_until: string | null }>(
          `SELECT id, valid_until::text AS valid_until FROM merch_supplier_quotes
           WHERE id=$1 AND supplier_id=$2 AND product_id=$3`,
          [quoteId, supplierId, productId],
        );
        if (!verifiedQuote.length) return bad("quote_relationship_mismatch");
        if (
          !id &&
          verifiedQuote[0].valid_until &&
          verifiedQuote[0].valid_until < new Date().toISOString().slice(0, 10)
        )
          return bad("quote_expired_record_a_current_quote", 409);
        if (id) {
          const existing = await q<{
            supplier_id: number;
            quote_id: number;
            product_id: string;
            quantity: number;
            status: string;
          }>(
            `SELECT supplier_id, quote_id, product_id, quantity, status
             FROM merch_purchase_orders WHERE id=$1`,
            [id],
          );
          if (!existing.length) return bad("not_found", 404);
          if (["received", "cancelled"].includes(existing[0].status))
            return bad("production_order_is_closed", 409);
          if (
            existing[0].status !== "draft" &&
            (existing[0].supplier_id !== supplierId ||
              existing[0].quote_id !== quoteId ||
              existing[0].product_id !== productId ||
              Number(existing[0].quantity) !== quantity)
          )
            return bad("production_order_locked_after_draft", 409);
        }
        const reference = s(d.reference, 160);
        if (status === "received") {
          if (!reference) return bad("receipt_reference_required", 409);
          const receipts = await q<{ quantity: number }>(
            `SELECT COALESCE(SUM(quantity),0)::int AS quantity
             FROM merch_inventory_moves
             WHERE product_id=$1 AND move_type='received' AND reference=$2`,
            [productId, reference],
          );
          if (Number(receipts[0]?.quantity || 0) < quantity)
            return bad("record_matching_stock_receipt_before_closing_production", 409);
        }
        const rows = id
          ? await q(
              `UPDATE merch_purchase_orders
               SET supplier_id=$1,quote_id=$2,product_id=$3,status=$4,quantity=$5,
                   reference=$6,note=$7,updated_at=now()
               WHERE id=$8 RETURNING *`,
              [
                supplierId,
                quoteId,
                productId,
                status,
                quantity,
                reference,
                s(d.note, 2000),
                id,
              ],
            )
          : await q(
              `INSERT INTO merch_purchase_orders
               (supplier_id,quote_id,product_id,status,quantity,reference,note)
               VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
              [
                supplierId,
                quoteId,
                productId,
                status,
                quantity,
                reference,
                s(d.note, 2000),
              ],
            );
        if (!rows.length) return bad("not_found", 404);
        await opsAudit("ops.merch.purchase_order.save", {
          id: rows[0].id,
          supplierId,
          quoteId,
          productId,
          status,
          quantity,
        });
        return NextResponse.json({ ok: true, row: rows[0] });
      }
      case "merchPurchaseOrder.cancel": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const rows = await q(
          `UPDATE merch_purchase_orders SET status='cancelled',updated_at=now()
           WHERE id=$1 AND status <> 'received' RETURNING id`,
          [id],
        );
        if (!rows.length) return bad("not_found_or_received", 404);
        await opsAudit("ops.merch.purchase_order.cancel", { id });
        return NextResponse.json({ ok: true });
      }

      // ---- Third-party ticketing marketplace ----
      case "marketplaceOrganizer.approve": {
        // This moves real payout configuration: approving an organizer
        // creates a live Paystack subaccount and stores the code. A failure
        // here MUST NOT flip status to 'approved' — an organizer with no
        // working subaccount could otherwise sell tickets UGT can never
        // actually pay out. See lib/server/paystack.ts for the exact
        // verified subaccount/percentage_charge field semantics.
        await ensureMarketplaceColumns();
        const id = s(d.id, 60);
        if (!id) return bad("missing_id");
        const rows = await q<any>(
          `SELECT * FROM marketplace_organizers WHERE id=$1`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        const org = rows[0];
        // A live subaccount pays real money to this address. Approval requires
        // a verified email — a pending applicant who never clicked the link
        // waits, they do not get a payout target.
        if (org.email_verified !== true) {
          return bad("email_not_verified", 409);
        }
        if (org.status === "approved" && org.paystack_subaccount_code) {
          return NextResponse.json({ ok: true, row: org, already: true });
        }
        const commissionPercent = await getCommissionPercent();
        const sub = await paystackCreateSubaccount({
          businessName: org.business_name,
          settlementBank: org.settlement_bank,
          accountNumber: org.settlement_account,
          percentageChargeMainAccount: commissionPercent,
          contactEmail: org.email,
          contactName: org.contact_name,
          contactPhone: org.phone,
        });
        if (!sub.ok || !sub.subaccountCode) {
          await opsAudit("ops.marketplaceOrganizer.approve.failed", {
            id,
            error: sub.error,
          });
          await alertCritical(
            "Marketplace organizer subaccount creation failed",
            `organizer ${id} (${org.business_name}): ${sub.error}`,
          );
          return bad(
            `subaccount_failed: ${sub.error || "unknown Paystack error"}`,
            502,
          );
        }
        const row = await q(
          `UPDATE marketplace_organizers SET status='approved', paystack_subaccount_code=$1, approved_at=now() WHERE id=$2 RETURNING *`,
          [sub.subaccountCode, id],
        );
        await opsAudit("ops.marketplaceOrganizer.approve", {
          id,
          subaccountCode: sub.subaccountCode,
          actor: adminActor(req),
        });
        after(() =>
          sendOrganizerNotification(
            org.email,
            "Your Urban Gang Tour Marketplace application is approved",
            `Hi ${org.contact_name},\n\nGood news — "${org.business_name}" is approved to sell tickets through the Urban Gang Tour Marketplace.\n\nLog in at https://urbangangtour.co.ke/organizer/login and submit your first event.\n\nUrban Gang Tour`,
          ),
        );
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceOrganizer.reject": {
        await ensureMarketplaceColumns();
        const id = s(d.id, 60);
        const reason = s(d.reason, 500);
        if (!id) return bad("missing_id");
        const rows = await q<any>(
          `SELECT * FROM marketplace_organizers WHERE id=$1`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        const row = await q(
          `UPDATE marketplace_organizers SET status='rejected', rejection_reason=$1 WHERE id=$2 RETURNING *`,
          [reason, id],
        );
        await opsAudit("ops.marketplaceOrganizer.reject", {
          id,
          reason,
          actor: adminActor(req),
        });
        after(() =>
          sendOrganizerNotification(
            rows[0].email,
            "Your Urban Gang Tour Marketplace application",
            `Hi ${rows[0].contact_name},\n\nWe're not able to approve "${rows[0].business_name}" for the Urban Gang Tour Marketplace at this time.${reason ? `\n\nReason: ${reason}` : ""}\n\nIf you believe this is a mistake, reply to this email.\n\nUrban Gang Tour`,
          ),
        );
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceOrganizer.suspend": {
        const id = s(d.id, 60);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE marketplace_organizers SET status='suspended' WHERE id=$1 RETURNING *`,
          [id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.marketplaceOrganizer.suspend", {
          id,
          actor: adminActor(req),
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceOrganizer.reinstate": {
        const id = s(d.id, 60);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE marketplace_organizers SET status='approved' WHERE id=$1 AND paystack_subaccount_code <> '' RETURNING *`,
          [id],
        );
        if (!row.length) return bad("not_found_or_no_subaccount", 404);
        await opsAudit("ops.marketplaceOrganizer.reinstate", {
          id,
          actor: adminActor(req),
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceEvent.approve": {
        await ensureMarketplaceColumns();
        const id = s(d.id, 80);
        if (!id) return bad("missing_id");
        const rows = await q<any>(
          `SELECT e.*, o.email AS organizer_email, o.contact_name, o.status AS organizer_status FROM marketplace_events e JOIN marketplace_organizers o ON o.id=e.organizer_id WHERE e.id=$1`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        if (rows[0].organizer_status !== "approved")
          return bad("organizer_not_approved");
        let approvalTiers:unknown=rows[0].tiers;
        if(typeof approvalTiers==='string'){try{approvalTiers=JSON.parse(approvalTiers)}catch{approvalTiers=null}}
        if(!Array.isArray(approvalTiers)||!approvalTiers.length||approvalTiers.some(t=>!Number.isSafeInteger(t?.capacity)||t.capacity<0))return bad('finite_capacity_required');
        const row = await q(
          `UPDATE marketplace_events SET status='published', rejection_reason='', updated_at=now() WHERE id=$1 RETURNING *`,
          [id],
        );
        await opsAudit("ops.marketplaceEvent.approve", {
          id,
          actor: adminActor(req),
        });
        after(() =>
          sendOrganizerNotification(
            rows[0].organizer_email,
            `Your event "${rows[0].name}" is live`,
            `Hi ${rows[0].contact_name},\n\n"${rows[0].name}" is approved and now live at https://urbangangtour.co.ke/marketplace/${id}\n\nUrban Gang Tour`,
          ),
        );
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceEvent.reject": {
        await ensureMarketplaceColumns();
        const id = s(d.id, 80);
        const reason = s(d.reason, 500);
        if (!id) return bad("missing_id");
        const rows = await q<any>(
          `SELECT e.*, o.email AS organizer_email, o.contact_name FROM marketplace_events e JOIN marketplace_organizers o ON o.id=e.organizer_id WHERE e.id=$1`,
          [id],
        );
        if (!rows.length) return bad("not_found", 404);
        const row = await q(
          `UPDATE marketplace_events SET status='rejected', rejection_reason=$1, updated_at=now() WHERE id=$2 RETURNING *`,
          [reason, id],
        );
        await opsAudit("ops.marketplaceEvent.reject", {
          id,
          reason,
          actor: adminActor(req),
        });
        after(() =>
          sendOrganizerNotification(
            rows[0].organizer_email,
            `Your event "${rows[0].name}" was not approved`,
            `Hi ${rows[0].contact_name},\n\n"${rows[0].name}" was not approved.${reason ? `\n\nReason: ${reason}` : ""}\n\nYou can edit and resubmit it from your dashboard: https://urbangangtour.co.ke/organizer/dashboard\n\nUrban Gang Tour`,
          ),
        );
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceEvent.cancel": {
        const id = s(d.id, 80);
        if (!id) return bad("missing_id");
        const row = await q(
          `UPDATE marketplace_events SET status='cancelled', updated_at=now() WHERE id=$1 RETURNING *`,
          [id],
        );
        if (!row.length) return bad("not_found", 404);
        await opsAudit("ops.marketplaceEvent.cancel", {
          id,
          actor: adminActor(req),
        });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "marketplaceCommission.save": {
        const pct = Number(d.percent);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100)
          return bad("invalid_percent");
        await setCommissionPercent(pct);
        await opsAudit("ops.marketplaceCommission.save", {
          percent: pct,
          actor: adminActor(req),
        });
        return NextResponse.json({ ok: true, percent: pct });
      }

      // ---- Suppliers / vendors ----
      case "supplier.save": {
        const id = intOrNull(d.id);
        const name = s(d.name, 200);
        if (!name) return bad("missing_name");
        const SUPPLIER_CATEGORIES = new Set([
          "PA", "Printing", "Catering", "Staging", "Security", "Other",
        ]);
        const category = SUPPLIER_CATEGORIES.has(s(d.category, 30))
          ? s(d.category, 30)
          : "Other";
        const defaultRate = Math.max(0, Math.round(Number(d.defaultRate) || 0));
        const fields = [
          name,
          category,
          s(d.phone, 40),
          s(d.email, 200),
          s(d.address, 300),
          defaultRate,
          s(d.notes, 2000),
          dateOrNull(d.lastUsedAt),
        ];
        let row;
        if (id) {
          row = await q(
            `UPDATE ops_suppliers SET name=$1, category=$2, phone=$3, email=$4, address=$5, default_rate=$6, notes=$7, last_used_at=$8 WHERE id=$9 RETURNING *`,
            [...fields, id],
          );
          if (!row.length) return bad("not_found", 404);
        } else {
          row = await q(
            `INSERT INTO ops_suppliers (name, category, phone, email, address, default_rate, notes, last_used_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
            fields,
          );
        }
        await opsAudit("ops.supplier.save", { id: row[0]?.id, name });
        return NextResponse.json({ ok: true, row: row[0] });
      }
      case "supplier.delete": {
        const id = intOrNull(d.id);
        if (!id) return bad("missing_id");
        const deleted = await q(
          `DELETE FROM ops_suppliers WHERE id=$1 RETURNING id`,
          [id],
        );
        if (!deleted.length) return bad("not_found", 404);
        await opsAudit("ops.supplier.delete", { id });
        return NextResponse.json({ ok: true });
      }

      default:
        return bad("unknown_kind");
    }
  } catch (e: any) {
    if (String(e?.message) === "db_not_configured")
      return bad("db_not_configured", 503);
    return bad(String(e?.message || e).slice(0, 200), 500);
  }
}
