// Admin PDF downloads (Control Room invoices, budgets, event reports).
// A plain link to a failing PDF route lands the admin on a raw JSON error page;
// this fetches the file, saves it under the server's filename, and turns the
// route's error codes into a sentence the Control Room can show in its notice.

const PDF_ERROR_TEXT: Record<string, string> = {
  unauthorized: 'Your admin session has ended. Sign in again, then download the PDF.',
  forbidden: 'This account does not have access to that document.',
  not_found: 'That document no longer exists. Refresh the list.',
  missing_id: 'That document reference is incomplete. Refresh the list.',
  missing_eventId: 'Pick an event first.',
  db_not_configured: 'The database is not connected, so the PDF cannot be built.',
  budget_unreadable: 'That saved budget could not be read. Open it in the Budgeter and save it again.',
  pdf_failed: 'The PDF could not be built. Try again; if it keeps failing, report the document number.',
};

export function pdfErrorMessage(status: number, code?: string | null): string {
  if (code && PDF_ERROR_TEXT[code]) return PDF_ERROR_TEXT[code];
  if (status === 401) return PDF_ERROR_TEXT.unauthorized;
  if (status === 403) return PDF_ERROR_TEXT.forbidden;
  if (status === 404) return PDF_ERROR_TEXT.not_found;
  return PDF_ERROR_TEXT.pdf_failed;
}

/** The quoted filename from Content-Disposition, reduced to safe characters, or the fallback. */
export function filenameFromDisposition(header: string | null, fallback: string): string {
  const raw = header?.match(/filename="([^"]{1,120})"/i)?.[1] || fallback;
  const safe = raw.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/\.{2,}/g, '-').replace(/-+/g, '-').replace(/^[.-]+/, '');
  return /\.pdf$/i.test(safe) ? safe : `${safe || 'document'}.pdf`;
}

export type PdfDownloadResult = { ok: true; filename: string } | { ok: false; message: string };

/** Fetch an admin PDF and hand it to the browser as a download. Never throws. */
export async function downloadPdf(url: string, fallbackName: string, fetchImpl: typeof fetch = fetch): Promise<PdfDownloadResult> {
  let res: Response;
  try {
    res = await fetchImpl(url, { credentials: 'same-origin', cache: 'no-store' });
  } catch {
    return { ok: false, message: 'No connection. Check the network and try again.' };
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.includes('application/pdf')) {
    let code: string | null = null;
    try { code = (await res.json())?.error ?? null; } catch { /* not JSON */ }
    return { ok: false, message: pdfErrorMessage(res.ok ? 500 : res.status, code) };
  }
  const filename = filenameFromDisposition(res.headers.get('content-disposition'), fallbackName);
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return { ok: true, filename };
  const href = URL.createObjectURL(await res.blob());
  try {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    // Give the browser a moment to start the download before releasing the blob.
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
  }
  return { ok: true, filename };
}
