import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {opsAction,cloudCallback,cloudCutoff,cloudRelayTools,resource} from '../ai-ops/service.mjs';
const env={SESSION_SECRET:'synthetic-only-test-secret',CONTROL_ROOM_APPROVER:'owner@example.test'};
function fixture(){
 const rows=new Map();
 const storage={getAlarm:async()=>null,setAlarm:async()=>{},get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix,limit})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async fn=>fn(storage)};
 const mail=async p=>Response.json(p.action==='state'?{accounts:[{id:'a',provider:'gmail',email:'fixture@gmail.com',addresses:['fixture@gmail.com']}]}:{messages:[]});
 const social=async()=>Response.json({accounts:[]});
 const act=p=>opsAction(storage,env,p,mail,social);
 const owner=(action,p={})=>act({owner:true,action,session:'synthetic',...p});
 const authorize=async redirect_uri=>{const verifier='q'.repeat(43),code_challenge=createHash('sha256').update(verifier).digest('base64url');const r=await act({action:'oauth_register',redirect_uris:[redirect_uri],token_endpoint_auth_method:'none'});const a=await owner('oauth_grant',{client_id:r.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'state',code_challenge,code_challenge_method:'S256'});return {...await act({action:'oauth_exchange',client_id:r.client_id,redirect_uri,resource,grant_type:'authorization_code',code:a.code,code_verifier:verifier}),client_id:r.client_id}};
 return {act,owner,authorize};
}
test('relay exact callback, token restriction, normal grant unaffected, expiry and refresh',async()=>{
 const f=fixture(),standard='https://chatgpt.com/connector_platform_oauth_redirect';
 let state=await f.owner('state');
 await f.owner('configure_access',{enabled:true,expectedRevision:state.accessRevision,mailboxes:[{id:'a',from:'fixture@gmail.com',canRead:true}],socialAccounts:[],financeLedger:true});
 for(const redirect of [cloudCallback+'?evil=1',cloudCallback+'/',cloudCallback.replace('https:','http:'),cloudCallback.replace('euginemicah','unknown')])await assert.rejects(f.act({action:'oauth_register',redirect_uris:[redirect],token_endpoint_auth_method:'none'}),/Unsupported/);
 const normal=await f.authorize(standard);
 const relay=await f.authorize(cloudCallback);
 assert.equal((await f.act({action:'authenticate',token:normal.access_token})).financeLedger,true);
 const auth=await f.act({action:'authenticate',token:relay.access_token});assert.deepEqual(auth,{ok:true,financeLedger:false,cloudRelay:true});
 assert.equal(cloudRelayTools.has('finance_ledger_read'),false);assert.equal(cloudRelayTools.has('business_snapshot'),false);
 await assert.rejects(f.act({token:relay.access_token,tool:'finance_ledger_read',args:{section:'summary'}}),/not authorised/);
 await assert.rejects(f.act({token:relay.access_token,tool:'create_work',args:{department:'Finance',title:'No',details:'No'}}),/not authorised/);
 await f.act({token:normal.access_token,tool:'create_work',args:{department:'Finance',title:'Private',details:'Do not show'}});
 await f.act({token:normal.access_token,tool:'create_work',args:{department:'Communications',title:'Safe',details:'Show'}});
 const result=await f.act({token:relay.access_token,tool:'list_work',args:{}});assert.equal(result.work.length,1);assert.equal(result.work[0].title,'Safe');
 const refreshed=await f.act({action:'oauth_exchange',grant_type:'refresh_token',client_id:relay.client_id,refresh_token:relay.refresh_token,resource});assert.equal((await f.act({action:'authenticate',token:refreshed.access_token})).cloudRelay,true);
 const orig=Date.now;Date.now=()=>cloudCutoff;
 try{
  await assert.rejects(f.act({action:'oauth_register',redirect_uris:[cloudCallback],token_endpoint_auth_method:'none'}),/Unsupported/);
  assert.equal((await f.act({action:'authenticate',token:refreshed.access_token})).denied,true);
  await assert.rejects(f.act({action:'oauth_exchange',grant_type:'refresh_token',client_id:relay.client_id,refresh_token:refreshed.refresh_token,resource}),/invalid_grant/);
 }finally{Date.now=orig;}
});
