// No DDL, data repair, or cascading deletion of finance/history records.
// Keep all checks and the actor-scoped audit in one request-scoped transaction.
export class EventDeleteError extends Error {
 code:string;status:number;
 constructor(code:string,status=409){super(code);this.code=code;this.status=status;}
}
type QueryClient={query<T=any>(sql:string,params?:any[]):Promise<{rows:T[]}>};
export function parseEventDeleteId(raw:unknown):number {
 if(!(typeof raw==='number'||typeof raw==='string'&&/^\d+$/.test(raw)))throw new EventDeleteError('invalid_event_id',400);
 const id=Number(raw);
 if(!Number.isSafeInteger(id)||id<1||id>2147483647)throw new EventDeleteError('invalid_event_id',400);
 return id;
}
// Source schema has precisely these seven inbound event_id FKs. Check the
// actual catalog, not merely source DDL: a missing/unvalidated/unexpected FK
// makes an event deletion impossible to establish as safe.
const constraintSql=`WITH expected(name) AS (VALUES
 ('ops_budgets'),('ops_documents'),('ops_payments'),('ops_crew_payouts'),
 ('ops_expenses'),('ops_checklist_items'),('ops_leads')),
 actual AS (
  SELECT c.* FROM pg_constraint c
  WHERE c.contype='f' AND c.confrelid=to_regclass('ops_events')
 ),
 validated AS (
  SELECT e.name FROM expected e JOIN actual c ON c.conrelid=to_regclass(e.name)
  JOIN pg_attribute child ON child.attrelid=c.conrelid AND child.attname='event_id' AND NOT child.attisdropped
  JOIN pg_attribute parent ON parent.attrelid=c.confrelid AND parent.attname='id' AND NOT parent.attisdropped
  WHERE c.convalidated AND c.conkey=ARRAY[child.attnum] AND c.confkey=ARRAY[parent.attnum]
 )
 SELECT (SELECT count(*)::int FROM actual) AS actual_count,
        (SELECT count(DISTINCT name)::int FROM validated) AS verified_count`;
// Only ordinary, non-inherited tables with no user-defined triggers/rules.
// FK actions may themselves issue child UPDATE/DELETE statements even when
// zero rows match, so inspect every guarded relation, not just the parent.
const relationSafetySql=`WITH expected(name) AS (VALUES
 ('ops_events'),('ops_budgets'),('ops_documents'),('ops_payments'),
 ('ops_crew_payouts'),('ops_expenses'),('ops_checklist_items'),('ops_leads'),('audit_log')),
 relations AS (SELECT c.oid,c.relkind FROM expected e JOIN pg_class c ON c.oid=to_regclass(e.name))
 SELECT (SELECT count(*)::int FROM relations WHERE relkind='r') AS ordinary_count,
 EXISTS(SELECT 1 FROM pg_inherits i JOIN relations r ON i.inhparent=r.oid OR i.inhrelid=r.oid) AS inheritance_ambiguous,
 EXISTS(SELECT 1 FROM pg_trigger t JOIN relations r ON t.tgrelid=r.oid
  WHERE NOT t.tgisinternal OR t.tgenabled NOT IN ('O','A')) AS trigger_ambiguous,
 EXISTS(SELECT 1 FROM pg_rewrite w JOIN relations r ON w.ev_class=r.oid) AS rewrite_ambiguous`;
const historySql=`SELECT (
 EXISTS(SELECT 1 FROM ops_budgets WHERE event_id=$1) OR
 EXISTS(SELECT 1 FROM ops_documents WHERE event_id=$1) OR
 EXISTS(SELECT 1 FROM ops_payments WHERE event_id=$1) OR
 EXISTS(SELECT 1 FROM ops_crew_payouts WHERE event_id=$1) OR
 EXISTS(SELECT 1 FROM ops_expenses WHERE event_id=$1) OR
 EXISTS(SELECT 1 FROM ops_checklist_items WHERE event_id=$1) OR
 EXISTS(SELECT 1 FROM ops_leads WHERE event_id=$1)
 ) AS protected`;
