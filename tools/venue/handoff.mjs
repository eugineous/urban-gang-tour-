// Isolated rehearsal only. No HTTP interface or production credentials.
import {createHash,randomUUID,sign} from 'node:crypto';
import {authenticate,ticketDigest} from './manifest.mjs';
import {tourGateStatuses,marketplaceGateStatuses} from '../../lib/shared/gate-events.ts';

export async function handoff(pool,{event,hub,operation,cloudKey,signingKey,maxStaleMs}) {
 const client=await pool.connect();
 try {
  await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
  await client.query("SET LOCAL lock_timeout='5s'");
  const {rows:[guard]}=await client.query(`
   SELECT 1 FROM pg_trigger WHERE tgrelid='tickets'::regclass AND tgname='fence_admission'
   AND tgenabled IN ('O','A') AND current_setting('session_replication_role')='origin'
   AND inet_server_addr() IS NULL`);
  if(!guard)throw Error('missing_local_fence');
  await client.query('INSERT INTO venue_authority(event_id) VALUES($1) ON CONFLICT DO NOTHING',[event]);
  const {rows:[previous]}=await client.query('SELECT * FROM venue_authority WHERE event_id=$1 FOR UPDATE',[event]);
  const market=event.startsWith('mkt-');
  const table=market?'marketplace_events':'tour_events';
  const {rows:[show]}=await client.query('SELECT status FROM '+table+' WHERE id=$1 FOR SHARE',[event]);
  if(!(market?marketplaceGateStatuses:tourGateStatuses).includes(show?.status))throw Error('event_not_open');

  let envelope=previous.envelope;
  let epoch=previous.epoch;
  if(previous.phase==='cloud'){
   epoch++;
   await client.query(`UPDATE venue_authority SET phase='preparing',epoch=$2,operation=$3,hub=$4
     WHERE event_id=$1`,[event,epoch,operation,hub]);
   // Read a fresh statement snapshot AFTER taking the fence. Avoid ticket
   // row locks here since a waiting gate may already hold one.
   const {rows}=await client.query(`
    SELECT t.code, CASE
     WHEN t.voided_at IS NOT NULL THEN 'void'
     WHEN t.used_at IS NOT NULL THEN 'used'
     WHEN o.status IN ('paid','fulfilled') OR
      (o.status='partially_refunded' AND to_jsonb(o)->>'ticket_refund_policy'='allocated')
      THEN 'eligible' ELSE 'void' END AS state
    FROM tickets t LEFT JOIN orders o ON t.order_id=o.id
    WHERE coalesce(t.marketplace_event_id,t.event_id)=$1 AND (t.marketplace_event_id IS NOT NULL)=$2
    ORDER BY t.code LIMIT 100001`,[event,market]);
   if(!rows.length||rows.length>100000)throw Error('invalid_roster_size');
   const records=rows.map(({code,state})=>({ticket:ticketDigest(event,code),state}));
   const issued=Date.now();
   const payload=JSON.stringify({version:1,phase:'local',event,hub,epoch,manifest:randomUUID(),
    watermark:randomUUID(),issued,expires:issued+maxStaleMs,records,
    recordDigest:createHash('sha256').update(JSON.stringify(records)).digest('hex')});
   envelope={payload,signature:sign(null,Buffer.from(payload),signingKey).toString('base64url')};
   await client.query("UPDATE venue_authority SET phase='local', envelope=$2 WHERE event_id=$1",[event,envelope]);
  }else if(previous.phase!=='local'||previous.operation!==operation||previous.hub!==hub){
   throw Error('authority_conflict');
  }
  const manifest=authenticate(envelope,{cloudKey,event,hub,epoch,maxStaleMs});
  if(Date.now()>=manifest.expires)throw Error('expired_manifest');
  await client.query('COMMIT');
  return envelope;
 }catch(error){
  await client.query('ROLLBACK').catch(()=>{});
  throw error;
 }finally{client.release()}
}
