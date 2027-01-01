"use client";

// Quotes, invoices and receipts. Numbers are gapless (UGT-Q/INV/RCT-YYYY-NNN,
// issued server-side inside a transaction). Status chips are computed at
// render time: overdue = due date passed with a balance. Recording a payment
// that clears the balance auto-issues a receipt on the server.
// "From budget" pulls ONLY the package description + grand total: no internal
// cost data ever reaches an outbound document.

import { useEffect, useMemo, useRef, useState } from "react";
import { confirmed, validId, genuinePaymentReference, manualPaymentAck, verifiedInvoiceSnapshot, verifiedInvoiceReadback } from "./payment-guard";
import {
  DocLine,
  docTotals,
  effectiveDocStatus,
  computeBudget,
  BudgetData,
} from "@/lib/ops/budget-calc";
import { downloadPdf } from "@/lib/shared/pdf-download";
import {
  OC,
  card,
  btn,
  btnDark,
  btnMagenta,
  btnSmall,
  inp,
  label,
  h3,
  td,
  th,
  Chip,
  fmtKES,
  fmtDate,
  opsGet,
  opsPost,
  EventSelect,
  Toast,
  useToast,
  waLink,
  SearchBox,
  useSearch,
} from "./ui";
import { useVerifiedRows } from "./verifiedRows";

interface DocRow {
  id: number;
  doc_type: string;
  doc_number: string;
  event_id: number | null;
  event_name?: string;
  bill_to: any;
  lines: DocLine[];
  payment_terms: string;
  due_date: string | null;
  pay_details: string;
  notes: string;
  status: string;
  created_at: string;
  paid: number;
}

const STATUS_COLORS: Record<string, { bg: string; fg: string }> = {
  draft: { bg: "#eee", fg: "#555" },
  sent: { bg: "#E3F2FD", fg: "#1565C0" },
  "part-paid": { bg: "#FDF2D9", fg: OC.orange },
  paid: { bg: "#E7F5EE", fg: OC.green },
  overdue: { bg: "#FBE9E7", fg: OC.red },
  issued: { bg: "#E7F5EE", fg: OC.green },
  accepted: { bg: "#E7F5EE", fg: OC.green },
  declined: { bg: "#FBE9E7", fg: OC.red },
};

function parse<T>(v: unknown, fallback: T): T {
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return (v as T) ?? fallback;
}

interface EditState {
  id: number | null;
  docType: "quote" | "invoice";
  eventId: number | null;
  sourceBudgetId: number | null;
  billToName: string;
  billToOrg: string;
  billToPhone: string;
  billToEmail: string;
  billToAddress: string;
  lines: DocLine[];
  paymentTerms: string;
  dueDate: string;
  payDetails: string;
  notes: string;
}

const EMPTY_EDIT: EditState = {
  id: null,
  docType: "invoice",
  eventId: null,
  sourceBudgetId: null,
  billToName: "",
  billToOrg: "",
  billToPhone: "",
  billToEmail: "",
  billToAddress: "",
  lines: [{ label: "", qty: 1, amount: 0 }],
  paymentTerms:
    "50% deposit to confirm the date, balance due on or before event day.",
  dueDate: "",
  payDetails:
    "M-Pesa Paybill / phone: ask admin@urbangangtour.co.ke for current details.",
  notes: "",
};

