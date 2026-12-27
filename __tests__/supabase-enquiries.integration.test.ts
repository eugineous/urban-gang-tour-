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
 verifyAdminSession:async()=>true,isSuperAdmin:()=>staff.allowed,hasPerm:()=>staff.allowed}));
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
