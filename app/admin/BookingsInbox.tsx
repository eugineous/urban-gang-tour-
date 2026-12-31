'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {enquiryLookup} from '@/lib/shared/enquiry-reference';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';
import {ContactEmail,ContactPhone} from './ContactActions';
import GmailConnectButton from './GmailConnectButton';
import {useReplyDraft} from '@/lib/client/use-reply-draft';
import ReplyDraftStatus from './ReplyDraftStatus';

const C = { pink: '#E6218C', yellow: '#FFD400', cyan: '#21C7E6', ink: '#111', green: '#1F8A5B' };
const card: React.CSSProperties = { background: '#fff', border: '1px solid #ddd', borderRadius: 14, boxShadow: 'none' };
const field: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid #ddd', borderRadius: 10, fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' };
const button: React.CSSProperties = { background: C.yellow, color: '#111', fontWeight: 800, fontSize: 13, padding: '9px 14px', border: '1px solid #ddd', borderRadius: 10, boxShadow: 'none', cursor: 'pointer' };

function formatDate(value: string) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatPlainDate(value: string) {
  if (!value) return '';
  const raw = String(value).slice(0, 10);
  const date = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString('en-KE', { dateStyle: 'medium', timeZone: 'UTC' });
}

function formatAttendance(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n.toLocaleString('en-KE') : '';
}

