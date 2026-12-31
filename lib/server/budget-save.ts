type Client = {query<T=any>(sql:string,args?:any[]):Promise<{rows:T[]}>;release():void};
type Pool = {connect():Promise<Client>;end():Promise<void>};
type Input = {eventId:number|null;expectedVersion:number;expectedEventRevision:string|null;header:[string,string,string|null,string];data:unknown};
export class BudgetConflict extends Error {
 readonly code:string; readonly status:number;
 constructor(code:string,status:number){super(code);this.code=code;this.status=status}
}
// Reject missing/blank/string versions, invalid event IDs, and malformed
// revision tokens before opening a database connection.
export function validBudgetExpectation(eventId:unknown,version:unknown,revision:unknown):boolean{
 if(typeof version!=="number"||!Number.isSafeInteger(version)||version<0)return false;
 if(eventId===null)return version===0&&revision===null;
 if(typeof eventId!=="number"||!Number.isSafeInteger(eventId)||eventId<=0)return false;
 return typeof revision==="string"&&revision.length<=64&&/^(?:none|[0-9]+(?:\.[0-9]+)?)$/.test(revision);
}
// All saves lock the parent event before comparing and allocating a version.
// Separate statements under READ COMMITTED see a completed competing save.
export async function saveBudgetVersion(pool:Pool,input:Input){
 let client:Client|undefined;
 try{
  if(!validBudgetExpectation(input.eventId,input.expectedVersion,input.expectedEventRevision))throw new BudgetConflict("budget_revision_required",428);
  client=await pool.connect();
  await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
  let eventId=input.eventId;
  let revision:string|undefined;
  const rev="COALESCE(EXTRACT(EPOCH FROM updated_at)::text,'none')";
  if(eventId===null){
   if(input.expectedVersion!==0||input.expectedEventRevision!==null)throw new BudgetConflict("budget_revision_mismatch",409);
   const created=await client.query<{id:number;budget_revision:string}>("INSERT INTO ops_events (name,school,event_date,distance_band) VALUES ($1,$2,$3,$4) RETURNING id,"+rev+" AS budget_revision",input.header);
   eventId=Number(created.rows[0]?.id);revision=created.rows[0]?.budget_revision;
  }else{
   const locked=await client.query<{budget_revision:string}>("SELECT "+rev+" AS budget_revision FROM ops_events WHERE id=$1 FOR UPDATE",[eventId]);
   if(!locked.rows.length)throw new BudgetConflict("event_not_found",404);
   if(locked.rows[0].budget_revision!==input.expectedEventRevision)throw new BudgetConflict("budget_event_changed",409);
   const current=await client.query<{version:number}>("SELECT COALESCE(MAX(version),0) AS version FROM ops_budgets WHERE event_id=$1",[eventId]);
   const latest=Number(current.rows[0]?.version);
   if(!Number.isSafeInteger(latest)||latest!==input.expectedVersion)throw new BudgetConflict("budget_version_changed",409);
   const changed=await client.query<{budget_revision:string}>("UPDATE ops_events SET name=COALESCE(NULLIF($1,''),name),school=$2,event_date=COALESCE($3,event_date),distance_band=$4,updated_at=clock_timestamp() WHERE id=$5 RETURNING "+rev+" AS budget_revision",[...input.header,eventId]);
   revision=changed.rows[0]?.budget_revision;
  }
  if(eventId===null||!Number.isSafeInteger(eventId)||eventId<=0||typeof revision!=="string")throw Error("budget_event_unverified");
  const inserted=await client.query<{id:number;version:number;created_at:string}>("INSERT INTO ops_budgets (event_id,version,data) VALUES ($1,$2,$3) RETURNING id,version,created_at",[eventId,input.expectedVersion+1,JSON.stringify(input.data)]);
  const row=inserted.rows[0];
  if(!row||Number(row.version)!==input.expectedVersion+1||!Number.isSafeInteger(Number(row.id))||Number(row.id)<=0)throw Error("budget_version_unverified");
  await client.query("COMMIT");
  return {eventId,row,eventRevision:revision};
 }catch(error){
  if(client)await client.query("ROLLBACK").catch(()=>{});
  throw error;
 }finally{
  if(client)client.release();
  await pool.end().catch(()=>{});
 }
}
