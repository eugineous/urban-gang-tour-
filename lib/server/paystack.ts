// Paystack (cards + local rails for Kenyan merchants; test/live by key).
// Server-side only. All amounts are KES subunits (KES * 100).
//
// Marketplace split-payment note (verified against Paystack's live API docs
// before writing this — see the build report for the exact quoted fields):
//   - POST /subaccount's `percentage_charge` is "the percentage the MAIN
//     account receives from each payment made to the subaccount" — i.e. it
//     is UGT's cut, NOT the organizer's share. Easy to get backwards; do not
//     flip this.
//   - We do NOT rely on the subaccount's stored percentage_charge at
//     checkout time (it would drift from a live-editable commission
//     setting). Instead every marketplace checkout passes `transaction_charge`
//     explicitly — "an amount [in subunits] used to override the split
//     configuration for a single split payment; the amount specified goes to
//     the main account regardless of the split configuration" — computed
//     fresh from the current commission percent on every single checkout.
//     This is what makes the admin-editable commission percent "live": the
//     subaccount's own percentage_charge is just a required-field fallback,
//     never the source of truth.
//   - `bearer` controls who pays Paystack's own processing fee: 'account'
//     (default) or 'subaccount'. We explicitly request 'account': UGT bears
//     the processing fee, and the ledger records total - commission_amount
//     as the organizer share. Actual merchant/channel settlement must be
//     verified separately; these fields do not certify a payout outcome.
const API = 'https://api.paystack.co';
const REQUEST_TIMEOUT_MS = 15_000;

function trustedCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    // Paystack's documented hosted authorization URL. Exact-host matching
    // prevents a provider/proxy failure from becoming an arbitrary redirect.
    return url.protocol === 'https:' && url.hostname === 'checkout.paystack.com'
      && !url.port && !url.username && !url.password;
  } catch {
    return false;
  }
}

export interface PaystackInitResult {
  ok: boolean;
  url?: string;
  accessCode?: string;
  error?: string;
  requestPayload?: Record<string, unknown>;
  outcome?: 'unknown' | 'rejected';
}

export function paystackConfigured(): boolean {
  // The previous merchant account was deleted. Keeping an obsolete secret in
  // encrypted storage must never silently activate its replacement account.
  return process.env.PAYSTACK_ENABLED === 'true' && Boolean(process.env.PAYSTACK_SECRET_KEY);
}

export async function paystackInit(params: {
  email: string;
  amountKes: number;
  reference: string;
  callbackUrl: string;
  metadata?: Record<string, unknown>;
  // Opt in per flow; the adapter default stays card-only.
  channels?: ('card' | 'mobile_money')[];
  // Marketplace split (omit for UGT's own internal checkouts).
  subaccountCode?: string;
  transactionChargeKes?: number; // goes to the MAIN (UGT) account, in KES (converted to subunits below)
  bearer?: 'account' | 'subaccount';
}): Promise<PaystackInitResult> {
  if (!paystackConfigured()) return { ok: false, error: 'not_configured' };
  const payload: Record<string, unknown> = {
    email: params.email,
    amount: Math.round(params.amountKes * 100),
    currency: 'KES',
    reference: params.reference,
    callback_url: params.callbackUrl,
    channels: params.channels || ['card'],
    metadata: params.metadata || {},
  };
  if (params.subaccountCode) {
    payload.subaccount = params.subaccountCode;
    payload.bearer = params.bearer || 'account';
    if (typeof params.transactionChargeKes === 'number') {
      payload.transaction_charge = Math.round(params.transactionChargeKes * 100);
    }
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const r = await fetch(`${API}/transaction/initialize`, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel();
      return { ok: false, outcome: 'unknown', error: 'paystack_redirect', requestPayload: payload };
    }
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok || d.status !== true || !trustedCheckoutUrl(d.data?.authorization_url)) {
      // Even a 4xx may mean an already-existing reference/session. Once the
      // request was dispatched, no generic HTTP error proves it cannot pay.
      return { ok: false, outcome: 'unknown', error: `paystack_${r.status}: ${String(d.message || '').slice(0, 200)}`, requestPayload: payload };
    }
    const accessCode = typeof d.data.access_code === 'string' && /^[-\w]{8,100}$/.test(d.data.access_code)
      ? d.data.access_code : undefined;
    return { ok: true, url: d.data.authorization_url, ...(accessCode ? {accessCode} : {}), requestPayload: payload };
  } catch (e) {
    return { ok: false, outcome: 'unknown', error: String(e).slice(0, 200), requestPayload: payload };
  } finally {
    clearTimeout(timeout);
  }
}

