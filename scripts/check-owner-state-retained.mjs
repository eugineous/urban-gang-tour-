// Exercise only the two exact retained GET closures; optional original Worker file
// additionally validates anchor counts, before/after hashes and reversibility.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const plan=JSON.parse(readFileSync(new URL('../docs/reconstruction-2027/owner-state-read-compiled-anchors.json',import.meta.url),'utf8'));
const sha=s=>createHash('sha256').update(s).digest('hex');
if(process.argv[2]){
 const original=readFileSync(process.argv[2],'utf8');assert.equal(sha(original),plan.shaBefore);assert.equal(original.length,plan.oldLength);
 let patched=original;for(const a of plan.replacements){assert.equal(patched.split(a.old).length-1,a.count);patched=patched.replace(a.old,a.new);}
 assert.equal(sha(patched),plan.shaAfter);assert.equal(patched.length,plan.newLength);
 for(const a of [...plan.replacements].reverse()){assert.equal(patched.split(a.new).length-1,a.count);patched=patched.replace(a.new,a.old);}
 assert.equal(patched,original);
}
const mockState={auth:true,owner:true,hasDb:true,rows:[],fail:false,queries:0};
const q=async sql=>{assert.match(sql,/^SELECT /);assert.doesNotMatch(sql,/CREATE|ALTER|INSERT|DELETE|UPDATE /);mockState.queries++;if(mockState.fail)throw Error('fixture private failure');return mockState.rows;};
const db={hasDb:()=>mockState.hasDb,q};
const auth={XD:async()=>mockState.auth,jm:()=>mockState.owner};
const d={NextResponse:{json:(value,init={})=>({value,status:init.status??200,headers:init.headers||{}})}};
const fixtures=[{patch:plan.replacements[0],scope:{d,g:auth,i:db,process:{env:{}}},unauth:403,error:'security_unavailable'}, {patch:plan.replacements[1],scope:{d,f:auth,e:db,i:(error,status)=>({value:{error},status}),j:/^[^\s@]+@[^\s@]+\.[^\s@]+$/,h:{OU:x=>['events','bookings'].includes(x),iz:['events','bookings']}},unauth:401,error:'admin_directory_unavailable'}];
const sec={password_row:false,custom_password_set:false,gmail_connected:false,gmail_email:null,gmail_updated_at:null,row_filter_active:false};
const admin={email:'fixture@example.invalid',role:'crew_admin',perms:['events'],added_at:'fixture'};
for(const [idx,f] of fixtures.entries()){
 const get=vm.runInNewContext(f.patch.new+'\n l',f.scope);
 Object.assign(mockState,{auth:false,owner:true,hasDb:true,fail:false,queries:0});
 assert.equal((await get({})).status,f.unauth);assert.equal(mockState.queries,0);
 Object.assign(mockState,{auth:true,owner:false});
 assert.equal((await get({})).status,f.unauth);assert.equal(mockState.queries,0);
 Object.assign(mockState,{owner:true,hasDb:false});
 let r=await get({});assert.equal(r.status,503);assert.equal(r.value.error,f.error);assert.equal(mockState.queries,0);
 Object.assign(mockState,{hasDb:true,fail:true});r=await get({});assert.equal(r.status,503);assert.equal(r.value.error,f.error);assert.equal(r.headers['Cache-Control'],'private, no-store');
 mockState.fail=false;
 const failures=idx===0?[[],[{}],[{...sec,row_filter_active:true}],[{...sec,password_row:true}],[{...sec,gmail_connected:true}]]:[[],[{}],[{row_filter_active:true,rows:[]}],[{row_filter_active:false,rows:null}],[{row_filter_active:false,rows:[{...admin,perms:['bogus']}]}],[{row_filter_active:false,rows:[admin,admin]}]];
 for(const rows of failures){mockState.rows=rows;r=await get({});assert.equal(r.status,503);assert.equal(r.value.error,f.error);}
 mockState.rows=idx===0?[sec]:[{row_filter_active:false,rows:[]}];r=await get({});assert.equal(r.status,200);assert.equal(r.value.ok,true);
 if(idx===0){assert.equal(r.value.customPasswordSet,false);assert.equal(r.value.gmail.connected,false);mockState.rows=[{...sec,password_row:true,custom_password_set:true,gmail_connected:true,gmail_email:'fixture@example.invalid'}];}
 else{assert.equal(r.value.rows.length,0);mockState.rows=[{row_filter_active:false,rows:JSON.stringify([admin])}];}
 r=await get({});assert.equal(r.status,200);assert.equal(r.headers['Cache-Control'],'private, no-store');
 if(idx===0){assert.equal(r.value.customPasswordSet,true);assert.equal(r.value.gmail.email,'fixture@example.invalid');}
 else{assert.equal(r.value.rows[0].role,'crew_admin');assert.equal(r.value.rows[0].perms[0],'events');}
}
console.log('Two exact retained owner GET closures passed mocked auth/no-db/failure/filtered/empty/confirmed rows. No real mutation or database connection.');
