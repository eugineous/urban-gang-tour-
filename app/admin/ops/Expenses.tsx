"use client";

// Expenses per event with budget vs actual by category. Categories are the
// budget's own line labels (plus a few generics), so variance lines up with
// the plan. Green = at or under budget, red = over.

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
  fmtKES,
  fmtDate,
  FilterableEventSelect,
  Toast,
  useToast,
  TbdBadge,
  SearchBox,
  useSearch,
} from "./ui";

const GENERIC_CATEGORIES = [
  "Sound",
  "Stage",
  "Crew transport",
  "Food and water",
  "General",
];

import {useVerifiedEventFinance,validAmount,sameId,verifiedBudget} from "./verified-event-finance";

export default function Expenses() {
  const {events,eventsPhase,reloadEvents,eventId,detail,detailPhase,load,retry,resolve,busy,uncertain,mutate,warning}=useVerifiedEventFinance("expenses");
  const [labelTxt, setLabelTxt] = useState("");
  const [category, setCategory] = useState("General");
  const [amount, setAmount] = useState(0);
  const [spentOn, setSpentOn] = useState("");
  const [qy, setQy] = useState("");
  const [toast, say] = useToast();


  const budget = useMemo(
    () => verifiedBudget(detail),
    [detail],
  );
  const expenses: any[] = detail?.expenses || [];

  // Budget reference per category: match a category to a budget cost line by
  // (case-insensitive) label. Unmatched categories compare against nothing.
  const categories = useMemo(() => {
    const budgetLabels = budget ? budget.costLines.map((l) => l.label) : [];
    return Array.from(new Set([...budgetLabels, ...GENERIC_CATEGORIES]));
  }, [budget]);

  const variance = useMemo(() => {
    const actualByCat = new Map<string, number>();
    for (const e of expenses) {
      const k = (e.category || "General").toLowerCase();
      actualByCat.set(k, (actualByCat.get(k) || 0) + Number(e.amount || 0));
    }
    const rows: Array<{ cat: string; budget: number | null; actual: number }> =
      [];
    const seen = new Set<string>();
    if (budget) {
      for (const l of budget.costLines) {
        const k = l.label.toLowerCase();
        seen.add(k);
        rows.push({
          cat: l.label,
          budget: l.tbd ? null : l.amount,
          actual: actualByCat.get(k) || 0,
        });
      }
    }
    for (const [k, v] of actualByCat.entries()) {
      if (!seen.has(k))
        rows.push({
          cat:
            expenses.find((e) => (e.category || "General").toLowerCase() === k)
              ?.category || k,
          budget: null,
          actual: v,
        });
    }
    return rows.filter((r) => r.actual > 0 || r.budget !== null);
  }, [expenses, budget]);

  const totalActual = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const shownExpenses = useSearch(expenses, qy);

  const clearDraft=()=>{setLabelTxt("");setCategory("General");setAmount(0);setSpentOn("")};
  const add = async () => {
    if (!eventId || !labelTxt.trim() || !Number.isSafeInteger(amount) || amount<=0) {
      say("A confirmed spend description and positive amount are required");return;
    }
    if(!confirm("Confirm this expense was actually incurred. The recorded expense cannot be edited or deleted."))return;
    const draft={eventId,label:labelTxt.trim(),category,amount,spentOn:spentOn||null};
    const exact=(r:any)=>sameId(r?.event_id,eventId)&&r?.label===draft.label&&r?.category===draft.category&&validAmount(r.amount)&&Number(r.amount)===amount&&typeof r.spent_on==="string"&&!!fmtDate(r.spent_on)&&(!draft.spentOn||fmtDate(r.spent_on)===draft.spentOn);
    await mutate("expense.save",draft,(d,id,before)=>sameId(d?.row?.id,d?.row?.id)&&sameId(id,eventId)&&!before.expenses.some((r:any)=>sameId(r.id,d.row.id))&&exact(d.row)?v=>v.expenses.some((r:any)=>sameId(r.id,d.row.id)&&exact(r)):null,clearDraft);
  };
  const selectEvent=(id:number|null)=>{
    if(id===eventId)return;
    if((labelTxt||amount||spentOn)&&!confirm("Discard the unsaved expense draft and change event?"))return;
    clearDraft();void load(id);
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
      <div style={card}>
        <h3 style={h3}>EVENT EXPENSES</h3>
        <p style={{fontSize:13,color:"#666"}}>These are recorded event expenses, not a bank statement or independently reconciled payments.</p>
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
                {fmtKES(totalActual)}
              </div>
              <div
                style={{
                  fontSize: 12,
                  textTransform: "uppercase",
                  color: "#666",
                  fontWeight: 700,
                }}
              >
                Recorded expenses
              </div>
            </div>
            {detail.access?.budgets===true && (
              <div style={{ ...card, textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: 'inherit',
                    fontSize: 24,
                    color: OC.magenta,
                  }}
                >
                  {budget ? fmtKES(budget.productionCost) : detail.latestBudget===null?"No budget":"Budget unavailable"}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    color: "#666",
                    fontWeight: 700,
                  }}
                >
                  Budget known production lines
                </div>
              </div>
            )}
            {detail.access?.budgets===true && (
              <div style={{ ...card, textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: 'inherit',
                    fontSize: 24,
                    color:
                      budget && totalActual > budget.productionCost
                        ? OC.red
                        : OC.green,
                  }}
                >
                  {budget && budget.tbdCount===0 ? fmtKES(budget.productionCost - totalActual) : "n/a"}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    textTransform: "uppercase",
                    color: "#666",
                    fontWeight: 700,
                  }}
                >
                  Remaining vs budget
                </div>
              </div>
            )}
          </div>

          <div style={card}>
            <h3 style={h3}>ADD EXPENSE</h3>
            <div
              style={{
                display: "grid",
                gap: 10,
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
              }}
            >
              <div>
                <span style={label}>Item *</span>
                <input
                  style={inp}
                  disabled={busy||uncertain}
                  value={labelTxt}
                  onChange={(e) => setLabelTxt(e.target.value)}
                  placeholder="e.g. 20 bags of colour powder"
                />
              </div>
              <div>
                <span style={label}>Category</span>
                <select
                  style={inp}
                  disabled={busy||uncertain}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <span style={label}>Amount (KES)</span>
                <input
                  style={inp}
                  type="number"
                  min={0}
                  disabled={busy||uncertain}
                  value={amount || ""}
                  onChange={(e) => setAmount(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <span style={label}>Spend date, blank means today</span>
                <input
                  style={inp}
                  type="date"
                  disabled={busy||uncertain}
                  value={spentOn}
                  onChange={(e) => setSpentOn(e.target.value)}
                />
              </div>
            </div>
            <button
              style={{ ...btnMagenta, marginTop: 10 }}
              disabled={busy||uncertain}
              onClick={add}
            >
              Record expense
            </button>
            <div style={{ fontSize: 12, color: "#666", marginTop: 6 }}>
              Record only a confirmed spend. Expense records are immutable after
              they enter the event ledger.
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gap: 14,
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
              alignItems: "start",
            }}
          >
            {detail.access?.budgets===true && (
              <div style={card}>
                <h3 style={h3}>BUDGET VS ACTUAL BY CATEGORY</h3>
                {!budget && (
                  <div style={{ fontSize: 13, color: "#666" }}>
                    {detail.latestBudget===null?"No saved budget was returned.":"Budget records unavailable; no comparison is asserted."}
                  </div>
                )}
                <div style={{ overflowX: "auto" }}>
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead>
                      <tr>
                        {["category", "budget", "actual", "variance"].map(
                          (c) => (
                            <th key={c} style={th}>
                              {c}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {variance.map((v) => {
                        const diff =
                          v.budget === null ? null : v.budget - v.actual;
                        return (
                          <tr key={v.cat}>
                            <td style={td}>{v.cat}</td>
                            <td style={td}>
                              {v.budget === null ? (
                                <TbdBadge />
                              ) : (
                                fmtKES(v.budget)
                              )}
                            </td>
                            <td style={td}>{fmtKES(v.actual)}</td>
                            <td
                              style={{
                                ...td,
                                fontWeight: 800,
                                color:
                                  diff === null
                                    ? "#888"
                                    : diff >= 0
                                      ? OC.green
                                      : OC.red,
                              }}
                            >
                              {diff === null
                                ? "no plan"
                                : (diff >= 0 ? "under by " : "OVER by ") +
                                  fmtKES(Math.abs(diff))}
                            </td>
                          </tr>
                        );
                      })}
                      {!variance.length && (
                        <tr>
                          <td style={td} colSpan={4}>
                            Nothing to compare yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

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
                  EXPENSE LOG ({expenses.length})
                </h3>
                <div style={{ flex: 1 }} />
                <SearchBox
                  value={qy}
                  onChange={setQy}
                  placeholder="Search expenses..."
                />
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead>
                    <tr>
                      {["date", "item", "category", "amount", ""].map((c) => (
                        <th key={c} style={th}>
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shownExpenses.map((e) => (
                      <tr key={e.id}>
                        <td style={td}>{fmtDate(e.spent_on)}</td>
                        <td style={td}>{e.label}</td>
                        <td style={td}>{e.category}</td>
                        <td style={td}>
                          <b>{fmtKES(e.amount)}</b>
                        </td>
                        <td style={{ ...td, color: "#666", fontSize: 12 }}>
                          Recorded
                        </td>
                      </tr>
                    ))}
                    {!shownExpenses.length && (
                      <tr>
                        <td style={td} colSpan={5}>
                          {expenses.length
                            ? "No expenses match your search."
                            : "No expenses recorded yet."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
      {eventsPhase==="ready"&&events.length>0&&!eventId && (
        <div style={{ ...card, fontSize: 13, color: "#666" }}>
          Pick an event to track what was actually spent against its budget.
        </div>
      )}
    </div>
  );
}