export default function BookingsInbox({
  rows, cursor, extend, readState="ready", onRetry,
  onPlan,
  googleClientId,
  onChanged,
  say,
}: {
  rows: any[];
  readState?: "loading"|"ready"|"unavailable";
  onRetry?: ()=>void;
  cursor?: string|null;
  extend?: (kind:'before'|'reference',value:string)=>Promise<boolean>;
  onPlan?: (id:string)=>void;
  googleClientId: string;
  onChanged: (id:string) => void;
  say: (message: string) => void;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [category,setCategory]=useState('');
  const [query, setQuery] = useState('');
  const [loading,setLoading]=useState(false);
  const [notice,setNotice]=useState('');
  const reference=enquiryLookup(query);
  async function retrieve(kind:'before'|'reference',value:string){
    if(!extend||loading)return;
    setLoading(true);setNotice('');
    try{
      const found=await extend(kind,value);
      if(kind==='reference'){
        if(found){setStatus('all');setCategory('');setSelectedId(value);setQuery(value)}
        else setNotice('No enquiry found for that reference.');
      }
    }catch{setNotice('Could not load enquiries. Try again.')}
    finally{setLoading(false)}
  }
  const [status, setStatus] = useState('open');
  const [replies, setReplies] = useState<any[]>([]);
  const [gmailRefresh,setGmailRefresh]=useState(0);
  const [historyRefresh,setHistoryRefresh]=useState(0);
  const [gmailRead,setGmailRead]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [replyRead,setReplyRead]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [replyReadyId,setReplyReadyId]=useState('');
  const [gmail, setGmail] = useState<{ connected: boolean; email?: string }>({ connected: false });
  const [sending, setSending] = useState(false);
  const [statusBusy,setStatusBusy]=useState(false);
  const statusPending=useRef(false);
  const pending=useRef(false),selection=useRef('');

  const shown = useMemo(() => rows.filter((row) => {
    const matchesQuery = reference ? row.id===reference : !query || JSON.stringify(row).toLowerCase().includes(query.toLowerCase());
    const matchesStatus = status === 'all'
      || (status === 'open' ? !['confirmed', 'closed'].includes(row.status) : row.status === status);
    return matchesQuery && matchesStatus && (!category||row.type===category);
  }).sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||String(a.id).localeCompare(String(b.id))), [rows, query, status, category, reference]);
  const selected = shown.find((row) => row.id === selectedId) || shown[0] || null;
  const details=selected?[
    selected.preferred_date?`Preferred date: ${formatPlainDate(selected.preferred_date)}`:'',
    selected.expected_attendance?`Expected attendance: ${formatAttendance(selected.expected_attendance)}`:'',
    selected.event_brief?`Brief: ${selected.event_brief}`:'',
  ].filter(Boolean).join('\n'):'';
  const defaults={subject:`Re: ${selected?.type||'Your booking'} — Urban Gang Tour`,body:selected?`Hi ${String(selected.name||'').split(' ')[0]||'there'},\n\nThanks for reaching out about ${selected.type||'working with Urban Gang Tour'}. We have received your request${details?` with these details:\n\n${details}`:''}.\n\nWe will review the date, venue, audience size and production needs before confirming anything in writing.\n\nBest,\nUrban Gang Tour`:''};
  const draft=useReplyDraft('booking',selected?.id||'',defaults);
  const {subject,body}=draft.entry||defaults;


  useEffect(() => {
    if (!shown.some(row=>row.id===selectedId) && shown[0]) setSelectedId(shown[0].id);
  }, [selectedId, shown]);

  useEffect(() => {
    setGmailRead('loading');
    const controller=new AbortController();
    fetchWithTimeout('/api/admin/gmail',{signal:controller.signal}).then(async (r) => {if(!r.ok)throw Error();return r.json()}).then((data) => {
      if(data.error||typeof data.connected!=='boolean')throw Error();
      if(!controller.signal.aborted){setGmail({ connected: data.connected, email: data.email });setGmailRead('ready');}
    }).catch(()=>{if(!controller.signal.aborted){setGmailRead('unavailable');say('Could not check Gmail. Existing drafts are kept.');}});
    return()=>controller.abort();
  }, [gmailRefresh]);

  useEffect(() => {
    if (!selected) return;
    selection.current=selected.id;
    const controller=new AbortController();setReplies([]);setReplyRead('loading');setReplyReadyId('');
    fetchWithTimeout(`/api/admin/bookings/reply?id=${encodeURIComponent(selected.id)}`,{signal:controller.signal})
      .then(async r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{if(!Array.isArray(data.replies))throw Error();if(!controller.signal.aborted){setReplies(data.replies);setReplyRead('ready');setReplyReadyId(selected.id)}}).catch(()=>{if(!controller.signal.aborted){setReplyRead('unavailable');say('Reply history could not load. Your draft is kept.')}});
    return()=>controller.abort();
  }, [selected?.id,historyRefresh]);

  const changeStatus = async (next: string) => {
    if (readState!=='ready'||!selected||statusPending.current) return;
    statusPending.current=true;setStatusBusy(true);
    try{
    const response = await fetchWithTimeout('/api/admin/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'bookingStatus', data: { id: selected.id, status: next } }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok||!data.ok) say('Booking status was not confirmed. Your saved draft is unchanged.');
    else { say('Booking updated'); onChanged(selected.id); }
    }catch{say('Could not confirm the booking status. Refresh before retrying. Your draft is kept.')}
    finally{statusPending.current=false;setStatusBusy(false)}
  };

  const sendReply=async()=>{
    if(readState!=='ready'||gmailRead!=='ready'||replyRead!=='ready'||!gmail.connected||!selected||replyReadyId!==selected.id||!body.trim()||pending.current)return;
    const booking=selected,sentSubject=subject,sentBody=body;
    pending.current=true;setSending(true);

    try{
      if(!await draft.store.save(booking.id,true)){say('Save your draft before sending. Your text is kept.');return}
      const requestId=draft.store.sendReference(booking.id,{subject:sentSubject,body:sentBody});if(!requestId){say('Your draft changed while saving. Review it before sending.');return}
      const response=await fetchWithTimeout('/api/admin/bookings/reply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:booking.id,subject:sentSubject,body:sentBody,requestId})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||data.ok!==true){say(data.error==='gmail_not_connected'?'Connect Gmail before sending. Your draft is kept.':data.error==='gmail_send_outcome_unknown'?'Gmail acceptance is unconfirmed. Check Gmail Sent before retrying. Your draft and send reference are kept.':'Reply not confirmed. Your draft is kept; check Gmail Sent before retrying.');return}
      const cleared=await draft.store.clear(booking.id,{subject:sentSubject,body:sentBody});
      if(selection.current===booking.id){setReplies(current=>current.some(row=>row.id===data.id)?current:[...current,{id:data.id,sender:gmail.email||'Gmail',recipient:booking.email,subject:sentSubject,body:sentBody,created_at:new Date().toISOString()}])}
      say(cleared?'Gmail accepted your reply. Delivery is not yet confirmed.':'Gmail accepted the reply, but clearing its saved draft is unconfirmed. Check Sent before sending again.');onChanged(booking.id);
    }catch{say('Could not confirm Gmail acceptance. Your draft is kept. Check Gmail Sent before retrying.')}
    finally{pending.current=false;setSending(false)}
  };

  const selectedDetails = selected ? [
    ['Preferred date', formatPlainDate(selected.preferred_date)],
    ['Expected attendance', formatAttendance(selected.expected_attendance)],
    ['Event brief', selected.event_brief],
    ['Source', selected.source],
  ].filter(([, value]) => String(value || '').trim()) : [];

  if(readState!=='ready')return <div className="cr-panel" role="status">{readState==='loading'?'Loading booking records…':'Booking records unavailable. Existing enquiries and saved drafts have not been removed.'}{readState==='unavailable'&&onRetry&&<button type="button" style={button} onClick={onRetry}>Retry bookings</button>}</div>;

  return (
    <div>
      <div style={{ ...card, padding: 16, marginBottom: 14, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: "min(100%, 240px)" }}>
          <div style={{ fontFamily: 'inherit', fontSize: 22 }}>BOOKING DESK</div>
          <div style={{ fontSize: 12, color: '#666' }}>Review requests, reply from Gmail, and keep every decision in one place.</div>
        </div>
        {gmailRead!=='ready'?<div role="status">{gmailRead==='loading'?'Checking Gmail…':'Gmail connection status unavailable.'}{gmailRead==='unavailable'&&<button type="button" style={button} onClick={()=>setGmailRefresh(n=>n+1)}>Retry Gmail status</button>}</div>:gmail.connected
          ? <div style={{ border: '1px solid #ddd', borderRadius: 999, padding: '7px 11px', background: '#DDF6E8', fontSize: 12, fontWeight: 800 }}>Gmail connected · {gmail.email}</div>
          : <GmailConnectButton clientId={googleClientId} onConnected={(email) => {setGmail({ connected: true, email });setGmailRead('ready')}} />}
        <a href="/api/admin/export?kind=bookings" style={{ ...button, textDecoration: 'none', background: '#fff' }}>Export CSV</a>
      </div>

      <div className="admin-split">
        <section style={{ ...card, overflow: 'hidden' }}>
          <div style={{ padding: 12, borderBottom: '3px solid #111', display: 'grid', gap: 8 }}>
            <select aria-label="Enquiry type" style={field} value={category} onChange={e=>setCategory(e.target.value)}>
              <option value="">All enquiries</option>
              {Array.from(new Set(rows.map(row=>row.type).filter(Boolean))).sort().map(type=><option key={type}>{type}</option>)}
            </select>
            <input aria-label="Search bookings" style={field} placeholder="Name, school or reference" disabled={loading} value={query} onChange={(event) => {setNotice('');setQuery(event.target.value)}} />
            {extend&&reference&&<button type="button" style={button} disabled={loading} onClick={()=>void retrieve('reference',reference)}>Find reference in all enquiries</button>}
            {cursor&&!reference&&<small>Searching {rows.length} loaded enquiries. Paste a full reference to search all dates.</small>}
            {(notice||loading)&&<div role="status">{loading?'Loading enquiries…':notice}</div>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {['open', 'new', 'review', 'replied', 'confirmed', 'closed', 'all'].map((value) => (
                <button key={value} type="button" onClick={() => setStatus(value)} style={{ ...button, padding: '6px 9px', boxShadow: 'none', background: status === value ? C.pink : '#fff', color: status === value ? '#fff' : '#111' }}>{value}</button>
              ))}
            </div>
          </div>
          <div style={{ maxHeight: 720, overflowY: 'auto' }}>
            {shown.map((row) => (
              <button key={row.id} type="button" onClick={() => setSelectedId(row.id)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: 14, border: 0, borderBottom: '1px solid #ddd', background: selected?.id === row.id ? '#FFF4FA' : '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <strong style={{ flex: 1, fontSize: 14 }}>{row.name}</strong>
                  <span style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', background: row.status === 'new' ? C.yellow : '#eee', borderRadius: 999, padding: '3px 7px' }}>{row.status}</span>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.pink, marginTop: 3 }}>{row.type}{row.event_brief?' · '+row.event_brief.split(' | ')[0].slice(0,60):''}{row.org ? ` · ${row.org}` : ''}</div>
                {(row.preferred_date || row.expected_attendance) && (
                  <div style={{ fontSize: 11, color: '#555', marginTop: 4 }}>
                    {[formatPlainDate(row.preferred_date), formatAttendance(row.expected_attendance) ? `${formatAttendance(row.expected_attendance)} expected` : ''].filter(Boolean).join(' · ')}
                  </div>
                )}
                <div style={{ fontSize: 11, color: '#777', marginTop: 4 }}>{formatDate(row.created_at)}</div>
                <div style={{ fontSize: 12, color: '#444', marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.message}</div>
              </button>
            ))}
            {!shown.length && <div style={{ padding: 20, fontSize: 13, color: '#666' }}>No bookings match this view.</div>}
            {cursor&&extend&&!reference&&<button type="button" style={{...button,width:'100%',minHeight:44}} disabled={loading} onClick={()=>void retrieve('before',cursor)}>Load older enquiries</button>}
          </div>
        </section>

        <section style={{ ...card, padding: 18, minWidth: 0 }}>
          {!selected ? <div style={{ color: '#666' }}>Select a booking to open it.</div> : <>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: "min(100%, 220px)" }}>
                <div style={{ color: C.pink, fontSize: 12, fontWeight: 900, textTransform: 'uppercase' }}>{selected.type}</div>
                <div style={{fontSize:12,overflowWrap:'anywhere'}}>Reference {selected.id}</div>
                <h2 style={{ fontFamily: 'inherit', fontSize: 28, margin: '3px 0' }}>{selected.name}</h2>
                <div style={{ fontSize: 13, color: '#666' }}>{selected.org || 'No organisation supplied'} · {formatDate(selected.created_at)}</div>
              </div>
              <select aria-label="Booking status" disabled={statusBusy} style={{ ...field, width: 150 }} value={selected.status} onChange={(event) => changeStatus(event.target.value)}>
                {['new', 'review', 'replied', 'confirmed', 'closed'].map((value) => <option key={value}>{value}</option>)}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
              {onPlan&&<button type="button" style={button} onClick={()=>onPlan(selected.id)}>Review in pipeline →</button>}
              <ContactEmail value={selected.email}/>
              {selected.phone&&<ContactPhone value={selected.phone}/>}
            </div>

            {selectedDetails.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 10, margin: '8px 0 16px' }}>
                {selectedDetails.map(([label, value]) => (
                  <div key={label} style={{ border: '1px solid #ddd', borderRadius: 10, padding: 10, background: '#FFF8D8' }}>
                    <div style={{ fontSize: 10, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '.06em', color: '#666' }}>{label}</div>
                    <div style={{ marginTop: 4, fontSize: 14, fontWeight: 800, lineHeight: 1.35 }}>{value}</div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ border: '1px solid #ddd', borderRadius: 12, padding: 14, background: '#F8F8F8', whiteSpace: 'pre-wrap', lineHeight: 1.55, fontSize: 14 }}>{selected.message || 'No message supplied.'}</div>

            {(replyRead!=='ready'||replyReadyId!==selected.id)&&<p role="status">{replyRead==='loading'||replyRead==='ready'?'Loading reply history…':'Reply history unavailable. Sending is paused until history can be checked.'}{replyRead==='unavailable'&&<button type="button" style={button} onClick={()=>setHistoryRefresh(n=>n+1)}>Retry reply history</button>}</p>}
            {replyRead==='ready'&&replyReadyId===selected.id&&replies.length > 0 && <div style={{ marginTop: 18 }}>
              <div style={{ fontFamily: 'inherit', fontSize: 16, marginBottom: 8 }}>REPLY HISTORY</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {replies.map((reply) => <div key={reply.id} style={{ borderLeft: `4px solid ${C.cyan}`, padding: '8px 12px', background: '#F3FBFD', fontSize: 12 }}>
                  <div style={{ fontWeight: 800 }}>{reply.subject}</div>
                  <div style={{ color: '#777', margin: '2px 0 6px' }}>{reply.sender} → {reply.recipient} · {formatDate(reply.created_at)}</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{reply.body}</div>
                </div>)}
              </div>
            </div>}

            <div style={{ marginTop: 20, borderTop: '3px solid #111', paddingTop: 16 }}>
              <div style={{ fontFamily: 'inherit', fontSize: 18, marginBottom: 8 }}>REPLY FROM GMAIL</div>
              {gmailRead==='ready'&&!gmail.connected && <div style={{ background: '#FFF6CC', border: '1px solid #ddd', borderRadius: 10, padding: 12, marginBottom: 10, fontSize: 12 }}>Connect Gmail above to send without leaving the Control Room.</div>}
              <div style={{ display: 'grid', gap: 8 }}>
                <input style={field} value={subject} onChange={(event) => draft.edit({subject:event.target.value})} aria-label="Reply subject" />
                <textarea style={{ ...field, minHeight: 180, resize: 'vertical' }} value={body} onChange={(event) => draft.edit({body:event.target.value})} aria-label="Reply message" />
                <ReplyDraftStatus entry={draft.entry} onSave={()=>void draft.store.save(selected.id,true)} onClear={()=>{if(confirm('Clear this private draft? This does not cancel or resend an email.'))void draft.store.clear(selected.id)}} onRetry={()=>void draft.store.load(selected.id,defaults)}/>
                <button type="button" style={{ ...button, background: C.ink, color: C.yellow, justifySelf: 'start', opacity: gmailRead!=='ready'||replyRead!=='ready'||replyReadyId!==selected.id||!gmail.connected || sending ? .6 : 1 }} disabled={gmailRead!=='ready'||replyRead!=='ready'||replyReadyId!==selected.id||!gmail.connected || sending || !body.trim()} onClick={sendReply}>{sending ? 'Sending…' : 'Send reply'}</button>
              </div>
            </div>
          </>}
        </section>
      </div>
    </div>
  );
}
