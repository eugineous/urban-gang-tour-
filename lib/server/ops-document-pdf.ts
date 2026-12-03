// Control Room ops PDFs (quotation / invoice / receipt, internal budget sheet,
// internal event financial report) drawn with jsPDF.
//
// Why not @react-pdf/renderer (lib/ops/pdf.tsx): its layout engine (yoga)
// compiles WebAssembly from bytes at render time, and Cloudflare Workers
// refuse that ("Wasm code generation disallowed by embedder"), so every admin
// PDF failed in production. jsPDF is plain JavaScript (the receipt and ticket
// PDFs already use it on the Worker). The layout below keeps the same brand
// template: logo + wordmark, magenta and gold rules, charcoal table heads,
// right-aligned money column and a fixed magenta footer on every page.
//
// OUTBOUND documents never receive internal cost data; INTERNAL documents are
// stamped "Internal - not for circulation".
import { jsPDF } from 'jspdf';
import { computeBudget, docTotals, type BudgetData, type DocLine } from '@/lib/ops/budget-calc';

export const BRAND = {
  magenta: '#C7238E',
  charcoal: '#26262B',
  gold: '#E8A33D',
  grey: '#6B6B72',
  faint: '#F4EFF2',
  red: '#C0392B',
  green: '#1F8A5B',
  rule: '#DDDDDD',
  warnBg: '#FBE9E7',
} as const;

const CONTACT_LINE = 'Urban Gang Tour | urbangangtour.co.ke | admin@urbangangtour.co.ke | Nairobi, Kenya';

// A4 in points; margins match the previous template.
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MX = 40;
const TOP = 34;
const BOTTOM = 64;
const RIGHT = PAGE_W - MX;
const CONTENT_W = PAGE_W - MX * 2;
const LINE = 1.2; // line height as a multiple of the font size

export interface OutboundDoc {
  doc_type: string;
  doc_number: string;
  bill_to: { name?: string; org?: string; phone?: string; email?: string; address?: string };
  lines: DocLine[];
  payment_terms: string;
  due_date: unknown;
  pay_details: string;
  notes: string;
  created_at: unknown;
  paid?: number;
}

export interface EventReportInput {
  event: { name: string; school: string; event_date: unknown; agreed_amount: number | null; status: string };
  budget: { version: number; data: BudgetData } | null;
  payments: Array<{ amount: number; paid_on: unknown; method: string; reference: string }>;
  payouts: Array<{ person: string; role: string; amount: number; paid: boolean; paid_on: unknown }>;
  expenses: Array<{ label: string; category: string; amount: number; spent_on: unknown }>;
}

const DOC_TITLES: Record<string, string> = { quote: 'Quotation', invoice: 'Invoice', receipt: 'Receipt' };

// ---------------------------------------------------------------- formatting

/** Whole-shilling grouping that does not depend on the runtime's ICU data. */
export function groupKes(n: unknown): string {
  const r = Math.round(Number(n) || 0);
  const v = Object.is(r, -0) ? 0 : r;
  return (v < 0 ? '-' : '') + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "KES 1,234,567"; null / undefined / non-finite render as "TBD" (as lib/ops/budget-calc fmtKES). */
export function kes(n: unknown): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'TBD';
  return 'KES ' + groupKes(n);
}

const nairobiDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' });

/** YYYY-MM-DD. Calendar dates pass through; timestamps are read in Nairobi time, not the Worker's UTC. */
export function docDate(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = v instanceof Date ? v : new Date(String(v));
  if (Number.isNaN(d.getTime())) return String(v).slice(0, 10);
  return nairobiDay.format(d);
}

const PUNCTUATION: Record<string, string> = {
  '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '„': '"',
  '–': '-', '—': '-', '−': '-', '…': '...', '•': '-', ' ': ' ',
  ' ': ' ', ' ': ' ', '€': 'EUR', '™': 'TM',
};

/**
 * The standard PDF fonts only carry Latin-1. Map typographic punctuation to
 * ASCII, strip accents from letters outside Latin-1 (Gikuyu "Wanjikũ" ->
 * "Wanjiku") and replace anything else (emoji) with "?" instead of mojibake.
 */
