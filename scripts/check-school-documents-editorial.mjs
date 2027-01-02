import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleSchoolDocuments} from '../school-documents/hub.mjs';
const owner='owner@example.invalid',actor={version:2,email:owner,token:'fixture-only'};
test('editorial Studio contains compact mobile controls, distinct placement and blank consent sheet',async()=>{
 const res=handleSchoolDocuments(new Request('https://urbangangtour.co.ke/admin/documents'),actor,owner);assert.equal(res.status,200);
 const html=await res.text();
 for(const marker of ['id="studio-edit-tab"','id="studio-preview-tab"','id="studio-paper-placement"','id="studio-appreciation-role"','id="studio-consent-sheet"','id="studio-consent-meta"','No choice has been selected','Certificate of Appreciation'])assert.ok(html.includes(marker),marker);
 assert.match(res.headers.get('content-security-policy'),/img-src data:/);
 assert.match(res.headers.get('content-security-policy'),/font-src data:/);
 assert.match(html,/class="studio-paper-logo" src="data:image\/png;base64,/);
 assert.ok(!html.includes('fixture-only'));assert.match(html,/Not valid/);
});

import {readFileSync} from 'node:fs';
import {studioLogo,studioFontBytes,studioPublicAssetProof} from '../school-documents/studio-public-assets.mjs';
test('exact publicly tracked logo and fonts are embedded, byte-for-byte',()=>{const uris=[studioLogo,...studioFontBytes];assert.equal(uris.length,studioPublicAssetProof.length);for(const p of studioPublicAssetProof){const decoded=Buffer.from(uris[p.data].split(',')[1],'base64');assert.deepEqual(decoded,readFileSync(p.path),p.path);}});
