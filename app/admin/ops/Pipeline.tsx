'use client';

// Booking pipeline: leads move through
// new -> contacted -> negotiating -> confirmed -> contracted -> completed
// (or -> lost, with a reason). Kanban-style columns that scroll horizontally
// on a phone; move buttons instead of drag and drop so it works one-handed.

import {milestones,planFields,type Plan} from '@/lib/shared/partnership';
import {planFromBooking,type Opportunity} from '@/lib/shared/opportunity';
import {programmes} from '@/lib/programmes';
import { useMemo, useState } from 'react';
import {useVerifiedOpsRows,sameRecord,sameId,validId,validRevision} from './verified-ops-rows';
import {
  OC, card, btn, btnDark, btnMagenta, btnSmall, inp, label, h3,
  Chip, Toast, useToast, waLink,
  SearchBox, useSearch,
} from './ui';

const STAGES = ['new', 'contacted', 'negotiating', 'confirmed', 'contracted', 'completed', 'lost'] as const;
type Stage = (typeof STAGES)[number];

const STAGE_COLORS: Record<Stage, string> = {
  new: '#1565C0', contacted: '#6A1B9A', negotiating: OC.orange,
  confirmed: OC.green, contracted: OC.magenta, completed: '#111', lost: OC.red,
};

const LOST_REASONS = ['Budget too low', 'Chose another provider', 'Date clash', 'School cancelled', 'No response', 'Other'];

interface Lead {
  partnership?:Plan;
  revision:string;
  id: number; name: string; org: string; phone: string; email: string;
  note: string; stage: Stage; lost_reason: string; event_id: number | null; updated_at: string;
}

const parseLead=(r:any):Lead|null=>r&&validId(r.id)&&validRevision(r.revision)&&STAGES.includes(r.stage)&&['name','org','phone','email','note','lost_reason','updated_at'].every(k=>typeof r[k]==='string')?r:null;
const EMPTY = { partnership:undefined as Plan|undefined, id: null as number | null, name: '', org: '', phone: '', email: '', note: '', stage: 'new' as Stage };

