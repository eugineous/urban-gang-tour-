'use client';

// Shop promos: name, percent-or-fixed discount, product ids, run dates,
// banner text, code, max uses. Enforced server-side on every checkout route
// (M-Pesa/STK, Paystack, Stripe) via lib/server/catalog.ts serverTotalWithPromos()
// - see lib/server/promos.ts for the discount rules.

import { useState } from 'react';
import {useVerifiedOpsRows,sameRecord,sameId,validId,validRevision} from './verified-ops-rows';
import {
  OC, card, btn, btnDark, btnMagenta, btnSmall, inp, label, h3, td, th,
  Chip, fmtDate, Toast, useToast, NumInput,
  SearchBox, useSearch,
} from './ui';

interface Promo {
  revision:string;
  id: number; name: string; promo_type: 'percent' | 'fixed'; discount: number;
  product_ids: string[]; starts_on: string | null; ends_on: string | null;
  banner_text: string; code: string; max_uses: number | null; uses: number; active: boolean;
}

const parsePromo=(r:any):Promo|null=>{
  if(!r||!validId(r.id)||!validRevision(r.revision)||r.discount==null||r.uses==null||typeof r.banner_text!=='string'||typeof r.code!=='string'||typeof r.name!=='string'||!['percent','fixed'].includes(r.promo_type)||!Number.isFinite(Number(r.discount))||typeof r.active!=='boolean'||!Number.isFinite(Number(r.uses)))return null;
  const product_ids=typeof r.product_ids==='string'?JSON.parse(r.product_ids):r.product_ids;
  if(!Array.isArray(product_ids)||!product_ids.every(x=>typeof x==='string'))return null;
  return {...r,product_ids};
};
const EMPTY = {
  id: null as number | null, name: '', promoType: 'percent' as 'percent' | 'fixed', discount: 10,
  productIdsText: '', startsOn: '', endsOn: '', bannerText: '', code: '', maxUses: null as number | null, active: true,
};

