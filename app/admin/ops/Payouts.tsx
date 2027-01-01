"use client";

// Crew payouts per event: name / phone / role / rate rows, mark paid with a
// date stamp, running totals compared against the crew line of the latest
// budget (recomputed live), CSV export for records.

import { useMemo, useState } from "react";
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
  Chip,
  fmtKES,
  fmtDate,
  FilterableEventSelect,
  Toast,
  useToast,
  downloadCSV,
  SearchBox,
  useSearch,
} from "./ui";

import {useVerifiedEventFinance,validAmount,sameId,verifiedBudget} from "./verified-event-finance";

async function payoutOperation(kind:string,payload:any){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([kind,payload])))),n=>n.toString(16).padStart(2,"0")).join("");
  const key="ugt:payout:operation:"+hash;
  let requestId=sessionStorage.getItem(key);
  if(!requestId){requestId=crypto.randomUUID();sessionStorage.setItem(key,requestId);}
  return {data:{...payload,requestId},requestId,done:()=>{try{sessionStorage.removeItem(key)}catch{/* safe replay marker remains */}}};
}
const payoutSnapshot=(p:any)=>({id:Number(p.id),event_id:Number(p.event_id),person:p.person,phone:p.phone,role:p.role,amount:Number(p.amount),paid:p.paid,paid_on:p.paid_on??null});
const versionedPayout=(d:any,requestId:string)=>d?.payoutOperationVersion===1&&d.requestId===requestId&&typeof d.replayed==="boolean";
export default function Payouts() {
  const {events,eventsPhase,reloadEvents,eventId,detail,detailPhase,load,retry,resolve,busy,uncertain,mutate,warning}=useVerifiedEventFinance("payouts");
  const [person, setPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("");
  const [amount, setAmount] = useState(0);
  const [qy, setQy] = useState("");
  const [toast, say] = useToast();


  const payouts: any[] = detail?.payouts || [];
  const totals = useMemo(() => {
    const planned = payouts.reduce((s, p) => s + Number(p.amount || 0), 0);
    const paid = payouts
      .filter((p) => p.paid)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const budget = verifiedBudget(detail);
    return { planned, paid, budgetCrew: budget ? budget.crewPay : null };
  }, [payouts, detail]);
  const shownPayouts = useSearch(payouts, qy);

  const clearDraft=()=>{setPerson("");setPhone("");setRole("");setAmount(0)};
  const add = async () => {
    if (!eventId || !person.trim() || !Number.isSafeInteger(amount) || amount<=0) {
      say("A name and positive rate are required"); return;
    }
    const draft={eventId,person:person.trim(),phone:phone.trim(),role:role.trim(),amount};
    const exact=(p:any)=>sameId(p?.event_id,eventId)&&p?.person===draft.person&&String(p.phone||"")===draft.phone&&String(p.role||"")===draft.role&&validAmount(p.amount)&&Number(p.amount)===amount&&p.paid===false;
    try{
      const op=await payoutOperation("payout.save",draft);
      await mutate("payout.save",op.data,(d,id,before)=>versionedPayout(d,op.requestId)&&sameId(d?.id,d?.row?.id)&&sameId(id,eventId)&&(d.replayed||!before.payouts.some((r:any)=>sameId(r.id,d.row.id)))&&exact(d.row)?(v)=>v.payouts.some((p:any)=>sameId(p.id,d.row.id)&&exact(p)):null,()=>{op.done();clearDraft()});
    }catch{say("Unable to retain a safe payout operation key. No new submission attempted; review records before continuing.");}
  };
  const selectEvent=(id:number|null)=>{
    if(id===eventId)return;
    if((person||phone||role||amount)&&!confirm("Discard the unsaved payout draft and change event?"))return;
    clearDraft();void load(id);
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
      <div style={card}>
        <h3 style={h3}>CREW PAYOUTS</h3>
        <p style={{fontSize:13,color:"#666"}}>These are event payout records. Recorded payment evidence is an operator assertion, not verification of bank or M-Pesa settlement. Historical paid records may have no evidence reference. Recording does not send money. Check the Finance ledger for reconciled evidence.</p>
        {eventsPhase==="loading"&&<p role="status">Loading event list…</p>}
        {eventsPhase==="failed"&&<div role="alert">Event list unavailable. No financial totals or write controls are shown.<button style={btnSmall} onClick={reloadEvents}>Retry event list</button></div>}
        {eventsPhase==="ready"&&(!events.length?<div>No events found in the returned list.<button style={btnSmall} onClick={reloadEvents}>Reload event list</button></div>:busy||uncertain?<p>Event selection locked while the write outcome is checked.</p>:<FilterableEventSelect events={events} value={eventId} onChange={selectEvent} allowNone/>)}
        {eventId!==null&&eventsPhase==="ready"&&detailPhase==="loading"&&<p role="status">Loading event records…</p>}
        {eventId!==null&&eventsPhase==="ready"&&detailPhase==="failed"&&<div role="alert">Event records unavailable. Totals and mutations cannot be verified.<button style={btnSmall} disabled={busy} onClick={retry}>Retry event records</button></div>}
        {warning&&<p role="alert">{warning}</p>}
        {uncertain&&<div role="alert">Write outcome unconfirmed. Do not retry or record another entry until the saved records have been checked.
           {detailPhase==="ready"&&<><button style={btnSmall} disabled={busy} onClick={retry}>Retry event records</button><button style={btnSmall} disabled={busy} onClick={resolve}>Resolve unconfirmed attempt</button></>}
        </div>}
      </div>

      {eventsPhase==="ready"&&detailPhase==="ready"&&detail && (
        <>
          <div
            style={{
              display: "grid",
              gap: 14,
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))",
            }}
          >
            <div style={{ ...card, textAlign: "center" }}>
              <div style={{ fontFamily: 'inherit', fontSize: 24 }}>
                {fmtKES(totals.planned)}
              </div>
              <div
                style={{
                  fontSize: 12,
                  textTransform: "uppercase",
                  color: "#666",
                  fontWeight: 700,
                }}
              >
                Planned payouts
              </div>
            </div>
            <div style={{ ...card, textAlign: "center" }}>
              <div
                style={{ fontFamily: 'inherit', fontSize: 24, color: OC.green }}
              >
                {fmtKES(totals.paid)}
              </div>
              <div
                style={{
                  fontSize: 12,
                  textTransform: "uppercase",
                  color: "#666",
                  fontWeight: 700,
                }}
              >
                Recorded as paid
              </div>
            </div>
            {detail.access?.budgets===true && (
              <div style={{ ...card, textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: 'inherit',
                    fontSize: 24,
                    color:
                      totals.budgetCrew !== null &&
                      totals.planned > totals.budgetCrew
                        ? OC.red
                        : OC.magenta,
                  }}
                >
                  {totals.budgetCrew === null
                    ? (detail.latestBudget===null?"No budget":"Budget unavailable")
                    : fmtKES(totals.budgetCrew)}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    color: "#666",
                    fontWeight: 700,
                  }}
                >
                  Budget crew line
                </div>
                {totals.budgetCrew !== null &&
                  totals.planned > totals.budgetCrew && (
                    <div
                      style={{
                        fontSize: 11,
                        color: OC.red,
                        fontWeight: 700,
                        marginTop: 4,
                      }}
                    >
                      Planned exceeds budget by{" "}
                      {fmtKES(totals.planned - totals.budgetCrew)}
                    </div>
                  )}
              </div>
            )}
          </div>

          <div style={card}>
            <h3 style={h3}>ADD CREW MEMBER</h3>
            <div
              style={{
                display: "grid",
                gap: 10,
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))",
              }}
            >
              <div>
                <span style={label}>Name *</span>
                <input
                  style={inp}
                  aria-label="Crew member name"
                  disabled={busy||uncertain}
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                />
              </div>
              <div>
                <span style={label}>Phone</span>
                <input
                  style={inp}
                  disabled={busy||uncertain}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <span style={label}>Role</span>
                <input
                  style={inp}
                  disabled={busy||uncertain}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="MC / dancer / logistics"
                />
              </div>
              <div>
                <span style={label}>Rate (KES)</span>
                <input
                  style={inp}
                  type="number"
                  min={0}
                  disabled={busy||uncertain}
                  value={amount || ""}
                  onChange={(e) => setAmount(Number(e.target.value) || 0)}
                />
              </div>
            </div>
            <button
              style={{ ...btnMagenta, marginTop: 10 }}
              disabled={busy||uncertain}
              onClick={add}
            >
              Add to payout list
            </button>
          </div>

          <div style={card}>
            <div
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                marginBottom: 10,
                flexWrap: "wrap",
              }}
            >
              <h3 style={{ ...h3, marginBottom: 0 }}>
                PAYOUT LIST ({payouts.length})
              </h3>
              <div style={{ flex: 1 }} />
              <SearchBox
                value={qy}
                onChange={setQy}
                placeholder="Search crew..."
              />
              <button
                style={btnSmall}
                onClick={() =>
                  downloadCSV(
                    `crew-payouts-event-${eventId}.csv`,
                    payouts.map((p) => ({
                      person: p.person,
                      phone: p.phone,
                      role: p.role,
                      amount: p.amount,
                      status: p.paid ? "paid" : "pending",
                      paid_on: fmtDate(p.paid_on),
                    })),
                    ["person", "phone", "role", "amount", "status", "paid_on"],
                  )
                }
              >
                Export CSV
              </button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    {["name", "phone", "role", "rate", "status", ""].map(
                      (c) => (
                        <th key={c} style={th}>
                          {c}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shownPayouts.map((p) => (
                    <tr key={p.id}>
                      <td style={td}>
                        <b>{p.person}</b>
                      </td>
                      <td style={td}>
                        {p.phone || ""}
                      </td>
                      <td style={td}>{p.role}</td>
                      <td style={td}>
                        <b>{fmtKES(p.amount)}</b>
                      </td>
                      <td style={td}>
                        {p.paid ? (
                          <Chip
                            text={"recorded paid " + (fmtDate(p.paid_on)||"(date unavailable)")}
                            bg="#E7F5EE"
                            color={OC.green}
                          />
                        ) : (
                          <Chip text="pending" bg="#FDF2D9" color={OC.orange} />
                        )}
                      </td>
                      <td style={td}>
                        <div
                          style={{ display: "flex", gap: 5, flexWrap: "wrap" }}
                        >
                          {p.paid ? (
                            <span style={{ ...btnSmall, color: "#666" }}>
                              Paid record locked
                            </span>
                          ) : <button
                            style={{
                              ...btnSmall,
                              background: OC.green,
                              color: "#fff",
                            }}
                            disabled={busy||uncertain}
                            onClick={async () => {
                              if (!confirm("Record evidence of an already completed payout? This does not send money or verify provider settlement.")) return;
                              const method=prompt("Actual payout method: mpesa, bank, cash, cheque or other")?.trim().toLowerCase();
                              if(!method||!["mpesa","bank","cash","cheque","other"].includes(method)){say("Actual payment method required");return;}
                              const reference=prompt("Enter the actual transaction or signed cash receipt reference. Never invent one.")?.trim();
                              if(!reference){say("Genuine reference required");return;}
                              const paidOn=prompt("Actual payment date (YYYY-MM-DD)")?.trim();
                              if(!paidOn||!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)){say("Actual payment date required");return;}
                              const unchanged=(v:any)=>v.payouts.some((r:any)=>sameId(r.id,p.id)&&sameId(r.event_id,eventId)&&r.paid===false&&r.person===p.person&&Number(r.amount)===Number(p.amount)&&r.role===p.role&&r.phone===p.phone&&r.paid_on===null);
                              const exact=(r:any)=>sameId(r?.id,p.id)&&sameId(r?.event_id,eventId)&&r.paid===true&&validAmount(r.amount)&&Number(r.amount)===Number(p.amount)&&r.person===p.person&&r.role===p.role&&r.phone===p.phone&&typeof r.paid_on==="string"&&!!fmtDate(r.paid_on);
                              try{
                                const op=await payoutOperation("payout.togglePaid",{id:Number(p.id),eventId,expected:payoutSnapshot(p),method,reference,paidOn});
                                await mutate("payout.togglePaid",op.data,d=>versionedPayout(d,op.requestId)&&sameId(d.id,p.id)&&exact(d?.row)&&String(d.row.paid_on).slice(0,10)===paidOn?v=>v.payouts.some((r:any)=>exact(r)&&String(r.paid_on).slice(0,10)===paidOn):null,op.done,unchanged);
                              }catch{say("Unable to retain a safe payout operation key. Review records before continuing.");}
                            }}
                          >
                            Record payout evidence
                          </button>
                          }
                          {!p.paid && <button
                            style={{
                              ...btnSmall,
                              background: "#111",
                              color: "#fff",
                            }}
                            disabled={busy||uncertain}
                            onClick={async () => {
                              if(!confirm(`Remove ${p.person} from the pending payout list?`))return;
                              const unchanged=(v:any)=>v.payouts.some((r:any)=>sameId(r.id,p.id)&&sameId(r.event_id,eventId)&&r.paid===false&&r.person===p.person&&Number(r.amount)===Number(p.amount)&&r.role===p.role&&r.phone===p.phone&&r.paid_on===null);
                              try{
                                const op=await payoutOperation("payout.delete",{id:Number(p.id),eventId,expected:payoutSnapshot(p)});
                                await mutate("payout.delete",op.data,d=>versionedPayout(d,op.requestId)&&sameId(d.id,p.id)&&d.row===null?v=>!v.payouts.some((r:any)=>sameId(r.id,p.id)):null,op.done,unchanged);
                              }catch{say("Unable to retain a safe payout operation key. Review records before continuing.");}
                            }}
                          >
                            Del
                          </button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!shownPayouts.length && (
                    <tr>
                      <td style={td} colSpan={6}>
                        {payouts.length
                          ? "No crew match your search."
                          : "No crew rows yet for this event."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      {eventsPhase==="ready"&&events.length>0&&!eventId && (
        <div style={{ ...card, fontSize: 13, color: "#666" }}>
          Pick an event to manage its crew payout list.
        </div>
      )}
    </div>
  );
}
