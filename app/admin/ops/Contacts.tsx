"use client";

// Role-scoped school, talent, partner and media contacts: CRUD, wa.me quick
// chat and follow-up dates. Contacts are grouped by organisation; follow-ups due today or earlier float
// to the top so nothing slips.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {ContactEmail} from '../ContactActions';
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
  fmtDate,
  opsGet,
  opsPost,
  Toast,
  useToast,
} from "./ui";

interface Contact {
  id: number;
  name: string;
  org: string;
  role: string;
  phone: string;
  email: string;
  notes: string;
  next_followup: string | null;
  last_contacted_at: string | null;
  status: string;
  contact_type: string;
}

const CONTACT_TYPE_LABEL: Record<string, string> = {
  school: "School",
  talent: "Talent",
  partner: "Partner",
  media: "Media",
};
const EMPTY = {
  id: null as number | null,
  name: "",
  org: "",
  role: "",
  phone: "",
  email: "",
  notes: "",
  nextFollowup: "",
  status: "lead",
  contactType: "school",
};

function normalizeContact(row:any):Contact|null{
 if(!row||!Number.isSafeInteger(row.id)||row.id<1||typeof row.name!=="string"||!Object.hasOwn(CONTACT_TYPE_LABEL,row.contact_type)||!["lead","active","partner","dormant"].includes(row.status))return null;
 if(["org","role","phone","email","notes"].some(key=>row[key]!==null&&typeof row[key]!=="string"))return null;
 if(["next_followup","last_contacted_at"].some(key=>row[key]!==null&&(typeof row[key]!=="string"||!/^\d{4}-\d{2}-\d{2}/.test(row[key]))))return null;
 return {id:row.id,name:row.name,org:row.org??"",role:row.role??"",phone:row.phone??"",email:row.email??"",notes:row.notes??"",next_followup:row.next_followup,last_contacted_at:row.last_contacted_at,status:row.status,contact_type:row.contact_type};
}
export default function Contacts() {
  const [rows, setRows] = useState<Contact[]>([]);
  const [allowedTypes, setAllowedTypes] = useState<string[]>([]);
  const [readState,setReadState]=useState<"loading"|"ready"|"unavailable">("loading");
  const [uncertain,setUncertain]=useState(false);
  const pending=useRef(false),generation=useRef(0);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [qy, setQy] = useState("");
  const [busy, setBusy] = useState(false);
  const [logging, setLogging] = useState<Contact | null>(null);
  const [nextFollowup, setNextFollowup] = useState("");
  const [toast, say] = useToast();

  const reload=useCallback(async()=>{
    if(pending.current)return;
    const current=++generation.current;setReadState("loading");
    const {status,data}=await opsGet("contacts");
    if(current!==generation.current)return;
    const types=data.allowedTypes;
    const normalized=Array.isArray(data.rows)?data.rows.map(normalizeContact):null;
    if(status!==200||data.ok!==true||!Array.isArray(types)||!types.length||types.some((type:unknown)=>typeof type!=="string"||!Object.hasOwn(CONTACT_TYPE_LABEL,type))||!normalized||normalized.some((row:Contact|null)=>!row||!types.includes(row.contact_type))){
      setReadState("unavailable");setAllowedTypes([]);return;
    }
    setRows(normalized as Contact[]);setAllowedTypes(types);setReadState("ready");
  },[]);
  useEffect(() => {
    reload();
  }, [reload]);

  const today = new Date().toISOString().slice(0, 10);
  const due = useMemo(
    () =>
      rows.filter((r) => r.next_followup && fmtDate(r.next_followup) <= today),
    [rows, today],
  );
  const relationshipNeedsPlan = useMemo(
    () => rows.filter((r) => ["active", "partner"].includes(r.status) && !r.next_followup),
    [rows],
  );

  const followupLabel = (c: Contact) => {
    const date = fmtDate(c.next_followup);
    if (!date) return "No follow-up planned";
    if (date < today) return `Overdue since ${date}`;
    return date === today ? "Due today" : `Next ${date}`;
  };

  const openFollowup = (c: Contact) => {
    if(readState!=="ready"||pending.current)return;
    setUncertain(false);setLogging(c);
    setNextFollowup("");
  };

  const completeFollowup = async () => {
    if(!logging||uncertain||readState!=="ready"||pending.current||!allowedTypes.includes(logging.contact_type))return;
    pending.current=true;setBusy(true);
    const { data } = await opsPost("contact.followup.complete", {
      id: logging.id,
      nextFollowup,
    });
    pending.current=false;setBusy(false);
    const saved=normalizeContact(data.row);
    if(data.error||data.ok!==true||!saved||saved.id!==logging.id||saved.contact_type!==logging.contact_type||!saved.last_contacted_at||fmtDate(saved.next_followup)!==nextFollowup){setUncertain(true);setReadState("unavailable");say("Follow-up not confirmed. Refresh and review the record before another action.");return;}
    say("Follow-up logged");setLogging(null);void reload();
  };

  const groups = useMemo(() => {
    const filtered = rows.filter(
      (r) => !qy || JSON.stringify(r).toLowerCase().includes(qy.toLowerCase()),
    );
    const map = new Map<string, Contact[]>();
    for (const r of filtered) {
      const k = r.org || "No organisation";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows, qy]);

  const save = async () => {
    if(!edit||readState!=="ready"||pending.current||uncertain||!allowedTypes.includes(edit.contactType))return;
    if (!edit.name.trim()) {
      say("Name is required");
      return;
    }
    pending.current=true;setBusy(true);
    const {status,data}=await opsPost("contact.save",edit);
    pending.current=false;setBusy(false);
    const saved=normalizeContact(data.row);
    if(status!==200||data.ok!==true||!saved||(edit.id!==null&&saved.id!==edit.id)||saved.contact_type!==edit.contactType||saved.status!==edit.status||saved.name!==edit.name.slice(0,200)||saved.org!==edit.org.slice(0,200)||saved.role!==edit.role.slice(0,100)||saved.phone!==edit.phone.slice(0,40)||saved.email!==edit.email.slice(0,200)||saved.notes!==edit.notes.slice(0,2000)||fmtDate(saved.next_followup)!==edit.nextFollowup){setUncertain(true);setReadState("unavailable");say("Contact save not confirmed. Refresh and review the saved record. Do not retry an uncertain creation.");return;}
    say("Saved");setEdit(null);void reload();
  };

  const startEdit = (c: Contact) => {
    if(readState!=="ready"||pending.current||!allowedTypes.includes(c.contact_type))return;
    setUncertain(false);setEdit({
      id: c.id,
      name: c.name,
      org: c.org,
      role: c.role,
      phone: c.phone,
      email: c.email,
      notes: c.notes,
      nextFollowup: fmtDate(c.next_followup),
      status: c.status,
      contactType: c.contact_type || "school",
    });
  };

  if(readState!=="ready")return <div style={card}><Toast msg={toast}/><h3 style={h3}>CONTACTS</h3><p role="status">{readState==="loading"?"Loading saved contacts…":"Contact records unavailable. No totals, scope or edits are assumed."}</p>{(edit||logging)&&<p>Your draft is retained. Refresh and review the saved record before another action.</p>}<button style={btn} disabled={busy||readState==="loading"} onClick={()=>void reload()}>Retry contacts</button></div>;
  if ((edit&&!allowedTypes.includes(edit.contactType))||(logging&&!allowedTypes.includes(logging.contact_type)))return <div style={card}><p role="alert">The selected contact is no longer in your verified scope.</p><button style={btn} onClick={()=>{setEdit(null);setLogging(null);setUncertain(false)}}>Close restricted record</button></div>;
  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        <h3 style={h3}>{edit.id ? "EDIT CONTACT" : "NEW CONTACT"}</h3>
        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
          }}
        >
          <div>
            <span style={label}>Name *</span>
            <input
              style={inp}
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
            />
          </div>
          <div>
            <span style={label}>School / org</span>
            <input
              style={inp}
              value={edit.org}
              onChange={(e) => setEdit({ ...edit, org: e.target.value })}
            />
          </div>
          <div>
            <span style={label}>Relationship type</span>
            <select
              style={inp}
              value={edit.contactType}
              onChange={(e) =>
                setEdit({ ...edit, contactType: e.target.value })
              }
            >
              {allowedTypes.map((type) => (
                <option key={type} value={type}>
                  {CONTACT_TYPE_LABEL[type] || type}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span style={label}>Role (e.g. deputy principal)</span>
            <input
              style={inp}
              value={edit.role}
              onChange={(e) => setEdit({ ...edit, role: e.target.value })}
            />
          </div>
          <div>
            <span style={label}>Phone</span>
            <input
              style={inp}
              value={edit.phone}
              onChange={(e) => setEdit({ ...edit, phone: e.target.value })}
              placeholder="07... or 2547..."
            />
          </div>
          <div>
            <span style={label}>Email</span>
            <input
              style={inp}
              value={edit.email}
              onChange={(e) => setEdit({ ...edit, email: e.target.value })}
            />
          </div>
          <div>
            <span style={label}>Status</span>
            <select
              style={inp}
              value={edit.status}
              onChange={(e) => setEdit({ ...edit, status: e.target.value })}
            >
              {["lead", "active", "partner", "dormant"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <span style={label}>Next follow-up</span>
            <input
              style={inp}
              type="date"
              value={edit.nextFollowup}
              onChange={(e) =>
                setEdit({ ...edit, nextFollowup: e.target.value })
              }
            />
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Notes (follow-up note, history)</span>
          <textarea
            style={{ ...inp, minHeight: 80 }}
            value={edit.notes}
            onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {uncertain&&<p role="alert">Save not confirmed. Cancel this draft and inspect the refreshed contacts before making another change.</p>}
          <button style={btnMagenta} disabled={busy||uncertain||!allowedTypes.includes(edit.contactType)} onClick={save}>
            Save contact
          </button>
          <button style={btnDark} disabled={busy} onClick={() => {setEdit(null);setUncertain(false);}}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
      {relationshipNeedsPlan.length > 0 && (
        <div style={{ ...card, borderColor: OC.magenta, boxShadow: `5px 5px 0 ${OC.magenta}` }}>
          <h3 style={h3}>RELATIONSHIP FOLLOW-UP PLAN ({relationshipNeedsPlan.length})</h3>
          <div style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>
            Active relationships without a next follow-up date. Add a plan deliberately, rather than assuming a message was sent.
          </div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {relationshipNeedsPlan.slice(0, 12).map((c) => (
              <button key={c.id} style={btnSmall} onClick={() => startEdit(c)}>
                Plan: {c.org || c.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {due.length > 0 && (
        <div
          style={{
            ...card,
            borderColor: OC.orange,
            boxShadow: `5px 5px 0 ${OC.orange}`,
          }}
        >
          <h3 style={h3}>FOLLOW-UPS DUE ({due.length})</h3>
          {due.map((c) => (
            <div
              key={c.id}
              style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                flexWrap: "wrap",
                padding: "6px 0",
                borderBottom: "1px solid #eee",
                fontSize: 13,
              }}
            >
              <Chip
                text={followupLabel(c)}
                bg="#FDF2D9"
                color={OC.orange}
              />
              <b>{c.name}</b>
              <span style={{ color: "#666" }}>{c.org}</span>
              <div style={{ flex: 1 }} />
              <button style={btnSmall} onClick={() => startEdit(c)}>
                Open
              </button>
              <button style={{ ...btnSmall, background: OC.magenta, color: "#fff" }} onClick={() => openFollowup(c)}>
                Log follow-up
              </button>
            </div>
          ))}
        </div>
      )}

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
          <h3 style={{ ...h3, marginBottom: 0 }}>CONTACTS ({rows.length} loaded)</h3>
          <button style={btnSmall} disabled={busy} onClick={()=>void reload()}>Refresh contacts</button>
          <div style={{ flex: 1 }} />
          <input
            style={{ ...inp, maxWidth: 220 }}
            placeholder="Search..."
            value={qy}
            onChange={(e) => setQy(e.target.value)}
          />
          <button
            style={btn}
            disabled={busy||!allowedTypes.length}
            onClick={() => {setUncertain(false);setEdit({ ...EMPTY, contactType: allowedTypes[0] });}}
          >
            + New contact
          </button>
        </div>
        {groups.map(([org, list]) => (
          <div key={org} style={{ marginBottom: 12 }}>
            <div
              style={{
                fontFamily: 'inherit',
                fontSize: 14,
                color: OC.magenta,
                borderBottom: "2px solid #111",
                paddingBottom: 4,
                marginBottom: 4,
              }}
            >
              {org.toUpperCase()}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    {[
                      "name",
                      "role",
                      "phone",
                      "email",
                      "follow-up",
                      "status",
                      "",
                    ].map((c) => (
                      <th key={c} style={th}>
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id}>
                      <td style={td}>
                        <b>{c.name}</b>
                        {c.notes ? (
                          <div
                            style={{
                              fontSize: 11,
                              color: "#888",
                              maxWidth: 260,
                            }}
                          >
                            {c.notes.slice(0, 120)}
                          </div>
                        ) : null}
                      </td>
                      <td style={td}>
                        <Chip
                          text={
                            CONTACT_TYPE_LABEL[c.contact_type] || c.contact_type
                          }
                          bg="#EFE7EC"
                          color={OC.magenta}
                        />
                        <div style={{ marginTop: 4 }}>{c.role}</div>
                      </td>
                      <td style={td}>
                        {c.phone ? (
                          <span>{c.phone}</span>
                        ) : (
                          ""
                        )}
                      </td>
                      <td style={td}>
                        {c.email ? (
                          <ContactEmail value={c.email}/>
                        ) : (
                          ""
                        )}
                      </td>
                      <td style={td}>
                        {c.next_followup ? (
                          <Chip
                            text={followupLabel(c)}
                            bg={
                              fmtDate(c.next_followup) <= today
                                ? "#FDF2D9"
                                : "#eee"
                            }
                            color={
                              fmtDate(c.next_followup) <= today
                                ? OC.orange
                                : "#555"
                            }
                          />
                        ) : (
                          ""
                        )}
                      </td>
                      <td style={td}>
                        <Chip text={c.status} />
                        {c.last_contacted_at ? <div style={{ fontSize: 11, color: "#666", marginTop: 4 }}>Last logged {fmtDate(c.last_contacted_at)}</div> : null}
                      </td>
                      <td style={td}>
                        <div style={{ display: "flex", gap: 5 }}>
                          <button style={{ ...btnSmall, background: OC.magenta, color: "#fff" }} onClick={() => openFollowup(c)}>
                            Log
                          </button>
                          <button style={btnSmall} onClick={() => startEdit(c)}>
                            Edit
                          </button>
                          <button
                            style={{
                              ...btnSmall,
                              background: "#111",
                              color: "#fff",
                            }}
                            onClick={async () => {
                              if (busy||pending.current||readState!=="ready"||!allowedTypes.includes(c.contact_type)||!confirm(`Delete contact ${c.name}?`)) return;
                              pending.current=true;setBusy(true);
                              const { status,data } = await opsPost("contact.delete", {
                                id: c.id,
                              });
                              pending.current=false;setBusy(false);
                              if(status!==200||data.ok!==true){setReadState("unavailable");say("Deletion not confirmed. Refresh and review.");}else{say("Deletion acknowledged. Refreshing contacts.");void reload();}
                            }}
                          >
                            Del
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {!rows.length && (
          <div style={{ fontSize: 13, color: "#666" }}>
            No contacts yet. Add the school heads, deputies and partners you
            deal with.
          </div>
        )}
      </div>
      {logging && (
        <div style={{ position: "fixed", inset: 0, zIndex: 70, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(0,0,0,.5)" }}>
          <div style={{ ...card, width: "100%", maxWidth: 430 }}>
            <h3 style={h3}>LOG FOLLOW-UP</h3>
            <div style={{ fontSize: 13, marginBottom: 10 }}>
              {logging.name}{logging.org ? `, ${logging.org}` : ""}
            </div>
            <div style={{ fontSize: 12, color: "#666", marginBottom: 12 }}>
              This records today as a completed relationship touchpoint. It does not send WhatsApp or email, and it stores no message content.
            </div>
            <label style={label}>Next follow-up, optional</label>
            <input style={inp} type="date" min={today} value={nextFollowup} onChange={(e) => setNextFollowup(e.target.value)} />
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              {uncertain&&<p role="alert">Logging not confirmed. Close and review the saved contact before another action.</p>}
              <button style={btnMagenta} disabled={busy||uncertain} onClick={completeFollowup}>Log today</button>
              <button style={btnDark} disabled={busy} disabled={busy} onClick={() => {setLogging(null);setUncertain(false);}}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