// Fetch a transaction's status by reference (used by the success page).
export async function paystackVerify(reference: string): Promise<{
  ok: boolean; paid?: boolean; amountKes?: number; amountSubunit?: number;
  reference?: string; currency?: string; status?: string;
}> {
  if (!paystackConfigured()) return { ok: false };
  if (!reference || !/^[A-Za-z0-9.=-]{1,100}$/.test(reference)) return { ok: false };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const r = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
      redirect: 'manual',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    if (!r.ok) {
      await r.body?.cancel();
      return { ok: false };
    }
    const d: any = await r.json().catch(() => ({}));
    const data = d.data;
    const statuses = ['abandoned', 'failed', 'ongoing', 'pending', 'processing', 'queued', 'reversed', 'success'];
    if (!r.ok || d.status !== true || !data || data.reference !== reference || data.currency !== 'KES'
      || typeof data.amount !== 'number' || !Number.isSafeInteger(data.amount) || data.amount <= 0
      || !statuses.includes(data.status)) return { ok: false };
    return { ok: true, paid: data.status === 'success', amountKes: data.amount / 100,
      amountSubunit: data.amount, reference: data.reference, currency: data.currency, status: data.status };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

/** Who Paystack actually charged, for fraud rules that must not trust
 * buyer-typed contact fields. msisdn is the M-PESA number Paystack reports for a
 * mobile_money charge (2547XXXXXXXX); cardSignature is Paystack's stable
 * per-card authorization.signature. Either may be null. */
export type PaystackPayer = { ok: true; paid: boolean; channel: string | null; msisdn: string | null; cardSignature: string | null };
export async function paystackPayerIdentity(reference: string): Promise<PaystackPayer | { ok: false }> {
  if (!paystackConfigured()) return { ok: false };
  if (!reference || !/^[A-Za-z0-9.=-]{1,100}$/.test(reference)) return { ok: false };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const r = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
      redirect: 'manual',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    if (!r.ok) { await r.body?.cancel(); return { ok: false }; }
    const d: any = await r.json().catch(() => ({}));
    const data = d?.data;
    if (d?.status !== true || !data || data.reference !== reference || data.currency !== 'KES') return { ok: false };
    const auth = data.authorization && typeof data.authorization === 'object' ? data.authorization : {};
    const channel = typeof data.channel === 'string' ? data.channel : typeof auth.channel === 'string' ? auth.channel : null;
    const rawPhone = channel === 'mobile_money' ? (auth.mobile_money_number ?? data.customer?.phone) : null;
    const msisdn = typeof rawPhone === 'string' ? paystackKenyanMsisdn(rawPhone)?.slice(1) ?? null : null;
    const cardSignature = channel === 'card' && typeof auth.signature === 'string' && /^[A-Za-z0-9_]{6,100}$/.test(auth.signature) ? auth.signature : null;
    return { ok: true, paid: data.status === 'success', channel, msisdn, cardSignature };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Payment-waiting screen helpers (Release 4, screen 3).
// ---------------------------------------------------------------------------

/** Server-enforced cap on "Resend prompt" per order (owner default, unconfirmed). */
export const PAYSTACK_MAX_PROMPT_RESENDS = 2;

/**
 * What a Paystack transaction status means for a buyer asking for another
 * payment prompt. 'paid' must never be prompted again; 'in_flight' means
 * Paystack is still processing a submitted payment, so a new prompt is
 * withheld; 'open' is a session that is not paid and not processing.
 * Unrecognised or missing values are 'unknown' and never imply payment.
 */
export function paystackPromptState(status: unknown): 'paid' | 'in_flight' | 'open' | 'unknown' {
  if (status === 'success') return 'paid';
  if (status === 'processing' || status === 'queued') return 'in_flight';
  if (status === 'ongoing' || status === 'pending' || status === 'abandoned' || status === 'failed') return 'open';
  return 'unknown';
}

/** Kenyan mobile number as Paystack's mobile_money phone (+2547XXXXXXXX / +2541XXXXXXXX). */
export function paystackKenyanMsisdn(phone: unknown): string | null {
  if (typeof phone !== 'string' || phone.length > 24) return null;
  let digits = phone.replace(/[\s().-]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (/^0[17]\d{8}$/.test(digits)) digits = '254' + digits.slice(1);
  else if (/^[17]\d{8}$/.test(digits)) digits = '254' + digits;
  return /^254[17]\d{8}$/.test(digits) ? '+' + digits : null;
}

export interface PaystackMobileMoneyChargeResult {
  ok: boolean;
  /** Paystack charge status, e.g. 'pay_offline' (prompt sent), 'success', 'send_otp'. */
  status?: string;
  displayText?: string;
  error?: string;
  /** A dispatched request whose outcome is not known is never a rejection. */
  outcome?: 'unknown';
}

/**
 * Direct M-PESA prompt through Paystack's Charge API (mobile_money, KES).
 * NOT wired into a route yet: the initiating checkout route must call it only
 * as the durable claim winner (same discipline as paystackInit), exactly once
 * per reference. A Paystack reference is single-use, so this helper is never a
 * "resend": a second prompt needs a new provider transaction, which the
 * webhook settlement (reference === order id) does not accept today.
 */
export async function paystackChargeMobileMoney(params: {
  email: string;
  amountKes: number;
  reference: string;
  phone: string;
  metadata?: Record<string, unknown>;
}): Promise<PaystackMobileMoneyChargeResult> {
  if (!paystackConfigured()) return { ok: false, error: 'not_configured' };
  const phone = paystackKenyanMsisdn(params.phone);
  if (!phone) return { ok: false, error: 'invalid_phone' };
  if (!/^ORD-[A-Z0-9-]{4,40}$/.test(params.reference)) return { ok: false, error: 'invalid_reference' };
  if (!Number.isSafeInteger(params.amountKes) || params.amountKes < 1) return { ok: false, error: 'invalid_amount' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const r = await fetch(`${API}/charge`, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: params.email,
        amount: params.amountKes * 100,
        currency: 'KES',
        reference: params.reference,
        metadata: params.metadata || {},
        mobile_money: { phone, provider: 'mpesa' },
      }),
    });
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel();
      return { ok: false, outcome: 'unknown', error: 'paystack_redirect' };
    }
    const d: any = await r.json().catch(() => ({}));
    const status = typeof d.data?.status === 'string' ? d.data.status : undefined;
    if (!r.ok || d.status !== true || !status || (d.data?.reference && d.data.reference !== params.reference)) {
      // Once dispatched, no HTTP error proves the phone did not get a prompt.
      return { ok: false, outcome: 'unknown', error: `paystack_${r.status}: ${String(d.message || '').slice(0, 200)}` };
    }
    return { ok: true, status, ...(typeof d.data?.display_text === 'string' ? { displayText: d.data.display_text.slice(0, 200) } : {}) };
  } catch (e) {
    return { ok: false, outcome: 'unknown', error: String(e).slice(0, 200) };
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Subaccounts (marketplace organizer payout targets).
// ---------------------------------------------------------------------------

export interface CreateSubaccountParams {
  businessName: string;
  settlementBank: string; // Paystack bank CODE, not the display name
  accountNumber: string;
  percentageChargeMainAccount: number; // UGT's cut, e.g. 8 for 8%
  contactEmail?: string;
  contactName?: string;
  contactPhone?: string;
}

export async function paystackCreateSubaccount(
  p: CreateSubaccountParams
): Promise<{ ok: boolean; subaccountCode?: string; raw?: any; error?: string }> {
  if (!paystackConfigured()) return { ok: false, error: 'not_configured' };
  try {
    const r = await fetch(`${API}/subaccount`, {
      redirect: 'manual',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        business_name: p.businessName,
        settlement_bank: p.settlementBank,
        account_number: p.accountNumber,
        percentage_charge: p.percentageChargeMainAccount,
        primary_contact_email: p.contactEmail || undefined,
        primary_contact_name: p.contactName || undefined,
        primary_contact_phone: p.contactPhone || undefined,
      }),
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok || !d.status || !d.data?.subaccount_code) {
      return { ok: false, error: `paystack_${r.status}: ${String(d.message || '').slice(0, 300)}`, raw: d };
    }
    return { ok: true, subaccountCode: d.data.subaccount_code, raw: d.data };
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 300) };
  }
}

export interface PaystackBank {
  name: string;
  code: string;
  currency: string;
}

// Live bank list (Kenya) — used by the organizer signup form so the admin
// approval step always has a valid Paystack bank CODE, not a free-text name.
let bankCache: { at: number; data: PaystackBank[] } | null = null;
const BANK_CACHE_TTL_MS = 6 * 3600_000;

export async function paystackListBanks(): Promise<PaystackBank[]> {
  if (bankCache && Date.now() - bankCache.at < BANK_CACHE_TTL_MS) return bankCache.data;
  if (!paystackConfigured()) return bankCache?.data || [];
  try {
    const r = await fetch(`${API}/bank?country=kenya&currency=KES`, {
      redirect: 'manual',
      headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
    });
    const d: any = await r.json().catch(() => ({}));
    if (!r.ok || !d.status || !Array.isArray(d.data)) return bankCache?.data || [];
    const banks: PaystackBank[] = d.data.map((b: any) => ({ name: String(b.name), code: String(b.code), currency: String(b.currency || 'KES') }));
    bankCache = { at: Date.now(), data: banks };
    return banks;
  } catch {
    return bankCache?.data || [];
  }
}
