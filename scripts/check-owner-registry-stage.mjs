import assert from 'node:assert/strict';
import test from 'node:test';
import {anchors,patchUniqueOwnerRegistryAnchors,stageOwnerRegistryWrapper,OWNER_REGISTRY_LIVE_BASE,PREACTIVATION_CUTOVER} from './owner-registry-live-anchors.mjs';
import {compileOwnerRegistryRuntime} from './stage-owner-registry-runtime.mjs';
test('all unique exact anchor replacements preserve unrelated wrapper bytes',()=>{
 const fixture='// unrelated header\n'+anchors.map(x=>x[1]).join('\n// divider\n')+'\n// unrelated footer';
 const expected='// unrelated header\n'+anchors.map(x=>x[2]).join('\n// divider\n')+'\n// unrelated footer';
 assert.equal(patchUniqueOwnerRegistryAnchors(fixture),expected);
 for(const [name,old]of anchors){
  assert.throws(()=>patchUniqueOwnerRegistryAnchors(fixture.replace(old,'')),new RegExp(name));
  assert.throws(()=>patchUniqueOwnerRegistryAnchors(fixture+'\n'+old),new RegExp(name));
 }
 assert.throws(()=>stageOwnerRegistryWrapper(fixture,'not-live',OWNER_REGISTRY_LIVE_BASE.version),/module bytes differ/);
 assert.throws(()=>stageOwnerRegistryWrapper(fixture,'not-live','wrong-version'),/module bytes differ/);
 assert(Number(PREACTIVATION_CUTOVER)>Date.now()+365*86400000);
});
test('compiled runtime exports exact existing and candidate owner interfaces',async()=>{
 const compiled=await compileOwnerRegistryRuntime();
 const r=await import('data:text/javascript,'+encodeURIComponent(compiled));
 for(const name of ['ownerSessionStorage','ownerSessionAlarm','ownerRegistryStorage','registryManagement','ownerRegistryCreate','ownerRegistryCheck','ownerRegistryEnd','registryConfig','registryAlarm'])assert.equal(typeof r[name],'function',name);
 assert.equal(typeof r.REGISTRY_KEY,'string');
 const env={CONTROL_ROOM_APPROVER:'fixture@example.invalid',SESSION_SECRET:'fixture',ADMIN_ACCESS_CODE:'fixture',UGT_RATE_LIMITER:{},UGT_OWNER_REGISTRY_CUTOVER_MS:PREACTIVATION_CUTOVER};
 assert.equal(r.registryConfig(env).active,false);assert.equal(r.registryConfig({...env,UGT_OWNER_REGISTRY_CUTOVER_MS:undefined}),null);
});
