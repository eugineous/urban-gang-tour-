import test from 'node:test';import assert from 'node:assert/strict';
import {mailAction} from '../mail/service.mjs';import {mac,seal} from '../control-approval.mjs';
const env={SESSION_SECRET:'fixture',CONTROL_ROOM_APPROVER:'owner@example.org',GOOGLE_OAUTH_CLIENT_ID:'fixture',GOOGLE_OAUTH_CLIENT_SECRET:'fixture',ZOHO_CLIENT_ID:'fixture',ZOHO_CLIENT_SECRET:'fixture'};
const key=mac(env.SESSION_SECRET,'mail-v1:'+env.CONTROL_ROOM_APPROVER);
function fixture(provider,body,snippet){
 const rows=new Map(),storage={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),delete:async k=>rows.delete(k),list:async({prefix,limit})=>new Map([...rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit)),transaction:async f=>f(storage)};
 rows.set('box:one',{until:0,box:seal(key,{id:'one',provider,email:'owner@example.org',addresses:['owner@example.org'],accountId:'123',access:'fixture',expires:Date.now()+300000})});
 const m={id:'a',threadId:'t',internalDate:'123',labelIds:['INBOX'],snippet,payload:{headers:[{name:'From',value:'target@example.org'},{name:'To',value:'owner@example.org'}],mimeType:'text/plain',body:body===null?{}:{data:Buffer.from(body).toString('base64')}}};
 return {act:(action,p={})=>mailAction(storage,env,{action,id:'one',session:'local',origin:'https://urbangangtour.co.ke',...p}),m};
}
test('Gmail inbox, correspondent history and fallback reader decode encoded preview exactly once',async t=>{
 const {act,m}=fixture('gmail',null,'Hi &#39;you&#x2019; &apos; &mdash; &#128512; &amp;lt;b&amp;gt; &lt;img src=x onerror=alert(1)&gt;');
 t.mock.method(globalThis,'fetch',async u=>{const q=new URL(u);if(q.pathname.endsWith('/messages'))return Response.json({messages:[{id:'a'}]});if(q.pathname.endsWith('/messages/a'))return Response.json(m);if(q.pathname.endsWith('/threads/t'))return Response.json({id:'t',messages:[m]});throw Error('Unexpected request')});
 const expected="Hi 'you’ ' — 😀 &lt;b&gt; <img src=x onerror=alert(1)>";
 const inbox=await act('inbox'),history=await act('history',{contact:'target@example.org'});
 assert.equal(inbox.messages[0].snippet,expected);assert.equal(history.messages[0].snippet,expected);
 assert.equal((await act('read',{ref:inbox.messages[0].ref})).body,expected);
 assert.equal((await act('thread',{ref:history.messages[0].ref})).messages[0].body,expected);
});
test('real text/plain body retains literal entities and markup tokens',async t=>{
 const plain='Write &amp; and <example> as typed.';
 const {act,m}=fixture('gmail',plain,'Preview &#39;x&#39;');
 t.mock.method(globalThis,'fetch',async u=>new URL(u).pathname.endsWith('/messages')?Response.json({messages:[{id:'a'}]}):Response.json(m));
 const inbox=await act('inbox');assert.equal((await act('read',{ref:inbox.messages[0].ref})).body,plain);
});
test('Zoho preview strips markup, decodes numeric entities, ignores invalid codepoints',async t=>{
 const {act}=fixture('zoho',null,'');
 t.mock.method(globalThis,'fetch',async u=>{const q=new URL(u);if(q.pathname.endsWith('/folders'))return Response.json({data:[{folderType:'inbox',folderId:'2'}]});if(q.pathname.endsWith('/messages/view'))return Response.json({data:[{messageId:'a',folderId:'2',receivedTime:123,summary:'<p>Hey &#x2014; &#39;x&#39; &#x110000; &#0;</p><script>bad()</script>'}]});throw Error('Unexpected request')});
 assert.equal((await act('inbox')).messages[0].snippet,"Hey — 'x' � �");
});
