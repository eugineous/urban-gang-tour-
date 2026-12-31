import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ownerSessionManagement} from '../control-owner-session.mjs';
const owner='owner@example.invalid',current={version:2,email:owner,token:'synthetic-only'};
const req=(method='GET',path='/api/admin/sessions')=>new Request('https://urbangangtour.co.ke'+path,{method});
test('v2 owner session management fails closed, not a successful empty list or revoke',async()=>{
 for(const method of ['GET','POST']){
  const response=ownerSessionManagement(req(method),current,owner);
  assert.equal(response.status,503);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await response.json(),{error:'owner_session_registry_unavailable',scope:'owner_v2',canRevokeOthers:false});
 }
 assert.equal(ownerSessionManagement(req('PUT'),current,owner).status,405);
});
test('no change for unrelated, unauthenticated or legacy routes',()=>{
 for(const c of [null,{version:1,email:owner,token:'fixture'},{version:2,email:'wrong',token:'fixture'},{version:2,email:owner}])assert.equal(ownerSessionManagement(req(),c,owner),null);
 assert.equal(ownerSessionManagement(req('GET','/api/admin/data'),current,owner),null);
});
