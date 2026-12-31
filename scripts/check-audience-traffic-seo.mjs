import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifiedRows,verifiedTrafficRows,verifiedSettingsResponse,applyRead,waiting,editSetting,canSaveSetting,sameSetting} from '../app/admin/settings-guard.ts';
const ok=rows=>({ok:true,rows});
test('failed read is not zero; independently recovered data is retained and labeled stale',()=>{
 let users=applyRead(waiting(),verifiedRows(200,ok([{id:1}]))),subs=applyRead(waiting(),verifiedRows(503,{error:'db_not_configured'}));
 assert.deepEqual(users,{state:'ready',value:[{id:1}]});assert.deepEqual(subs,{state:'unavailable',value:null});
 users=applyRead(users,verifiedRows(500,{}));assert.deepEqual(users,{state:'unavailable',value:[{id:1}]});
 users=applyRead(users,verifiedRows(200,ok([])));assert.deepEqual(users,{state:'ready',value:[]});
 assert.equal(verifiedRows(200,{rows:[]}),null);assert.equal(verifiedRows(200,ok([null])),null);
});
test('traffic never presents malformed evidence as zero',()=>{
 assert.equal(verifiedTrafficRows(503,{}),null);
 assert.deepEqual(verifiedTrafficRows(200,ok([])),[]);
 assert.equal(verifiedTrafficRows(200,ok([{period:'recent',day:'2026-12-29',hits:null}])),null);
 assert.equal(verifiedTrafficRows(200,ok([{period:'recent',day:'2026-12-29',hits:3},{period:'recent',day:'2026-12-29',hits:3}])),null);
 assert.equal(verifiedTrafficRows(200,ok([{period:'recent',day:'2026-12-29',hits:'3'}])).length,1);
});
test('settings protect unsaved draft and hidden fields, stop after failed read or conflicting refresh',()=>{
 const saved=verifiedSettingsResponse(200,ok([{key:'site',value:{announcement:'Original',other:'preserve'}}]));
 assert.equal(verifiedSettingsResponse(503,{error:'db_not_configured'}),null);
 assert.equal(verifiedSettingsResponse(200,ok([{key:'site',value:'malformed'}])),null);
 assert.equal(verifiedSettingsResponse(200,ok([{key:'site',value:{}},{key:'site',value:{}}])),null);
 const drafts=editSetting({},saved,'site','announcement','New');
 assert.equal(drafts.site.value.other,'preserve');assert.equal(canSaveSetting({state:'ready',value:saved},'site',drafts.site),true);
 assert.equal(canSaveSetting({state:'unavailable',value:saved},'site',drafts.site),false);
 const changed={site:{announcement:'Other editor',other:'preserve'}};
 assert.equal(canSaveSetting({state:'ready',value:changed},'site',drafts.site),false);
 assert.equal(drafts.site.value.announcement,'New');assert.equal(sameSetting({b:2,a:1},{a:1,b:2}),true);
});
test('integration scopes independent sources and only verifies settings after a fresh readback',()=>{
 const s=readFileSync(new URL('../app/admin/AdminApp.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(s.match(/const viewFor:[\s\S]*?};/)[0],/People:|Traffic:/);
 assert.match(s,/useVerifiedView\('users',verifiedRows,onExpired\),subs=useVerifiedView\('subscribers',verifiedRows,onExpired\)/);
 assert.match(s,/useVerifiedView\("traffic",verifiedTrafficRows,onExpired\)/);
 assert.match(s,/if\(!sameSetting\(fresh\[key\],draft.base\)\)/);
 assert.match(s,/!actual\|\|!sameSetting\(actual\[key\],draft.value\)/);
 assert.match(s,/Saved and verified from the server/);
});
