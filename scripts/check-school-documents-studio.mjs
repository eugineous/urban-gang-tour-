import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleSchoolDocuments} from '../school-documents/hub.mjs';
const owner='owner@example.invalid',current={version:2,email:owner,token:'fixture-only'};
const req=(path='/admin/documents',method='GET')=>new Request('https://urbangangtour.co.ke'+path,{method});
test('owner-only Studio has a native template editor, draft preview, print and download with nonce',async()=>{
 const r=handleSchoolDocuments(req(),current,owner);
 assert.equal(r.status,200);
 const html=await r.text();
 assert.match(html,/id="documents-studio"/,'missing template editor workspace');
 for(const marker of ['id="studio-template"','id="studio-fields"','id="studio-paper"','id="studio-print"','id="studio-download"','PREVIEW · Not issuing documents','Not valid','No school records are loaded'])assert.ok(html.includes(marker),marker);
 assert.match(r.headers.get('content-security-policy'),/script-src 'self' 'nonce-[^']+'/);
 assert.match(r.headers.get('content-security-policy'),/form-action 'none'/);
 assert.match(r.headers.get('cache-control'),/private, no-store/);
 assert.ok(!html.includes('fixture-only'));
});
test('Studio keeps exact owner, canonical origin, no query and GET/HEAD boundaries',async()=>{
 assert.equal(handleSchoolDocuments(req(),null,owner).status,401);
 assert.equal(handleSchoolDocuments(req(),{...current,email:'not-owner@example.invalid'},owner).status,401);
 assert.equal(handleSchoolDocuments(req('/admin/documents?eventId=example'),current,owner).status,404);
 assert.equal(handleSchoolDocuments(new Request('https://other.invalid/admin/documents'),current,owner).status,404);
 assert.equal(handleSchoolDocuments(req('/admin/documents','POST'),current,owner).status,405);
 const head=handleSchoolDocuments(req('/admin/documents','HEAD'),current,owner);
 assert.equal(head.status,200);assert.equal(await head.text(),'');
});
