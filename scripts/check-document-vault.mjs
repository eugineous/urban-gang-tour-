import assert from 'node:assert/strict';
import test from 'node:test';
import {handleDocumentVault,VAULT_PREFIX,MAX_FILE_BYTES,matchesDocument} from '../document-vault/vault.mjs';
const origin='https://urbangangtour.co.ke',root='/admin/document-vault',email='owner@example.test',owner={version:2,email};
class Store{
 map=new Map();
 async getWithMetadata(key){let x=this.map.get(key);return x?{value:x.value.buffer.slice(x.value.byteOffset,x.value.byteOffset+x.value.byteLength),metadata:x.metadata}:{value:null,metadata:null}}
 async put(key,value,opts){this.map.set(key,{value:typeof value==='string'?new TextEncoder().encode(value):value,metadata:opts?.metadata})}
 async list({prefix}){return{keys:[...this.map].filter(([key])=>key.startsWith(prefix)).map(([name,v])=>({name,metadata:v.metadata})),list_complete:true}}
}
const request=(path='',options={})=>new Request(origin+root+path,options);
const mutation={Origin:origin,'X-UGT-Document-Vault':'1'};
const pdf=new TextEncoder().encode('%PDF-1.5\nsynthetic-only');
const form=(name='Statement.pdf',data=pdf)=>{const f=new FormData();f.set('title','Bank statement');f.set('category','Finance');f.set('source','Owner-provided original');f.set('file',new Blob([data],{type:'application/pdf'}),name);return f};
const upload=(s,name,data,headers=mutation)=>handleDocumentVault(request('/upload',{method:'POST',headers,body:form(name,data)}),owner,email,{UGT_MEDIA:s});
const invoke=(s,path='',options={},session=owner)=>handleDocumentVault(request(path,options),session,email,{UGT_MEDIA:s});
test('private page and API require durable owner auth; denied request does not read storage',async()=>{
 const s={list(){throw Error('must not read')}};
 for(const session of [null,{version:1,email},{version:2,email:'other@example.test'}]){
  for(const path of ['','/list','/download/12345678-1234-1234-1234-123456789012']){const r=await invoke(s,path,{},session);assert.equal(r.status,401);assert.match(r.headers.get('cache-control'),/no-store/)}
 }
});
test('page has strict CSP, file form, category metadata and existing documents link',async()=>{
 const r=await invoke(new Store());assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);const html=await r.text();assert.match(html,/Document vault/i);assert.match(html,/type="file"/);assert.match(html,/admin\?tab=Documents/);assert.match(html,/Upload original/);assert.doesNotThrow(()=>new Function(html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1]));
});
test('upload, list, private attachment and archive preserve exact immutable file',async()=>{
 const s=new Store();
 const r=await upload(s);assert.equal(r.status,201);const {document:d}=await r.json();assert.match(d.id,/^[\da-f-]{36}$/);assert.equal(d.size,pdf.length);assert.equal(d.category,'Finance');
 assert.equal(s.map.size,1);assert.ok([...s.map.keys()][0].startsWith(VAULT_PREFIX+'files/'));assert.ok(![...s.map.keys()][0].startsWith('documents/'));
 let view=await (await invoke(s,'/list')).json();assert.equal(view.documents.length,1);assert.equal(view.documents[0].archived,false);assert.equal(view.documents[0].title,'Bank statement');
 const dl=await invoke(s,'/download/'+d.id);assert.equal(dl.status,200);assert.match(dl.headers.get('content-disposition'),/^attachment/);assert.match(dl.headers.get('cache-control'),/no-store/);assert.deepEqual(new Uint8Array(await dl.arrayBuffer()),pdf);
 const a=await invoke(s,'/archive/'+d.id,{method:'POST',headers:mutation});assert.equal(a.status,200);assert.equal(s.map.size,2);view=await (await invoke(s,'/list')).json();assert.equal(view.documents[0].archived,true);assert.deepEqual(new Uint8Array(await (await invoke(s,'/download/'+d.id)).arrayBuffer()),pdf);
 const u=await invoke(s,'/restore/'+d.id,{method:'POST',headers:mutation});assert.equal(u.status,200);view=await (await invoke(s,'/list')).json();assert.equal(view.documents[0].archived,false);
});
test('reject malicious and cross-origin requests, never mutate storage',async()=>{
 const s=new Store();assert.equal((await upload(s,'Statement.pdf',pdf,{...mutation,Origin:'https://example.test'})).status,403);
 assert.equal((await upload(s,'statement.html',pdf)).status,415);
 assert.equal((await upload(s,'statement.pdf',new Uint8Array([1,2,3]))).status,415);
 assert.equal((await upload(s,'statement.pdf',new Uint8Array(MAX_FILE_BYTES+1))).status,413);
 assert.equal((await invoke(s,'/archive/../bad',{method:'POST',headers:mutation})).status,404);
 assert.equal(s.map.size,0);
});
test('storage outage is not an empty vault or raw error',async()=>{
 const s={list(){throw Error('private unavailable credential')}};
 const r=await invoke(s,'/list');assert.equal(r.status,503);const v=await r.json();assert.ok(v.error);assert.ok(!('documents' in v));assert.doesNotMatch(JSON.stringify(v),/credential|HTTP 500/);
});

