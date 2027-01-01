'use client';

// Supplier / vendor management for the UGT Ops Suite.
// Tracks PA system providers, printers, caterers, staging companies,
// security firms and any other service vendor used on the tour.
// Same visual conventions as the rest of the ops suite: readable headings,
// magenta/yellow/cyan, hard drop shadows.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { acknowledgedRow, confirmed, sameSupplier, supplierList } from './records-guard';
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
} from './ui';

interface Supplier {
  id: number;
  name: string;
  category: string;
  phone: string;
  email: string;
  address: string;
  default_rate: number;
  notes: string;
  last_used_at: string | null;
  created_at: string;
}

const CATEGORIES = ['PA', 'Printing', 'Catering', 'Staging', 'Security', 'Other'] as const;

const CATEGORY_COLORS: Record<string, { bg: string; color: string }> = {
  PA: { bg: '#E7EFF5', color: '#1A4F7A' },
  Printing: { bg: '#F5F0E7', color: '#7A4F1A' },
  Catering: { bg: '#E7F5EE', color: OC.green },
  Staging: { bg: '#F0E7F5', color: '#7A1A7A' },
  Security: { bg: '#FBE9E7', color: OC.red },
  Other: { bg: '#eee', color: '#555' },
};

const EMPTY = {
  id: null as number | null,
  name: '',
  category: 'Other',
  phone: '',
  email: '',
  address: '',
  defaultRate: 0,
  notes: '',
  lastUsedAt: '',
};

const fmt = (n: number) =>
  n ? 'KES ' + Math.round(n).toLocaleString('en-KE') : '—';

