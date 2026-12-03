import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({ q: vi.fn(), session: vi.fn(), perm: vi.fn(), superAdmin: vi.fn(), audit: vi.fn() }));
vi.mock('@/lib/server/db', () => ({ q: f.q, hasDb: () => true }));
vi.mock('@/lib/server/session', () => ({ verifyAdminSession: f.session, hasPerm: f.perm, isSuperAdmin: f.superAdmin }));
vi.mock('@/lib/server/ops', () => ({ ensureOpsSchema: async () => {}, opsAudit: f.audit }));

import { GET } from '@/app/api/admin/ops/pdf/route';
import { docDate, groupKes, kes, pdfSafeText, renderBudgetSheetPdf, renderEventReportPdf, renderOutboundPdf, type OutboundDoc } from '@/lib/server/ops-document-pdf';
import { emptyBudget } from '@/lib/ops/budget-calc';

/** Every page content stream, inflated, so assertions read the real drawn text. */
function pdfText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const out: string[] = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    const body = Buffer.from(m[1], 'latin1');
    try { out.push(inflateSync(body).toString('latin1')); } catch { out.push(m[1]); }
  }
  return out.join('\n');
}
const pageCount = (bytes: Uint8Array) => (Buffer.from(bytes).toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;

const invoice: OutboundDoc = {
  doc_type: 'invoice',
  doc_number: 'UGT-INV-2026-014',
  bill_to: { name: 'Wanjikũ Kamau', org: 'Lenana School', phone: '+254700000000', email: 'bursar@example.test', address: 'Nairobi' },
  lines: [
    { label: 'Urban Gang Tour event package: Lenana “Culture Night” – 12 Dec', qty: 1, amount: 185000 },
    { label: 'Extra sound', qty: 2, amount: 12500 },
  ],
  payment_terms: '50% deposit, balance on the day.',
  due_date: '2026-12-10',
  pay_details: 'M-Pesa Paybill 000000',
  notes: '',
  created_at: '2026-12-02T22:30:00Z', // 01:30 on 3 Dec in Nairobi
  paid: 100000,
};

const req = (qs: string) => new Request(`https://urbangangtour.co.ke/api/admin/ops/pdf?${qs}`);

beforeEach(() => {
  vi.clearAllMocks();
  f.session.mockResolvedValue(true);
  f.perm.mockReturnValue(true);
  f.superAdmin.mockReturnValue(true);
  f.audit.mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('ops document formatting', () => {
  it('formats KES without relying on runtime locale data', () => {
    expect(kes(1234567)).toBe('KES 1,234,567');
    expect(kes(999)).toBe('KES 999');
    expect(kes(-5000.4)).toBe('KES -5,000');
    expect(kes(-0.4)).toBe('KES 0');
    expect(kes(null)).toBe('TBD');
    expect(kes(Number.NaN)).toBe('TBD');
    expect(groupKes(185000)).toBe('185,000');
  });

  it('reads timestamps on the Nairobi calendar and keeps plain dates as written', () => {
    expect(docDate('2026-12-02T22:30:00Z')).toBe('2026-12-03');
    expect(docDate('2026-12-10')).toBe('2026-12-10');
    expect(docDate(null)).toBe('');
  });

  it('keeps text printable in the standard PDF fonts', () => {
    expect(pdfSafeText('Wanjikũ “Culture” – Night…')).toBe('Wanjiku "Culture" - Night...');
    expect(pdfSafeText('Café Ñ')).toBe('Café Ñ');
    expect(pdfSafeText('Party 🎉')).toBe('Party ?');
  });
});

describe('ops document rendering', () => {
  it('renders an invoice with grouped KES amounts, the balance and the bill-to block', () => {
    const bytes = renderOutboundPdf(invoice, null);
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe('%PDF-');
    const text = pdfText(bytes);
    for (const s of ['UGT-INV-2026-014', 'INVOICE', 'KES 210,000', 'KES 100,000', 'KES 110,000', '185,000', '25,000', 'Wanjiku Kamau', 'Lenana School', 'Due date'.toUpperCase(), '2026-12-10', 'Date: 2026-12-03']) {
      expect(text).toContain(s);
    }
    expect(text).not.toContain('ũ');
  });

  it('never adds payment lines to a quotation and thanks the payer on a receipt', () => {
    const quote = pdfText(renderOutboundPdf({ ...invoice, doc_type: 'quote', doc_number: 'UGT-Q-2026-003' }, null));
    expect(quote).toContain('QUOTATION');
    expect(quote).not.toContain('Paid to date');
    expect(quote).not.toContain('DUE DATE');
    const receipt = pdfText(renderOutboundPdf({ ...invoice, doc_type: 'receipt', doc_number: 'UGT-RCT-2026-009', paid: 0 }, null));
    expect(receipt).toContain('This receipt confirms the payment above.');
  });

  it('embeds the brand logo when one is supplied', () => {
    const logo = readFileSync(resolve('lib/tickets/brand-logo.ts'), 'utf8').match(/"(data:image\/png;base64,[^"]+)"/)![1];
    const raw = Buffer.from(renderOutboundPdf(invoice, logo)).toString('latin1');
    expect(raw).toMatch(/\/Subtype \/Image/);
  });

  it('stamps budget sheets internal and excludes TBD lines from totals', () => {
    const data = { ...emptyBudget(), eventName: 'Lenana Culture Night', school: 'Lenana School', expectedIncome: 300000, crewCount: 6 };
    data.lines[0] = { ...data.lines[0], amount: null };
    const text = pdfText(renderBudgetSheetPdf({ data, eventName: 'Lenana Culture Night', version: 3, createdAt: '2026-11-30T09:00:00Z', logo: null }));
    expect(text).toContain('INTERNAL - NOT FOR CIRCULATION');
    expect(text).toContain('Lenana Culture Night - version 3');
    expect(text).toContain('TBD');
    expect(text).toContain('EXCLUDED from every total below');
    expect(text).toContain('KES 300,000');
  });

  it('flows a long event ledger onto further pages with the footer on each', () => {
    const expenses = Array.from({ length: 90 }, (_, i) => ({ label: `Item ${i + 1}`, category: 'logistics', amount: 1500 + i, spent_on: '2026-11-01' }));
    const bytes = renderEventReportPdf({
      event: { name: 'Lenana Culture Night', school: 'Lenana School', event_date: '2026-12-12', agreed_amount: 210000, status: 'confirmed' },
      budget: null,
      payments: [{ amount: 100000, paid_on: '2026-11-20', method: 'mpesa', reference: 'QWE123' }],
      payouts: [{ person: 'Crew One', role: 'Sound', amount: 2500, paid: true, paid_on: '2026-12-13' }],
      expenses,
    }, null);
    const pages = pageCount(bytes);
    expect(pages).toBeGreaterThan(1);
    const text = pdfText(bytes);
    expect(text).toContain(`Page ${pages} of ${pages}`);
    // The expenses table repeats its head row on the continuation page.
    expect(text.split('Date / category / item').length - 1).toBeGreaterThanOrEqual(2);
    expect(text).toContain('Item 90');
    expect(text).toContain('No budget saved');
    expect(text).toContain('KES 100,000');
  });

  it('renders without WebAssembly, as on a Cloudflare Worker', () => {
    const refuse = () => { throw new Error('Wasm code generation disallowed by embedder'); };
    vi.spyOn(WebAssembly, 'instantiate').mockImplementation(refuse as never);
    vi.spyOn(WebAssembly, 'compile').mockImplementation(refuse as never);
    expect(() => renderOutboundPdf(invoice, null)).not.toThrow();
    expect(() => renderBudgetSheetPdf({ data: emptyBudget(), eventName: 'X', version: 1, createdAt: null, logo: null })).not.toThrow();
  });

  it('keeps @react-pdf (runtime WebAssembly) out of the admin PDF and receipt email paths', () => {
    for (const file of ['app/api/admin/ops/pdf/route.ts', 'lib/server/ops-document-pdf.ts', 'lib/server/receipt-email.ts', 'app/api/receipts/[id]/pdf/route.ts', 'app/api/tickets/[code]/pdf/route.ts']) {
      const src = readFileSync(resolve(file), 'utf8');
      expect(src, file).not.toMatch(/from ['"]@react-pdf|from ['"]@\/lib\/ops\/pdf['"]/);
    }
  });
});

describe('GET /api/admin/ops/pdf', () => {
  it('rejects a missing admin session before reading anything', async () => {
    f.session.mockResolvedValue(false);
    expect((await GET(req('type=doc&id=1'))).status).toBe(401);
    expect(f.q).not.toHaveBeenCalled();
  });

  it('enforces the module permission for each document type', async () => {
    f.perm.mockImplementation((_r: Request, key: string) => key === 'ops_budgeter');
    f.superAdmin.mockReturnValue(false);
    expect((await GET(req('type=doc&id=1'))).status).toBe(403);
    expect((await GET(req('type=report&eventId=1'))).status).toBe(403);
    f.perm.mockImplementation((_r: Request, key: string) => key === 'ops_invoices');
    expect((await GET(req('type=budget&id=1'))).status).toBe(403);
    expect(f.q).not.toHaveBeenCalled();
  });

  it('rejects unknown parameters, unknown types and malformed ids', async () => {
    expect((await GET(req('type=doc&id=1&download=1'))).status).toBe(400);
    expect((await GET(req('type=zip&id=1'))).status).toBe(400);
    for (const id of ['1e3', '-4', '7.5', '', '0']) expect((await GET(req(`type=doc&id=${id}`))).status).toBe(400);
    expect((await GET(req('type=report'))).status).toBe(400);
    expect(f.q).not.toHaveBeenCalled();
  });

  it('downloads a private invoice PDF and audits it', async () => {
    f.q.mockResolvedValueOnce([{ id: 14, doc_type: 'invoice', doc_number: 'UGT-INV-2026-014', bill_to: JSON.stringify(invoice.bill_to), lines: invoice.lines, payment_terms: '', due_date: null, pay_details: '', notes: '', created_at: '2026-12-01T08:00:00Z', paid: '100000' }]);
    const res = await GET(req('type=doc&id=14'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="UGT-INV-2026-014.pdf"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfText(bytes)).toContain('KES 110,000');
    expect(f.audit).toHaveBeenCalledWith('ops.pdf.doc', { id: 14, doc_number: 'UGT-INV-2026-014' });
  });

  it('returns 404 for a missing document and a generic error without internals', async () => {
    f.q.mockResolvedValueOnce([]);
    expect((await GET(req('type=doc&id=99'))).status).toBe(404);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    f.q.mockRejectedValueOnce(new Error('relation "ops_documents" does not exist at 10.0.0.7'));
    const res = await GET(req('type=doc&id=99'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'pdf_failed' });
  });

  it('renders the budget sheet and the super-admin event report', async () => {
    f.q.mockResolvedValueOnce([{ id: 5, event_id: 2, version: 3, created_at: '2026-11-30', event_name: 'Lenana Culture Night', data: JSON.stringify({ ...emptyBudget(), eventName: 'Lenana Culture Night' }) }]);
    const budget = await GET(req('type=budget&id=5'));
    expect(budget.status).toBe(200);
    expect(budget.headers.get('content-disposition')).toBe('attachment; filename="UGT-budget-Lenana-Culture-Night-v3.pdf"');

    f.q.mockImplementation(async (sql: string) => sql.includes('FROM ops_events')
      ? [{ id: 2, name: 'Lenana Culture Night', school: 'Lenana School', event_date: '2026-12-12', agreed_amount: 210000, status: 'confirmed' }]
      : sql.includes('FROM ops_payments') ? [{ amount: 100000, paid_on: '2026-11-20', method: 'mpesa', reference: 'QWE123' }] : []);
    const report = await GET(req('type=report&eventId=2'));
    expect(report.status).toBe(200);
    expect(pdfText(new Uint8Array(await report.arrayBuffer()))).toContain('Income received');
    expect(f.audit).toHaveBeenCalledWith('ops.pdf.report', { eventId: 2 });
  });
});