export default function Pipeline({booking,clearBooking}:{booking?:Opportunity;clearBooking?:()=>void}={}) {
  const {rows,phase,busy,warning,uncertain,reload,mutate,acknowledge}=useVerifiedOpsRows('leads',parseLead);
  const [baseline,setBaseline]=useState<Lead|null>(null);
  const ready=phase==='ready'&&!busy&&!uncertain;
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [losing, setLosing] = useState<Lead | null>(null);
  const [lostReason, setLostReason] = useState(LOST_REASONS[0]);
  const [qy, setQy] = useState('');
  const [selectedNew, setSelectedNew] = useState<Set<number>>(new Set());
  const [toast, say] = useToast();

  const status=<div role="status" style={{...card,marginBottom:8}}>
    {phase==='loading'?'Checking lead records…':phase==='unavailable'?'Lead records unavailable. No totals or empty claims are verified.':'Verified complete lead records.'} {warning}
    <button style={btnSmall} disabled={busy} onClick={reload}>Retry leads</button>
    {uncertain&&<button style={btnSmall} disabled={busy||phase!=='ready'} onClick={()=>{if(confirm('Have you checked the saved records? Discard this draft and review the list before any new action.')){setEdit(null);setLosing(null);acknowledge();}}}>Review outcome</button>}
  </div>;
  const [milestone,filterBy]=useState('');
  const matches=useSearch(rows,qy);
  const visibleRows=matches.filter(row=>!milestone||row.partnership?.milestone===milestone);

  const byStage = useMemo(() => {
    const m = new Map<Stage, Lead[]>();
    STAGES.forEach((s) => m.set(s, []));
    visibleRows.forEach((r) => m.get((STAGES as readonly string[]).includes(r.stage) ? r.stage : 'new')!.push(r));
    return m;
  }, [visibleRows]);

  const toggleSelectedNew = (id: number) => setSelectedNew((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const unchanged=(l:Lead,fresh:Lead[])=>fresh.some(r=>sameId(r.id,l.id)&&sameRecord(r,l));
  const moveTo=async(lead:Lead,stage:Stage,reason='')=>mutate('lead.move',{id:lead.id,stage,lostReason:reason,expectedRevision:lead.revision},fresh=>unchanged(lead,fresh),(ack,fresh)=>sameId(ack.row?.id,lead.id)&&ack.row.stage===stage&&fresh.some(r=>sameId(r.id,lead.id)&&r.stage===stage&&r.lost_reason===reason&&r.revision===ack.row.revision));
  const bulkMarkContacted=async()=>{
    if(!ready)return;
    const selected=(byStage.get('new')||[]).filter(l=>selectedNew.has(l.id));
    if(!selected.length||!confirm('Mark selected leads as contacted? Only do this for contacts actually made. This does not send a message.'))return;
    let verified=0;
    for(const l of selected){if(!await moveTo(l,'contacted'))break;verified++;}
    setSelectedNew(new Set());say(`Verified ${verified} of ${selected.length}; remaining changes not confirmed.`);
  };
  const move=async(lead:Lead,dir:1|-1)=>{
    if(!ready)return;
    const next=STAGES[Math.min(STAGES.length-2,Math.max(0,STAGES.indexOf(lead.stage)+dir))];
    if(next===lead.stage||!confirm(`Move this lead to "${next}" only if the milestone is actually reached?`))return;
    await moveTo(lead,next);
  };
  const markLost=async()=>{if(ready&&losing&&await moveTo(losing,'lost',lostReason))setLosing(null);};
  const convert=async(lead:Lead)=>{
    if(!ready||!confirm(`Create an internal planned event from "${lead.org||lead.name}"?`))return;
    await mutate('lead.convert',{id:lead.id,expectedRevision:lead.revision},fresh=>unchanged(lead,fresh),(ack,fresh)=>validId(ack.eventId)&&fresh.some(r=>sameId(r.id,lead.id)&&sameId(r.event_id,ack.eventId)&&r.revision===ack.row?.revision));
  };
  const existing=booking&&rows.find(row=>row.partnership?.related===booking.id||row.note?.split('\n')[0]==='Booking '+booking.id);
  const save=async()=>{
    if(!ready||!edit)return;
    if(!edit.name.trim()){say('Name is required');return;}
    if(edit.name.length>200||edit.org.length>200||edit.phone.length>40||edit.email.length>200||edit.note.length>2000){say('Check contact and note field lengths.');return;}
    if(edit.partnership&&!edit.partnership.programme?.trim()){say('Enter the programme name');return;}
    const snapshot=rows;
    const exact=(r:Lead)=>['name','org','phone','email','note'].every(k=>r[k as keyof Lead]===edit[k as keyof typeof EMPTY])&&(!edit.partnership||Object.entries(edit.partnership).every(([k,v])=>r.partnership?.[k as keyof Plan]===v));
    if(await mutate('lead.save',{...edit,expectedRevision:baseline?.revision},fresh=>edit.id?!!baseline&&unchanged(baseline,fresh):sameRecord(snapshot,fresh),(ack,fresh)=>validId(ack.row?.id)&&(!edit.id?!snapshot.some(r=>sameId(r.id,ack.row.id)):sameId(edit.id,ack.row.id))&&fresh.some(r=>sameId(r.id,ack.row.id)&&r.revision===ack.row.revision&&exact(r)))){
      clearBooking?.();setEdit(null);
    }
  };

  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        {status}
        <h3 style={h3}>{edit.id ? 'EDIT LEAD' : 'NEW LEAD'}</h3>
        {edit.partnership?<fieldset style={{minWidth:0,...card,padding:14}}>
          <legend>Private partnership plan</legend>
          <p>Planning notes only. Record approvals and payments separately. Do not include participant names or health information.</p>
          <label>Milestone<select style={inp} value={edit.partnership.milestone} onChange={e=>setEdit({...edit,partnership:{...edit.partnership!,milestone:e.target.value}})}>
            {milestones.map(step=><option key={step}>{step}</option>)}
          </select></label>
          <datalist id="programme-options">{programmes.map(p=><option key={p[0]} value={p[5]}/>)}</datalist>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(240px,100%),1fr))',gap:10}}>
            {Object.entries(planFields).map(([key,title])=><label key={key}>{title}
              <input style={inp} list={key==='programme'?'programme-options':undefined} maxLength={500} value={edit.partnership?.[key as keyof Plan]||''}
                onChange={e=>setEdit({...edit,partnership:{...edit.partnership!,[key]:e.target.value}})}/>
            </label>)}
          </div>
        </fieldset>:<button style={btnSmall} onClick={()=>setEdit({...edit,partnership:{milestone:milestones[0]}})}>Add partnership plan</button>}
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))' }}>
          <div><span style={label}>Contact name *</span><input style={inp} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div><span style={label}>School / org</span><input style={inp} value={edit.org} onChange={(e) => setEdit({ ...edit, org: e.target.value })} /></div>
          <div><span style={label}>Phone</span><input style={inp} value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
          <div><span style={label}>Email</span><input style={inp} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
        </div>
        <div style={{ marginTop: 10 }}>
          <span style={label}>Note</span>
          <textarea style={{ ...inp, minHeight: 70 }} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button style={btnMagenta} disabled={!ready} onClick={save}>Save lead</button>
          <button style={btnDark} disabled={busy} onClick={() => setEdit(null)}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Toast msg={toast} />
      {status}
      {booking&&phase==='ready'&&<section style={{...card,overflowWrap:'anywhere'}}>
        <h3 style={h3}>{booking.org||booking.name} · {booking.type}</h3>
        <p>{booking.event_brief||'Review the original request in Bookings.'}</p>
        <p>{existing?'This enquiry already has a lead.':'Check for an existing lead before saving. Saving shares the contact and planning summary with pipeline staff. The original message stays in Bookings.'}</p>
        <button type="button" style={btnMagenta} disabled={!ready} onClick={()=>{setBaseline(existing||null);setEdit(existing?
          {...EMPTY,...existing}:{...EMPTY,...planFromBooking(booking)});}}>{!ready?'Checking leads…':existing?'Open linked lead':'Prepare lead'}</button>{' '}
        <button type="button" style={btnSmall} onClick={clearBooking}>Dismiss</button>
      </section>}
      <div style={{ ...card, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <h3 style={{ ...h3, marginBottom: 0 }}>BOOKING PIPELINE {phase==='ready'?('('+rows.length+')'):''}</h3>
        <div style={{ flex: 1 }} />
        <SearchBox value={qy} onChange={setQy} placeholder="Search leads..." />
        <select style={{...inp,width:'auto',maxWidth:'100%'}} aria-label="Partnership milestone" value={milestone} onChange={e=>filterBy(e.target.value)}>
          <option value="">All leads</option>{milestones.map(step=><option key={step}>{step}</option>)}
        </select>
        <button style={btnMagenta} disabled={!ready} onClick={()=>{setBaseline(null);setEdit({...EMPTY,partnership:{milestone:milestones[0]}});}}>+ Partnership</button>
        <button style={btn} disabled={!ready} onClick={() => {setBaseline(null);setEdit({ ...EMPTY });}}>+ New lead</button>
      </div>

      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, alignItems: 'flex-start' }}>
        {phase==='ready'&&STAGES.map((stage) => (
          <div key={stage} style={{ ...card, minWidth: 250, width: 250, flexShrink: 0, padding: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ width: 10, height: 10, borderRadius: 10, background: STAGE_COLORS[stage], border: '1px solid #111' }} />
              <b style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.05em' }}>{stage}</b>
              <span style={{ fontSize: 12, color: '#888' }}>({byStage.get(stage)!.length})</span>
              {stage === 'new' && byStage.get('new')!.length > 0 && (
                <button style={{ ...btnSmall, padding: '3px 7px', marginLeft: 'auto', background: selectedNew.size ? OC.magenta : '#fff', color: selectedNew.size ? '#fff' : '#111' }}
                  disabled={!ready || !selectedNew.size} title="Mark selected new leads as contacted" onClick={bulkMarkContacted}>
                  Mark contacted ({selectedNew.size})
                </button>
              )}
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {byStage.get(stage)!.map((l) => (
                <div key={l.id} style={{ border: '1px solid #ddd', borderRadius: 10, padding: 8, fontSize: 13, background: '#fff' }}>
                  {stage === 'new' && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 11, color: '#666', cursor: 'pointer' }}>
                      <input type="checkbox" checked={selectedNew.has(l.id)} onChange={() => toggleSelectedNew(l.id)} /> select
                    </label>
                  )}
                  <b>{l.org || l.name}</b>
                  {l.org && <div style={{ fontSize: 12, color: '#666' }}>{l.name}</div>}
                  {l.phone && <div style={{ marginTop: 2 }}><a href={waLink(l.phone)} target="_blank" rel="noopener" style={{ color: OC.green, fontWeight: 700, fontSize: 12 }}>{l.phone}</a></div>}
                  {l.partnership&&<p style={{fontSize:13,overflowWrap:'anywhere'}}><strong>{l.partnership.programme}</strong> · {l.partnership.milestone}<br/>{l.partnership.next}</p>}
                  {l.note && <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{l.note.slice(0, 90)}</div>}
                  {stage === 'lost' && l.lost_reason && <div style={{ marginTop: 4 }}><Chip text={l.lost_reason} bg="#FBE9E7" color={OC.red} /></div>}
                  {l.event_id && <div style={{ marginTop: 4 }}><Chip text={'event #' + l.event_id} bg="#EFE7EC" color={OC.magenta} /></div>}
                  <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
                    {stage !== 'lost' && stage !== 'new' && <button style={{ ...btnSmall, padding: '3px 7px', background: '#fff' }} disabled={!ready} title="Move back" onClick={() => move(l, -1)}>&lt;</button>}
                    {stage !== 'lost' && stage !== 'completed' && <button style={{ ...btnSmall, padding: '3px 7px' }} disabled={!ready} title="Move forward" onClick={() => move(l, 1)}>&gt;</button>}
                    {(stage === 'confirmed' || stage === 'contracted') && !l.event_id && (
                      <button style={{ ...btnSmall, padding: '3px 7px', background: OC.magenta, color: '#fff' }} disabled={!ready} onClick={() => convert(l)}>To event</button>
                    )}
                    {stage !== 'lost' && stage !== 'completed' && (
                      <button style={{ ...btnSmall, padding: '3px 7px', background: '#FBE9E7', color: OC.red }} disabled={!ready} onClick={() => { setLosing(l); setLostReason(LOST_REASONS[0]); }}>Lost</button>
                    )}
                    <button style={{ ...btnSmall, padding: '3px 7px', background: '#fff' }} disabled={!ready} onClick={() => {setBaseline(l);setEdit({ partnership:l.partnership,id: l.id, name: l.name, org: l.org, phone: l.phone, email: l.email, note: l.note, stage: l.stage });}}>Edit</button>
                    <button style={{ ...btnSmall, padding: '3px 7px', background: '#111', color: '#fff' }} disabled={!ready||!!l.event_id} title={l.event_id?'Linked event history must be preserved':'Delete unlinked lead'} onClick={async () => {
                      if (!confirm('Permanently delete this lead? This cannot be undone.')) return;
                      await mutate('lead.delete',{id:l.id,expectedRevision:l.revision},fresh=>unchanged(l,fresh),(ack,fresh)=>sameId(ack.id,l.id)&&ack.revision===l.revision&&!fresh.some(r=>sameId(r.id,l.id)));
                    }}>x</button>
                  </div>
                </div>
              ))}
              {!byStage.get(stage)!.length && <div style={{ fontSize: 12, color: '#bbb', textAlign: 'center', padding: '10px 0' }}>empty</div>}
            </div>
          </div>
        ))}
      </div>

      {losing && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ ...card, width: '100%', maxWidth: 360 }}>
            <h3 style={h3}>MARK LOST</h3>
            <div style={{ fontSize: 13, marginBottom: 10 }}>{losing.org || losing.name}: why was it lost?</div>
            <select style={inp} value={lostReason} onChange={(e) => setLostReason(e.target.value)}>
              {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
            </select>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button style={{ ...btnMagenta, background: OC.red }} disabled={!ready} onClick={markLost}>Mark lost</button>
              <button style={btnDark} disabled={busy} onClick={() => setLosing(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