export function pdfSafeText(v: unknown, max = 4000): string {
  const s = String(v ?? '').replace(/\r\n?/g, '\n').slice(0, max);
  let out = '';
  for (const ch of s) {
    const mapped = PUNCTUATION[ch];
    if (mapped !== undefined) { out += mapped; continue; }
    const code = ch.codePointAt(0)!;
    if (code === 10) { out += '\n'; continue; }
    if (code < 32 || (code >= 0x7f && code < 0xa0)) { out += ' '; continue; }
    if (code <= 0xff) { out += ch; continue; }
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += base && [...base].every(c => c.codePointAt(0)! <= 0xff) ? base : '?';
  }
  return out;
}

// ---------------------------------------------------------------- drawing

type Align = 'left' | 'right' | 'center';
interface Column { label: string; flex: number; align?: Align }

class Sheet {
  readonly pdf: jsPDF;
  y = TOP;

  constructor(title: string) {
    this.pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
    this.pdf.setProperties({ title: pdfSafeText(title, 200), author: 'Urban Gang Tour', creator: 'Urban Gang Tour Control Room' });
  }

  font(size: number, bold = false, color: string = BRAND.charcoal) {
    this.pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(color);
  }

  write(text: string, x: number, y: number, opts: { align?: Align; charSpace?: number } = {}) {
    this.pdf.text(text, x, y, { baseline: 'top', align: opts.align || 'left', charSpace: opts.charSpace });
  }

  wrap(text: unknown, width: number): string[] {
    const clean = pdfSafeText(text);
    if (!clean) return [];
    return this.pdf.splitTextToSize(clean, width) as string[];
  }

  /** Start a new page when the next block would run into the footer. */
  ensure(height: number): boolean {
    if (this.y + height > PAGE_H - BOTTOM) {
      this.pdf.addPage('a4', 'portrait');
      this.y = TOP;
      return true;
    }
    return false;
  }

  /** Right-aligned text with letter spacing (jsPDF's align ignores charSpace). */
  writeRight(text: string, right: number, y: number, charSpace = 0) {
    const width = this.pdf.getTextWidth(text) + charSpace * Math.max(0, text.length - 1);
    this.write(text, right - width, y, { charSpace });
  }

  header(logo: string | null, title: string, docNumber: string, date: string, internal = false) {
    const { pdf } = this;
    let textX = MX;
    if (logo) {
      try {
        pdf.addImage(logo, 'PNG', MX, TOP, 64, 64, 'ugt-logo', 'FAST');
        textX = MX + 64 + 12;
      } catch {
        // A bad logo must never cost the document; fall back to the wordmark only.
      }
    }
    this.font(16, true);
    this.write('URBAN GANG TOUR', textX, TOP + 17);
    this.font(9, false, BRAND.grey);
    this.write('From Potential to Purpose', textX, TOP + 37);
    if (internal) {
      this.font(9, true, BRAND.red);
      this.writeRight('INTERNAL - NOT FOR CIRCULATION', RIGHT, TOP + 27, 1);
    }
    let y = TOP + 64 + 6;
    pdf.setFillColor(BRAND.magenta); pdf.rect(MX, y, CONTENT_W, 5, 'F');
    y += 8;
    pdf.setFillColor(BRAND.gold); pdf.rect(MX, y, CONTENT_W, 2, 'F');
    y += 16;
    this.font(14, true);
    this.write(pdfSafeText(title).toUpperCase(), MX, y, { charSpace: 1 });
    y += 14 * LINE + 4;
    this.font(9, false, BRAND.grey);
    this.write(pdfSafeText(docNumber, 200), MX, y);
    this.write(`Date: ${date}`, RIGHT, y, { align: 'right' });
    this.y = y + 9 * LINE + 14;
  }

  h2(label: string) {
    this.ensure(10 * LINE + 4 + 10 * LINE);
    this.font(10, true, BRAND.magenta);
    this.write(pdfSafeText(label).toUpperCase(), MX, this.y, { charSpace: 0.5 });
    this.y += 10 * LINE + 4;
  }

  paragraph(text: unknown, size = 10, color: string = BRAND.charcoal) {
    this.font(size, false, color);
    for (const part of this.wrap(text, CONTENT_W)) {
      this.ensure(size * LINE);
      this.write(part, MX, this.y);
      this.y += size * LINE;
    }
  }

  gap(n = 12) { this.y += n; }

