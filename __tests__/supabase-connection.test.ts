import {OPS_SCHEMA} from '@/lib/server/ops';
import {afterEach,expect,it,vi} from 'vitest';
import {supabaseConfig} from '@/lib/server/supabase-postgres';
import {db,hasDb,q,qSchema,SCHEMA} from '@/lib/server/db';
const url='postgresql://urban_gang_app.xuepwyrillybipkgyjxk:example%40value@aws-1-eu-west-1.pooler.supabase.com:6543/postgres';
afterEach(()=>vi.unstubAllEnvs());

it('requires the dedicated role and encrypted project pooler',async()=>{
 const config=supabaseConfig(url);
 expect(config.ssl).toEqual({rejectUnauthorized:true});
 expect(config.password).toBe('example@value');
 expect(config.port).toBe(6543);
 for(const bad of [url+'?sslmode=disable',url.replace('urban_gang_app','postgres'),url.replace('xuep','other'),url.replace('6543','1234'),url.replace('eu-west-1','us-east-1')]){
  expect(()=>supabaseConfig(bad)).toThrow('invalid_supabase_database_url');
 }
 vi.stubEnv('NODE_ENV','production');
 expect(()=>supabaseConfig('postgres://urban_gang_app:test@127.0.0.1:54322/postgres')).toThrow();
 const client={query:async()=>({rows:[{actor:'urban_gang_app',namespace:'public'}]})};
 await expect(config.onConnect!(client as never)).rejects.toThrow('unsafe_supabase_session');
});

it('never switches to another database on failure or missing configuration',async()=>{
 vi.stubEnv('DATABASE_PROVIDER','supabase');vi.stubEnv('DATABASE_URL','postgresql://other.invalid/other');
 vi.stubEnv('SUPABASE_DB_URL','');
 expect(hasDb()).toBe(false);expect(db()).toBeNull();
 await expect(q('SELECT 1')).rejects.toThrow('db_not_configured');
 vi.stubEnv('DATABASE_PROVIDER','neon');vi.stubEnv('DATABASE_URL',url);
 expect(()=>db()).toThrow('use_supabase_db_url');
 vi.stubEnv('DATABASE_PROVIDER','unknown');
 expect(()=>hasDb()).toThrow('invalid_database_provider');
});

// Explicit loopback fixture only. Never use credentials from the deployed app.
it.skipIf(process.env.TOUR_LOCAL_DB_TEST!=='1')('runs bootstrap, anonymous probe and rollback on local PostgreSQL',async()=>{
 vi.stubEnv('DATABASE_PROVIDER','supabase');
 vi.stubEnv('SUPABASE_DB_URL','postgresql://urban_gang_app:fixture@127.0.0.1:55329/postgres');
 expect(await q('SELECT title FROM public.todos')).toEqual([{title:'Local Urban Gang Tour connection verified'}]);
 await qSchema(SCHEMA);
 expect(await q("SELECT to_regclass('public.orders') IS NULL AS hidden, current_schema() AS namespace")).toEqual([{hidden:true,namespace:'urban_gang'}]);
 const pool=db()!;
 try{
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   await c.query("INSERT INTO orders (id,items,total) VALUES ($1,'[]',4500)",['fixture-order']);
   expect((await c.query('SELECT total FROM orders WHERE id=$1',['fixture-order'])).rows[0].total).toBe(4500);
  }finally{await c.query('ROLLBACK');c.release()}
 }finally{await pool.end()}
 expect(await q('SELECT id FROM orders WHERE id=$1',['fixture-order'])).toEqual([]);
 await expect(qSchema(['CREATE TABLE rollback_probe(id integer)','SELECT 1/0'])).rejects.toMatchObject({code:'22012'});
 expect(await q("SELECT to_regclass('rollback_probe') IS NULL AS gone")).toEqual([{gone:true}]);
});

it.skipIf(process.env.TOUR_LOCAL_DB_TEST!=='1')('serves only public events and active merchandise from the local database',async()=>{
 vi.stubEnv('DATABASE_PROVIDER','supabase');
 vi.stubEnv('SUPABASE_DB_URL','postgresql://urban_gang_app:fixture@127.0.0.1:55329/postgres');
 await qSchema(SCHEMA);
 await qSchema(OPS_SCHEMA);
 await (await import("@/lib/server/bookings-schema")).ensureBookingsSchema();
 await (await import("@/lib/server/content-workflow")).ensureContentWorkflowSchema();
 const ids=[crypto.randomUUID(),crypto.randomUUID()];
 try {
  await q("INSERT INTO tour_events (id,kind,name,status) VALUES ($1,'school','Demo','published'),($2,'school','Private','draft')",ids);
  await q("INSERT INTO products (id,name,price,active) VALUES ($1,'Demo',1250,true),($2,'Private',1250,false)",ids);
  const events=await import('@/app/api/site-data/events/route');
  const products=await import('@/app/api/site-data/products/route');
  for(const [key,route] of [['events',events],['products',products]] as const){
   const response=await route.GET(new Request('http://127.0.0.1/api/site-data/'+key));
   expect(response.status).toBe(200);
   const body=await response.json();
   expect(body[key]).toContainEqual(expect.objectContaining({id:ids[0],name:'Demo',...(key==='products'?{price:1250}:{sellable:false})}));
   expect(body[key]).not.toContainEqual(expect.objectContaining({id:ids[1]}));
  }
 }finally{
  await q('DELETE FROM tour_events WHERE id=ANY($1::text[])',[ids]);
  await q('DELETE FROM products WHERE id=ANY($1::text[])',[ids]);
 }
});
