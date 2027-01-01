// Run against an isolated, in-memory PostgreSQL-compatible PGlite engine.
// No DATABASE_URL, hosted DB, network, real payment, or live user evidence.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseManualPayment,recordManualPayment,PaymentRecordError} from '../lib/server/manual-payment.ts';
const {PGlite}=await import(process.env.UGT_PGLITE_MODULE||'@electric-sql/pglite');
const pg=new PGlite();
const now=new Date('2026-12-31T21:30:00Z');
const db=await readFile(new URL('../lib/server/ops.ts',import.meta.url),'utf8');
const schema=['ops_events','ops_doc_counters','ops_documents','ops_payments','audit_log'].map(name=>{
 const match=db.match(new RegExp('CREATE TABLE IF NOT EXISTS '+name+' \\([\\s\\S]*?\\n\\);'));
 assert(match,name+' schema missing');return match[0];
}).join('\n');
const q=async(sql,args=[])=>pg.query(sql,args);
const all=async(sql,args=[])=> (await q(sql,args)).rows;
let checks=0;
const check=(value,msg)=>{assert(value,msg);checks++;};
const equal=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++;};
let calls=[];
const client={query:async(sql,args)=>{calls.push(sql);return q(sql,args)}};
const receiptCount=async id=>Number((await all("SELECT count(*) AS n FROM ops_documents WHERE doc_type='receipt' AND invoice_id=$1",[id]))[0].n);
const payCount=async()=>Number((await all("SELECT count(*) AS n FROM ops_payments"))[0].n);
const auditCount=async()=>Number((await all("SELECT count(*) AS n FROM audit_log WHERE action='ops.payment.record'"))[0].n);
const rec=(raw,actor='fixture@example.invalid')=>recordManualPayment(client,parseManualPayment(raw,now),actor,now);
async function rejected(fn,code){await assert.rejects(fn,e=>e instanceof PaymentRecordError&&e.code===code);checks++;}
const makeInvoice=async(number,status='sent',total=100)=>Number((await all("INSERT INTO ops_documents(doc_type,doc_number,event_id,bill_to,lines,status) VALUES ('invoice',$1,1,$2,$3,$4) RETURNING id",[number,JSON.stringify({name:'Fixture School'}),JSON.stringify([{label:'Fixture service',qty:1,amount:total}]),status]))[0].id);
try{
 await pg.exec(schema);
 await q("INSERT INTO ops_events(name) VALUES ('Fixture Event 1'),('Fixture Event 2')");
 const dep={eventId:1,amount:100,method:'mpesa',reference:'FIXTURE-A'};
 for(const [v,code] of [[{...dep,reference:''},'verified_payment_reference_required'],[{...dep,amount:true},'bad_amount'],[{...dep,eventId:'1.5'},'invalid_payment_target'],[{...dep,paidOn:'2027-02-30'},'invalid_payment_date']])await rejected(()=>Promise.resolve().then(()=>parseManualPayment(v,now)),code);
 equal(parseManualPayment(dep,now).paidOn,'2027-01-01');
 let first=await rec(dep);
 check(first.ok&&!first.replayed);equal(first.paymentRecordVersion,1);equal(first.row.reference,'FIXTURE-A');equal(first.row.paid_on,'2027-01-01');
 const lock=calls.findIndex(s=>s.includes('pg_advisory_xact_lock')),lookup=calls.findIndex(s=>s.includes('regexp_replace(reference'));
 check(lock>=0&&lookup>lock,'reference read follows separate advisory lock statement');
 equal(await payCount(),1);equal(await auditCount(),1);
 let replay=await rec({...dep,reference:' fixture-a '});check(replay.replayed);equal(replay.paymentRecordVersion,1);equal(replay.row.id,first.row.id);equal(await payCount(),1);equal(await auditCount(),1);
 await rejected(()=>rec({...dep,amount:101}),'payment_reference_requires_reconciliation');
 await rejected(()=>rec({...dep,eventId:2}),'payment_reference_requires_reconciliation');
 await rejected(()=>rec({...dep,paidOn:'2027-01-02'}),'payment_reference_requires_reconciliation');
 await q("INSERT INTO ops_payments(event_id,amount,method,reference) VALUES (1,100,'mpesa','LEGACY'),(1,100,'mpesa','legacy')");
 await rejected(()=>rec({...dep,reference:'legacy'}),'payment_reference_requires_reconciliation');equal(await payCount(),3);
 await q("INSERT INTO ops_payments(event_id,amount,method,reference,paid_on) VALUES (1,100,'mpesa','LEGACY-SINGLE','2027-01-01')");
 await rejected(()=>rec({...dep,reference:'LEGACY-SINGLE'}),'payment_reference_requires_reconciliation');equal(await payCount(),4);
 await q("INSERT INTO ops_payments(event_id,amount,method,reference,paid_on) VALUES (1,100,'mpesa',$1,'2027-01-01')",['\tLEGACY-SPACE\t']);
 await rejected(()=>rec({...dep,reference:'legacy-space'}),'payment_reference_requires_reconciliation');equal(await payCount(),5);
 const inv=await makeInvoice('FIXTURE-INV-1');
 const part=await rec({...dep,invoiceId:inv,amount:40,reference:'FIXTURE-PART'});
 equal(part.invoiceStatus,'part-paid');equal(part.receipt,null);equal(await receiptCount(inv),0);
 await rejected(()=>rec({...dep,invoiceId:inv,amount:61,reference:'FIXTURE-OVER'}),'payment_exceeds_invoice_balance');
 const final=await rec({...dep,invoiceId:inv,amount:60,reference:'FIXTURE-FINAL'});
 equal(final.invoiceStatus,'paid');equal(final.receipt.doc_number,'UGT-RCT-2027-001');equal(await receiptCount(inv),1);
 const again=await rec({...dep,invoiceId:inv,amount:60,reference:'fixture-final'});check(again.replayed);equal(again.receipt,final.receipt);equal(await receiptCount(inv),1);
 const oldPart=await rec({...dep,invoiceId:inv,amount:40,reference:'FIXTURE-PART'});check(oldPart.replayed);equal(oldPart.invoiceStatus,'paid');equal(await receiptCount(inv),1);
 await rejected(()=>rec({...dep,invoiceId:inv,amount:1,reference:'FIXTURE-PAID'}),'payment_exceeds_invoice_balance');
 const draft=await makeInvoice('FIXTURE-INV-DRAFT','draft');
 await rejected(()=>rec({...dep,invoiceId:draft,reference:'FIXTURE-DRAFT'}),'issue_invoice_before_recording_payment');
 await rejected(()=>rec({...dep,invoiceId:draft,eventId:2,reference:'FIXTURE-MISMATCH'}),'issue_invoice_before_recording_payment');
 const mismatch=await makeInvoice('FIXTURE-INV-MISMATCH');
 await rejected(()=>rec({...dep,invoiceId:mismatch,eventId:2,reference:'FIXTURE-MISMATCH'}),'invoice_event_mismatch');
 const corrupt=await makeInvoice('FIXTURE-INV-CORRUPT');
 await q("INSERT INTO ops_payments(event_id,invoice_id,amount,reference) VALUES (1,$1,50,'LEGACY-CORRUPT')",[corrupt]);
 await rejected(()=>rec({...dep,invoiceId:corrupt,amount:50,reference:'FIXTURE-CORRUPT'}),'invoice_ledger_requires_reconciliation');
 // Force genuine SQL constraint failure during audit. Payment, invoice status,
 // receipt and counter must all roll back together, not just an in-memory mock.
 const rollbackInv=await makeInvoice('FIXTURE-INV-ROLLBACK');
 await q("ALTER TABLE audit_log ADD CONSTRAINT fixture_reject_actor CHECK (actor<>'fixture-failure')");
 const beforePayments=await payCount(),beforeAudits=await auditCount();
 await assert.rejects(()=>rec({...dep,invoiceId:rollbackInv,reference:'FIXTURE-ROLLBACK'},'fixture-failure'));checks++;
 equal(await payCount(),beforePayments);equal(await auditCount(),beforeAudits);equal(await receiptCount(rollbackInv),0);
 equal((await all('SELECT status FROM ops_documents WHERE id=$1',[rollbackInv]))[0].status,'sent');
 equal(Number((await all("SELECT counter FROM ops_doc_counters WHERE doc_type='receipt' AND year=2027"))[0].counter),1);
 const recovered=await rec({...dep,invoiceId:rollbackInv,reference:'FIXTURE-ROLLBACK'});equal(recovered.receipt.doc_number,'UGT-RCT-2027-002');
 equal(await receiptCount(rollbackInv),1);
 // Simulate the network losing a real successful COMMIT acknowledgement.
 // Retry uses the same genuine reference; it must return the stored entry.
 const lostInput={...dep,reference:'FIXTURE-LOST-COMMIT'};
 let loseCommit=true;
 const lossy={query:async(sql,args)=>{const result=await q(sql,args);if(sql==='COMMIT'&&loseCommit){loseCommit=false;throw Error('fixture lost COMMIT acknowledgement')}return result}};
 const preLossPayments=await payCount(),preLossAudit=await auditCount();
 await assert.rejects(()=>recordManualPayment(lossy,parseManualPayment(lostInput,now),'fixture@example.invalid',now),/lost COMMIT/);checks++;
 equal(await payCount(),preLossPayments+1);equal(await auditCount(),preLossAudit+1);
 const lostReplay=await rec(lostInput);check(lostReplay.replayed);equal(await payCount(),preLossPayments+1);equal(await auditCount(),preLossAudit+1);
 // An acknowledgement failure on an existing receipt must not create another.
 await q("UPDATE ops_documents SET status='draft' WHERE id=$1",[recovered.receipt.id]);
 await rejected(()=>rec({...dep,invoiceId:rollbackInv,reference:'FIXTURE-ROLLBACK'}),'invoice_receipt_requires_reconciliation');
 equal(await receiptCount(rollbackInv),1);
 console.log('PASS',checks,'isolated PGlite checks, actual SQL transaction/lock/readback/rollback/replay; no live writes. PGlite is single-session: multi-connection contention not tested.');
}finally{await pg.close();}