  private columnBoxes(columns: Column[]) {
    const inner = CONTENT_W - 12;
    const units = columns.reduce((s, c) => s + c.flex, 0);
    let x = MX + 6;
    return columns.map(c => {
      const w = (inner * c.flex) / units;
      const box = { x, w, align: c.align || 'left' as Align };
      x += w;
      return box;
    });
  }

  tableHead(columns: Column[]) {
    const boxes = this.columnBoxes(columns);
    const h = 10 + 10 * LINE;
    this.ensure(h + 8 + 10 * LINE);
    this.pdf.setFillColor(BRAND.charcoal);
    this.pdf.rect(MX, this.y, CONTENT_W, h, 'F');
    this.font(10, false, '#FFFFFF');
    columns.forEach((c, i) => {
      const b = boxes[i];
      this.write(c.label, b.align === 'right' ? b.x + b.w : b.x, this.y + 5, { align: b.align });
    });
    this.y += h;
  }

  tableRow(columns: Column[], cells: Array<{ text: string; color?: string; bold?: boolean }>, index: number) {
    const boxes = this.columnBoxes(columns);
    this.font(10);
    const wrapped = cells.map((c, i) => {
      this.font(10, !!c.bold);
      return boxes[i].align === 'right' ? [pdfSafeText(c.text, 200)] : this.wrap(c.text, boxes[i].w - 4);
    });
    const lines = Math.max(1, ...wrapped.map(w => w.length));
    const h = 8 + lines * 10 * LINE;
    // A table that continues on a new page repeats its head row.
    if (this.ensure(h)) this.tableHead(columns);
    if (index % 2) {
      this.pdf.setFillColor(BRAND.faint);
      this.pdf.rect(MX, this.y, CONTENT_W, h, 'F');
    }
    cells.forEach((c, i) => {
      const b = boxes[i];
      this.font(10, !!c.bold, c.color || BRAND.charcoal);
      wrapped[i].forEach((part, j) => {
        this.write(part, b.align === 'right' ? b.x + b.w : b.x, this.y + 4 + j * 10 * LINE, { align: b.align });
      });
    });
    this.pdf.setDrawColor(BRAND.rule);
    this.pdf.setLineWidth(0.5);
    this.pdf.line(MX, this.y + h, RIGHT, this.y + h);
    this.y += h;
  }

  money(label: string, value: string, opts: { bold?: boolean; color?: string } = {}) {
    const size = opts.bold ? 12 : 10;
    const h = 6 + size * LINE;
    this.ensure(h);
    const valueRight = RIGHT - 6;
    const shown = pdfSafeText(value, 80);
    this.font(size, !!opts.bold);
    // The value column is 90pt; a longer value ("KES 2,500 / KES 2,500") pushes the label left instead of overlapping it.
    const labelRight = valueRight - Math.max(90, this.pdf.getTextWidth(shown)) - 12;
    this.font(10, !!opts.bold, opts.bold ? BRAND.charcoal : BRAND.grey);
    const labelLines = this.wrap(label, 200);
    labelLines.forEach((part, j) => this.write(part, labelRight, this.y + 3 + (size - 10) / 2 + j * 10 * LINE, { align: 'right' }));
    this.font(size, !!opts.bold, opts.color || (opts.bold ? BRAND.magenta : BRAND.charcoal));
    this.write(shown, valueRight, this.y + 3, { align: 'right' });
    this.y += Math.max(h, 6 + labelLines.length * 10 * LINE);
  }

  warn(text: string) {
    this.font(9, false, BRAND.red);
    const parts = this.wrap(text, CONTENT_W - 12 - 3);
    const h = 12 + parts.length * 9 * LINE;
    this.gap(6);
    this.ensure(h);
    this.pdf.setFillColor(BRAND.warnBg); this.pdf.rect(MX, this.y, CONTENT_W, h, 'F');
    this.pdf.setFillColor(BRAND.red); this.pdf.rect(MX, this.y, 3, h, 'F');
    this.font(9, false, BRAND.red);
    parts.forEach((part, j) => this.write(part, MX + 9, this.y + 6 + j * 9 * LINE));
    this.y += h;
  }

