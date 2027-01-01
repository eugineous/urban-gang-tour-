'use client';

// Shop products — single source of truth for the native shop
// catalog and every checkout route's server-side pricing (lib/server/catalog.ts
// getProducts()). See app/api/site-data/products/route.ts for the public
// read side.

import { useCallback, useEffect, useRef, useState } from 'react';
import ImageUploadField from '../ImageUploadField';
import {productCategories} from '@/lib/contact-actions';
import {useUnsavedWarning} from '@/lib/client/use-unsaved-warning';
import {
  OC, card, btn, btnDark, btnMagenta, btnSmall, inp, label, h3, td, th,
  Chip, opsGet, opsPost, Toast, useToast,
  SearchBox, useSearch,
} from './ui';

interface Product {
  id: string; name: string; price: number; costPrice: number; image: string; category: string;
  description: string; active: boolean; photos:string[];sizeGuide:string;nameOnBackEnabled:boolean;madeToOrder:boolean;inventory_tracked?:boolean;revision?:string|null;
}

const EMPTY = { id: '', name: '', price: 0, costPrice: 0, image: '', category: 'Apparel', description: '', active: true,photos:'',sizeGuide:'',nameOnBackEnabled:false,madeToOrder:false };

// Markup is derived, never stored: (sell - cost) / cost. Zero/blank cost means
// "not recorded yet" and renders as an em dash rather than a fake 0%.
function markupOf(p: { price: number; costPrice: number }): string {
  if (!p.costPrice || p.costPrice <= 0) return '—';
  const pct = Math.round(((p.price - p.costPrice) / p.costPrice) * 100);
  return (pct >= 0 ? '+' : '') + pct + '%';
}

