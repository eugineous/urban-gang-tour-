import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Pool} from 'pg';
import {createVerificationToken,verificationTokenDigest} from '../school-documents/trust.mjs';
import {createSchoolDocumentRepository} from '../school-documents/repository.mjs';
assert.equal(process.env.TOUR_SCHOOL_DOC_LOCAL_PG,'1','explicit disposable PostgreSQL fixture required');
assert.ok(process.getuid()>0,'never start PostgreSQL as root');
assert.equal(execFileSync('ip',['route','show'],{encoding:'utf8'}).trim(),'');
assert.equal(execFileSync('ip',['-6','route','show'],{encoding:'utf8'}).trim(),'');
assert.equal(execFileSync('ip',['-o','link','show'],{encoding:'utf8'}).trim().split('\n').length,1,'isolated network namespace only');
for(const key of Object.keys(process.env))assert.ok(!/(DATABASE_URL|DIRECT_URL|PGPASSWORD|NEON|AIVEN|SUPABASE|TOKEN|SECRET)/i.test(key),'hosted credentials forbidden');
let dir,pool,repo,started=false;
const sessions=new Map([
 ['owner-fixture',{accountId:'owner-a',active:true}],
 ['judge-fixture',{accountId:'judge-a',active:true}],
 ['issuer-fixture',{accountId:'issuer-a',active:true}],
 ['liaison-fixture',{accountId:'liaison-a',active:true}],
 ['prep-fixture',{accountId:'prep-a',active:true}],
 ['other-fixture',{accountId:'owner-b',active:true}],
 ['revoked-fixture',{accountId:'revoked-a',active:true}],
 ['expired-fixture',{accountId:'expired-a',active:true}],
 ['inactive-fixture',{accountId:'inactive-a',active:false}],
]);
const ctx=k=>k+'-fixture';
const err=code=>e=>e instanceof Error&&e.code===code;
const draft=(title='Synthetic school cultural day')=>({title,date:'2027-01-22',body:'Fixture only. No pupil data.'});
const award=(category='modelling')=>({title:'Synthetic award',date:'2027-01-22',participantRef:'fixture-pupil-1',category,placement:'winner'});
const programme={title:'Synthetic programme',date:'2027-01-22',segments:[{start:'08:30',end:'09:00',label:'Nganya Showdown'},{start:'09:00',end:'09:40',label:'Talk show'},{start:'09:40',end:'10:00',label:'Tree planting'},{start:'10:00',end:'17:00',label:'Talent programme'}]};
const ref=d=>({eventId:d.eventId,id:d.id,expectedRevision:d.revision,expectedDigest:d.digest});
const make=(who,kind,payload,eventId='fixture-event-a')=>repo.create(ctx(who),{eventId,kind,payload});
async function approveAward(){
 const d=await make('judge','award_certificate',award());
 const submitted=await repo.submit(ctx('judge'),ref(d));
 return repo.review(ctx('owner'),{...ref(submitted),decision:'approve',reason:'Synthetic owner review'});
}
before(async()=>{
 try{
  dir=await mkdtemp(join(tmpdir(),'ugt-school-doc-fixture-'));
  const socket=join(dir,'socket');await mkdir(socket,{mode:0o700});
  execFileSync('initdb',['-D',join(dir,'data'),'-A','trust','-U','fixture_user','--no-locale','--nosync'],{stdio:'pipe'});
  execFileSync('pg_ctl',['-D',join(dir,'data'),'-o',"-F -c listen_addresses='' -c unix_socket_directories="+socket+' -p 55431','-l',join(dir,'server.log'),'-w','start'],{stdio:'pipe'});
  started=true;
  pool=new Pool({host:socket,port:55431,user:'fixture_user',database:'postgres',max:6});
  await pool.query(await readFile(new URL('../school-documents/schema-review.sql',import.meta.url),'utf8'));
  await pool.query(`INSERT INTO ugt_school_doc_events(event_id) VALUES ('fixture-event-a'),('fixture-event-b');
   INSERT INTO ugt_school_doc_members(event_id,account_id,role,active,expires_at) VALUES
   ('fixture-event-a','owner-a','owner',true,NULL),
   ('fixture-event-a','judge-a','synapse_judge',true,NULL),
   ('fixture-event-a','issuer-a','authorised_issuer',true,NULL),
   ('fixture-event-a','liaison-a','school_liaison',true,NULL),
   ('fixture-event-a','prep-a','certificate_preparer',true,NULL),
   ('fixture-event-b','owner-b','owner',true,NULL),
   ('fixture-event-a','revoked-a','certificate_preparer',false,NULL),
   ('fixture-event-a','expired-a','certificate_preparer',true,now()-interval '1 minute'),
   ('fixture-event-a','inactive-a','certificate_preparer',true,NULL)`);
  repo=createSchoolDocumentRepository({pool,resolveActor:async session=>sessions.get(session)||null});
 }catch(e){if(pool){await pool.end().catch(()=>{});pool=undefined}if(started){try{execFileSync('pg_ctl',['-D',join(dir,'data'),'-m','immediate','-w','stop'],{stdio:'pipe'})}catch{};started=false}if(dir)await rm(dir,{recursive:true,force:true});throw e;}
});
after(async()=>{
 if(pool)await pool.end();
 if(started)execFileSync('pg_ctl',['-D',join(dir,'data'),'-m','fast','-w','stop'],{stdio:'pipe'});
 if(dir)await rm(dir,{recursive:true,force:true});
});
test('event membership and action authorization: no global grant or client supplied actor',async()=>{
 await assert.rejects(repo.create('unknown',{eventId:'fixture-event-a',kind:'school_pack',payload:draft()}),err('unauthorized'));
 await assert.rejects(make('other','school_pack',draft()),err('forbidden'));
 await assert.rejects(make('judge','agreement',{title:'Fixture',date:'2027-01-22',body:'Fixture',amountMinor:1000,currency:'KES'}),err('forbidden'));
 await assert.rejects(make('judge','award_certificate',award('dance')),err('forbidden'));
 const d=await make('judge','award_certificate',award());
 await assert.rejects(repo.read(ctx('other'),{eventId:d.eventId,id:d.id}),err('forbidden'));
 await assert.rejects(repo.read(ctx('judge'),{eventId:'fixture-event-b',id:d.id}),err('forbidden'));
 await assert.rejects(repo.create(ctx('judge'),{eventId:d.eventId,kind:'award_certificate',payload:award(),actor:'owner-a'}),err('invalid_input'));
 assert.equal((await repo.read(ctx('owner'),{eventId:d.eventId,id:d.id})).payload.participantRef,'fixture-pupil-1');
});
test('validated programme immutable snapshots and owner approval with revision and digest CAS',async()=>{
 await assert.rejects(make('liaison','programme',{...programme,segments:[{start:'08:30',end:'23:00',label:'Unapproved late finish'}]}),err('invalid_payload'));
 const d=await make('liaison','programme',programme);
 const revised=await repo.edit(ctx('liaison'),{...ref(d),payload:{...programme,title:'Revised synthetic programme'}});
 assert.equal(revised.revision,2);assert.notEqual(revised.digest,d.digest);
 await assert.rejects(repo.edit(ctx('liaison'),{...ref(d),payload:programme}),err('conflict'));
 const submitted=await repo.submit(ctx('liaison'),ref(revised));assert.equal(submitted.state,'submitted');
 await assert.rejects(repo.review(ctx('liaison'),{...ref(submitted),decision:'approve',reason:'No authority'}),err('forbidden'));
 await assert.rejects(repo.review(ctx('owner'),{...ref(submitted),expectedDigest:'a'.repeat(64),decision:'approve',reason:'Stale review'}),err('conflict'));
 const approved=await repo.review(ctx('owner'),{...ref(submitted),decision:'approve',reason:'Fixture approval'});assert.equal(approved.state,'approved');
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM ugt_school_doc_versions WHERE document_id=$1',[d.id])).rows[0].n,2);
 await assert.rejects(repo.edit(ctx('owner'),{...ref(approved),payload:programme}),err('conflict'));
 await assert.rejects(repo.review(ctx('owner'),{...ref(approved),decision:'approve',reason:'Duplicate'}),err('conflict'));
});
test('reject requires reason and revised draft keeps rejected historical version',async()=>{
 const d=await make('liaison','school_pack',draft());const submitted=await repo.submit(ctx('liaison'),ref(d));
 await assert.rejects(repo.review(ctx('owner'),{...ref(submitted),decision:'reject',reason:''}),err('invalid_input'));
 const rejected=await repo.review(ctx('owner'),{...ref(submitted),decision:'reject',reason:'Synthetic revision request'});
 assert.equal(rejected.state,'rejected');
 const revised=await repo.edit(ctx('liaison'),{...ref(rejected),payload:draft('Revised fixture')});
 assert.equal(revised.state,'draft');assert.equal(revised.revision,2);
 const old=await pool.query('SELECT payload FROM ugt_school_doc_versions WHERE document_id=$1 AND revision=1',[d.id]);assert.equal(old.rows[0].payload.title,'Synthetic school cultural day');
});
test('concurrent edits at one revision commit exactly one new snapshot',async()=>{
 const d=await make('owner','school_pack',draft());
 const outcomes=await Promise.allSettled(['Concurrent A','Concurrent B'].map(title=>repo.edit(ctx('owner'),{...ref(d),payload:draft(title)})));
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 const rejected=outcomes.find(x=>x.status==='rejected');assert.equal(rejected.reason.code,'conflict');
 const count=(await pool.query('SELECT count(*)::int AS n FROM ugt_school_doc_versions WHERE document_id=$1',[d.id])).rows[0].n;assert.equal(count,2);
});
test('membership revocation, expiry and actor revocation are checked on every request',async()=>{
 for(const who of ['revoked','expired'])await assert.rejects(make(who,'award_certificate',award()),err('forbidden'));
 await assert.rejects(make('inactive','award_certificate',award()),err('unauthorized'));
 const d=await make('prep','award_certificate',award('dance'));
 await pool.query("UPDATE ugt_school_doc_members SET active=false WHERE event_id='fixture-event-a' AND account_id='prep-a'");
 await assert.rejects(repo.read(ctx('prep'),{eventId:d.eventId,id:d.id}),err('forbidden'));
 await pool.query("UPDATE ugt_school_doc_members SET active=true WHERE event_id='fixture-event-a' AND account_id='prep-a'");
 sessions.set(ctx('prep'),{accountId:'prep-a',active:false});
 await assert.rejects(repo.read(ctx('prep'),{eventId:d.eventId,id:d.id}),err('unauthorized'));
 sessions.set(ctx('prep'),{accountId:'prep-a',active:true});
});
test('certificate reservation is owner-approved, event scoped, single-use, hashed, never issued',async()=>{
 const draft=await make('judge','award_certificate',award());
 await assert.rejects(repo.reserveCertificate(ctx('issuer'),ref(draft)),err('conflict'));
 await assert.rejects(pool.query('INSERT INTO ugt_school_doc_credentials(token_digest,document_id,event_id,revision,snapshot_digest,reserved_by) VALUES($1,$2,$3,$4,$5,$6)',['b'.repeat(64),draft.id,draft.eventId,draft.revision,draft.digest,'issuer-a']),/requires approved/);
 const approved=await approveAward();
 await assert.rejects(repo.reserveCertificate(ctx('other'),ref(approved)),err('forbidden'));
 await assert.rejects(repo.reserveCertificate(ctx('judge'),ref(approved)),err('forbidden'));
 const fresh=await repo.reserveCertificate(ctx('issuer'),ref(approved));
 assert.equal(fresh.state,'pending');assert.match(fresh.token,/^[A-Za-z0-9_-]{22}$/);
 const stored=(await pool.query('SELECT * FROM ugt_school_doc_credentials WHERE document_id=$1',[approved.id])).rows[0];
 assert.equal(stored.token_digest,verificationTokenDigest(fresh.token));assert.equal(stored.snapshot_digest,approved.digest);
 assert.ok(!JSON.stringify(stored).includes(fresh.token));assert.equal(stored.state,'pending');
 assert.deepEqual(await repo.lookupCertificate(fresh.token),{status:'not_issued'});
 assert.deepEqual(await repo.lookupCertificate(createVerificationToken()),{status:'not_found'});
 assert.deepEqual(await repo.lookupCertificate('UGT-AWD-27-001'),{status:'not_found'});
 await assert.rejects(repo.reserveCertificate(ctx('issuer'),ref(approved)),err('proof_exists'));
 await assert.rejects(repo.finalizeCertificate(ctx('owner'),{...ref(approved),token:fresh.token,pdfSha256:'a'.repeat(64),signatureEvidenceId:'synthetic'}),err('issuance_disabled'));
 const revoked=await repo.revoke(ctx('owner'),{...ref(approved),reason:'Synthetic revocation'});assert.equal(revoked.state,'revoked');
 assert.deepEqual(await repo.lookupCertificate(fresh.token),{status:'void'});
 assert.equal((await pool.query('SELECT state FROM ugt_school_doc_credentials WHERE document_id=$1',[approved.id])).rows[0].state,'void');
 const audit=await repo.auditHistory(ctx('owner'),{eventId:approved.eventId,id:approved.id});assert.deepEqual(audit.map(x=>x.action),['create','submit','approve','credential.reserve','revoke','credential.void']);assert.ok(!JSON.stringify(audit).includes(fresh.token));
 await assert.rejects(repo.auditHistory(ctx('judge'),{eventId:approved.eventId,id:approved.id}),err('forbidden'));
});
test('authorized lists are event-specific and modelling-only for Synapse, no raw token fields',async()=>{
 const dance=await make('owner','award_certificate',award('dance'));
 const model=await make('judge','award_certificate',award());
 await make('other','school_pack',draft('Other fixture'),'fixture-event-b');
 const judge=await repo.list(ctx('judge'),{eventId:'fixture-event-a'});
 assert.ok(judge.some(x=>x.id===model.id));assert.ok(!judge.some(x=>x.id===dance.id));
 assert.ok(judge.every(x=>x.eventId==='fixture-event-a'&&x.kind==='award_certificate'&&x.payload.category==='modelling'));
 assert.ok(!JSON.stringify(judge).includes('token_digest'));
 const owner=await repo.list(ctx('owner'),{eventId:'fixture-event-a'});assert.ok(owner.some(x=>x.id===dance.id));assert.ok(owner.every(x=>x.eventId==='fixture-event-a'));
 await assert.rejects(repo.list(ctx('judge'),{eventId:'fixture-event-b'}),err('forbidden'));
});
test('snapshot and audit rows cannot be updated or deleted; unavailability never means absent',async()=>{
 const d=await make('owner','school_pack',draft());
 await assert.rejects(pool.query('UPDATE ugt_school_doc_versions SET payload=$1 WHERE document_id=$2',[{},d.id]),/immutable/);
 await assert.rejects(pool.query('DELETE FROM ugt_school_doc_versions WHERE document_id=$1',[d.id]),/immutable/);
 await assert.rejects(pool.query('UPDATE ugt_school_doc_audit SET reason=\'tampered\' WHERE document_id=$1',[d.id]),/immutable/);
 await assert.rejects(pool.query('DELETE FROM ugt_school_doc_audit WHERE document_id=$1',[d.id]),/immutable/);
 await pool.query('ALTER TABLE ugt_school_doc_credentials RENAME TO ugt_school_doc_credentials_fixture_outage');
 try{assert.deepEqual(await repo.lookupCertificate(createVerificationToken()),{status:'unavailable'})}
 finally{await pool.query('ALTER TABLE ugt_school_doc_credentials_fixture_outage RENAME TO ugt_school_doc_credentials')}
});
test('audit failure rolls back header and inserted snapshot atomically; concurrent reservation succeeds once',async()=>{
 const d=await make('owner','school_pack',draft());
 await pool.query("CREATE FUNCTION ugt_school_doc_fixture_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='edit' THEN RAISE EXCEPTION 'fixture audit write failed'; END IF; RETURN NEW; END $$; CREATE TRIGGER fixture_audit_fail BEFORE INSERT ON ugt_school_doc_audit FOR EACH ROW EXECUTE FUNCTION ugt_school_doc_fixture_audit_fail()");
 try{
  await assert.rejects(repo.edit(ctx('owner'),{...ref(d),payload:draft('Must roll back')}),err('unavailable'));
  assert.equal((await repo.read(ctx('owner'),{eventId:d.eventId,id:d.id})).revision,1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM ugt_school_doc_versions WHERE document_id=$1',[d.id])).rows[0].n,1);
 }finally{await pool.query('DROP TRIGGER fixture_audit_fail ON ugt_school_doc_audit; DROP FUNCTION ugt_school_doc_fixture_audit_fail()')}
 const approved=await approveAward();
 const outcomes=await Promise.allSettled([repo.reserveCertificate(ctx('issuer'),ref(approved)),repo.reserveCertificate(ctx('owner'),ref(approved))]);
 assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(outcomes.find(x=>x.status==='rejected').reason.code,'proof_exists');
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM ugt_school_doc_credentials WHERE document_id=$1',[approved.id])).rows[0].n,1);
});
