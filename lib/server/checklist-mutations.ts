import {db} from './db';
import {applyChecklistMutation,type Result} from '../checklist-mutations-core';
export {applyChecklistMutation,CHECKLIST_SQL} from '../checklist-mutations-core';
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
