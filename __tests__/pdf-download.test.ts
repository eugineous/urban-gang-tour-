import { describe, expect, it, vi } from 'vitest';
import { downloadPdf, filenameFromDisposition, pdfErrorMessage } from '@/lib/shared/pdf-download';

describe('admin PDF download helper', () => {
  it('maps route error codes and statuses to plain sentences', () => {
    expect(pdfErrorMessage(403, 'forbidden')).toBe('This account does not have access to that document.');
    expect(pdfErrorMessage(401)).toMatch(/session has ended/);
    expect(pdfErrorMessage(500, 'relation does not exist')).toMatch(/could not be built/);
  });

  it('keeps the server filename but never a path or header injection', () => {
    expect(filenameFromDisposition('attachment; filename="UGT-INV-2026-014.pdf"', 'x.pdf')).toBe('UGT-INV-2026-014.pdf');
    expect(filenameFromDisposition('attachment; filename="../../etc/passwd"', 'x.pdf')).toBe('etc-passwd.pdf');
    expect(filenameFromDisposition(null, 'UGT-event-report-2.pdf')).toBe('UGT-event-report-2.pdf');
  });

  it('reports a JSON error instead of saving it as a PDF', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: 'forbidden' }), { status: 403, headers: { 'content-type': 'application/json' } }));
    expect(await downloadPdf('/api/admin/ops/pdf?type=doc&id=1', 'x.pdf', fetchImpl as typeof fetch)).toEqual({ ok: false, message: 'This account does not have access to that document.' });
    expect(fetchImpl).toHaveBeenCalledWith('/api/admin/ops/pdf?type=doc&id=1', { credentials: 'same-origin', cache: 'no-store' });
  });

  it('treats a 200 that is not a PDF as a failure and a network error as offline', async () => {
    const html = vi.fn(async () => new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect((await downloadPdf('/x', 'x.pdf', html as typeof fetch)).ok).toBe(false);
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    expect(await downloadPdf('/x', 'x.pdf', offline as typeof fetch)).toEqual({ ok: false, message: 'No connection. Check the network and try again.' });
  });

  it('accepts a PDF response and returns its filename', async () => {
    const pdf = vi.fn(async () => new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="UGT-RCT-2026-009.pdf"' } }));
    expect(await downloadPdf('/x', 'x.pdf', pdf as typeof fetch)).toEqual({ ok: true, filename: 'UGT-RCT-2026-009.pdf' });
  });
});