export default function Invoices() {
  const eventSource = useVerifiedRows<import("./ui").OpsEvent>("events");
  const events = eventSource.ready ? eventSource.rows : [];
  const importRequest = useRef(0);
  const verified = useVerifiedRows<DocRow>("documents");
  const reload = verified.reload;
  const rows = useMemo(() => verified.rows.map(r => ({...r, lines: parse<DocLine[]>(r.lines, []), bill_to: parse<{name?:string;org?:string;phone?:string;email?:string;address?:string}>(r.bill_to, {}), paid: Number(r.paid || 0)})), [verified.rows]);
  const [filter, setFilter] = useState<"all" | "quote" | "invoice" | "receipt">(
    "all",
  );
  const [qy, setQy] = useState("");
  const [edit, setEdit] = useState<EditState | null>(null);
  const [payFor, setPayFor] = useState<DocRow | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState("mpesa");
  const [payRef, setPayRef] = useState("");
  const payFlight=useRef(false),payMounted=useRef(true);
  const [lockedInvoice,setLockedInvoice]=useState<number|null>(null);
  const invoiceLockKey="ugt:event-finance:pending:invoice-payments";
  const storageFailed=useRef(false);
  const [busy, setBusy] = useState(false);
  const [toast, say] = useToast();
  useEffect(()=>{
    payMounted.current=true;
    try{const marker=sessionStorage.getItem(invoiceLockKey);if(marker!==null){if(!validId(marker))storageFailed.current=true;else setLockedInvoice(Number(marker));}}catch{storageFailed.current=true;}
    return()=>{payMounted.current=false;};
  },[]);
  function setPaymentLock(id:number|null){
    try{if(storageFailed.current)throw Error("storage");if(id===null)sessionStorage.removeItem(invoiceLockKey);else sessionStorage.setItem(invoiceLockKey,String(id));if(sessionStorage.getItem(invoiceLockKey)!==(id===null?null:String(id)))throw Error("storage");setLockedInvoice(id);return true;}
    catch{say("Cannot store the invoice safety lock. Enable session storage and review the ledger before recording.");return false;}
  }
  const sourceNotice = !verified.ready && (
    <div role="status" style={card}>
      {verified.state === "loading" ? "Verifying records…" : "Records unavailable: " + verified.error}
      {" "}Saved figures and actions are withheld until verification. Form entries are kept.
      <button style={btnSmall} disabled={verified.state === "loading"} onClick={() => void reload()}>Retry</button>
    </div>
  );




  const withStatus = useMemo(
    () =>
      rows.map((r) => ({
        ...r,
        liveStatus: effectiveDocStatus(
          r.status,
          r.doc_type,
          r.lines,
          r.paid,
          r.due_date,
        ),
        total: docTotals(r.lines).total,
      })),
    [rows],
  );

  const invoices = withStatus.filter((r) => r.doc_type === "invoice");
  const outstanding = invoices
    .filter((r) => r.liveStatus !== "draft")
    .reduce((s, r) => s + Math.max(0, r.total - r.paid), 0);
  const overdueCount = invoices.filter(
    (r) => r.liveStatus === "overdue",
  ).length;
  const byType = withStatus.filter(
    (r) => filter === "all" || r.doc_type === filter,
  );
  const shown = useSearch(byType, qy);

  const startFromBudget = async (eventId: number | null) => {
    if (!verified.ready || !eventSource.ready) return;
    const request = ++importRequest.current;
    if (!eventId) {
      say("Pick an event first");
      return;
    }
    const { data } = await opsGet("event", { id: eventId });
    if (request !== importRequest.current) return;
    if (!data.error && !data.access?.budgets) {
      say("Budget access is not granted to this account.");
      return;
    }
    if (data.error || !data.latestBudget) {
      say(
        data.error
          ? "Load failed: " + data.error
          : "That event has no saved budget yet",
      );
      return;
    }
    const bd = data.latestBudget.data as BudgetData;
    const calculation = computeBudget(bd);
    if (calculation.tbdCount > 0) { say("Budget is incomplete. Complete missing costs before importing."); return; }
    const total = calculation.grandTotal;
    // ONLY the package description and the grand total cross over. Internal
    // lines (crew pay, teacher cut, margins) stay in the budget sheet.
    setEdit({
      ...EMPTY_EDIT,
      eventId,
      sourceBudgetId: data.latestBudget.id,
      billToOrg: bd.school || data.event?.school || "",
      lines: [
        {
          label: `Urban Gang Tour event package: ${bd.eventName || data.event?.name || "event"}${bd.eventDate ? " on " + bd.eventDate : ""}`,
          qty: 1,
          amount: total,
        },
      ],
      dueDate: bd.eventDate || "",
    });
  };

  const saveDoc = async () => {
    if (!verified.ready || busy) return;
    if (!edit) return;
    if (edit.eventId !== null && !eventSource.ready) { say("Verify linked event before saving."); return; }
    if (!edit.lines.length || !edit.lines.some((l) => l.label.trim())) {
      say("Add at least one line item");
      return;
    }
    setBusy(true);
    const payload = { ...edit, dueDate: edit.dueDate || null };
    const { data } = edit.id
      ? await opsPost("doc.update", payload)
      : await opsPost("doc.create", payload);
    setBusy(false);
    if (data.error) {
      say("Save failed: " + data.error);
      return;
    }
    say(edit.id ? "Document updated" : `Created ${data.row.doc_number}`);
    setEdit(null);
    reload();
  };

  // Fetch the PDF so a failure shows in the notice instead of a raw JSON page.
  const [pdfBusy, setPdfBusy] = useState<number | null>(null);
  const savePdf = async (r: { id: number; doc_number: string }) => {
    if (pdfBusy !== null) return;
    setPdfBusy(r.id);
    const result = await downloadPdf(`/api/admin/ops/pdf?type=doc&id=${r.id}`, `${r.doc_number}.pdf`);
    setPdfBusy(null);
    say(result.ok ? `Downloaded ${result.filename}` : `PDF failed: ${result.message}`);
  };

  const setStatus = async (id: number, status: string) => {
    if (!verified.ready || busy) return;
    const { data } = await opsPost("doc.status", { id, status });
    if (data.error) say("Failed: " + data.error);
    else reload();
  };

  const reconcileInvoice=async()=>{
    if(!lockedInvoice||payFlight.current)return;
    payFlight.current=true;setBusy(true);
    try{
      const result=await opsGet("documents");
      const snapshot=verifiedInvoiceSnapshot(result,lockedInvoice);
      if(!payMounted.current)return;
      if(!snapshot){say("Invoice or receipt records are not verified. Keep the safety lock.");return;}
      if(confirm("Review the existing invoice, ledger and genuine receipt. Confirm that the previous reference has been reconciled before discarding the old draft.")&&setPaymentLock(null)){
        setPayFor(null);setPayAmount(0);setPayRef("");say("Previous attempt reviewed. No payment was retried.");void reload();
      }
    }finally{payFlight.current=false;if(payMounted.current)setBusy(false);}
  };
  const recordPayment = async () => {
    if (!verified.ready || !eventSource.ready || busy || payFlight.current || lockedInvoice!==null) return;
    if(!payFor||!validId(payFor.id)||!validId(payFor.event_id)||!events.some(e=>Number(e.id)===Number(payFor.event_id))){
      say("This invoice needs a verified linked event before recording payment.");return;
    }
    if(!Number.isSafeInteger(payAmount)||payAmount<=0||payAmount>2147483647){say("Enter a valid whole KES payment amount");return;}
    if(!genuinePaymentReference(payRef)){say("A real receipt or transaction reference is required. Do not invent one.");return;}
    const submitted={invoiceId:Number(payFor.id),eventId:Number(payFor.event_id),amount:payAmount,method:payMethod,reference:payRef.trim()};
    payFlight.current=true;setBusy(true);
    try{
      const [docResult,eventResult]=await Promise.all([opsGet("documents"),opsGet("event",{id:submitted.eventId})]);
      if(!payMounted.current)return;
      const before=verifiedInvoiceSnapshot(docResult,submitted.invoiceId,submitted.eventId);
      if(!before||!confirmed(eventResult)||Number(eventResult.data?.event?.id)!==submitted.eventId||before.row.doc_number!==payFor.doc_number||before.paid!==Number(payFor.paid)||before.total!==docTotals(payFor.lines).total||submitted.amount>before.total-before.paid){
        say("The linked event or invoice balance changed or is unavailable. Draft retained. Review fresh records before retrying.");void reload();return;
      }
      if(!setPaymentLock(submitted.invoiceId))return;
      const result=await opsPost("payment.record",submitted);
      if(!payMounted.current)return;
      const ack=manualPaymentAck(result,submitted);
      if(!ack){say("Payment outcome unconfirmed or denied. Draft retained; reconcile this genuine reference before retrying.");void reload();return;}
      const saved=verifiedInvoiceReadback(await opsGet("documents"),submitted,before,ack);
      if(!payMounted.current)return;
      if(!saved){say("Payment acknowledged, but invoice or receipt readback is unavailable. Keep the draft and reconcile before retrying.");void reload();return;}
      if(!setPaymentLock(null))return;
      say(ack.replayed?"Existing invoice payment verified; no duplicate created.":saved.receipt?`Paid in full. Receipt ${saved.receipt.doc_number} verified.`:"Invoice payment recorded and verified (part-paid).");
      setPayFor(null);setPayAmount(0);setPayRef("");void reload();
    }finally{payFlight.current=false;if(payMounted.current)setBusy(false);}
  };

  const whatsappText = (r: DocRow & { total: number; liveStatus: string }) => {
    const balance = r.total - r.paid;
    return `Hello ${r.bill_to?.name || r.bill_to?.org || ""}, this is Urban Gang Tour. ${r.doc_type === "quote" ? "Quotation" : "Invoice"} ${r.doc_number} for ${fmtKES(r.total)}${r.doc_type === "invoice" && r.paid > 0 ? ` (balance ${fmtKES(balance)})` : ""}${r.due_date ? ", due " + fmtDate(r.due_date) : ""}. Reply here or call us to confirm. Thank you.`;
  };

  const copyWA = async (r: any) => {
    try {
      await navigator.clipboard.writeText(whatsappText(r));
      say("WhatsApp text copied");
    } catch {
      say("Copy failed: select and copy manually");
    }
  };

  if (edit) {
    const totals = docTotals(edit.lines);
    const setL = (i: number, patch: Partial<DocLine>) =>
      setEdit({
        ...edit,
        lines: edit.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)),
      });
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <Toast msg={toast} />
      {sourceNotice}
        <div style={card}>
          <h3 style={h3}>
            {edit.id ? "EDIT DOCUMENT" : "NEW " + edit.docType.toUpperCase()}
          </h3>
          {!edit.id && (
            <div style={{ marginBottom: 10 }}>
              <span style={label}>Type</span>
              <div style={{ display: "flex", gap: 8 }}>
                {(["invoice", "quote"] as const).map((t) => (
                  <button
                    key={t}
                    style={{
                      ...btnSmall,
                      background: edit.docType === t ? OC.magenta : "#fff",
                      color: edit.docType === t ? "#fff" : "#111",
                    }}
                    onClick={() => setEdit({ ...edit, docType: t })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div
            style={{
              display: "grid",
              gap: 10,
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
            }}
          >
            <div>
              <span style={label}>Linked event (optional)</span>
              <EventSelect
                events={events}
                value={edit.eventId}
                onChange={(id) => { if (eventSource.ready) setEdit({ ...edit, eventId: id }); }}
                allowNone
                noneLabel="- none -"
              />
            </div>
            <div>
              <span style={label}>Bill to: name</span>
              <input
                style={inp}
                value={edit.billToName}
                onChange={(e) =>
                  setEdit({ ...edit, billToName: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Bill to: school / org</span>
              <input
                style={inp}
                value={edit.billToOrg}
                onChange={(e) =>
                  setEdit({ ...edit, billToOrg: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Bill to: phone</span>
              <input
                style={inp}
                value={edit.billToPhone}
                onChange={(e) =>
                  setEdit({ ...edit, billToPhone: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Bill to: email</span>
              <input
                style={inp}
                value={edit.billToEmail}
                onChange={(e) =>
                  setEdit({ ...edit, billToEmail: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Bill to: address</span>
              <input
                style={inp}
                value={edit.billToAddress}
                onChange={(e) =>
                  setEdit({ ...edit, billToAddress: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Due date</span>
              <input
                style={inp}
                type="date"
                value={edit.dueDate}
                onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })}
              />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <span style={label}>Line items</span>
            <div style={{ display: "grid", gap: 8 }}>
              {edit.lines.map((l, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    gap: 6,
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <input
                    style={{ ...inp, flex: 3, minWidth: 160 }}
                    placeholder="Description"
                    value={l.label}
                    onChange={(e) => setL(i, { label: e.target.value })}
                  />
                  <input
                    style={{ ...inp, width: 70 }}
                    type="number"
                    min={0}
                    title="Qty"
                    value={l.qty}
                    onChange={(e) =>
                      setL(i, { qty: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                  <input
                    style={{ ...inp, width: 120 }}
                    type="number"
                    min={0}
                    title="Unit amount KES"
                    value={l.amount}
                    onChange={(e) =>
                      setL(i, { amount: Number(e.target.value) || 0 })
                    }
                  />
                  <b style={{ minWidth: 90, fontSize: 13 }}>
                    {fmtKES(l.qty * l.amount)}
                  </b>
                  <button
                    style={{ ...btnSmall, background: "#fff" }}
                    onClick={() =>
                      setEdit({
                        ...edit,
                        lines: edit.lines.filter((_, j) => j !== i),
                      })
                    }
                  >
                    x
                  </button>
                </div>
              ))}
            </div>
            <div
              style={{
                display: "flex",
                gap: 8,
                marginTop: 8,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <button
                style={btnSmall}
                onClick={() =>
                  setEdit({
                    ...edit,
                    lines: [...edit.lines, { label: "", qty: 1, amount: 0 }],
                  })
                }
              >
                + Add line
              </button>
              <div style={{ flex: 1 }} />
              <b style={{ fontSize: 16 }}>
                Total:{" "}
                <span style={{ color: OC.magenta }}>
                  {fmtKES(totals.total)}
                </span>
              </b>
            </div>
          </div>
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            <div>
              <span style={label}>Terms</span>
              <textarea
                style={{ ...inp, minHeight: 60 }}
                value={edit.paymentTerms}
                onChange={(e) =>
                  setEdit({ ...edit, paymentTerms: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Payment details (shown on PDF)</span>
              <textarea
                style={{ ...inp, minHeight: 60 }}
                value={edit.payDetails}
                onChange={(e) =>
                  setEdit({ ...edit, payDetails: e.target.value })
                }
              />
            </div>
            <div>
              <span style={label}>Notes</span>
              <textarea
                style={{ ...inp, minHeight: 50 }}
                value={edit.notes}
                onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button style={btnMagenta} disabled={busy || !verified.ready} onClick={saveDoc}>
              {edit.id ? "Save changes" : "Create " + edit.docType}
            </button>
            <button style={btnDark} onClick={() => setEdit(null)}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
      {sourceNotice}

      <div
        style={{
          display: "grid",
          gap: 14,
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
        }}
      >
        <div style={{ ...card, textAlign: "center" }}>
          <div
            style={{
              fontFamily: 'inherit',
              fontSize: 26,
              color: !verified.ready ? "#666" : outstanding > 0 ? OC.orange : OC.green,
            }}
          >
            {verified.ready ? fmtKES(outstanding) : "Unavailable"}
          </div>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              color: "#666",
              fontWeight: 700,
            }}
          >
            Outstanding on invoices
          </div>
        </div>
        <div style={{ ...card, textAlign: "center" }}>
          <div
            style={{
              fontFamily: 'inherit',
              fontSize: 26,
              color: !verified.ready ? "#666" : overdueCount ? OC.red : OC.green,
            }}
          >
            {verified.ready ? overdueCount : "Unavailable"}
          </div>
          <div
            style={{
              fontSize: 12,
              textTransform: "uppercase",
              color: "#666",
              fontWeight: 700,
            }}
          >
            Overdue invoices
          </div>
        </div>
      </div>

      <div style={card}>
        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            alignItems: "center",
            marginBottom: 10,
          }}
        >
          <h3 style={{ ...h3, marginBottom: 0 }}>DOCUMENTS</h3>
          <div style={{ flex: 1 }} />
          <SearchBox
            value={qy}
            onChange={setQy}
            placeholder="Search documents..."
          />
          <select
            style={{ ...inp, width: 130 }}
            value={filter}
            onChange={(e) => setFilter(e.target.value as any)}
          >
            <option value="all">All types</option>
            <option value="quote">Quotes</option>
            <option value="invoice">Invoices</option>
            <option value="receipt">Receipts</option>
          </select>
          <button style={btn} disabled={!verified.ready} onClick={() => { ++importRequest.current; setEdit({ ...EMPTY_EDIT }); }}>
            + New
          </button>
        </div>
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            flexWrap: "wrap",
            marginBottom: 10,
            fontSize: 12,
          }}
        >
          <span style={{ fontWeight: 700 }}>From budget:</span>
          {!eventSource.ready && <span role="status">Events unavailable. <button style={btnSmall} onClick={() => void eventSource.reload()}>Retry events</button></span>}
          <div style={{ flex: "1 1 220px", minWidth: 0, maxWidth: "100%" }}>
            <EventSelect
              events={verified.ready ? events.filter((e) => e.latest_budget_version) : []}
              value={null}
              onChange={(id) => startFromBudget(id)}
              allowNone
              noneLabel="- pick event with a saved budget -"
            />
          </div>
          <span style={{ color: "#666" }}>
            pulls only the package description + total (never internal costs)
          </span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                {[
                  "number",
                  "event",
                  "bill to",
                  "total",
                  "paid",
                  "status",
                  "actions",
                ].map((c) => (
                  <th key={c} style={th}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {verified.ready && shown.map((r) => {
                const sc = STATUS_COLORS[r.liveStatus] || STATUS_COLORS.draft;
                const balance = r.total - r.paid;
                return (
                  <tr key={r.id}>
                    <td style={td}>
                      <b>{r.doc_number}</b>
                      <div style={{ fontSize: 11, color: "#888" }}>
                        {fmtDate(r.created_at)}
                      </div>
                    </td>
                    <td style={td}>{r.event_name || ""}</td>
                    <td style={td}>
                      {r.bill_to?.name || ""}
                      {r.bill_to?.org ? (
                        <div style={{ fontSize: 11, color: "#888" }}>
                          {r.bill_to.org}
                        </div>
                      ) : null}
                    </td>
                    <td style={td}>
                      <b>{fmtKES(r.total)}</b>
                    </td>
                    <td style={td}>
                      {r.doc_type === "invoice" ? fmtKES(r.paid) : ""}
                    </td>
                    <td style={td}>
                      <Chip text={r.liveStatus} bg={sc.bg} color={sc.fg} />
                      {r.doc_type === "invoice" && r.due_date ? (
                        <div
                          style={{ fontSize: 11, color: "#888", marginTop: 2 }}
                        >
                          due {fmtDate(r.due_date)}
                        </div>
                      ) : null}
                    </td>
                    <td style={td}>
                      <div
                        style={{ display: "flex", gap: 5, flexWrap: "wrap" }}
                      >
                        <a
                          style={{ ...btnSmall, textDecoration: "none" }}
                          href={`/api/admin/ops/pdf?type=doc&id=${r.id}`}
                          aria-busy={pdfBusy === r.id}
                          aria-label={`Download ${r.doc_number} as PDF`}
                          onClick={(e) => {
                            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                            e.preventDefault();
                            void savePdf(r);
                          }}
                        >
                          {pdfBusy === r.id ? "Preparing PDF..." : "PDF"}
                        </a>
                        <button
                          style={{ ...btnSmall, background: "#fff" }}
                          onClick={() => copyWA(r)}
                        >
                          WA text
                        </button>
                        {r.bill_to?.phone ? (
                          <a
                            style={{
                              ...btnSmall,
                              textDecoration: "none",
                              background: "#E7F5EE",
                              color: OC.green,
                            }}
                            target="_blank"
                            rel="noopener"
                            href={waLink(r.bill_to.phone, whatsappText(r))}
                          >
                            Send
                          </a>
                        ) : null}
                        {r.doc_type !== "receipt" && r.liveStatus === "draft" && (
                          <button
                            style={{ ...btnSmall, background: "#fff" }}
                            onClick={() => { ++importRequest.current;
                              setEdit({
                                id: r.id,
                                docType: r.doc_type as "quote" | "invoice",
                                eventId: r.event_id,
                                sourceBudgetId: null,
                                billToName: r.bill_to?.name || "",
                                billToOrg: r.bill_to?.org || "",
                                billToPhone: r.bill_to?.phone || "",
                                billToEmail: r.bill_to?.email || "",
                                billToAddress: r.bill_to?.address || "",
                                lines: r.lines,
                                paymentTerms: r.payment_terms || "",
                                dueDate: fmtDate(r.due_date),
                                payDetails: r.pay_details || "",
                                notes: r.notes || "",
                              }); }
                            }
                          >
                            Edit
                          </button>
                        )}
                        {r.doc_type === "invoice" &&
                          r.liveStatus === "draft" && (
                            <button
                              style={btnSmall}
                              onClick={() => setStatus(r.id, "sent")}
                            >
                              Mark sent
                            </button>
                          )}
                        {r.doc_type === "invoice" &&
                          balance > 0 &&
                          r.liveStatus !== "draft" && validId(r.event_id) && eventSource.ready && lockedInvoice===null && (
                            <button
                              style={{
                                ...btnSmall,
                                background: OC.green,
                                color: "#fff",
                              }}
                              onClick={() => {
                                if(!events.some(e=>Number(e.id)===Number(r.event_id))){say("This invoice has no verified linked event.");return;}
                                setPayFor(r);setPayAmount(balance);setPayRef("");
                              }}
                            >
                              Record payment
                            </button>
                          )}
                        {r.liveStatus === "draft" && <button
                          style={{
                            ...btnSmall,
                            background: "#111",
                            color: "#fff",
                          }}
                          onClick={async () => {
                            if (
                              !confirm(
                                `Delete ${r.doc_number}? The number is not reused.`,
                              )
                            )
                              return;
                            const { data } = await opsPost("doc.delete", {
                              id: r.id,
                            });
                            if (data.error) say("Failed: " + data.error);
                            else {
                              say("Deleted");
                              reload();
                            }
                          }}
                        >
                          Del
                        </button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {verified.ready && !shown.length && (
                <tr>
                  <td style={td} colSpan={7}>
                    {rows.length ? "No documents match your filters." : "No documents yet. Create one or start from a saved budget."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {lockedInvoice!==null&&!payFor&&<div role="alert" style={card}>Invoice payment outcome unconfirmed. Review invoice #{lockedInvoice} and the genuine receipt before recording another payment. <button style={btnSmall} disabled={busy} onClick={reconcileInvoice}>Review previous payment</button></div>}
      {payFor && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,.5)",
            zIndex: 70,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div style={{ ...card, width: "100%", maxWidth: 380 }}>
            <h3 style={h3}>RECORD PAYMENT</h3>
            <div style={{ fontSize: 13, marginBottom: 10 }}>
              {payFor.doc_number}: total {fmtKES(docTotals(payFor.lines).total)}
              , paid {fmtKES(payFor.paid)}
            </div>
            <div style={{ fontSize: 12, color: "#666", marginBottom: 10 }}>
              Record only a confirmed payment with a genuine receipt or transaction reference, including cash. Never invent a reference. This action does not collect funds and cannot be undone in the ledger.
            </div>
            <fieldset disabled={busy||lockedInvoice!==null} style={{border:0,padding:0,minWidth:0,display:"grid",gap:10}}>
              <div>
                <span style={label}>Amount (KES)</span>
                <input
                  style={inp}
                  type="number"
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <span style={label}>Method</span>
                <select
                  style={inp}
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                >
                  {["mpesa", "bank", "cash", "cheque", "other"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <span style={label}>Genuine receipt / transaction reference (required)</span>
                <input
                  style={inp}
                  value={payRef}
                  maxLength={100}
                  required
                  onChange={(e) => setPayRef(e.target.value)}
                />
              </div>
            </fieldset>
            {lockedInvoice!==null&&<p role="alert">Payment outcome unconfirmed. Draft retained. Check the ledger and receipt before attempting another payment.</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button
                style={btnMagenta}
                disabled={busy || !verified.ready || !eventSource.ready || lockedInvoice!==null}
                onClick={recordPayment}
              >
                Save payment
              </button>
              {lockedInvoice!==null?<button style={btnDark} disabled={busy} onClick={reconcileInvoice}>Review previous payment</button>:<button style={btnDark} disabled={busy} onClick={() => setPayFor(null)}>
                Cancel
              </button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
