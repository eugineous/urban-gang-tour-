import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {gzipSync} from 'node:zlib';
import {patchBudgetClientRuntime} from './stage-budget-client-compat.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const zip=s=>gzipSync(s).toString('base64');
const oldVersion='10029daf258086c8c0f9',suffix='function fixture(){return X?.version!==2||!X.token||!t||X.email!==t} var flags={defaultEnabled:!0};export{a as legacyAdminAsset,b as legacyAdminPage};';
const old='var j={version:"'+oldVersion+'",js:"'+zip('prior')+'",css:"'+zip('css')+'"};'+suffix;
const js='const f={expectedVersion:3,expectedEventRevision:"100.000000",kind:"budget.save",label:"Reload verified event"};',css='body{color:black}';
const payload={version:createHash('sha256').update(js).update(css).digest('hex').slice(0,20),js:zip(js),css:zip(css)};
const pin={baseSha:hash(old),baseVersion:oldVersion};
test('payload-only replacement retains exact protected renderer suffix and reverse',()=>{const p=patchBudgetClientRuntime(old,payload,pin);assert.ok(p.result.endsWith(suffix));assert.equal(p.version,payload.version);assert.equal(p.sha,hash(p.result));assert.equal(p.jsBytes,js.length)});
test('old runtime, missing owner guard, bad/mismatched/unrebuilt candidate payload are rejected',()=>{
 assert.throws(()=>patchBudgetClientRuntime(old+' ',payload,pin));
 const bad=old.replace('X?.version!==2||!X.token||!t||X.email!==t','true');assert.throws(()=>patchBudgetClientRuntime(bad,payload,{...pin,baseSha:hash(bad)}));
 for(const bad of [{...payload,version:oldVersion},{...payload,version:'a'.repeat(20)},{...payload,js:'invalid!'},null])assert.throws(()=>patchBudgetClientRuntime(old,bad,pin));
 const generic='const x=1;',unbuilt={version:createHash('sha256').update(generic).update(css).digest('hex').slice(0,20),js:zip(generic),css:zip(css)};assert.throws(()=>patchBudgetClientRuntime(old,unbuilt,pin));
});
