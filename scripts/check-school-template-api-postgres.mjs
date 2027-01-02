import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Pool} from 'pg';
import {createSchoolDocumentDraftHandler,schoolDocumentAccountId} from '../school-documents/draft-api.mjs';
import {encodeManifest,parentValues} from './school-template-fixture.mjs';
assert.equal(process.env.TOUR_SCHOOL_DOC_LOCAL_PG,'1');
assert.ok(process.getuid()>0);
assert.equal(execFileSync('ip',['route','show'],{encoding:'utf8'}).trim(),'');
assert.equal(execFileSync('ip',['-6','route','show'],{encoding:'utf8'}).trim(),'');
assert.equal(execFileSync('ip',['-o','link','show'],{encoding:'utf8'}).trim().split('\n').length,1);
for(const key of Object.keys(process.env))assert.ok(!/(DATABASE_URL|DIRECT_URL|PGPASSWORD|NEON|AIVEN|SUPABASE|TOKEN|SECRET)/i.test(key));
const origin='https://urbangangtour.co.ke',path='/api/admin/school-documents';
const manifest=encodeManifest(),accounts={owner:'owner@example.invalid',liaison:'liaison@example.invalid',judge:'judge@example.invalid',other:'other@example.invalid'};
let dir,socket,pool,handler,enabled=true,opens=0,ends=0,started=false;
const options=()=>({host:socket,port:55433,user:'fixture_user',database:'postgres',max:3});
const openPool=async()=>{opens++;const p=new Pool(options());const end=p.end.bind(p);p.end=async()=>{ends++;await end()};return p};
const auth=async(req)=>{const who=req.headers.get('x-test-actor');return who==='shared'?{accountId:null,active:true}:accounts[who]?{accountId:schoolDocumentAccountId(accounts[who]),active:true}:null};
const provider=async(expected)=>expected===manifest.sha256?manifest:null;
const mk=(method,who,body,extra={},qs='')=>new Request(origin+path+qs,{method,headers:{...(who?{'x-test-actor':who}:{}),...(method==='POST'?{'Content-Type':'application/json',Origin:origin}:{}),...extra},...(body!==undefined?{body:typeof body==='string'?body:JSON.stringify(body)}:{})});
const call=(action,who,input,extra={})=>handler(mk('POST',who,{action,input},extra));
const json=async(r,s)=>{assert.equal(r.status,s);assert.match(r.headers.get('cache-control'),/no-store/);return r.json()};
const payload=()=>({title:'Synthetic parent pack',date:'2027-01-22',body:'Fixture only',templateDraft:{templateKey:'parent-pack',manifestSha256:manifest.sha256,values:parentValues}});
const ref=d=>({eventId:d.eventId,id:d.id,expectedRevision:d.revision,expectedDigest:d.digest});
async function make(){const r=await call('create','liaison',{eventId:'fixture-a',kind:'school_pack',payload:payload()});return (await json(r,201)).document}
before(async()=>{
 try{
  dir=await mkdtemp(join(tmpdir(),'ugt-school-api-fixture-'));socket=join(dir,'socket');await mkdir(socket,{mode:0o700});
  execFileSync('initdb',['-D',join(dir,'data'),'-A','trust','-U','fixture_user','--no-locale','--nosync'],{stdio:'pipe'});
  execFileSync('pg_ctl',['-D',join(dir,'data'),'-o',"-F -c listen_addresses='' -c unix_socket_directories="+socket+' -p 55433','-l',join(dir,'server.log'),'-w','start'],{stdio:'pipe'});started=true;
  pool=new Pool(options());
  await pool.query(await readFile(new URL('../school-documents/schema-review.sql',import.meta.url),'utf8'));
  await pool.query("INSERT INTO ugt_school_doc_events(event_id) VALUES ('fixture-a'),('fixture-b')");
  for(const [key,event,role] of [['owner','fixture-a','owner'],['liaison','fixture-a','school_liaison'],['judge','fixture-a','synapse_judge'],['other','fixture-b','owner']])await pool.query('INSERT INTO ugt_school_doc_members(event_id,account_id,role,active) VALUES($1,$2,$3,true)',[event,schoolDocumentAccountId(accounts[key]),role]);
  handler=createSchoolDocumentDraftHandler({enabled:()=>enabled,authenticate:auth,requireOrigin:r=>r.headers.get('origin')===origin,sameOrigin:r=>!r.headers.has('origin')||r.headers.get('origin')===origin,openPool,resolveManifest:provider});
 }catch(e){if(pool){await pool.end().catch(()=>{});pool=undefined}if(started){try{execFileSync('pg_ctl',['-D',join(dir,'data'),'-m','immediate','-w','stop'],{stdio:'pipe'})}catch{};started=false}if(dir)await rm(dir,{recursive:true,force:true});throw e}
});
after(async()=>{
 if(pool)await pool.end();
 if(started)execFileSync('pg_ctl',['-D',join(dir,'data'),'-m','fast','-w','stop'],{stdio:'pipe'});
 if(dir)await rm(dir,{recursive:true,force:true});
});
test('anonymous/shared-code/disabled/cross-origin gates, unsupported actions and bounded body before database',async()=>{
 const before=opens;
 assert.equal(schoolDocumentAccountId('admin'),null);assert.equal(schoolDocumentAccountId(' Owner@Example.Invalid '),schoolDocumentAccountId(accounts.owner));assert.match(schoolDocumentAccountId(accounts.owner),/^[a-f0-9]{64}$/);
 await json(await handler(mk('GET',null,undefined,{},'?action=list&eventId=fixture-a')),401);
 await json(await handler(mk('GET','shared',undefined,{},'?action=list&eventId=fixture-a')),401);
 enabled=false;try{await json(await handler(mk('GET','owner',undefined,{},'?action=list&eventId=fixture-a')),503)}finally{enabled=true}
 await json(await call('create','owner',{eventId:'fixture-a',kind:'school_pack',payload:payload()},{Origin:'https://other.invalid'}),403);
 await json(await handler(mk('POST','owner','x'.repeat(30000))),413);
 await json(await call('finalizeCertificate','owner',{}),400);
 await json(await call('reserveCertificate','owner',{}),400);
 await json(await handler(mk('GET','owner',undefined,{},'?action=list&eventId=fixture-a&eventId=fixture-b')),400);
 assert.equal(opens,before,'no pool access before validated authorized action');
});
test('authenticated parent pack persisted, preview two actual PDF pages, stale version and forbidden inputs denied',async()=>{
 const d=await make();assert.equal(d.payload.templateDraft.templateKey,'parent-pack');assert.equal(d.payload.templateDraft.manifestSha256,manifest.sha256);
 const p=await call('preview','liaison',ref(d));assert.equal(p.status,200);
 assert.match(p.headers.get('cache-control'),/no-store/);assert.equal(p.headers.get('content-type'),'application/pdf');assert.equal(p.headers.get('x-ugt-document-preview'),'synthetic-draft');
 const file=join(dir,'preview.pdf');await writeFile(file,Buffer.from(await p.arrayBuffer()));
 const info=execFileSync('pdfinfo',[file],{encoding:'utf8'});assert.match(info,/^Pages:\s+2$/m);
 const extracted=execFileSync('pdftotext',['-layout',file,'-'],{encoding:'utf8'});assert.equal(extracted.split('DRAFT PREVIEW').length-1,2);assert.match(extracted,/SYNTHETIC SCHOOL/);assert.match(extracted,/Guardian fields remain blank/);assert.doesNotMatch(extracted,/VALID CERTIFICATE|Signature: Fixture/);
 const bad={...payload(),templateDraft:{...payload().templateDraft,values:[{slotId:'03-Parent-and-Media-Consent:0:3',value:'yes'}]}};
 await json(await call('edit','liaison',{...ref(d),payload:bad}),400);
 const revised=(await json(await call('edit','liaison',{...ref(d),payload:{...payload(),title:'Revised synthetic parent pack'}}),200)).document;
 await json(await call('preview','liaison',ref(d)),409);
 const nextPreview=await call('preview','liaison',ref(revised));assert.equal(nextPreview.status,200);assert.equal(nextPreview.headers.get('content-type'),'application/pdf');await nextPreview.arrayBuffer();
 const after=(await json(await handler(mk('GET','liaison',undefined,{},'?action=read&eventId=fixture-a&id='+revised.id)),200)).document;assert.equal(after.revision,2);
});
test('event scopes, approval and private audit, revoked preview denied; no issuing API',async()=>{
 const d=await make();await json(await call('preview','other',ref(d)),403);
 await json(await call('preview','judge',ref(d)),404);
 const submitted=(await json(await call('submit','liaison',ref(d)),200)).document;
 await json(await call('review','liaison',{...ref(submitted),decision:'approve',reason:'Fixture no authority'}),403);
 const approved=(await json(await call('review','owner',{...ref(submitted),decision:'approve',reason:'Fixture owner approval'}),200)).document;assert.equal(approved.state,'approved');
 const audit=(await json(await handler(mk('GET','owner',undefined,{},'?action=audit&eventId=fixture-a&id='+d.id)),200)).audit;assert.deepEqual(audit.map(x=>x.action),['create','submit','approve']);
 await json(await handler(mk('GET','judge',undefined,{},'?action=audit&eventId=fixture-a&id='+d.id)),403);
 const revoked=(await json(await call('revoke','owner',{...ref(approved),reason:'Fixture revocation'}),200)).document;
 await json(await call('preview','owner',ref(revoked)),409);
 assert.equal(opens,ends,'each per-request pool closed');
});
test('manifest unavailable or mismatched cannot save template draft; backend failure is explicit and sanitized',async()=>{
 const unavailable=createSchoolDocumentDraftHandler({enabled:()=>true,authenticate:auth,requireOrigin:()=>true,sameOrigin:()=>true,openPool,resolveManifest:async()=>null});
 const r=await unavailable(mk('POST','liaison',{action:'create',input:{eventId:'fixture-a',kind:'school_pack',payload:payload()}}));const j=await json(r,503);assert.equal(j.error,'template_manifest_unavailable');
 const failed=createSchoolDocumentDraftHandler({enabled:()=>true,authenticate:auth,requireOrigin:()=>true,sameOrigin:()=>true,openPool:async()=>{throw Error('private failure detail')},resolveManifest:provider});
 const f=await json(await failed(mk('GET','owner',undefined,{},'?action=list&eventId=fixture-a')),503);assert.ok(!JSON.stringify(f).includes('private failure'));
 assert.equal(opens,ends,'pools closed even on template validation failure');
});
test('configurable award draft classification persists explicit nonwinner placement, no fabricated first place',async()=>{
 const base={title:'Synthetic award',date:'2027-01-22',participantRef:'fixture-student-a',category:'dance',placement:'second_runner_up',certificateClass:'achievement',distinctionTitle:'Creative performance'};
 const received=(await json(await call('create','owner',{eventId:'fixture-a',kind:'award_certificate',payload:base}),201)).document;
 assert.equal(received.payload.certificateClass,'achievement');assert.equal(received.payload.placement,'second_runner_up');assert.equal(received.payload.placementLabel,'Second runner-up / 3rd place');
 const incorrect={...base,certificateClass:'participation'};
 await json(await call('create','owner',{eventId:'fixture-a',kind:'award_certificate',payload:incorrect}),400);
 const titleAward={...base,certificateClass:'excellence',placement:'school_title',distinctionTitle:'Miss Example School'};
 const title=(await json(await call('create','owner',{eventId:'fixture-a',kind:'award_certificate',payload:titleAward}),201)).document;assert.equal(title.payload.placementLabel,'Miss Example School');
 const badOriginal={...base,templateDraft:{templateKey:'09-Achievement',manifestSha256:manifest.sha256,values:[{slotId:'09-Achievement:0:1',value:'Dance'}]}};
 await json(await call('create','owner',{eventId:'fixture-a',kind:'award_certificate',payload:badOriginal}),409);
});
