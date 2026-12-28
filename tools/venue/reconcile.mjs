// Rehearsal only. The caller supplies independently provisioned keys, never
// keys from the incoming report. No transport or operator authentication here.
import {digest,ticketDigest,verifyClosure} from './manifest.mjs';
import {lockedAuthority,fingerprint} from './handoff.mjs';

function verified(state,config,closure){
 if(state.hub_pin!==fingerprint(config.hubKey))throw Error('wrong_hub_key');
 return verifyClosure(closure,state.envelope,config,config.hubKey);
}

export function receive(pool,config,closure){
 const {event,epoch}=config;
 return lockedAuthority(pool,event,async(db,state)=>{
  if(state.epoch!==epoch||!['local','reconciling'].includes(state.phase))throw Error('wrong_epoch');
  verified(state,config,closure);
  const receipt=digest(closure.payload);
  if(state.phase==='reconciling'){
   const prior=await db.query('SELECT receipt FROM venue_reports WHERE event_id=$1 AND epoch=$2',[event,epoch]);
   if(prior.rows[0]?.receipt!==receipt)throw Error('conflicting_closure');
  }else{
   await db.query(`INSERT INTO venue_reports(event_id,epoch,operation,envelope,closure,receipt)
    VALUES($1,$2,$3,$4,$5,$6)`,[event,epoch,state.operation,state.envelope,
     {payload:closure.payload,signature:closure.signature},receipt]);
   await db.query("UPDATE venue_authority SET phase='reconciling' WHERE event_id=$1",[event]);
  }
  return receipt;
 });
}

export function acknowledge(pool,config,receipt){
 const {event,epoch}=config;
 return lockedAuthority(pool,event,async(db,state)=>{
  const {rows:[report]}=await db.query(`SELECT r.closure,a.outcome FROM venue_reports r
    LEFT JOIN venue_acknowledgements a USING(event_id,epoch)
    WHERE r.event_id=$1 AND r.epoch=$2 AND r.receipt=$3`,[event,epoch,receipt]);
  if(!report||digest(report.closure.payload)!==receipt)throw Error('unknown_receipt');
  if(report.outcome)return report.outcome;
  if(state.phase!=='reconciling'||state.epoch!==epoch)throw Error('wrong_epoch');
  const {records}=verified(state,config,report.closure);
  const accepted=records.filter(row=>row.outcome==='admitted');
  // Never persist the digest-to-code mapping in the venue tables.
  const {rows}=await db.query(`SELECT code FROM tickets WHERE coalesce(marketplace_event_id,event_id)=$1
    AND (marketplace_event_id IS NOT NULL)=$2 LIMIT 100001`,[event,event.startsWith('mkt-')]);
  if(rows.length>100000)throw Error('invalid_roster_size');
  const codes=new Map(rows.map(({code})=>[ticketDigest(event,code),code]));
  const changes=accepted.map(({ticket,at})=>{
   const code=codes.get(ticket);
   if(!code)throw Error('missing_ticket');
   return {code,at:new Date(at).toISOString()};
  });
  // Lock tickets and payment state before writing. A waiting online scan
  // can already hold a ticket lock, so abort cleanly instead of deadlocking.
  const current=await db.query(`SELECT t.code,t.used_at,t.voided_at,
    (o.status IN ('paid','fulfilled') OR (o.status='partially_refunded'
      AND to_jsonb(o)->>'ticket_refund_policy'='allocated')) AS paid
    FROM tickets t JOIN orders o ON o.id=t.order_id
    WHERE t.code=ANY($1::text[]) AND coalesce(t.marketplace_event_id,t.event_id)=$2
    AND (t.marketplace_event_id IS NOT NULL)=$3
    FOR UPDATE OF t NOWAIT FOR SHARE OF o NOWAIT`,[changes.map(c=>c.code),event,event.startsWith('mkt-')]);
  if(current.rowCount!==changes.length||current.rows.some(row=>row.used_at))throw Error('admission_conflict');
  const exceptions=current.rows.filter(row=>!row.paid||row.voided_at)
   .map(row=>({ticket:ticketDigest(event,row.code),reason:row.voided_at?'void':'payment_changed'}));
  // The trigger sees our own update. Other gates cannot observe cloud
  // until every consumption and the acknowledgement commit together.
  await db.query("UPDATE venue_authority SET phase='cloud' WHERE event_id=$1",[event]);
  const written=await db.query(`UPDATE tickets t SET used_at=x.at,used_by='venue'
    FROM jsonb_to_recordset($1::jsonb) AS x(code text,at timestamptz)
    WHERE t.code=x.code AND t.used_at IS NULL`,[JSON.stringify(changes)]);
  if(written.rowCount!==changes.length)throw Error('incomplete_import');
  const outcome={epoch,receipt,scans:records.length,admitted:changes.length,exceptions};
  await db.query('INSERT INTO venue_acknowledgements(event_id,epoch,outcome) VALUES($1,$2,$3)',[event,epoch,outcome]);
  return outcome;
 });
}
