import {beforeEach,describe,it,expect,vi} from 'vitest';
const state=vi.hoisted(()=>({q:vi.fn(),connect:vi.fn(),end:vi.fn(),authorized:true,perm:true,audit:vi.fn()}));
vi.mock('@/lib/server/db',()=>({db:()=>({connect:state.connect,end:state.end}),hasDb:()=>true,q:state.q}));
vi.mock('@/lib/server/session',()=>({verifyAdminSession:async()=>state.authorized,isSuperAdmin:()=>false,isAdmin:()=>state.authorized,hasPerm:()=>state.perm,adminActor:()=> 'fixture-admin'}));
vi.mock('@/lib/server/origin',()=>({requireOrigin:()=>true}));
vi.mock('@/lib/server/ops',()=>({ensureOpsSchema:async()=>{},opsAudit:state.audit,createNumberedDocument:vi.fn(),LEAD_STAGES:[],DEFAULT_CHECKLIST_TEMPLATE:[]}));
vi.mock('@/lib/server/marketplace',()=>({getCommissionPercent:vi.fn(),setCommissionPercent:vi.fn(),sendOrganizerNotification:vi.fn(),ensureMarketplaceColumns:vi.fn()}));
vi.mock('@/lib/server/paystack',()=>({paystackCreateSubaccount:vi.fn()}));
vi.mock('@/lib/server/alert',()=>({alertCritical:vi.fn()}));
vi.mock('@/lib/server/client-errors',()=>({listClientErrors:vi.fn()}));
vi.mock('@/lib/server/indexnow',()=>({pingIndexNow:vi.fn()}));
vi.mock('@/lib/server/public-cache',()=>({bumpEventPublicTruth:vi.fn()}));
import {POST} from '@/app/api/admin/ops/route';
import {fulfillmentDigest} from '@/lib/server/merch-fulfillment-record';
const base={name:'Rails Tee',price:1500,active:false};
const request=(data:unknown)=>new Request('https://urbangangtour.co.ke/api/admin/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'product.save',data})});
beforeEach(()=>{
 vi.clearAllMocks();state.authorized=true;state.perm=true;
 state.q.mockImplementation(async(sql:string,params:unknown[])=>sql.includes('RETURNING *')?[{id:'rails-tee',name_on_back_enabled:params[10]===true}]:[]);
});
describe('administrator product printing opt-in',()=>{
 const fulfillmentRequest=(data:unknown)=>new Request('https://urbangangtour.co.ke/api/admin/ops',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind:'merchFulfillment.save',data})});
 async function deliveryDraft(){
  return {requestId:'12345678-1234-4123-8123-000000000001',orderId:'ORD-EXAMPLE',status:'delivered',handoffMethod:'courier',reference:'OWNER-CONFIRMED',assignee:'Fixture staff',note:'Fixture handoff',reportedOn:'2026-01-01',expectedFingerprint:await fulfillmentDigest({orderStatus:'paid',status:'new',assignee:'',handoffMethod:'',reference:'',note:'',updatedAt:null})};
 }
 function fulfillmentFixture(failAudit=false){
  let orderStatus='paid',saved:any=null,event:any=null,audit:any=null,committed=false;
  const query=vi.fn(async(sql:string,args:any[]=[])=>{
   if(sql==='BEGIN ISOLATION LEVEL READ COMMITTED'||sql.startsWith('SET LOCAL')||sql.startsWith('SELECT pg_advisory_xact_lock'))return {rows:[]};
   if(sql==='COMMIT'){committed=true;return {rows:[]}}
   if(sql==='ROLLBACK'){orderStatus='paid';saved=event=audit=null;return {rows:[]}}
   if(sql.startsWith('SELECT actor,detail FROM audit_log'))return {rows:audit?[audit]:[]};
   if(sql.startsWith('SELECT id,status,items FROM orders'))return {rows:[{id:'ORD-EXAMPLE',status:orderStatus,items:[{id:'rails-tee'}]}]};
   if(sql.startsWith('SELECT order_id,status,assignee,handoff_method,reference,note,updated_at'))return {rows:saved?[saved]:[]};
   if(sql.startsWith('SELECT method FROM order_delivery_preferences'))return {rows:[{method:'delivery'}]};
   if(sql.startsWith('INSERT INTO merch_fulfillments(')){saved={order_id:args[0],status:args[1],assignee:args[2],handoff_method:args[3],reference:args[4],note:args[5]};return {rows:[saved]}}
   if(sql.startsWith('INSERT INTO merch_fulfillment_events(')){event={id:'event-1',order_id:args[0],status:args[1],note:args[2],actor:args[3]};return {rows:[{id:event.id}]}}
   if(sql.startsWith("UPDATE orders SET status='fulfilled'")){orderStatus='fulfilled';return {rows:[{id:'ORD-EXAMPLE'}]}}
   if(sql.startsWith('SELECT status FROM orders'))return {rows:[{status:orderStatus}]};
   if(sql.startsWith('INSERT INTO audit_log')){if(failAudit)throw Error('fixture audit failure');audit={actor:args[0],detail:JSON.parse(args[2])};return {rows:[{id:1}]}}
   if(sql.startsWith('SELECT id FROM audit_log'))return {rows:audit?[{id:1}]:[]};
   if(sql.startsWith('SELECT id,order_id,status,note,actor FROM merch_fulfillment_events'))return {rows:event?[event]:[]};
   throw Error('Unexpected fixture query: '+sql);
  });
  const release=vi.fn();state.connect.mockResolvedValue({query,release});state.end.mockResolvedValue(undefined);
  return {query,release,result:()=>({orderStatus,saved,event,audit,committed})};
 }
 it('commits recorded fulfillment, immutable history, completion and verified audit together',async()=>{
  const fixture=fulfillmentFixture(),draft=await deliveryDraft();
  const response=await POST(fulfillmentRequest(draft));
  expect(response.status).toBe(200);expect(await response.json()).toMatchObject({ok:true,result:'recorded',requestId:draft.requestId,status:'delivered',orderStatus:'fulfilled',eventId:'event-1',replayed:false});
  const sql=fixture.query.mock.calls.map(([statement])=>statement);
  expect(sql[0]).toBe('BEGIN ISOLATION LEVEL READ COMMITTED');expect(sql.at(-1)).toBe('COMMIT');
  for(const statement of [/INSERT INTO merch_fulfillments/,/INSERT INTO merch_fulfillment_events/,/UPDATE orders SET status='fulfilled'/,/INSERT INTO audit_log/,/SELECT id FROM audit_log/])expect(sql.findIndex(s=>statement.test(s))).toBeGreaterThan(0);
  expect(fixture.result()).toMatchObject({orderStatus:'fulfilled',saved:{reference:draft.reference},event:{id:'event-1'},audit:{detail:{result:'recorded',evidenceVerification:'operator_reported_not_provider_verified'}},committed:true});
  expect(state.q).not.toHaveBeenCalled();expect(fixture.release).toHaveBeenCalledOnce();expect(state.end).toHaveBeenCalledOnce();
 });
 it('rolls back fulfillment, history and completion when durable audit fails',async()=>{
  const fixture=fulfillmentFixture(true);
  const response=await POST(fulfillmentRequest(await deliveryDraft()));
  expect(response.status).toBe(503);expect(await response.json()).toEqual({error:'fulfillment_outcome_unconfirmed_review_history'});
  const sql=fixture.query.mock.calls.map(([statement])=>statement);
  expect(sql).not.toContain('COMMIT');expect(sql.at(-1)).toBe('ROLLBACK');
  expect(fixture.result()).toEqual({orderStatus:'paid',saved:null,event:null,audit:null,committed:false});
  expect(state.q).not.toHaveBeenCalled();expect(fixture.release).toHaveBeenCalledOnce();expect(state.end).toHaveBeenCalledOnce();
 });
 it('rejects unkeyed legacy handoff and missing actual evidence before any write',async()=>{
  const fixture=fulfillmentFixture(),draft=await deliveryDraft();
  const legacy=await POST(fulfillmentRequest({orderId:draft.orderId,status:draft.status,handoffMethod:draft.handoffMethod,reference:draft.reference}));
  expect(legacy.status).toBe(400);expect(await legacy.json()).toEqual({error:'fulfillment_operation_key_required'});
  const blank=await POST(fulfillmentRequest({...draft,reference:''}));
  expect(blank.status).toBe(400);expect(await blank.json()).toEqual({error:'actual_handoff_evidence_required'});
  expect(state.connect).not.toHaveBeenCalled();expect(fixture.query).not.toHaveBeenCalled();expect(state.q).not.toHaveBeenCalled();
 });
 it('requires an authenticated products administrator',async()=>{
  state.authorized=false;expect((await POST(request({...base,nameOnBackEnabled:true}))).status).toBe(401);
  state.authorized=true;state.perm=false;expect((await POST(request({...base,nameOnBackEnabled:true}))).status).toBe(403);
  expect(state.q).not.toHaveBeenCalled();
 });
 it('accepts a boolean eligibility setting and records it in the existing product audit',async()=>{
  const response=await POST(request({...base,nameOnBackEnabled:true}));expect(response.status).toBe(200);
  const insert=state.q.mock.calls.find(([sql])=>sql.includes('INSERT INTO products '));
  expect(insert![1][10]).toBe(true);expect(insert![0]).toContain('name_on_back_enabled');
  expect(state.audit).toHaveBeenCalledWith('ops.product.save',expect.objectContaining({nameOnBackEnabled:true}));
 });
 it('does not infer eligibility from a product title and uses false for an omitted new setting',async()=>{
  expect((await POST(request({...base,name:'Free Name on Back Rails Tee'}))).status).toBe(200);
  const insert=state.q.mock.calls.find(([sql])=>sql.includes('INSERT INTO products '));
  expect(insert![1][10]).toBeNull();expect(insert![0]).toContain('COALESCE($11::boolean,false)');
 });
 it('preserves an existing eligibility setting when an older product editor omits it',async()=>{
  expect((await POST(request({...base,id:'rails-tee'}))).status).toBe(200);
  const update=state.q.mock.calls.find(([sql])=>sql.includes('UPDATE products SET'));
  expect(update![1][10]).toBeNull();expect(update![0]).toContain('name_on_back_enabled=COALESCE($11::boolean,name_on_back_enabled)');
 });
 it('rejects browser strings and unknown commercial fields',async()=>{
  const response=await POST(request({...base,nameOnBackEnabled:'true'}));
  expect(response.status).toBe(400);expect(await response.json()).toEqual({error:'invalid_personalization_eligibility'});
  expect((await POST(request({...base,printingPrice:0}))).status).toBe(400);
  expect(state.q).not.toHaveBeenCalled();
 });
});
