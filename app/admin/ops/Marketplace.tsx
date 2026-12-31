'use client';

// Third-party ticketing marketplace oversight: organizer approval queue
// (approving creates a live Paystack subaccount — see app/api/admin/ops
// marketplaceOrganizer.approve), event approval queue, admin-editable
// commission percent, and a read-only ledger of marketplace orders/commission
// earned to date. Follows Events.tsx's exact conventions.

import { useCallback, useEffect, useRef, useState } from 'react';
import { OC, card, btnMagenta, btnSmall, inp, h3, td, th, Chip, fmtDate, fmtKES, opsGet, opsPost, Toast, useToast, SearchBox, useSearch } from './ui';

interface Organizer {
  id: string; business_name: string; contact_name: string; email: string; phone: string;
  paystack_subaccount_code: string; settlement_bank: string; settlement_account: string;
  status: string; rejection_reason: string; applied_at: string; approved_at: string | null; event_count: number;
}
interface MktEvent {
  id: string; organizer_id: string; name: string; event_date: string | null; venue: string; city: string;
  status: string; rejection_reason: string; organizer_business_name: string; organizer_status: string; tickets_sold: number;
}
interface MktOrder {
  id: string; total: number; status: string; name: string; phone: string; commission_amount: number; organizer_amount: number;
  created_at: string; organizer_business_name: string; event_name: string;
}