test('owner links register without fetching URLs, support batch and duplicates',async()=>{
 const s=new Store();const links=[{title:'Large print brochure',category:'Brand',source:'Library original',url:'https://chatgpt.com/library?file_id=libfile_123456&account_id=personal'},{title:'School offer',category:'Contracts',url:'https://drive.google.com/file/d/abcd-efgh_123/view'}];
 const opts={method:'POST',headers:{...mutation,'Content-Type':'application/json'},body:JSON.stringify({documents:links})};
 const r=await invoke(s,'/reference',opts);assert.equal(r.status,201);let view=await (await invoke(s,'/list')).json();assert.equal(view.documents.length,2);assert.ok(view.documents.every(x=>x.kind==='reference'));assert.ok(view.documents.some(x=>x.url===links[0].url));
 const duplicate=await invoke(s,'/reference',opts);assert.equal(duplicate.status,200);assert.equal(s.map.size,2);
 const id=view.documents[0].id;assert.equal((await invoke(s,'/download/'+id)).status,404);
 const bad=[...links,{title:'Bad',category:'Other',url:'https://drive.google.com.evil.test/file/d/ab123/view'}];
 assert.equal((await invoke(s,'/reference',{...opts,body:JSON.stringify({documents:bad})})).status,400);assert.equal(s.map.size,2);
 const b=await invoke(s,'/archive/'+id,{method:'POST',headers:mutation});assert.equal(b.status,200);view=await (await invoke(s,'/list')).json();assert.ok(view.documents.find(x=>x.id===id).archived);
});


test('partial inventory retains readable records and blocks unsafe writes',async()=>{
 const s=new Store();let r=await upload(s);const {document:d}=await r.json();
 await s.put(VAULT_PREFIX+'files/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',pdf,{metadata:{garbage:true}});
 const v=await (await invoke(s,'/list')).json();
 assert.equal(v.partial,true);assert.equal(v.unavailable,1);assert.equal(v.bytes,null);assert.equal(v.documents.length,1);
 assert.equal(v.documents[0].id,d.id);assert.equal((await invoke(s,'/download/'+d.id)).status,200);
 assert.equal((await upload(s,'Second.pdf')).status,503);
 assert.equal((await invoke(s,'/archive/'+d.id,{method:'POST',headers:mutation})).status,503);assert.equal(s.map.size,2);
 await s.put(VAULT_PREFIX+'archive/'+d.id,'1',{metadata:{id:d.id,archived:'unknown'}});
 const v2=await (await invoke(s,'/list')).json();assert.equal(v2.documents.length,0);assert.equal(v2.unavailable,2);
});
test('retry exact original preserves prior identity, timestamp and archived status',async()=>{
 const s=new Store();const {document:d}=await (await upload(s)).json();
 await invoke(s,'/archive/'+d.id,{method:'POST',headers:mutation});
 const r=await upload(s);assert.equal(r.status,200);const v=await r.json();assert.equal(v.duplicate,true);assert.equal(v.document.id,d.id);assert.equal(v.document.createdAt,d.createdAt);assert.equal(v.document.archived,true);assert.equal(s.map.size,2);
 assert.equal((await upload(s,'Changed.pdf')).status,201);assert.equal(s.map.size,3);
});
test('multi-term search matches accent-insensitive words and filters without changing records',()=>{
 const d={title:'École annual report',filename:'School.pdf',source:'2026 original',category:'Finance',kind:'original',archived:false};
 assert.equal(matchesDocument(d,'REPORT  ecole finance 2026','','active'),true);
 assert.equal(matchesDocument(d,'school original','Finance','all'),true);
 assert.equal(matchesDocument(d,'school','Contracts','active'),false);
 assert.equal(matchesDocument(d,'school','','archived'),false);
 assert.equal(matchesDocument(d,'missing','','active'),false);
});
test('browser script initializes against a local mock DOM and paginates search results',async()=>{
 const r=await invoke(new Store());const html=await r.text();
 assert.ok(html.indexOf('id="search"')<html.indexOf('id="original"'));assert.match(html,/id="paging"/);
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 const ids=new Map();const el=()=>({value:'',dataset:{},children:[],listeners:{},addEventListener(k,v){this.listeners[k]=v},append(...xs){this.children.push(...xs)},replaceChildren(){this.children=[]}});
 const doc={getElementById(id){if(!ids.has(id))ids.set(id,el());return ids.get(id)},createElement:el,querySelectorAll(){return []}};
 doc.getElementById('state-filter').value='active';
 const docs=Array.from({length:25},(_,i)=>({id:String(i),title:i===24?'Unique contract':'School report',category:'Finance',kind:'original',createdAt:Date.now(),size:100,archived:false}));
 await new Function('document','fetch',script)(doc,async()=>Response.json({documents:docs,bytes:2500,partial:false}));await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(doc.getElementById('vault-list').children.length,20);
 doc.getElementById('next-page').listeners.click();assert.equal(doc.getElementById('vault-list').children.length,5);
 doc.getElementById('search').value='unique';doc.getElementById('search').listeners.input();assert.equal(doc.getElementById('vault-list').children.length,1);assert.equal(doc.getElementById('paging').hidden,true);
});
