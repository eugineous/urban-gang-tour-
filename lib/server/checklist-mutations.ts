// Checklist records are small and low-volume. Serialize checklist mutations
// across clients in a short transaction; reads never create template records.
import { db } from './db';
type Failure={ok:false;error:string;status:number};
type Success={ok:true;data:Record<string,unknown>;audit:Record<string,unknown>};
type Result=Success|Failure;
const invalid=():Failure=>({ok:false,error:'invalid_checklist_state',status:400});
const conflict=():Failure=>({ok:false,error:'checklist_conflict',status:409});
const good=(data:Record<string,unknown>,audit:Record<string,unknown>):Success=>({ok:true,data:{ok:true,...data},audit});
const integer=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;
const label=(value:unknown)=>typeof value==='string'&&value.trim().length>0&&value.length<=300;
const timestamp=(value:unknown)=>value===null||(typeof value==='string'&&value.length<=50&&Number.isFinite(Date.parse(value)));
type Query=(sql:string,params?:any[])=>Promise<any[]>;
// Export the shared SQL so the isolated PGlite fixture executes the exact
// statements used by the retained production route, without any live DB.
export const CHECKLIST_SQL={
  templateUpdate:'UPDATE ops_checklist_templates SET label=$1 WHERE id=$2 AND label=$3 RETURNING *',
  templateDelete:'DELETE FROM ops_checklist_templates WHERE id=$1 AND label=$2 RETURNING id',
  templateAdd:`INSERT INTO ops_checklist_templates(label,sort)
    SELECT $1, COALESCE((SELECT MAX(sort) FROM ops_checklist_templates),0)+1
    WHERE NOT EXISTS(SELECT 1 FROM ops_checklist_templates WHERE label=$1) RETURNING *`,
  itemAdd:`INSERT INTO ops_checklist_items(event_id,label,sort)
    SELECT $1,$2,COALESCE((SELECT MAX(sort) FROM ops_checklist_items WHERE event_id=$1),0)+1
    WHERE EXISTS(SELECT 1 FROM ops_events WHERE id=$1)
    AND NOT EXISTS(SELECT 1 FROM ops_checklist_items WHERE event_id=$1 AND label=$2) RETURNING *`,
  itemSet:`UPDATE ops_checklist_items SET done_at=CASE WHEN $1::boolean THEN now() ELSE NULL END
    WHERE id=$2 AND event_id=$3 AND label=$4
    AND date_trunc('milliseconds',done_at) IS NOT DISTINCT FROM $5::timestamptz RETURNING *`,
  itemDelete:`DELETE FROM ops_checklist_items WHERE id=$1 AND event_id=$2 AND label=$3
    AND date_trunc('milliseconds',done_at) IS NOT DISTINCT FROM $4::timestamptz RETURNING id`,
  init:`INSERT INTO ops_checklist_items(event_id,label,sort)
    SELECT $1,t.label,t.sort FROM (SELECT DISTINCT ON(label) label,sort FROM ops_checklist_templates ORDER BY label,sort,id) t
    WHERE NOT EXISTS(SELECT 1 FROM ops_checklist_items i WHERE i.event_id=$1 AND i.label=t.label) RETURNING id`,
} as const;
export async function applyChecklistMutation(kind:string,d:any,q:Query):Promise<Result>{
  if(!d||typeof d!=='object'||d.protocol!==2)return invalid();
  let rows:any[];
  switch(kind){
    case 'checklist.template.save': {
      if(!label(d.label))return invalid();
      if(d.id!==undefined){
        if(!integer(d.id)||!label(d.expectedLabel))return invalid();
        rows=await q(CHECKLIST_SQL.templateUpdate,[d.label.trim(),d.id,d.expectedLabel]);
      }else rows=await q(CHECKLIST_SQL.templateAdd,[d.label.trim()]);
      return rows.length===1?good({row:rows[0]},{id:rows[0].id}):conflict();
    }
    case 'checklist.template.delete':
      if(!integer(d.id)||!label(d.expectedLabel))return invalid();
      rows=await q(CHECKLIST_SQL.templateDelete,[d.id,d.expectedLabel]);
      return rows.length===1?good({}, {id:d.id}):conflict();
    case 'checklist.init': {
      if(!integer(d.eventId)||!Number.isSafeInteger(d.expectedCount)||d.expectedCount<0||!Array.isArray(d.expectedTemplates)||!d.expectedTemplates.every(label))return invalid();
      const ev=await q('SELECT id FROM ops_events WHERE id=$1',[d.eventId]);
      const existing=await q('SELECT id FROM ops_checklist_items WHERE event_id=$1',[d.eventId]);
      const templates=await q('SELECT label FROM ops_checklist_templates ORDER BY sort,id');
      if(!ev.length||existing.length!==d.expectedCount||JSON.stringify(templates.map(t=>t.label))!==JSON.stringify(d.expectedTemplates)||!templates.length)return conflict();
      rows=await q(CHECKLIST_SQL.init,[d.eventId]);
      return good({added:rows.length},{eventId:d.eventId,added:rows.length});
    }
    case 'checklist.item.add':
      if(!integer(d.eventId)||!label(d.label))return invalid();
      rows=await q(CHECKLIST_SQL.itemAdd,[d.eventId,d.label.trim()]);
      return rows.length===1?good({row:rows[0]},{eventId:d.eventId,id:rows[0].id}):conflict();
    case 'checklist.item.toggle':
      if(!integer(d.id)||!integer(d.eventId)||!label(d.expectedLabel)||!timestamp(d.expectedDoneAt)||typeof d.done!=='boolean'||d.done===Boolean(d.expectedDoneAt))return invalid();
      rows=await q(CHECKLIST_SQL.itemSet,[d.done,d.id,d.eventId,d.expectedLabel,d.expectedDoneAt]);
      return rows.length===1?good({row:rows[0]},{id:d.id,eventId:d.eventId,done:d.done}):conflict();
    case 'checklist.item.delete':
      if(!integer(d.id)||!integer(d.eventId)||!label(d.expectedLabel)||!timestamp(d.expectedDoneAt))return invalid();
      rows=await q(CHECKLIST_SQL.itemDelete,[d.id,d.eventId,d.expectedLabel,d.expectedDoneAt]);
      return rows.length===1?good({}, {id:d.id,eventId:d.eventId}):conflict();
    default:return invalid();
  }
}
export async function mutateChecklist(kind:string,d:any,actor:string):Promise<Result>{
  const pool=db();if(!pool)throw Error('db_not_configured');
  try{
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:checklist-mutation'))");
      const result=await applyChecklistMutation(kind,d,async(sql,params=[]) => (await client.query(sql,params)).rows);
      if(result.ok)await client.query('INSERT INTO audit_log(actor,action,detail) VALUES ($1,$2,$3::jsonb)',[actor,'ops.'+kind,JSON.stringify(result.audit)]);
      await client.query(result.ok?'COMMIT':'ROLLBACK');
      return result;
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
  }finally{await pool.end();}
}