export default function Products() {
  const [rows, setRows] = useState<Product[]>([]);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  useUnsavedWarning(!!edit);
  const [showInactive, setShowInactive] = useState(false);
  const [qy, setQy] = useState('');
  const [busy, setBusy] = useState(false);
  const [imageBusy,setImageBusy]=useState(false);
  const [toast, say] = useToast();
  const [loadState, setLoadState] = useState<'loading'|'ready'|'failed'>('loading');
  const loadVersion = useRef(0), mutationPending=useRef(false);
  const ready=loadState==='ready';

  const reload = useCallback(async () => {
    const version=++loadVersion.current;
    setLoadState('loading');
    try {
      const {status,data} = await opsGet('products');
      if(version!==loadVersion.current)return;
      if(status<200||status>=300||data.error||data.ok!==true||!Array.isArray(data.rows)||!data.rows.every((r:any)=>r&&typeof r.id==='string'&&typeof r.name==='string'&&typeof r.active==='boolean'&&r.price!==null&&r.price!==undefined&&Number.isFinite(Number(r.price)))) {
        setLoadState('failed');return;
      }
      setRows(data.rows.map((r: any) => ({ ...r, price: Number(r.price), costPrice: Number(r.cost_price || 0),photos:Array.isArray(r.photos)?r.photos:[],sizeGuide:r.size_guide||'',nameOnBackEnabled:r.name_on_back_enabled===true,madeToOrder:r.made_to_order===true })));
      setLoadState('ready');
    }catch{if(version===loadVersion.current)setLoadState('failed')}
  }, []);
  useEffect(() => { void reload(); return()=>{++loadVersion.current}; }, [reload]);

  const save = async () => {
    if(!ready||busy||imageBusy||mutationPending.current)return;
    if (!edit || !edit.name.trim()) { say('Name is required'); return; }
    if (edit.name.length>200) { say('Keep the product name within 200 characters. Your entries are kept.'); return; }
    if (!Number.isSafeInteger(edit.price)||edit.price <= 0) { say('Enter a positive whole-shilling price. Your entries are kept.'); return; }
    if (!Number.isSafeInteger(edit.costPrice)||edit.costPrice<0) { say('Enter a whole-shilling cost of zero or more. Your entries are kept.'); return; }
    if (edit.costPrice > edit.price) { say('Cost cannot exceed the sell price'); return; }
    mutationPending.current=true;setBusy(true);
    try{
    const { status,data } = await opsPost('product.save', {
      id: edit.id || undefined, name: edit.name, price: edit.price, costPrice: edit.costPrice, image: edit.image,
      category: edit.category, description: edit.description, active: edit.active,photos:edit.photos.split('\n').map(x=>x.trim()).filter(Boolean),sizeGuide:edit.sizeGuide,nameOnBackEnabled:edit.nameOnBackEnabled,madeToOrder:edit.madeToOrder,
    });
    if (status<200||status>=300||data.error||!data.ok||!data.row||data.row.name!==edit.name||Number(data.row.price)!==edit.price||(edit.id&&data.row.id!==edit.id)) { say('The server did not confirm this product save. Your entries are kept. Check the product list before retrying.'); return; }
    say('Saved');
    setEdit(null);
    await reload();
    }catch{say('The save could not be confirmed. Your entries are kept. Check the product list before retrying.');}
    finally{mutationPending.current=false;setBusy(false)}
  };

  const retire = async (p: Product) => {
    if(!ready||busy||mutationPending.current)return;
    if (!confirm(`Retire "${p.name}"? It stops appearing in the shop but past orders still show its name and price.`)) return;
    mutationPending.current=true;setBusy(true);
    try{
      const {status,data} = await opsPost('product.delete', { id: p.id });
      if(status<200||status>=300||data.error||data.ok!==true)say('Retirement could not be confirmed. Check the product list before retrying.');
      else say('Retired');
      await reload();
    }catch{say('Retirement could not be confirmed. Check the product list before retrying.');setLoadState('failed')}
    finally{mutationPending.current=false;setBusy(false)}
  };

  const restore = async (p: Product) => {
    if(!ready||busy||mutationPending.current||p.active)return;
    if(typeof p.revision!=='string'||!p.revision){say('Restoration requires a verified product revision. Refresh the product list.');return;}
    mutationPending.current=true;setBusy(true);
    try{
      const {status,data} = await opsPost('product.restore', { id:p.id, expectedRevision:p.revision });
      if(status<200||status>=300||data.error||data.ok!==true||data.row?.id!==p.id||data.row?.active!==true||typeof data.row?.revision!=='string'||!data.row.revision)say('Restoration could not be confirmed. Check the product list before retrying.');
      else say('Restored');
      await reload();
    }catch{say('Restoration could not be confirmed. Check the product list before retrying.');setLoadState('failed')}
    finally{mutationPending.current=false;setBusy(false)}
  };

  const byActive = rows.filter((p) => showInactive || p.active);
  const visible = useSearch(byActive, qy);

  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        <h3 style={h3}>{edit.id ? 'EDIT PRODUCT' : 'NEW PRODUCT'}</h3>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }}>
          <div><span style={label}>Name *</span><input style={inp} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Magenta Oversized Tee" /></div>
          <div><span style={label}>Price (KES) *</span><input style={inp} type="number" min={0} value={edit.price} onChange={(e) => setEdit({ ...edit, price: Number(e.target.value) || 0 })} /></div>
          <div><span style={label}>Cost (KES)</span><input style={inp} type="number" min={0} value={edit.costPrice} onChange={(e) => setEdit({ ...edit, costPrice: Math.max(0, Number(e.target.value) || 0) })} placeholder="0" /></div>
          <div><label style={label} htmlFor="product-category">Category</label>
            <input id="product-category" list="product-categories" style={inp} maxLength={100} value={edit.category} onChange={e=>setEdit({...edit,category:e.target.value})}/><datalist id="product-categories">{productCategories(rows.map(p=>p.category)).map(c=><option key={c} value={c}/>)}</datalist><small>Choose an existing name or type a new category. It is saved with this product.</small>
          </div>
          <ImageUploadField label="Product image" purpose="products" value={edit.image} disabled={busy||imageBusy} onBusyChange={setImageBusy} onChange={url=>setEdit(current=>current?{...current,image:url}:current)}/>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Description</span>
          <textarea style={{ ...inp, minHeight: 70 }} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
        </div>
        <label style={{display:"grid",gap:6,marginTop:10}}>Additional product photographs<textarea style={inp} rows={3} value={edit.photos} onChange={e=>setEdit({...edit,photos:e.target.value})} placeholder="One existing image path or HTTPS URL per line (maximum 12)"/></label><label style={{display:"grid",gap:6,marginTop:10}}>Size guide<textarea style={inp} rows={3} maxLength={4000} value={edit.sizeGuide} onChange={e=>setEdit({...edit,sizeGuide:e.target.value})} placeholder="Enter verified measurements and fit guidance for this product."/></label>
        <div style={{ marginTop: 10, fontSize: 13, color: '#333' }}>
          Markup: <b>{markupOf(edit)}</b>
          {edit.costPrice > 0 && edit.price > 0 && <span style={{ color: '#888' }}> (KES {edit.price.toLocaleString()} − KES {edit.costPrice.toLocaleString()} = KES {(edit.price - edit.costPrice).toLocaleString()} margin)</span>}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 }}>
          <input type="checkbox" checked={edit.madeToOrder} onChange={(e)=>setEdit({...edit,madeToOrder:e.target.checked})}/> Made to order (manufactured after confirmed payment; no ready-stock count)
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 }}>
          <input type="checkbox" checked={edit.nameOnBackEnabled} onChange={(e) => setEdit({ ...edit, nameOnBackEnabled: e.target.checked })} /> Free name on back (enable after confirming this product can be printed)
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 }}>
          <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active (visible in the shop)
        </label>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button style={btnMagenta} disabled={!ready||busy||imageBusy} onClick={save}>{imageBusy?'Wait for image…':busy?'Saving…':'Save product'}</button>
          <button style={btnDark} disabled={busy||imageBusy} onClick={() => {if(confirm('Close this product without saving changes?'))setEdit(null)}}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Toast msg={toast} />
      <div style={card}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
          <h3 style={{ ...h3, marginBottom: 0 }}>SHOP PRODUCTS</h3>
          <div style={{ flex: 1 }} />
          <SearchBox value={qy} onChange={setQy} placeholder="Search products..." />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show retired
          </label>
          <button style={btn} disabled={!ready||busy} onClick={() => setEdit({ ...EMPTY })}>+ New product</button>
        </div>
        <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
          Manage real shop products. Retired products stay on past orders and receipts.
        </div>
        {loadState==='loading'&&<p role="status">Loading shop products…</p>}
        {loadState==='failed'&&<div role="alert"><p>Shop products could not be loaded. Existing products and orders are not verified as empty.</p><button style={btnSmall} onClick={()=>void reload()}>Retry loading products</button></div>}
        {ready&&<div style={{ overflowX: 'auto', maxWidth:'100%' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['id', 'name', 'price', 'cost', 'markup', 'category', 'status', ''].map((c) => <th key={c} style={th}>{c}</th>)}</tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td style={td}><code style={{ fontSize: 11 }}>{p.id}</code></td>
                  <td style={td}><b>{p.name}</b></td>
                  <td style={td}>KES {p.price.toLocaleString()}</td>
                  <td style={td}>{p.costPrice > 0 ? 'KES ' + p.costPrice.toLocaleString() : '—'}</td>
                  <td style={td}>{markupOf(p)}</td>
                  <td style={td}>{p.category}</td>
                  <td style={td}>{p.active ? <Chip text="active" bg="#E7F5EE" color={OC.green} /> : <Chip text="retired" bg="#eee" />}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button style={btnSmall} disabled={busy} onClick={() => setEdit({ id: p.id, name: p.name, price: p.price, costPrice: p.costPrice, image: p.image, category: p.category, description: p.description, active: p.active,photos:p.photos.join('\n'),sizeGuide:p.sizeGuide,nameOnBackEnabled:p.nameOnBackEnabled,madeToOrder:p.madeToOrder })}>Edit</button>
                      {p.active
                        ? <button style={{ ...btnSmall, background: '#111', color: '#fff' }} disabled={busy} onClick={() => retire(p)}>Retire</button>
                        : <button style={btnSmall} disabled={busy||typeof p.revision!=='string'||!p.revision} title={!p.revision?'Restore requires a verified product revision. Refresh the product list.':undefined} onClick={() => restore(p)}>Restore</button>}
                    </div>
                  </td>
                </tr>
              ))}
              {!visible.length && <tr><td style={td} colSpan={8}>{byActive.length ? 'No products match your search.' : 'No products in this filter.'}</td></tr>}
            </tbody>
          </table>
        </div>}
      </div>
    </div>
  );
}
