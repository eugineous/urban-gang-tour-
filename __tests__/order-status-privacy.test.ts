import {afterEach,it,expect,vi} from 'vitest';
vi.mock('@/lib/server/db',()=>({hasDb:()=>true,q:vi.fn()}));
vi.mock('@/lib/server/ratelimit',()=>({rateLimit:()=>true,clientIp:()=> 'local-test',PUBLIC_READ_NETWORK_LIMIT:1000}));
import{q}from'@/lib/server/db';
import{GET}from'@/app/api/orders/status/route';
const STRONG='ORD-MABC'+'A'.repeat(24);
afterEach(()=>vi.clearAllMocks());
it('identifies the Paystack gateway without misreporting its hosted mobile-money channel as card',async()=>{
 vi.mocked(q).mockResolvedValue([{status:'pending',total:1500,pay_method:'card',paystack_ref:'ORD-TEST-ONLY'}]);
 const r=await GET(new Request('http://localhost/api/orders/status?id='+STRONG));
 expect(await r.json()).toMatchObject({method:'paystack',receipt:''});
});
it('retains paid verification after merchandise fulfillment without exposing contacts',async()=>{
 vi.mocked(q).mockResolvedValue([{status:'fulfilled',total:1500,mpesa_receipt:'TEST-RECEIPT',phone:'PRIVATE',email:'PRIVATE',name:'PRIVATE',created_at:'2026-10-09'}]);
 const r=await GET(new Request('http://localhost/api/orders/status?id='+STRONG));const data=await r.json();
 expect(data).toMatchObject({status:'fulfilled',receipt:'TEST-RECEIPT',total:1500});expect(JSON.stringify(data)).not.toContain('PRIVATE');expect(r.headers.get('Cache-Control')).toBe('no-store');
});
it('never reveals a payment receipt on a pending order',async()=>{
 vi.mocked(q).mockResolvedValue([{status:'pending',total:1500,mpesa_receipt:'SECRET-UNCONFIRMED'}]);
 const r=await GET(new Request('http://localhost/api/orders/status?id='+STRONG));expect((await r.json()).receipt).toBe('');
});
it('exposes redacted delivery progress only after confirmed payment',async()=>{
 vi.mocked(q).mockImplementation(async(sql:string)=>sql.includes('FROM orders')?[{id:'ORD-TEST-ONLY',status:'paid',items:[{id:'merch',qty:1}],email:'PRIVATE',phone:'PRIVATE',name:'PRIVATE',__ugt_status_snapshot:true,__ugt_effects:[],__ugt_tickets:0,__ugt_email:[]}]:[]);
 const response=await GET(new Request('http://localhost/api/orders/status?id='+STRONG));const data=await response.json();expect(data.delivery).toEqual({tickets:'not_required',email:'preparing'});expect(JSON.stringify(data)).not.toContain('PRIVATE');
 vi.mocked(q).mockResolvedValue([{status:'refunded',email:'PRIVATE'}]);
 expect((await (await GET(new Request('http://localhost/api/orders/status?id='+STRONG))).json()).delivery).toBeUndefined();
});
it('never caches malformed order lookups',async()=>{
 const response=await GET(new Request('http://localhost/api/orders/status?id=bad'));expect(response.status).toBe(400);expect(response.headers.get('Cache-Control')).toBe('no-store');
});
it('never looks up a historical weak reference for an anonymous caller and answers like a missing order',async()=>{
 vi.mocked(q).mockResolvedValue([{status:'paid',total:1500,mpesa_receipt:'LEGACY-RECEIPT'}]);
 const response=await GET(new Request('http://localhost/api/orders/status?id=ORD-LEGACY123'));
 expect(response.status).toBe(404);expect(await response.json()).toEqual({error:'not_found'});expect(response.headers.get('Cache-Control')).toBe('no-store');
 expect(vi.mocked(q).mock.calls.some(([sql])=>String(sql).includes('FROM orders'))).toBe(false);
});
it('still resolves a strong checkout reference anonymously so payment polling keeps working',async()=>{
 vi.mocked(q).mockImplementation(async(sql:string)=>sql.includes('FROM orders')?[{status:'pending',total:900}]:[]);
 const response=await GET(new Request('http://localhost/api/orders/status?id='+STRONG));
 expect(response.status).toBe(200);expect(await response.json()).toMatchObject({status:'pending',total:900});
});

it('uses one fresh statement per modern pending and paid poll',async()=>{
 vi.mocked(q).mockResolvedValue([{status:'pending',total:1500,__ugt_status_snapshot:true,__ugt_attempt:'unknown'}]);
 const request=new Request('http://localhost/api/orders/status?id='+STRONG);
 expect(await (await GET(request)).json()).toMatchObject({status:'pending',attemptState:'unknown',receipt:''});
 expect(q).toHaveBeenCalledTimes(1);
 vi.mocked(q).mockClear();
 vi.mocked(q).mockResolvedValue([{id:STRONG,status:'paid',items:[{id:'ticket:event:0',qty:1}],email:'PRIVATE',name:'PRIVATE',__ugt_status_snapshot:true,__ugt_tickets:1,__ugt_effects:[],__ugt_email:[{status:'accepted'}]}]);
 const body=await (await GET(request)).json();
 expect(body.delivery).toEqual({tickets:'ready',email:'accepted'});
 expect(JSON.stringify(body)).not.toContain('PRIVATE');expect(q).toHaveBeenCalledTimes(1);
});
