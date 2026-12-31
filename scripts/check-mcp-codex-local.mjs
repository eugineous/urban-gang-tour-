import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {opsAction,definitions,resource} from '../ai-ops/service.mjs';
import {handleOps} from '../ai-ops/gateway.mjs';
const baseEnv={SESSION_SECRET:'fixture-only',CONTROL_ROOM_APPROVER:'owner@example.test'};
const origin='https://urbangangtour.co.ke';
const mockStore=()=>{const m=new Map();const s={getAlarm:async()=>null,setAlarm:async()=>{},get:async k=>m.get(k),put:async(k,v)=>m.set(k,v),delete:async k=>m.delete(k),list:async({prefix,limit})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async fn=>fn(s)};return s;};
const mail=async p=>Response.json(p.action==='state'?{accounts:[{id:'mail1',provider:'gmail',email:'owner@example.test',addresses:['owner@example.test']}]}:{messages:[]});
const social=async()=>Response.json({accounts:[]});
test('Codex approved loopback registration only; exact callback binding and PKCE remain enforced',async()=>{
 const storage=mockStore(),act=d=>opsAction(storage,baseEnv,d,mail,social),owner=(action,x={})=>act({action,owner:true,session:'fixture',...x});
 await owner('activate',{mailboxes:[{id:'mail1',from:'owner@example.test',canRead:true}]});
 const redirects=['http://localhost:39053/callback/BKj9umzr4ef_','http://127.0.0.1:49152/callback','http://[::1]:1234/callback','https://chatgpt.com/connector_platform_oauth_redirect'];
 for(const r of redirects){const a=await act({action:'oauth_register',redirect_uris:[r],token_endpoint_auth_method:'none'});assert.deepEqual(a.redirect_uris,[r]);}
 for(const r of ['http://localhost.evil.example:39053/callback','http://localhost:0/callback','http://localhost:65536/callback','http://127.0.0.2:3000/callback','http://localhost:39053/callback?target=https://evil.example','http://localhost:39053/callback#secret','http://localhost:39053/callback/%2e%2e','http://user@localhost:39053/callback','https://example.test/callback','http://localhost/callback','http://localhost:3000/callback\n'])await assert.rejects(act({action:'oauth_register',redirect_uris:[r],token_endpoint_auth_method:'none'}),/Unsupported OAuth client/);
 const redirect_uri=redirects[0],reg=await act({action:'oauth_register',redirect_uris:[redirect_uri],token_endpoint_auth_method:'none'}),verifier='v'.repeat(43),code_challenge=createHash('sha256').update(verifier).digest('base64url');
 const payload={client_id:reg.client_id,redirect_uri,resource,scope:'ugt.operations',response_type:'code',state:'test',code_challenge,code_challenge_method:'S256'};
 await assert.rejects(owner('oauth_grant',{...payload,redirect_uri:redirects[1]}),/Invalid OAuth request/);
 const grant=await owner('oauth_grant',payload);
 const exchange={action:'oauth_exchange',client_id:reg.client_id,redirect_uri,resource,grant_type:'authorization_code',code:grant.code,code_verifier:verifier};
 await assert.rejects(act({...exchange,redirect_uri:redirects[1]}),/invalid_grant/);
 await assert.rejects(act({...exchange,code_verifier:'x'.repeat(43)}),/invalid_grant/);
 const auth=await act(exchange);assert.ok(auth.access_token);await assert.rejects(act(exchange),/invalid_grant/);
});
test('MCP HTTP gateway validates envelopes, parameters and protocol without executing invalid requests',async()=>{
 const actions=[];const env={...baseEnv,UGT_RATE_LIMITER:{idFromName:x=>x,get:()=>({fetch:async(_url,o)=>{const d=JSON.parse(o.body);actions.push(d);return Response.json(d.action==='authenticate'?{ok:true}:{stub:true})}})}};
 const request=(body,version='2025-11-25')=>handleOps(new Request(origin+'/api/ai-ops/mcp',{method:'POST',headers:{Authorization:'Bearer '+'a'.repeat(43),'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':version},body:typeof body==='string'?body:JSON.stringify(body)}),null,{},env,{});
 const rpc=async(method,params,id=1,version)=>request({jsonrpc:'2.0',id,method,params},version);
 const initial=await (await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'codex-fixture',version:'1.0'}})).json();assert.equal(initial.result.protocolVersion,'2025-11-25');
 const list=await (await rpc('tools/list',{})).json();assert.equal(list.result.tools.length,definitions.length);
 for(const body of ['{',null,[],{jsonrpc:'2.0',id:{},method:'tools/list'},{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'social_send_reply',arguments:{account_id:'a',kind:'message',ticket:'x',confirm:false}}},{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'mailbox',arguments:{extra:true}}},{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'inbox',arguments:{}}},{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'unknown'}}]){const r=await request(body);const j=await r.json();assert.ok(j.error);}
 const noId=await request({jsonrpc:'2.0',method:'tools/call',params:{name:'mailbox',arguments:{}}});assert.equal(noId.status,202);
 const unsupported=await rpc('tools/list',{},1,'1970-01-01');assert.equal(unsupported.status,400);
 assert.equal(actions.filter(d=>d.tool).length,0);
 const valid=await (await rpc('tools/call',{name:'mailbox',arguments:{}})).json();assert.equal(valid.result.isError,false);assert.equal(actions.filter(d=>d.tool).length,1);
});