export async function deleteUnusedEvent(client:QueryClient,id:number,actor:string) {
 if(!actor||actor==='admin')throw new EventDeleteError('event_delete_actor_unverified',503);
 // This is a rare owner-only operation. Fixed-order SHARE ROW EXCLUSIVE
 // relation locks exclude concurrent DML and child/parent FK, trigger or
 // rewrite changes; they also serialize other guarded event deletions.
 // Obtain relation locks before the event row lock to reduce FK-writer
 // deadlocks. Timeout/permission failures are returned as unavailable.
 // READ COMMITTED sees commits that preceded lock acquisition. No
 // hosted independent-connections or cross-database guarantee.
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 try{
  await client.query("SET LOCAL lock_timeout = '3s'");
  await client.query('LOCK TABLE ops_events,ops_budgets,ops_documents,ops_payments,ops_crew_payouts,ops_expenses,ops_checklist_items,ops_leads,audit_log IN SHARE ROW EXCLUSIVE MODE');
  const event=(await client.query<{id:number}>('SELECT id FROM ops_events WHERE id=$1 FOR UPDATE',[id])).rows;
  if(event.length!==1||Number(event[0].id)!==id)throw new EventDeleteError('event_absent_review_history',404);
  const constraints=(await client.query<{actual_count:number;verified_count:number}>(constraintSql)).rows;
  if(constraints.length!==1||Number(constraints[0].actual_count)!==7||Number(constraints[0].verified_count)!==7)
   throw new EventDeleteError('event_history_constraints_unverified',503);
  const safety=(await client.query<{ordinary_count:number;inheritance_ambiguous:boolean;trigger_ambiguous:boolean;rewrite_ambiguous:boolean}>(relationSafetySql)).rows;
  if(safety.length!==1||Number(safety[0].ordinary_count)!==9||safety[0].inheritance_ambiguous!==false||safety[0].trigger_ambiguous!==false||safety[0].rewrite_ambiguous!==false)
   throw new EventDeleteError('event_history_side_effects_unverified',503);
  const history=(await client.query<{protected:boolean}>(historySql,[id])).rows;
  if(history.length!==1||typeof history[0].protected!=='boolean')throw new EventDeleteError('event_history_unverified',503);
  if(history[0].protected)throw new EventDeleteError('event_history_protected',409);
  const deleted=(await client.query<{id:number}>('DELETE FROM ops_events WHERE id=$1 RETURNING id',[id])).rows;
  if(deleted.length!==1||Number(deleted[0].id)!==id)throw new EventDeleteError('event_delete_unverified',503);
  const detail=JSON.stringify({id,event_delete_guard_version:1});
  const audit=(await client.query<{id:number;actor:string;action:string}>("INSERT INTO audit_log (actor,action,detail) VALUES ($1,'ops.event.delete',$2::jsonb) RETURNING id,actor,action",[actor,detail])).rows;
  if(audit.length!==1||audit[0].actor!==actor||audit[0].action!=='ops.event.delete'||!Number.isSafeInteger(Number(audit[0].id))||Number(audit[0].id)<=0)throw new EventDeleteError('event_delete_audit_unverified',503);
  const remaining=(await client.query('SELECT id FROM ops_events WHERE id=$1',[id])).rows;
  const auditRead=(await client.query<{id:number}>("SELECT id FROM audit_log WHERE id=$1 AND actor=$2 AND action='ops.event.delete' AND detail=$3::jsonb",[audit[0].id,actor,detail])).rows;
  if(remaining.length!==0||auditRead.length!==1||Number(auditRead[0].id)!==Number(audit[0].id))throw new EventDeleteError('event_delete_readback_unverified',503);
  await client.query('COMMIT');
  return {ok:true,id,eventDeleteGuardVersion:1};
 }catch(error){
  // Commit response loss is uncertain. Never convert a missing event into
  // successful deletion, never retry blindly, and do not re-create anything.
  await client.query('ROLLBACK').catch(()=>{});
  throw error;
 }
}