export default function Promos() {
  const {rows,phase,busy,warning,uncertain,reload,mutate,acknowledge}=useVerifiedOpsRows('promos',parsePromo);
  const [baseline,setBaseline]=useState<Promo|null>(null);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [qy, setQy] = useState('');
  const [toast, say] = useToast();

  const ready=phase==='ready'&&!busy&&!uncertain;
  const status=<div role="status" style={{...card,marginBottom:8}}>
    {phase==='loading'?'Checking promo records…':phase==='unavailable'?'Promo records unavailable. No totals or empty claims are verified.':'Verified complete promo records.'} {warning}
    <button style={btnSmall} disabled={busy} onClick={reload}>Retry promos</button>
    {uncertain&&<button style={btnSmall} disabled={busy||phase!=='ready'} onClick={()=>{if(confirm('Have you checked the saved records? Discard this draft and review the list before any new action.')){setEdit(null);acknowledge();}}}>Review outcome</button>}
  </div>;
  const save = async () => {
    if(!ready||!edit||!edit.name.trim())return;
    const ids=edit.productIdsText.split(',').map(s=>s.trim()).filter(Boolean);
    if(edit.name.length>200||edit.bannerText.length>300||edit.code.length>60||ids.length>100||ids.some(s=>s.length>100)||!Number.isFinite(edit.discount)||edit.discount<=0||(edit.promoType==='percent'&&edit.discount>100)||(edit.maxUses!==null&&(!Number.isSafeInteger(edit.maxUses)||edit.maxUses<1))||(edit.startsOn&&edit.endsOn&&edit.startsOn>edit.endsOn)){say('Check discount, dates, usage limit and field lengths.');return;}
    if(!confirm(edit.active?'Save this promotion? Active offers may affect customer checkout prices.':'Save this inactive promotion?'))return;
    const payload={id:edit.id,expectedRevision:baseline?.revision,name:edit.name,promoType:edit.promoType,discount:edit.discount,productIds:ids,startsOn:edit.startsOn||null,endsOn:edit.endsOn||null,bannerText:edit.bannerText,code:edit.code,maxUses:edit.maxUses,active:edit.active};
    const snapshot=rows;
    const exact=(r:Promo)=>r.name===payload.name&&r.promo_type===payload.promoType&&Number(r.discount)===payload.discount&&sameRecord(r.product_ids,payload.productIds)&&fmtDate(r.starts_on)===(payload.startsOn||'')&&fmtDate(r.ends_on)===(payload.endsOn||'')&&r.banner_text===payload.bannerText&&r.code===payload.code&&sameRecord(r.max_uses===null?null:Number(r.max_uses),payload.maxUses)&&r.active===payload.active;
    if(await mutate('promo.save',payload,fresh=>edit.id?!!baseline&&fresh.some(r=>sameId(r.id,edit.id)&&sameRecord(r,baseline)):sameRecord(snapshot,fresh),(ack,fresh)=>validId(ack.row?.id)&&(!edit.id?!snapshot.some(r=>sameId(r.id,ack.row.id)):sameId(ack.row.id,edit.id))&&fresh.some(r=>sameId(r.id,ack.row.id)&&r.revision===ack.row.revision&&exact(r))))setEdit(null);
  };

  const today = new Date().toISOString().slice(0, 10);
  const isLive = (p: Promo) => p.active && (!p.starts_on || fmtDate(p.starts_on) <= today) && (!p.ends_on || fmtDate(p.ends_on) >= today);
  const shown = useSearch(rows, qy);

  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        {status}
        <h3 style={h3}>{edit.id ? 'EDIT PROMO' : 'NEW PROMO'}</h3>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }}>
          <div><span style={label}>Name *</span><input style={inp} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Back to school" /></div>
          <div><span style={label}>Type</span>
            <select style={inp} value={edit.promoType} onChange={(e) => setEdit({ ...edit, promoType: e.target.value as 'percent' | 'fixed' })}>
              <option value="percent">Percent off</option>
              <option value="fixed">Fixed KES off</option>
            </select>
          </div>
          <div><span style={label}>{edit.promoType === 'percent' ? 'Discount (%)' : 'Discount (KES)'}</span>
            <input style={inp} type="number" min={0} value={edit.discount} onChange={(e) => setEdit({ ...edit, discount: Number(e.target.value) || 0 })} />
          </div>
          <div><span style={label}>Code (optional)</span><input style={inp} value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} placeholder="UGT10" /></div>
          <div><span style={label}>Starts</span><input style={inp} type="date" value={edit.startsOn} onChange={(e) => setEdit({ ...edit, startsOn: e.target.value })} /></div>
          <div><span style={label}>Ends</span><input style={inp} type="date" value={edit.endsOn} onChange={(e) => setEdit({ ...edit, endsOn: e.target.value })} /></div>
          <div><span style={label}>Max code uses (empty = unlimited)</span><NumInput value={edit.maxUses} onChange={(v) => setEdit({ ...edit, maxUses: v })} min={0} placeholder="unlimited" /></div>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Product ids (comma separated; empty = whole shop)</span>
          <input style={inp} value={edit.productIdsText} onChange={(e) => setEdit({ ...edit, productIdsText: e.target.value })} placeholder="tee-classic, hoodie-tour" />
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Banner text (shown on the shop when live)</span>
          <input style={inp} value={edit.bannerText} onChange={(e) => setEdit({ ...edit, bannerText: e.target.value })} placeholder="10% off all tour tees this week!" />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 }}>
          <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active
        </label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button style={btnMagenta} disabled={!ready} onClick={save}>Save promo</button>
          <button style={btnDark} disabled={busy} onClick={() => setEdit(null)}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Toast msg={toast} />
      {status}
      <div style={card}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
          <h3 style={{ ...h3, marginBottom: 0 }}>SHOP PROMOS</h3>
          <div style={{ flex: 1 }} />
          <SearchBox value={qy} onChange={setQy} placeholder="Search promos..." />
          <button style={btn} disabled={!ready} onClick={() => {setBaseline(null);setEdit({ ...EMPTY, active:false });}}>+ New promo</button>
        </div>
        <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
          Live: promos here are enforced on every shop checkout (M-Pesa, Paystack, card). A promo with no code applies automatically to its eligible products; a promo with a code only applies when the buyer enters that code at checkout, and never stacks with an automatic promo (best discount per item wins).
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['name', 'discount', 'code', 'products', 'window', 'uses', 'status', ''].map((c) => <th key={c} style={th}>{c}</th>)}</tr></thead>
            <tbody>
              {phase==='ready'&&shown.map((p) => (
                <tr key={p.id}>
                  <td style={td}><b>{p.name}</b>{p.banner_text ? <div style={{ fontSize: 11, color: '#888' }}>{p.banner_text}</div> : null}</td>
                  <td style={td}><b>{p.promo_type === 'percent' ? `${Number(p.discount)}%` : `KES ${Number(p.discount).toLocaleString()}`}</b></td>
                  <td style={td}>{p.code}</td>
                  <td style={td}>{p.product_ids.length ? p.product_ids.join(', ').slice(0, 60) : 'whole shop'}</td>
                  <td style={td}>{fmtDate(p.starts_on) || 'now'} to {fmtDate(p.ends_on) || 'no end'}</td>
                  <td style={td}>{p.uses}{p.max_uses != null ? ` / ${p.max_uses}` : ''}</td>
                  <td style={td}>{isLive(p) && (p.max_uses==null||Number(p.uses)<Number(p.max_uses)) ? <Chip text="within window" bg="#E7F5EE" color={OC.green} /> : p.active ? <Chip text="outside window / exhausted" bg="#FDF2D9" color={OC.orange} /> : <Chip text="off" />}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button style={btnSmall} disabled={!ready} onClick={() => {setBaseline(p);setEdit({
                        id: p.id, name: p.name, promoType: p.promo_type, discount: Number(p.discount),
                        productIdsText: p.product_ids.join(', '), startsOn: fmtDate(p.starts_on), endsOn: fmtDate(p.ends_on),
                        bannerText: p.banner_text, code: p.code, maxUses: p.max_uses===null?null:Number(p.max_uses), active: p.active,
                      });}}>Edit</button>
                      <button style={{ ...btnSmall, background: '#111', color: '#fff' }} disabled={!ready||Number(p.uses)>0} title={Number(p.uses)>0?'Used promotions must be preserved; deactivate instead':'Delete unused promo'} onClick={async () => {
                        if (!confirm(`Permanently delete promo "${p.name}"? This may change checkout prices and cannot be undone.`)) return;
                        await mutate('promo.delete',{id:p.id,expectedRevision:p.revision},fresh=>fresh.some(r=>sameId(r.id,p.id)&&sameRecord(r,p)),(ack,fresh)=>sameId(ack.id,p.id)&&ack.revision===p.revision&&!fresh.some(r=>sameId(r.id,p.id)));
                      }}>Del</button>
                    </div>
                  </td>
                </tr>
              ))}
              {phase==='ready'&&!shown.length && <tr><td style={td} colSpan={8}>{rows.length ? 'No promos match your search.' : 'No promos yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
