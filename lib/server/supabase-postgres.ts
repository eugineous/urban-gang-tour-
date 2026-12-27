// Server-only PostgreSQL access. The public API URL/key are not SQL credentials.
import {Pool, type PoolConfig} from 'pg';

const project='xuepwyrillybipkgyjxk';
const role='urban_gang_app';
export function supabaseConfig(connection:string):PoolConfig {
  let url:URL;
  try { url=new URL(connection); } catch { throw Error('invalid_supabase_database_url'); }
  const local=process.env.NODE_ENV!=='production' && url.hostname==='127.0.0.1' && !!url.port;
  const hosted=url.hostname==='aws-1-eu-west-1.pooler.supabase.com' && ['5432','6543'].includes(url.port);
  if(!['postgresql:','postgres:'].includes(url.protocol)||url.pathname!=='/postgres'||
     url.hash||url.search||(!local&&!hosted)||url.username!==(local?role:role+'.'+project)||!url.password){
    throw Error('invalid_supabase_database_url');
  }
  let password:string;
  try {password=decodeURIComponent(url.password)}catch{throw Error('invalid_supabase_database_url')}
  return {
    host:url.hostname, port:Number(url.port), user:url.username, password, database:'postgres',
    ssl:local?false:{rejectUnauthorized:true}, max:3, connectionTimeoutMillis:8000,
    // Never let bootstrap DDL land in an exposed schema or run as postgres.
    async onConnect(client){
      const {rows}=await client.query('SELECT current_user AS actor, current_schema() AS namespace');
      if(rows[0]?.actor!==role || rows[0]?.namespace!=='urban_gang')throw Error('unsafe_supabase_session');
    }
  };
}

export function supabasePool(){
  const pool=new Pool(supabaseConfig(process.env.SUPABASE_DB_URL||''));
  pool.on('error',()=>console.error('supabase_idle_connection_error'));
  return pool;
}
export async function runSupabaseSchema(statements:readonly string[]){
  const pool=supabasePool();
  try{
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt:schema-bootstrap'))");
      // One simple-protocol batch of trusted application DDL, no named statements.
      await client.query(statements.join(';\n'));
      await client.query('COMMIT');
    }catch(error){
      await client.query('ROLLBACK').catch(()=>{});
      throw error;
    }finally{client.release()}
  }finally{await pool.end()}
}
