// Real webhook handler and private PostgreSQL ledger. Never dispatch notifications.
import {createHmac,randomUUID} from 'node:crypto';
import {afterEach,expect,it,vi} from 'vitest';
import {q,qSchema,SCHEMA} from '@/lib/server/db';
import {POST} from '@/app/api/paystack/webhook/route';
import {ensurePaymentEffectsSchema} from '@/lib/server/payment-effects';

const after=vi.hoisted(()=>vi.fn());
vi.mock('next/server',async original=>({...await original<object>(),after}));
afterEach(()=>{vi.unstubAllEnvs();after.mockClear()});

it.skipIf(process.env.TOUR_LOCAL_DB_TEST!=='1').each(['mobile_money','card'])(
 'settles concurrent %s callbacks once and preserves paid and refunded orders',async channel=>{
  vi.stubEnv('DATABASE_PROVIDER','supabase');
  vi.stubEnv('SUPABASE_DB_URL','postgresql://urban_gang_app:fixture@127.0.0.1:55329/postgres');
  const secret=randomUUID();
  vi.stubEnv('PAYSTACK_SECRET_KEY',secret);
  await qSchema(SCHEMA);
  await qSchema("ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_method TEXT DEFAULT 'mpesa'; ALTER TABLE orders ADD COLUMN IF NOT EXISTS paystack_ref TEXT");
  await ensurePaymentEffectsSchema();
  const ref='ORD-'+randomUUID().toUpperCase();
  const status=async()=> (await q('SELECT status FROM orders WHERE id=$1',[ref]))[0].status;
  const jobs=async()=> (await q('SELECT effect FROM payment_effect_outbox WHERE order_id=$1 ORDER BY effect',[ref])).map(r=>r.effect);
  async function send(success=true,amount=450000,currency='KES',key=secret){
   const body=JSON.stringify({event:success?'charge.success':'charge.failed',data:{
    reference:ref,amount,currency,channel,status:success?'success':'failed'
   }});
   const signature=createHmac('sha512',key).update(body).digest('hex');
   const response=await POST(new Request('http://127.0.0.1/api/paystack/webhook',{
    method:'POST',headers:{'x-paystack-signature':signature,'content-type':'application/json'},body
   }));
   return response.status;
  }
  // The legacy "card" database value identifies Paystack for both channels.
  await q("INSERT INTO orders(id,items,total,pay_method,paystack_ref) VALUES ($1,'[]',4500,'card',$1)",[ref]);
  try{
   expect(await send(true,450000,'KES','wrong')).toBe(400);
   await send(true,449900);
   await send(true,450000,'USD');
   expect(await status()).toBe('pending');
   expect(await jobs()).toEqual([]);
   expect(await send(false)).toBe(200);
   expect(await status()).toBe('reconciling');
   expect(await jobs()).toEqual([]);
   expect(await Promise.all(Array.from({length:6},()=>send()))).toEqual(Array(6).fill(200));
   await send(false);
   expect(await status()).toBe('paid');
   const effects=['inventory','receipt','reservation','tickets'];
   expect(await jobs()).toEqual(effects);
   await q("UPDATE orders SET status='refunded' WHERE id=$1",[ref]);
   await send();
   expect(await status()).toBe('refunded');
   expect(await jobs()).toEqual(effects);
   expect(after).toHaveBeenCalledTimes(1);
  }finally{
   await q('DELETE FROM payment_effect_outbox WHERE order_id=$1',[ref]);
   await q('DELETE FROM orders WHERE id=$1',[ref]);
  }
 },15000);