export default function Marketplace() {
  const [tab, setTab] = useState<'organizers' | 'events' | 'orders' | 'commission'>('organizers');
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [events, setEvents] = useState<MktEvent[]>([]);
  const [orders, setOrders] = useState<MktOrder[]>([]);
  const [totals, setTotals] = useState<{ commission: string; organizer_share: string; count: string } | null>(null);
  const [commission, setCommission] = useState<number | null>(null);
  const [commissionInput, setCommissionInput] = useState('');
  const commissionDirty = useRef(false);
  const [qy, setQy] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, say] = useToast();
  type View = 'organizers' | 'events' | 'orders' | 'commission';
  type ReadState = 'loading' | 'ready' | 'error';
  const [readState, setReadState] = useState<Record<View, ReadState>>({organizers:'loading',events:'loading',orders:'loading',commission:'loading'});
  const [hasSnapshot, setHasSnapshot] = useState<Partial<Record<View, boolean>>>({});
  const [readErrors, setReadErrors] = useState<Partial<Record<View, string>>>({});
  const readSequence = useRef<Record<View, number>>({organizers:0,events:0,orders:0,commission:0});
  const mutation = useRef(false);
  const readReady = useRef<Record<View, boolean>>({organizers:false,events:false,orders:false,commission:false});

  const loadView = useCallback(async (view: View, endpoint: string, accept: (data: any) => boolean) => {
    const seq = ++readSequence.current[view];
    readReady.current[view] = false;
    setReadState(prev => ({...prev,[view]:'loading'}));
    setReadErrors(prev => ({...prev,[view]:undefined}));
    const { status, data } = await opsGet(endpoint);
    if (seq !== readSequence.current[view]) return;
    if (status !== 200 || data.error || !accept(data)) {
      const message = data.error || 'Marketplace data could not be verified.';
      setReadState(prev => ({...prev,[view]:'error'})); setReadErrors(prev => ({...prev,[view]:message})); say('Load failed: '+message); return;
    }
    setHasSnapshot(prev => ({...prev,[view]:true})); readReady.current[view] = true; setReadState(prev => ({...prev,[view]:'ready'}));
  }, [say]);
  const reloadOrganizers = useCallback(() => loadView('organizers','marketplaceOrganizers',data => {
    if (!Array.isArray(data.rows) || !data.rows.every((r: unknown) => r && typeof r === "object" && !Array.isArray(r))) return false; setOrganizers(data.rows); return true;
  }), [loadView]);
  const reloadEvents = useCallback(() => loadView('events','marketplaceEvents',data => {
    if (!Array.isArray(data.rows) || !data.rows.every((r: unknown) => r && typeof r === "object" && !Array.isArray(r))) return false; setEvents(data.rows); return true;
  }), [loadView]);
  const reloadOrders = useCallback(() => loadView('orders','marketplaceOrders',data => {
    if (!Array.isArray(data.rows) || !data.rows.every((r: unknown) => r && typeof r === "object" && !Array.isArray(r)) || !data.totals || ['commission','organizer_share','count'].some(k => data.totals[k] == null || !Number.isFinite(Number(data.totals[k])))) return false;
    setOrders(data.rows); setTotals(data.totals); return true;
  }), [loadView]);
  const reloadCommission = useCallback(() => loadView('commission','marketplaceCommission',data => {
    if (typeof data.percent !== 'number' || !Number.isFinite(data.percent) || data.percent < 0 || data.percent > 100) return false;
    setCommission(data.percent); if (!commissionDirty.current) setCommissionInput(String(data.percent)); return true;
  }), [loadView]);

  useEffect(() => { reloadOrganizers(); reloadEvents(); reloadCommission(); }, [reloadOrganizers, reloadEvents, reloadCommission]);
  useEffect(() => { if (tab === 'orders') reloadOrders(); }, [tab, reloadOrders]);

  const mutate = async (kind: string, payload: object, reload: () => Promise<void>, success: (data: any) => void) => {
    if (mutation.current) return;
    mutation.current = true; setBusy(true);
    try {
      const { status, data } = await opsPost(kind, payload);
      if (status !== 200 || data.error) say('Change not confirmed: ' + (data.error || status)); else success(data);
      await reload();
    } finally { mutation.current = false; setBusy(false); }
  };
  const approveOrganizer = async (o: Organizer) => {
    if (readState.organizers !== 'ready' || !readReady.current.organizers || mutation.current) return;
    if (!confirm(`Approve "${o.business_name}"? This creates a live Paystack subaccount using their submitted bank details.`)) return;
    await mutate('marketplaceOrganizer.approve',{id:o.id},async()=>{await reloadOrganizers(); await reloadEvents()},data=>say(data.already ? 'Already approved' : `✓ Approved — subaccount ${data.row?.paystack_subaccount_code}`));
  };
  const rejectOrganizer = async (o: Organizer) => {
    if (readState.organizers !== 'ready' || !readReady.current.organizers || mutation.current) return;
    const reason = prompt(`Reason for rejecting "${o.business_name}"?`); if (reason === null) return;
    await mutate('marketplaceOrganizer.reject',{id:o.id,reason},async()=>{await reloadOrganizers(); await reloadEvents()},()=>say('Rejected'));
  };
  const suspendOrganizer = async (o: Organizer) => {
    if (readState.organizers !== 'ready' || !readReady.current.organizers || mutation.current) return;
    if (!confirm(`Suspend "${o.business_name}"? Their events stop being sellable immediately.`)) return;
    await mutate('marketplaceOrganizer.suspend',{id:o.id},async()=>{await reloadOrganizers(); await reloadEvents()},()=>say('Suspended'));
  };
  const reinstateOrganizer = async (o: Organizer) => {
    if (readState.organizers !== 'ready' || !readReady.current.organizers || mutation.current) return;
    await mutate('marketplaceOrganizer.reinstate',{id:o.id},async()=>{await reloadOrganizers(); await reloadEvents()},()=>say('Reinstated'));
  };
  const approveEvent = async (e: MktEvent) => {
    if (readState.events !== 'ready' || !readReady.current.events || mutation.current) return;
    if (!confirm(`Publish "${e.name}"? It becomes sellable on /marketplace immediately.`)) return;
    await mutate('marketplaceEvent.approve',{id:e.id},reloadEvents,()=>say('✓ Published'));
  };
  const rejectEvent = async (e: MktEvent) => {
    if (readState.events !== 'ready' || !readReady.current.events || mutation.current) return;
    const reason = prompt(`Reason for rejecting "${e.name}"?`); if (reason === null) return;
    await mutate('marketplaceEvent.reject',{id:e.id,reason},reloadEvents,()=>say('Rejected'));
  };
  const cancelEvent = async (e: MktEvent) => {
    if (readState.events !== 'ready' || !readReady.current.events || mutation.current) return;
    if (!confirm(`Cancel "${e.name}"? It stops being sellable.`)) return;
    await mutate('marketplaceEvent.cancel',{id:e.id},reloadEvents,()=>say('Cancelled'));
  };
  const saveCommission = async () => {
    if (readState.commission !== 'ready' || !readReady.current.commission || mutation.current) return;
    const pct = Number(commissionInput);
    if (!commissionInput.trim() || !Number.isFinite(pct) || pct < 0 || pct > 100) { say('Enter a number between 0 and 100'); return; }
    await mutate('marketplaceCommission.save',{percent:pct},reloadCommission,()=>{say(`✓ Commission set to ${pct}% — verifying live value`);commissionDirty.current=false});
  };

  const pendingOrganizers = organizers.filter((o) => o.status === 'pending');
  const pendingEvents = events.filter((e) => e.status === 'pending_review');
  const shownOrganizers = useSearch(organizers, qy);
  const shownEvents = useSearch(events, qy);
  const shownOrders = useSearch(orders, qy);

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Toast msg={toast} />
      <div style={card}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          <h3 style={{ ...h3, marginBottom: 0 }}>MARKETPLACE</h3>
          <div style={{ flex: 1 }} />
          {readState.organizers === 'ready' && pendingOrganizers.length > 0 && <Chip text={`${pendingOrganizers.length} organizer${pendingOrganizers.length > 1 ? 's' : ''} pending`} bg="#FDF2D9" color={OC.orange} />}
          {readState.events === 'ready' && pendingEvents.length > 0 && <Chip text={`${pendingEvents.length} event${pendingEvents.length > 1 ? 's' : ''} pending`} bg="#FDF2D9" color={OC.orange} />}
        </div>
        <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
          Third-party organizers sell tickets through urbangangtour.co.ke. UGT takes {readState.commission === "ready" && commission !== null ? commission + "%" : "an unverified percentage of"} commission per ticket,
          split automatically by Paystack at the moment of sale — UGT never holds or manually pays out organizer funds.
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {(['organizers', 'events', 'orders', 'commission'] as const).map((t) => (
            <button key={t} style={{ ...btnSmall, background: tab === t ? OC.magenta : '#fff', color: tab === t ? '#fff' : '#111', textTransform: 'capitalize' }} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
          {tab !== 'commission' && <SearchBox value={qy} onChange={setQy} placeholder={`Search ${tab}...`} style={{ marginLeft: 'auto' }} />}
        </div>
      </div>

      <div style={card} role={readState[tab] === 'error' ? 'alert' : 'status'}>
        {readState[tab] === 'ready' ? 'Records verified.' : hasSnapshot[tab] ? 'Last verified values are stale. Actions are disabled until refreshed.' : 'Records are not verified yet.'}
        {readState[tab] === 'loading' ? ' Loading…' : readState[tab] === 'error' ? ' '+readErrors[tab] : ''}
        <button style={btnSmall} disabled={busy || readState[tab] === 'loading'} onClick={{organizers:reloadOrganizers,events:reloadEvents,orders:reloadOrders,commission:reloadCommission}[tab]}>Refresh</button>
      </div>
      {tab === 'organizers' && (
        <div style={card}>
          <h3 style={h3}>ORGANIZERS ({hasSnapshot.organizers ? organizers.length : 'unavailable'})</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['business', 'contact', 'bank / account', 'subaccount', 'status', ''].map((c) => <th key={c} style={th}>{c}</th>)}</tr></thead>
              <tbody>
                {shownOrganizers.map((o) => (
                  <tr key={o.id}>
                    <td style={td}><b>{o.business_name}</b><div style={{ fontSize: 11, color: '#888' }}>{o.event_count} event{o.event_count === 1 ? '' : 's'}</div></td>
                    <td style={td}>{o.contact_name}<div style={{ fontSize: 11, color: '#888' }}>{o.email} · {o.phone}</div></td>
                    <td style={td}>{o.settlement_bank} · {o.settlement_account}</td>
                    <td style={td}>{o.paystack_subaccount_code ? <code style={{ fontSize: 11 }}>{o.paystack_subaccount_code}</code> : '—'}</td>
                    <td style={td}>
                      {o.status === 'approved' ? <Chip text="approved" bg="#E7F5EE" color={OC.green} />
                        : o.status === 'pending' ? <Chip text="pending" bg="#FDF2D9" color={OC.orange} />
                        : o.status === 'suspended' ? <Chip text="suspended" bg="#FBE7E7" color={OC.red} />
                        : <Chip text="rejected" bg="#FBE7E7" color={OC.red} />}
                      {o.status === 'rejected' && o.rejection_reason ? <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{o.rejection_reason}</div> : null}
                    </td>
                    <td style={td}>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {o.status === 'pending' && <button style={btnSmall} disabled={busy || readState.organizers !== 'ready'} onClick={() => approveOrganizer(o)}>Approve</button>}
                        {o.status === 'pending' && <button style={{ ...btnSmall, background: '#111', color: '#fff' }} disabled={busy || readState.organizers !== 'ready'} onClick={() => rejectOrganizer(o)}>Reject</button>}
                        {o.status === 'approved' && <button style={{ ...btnSmall, background: '#111', color: '#fff' }} disabled={busy || readState.organizers !== 'ready'} onClick={() => suspendOrganizer(o)}>Suspend</button>}
                        {o.status === 'suspended' && <button style={btnSmall} disabled={busy || readState.organizers !== 'ready'} onClick={() => reinstateOrganizer(o)}>Reinstate</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {hasSnapshot.organizers && !shownOrganizers.length && <tr><td style={td} colSpan={6}>{organizers.length ? 'No organizers match your search.' : 'No organizer applications yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div style={card}>
          <h3 style={h3}>MARKETPLACE EVENTS ({hasSnapshot.events ? events.length : 'unavailable'})</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['event', 'organizer', 'date / venue', 'sold', 'status', ''].map((c) => <th key={c} style={th}>{c}</th>)}</tr></thead>
              <tbody>
                {shownEvents.map((e) => (
                  <tr key={e.id}>
                    <td style={td}><b>{e.name}</b></td>
                    <td style={td}>{e.organizer_business_name}{e.organizer_status !== 'approved' ? <div style={{ fontSize: 11, color: OC.red }}>organizer not approved</div> : null}</td>
                    <td style={td}>{e.event_date ? fmtDate(e.event_date) : 'TBA'} · {e.venue}{e.city ? `, ${e.city}` : ''}</td>
                    <td style={td}>{e.tickets_sold}</td>
                    <td style={td}>
                      {e.status === 'published' ? <Chip text="published" bg="#E7F5EE" color={OC.green} />
                        : e.status === 'pending_review' ? <Chip text="pending review" bg="#FDF2D9" color={OC.orange} />
                        : e.status === 'cancelled' ? <Chip text="cancelled" bg="#FBE7E7" color={OC.red} />
                        : e.status === 'rejected' ? <Chip text="rejected" bg="#FBE7E7" color={OC.red} />
                        : <Chip text={e.status} />}
                    </td>
                    <td style={td}>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {e.status === 'pending_review' && <button style={btnSmall} disabled={busy || readState.events !== 'ready'} onClick={() => approveEvent(e)}>Approve</button>}
                        {e.status === 'pending_review' && <button style={{ ...btnSmall, background: '#111', color: '#fff' }} disabled={busy || readState.events !== 'ready'} onClick={() => rejectEvent(e)}>Reject</button>}
                        {e.status === 'published' && <button style={{ ...btnSmall, background: '#111', color: '#fff' }} disabled={busy || readState.events !== 'ready'} onClick={() => cancelEvent(e)}>Cancel</button>}
                        <a style={{ ...btnSmall, textDecoration: 'none' }} href={`/marketplace/${e.id}`} target="_blank" rel="noopener">View</a>
                      </div>
                    </td>
                  </tr>
                ))}
                {hasSnapshot.events && !shownEvents.length && <tr><td style={td} colSpan={6}>{events.length ? 'No events match your search.' : 'No marketplace events yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div style={card}>
          <h3 style={h3}>MARKETPLACE ORDERS (read-only ledger)</h3>{readState.orders !== 'ready' && totals && <p role="status">Displayed totals are last verified, not current.</p>}
          {totals && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%, 160px), 1fr))', gap: 10, marginBottom: 12 }}>
              <div style={{ ...card, textAlign: 'center', padding: 10 }}><div style={{ fontFamily: 'inherit', fontSize: 20 }}>{totals.count}</div><div style={{ fontSize: 11, color: '#666' }}>Paid orders</div></div>
              <div style={{ ...card, textAlign: 'center', padding: 10 }}><div style={{ fontFamily: 'inherit', fontSize: 18 }}>{fmtKES(Number(totals.commission))}</div><div style={{ fontSize: 11, color: '#666' }}>Commission earned</div></div>
              <div style={{ ...card, textAlign: 'center', padding: 10 }}><div style={{ fontFamily: 'inherit', fontSize: 18 }}>{fmtKES(Number(totals.organizer_share))}</div><div style={{ fontSize: 11, color: '#666' }}>Paid out to organizers</div></div>
            </div>
          )}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>{['order', 'event', 'organizer', 'total', 'commission', 'organizer share', 'status', 'date'].map((c) => <th key={c} style={th}>{c}</th>)}</tr></thead>
              <tbody>
                {shownOrders.map((o) => (
                  <tr key={o.id}>
                    <td style={td}>{o.id}</td>
                    <td style={td}>{o.event_name}</td>
                    <td style={td}>{o.organizer_business_name}</td>
                    <td style={td}>{fmtKES(o.total)}</td>
                    <td style={td}>{fmtKES(o.commission_amount)}</td>
                    <td style={td}>{fmtKES(o.organizer_amount)}</td>
                    <td style={td}>{o.status}</td>
                    <td style={td}>{fmtDate(o.created_at)}</td>
                  </tr>
                ))}
                {hasSnapshot.orders && !shownOrders.length && <tr><td style={td} colSpan={8}>{orders.length ? 'No orders match your search.' : 'No marketplace orders yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'commission' && (
        <div style={card}>
          <h3 style={h3}>COMMISSION</h3>
          <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
            UGT&apos;s cut of every marketplace ticket, as a percentage of the ticket price. Changing this takes effect on the
            very next checkout — Paystack&apos;s split is recomputed live from this setting on every sale, never cached per organizer.
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', maxWidth: 320 }}>
            <input style={inp} type="number" min={0} max={100} step={0.1} disabled={!hasSnapshot.commission || busy} value={commissionInput} onChange={(e) => { commissionDirty.current=true; setCommissionInput(e.target.value); }} />
            <span style={{ fontWeight: 800 }}>%</span>
            <button style={btnMagenta} disabled={busy || readState.commission !== 'ready'} onClick={saveCommission}>Save</button>
          </div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 8 }}>Current live value: <b>{readState.commission === 'ready' && commission !== null ? commission+'%' : 'unavailable'}</b>{readState.commission !== 'ready' && commission !== null && ` (last verified ${commission}%)`}</div>
        </div>
      )}
    </div>
  );
}
