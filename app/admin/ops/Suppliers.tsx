'use client';

// Supplier / vendor management for the UGT Ops Suite.
// Tracks PA system providers, printers, caterers, staging companies,
// security firms and any other service vendor used on the tour.
// Same visual conventions as the rest of the ops suite: readable headings,
// magenta/yellow/cyan, hard drop shadows.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sameSupplier, supplierList, supplierAcknowledgement, supplierDraftDigest, exactSupplierDraft, validSupplierOperation, validSupplierDraft, supplierTerminalRefusal, supplierStorageKey, type SupplierOperation } from './supplier-record-client';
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
  phone: string|null;
  email: string|null;
  address: string|null;
  default_rate: number;
  notes: string|null;
  last_used_at: string | null;
  created_at: string;
  revision: string;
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
  const mounted=useRef(true);
  const original=useRef<Supplier|null>(null);
  const [uncertain,setUncertain]=useState(false);
  const [operation,setOperation]=useState<SupplierOperation|null>(null);
  const operationRef=useRef<SupplierOperation|null>(null);
  const storageReady=useRef(false);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [qy, setQy] = useState('');
  const [busy, setBusy] = useState(false);
  const [catFilter, setCatFilter] = useState('');
  const [toast, say] = useToast();

  const reload=useCallback(async()=>{
    if(!mounted.current)return null;
    const seq=++readVersion.current;setRead('loading');
    const result=supplierList(await opsGet('suppliers')) as Supplier[]|null;
    if(!mounted.current||seq!==readVersion.current)return null;
    if(!result){setRows([]);setRead('unavailable');return null;}
    setRows(result);setRead('ready');return result;
  },[]);

  useEffect(() => {
    mounted.current=true;
    try{
      const saved=sessionStorage.getItem(supplierStorageKey);
      if(saved!==null){const parsed=JSON.parse(saved);if(!validSupplierOperation(parsed))throw Error('invalid pending operation');operationRef.current=parsed;setOperation(parsed);setUncertain(true);}
      storageReady.current=true;
    }catch{storageReady.current=false;setUncertain(true);}
    reload();
    return()=>{mounted.current=false;readVersion.current++;};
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

  const keep=(pending:SupplierOperation)=>{
    if(!mounted.current||!storageReady.current)return false;
    try{const marker=JSON.stringify(pending);sessionStorage.setItem(supplierStorageKey,marker);if(sessionStorage.getItem(supplierStorageKey)!==marker)return false;}
    catch{return false;}
    operationRef.current=pending;setOperation(pending);setUncertain(true);return true;
  };
  const clearOperation=()=>{
    if(!mounted.current||!operationRef.current)return false;
    try{const current=sessionStorage.getItem(supplierStorageKey);if(current!==JSON.stringify(operationRef.current))throw Error('marker changed');sessionStorage.removeItem(supplierStorageKey);if(sessionStorage.getItem(supplierStorageKey)!==null)throw Error('pending');}
    catch{say('The review marker could not be cleared. Retain it.');return false;}
    operationRef.current=null;setOperation(null);setUncertain(false);return true;
  };
  const verifyAndClear=async(row:Supplier)=>{
    const verified=await reload();
    if(!mounted.current)return false;
    if(!verified||!sameSupplier(row,verified.find(s=>s.id===row.id))){say('Save acknowledged but independent readback unavailable or changed. Retain this operation.');return false;}
    if(!clearOperation())return false;
    setEdit(null);original.current=null;say('Supplier saved and verified');return true;
  };
  const verifyRefusal=async()=>{
    // Backend has a terminal, audit-backed refusal for this exact UUID/digest.
    // Retain unsaved draft, but require cancel/reopen against fresh revision.
    const verified=await reload();if(!mounted.current)return;
    if(!verified){say('Refusal recorded but current supplier list unavailable. Retain the marker.');return;}
    if(clearOperation())say('Verified stale-change refusal. No supplier was modified by this operation. Draft kept; cancel and reopen the current record.');
  };
  const draftFor=(row:Supplier)=>({id:row.id,name:row.name,category:row.category,phone:row.phone??'',email:row.email??'',address:row.address??'',defaultRate:Number(row.default_rate),notes:row.notes??'',lastUsedAt:fmtDate(row.last_used_at)});
  const save=async()=>{
    const pending=operationRef.current;
    if(!edit||read!=='ready'||writing.current||uncertain&&!pending)return;
    if(!edit.name.trim()){say('Name is required');return;}
    if(!CATEGORIES.includes(edit.category as typeof CATEGORIES[number])||!Number.isSafeInteger(edit.defaultRate)||edit.defaultRate<0||edit.defaultRate>2147483647){say('Choose a valid category and whole KES reference rate');return;}
    if(pending&&!confirm('Retry only the exact same supplier operation?'))return;
    writing.current=true;setBusy(true);
    try{
      if(!pending){
        const fresh=supplierList(await opsGet('suppliers')) as Supplier[]|null;
        if(!mounted.current)return;
        if(!fresh){setRows([]);setRead('unavailable');say('Supplier records unavailable. Draft kept.');return;}
        if(edit.id&&!sameSupplier(original.current,fresh.find(s=>s.id===edit.id))){setRows(fresh);say('Supplier changed since editing. Cancel and reopen the current record; your draft has not been saved.');return;}
      }
      const operationId=pending?.operationId??crypto.randomUUID(),expectedRevision=pending?pending.expectedRevision:original.current?.revision??null;
      const payload={operationId,id:edit.id,expectedRevision,name:edit.name.trim(),category:edit.category,phone:edit.phone,email:edit.email,address:edit.address,defaultRate:edit.defaultRate,notes:edit.notes,lastUsedAt:edit.lastUsedAt||null};
      if(!validSupplierDraft(payload)){say('Use valid supplier fields, bounded text, rate and calendar date. No request sent.');return;}
      const digest=await supplierDraftDigest(payload);
      if(!mounted.current)return;
      if(pending&&(pending.id!==edit.id||pending.digest!==digest)){say('Draft differs from the pending operation. Re-enter the exact original fields or check the recorded outcome. No request sent.');return;}
      const marker={operationId,digest,id:edit.id,expectedRevision};
      if(!validSupplierOperation(marker)||!keep(marker)){say('Cannot safely persist this operation. No save request sent.');return;}
      const response=await opsPost('supplier.save',payload);
      if(!mounted.current)return;
      if(supplierTerminalRefusal(response,marker)){await verifyRefusal();return;}
      const row=supplierAcknowledgement(response,marker);
      if(!row||!exactSupplierDraft(row,payload)){
        say(response.status===409?'Supplier changed or operation needs reconciliation. Keep the draft and check the pending operation.':'Save outcome unconfirmed. Retain this same operation and check the recorded outcome.');return;
      }
      await verifyAndClear(row);
    }catch{say(operationRef.current?'Supplier outcome remains unconfirmed. Check the pending operation.':'Supplier save unavailable; no recorded success.');}
    finally{writing.current=false;if(mounted.current)setBusy(false);}
  };
  const reconcile=async()=>{
    const pending=operationRef.current;
    if(!pending||writing.current)return;
    writing.current=true;setBusy(true);
    try{
      const response=await opsPost('supplier.reconcile',{operationId:pending.operationId});
      if(!mounted.current)return;
      if(supplierTerminalRefusal(response,pending)){await verifyRefusal();return;}
      const row=supplierAcknowledgement(response,pending);
      if(!row){say(response.status===404?'No matching operation confirmed yet. Retry only the exact same draft, never a new operation.':'Supplier operation remains unconfirmed or superseded. Retain the marker for review.');return;}
      await verifyAndClear(row);
    }catch{say('Supplier outcome remains unconfirmed. Retain this operation.');}
    finally{writing.current=false;if(mounted.current)setBusy(false);}
  };
  const startEdit=(row:Supplier)=>{
    if(read!=='ready'||writing.current||uncertain)return;
    original.current=row;setEdit(draftFor(row));
  };
  const reopen=()=>{
    const pending=operationRef.current;
    if(!pending||read!=='ready'||writing.current||edit)return;
    if(pending.id===null){original.current=null;setEdit({...EMPTY});return;}
    const row=rows.find(x=>x.id===pending.id);
    if(!row){say('The pending supplier is unavailable. Check the recorded operation; do not create a replacement.');return;}
    original.current=row;setEdit(draftFor(row));
  };
  const statusPanel=<>
    {read!=='ready'&&<div role="status">{read==='loading'?'Loading supplier records…':'Supplier records unavailable or safely bounded. Existing records have not been removed.'}{read==='unavailable'&&<button style={btnSmall} disabled={busy} onClick={()=>void reload()}>Retry suppliers</button>}</div>}
    {uncertain&&<div role="alert">A previous supplier change could not be verified or operation storage is unavailable. Do not create another operation by guessing the outcome.
      {operation&&<><button style={btnSmall} disabled={busy} onClick={reconcile}>Check pending supplier operation</button>{!edit&&read==='ready'&&<button style={btnSmall} disabled={busy} onClick={reopen}>Re-enter same supplier draft</button>}</>}
      <button style={btnSmall} disabled={busy} onClick={()=>void reload()}>Refresh records for review</button>
    </div>}
  </>;

  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        {statusPanel}
        <h3 style={h3}>{edit.id ? 'EDIT SUPPLIER' : 'NEW SUPPLIER'}</h3>
        <fieldset disabled={busy||uncertain&&!operation||read!=='ready'} style={{border:0,padding:0,minWidth:0}}>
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
              value={Number.isFinite(edit.defaultRate)?edit.defaultRate:''}
              onChange={(e) => setEdit({...edit,defaultRate:e.target.value===''?NaN:Number(e.target.value)})}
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
          <button style={btnMagenta} disabled={busy||uncertain&&!operation||read!=='ready'} onClick={save}>
            {operation?'Retry same supplier operation':'Save supplier'}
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
          always confirm current quotes before committing. Supplier history is preserved; destructive deletion is unavailable until an archive and dependency review are verified.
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
                          <span title="Supplier history and dependencies have not been verified for deletion.">Preserved</span>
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
