import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {installJournal,resumeJournal,ticketDigest,verifyClosure} from './journal.mjs';

const cloud=generateKeyPairSync('ed25519'),hub=generateKeyPairSync('ed25519');
const config={cloudKey:cloud.publicKey,hub:'fixture',event:'campus',epoch:4,maxStaleMs:600000};
const codes=['A','B','C','D'].map(c=>'TKT-'+c.repeat(10)+'-'+c.repeat(4));
function signed(data,key=cloud.privateKey){
 const payload=JSON.stringify(data);
 return {payload,signature:sign(null,Buffer.from(payload),key).toString('base64url')};
}
function fixture(t){
 const dir=mkdtempSync('/tmp/gate-local-');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=dir+'/hub.db';
 const records=['eligible','used','void'].map((state,i)=>({ticket:ticketDigest(config.event,codes[i]),state}));
 const manifest={version:1,phase:'local',manifest:'fixture-4',event:config.event,hub:config.hub,
  epoch:4,watermark:'batch4',issued:Date.now()-1000,expires:Date.now()+300000,records,
  recordDigest:createHash('sha256').update(JSON.stringify(records)).digest('hex')};
 const envelope=signed(manifest);
 return {file,manifest,envelope};
}
const scan=(i=0)=>({event:'campus',epoch:4,request:String(i).padStart(32,'0'),code:codes[i]});
test('rejects incorrect or stale authority and damaged records before opening',t=>{
 const {file,envelope,manifest}=fixture(t);
 for(const changes of [{epoch:5},{event:'elsewhere'},{hub:'other'},{phase:'preparing'},{issued:Date.now()+5000},{expires:Date.now()-1},{expires:Date.now()+700000},{records:[]},{name:'private'}]){
  assert.throws(()=>installJournal(file,signed({...manifest,...changes}),config));
 }
 assert.throws(()=>installJournal(file,{...envelope,payload:envelope.payload+' '},config),/signature/);
 assert.throws(()=>resumeJournal(file,envelope,config),/ENOENT/);
 installJournal(file,envelope,config);
 assert.throws(()=>installJournal(file,envelope,config),/EEXIST/);
 assert.throws(()=>resumeJournal(file,signed({...manifest,manifest:'another'}),config),/mismatch/);
});
test('durable admission, response loss, expiry, closure and reconciliation checks',t=>{
 const {file,envelope,manifest}=fixture(t);
 installJournal(file,envelope,config);
 let journal=resumeJournal(file,envelope,config);
 t.after(()=>journal.close());
 assert.throws(()=>journal.scan('north',{...scan(),epoch:5}),/authority/);
 assert.equal(journal.scan('north',scan()).admit,true);
 journal.close();
 journal=resumeJournal(file,envelope,config);
 const retry=journal.scan('north',scan());
 assert.equal(retry.recovered,true);assert.equal(retry.admit,false);assert.equal(retry.seq,1);
 assert.throws(()=>journal.scan('south',scan()),/conflict/);
 assert.throws(()=>journal.scan('north',{...scan(),code:codes[2]}),/conflict/);
 for(const [i,outcome] of ['admitted','used','void','unknown'].entries()){
  if(i)assert.equal(journal.scan('north',scan(i)).outcome,outcome);
 }
 t.mock.method(Date,'now',()=>manifest.expires);
 assert.throws(()=>journal.scan('north',scan()),/window/);
 Date.now.mock.restore();
 const closed=journal.seal(hub.privateKey);
 assert.throws(()=>journal.scan('north',scan()),/closed/);
 assert.deepEqual(journal.seal(hub.privateKey),closed);
 assert.ok(!closed.payload.includes('TKT-')&&!readFileSync(file).includes('TKT-'));
 const check=value=>verifyClosure(value,envelope,config,hub.publicKey);
 const report=check(closed);
 assert.equal(report.count,4);
 assert.throws(()=>check({...closed,payload:closed.payload+' '}),/signature/);
 const bad=changes=>signed({...report,...changes},hub.privateKey);
 assert.throws(()=>check(bad({count:3})),/closure/);
 report.records[1].seq=9;
 assert.throws(()=>check(bad({})),/sequence/);
 report.records[1].seq=2;report.records[1].outcome='admitted';
 assert.throws(()=>check(bad({})),/outcome/);
});
test('two concurrent scanner connections share one admission',async t=>{
 const {file,envelope}=fixture(t);
 installJournal(file,envelope,config);
 const source=`
  const {workerData:d,parentPort}=require('node:worker_threads');
  import(d.module).then(({resumeJournal})=>{
   const journal=resumeJournal(d.file,d.envelope,d.config);
   const barrier=new Int32Array(d.barrier);
   Atomics.add(barrier,0,1);Atomics.notify(barrier,0);
   if(Atomics.load(barrier,0)<2)Atomics.wait(barrier,0,1,5000);
   parentPort.postMessage(journal.scan(d.gate,d.scan));
   journal.close();
  });`;
 const barrier=new SharedArrayBuffer(4);
 const results=await Promise.all(['north','south'].map((gate,i)=>new Promise((resolve,reject)=>{
  const worker=new Worker(source,{eval:true,workerData:{module:new URL('./journal.mjs',import.meta.url).href,file,envelope,config,gate,barrier,scan:{...scan(),request:scan(i).request}}});
  let result;
  worker.once('message',v=>result=v);worker.once('error',reject);
  worker.once('exit',code=>code?reject(Error('worker failed')):resolve(result));
 })));
 assert.deepEqual(results.map(r=>r.outcome).sort(),['admitted','used']);
 assert.equal(results.filter(r=>r.admit).length,1);
});
test('a backwards clock stops both gates and stays closed after restart',t=>{
 const {file,envelope}=fixture(t);
 installJournal(file,envelope,config);
 const north=resumeJournal(file,envelope,config),south=resumeJournal(file,envelope,config);
 t.after(()=>{north.close();south.close()});
 const earlier=Date.now()-500;
 t.mock.method(Date,'now',()=>earlier);
 assert.throws(()=>north.scan('north',scan()),/window/);
 Date.now.mock.restore();
 assert.throws(()=>south.scan('south',scan()),/closed/);
 const restarted=resumeJournal(file,envelope,config);
 t.after(()=>restarted.close());
 assert.throws(()=>restarted.scan('south',scan()),/closed/);
 assert.equal(verifyClosure(restarted.seal(hub.privateKey),envelope,config,hub.publicKey).count,0);
});
test('an incomplete journal cannot be reopened or exported as complete',t=>{
 const {file,envelope}=fixture(t);
 installJournal(file,envelope,config);
 const journal=resumeJournal(file,envelope,config);
 t.after(()=>journal.close());
 journal.scan('north',scan());
 const db=new DatabaseSync(file);
 db.exec('DELETE FROM journal');db.close();
 assert.throws(()=>journal.seal(hub.privateKey),/incomplete_journal/);
 assert.throws(()=>journal.scan('south',scan(1)),/closed/);
 assert.throws(()=>resumeJournal(file,envelope,config),/incomplete_journal/);
});
