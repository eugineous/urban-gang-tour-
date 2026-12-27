import {afterEach,expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {q,qSchema,SCHEMA} from '@/lib/server/db';
import {POST as book} from '@/app/api/bookings/route';
import {GET as status} from '@/app/api/bookings/status/route';
import {POST as contact} from '@/app/api/contact/route';
import {GET as data} from '@/app/api/admin/data/route';
import {GET as ops} from '@/app/api/admin/ops/route';
import {contactReference} from '@/lib/server/contact-enquiries';

const staff=vi.hoisted(()=>({allowed:true}));
vi.mock('next/server',async original=>({...await original<object>(),after:vi.fn()}));
vi.mock('@/lib/server/session',async original=>({...await original<object>(),
 isAdmin:()=>true,adminActor:()=>'test-staff',verifyAdminSession:async()=>true,isSuperAdmin:()=>staff.allowed,hasPerm:()=>staff.allowed}));
afterEach(()=>{vi.unstubAllEnvs();staff.allowed=true});

it.skipIf(process.env.TOUR_LOCAL_DB_TEST!=='1')('hands confirmed school requests and contact retries to the private staff inbox once',async()=>{
 vi.stubEnv('DATABASE_PROVIDER','supabase');
 vi.stubEnv('SUPABASE_DB_URL','postgresql://urban_gang_app:fixture@127.0.0.1:55329/postgres');
 vi.stubEnv('SESSION_SECRET',randomUUID());
 await qSchema(SCHEMA);
 const origin='http://127.0.0.1';
 const submit=(route:typeof book,body:object)=>route(new Request(origin+(route===book?'/api/bookings':'/api/contact'),{
  method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)
 }));
 const dashboard=()=>ops(new Request(origin+'/api/admin/ops?view=quickStats'));
 const inbox=()=>data(new Request(origin+'/api/admin/data?view=bookings'));
 const initial=(await (await dashboard()).json()).bookings;
 const school={requestId:randomUUID(),name:'Demo Teacher',org:'Demo School',email:'teacher@example.test',message:'Please share a programme.',type:'School Booking',preferredDate:'2099-01-05',expectedAttendance:250,privacyAccepted:true,schoolContactConfirmed:true};
 const general={requestId:randomUUID(),name:'Demo Planner',email:'planner@example.test',message:'Please share your portfolio.',subject:'Production',privacyAccepted:true};
 const ids=['B-'+school.requestId.replaceAll('-','').toUpperCase(),contactReference(general.requestId)];
 try{
  expect((await submit(book,{...school,schoolContactConfirmed:false})).status).toBe(400);
  expect((await submit(book,{...school,privacyAccepted:false})).status).toBe(400);
  expect((await submit(contact,{...general,privacyAccepted:false})).status).toBe(400);
  expect(await q('SELECT id FROM bookings WHERE id=ANY($1::text[])',[ids])).toEqual([]);
  const first=await submit(book,school);
  expect(first.headers.get('cache-control')).toContain('no-store');
  const receipt=await first.json();
  expect(receipt.id).toBe(ids[0]);
  expect(await (await submit(book,school)).json()).toMatchObject({duplicate:true,id:ids[0]});
  const view=await status(new Request(origin+'/api/bookings/status?token='+receipt.statusToken));
  expect((await view.json()).booking).toEqual({id:ids[0],status:'new',type:school.type,preferred_date:expect.any(String),created_at:expect.any(String)});
  const retries=await Promise.all([submit(contact,general),submit(contact,general)]);
  for(const r of retries)expect(await r.json()).toMatchObject({ok:true,id:ids[1],delivery:'queued'});
  expect((await submit(contact,{...general,subject:'Changed'})).status).toBe(409);
  expect(await q('SELECT status FROM contact_email_outbox WHERE booking_id=$1',[ids[1]])).toEqual([{status:'queued'}]);
  const rows=(await (await inbox()).json()).rows;
  expect(rows).toContainEqual(expect.objectContaining({id:ids[0],org:school.org,expected_attendance:250}));
  expect(rows).toContainEqual(expect.objectContaining({id:ids[1],event_brief:general.subject,source:'contact'}));
  expect((await (await dashboard()).json()).bookings).toBe(initial+2);
  staff.allowed=false;
  expect((await inbox()).status).toBe(403);
  expect((await dashboard()).status).toBe(403);
 }finally{
  await q('DELETE FROM bookings WHERE id=ANY($1::text[])',[ids]);
  await q('DELETE FROM contact_email_outbox WHERE booking_id=$1',[ids[1]]);
 }
},15000);

it.skipIf(process.env.TOUR_LOCAL_DB_TEST!=='1')('finds older contacts and supports private follow-up past the first 500 rows',async()=>{
 vi.stubEnv('DATABASE_PROVIDER','supabase');
 vi.stubEnv('SUPABASE_DB_URL','postgresql://urban_gang_app:fixture@127.0.0.1:55329/postgres');
 await qSchema(SCHEMA);
 const origin='http://127.0.0.1';
 const ref=contactReference(randomUUID());
 const batch=randomUUID();
 const list=(suffix='')=>data(new Request(origin+'/api/admin/data?view=bookings'+suffix));
 const write=(path:string,payload:object,method='POST')=>new Request(origin+path,{method,headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)});
 const {GET:history}=await import('@/app/api/admin/bookings/reply/route');
 const {PUT:saveDraft}=await import('@/app/api/admin/reply-drafts/route');
 const {POST:save}=await import('@/app/api/admin/save/route');
 const change=()=>save(write('/api/admin/save',{kind:'bookingStatus',data:{id:ref,status:'review'}}));
 const draft=()=>saveDraft(write('/api/admin/reply-drafts',{channel:'booking',context:ref,subject:'Test',body:'Private draft',expectedVersion:null},'PUT'));
 const replies=()=>history(new Request(origin+'/api/admin/bookings/reply?id='+ref));
 try{
  await q("INSERT INTO bookings(id,name,email,type,created_at) VALUES ($1,$2,'demo@example.test','Contact enquiry','2000-01-01')",[ref,batch]);
  await q("INSERT INTO bookings(id,name,email,type,created_at) SELECT 'B-'||replace($1,'-','')||i,$1,'demo@example.test','School Booking','2099-01-01' FROM generate_series(1,502) i",[batch]);
  const first=await (await list()).json();
  expect(first.rows).toHaveLength(500);
  const older=await (await list('&before='+first.next)).json();
  const ids=[...first.rows,...older.rows].filter(r=>r.name===batch).map(r=>r.id);
  expect(new Set(ids).size).toBe(503);
  expect(ids.length).toBe(503);
  const result=await list('&reference='+ref.toUpperCase());
  expect(result.headers.get('cache-control')).toContain('no-store');
  expect((await result.json()).rows).toMatchObject([{id:ref}]);
  expect((await list('&reference=C-bad')).status).toBe(400);
  expect((await draft()).status).toBe(200);
  expect((await replies()).status).toBe(200);
  expect((await change()).status).toBe(200);
  expect((await (await list('&reference='+ref)).json()).rows[0].status).toBe('review');
  staff.allowed=false;
  for(const task of [()=>list('&reference='+ref),draft,replies,change])expect((await task()).status).toBe(403);
 }finally{
  await q('DELETE FROM bookings WHERE name=$1',[batch]);
  if((await q("SELECT to_regclass('admin_reply_drafts') AS found"))[0].found)await q('DELETE FROM admin_reply_drafts WHERE context=$1',[ref]);
 }
},15000);
