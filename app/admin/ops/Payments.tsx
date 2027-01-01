"use client";

// Payments and event money view. Per event: agreed amount, deposit ledger,
// balance and next due date. The money view compares income received against
// the latest budget grand total (recomputed from inputs, never stored) and
// against crew actually paid.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeBudget, BudgetData } from "@/lib/ops/budget-calc";
import { acknowledgedRow, eventList, sameEventHeader, verifiedPaymentDetail, paymentMatches, duplicateReference, pendingPaymentEvent, writePaymentLock, genuinePaymentReference, manualPaymentAck } from "./payment-guard";
import { downloadPdf } from "@/lib/shared/pdf-download";
import {
  OC,
  card,
  btnMagenta,
  btnSmall,
  inp,
  label,
  h3,
  td,
  th,
  fmtKES,
  fmtDate,
  opsGet,
  opsPost,
  type OpsEvent,
  FilterableEventSelect,
  Toast,
  useToast,
  NumInput,
  SearchBox,
  useSearch,
} from "./ui";

export default function Payments({ canExportFinancialReport = false }: { canExportFinancialReport?: boolean }) {
  const [events,setEvents]=useState<OpsEvent[]>([]);
  const [eventRead,setEventRead]=useState<'loading'|'ready'|'unavailable'>('loading');
  const listVersion=useRef(0);
  const reloadEvents=useCallback(async()=>{
    const seq=++listVersion.current;setEventRead('loading');
    const rows=eventList(await opsGet('events'));
    if(!mounted.current||seq!==listVersion.current)return;
    setEvents(rows||[]);setEventRead(rows?'ready':'unavailable');
  },[]);

  const [detailRead,setDetailRead]=useState<'idle'|'loading'|'ready'|'unavailable'>('idle');
  const detailVersion=useRef(0);
  const writing=useRef(false);
  const [uncertain,setUncertain]=useState(false);
  const mounted=useRef(true);
  const pendingMatch=useRef<((d:any)=>boolean)|null>(null);
  const lockFailure=useRef(false);
  const [eventId, setEventId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [agreed, setAgreed] = useState<number | null>(null);
  const [nextDue, setNextDue] = useState("");
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState("mpesa");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [qy, setQy] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, say] = useToast();
  const [reportBusy, setReportBusy] = useState(false);
  const saveReport = async (id: number) => {
    if (reportBusy || !canExportFinancialReport || detailRead!=="ready") return;
    setReportBusy(true);
    const result = await downloadPdf(`/api/admin/ops/pdf?type=report&eventId=${id}`, `UGT-event-report-${id}.pdf`);
    setReportBusy(false);
    say(result.ok ? `Downloaded ${result.filename}` : `PDF failed: ${result.message}`);
  };

  const load = useCallback(async (id:number|null, resetTerms=true)=>{
    const seq=++detailVersion.current;
    setEventId(id);setDetail(null);setDetailRead(id?'loading':'idle');
    if(!id)return null;
    const data=verifiedPaymentDetail(await opsGet('event',{id}),id);
    if(!mounted.current||seq!==detailVersion.current)return null;
    if(!data){setDetailRead('unavailable');return null;}
    setDetail(data);setDetailRead('ready');
    if(resetTerms){setAgreed(data.event.agreed_amount===null?null:Number(data.event.agreed_amount));setNextDue(fmtDate(data.event.next_due_date));}
    return data;
  },[]);
  useEffect(()=>{
    mounted.current=true;
    try{
      const saved=pendingPaymentEvent(sessionStorage);
      if(saved!==null){setUncertain(true);void load(saved);}
    }catch{lockFailure.current=true;}
    void reloadEvents();
    return()=>{mounted.current=false;detailVersion.current++;listVersion.current++;};
  },[load,reloadEvents]);
  function beginWrite(id:number){
    try{
      if(lockFailure.current||!writePaymentLock(sessionStorage,id))throw Error("storage");
    }catch{say("Cannot persist a safety lock. Enable session storage before recording any payment or terms.");return false;}
    setUncertain(true);return true;
  }
  function clearLock(){
    try{if(!writePaymentLock(sessionStorage,null))throw Error("storage");}
    catch{say("Could not clear the safety lock. Review the ledger before continuing.");return false;}
    pendingMatch.current=null;setUncertain(false);return true;
  }
  const retryReview=async()=>{
    if(writing.current||!eventId)return;
    const verified=await load(eventId,false);
    if(verified&&pendingMatch.current?.(verified)&&clearLock()){
      say("Previous write verified against fresh records.");setAmount(0);setReference("");setPaidOn("");
    }
  };
  const selectEvent=(id:number|null)=>{
    if(writing.current||uncertain)return;
    if(id!==eventId&&(amount>0||reference||paidOn)&&!confirm("Discard the unrecorded deposit draft and switch event?"))return;
    setAmount(0);setReference("");setPaidOn("");void load(id);
  };

  const money = useMemo(() => {
    if (!detail) return null;
    const received = (detail.payments || []).reduce(
      (s: number, p: any) => s + Number(p.amount || 0),
      0,
    );
    let budget:ReturnType<typeof computeBudget>|null=null;
    let budgetUnavailable=false;
    if(detail.access?.budgets&&detail.latestBudget?.data){
      try{budget=computeBudget(detail.latestBudget.data as BudgetData);if(!Number.isFinite(budget.grandTotal)){budget=null;budgetUnavailable=true;}}
      catch{budgetUnavailable=true;}
    }
    const crewPaid = (detail.payouts || [])
      .filter((p: any) => p.paid)
      .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
    const crewPlanned = (detail.payouts || []).reduce(
      (s: number, p: any) => s + Number(p.amount || 0),
      0,
    );
    return { received, budget, budgetUnavailable, crewPaid, crewPlanned };
  }, [detail]);

  const saveEventMoney=async()=>{
    if(!detail||detailRead!=='ready'||eventRead!=='ready'||writing.current||uncertain)return;
    const e=detail.event;const submittedAgreed=agreed,submittedDue=nextDue;
    if(submittedAgreed!==null&&(!Number.isSafeInteger(submittedAgreed)||submittedAgreed<0)){say("Enter a valid whole KES amount");return;}
    writing.current=true;setBusy(true);
    try{
      const current=verifiedPaymentDetail(await opsGet('event',{id:e.id}),Number(e.id));
      if(!current||!sameEventHeader(e,current.event)){setDetail(null);setDetailRead('unavailable');say("Event terms changed or could not be checked. Retry the read before saving.");return;}
      if(!mounted.current||!beginWrite(Number(e.id)))return;
      const result=await opsPost('event.save',{id:e.id,name:e.name,school:e.school,eventDate:fmtDate(e.event_date),distanceBand:e.distance_band,agreedAmount:submittedAgreed,nextDueDate:submittedDue||null,status:e.status});
      if(!mounted.current)return;
      const row=acknowledgedRow(result,Number(e.id));
      if(!row){say("Terms save was not confirmed. Verify the recorded event before any further change.");await load(Number(e.id),false);return;}
      pendingMatch.current=d=>String(d.event.agreed_amount??"")===String(submittedAgreed??"")&&fmtDate(d.event.next_due_date)===submittedDue&&String(d.event.updated_at)===String(row.updated_at);
      const verified=await load(Number(e.id),false);
      if(!verified||!pendingMatch.current(verified)){say("Terms acknowledged, but readback unavailable or changed. Review before further changes.");return;}
      if(!clearLock())return;
      say("Terms saved and verified");void reloadEvents();
    }finally{writing.current=false;if(mounted.current)setBusy(false);}
  };
  const addPayment=async()=>{
    if(!eventId||detailRead!=='ready'||eventRead!=='ready'||!detail||writing.current||uncertain)return;
    if(!Number.isSafeInteger(amount)||amount<=0||amount>2147483647){say("Enter a valid whole KES amount");return;}
    if(!genuinePaymentReference(reference)){say("A real receipt or transaction reference is required. Do not invent one.");return;}
    if(reference.trim()&&duplicateReference(detail.payments,reference)){say("This reference is already recorded. Reconcile before adding another deposit.");return;}
    const id=eventId;
    writing.current=true;setBusy(true);
    try{
      const fresh=verifiedPaymentDetail(await opsGet('event',{id}),id);
      if(!fresh){setDetail(null);setDetailRead('unavailable');say("Payment records could not be checked. Draft retained.");return;}
      if(reference.trim()&&duplicateReference(fresh.payments,reference)){setDetail(fresh);say("This reference is already recorded. Reconcile before adding another deposit.");return;}
      if(!mounted.current||!beginWrite(id))return;
      const submitted={eventId:id,amount,method,reference:reference.trim(),paidOn};
      const result=await opsPost('payment.record',{...submitted,paidOn:paidOn||null});
      if(!mounted.current)return;
      const ack=manualPaymentAck(result,submitted);
      const row=ack?.row;
      if(!row||(!ack.replayed&&fresh.payments.some((p:any)=>Number(p.id)===Number(row.id)))){
        say("Deposit outcome unconfirmed or denied. Draft retained. Do not retry until the ledger is reconciled.");await load(id,false);return;
      }
      pendingMatch.current=d=>d.payments.some((p:any)=>Number(p.id)===Number(row.id)&&paymentMatches(p,{...submitted,reference:row.reference,paidOn:fmtDate(row.paid_on)}));
      const verified=await load(id,false);
      if(!verified||!pendingMatch.current(verified)){say("Deposit acknowledged, but readback not verified. Do not retry.");return;}
      if(!clearLock())return;
      say(ack.replayed?"Existing deposit verified; no duplicate created.":"Deposit recorded and verified");setAmount(0);setReference("");setPaidOn("");
    }finally{writing.current=false;if(mounted.current)setBusy(false);}
  };

  const balance = detail?.event.agreed_amount != null && money ? Number(detail.event.agreed_amount) - money.received : null;
  const shownPayments = useSearch((detail?.payments || []) as any[], qy);

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
      <div style={card}>
        <h3 style={h3}>PAYMENTS AND EVENT MONEY</h3>
        {eventRead!=='ready'?<div role="status">{eventRead==='loading'?'Loading events…':'Event records unavailable. Existing records have not been removed.'}{eventRead==='unavailable'&&<button style={btnSmall} onClick={()=>void reloadEvents()}>Retry events</button>}</div>:events.length===0?<p role="status">No events recorded yet.</p>:<fieldset disabled={busy||uncertain} style={{border:0,padding:0,minWidth:0}}><FilterableEventSelect events={events} value={eventId} onChange={selectEvent} allowNone/></fieldset>}
        {detailRead==='loading'&&<p role="status">Loading payment records…</p>}
        {detailRead==='unavailable'&&<p role="status">Payment records unavailable. Existing records have not been removed. <button style={btnSmall} disabled={busy} onClick={()=>void retryReview()}>Retry payment records</button></p>}
        {uncertain&&<div role="alert">A previous write could not be verified. Do not repeat it. Review the existing ledger and any confirmed receipt before making changes. <button style={btnSmall} disabled={busy} onClick={()=>void retryReview()}>Refresh records for review</button> {detailRead==='ready'&&<button style={btnSmall} disabled={busy} onClick={()=>{if(confirm("I have reconciled the previous attempt against the recorded ledger. Clear the old draft and resume.")&&clearLock()){setAmount(0);setReference("");setPaidOn("");setAgreed(detail.event.agreed_amount===null?null:Number(detail.event.agreed_amount));setNextDue(fmtDate(detail.event.next_due_date));}}}>I have reconciled the previous attempt</button>}</div>}
      </div>

      {eventRead==="ready" && detailRead==="ready" && detail && money && (
        <>
          <div
            style={{
              display: "grid",
              gap: 14,
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))",
            }}
          >
            <div style={{ ...card, textAlign: "center" }}>
              <div
                style={{ fontFamily: 'inherit', fontSize: 24, color: OC.green }}
              >
                {fmtKES(money.received)}
              </div>
              <div
                style={{
                  fontSize: 12,
                  textTransform: "uppercase",
                  color: "#666",
                  fontWeight: 700,
                }}
              >
                Income received
              </div>
            </div>
            {detail.access?.budgets && (
              <div style={{ ...card, textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: 'inherit',
                    fontSize: 24,
                    color: OC.magenta,
                  }}
                >
                  {money.budget ? fmtKES(money.budget.grandTotal) : money.budgetUnavailable ? "Budget unavailable" : "No budget"}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    color: "#666",
                    fontWeight: 700,
                  }}
                >
                  Latest budget grand total
                </div>
              </div>
            )}
            {detail.access?.payouts && (
              <div style={{ ...card, textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: 'inherit',
                    fontSize: 24,
                    color:
                      money.crewPaid >= money.crewPlanned
                        ? OC.green
                        : OC.orange,
                  }}
                >
                  {fmtKES(money.crewPaid)}
                  <span style={{ fontSize: 14, color: "#888" }}>
                    {" "}
                    / {fmtKES(money.crewPlanned)}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    color: "#666",
                    fontWeight: 700,
                  }}
                >
                  Crew paid / planned
                </div>
              </div>
            )}
            <div style={{ ...card, textAlign: "center" }}>
              <div
                style={{
                  fontFamily: 'inherit',
                  fontSize: 24,
                  color: balance !== null && balance > 0 ? OC.orange : OC.green,
                }}
              >
                {balance === null ? "Set agreed" : fmtKES(balance)}
              </div>
              <div
                style={{
                  fontSize: 12,
                  textTransform: "uppercase",
                  color: "#666",
                  fontWeight: 700,
                }}
              >
                Balance vs agreed
              </div>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gap: 14,
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
              alignItems: "start",
            }}
          >
            <div style={card}>
              <h3 style={h3}>AGREED TERMS</h3>
              <fieldset disabled={busy||uncertain} style={{border:0,padding:0,minWidth:0}}>
              <div style={{ display: "grid", gap: 10 }}>
                <div>
                  <span style={label}>Agreed amount (KES)</span>
                  <NumInput value={agreed} onChange={setAgreed} min={0} />
                </div>
                <div>
                  <span style={label}>Next payment due</span>
                  <input
                    style={inp}
                    type="date"
                    value={nextDue}
                    onChange={(e) => setNextDue(e.target.value)}
                  />
                </div>
                <button
                  style={btnMagenta}
                  disabled={busy||uncertain}
                  onClick={saveEventMoney}
                >
                  Save terms
                </button>
              </div>
              </fieldset>
              {canExportFinancialReport && <div style={{ marginTop: 14 }}>
                <a
                  style={{
                    ...btnSmall,
                    textDecoration: "none",
                    background: "#111",
                    color: "#fff",
                  }}
                  href={`/api/admin/ops/pdf?type=report&eventId=${eventId}`}
                  aria-busy={reportBusy}
                  onClick={(e) => {
                    if (!eventId || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    void saveReport(eventId);
                  }}
                >
                  {reportBusy ? "Preparing report PDF..." : "Event financial report PDF (internal)"}
                </a>
              </div>}
            </div>

            <div style={card}>
              <h3 style={h3}>RECORD DEPOSIT</h3>
              <fieldset disabled={busy||uncertain} style={{border:0,padding:0,minWidth:0}}>
              <div
                style={{
                  display: "grid",
                  gap: 10,
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 130px), 1fr))",
                }}
              >
                <div>
                  <span style={label}>Amount (KES)</span>
                  <input
                    style={inp}
                    type="number"
                    min={1}
                    value={amount || ""}
                    onChange={(e) => setAmount(Number(e.target.value) || 0)}
                  />
                </div>
                <div>
                  <span style={label}>Payment date, blank means today</span>
                  <input
                    style={inp}
                    type="date"
                    value={paidOn}
                    onChange={(e) => setPaidOn(e.target.value)}
                  />
                </div>
                <div>
                  <span style={label}>Method</span>
                  <select
                    style={inp}
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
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
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="M-Pesa code or genuine receipt reference"
                    maxLength={100}
                    required
                  />
                </div>
              </div>
              <button
                style={{ ...btnMagenta, marginTop: 10 }}
                disabled={busy||uncertain}
                onClick={addPayment}
              >
                Add deposit
              </button>
              </fieldset>
              <div style={{ fontSize: 12, color: "#666", marginTop: 6 }}>
                Record only a confirmed receipt of funds, including cash. Never invent a reference. This ledger is
                append-only. Invoice payments are recorded in the Invoices tool
                so receipts auto-issue.
              </div>
            </div>
          </div>

          <div style={card}>
            <div
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
                marginBottom: 10,
              }}
            >
              <h3 style={{ ...h3, marginBottom: 0 }}>
                DEPOSITS ({(detail.payments || []).length})
              </h3>
              <div style={{ flex: 1 }} />
              <SearchBox
                value={qy}
                onChange={setQy}
                placeholder="Search deposits..."
              />
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    {[
                      "date",
                      "amount",
                      "method",
                      "reference",
                      "invoice",
                      "",
                    ].map((c) => (
                      <th key={c} style={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shownPayments.map((p: any) => (
                    <tr key={p.id}>
                      <td style={td}>{fmtDate(p.paid_on)}</td>
                      <td style={td}>
                        <b>{fmtKES(p.amount)}</b>
                      </td>
                      <td style={td}>{p.method}</td>
                      <td style={td}>{p.reference}</td>
                      <td style={td}>
                        {p.invoice_id ? "#" + p.invoice_id : ""}
                      </td>
                      <td style={{ ...td, color: "#666", fontSize: 12 }}>
                        Recorded
                      </td>
                    </tr>
                  ))}
                  {!shownPayments.length && (
                    <tr>
                      <td style={td} colSpan={6}>
                        {(detail.payments || []).length
                          ? "No deposits match your search."
                          : "No deposits recorded yet."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      {eventRead==="ready"&&events.length>0&&!eventId && (
        <div style={{ ...card, fontSize: 13, color: "#666" }}>
          Pick an event to manage its money. Events are created in the Budgeter
          or by converting a pipeline lead.
        </div>
      )}
    </div>
  );
}