  /** Footer on every page, drawn last so it also lands on overflow pages. */
  finish(): Uint8Array {
    const pages = this.pdf.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      this.pdf.setPage(i);
      const top = PAGE_H - 26 - 3 - 6 - 8 * LINE;
      this.pdf.setFillColor(BRAND.magenta);
      this.pdf.rect(MX, top, CONTENT_W, 3, 'F');
      this.font(8, false, BRAND.grey);
      const label = pages > 1 ? `${CONTACT_LINE} | Page ${i} of ${pages}` : CONTACT_LINE;
      this.write(label, PAGE_W / 2, top + 9, { align: 'center' });
    }
    return new Uint8Array(this.pdf.output('arraybuffer'));
  }
}

// ---------------------------------------------------------------- documents

const OUTBOUND_COLUMNS: Column[] = [
  { label: 'Description', flex: 5 },
  { label: 'Qty', flex: 1, align: 'right' },
  { label: 'Unit (KES)', flex: 2, align: 'right' },
  { label: 'Amount (KES)', flex: 2, align: 'right' },
];

/** Quotation / invoice / receipt. Contains only what the client may see. */
export function renderOutboundPdf(doc: OutboundDoc, logo: string | null): Uint8Array {
  const s = new Sheet(doc.doc_number);
  const lines = Array.isArray(doc.lines) ? doc.lines : [];
  const { total } = docTotals(lines);
  const paid = Number(doc.paid || 0);
  const balance = total - paid;
  const b = doc.bill_to || {};
  s.header(logo, DOC_TITLES[doc.doc_type] || doc.doc_type, doc.doc_number, docDate(doc.created_at) || docDate(new Date()));

  s.h2('Bill to');
  for (const part of [b.name, b.org, b.address, b.phone, b.email]) if (part) s.paragraph(part);
  s.gap();

  s.tableHead(OUTBOUND_COLUMNS);
  lines.forEach((l, i) => {
    const qty = Math.max(0, Number(l.qty) || 0);
    const unit = Number(l.amount) || 0;
    s.tableRow(OUTBOUND_COLUMNS, [
      { text: String(l.label ?? '') },
      { text: String(qty) },
      { text: groupKes(unit) },
      { text: groupKes(qty * unit) },
    ], i);
  });
  s.money('Total', kes(total), { bold: true });
  if (doc.doc_type === 'invoice' && paid > 0) {
    s.money('Paid to date', kes(paid));
    s.money('Balance due', kes(balance), { bold: true, color: balance > 0 ? BRAND.red : BRAND.green });
  }
  s.gap();

  const block = (title: string, body: unknown) => { s.h2(title); s.paragraph(body); s.gap(); };
  if (doc.doc_type === 'invoice' && doc.due_date) block('Due date', docDate(doc.due_date));
  if (doc.payment_terms) block('Terms', doc.payment_terms);
  if (doc.pay_details) block('Payment details', doc.pay_details);
  if (doc.notes) block('Notes', doc.notes);
  if (doc.doc_type === 'receipt') s.paragraph('Thank you. This receipt confirms the payment above.', 9, BRAND.grey);
  return s.finish();
}

const TWO_COLUMNS = (first: string): Column[] => [
  { label: first, flex: 5 },
  { label: 'Amount (KES)', flex: 2, align: 'right' },
];

