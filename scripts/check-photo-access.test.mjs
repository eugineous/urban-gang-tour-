import assert from 'node:assert/strict';
import test from 'node:test';
import {photoPage} from '../control-photos.mjs';

const req=new Request('https://urbangangtour.co.ke/admin/photo-tools',{headers:{cookie:'visitor=unrelated'}});
const current={token:'staff-test'};
test('an anonymous visit goes to Media sign-in without a directory read',async()=>{
 const response=await photoPage(req,null);
 assert.equal(response.status,302);
 assert.equal(response.headers.get('Location'),'/admin?tab=Gallery');
 assert.match(response.headers.get('cache-control'),/private, no-store/);
});
test('no access on stale sessions, missing gallery permission or uncertain identity',async()=>{
 for(const [status,body,expected] of [
  [401,{},401],[503,{},503],[200,{ok:true,scope:'crew_admin',perms:['events']},403],
  [200,{ok:true,scope:'unknown',perms:['gallery']},403],[200,{ok:false,scope:'super_admin'},403],
 ]){
  const res=await photoPage(req,current,{fetch:async check=>{
   assert.equal(new URL(check.url).pathname,'/api/admin/me');
   assert.equal(check.headers.get('cookie'),'ugt_admin=staff-test');
   return Response.json(body,{status});
  }});
  assert.equal(res.status,expected);
  assert.equal(res.headers.get('cloudflare-cdn-cache-control'),'no-store');
 }
 assert.equal((await photoPage(req,current,{fetch:async()=>{throw Error('offline')}})).status,503);
});