export default function Suppliers() {
  const [rows, setRows] = useState<Supplier[]>([]);
  const [read,setRead]=useState<'loading'|'ready'|'unavailable'>('loading');
  const readVersion=useRef(0);
  const writing=useRef(false);
  const original=useRef<Supplier|null>(null);
  const [uncertain,setUncertain]=useState(false);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [qy, setQy] = useState('');
  const [busy, setBusy] = useState(false);
  const [catFilter, setCatFilter] = useState('');
  const [toast, say] = useToast();

  const reload=useCallback(async()=>{
    const seq=++readVersion.current;setRead('loading');
    const result=supplierList(await opsGet('suppliers')) as Supplier[]|null;
    if(seq!==readVersion.current)return null;
    if(!result){setRows([]);setRead('unavailable');return null;}
    setRows(result);setRead('ready');return result;
  },[]);

  useEffect(() => {
    reload();
  }, [reload]);

  const filtered = useMemo(() => {
    let result = rows;
    if (catFilter) result = result.filter((r) => r.category === catFilter);
    if (qy.trim()) {
      const needle = qy.toLowerCase();
      result = result.filter((r) =>
        JSON.stringify(r).toLowerCase().includes(needle),
      );
    }
    return result;
  }, [rows, qy, catFilter]);

  // Group by category for the catalog view
  const byCategory = useMemo(() => {
    const map = new Map<string, Supplier[]>();
    for (const r of filtered) {
      if (!map.has(r.category)) map.set(r.category, []);
      map.get(r.category)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  const save=async()=>{
    if(!edit||read!=='ready'||writing.current||uncertain)return;
    if(!edit.name.trim()){say('Name is required');return;}
    if(!Number.isSafeInteger(edit.defaultRate)||edit.defaultRate<0){say('Use a valid whole KES reference rate');return;}
    writing.current=true;setBusy(true);
    try{
      const fresh=supplierList(await opsGet('suppliers')) as Supplier[]|null;
      if(!fresh){setRows([]);setRead('unavailable');say('Supplier records unavailable. Draft kept.');return;}
      if(edit.id&&!sameSupplier(original.current,fresh.find(s=>Number(s.id)===Number(edit.id)))){setRows(fresh);say('Supplier changed since editing. Cancel and reopen the current record; your draft has not been saved.');return;}
      const response=await opsPost('supplier.save',{id:edit.id,name:edit.name,category:edit.category,phone:edit.phone,email:edit.email,address:edit.address,defaultRate:edit.defaultRate,notes:edit.notes,lastUsedAt:edit.lastUsedAt||null});
      const row=acknowledgedRow(response,edit.id===null?undefined:Number(edit.id));
      if(!row){setUncertain(true);say('Save outcome unconfirmed. Do not repeat before checking saved records.');return;}
      const verified=await reload();
      if(!verified||!sameSupplier(row,verified.find(s=>Number(s.id)===Number(row.id)))){setUncertain(true);say('Save acknowledged but readback unavailable or changed. Review before retrying.');return;}
      say('Supplier saved and verified');setEdit(null);original.current=null;
    }finally{writing.current=false;setBusy(false);}
  };
  const startEdit=(s:Supplier)=>{
    if(read!=='ready'||writing.current||uncertain)return;
    original.current=s;
    setEdit({id:s.id,name:s.name,category:s.category,phone:s.phone,email:s.email,address:s.address,defaultRate:Number(s.default_rate),notes:s.notes,lastUsedAt:fmtDate(s.last_used_at)});
  };
  const del=async(s:Supplier)=>{
    if(read!=='ready'||writing.current||uncertain||!confirm(`Delete supplier "${s.name}"? This cannot be undone.`))return;
    writing.current=true;setBusy(true);
    try{
      const fresh=supplierList(await opsGet('suppliers')) as Supplier[]|null;
      if(!fresh){setRows([]);setRead('unavailable');say('Supplier records unavailable. Deletion paused.');return;}
      if(!sameSupplier(s,fresh.find(x=>Number(x.id)===Number(s.id)))){setRows(fresh);say('Supplier changed. Review the updated record before deleting.');return;}
      const response=await opsPost('supplier.delete',{id:s.id});
      if(!confirmed(response)){setUncertain(true);say('Deletion outcome unconfirmed. Do not repeat before verifying the records.');return;}
      const verified=await reload();
      if(!verified||verified.some(x=>Number(x.id)===Number(s.id))){setUncertain(true);say('Deletion acknowledged but readback not verified.');return;}
      say('Supplier removal verified');
    }finally{writing.current=false;setBusy(false);}
  };
  const statusPanel=<>
    {read!=='ready'&&<div role="status">{read==='loading'?'Loading supplier records…':'Supplier records unavailable. Existing records have not been removed.'}{read==='unavailable'&&<button style={btnSmall} disabled={busy} onClick={()=>void reload()}>Retry suppliers</button>}</div>}
    {uncertain&&<div role="alert">A previous supplier change could not be verified. Review saved records before making another change. <button style={btnSmall} disabled={busy} onClick={()=>void reload()}>Refresh records for review</button>{read==='ready'&&<><details><summary>Review currently recorded suppliers ({rows.length})</summary>{rows.length?rows.map(s=><p key={s.id}>{s.name} · {s.category} · {fmt(s.default_rate)} · {s.phone||'No phone'} · {s.email||'No email'} · {s.address||'No address'} · {s.notes||'No notes'} · Last used: {fmtDate(s.last_used_at)||'TBD'}</p>):<p>No suppliers recorded.</p>}</details><button style={btnSmall} disabled={busy} onClick={()=>{if(confirm('I have reviewed the recorded outcome. Clear the old draft and resume.')){setEdit(null);original.current=null;setUncertain(false);}}}>I have reviewed the previous attempt</button></>}</div>}
  </>;

  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        {statusPanel}
        <h3 style={h3}>{edit.id ? 'EDIT SUPPLIER' : 'NEW SUPPLIER'}</h3>
        <fieldset disabled={busy||uncertain||read!=='ready'} style={{border:0,padding:0,minWidth:0}}>
        <div
          style={{
            display: 'grid',
            gap: 10,
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
          }}
        >
          <div>
            <span style={label}>Supplier name *</span>
            <input
              style={inp}
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              placeholder="e.g. Sauti Sound Systems"
            />
          </div>
          <div>
            <span style={label}>Category</span>
            <select
              style={inp}
              value={edit.category}
              onChange={(e) => setEdit({ ...edit, category: e.target.value })}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <span style={label}>Phone</span>
            <input
              style={inp}
              value={edit.phone}
              onChange={(e) => setEdit({ ...edit, phone: e.target.value })}
              placeholder="07..."
            />
          </div>
          <div>
            <span style={label}>Email</span>
            <input
              style={inp}
              type="email"
              value={edit.email}
              onChange={(e) => setEdit({ ...edit, email: e.target.value })}
            />
          </div>
          <div>
            <span style={label}>Default rate (KES)</span>
            <input
              style={inp}
              type="number"
              min="0"
              value={edit.defaultRate}
              onChange={(e) =>
                setEdit({
                  ...edit,
                  defaultRate: Math.max(0, Number(e.target.value) || 0),
                })
              }
              placeholder="0"
            />
          </div>
          <div>
            <span style={label}>Last used</span>
            <input
              style={inp}
              type="date"
              value={edit.lastUsedAt}
              onChange={(e) => setEdit({ ...edit, lastUsedAt: e.target.value })}
            />
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Address</span>
          <input
            style={inp}
            value={edit.address}
            onChange={(e) => setEdit({ ...edit, address: e.target.value })}
            placeholder="Physical address or area"
          />
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Notes (services offered, contact notes, price history)</span>
          <textarea
            style={{ ...inp, minHeight: 80 }}
            value={edit.notes}
            onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button style={btnMagenta} disabled={busy||uncertain||read!=='ready'} onClick={save}>
            Save supplier
          </button>
          </div>
        </fieldset>
        {!uncertain&&<button style={{...btnDark,marginTop:8}} disabled={busy} onClick={()=>{setEdit(null);original.current=null;}}>Cancel</button>}
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Toast msg={toast} />
      {statusPanel}
      {/* Header bar */}
      <div style={card}>
        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <h3 style={{ ...h3, marginBottom: 0 }}>
            SUPPLIERS &amp; VENDORS {read==='ready'?`(${rows.length})`:'(unverified)'}
          </h3>
          <div style={{ flex: 1 }} />
          <input
            style={{ ...inp, maxWidth: 200 }}
            placeholder="Search..."
            value={qy}
            onChange={(e) => setQy(e.target.value)}
          />
          <select
            style={{ ...inp, maxWidth: 140 }}
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button style={btn} disabled={read!=='ready'||busy||uncertain} onClick={() => {original.current=null;setEdit({ ...EMPTY });}}>
            + Add supplier
          </button>
        </div>
        <div style={{ fontSize: 12, color: '#666' }}>
          Service vendors for events — PA, printing, catering, staging,
          security and more. Default rates are reference figures for budgeting;
          always confirm current quotes before committing.
        </div>
      </div>

      {/* Price catalog grouped by category */}
      {read==='ready'&&byCategory.map(([category, suppliers]) => {
        const colors = CATEGORY_COLORS[category] || CATEGORY_COLORS.Other;
        return (
          <div key={category} style={card}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginBottom: 10,
              }}
            >
              <h3
                style={{
                  ...h3,
                  marginBottom: 0,
                  fontFamily: 'inherit',
                  color: OC.magenta,
                }}
              >
                {category.toUpperCase()}
              </h3>
              <Chip
                text={`${suppliers.length} supplier${suppliers.length !== 1 ? 's' : ''}`}
                bg={colors.bg}
                color={colors.color}
              />
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr>
                    {['name', 'phone', 'email', 'default rate', 'address', 'last used', 'notes', ''].map(
                      (col) => (
                        <th key={col} style={th}>
                          {col}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id}>
                      <td style={td}>
                        <b>{s.name}</b>
                      </td>
                      <td style={td}>
                        {s.phone ? (
                          <a
                            href={`tel:${s.phone}`}
                            style={{ color: OC.magenta, fontWeight: 700 }}
                          >
                            {s.phone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={td}>
                        {s.email ? (
                          <a
                            href={`mailto:${s.email}`}
                            style={{ color: OC.magenta, fontWeight: 700 }}
                          >
                            {s.email}
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ ...td, fontWeight: 800, whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            background: s.default_rate ? '#FDF2D9' : '#eee',
                            color: s.default_rate ? OC.orange : '#999',
                            borderRadius: 100,
                            padding: '3px 10px',
                            fontSize: 12,
                          }}
                        >
                          {fmt(s.default_rate)}
                        </span>
                      </td>
                      <td style={{ ...td, fontSize: 12, color: '#666' }}>
                        {s.address || '—'}
                      </td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>
                        {s.last_used_at ? (
                          <Chip
                            text={fmtDate(s.last_used_at)}
                            bg="#E7F5EE"
                            color={OC.green}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td
                        style={{
                          ...td,
                          fontSize: 12,
                          color: '#666',
                          maxWidth: 260,
                        }}
                      >
                        {s.notes
                          ? s.notes.length > 100
                            ? s.notes.slice(0, 100) + '…'
                            : s.notes
                          : '—'}
                      </td>
                      <td style={td}>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button
                            style={btnSmall}
                            disabled={busy||uncertain}
                            onClick={() => startEdit(s)}
                          >
                            Edit
                          </button>
                          <button
                            style={{
                              ...btnSmall,
                              background: '#111',
                              color: '#fff',
                            }}
                            disabled={busy||uncertain}
                            onClick={() => del(s)}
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
        );
      })}

      {read==='ready'&&!rows.length && (
        <div
          style={{
            ...card,
            textAlign: 'center',
            color: '#666',
            fontSize: 13,
          }}
        >
          No suppliers yet. Add the PA companies, printers, caterers and other
          vendors you work with on tour.
        </div>
      )}
    </div>
  );
}
