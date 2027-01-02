import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canSchoolDocumentAction,createVerificationToken,verificationTokenDigest,publicCertificateProjection,validateProgrammeDraft} from '../school-documents/trust.mjs';
import {handleSchoolDocuments} from '../school-documents/hub.mjs';
import {readFileSync} from 'node:fs';
const actor={accountId:'crew',active:true},same={accountId:'crew',eventId:'school-a',role:'synapse_judge',active:true};
test('Synapse is restricted to modelling drafts at its assigned event',()=>{
 assert.equal(canSchoolDocumentAction(actor,same,'school-a','award.submit','modelling'),true);
 assert.equal(canSchoolDocumentAction(actor,same,'school-b','award.submit','modelling'),false);
 assert.equal(canSchoolDocumentAction(actor,same,'school-a','award.submit','dance'),false);
 for(const action of ['certificate.issue','certificate.download','agreement.read','vault.read','programme.publish'])assert.equal(canSchoolDocumentAction(actor,same,'school-a',action,'modelling'),false);
 assert.equal(canSchoolDocumentAction({...actor,active:false},same,'school-a','award.submit','modelling'),false);
 assert.equal(canSchoolDocumentAction(actor,{...same,accountId:'other'},'school-a','award.submit','modelling'),false);
 assert.equal(canSchoolDocumentAction(actor,{...same,active:false},'school-a','award.submit','modelling'),false);
});
test('new QR credential is unpredictable and hashed, public projection does not contain identifying information',()=>{
 const tokens=new Set(Array.from({length:256},()=>createVerificationToken()));
 assert.equal(tokens.size,256);
 const token=[...tokens][0];assert.match(token,/^[A-Za-z0-9_-]{22}$/);
 assert.match(verificationTokenDigest(token),/^[a-f0-9]{64}$/);assert.notEqual(verificationTokenDigest(token),token);
 assert.equal(verificationTokenDigest('UGT-CERTW-27-001'),null);
 const privateRecord={status:'issued',pdfSha256:'a'.repeat(64),approvedAt:'2027-01-01T12:00:00Z',type:'winner',serial:'UGT-AWD-27-0001',name:'PRIVATE STUDENT',school:'PRIVATE SCHOOL',contact:'PRIVATE PHONE',reason:'PRIVATE REASON',token};
 const actual=publicCertificateProjection(privateRecord);
 assert.deepEqual(actual,{status:'valid',issuer:'Urban Gang Tour Africa',type:'winner',serial:'UGT-AWD-27-0001'});
 assert.equal(publicCertificateProjection({...privateRecord,status:'draft'}).status,'not_issued');
 assert.equal(publicCertificateProjection({...privateRecord,pdfSha256:''}).status,'not_issued');
 assert.equal(publicCertificateProjection({...privateRecord,status:'void'}).status,'void');
 assert.equal(publicCertificateProjection(null).status,'not_found');
 assert.equal(publicCertificateProjection(undefined).status,'unavailable');
});
test('programme rejects overlap, unapproved late finish and extra pupil fields',()=>{
 const good={title:'Cultural Day',date:'2027-01-15',segments:[{start:'08:30',end:'09:00',label:'Nganya Showdown'},{start:'09:00',end:'09:40',label:'Talk show'},{start:'09:40',end:'10:00',label:'Tree planting'},{start:'10:00',end:'17:00',label:'Talent programme'}]};
 assert.deepEqual(validateProgrammeDraft(good),good);
 assert.throws(()=>validateProgrammeDraft({...good,date:'2027-02-31'}));
 assert.throws(()=>validateProgrammeDraft({...good,segments:[...good.segments,{start:'16:30',end:'17:00',label:'Overlap'}]}));
 assert.throws(()=>validateProgrammeDraft({...good,segments:[{start:'08:30',end:'23:00',label:'Extension'}]}));
 assert.throws(()=>validateProgrammeDraft({...good,studentNames:['PRIVATE']}));
 assert.throws(()=>validateProgrammeDraft({...good,segments:[{start:'08:30',end:'09:00',label:'Talk',participants:['PRIVATE']}]}));
});
test('owner hub requires verified exact owner V2, supports GET/HEAD only, no issued record claim',async()=>{
 const owner='owner@example.invalid',actor={version:2,token:'fixture-only',email:owner};
 const req=(path,method='GET',base='https://urbangangtour.co.ke')=>new Request(base+path,{method});
 for(const bad of [null,{version:1,token:'x',email:owner},{...actor,email:'crew@example.invalid'},{version:2,email:owner}])assert.equal(handleSchoolDocuments(req('/admin/documents'),bad,owner).status,401);
 assert.equal(handleSchoolDocuments(req('/admin/documents','POST'),actor,owner).status,405);
 assert.equal(handleSchoolDocuments(req('/admin/documents','GET','https://example.invalid'),actor,owner).status,404);
 assert.equal(handleSchoolDocuments(req('/admin/document-vault'),actor,owner),null);
 const res=handleSchoolDocuments(req('/admin/documents'),actor,owner);assert.equal(res.status,200);
 assert.match(res.headers.get('cache-control'),/no-store/);assert.match(res.headers.get('x-robots-tag'),/noindex/);
 const html=await res.text();
 for(const s of ['School packs','Agreements &amp; budgets','Programmes','Awards &amp; certificates','Archive','PREVIEW','No school records are loaded','/admin/document-vault','/admin?tab=Documents'])assert.ok(html.includes(s),s);
 assert.equal(await handleSchoolDocuments(req('/admin/documents','HEAD'),actor,owner).text(),'');
 assert.ok(!html.includes(actor.token));assert.ok(!html.includes(actor.email));
});
test('source routes owner hub through current control-room boundary without replacing archive',()=>{
 const control=readFileSync('control-room.mjs','utf8'),nav=readFileSync('control-workspaces/console.mjs','utf8');
 assert.match(control,/handleSchoolDocuments\(req,current,owner\)/);
 assert.ok(nav.includes("direct('/admin/documents','Documents'"));
 assert.ok(nav.includes("tab('Documents','Issued documents & templates'"));
});
