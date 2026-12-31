import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
const helper=readFileSync(new URL('../app/admin/connected-tools-state.ts',import.meta.url),'utf8');
const {verifiedKeyList,confirmedIssue,confirmedRevoke}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(helper)).toString('base64'));
const id='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const key={id,label:'Fixture',scopes:['event:draft'],issuer:'fixture.invalid',expires_at:'2027-01-01T00:00:00Z',revoked_at:null,last_used_at:null};
test('only valid successful list can establish empty or populate records',()=>{
 for(const [status,body] of [[503,{keys:[]}],[200,null],[200,{keys:null}],[200,{keys:[{}]}],[200,{keys:[key,key]}],[200,{error:'provider_capacity',keys:[]}]])assert.equal(verifiedKeyList(status,body),null);
 assert.deepEqual(verifiedKeyList(200,{keys:[]}),[]);
 assert.deepEqual(verifiedKeyList(200,{keys:[{...key,token_hash:'DO NOT COPY'}]}),[key]);
});
test('issue/revoke require explicit provider acknowledgement',()=>{
 const token='ugt_edit_'+'A'.repeat(43);
 const issued={key:{id,label:key.label,scopes:key.scopes,expires_at:key.expires_at},token};
 assert.deepEqual(confirmedIssue(201,issued),{id,token});
 for(const [status,body] of [[200,issued],[503,issued],[201,{token}],[201,{...issued,token:'bad'}],[201,{...issued,error:'failed'}]])assert.equal(confirmedIssue(status,body),null);
 assert.equal(confirmedRevoke(200,{ok:true}),true);
 for(const [status,body] of [[503,{ok:true}],[200,{}],[200,{ok:false}],[200,{ok:true,error:'failed'}]])assert.equal(confirmedRevoke(status,body),false);
});

test('component operation logic blocks unavailable reads, keeps inputs and one-time token, no retries after uncertain write',async()=>{
 const src=readFileSync(new URL('../app/admin/ConnectedTools.tsx',import.meta.url),'utf8');
 const start=src.indexOf('export default function ConnectedTools(){'),end=src.indexOf(' return <section',start);
 const body=stripTypeScriptTypes(src.slice(start,end).replace('export default function','function')+'return {keys,label,setLabel,token,message,readState,uncertain,blocked,load,issue,revoke};}');
 let index=0,slots=[],effects=[],queue=[],methods=[];
 const useState=initial=>{const i=index++;if(!(i in slots))slots[i]=initial;return[slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value}]};
 const useRef=initial=>{const i=index++;if(!(i in slots))slots[i]={current:initial};return slots[i]};
 const useEffect=fn=>{if(!effects.length)effects.push(fn)};
 const fetchWithTimeout=async(_,opts)=>{methods.push(opts.method||'GET');const r=queue.shift();if(!r)throw Error('unexpected request');if(r instanceof Error)throw r;return r};
 const component=new Function('useState','useRef','useEffect','useCallback','fetchWithTimeout','verifiedKeyList','confirmedIssue','confirmedRevoke','endpoint',body+';return ConnectedTools')(useState,useRef,useEffect,fn=>fn,fetchWithTimeout,verifiedKeyList,confirmedIssue,confirmedRevoke,'/api/mock');
 const render=()=>{index=0;return component()};
 const event={preventDefault(){}};
 const response=(status,body)=>Response.json(body,{status});
 let ui=render();queue.push(response(503,{error:'quota'}));effects[0]();await new Promise(r=>setTimeout(r,0));
 ui=render();assert.equal(ui.readState,'unavailable');assert.equal(ui.blocked,true);ui.setLabel('unsaved label');
 await ui.issue(event);assert.deepEqual(methods,['GET']);
 queue.push(response(200,{keys:[key]}));await render().load();ui=render();assert.equal(ui.readState,'ready');assert.equal(ui.label,'unsaved label');
 const token='ugt_edit_'+'A'.repeat(43);
 queue.push(response(201,{key:{id,label:key.label,scopes:key.scopes,expires_at:key.expires_at},token}),response(503,{error:'quota'}));
 await ui.issue(event);ui=render();assert.equal(ui.token.token,token);assert.equal(ui.keys.length,1);assert.equal(ui.readState,'unavailable');assert.match(ui.message,/issue confirmed.*refresh failed/i);
 assert.deepEqual(methods,['GET','GET','POST','GET']);
 queue.push(response(200,{keys:[key]}));await ui.load();ui=render();queue.push(new Error('timeout'));await ui.revoke(id);ui=render();
 assert.equal(ui.uncertain,true);assert.equal(ui.token.token,token);assert.deepEqual(methods,['GET','GET','POST','GET','GET','DELETE']);
 await ui.revoke(id);assert.equal(methods.at(-1),'DELETE');
 queue.push(response(200,{keys:[key]}));await ui.load();ui=render();assert.equal(ui.blocked,true);const count=methods.length;await ui.revoke(id);assert.equal(methods.length,count);
 assert.match(src,/readState==='ready'&&keys.length===0/);assert.match(src,/disabled=\{blocked\|\|!!token/);
});