/** Internal budget sheet for one saved budget version. */
export function renderBudgetSheetPdf(input: { data: BudgetData; eventName: string; version: number; createdAt: unknown; logo: string | null }): Uint8Array {
  const { data, eventName, version, createdAt, logo } = input;
  const r = computeBudget(data);
  const s = new Sheet(`Budget v${version} - ${eventName}`);
  s.header(logo, 'Internal budget sheet', `${eventName} - version ${version}`, docDate(createdAt) || docDate(new Date()), true);

  s.h2('Event');
  s.paragraph(data.eventName || eventName);
  if (data.school) s.paragraph(`School: ${data.school}`);
  if (data.eventDate) s.paragraph(`Date: ${data.eventDate}`);
  s.paragraph(`Distance band: ${data.distanceBand} | Expected income: ${kes(data.expectedIncome)} | Students: ${data.studentCount ?? 'TBD'}`);
  s.gap();

  const cols = TWO_COLUMNS('Production line');
  s.tableHead(cols);
  r.costLines.forEach((l, i) => s.tableRow(cols, [
    { text: l.label },
    l.tbd ? { text: 'TBD', color: BRAND.gold, bold: true } : { text: groupKes(l.amount || 0) },
  ], i));
  if (r.tbdCount > 0) s.warn(`${r.tbdCount} line(s) are TBD and are EXCLUDED from every total below.`);
  s.gap();

  s.money('Production cost', kes(r.productionCost));
  s.money(`Crew pay (${data.crewCount} x ${kes(data.crewRate)})`, kes(r.crewPay));
  s.money(`Teacher cut (${r.teacherPct}% of income)`, kes(r.teacherCut));
  s.money(`Contingency (${r.contingencyPct}% of production)`, kes(r.contingency));
  s.money('Grand total', kes(r.grandTotal), { bold: true });
  s.money('Expected income', kes(r.income));
  s.money(r.profit >= 0 ? 'Projected profit' : 'Projected loss', kes(r.profit), {
    bold: true,
    color: r.profitTone === 'green' ? BRAND.green : r.profitTone === 'orange' ? BRAND.gold : BRAND.red,
  });
  if (r.perStudent !== null) s.money('Per student (ref band 200 to 500)', kes(r.perStudent));
  if (r.partnerSaving > 0) s.money('Partner sound saving', kes(r.partnerSaving), { color: BRAND.green });
  if (r.crewFundingShortfall) s.warn(`This deal cannot fund crew pay at this rate. Shortfall: ${kes(Math.abs(r.crewFundingHeadroom))}.`);
  return s.finish();
}

/** Internal event financial report: every ledger for one event. */
export function renderEventReportPdf(input: EventReportInput, logo: string | null): Uint8Array {
  const { event, budget, payments, payouts, expenses } = input;
  const r = budget ? computeBudget(budget.data) : null;
  const sum = (rows: Array<{ amount: number }>) => rows.reduce((t, x) => t + (Number(x.amount) || 0), 0);
  const received = sum(payments);
  const crewPaid = sum(payouts.filter(p => p.paid));
  const crewPlanned = sum(payouts);
  const spent = sum(expenses);
  const actualOut = spent + crewPaid;
  const net = received - actualOut;

  const s = new Sheet(`Event report - ${event.name}`);
  s.header(logo, 'Event financial report', event.name, docDate(new Date()), true);
  s.h2('Event');
  s.paragraph(`${event.name}${event.school ? ' - ' + event.school : ''}`);
  s.paragraph(`Date: ${docDate(event.event_date) || 'TBD'} | Status: ${event.status}`);
  s.gap();

  s.h2('Money summary');
  s.money('Agreed amount', event.agreed_amount != null ? kes(event.agreed_amount) : 'TBD');
  s.money('Income received', kes(received), { bold: true, color: BRAND.green });
  s.money(budget ? `Budget grand total (v${budget.version})` : 'Budget grand total', r ? kes(r.grandTotal) : 'No budget saved');
  s.money('Expenses recorded', kes(spent));
  s.money('Crew paid / planned', `${kes(crewPaid)} / ${kes(crewPlanned)}`);
  s.money('Actual out (expenses + crew paid)', kes(actualOut));
  s.money('Net so far (received minus actual out)', kes(net), { bold: true, color: net >= 0 ? BRAND.green : BRAND.red });
  s.gap();

  const ledger = <T,>(title: string, first: string, rows: T[], label: (row: T) => string, amount: (row: T) => number) => {
    if (!rows.length) return;
    s.h2(title);
    const cols = TWO_COLUMNS(first);
    s.tableHead(cols);
    rows.forEach((row, i) => s.tableRow(cols, [{ text: label(row) }, { text: groupKes(amount(row)) }], i));
    s.gap();
  };
  ledger('Payments received', 'Date / method / reference', payments,
    p => `${docDate(p.paid_on)} | ${p.method}${p.reference ? ' | ' + p.reference : ''}`, p => Number(p.amount) || 0);
  ledger('Crew payouts', 'Person / role / status', payouts,
    p => `${p.person}${p.role ? ' | ' + p.role : ''} | ${p.paid ? 'paid ' + docDate(p.paid_on) : 'pending'}`, p => Number(p.amount) || 0);
  ledger('Expenses', 'Date / category / item', expenses,
    e => `${docDate(e.spent_on)} | ${e.category} | ${e.label}`, e => Number(e.amount) || 0);
  return s.finish();
}
