import {randomBytes,createHash} from 'node:crypto';

const SITE='https://urbangangtour.co.ke',ROOT='/admin/document-vault';
export const VAULT_PREFIX='document-vault-private/v1/';
const FILES=VAULT_PREFIX+'files/',REFS=VAULT_PREFIX+'references/',ARCHIVES=VAULT_PREFIX+'archive/';
export const MAX_FILE_BYTES=2*1024*1024;
const MAX_BODY=MAX_FILE_BYTES+32768,MAX_TOTAL=50*1024*1024,MAX_DOCS=200,MAX_REFS=50;
const categories=['Finance','Contracts','Events','Governance','HR','Brand','Media','Operations','Other'];
const common={'Cache-Control':'private, no-store','Cloudflare-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin'};
const reply=(body,status=200)=>Response.json(body,{status,headers:common});
const error=(message,status)=>reply({error:message},status);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TYPE={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',csv:'text/csv',txt:'text/plain'};
function bounded(value,max,required=false){
 if(typeof value!=='string')return required?null:'';
 const s=value.normalize('NFC').trim();
 return (required&&!s)||s.length>max||/[\u0000-\u001f\u007f]/u.test(s)?null:s;
}
const encodedSize=obj=>new TextEncoder().encode(JSON.stringify(obj)).byteLength;
function metadata(f){
 const title=bounded(f.title,120,true),category=bounded(f.category,40,true),source=bounded(f.source??'',150);
 if(!title||!categories.includes(category)||source===null)return null;
 return {title,category,source};
}
function safeName(name){
 const n=bounded(name,120,true);
 if(!n||/[\\/:<>|?*"\u202a-\u202e\u2066-\u2069]/u.test(n)||n==='.'||n==='..')return null;
 return n;
}
function signature(ext,b){
 if(ext==='pdf')return b.length>=5&&String.fromCharCode(...b.subarray(0,5))==='%PDF-';
 if(ext==='png')return [137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x);
 if(ext==='jpg'||ext==='jpeg')return b[0]===255&&b[1]===216&&b[2]===255;
 if(['docx','xlsx','pptx'].includes(ext))return b[0]===80&&b[1]===75&&b[2]===3&&b[3]===4;
 try{return !!new TextDecoder('utf-8',{fatal:true}).decode(b)&&!b.includes(0)}catch{return false}
}
function referenceUrl(input){
 if(typeof input!=='string'||input.length>350)return null;
 try{
  const u=new URL(input);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return null;
  const p=u.pathname,ident='[A-Za-z0-9_-]{6,160}',only=(keys)=>[...u.searchParams.keys()].every(k=>keys.includes(k))&&keys.every(k=>u.searchParams.getAll(k).length<=1);
  if(u.hostname==='chatgpt.com'){
   if(p!=='/library'||!only(['file_id','account_id']))return null;
   const id=u.searchParams.get('file_id'),act=u.searchParams.get('account_id');
   if(!id||!/^libfile_[a-zA-Z0-9_-]{5,120}$/.test(id)||act!=='personal')return null;
   return 'https://chatgpt.com'+'/library?file_id='+encodeURIComponent(id)+'&account_id=personal';
  }
  const drive='https://drive.google.com',docs='https://docs.google.com';
  if(u.origin===drive){
   if(!only(['usp','resourcekey','id']))return null;
   const m=p.match(new RegExp('^/file/d/('+ident+')(?:/(?:view|edit))?/?$'));
   const id=m?.[1]||(p==='/open'&&u.searchParams.get('id'));
   if(!id||!new RegExp('^'+ident+'$').test(id))return null;
   let out=drive+'/file/d/'+id+'/view';
   const k=u.searchParams.get('resourcekey');if(k){if(!/^[0-9A-Za-z_-]{4,150}$/.test(k))return null;out+='?resourcekey='+encodeURIComponent(k)}
   return out;
  }
  if(u.origin===docs){
   if(!only(['usp','resourcekey']))return null;
   const m=p.match(new RegExp('^/(document|spreadsheets|presentation)/d/('+ident+')(?:/(?:edit|view|preview))?/?$'));
   if(!m)return null;let out=docs+'/'+m[1]+'/d/'+m[2]+'/edit';
   const k=u.searchParams.get('resourcekey');if(k){if(!/^[0-9A-Za-z_-]{4,150}$/.test(k))return null;out+='?resourcekey='+encodeURIComponent(k)}
   return out;
  }
 }catch{}
 return null;
}
function referenceId(url){
 const h=createHash('sha256').update(url).digest('hex');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20,32);
}
async function bytesOf(req,max){
 const len=req.headers.get('Content-Length');
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))return null;
 if(!req.body)return new Uint8Array();
 const reader=req.body.getReader(),chunks=[];let n=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel().catch(()=>{});return null}chunks.push(value)}
 }finally{reader.releaseLock()}
 const result=new Uint8Array(n);let off=0;for(const c of chunks){result.set(c,off);off+=c.byteLength}return result;
}
function storeOf(env){
 const s=env?.UGT_MEDIA;
 if(!s||typeof s.list!=='function'||typeof s.put!=='function'||typeof s.getWithMetadata!=='function')throw Error('storage unavailable');return s;
}
async function listKeys(s,prefix){
 let out=[],cursor;
 for(let p=0;p<3;p++){
  const v=await s.list({prefix,limit:1000,...(cursor?{cursor}:{})});
  if(!Array.isArray(v?.keys))throw Error('invalid inventory');
  out.push(...v.keys);
  if(v.list_complete===true)return out;
  if(!v.cursor||v.cursor===cursor)break;cursor=v.cursor;
 }
 throw Error('incomplete inventory');
}
function parseEntry(key,prefix,kind){
 const id=key.name.slice(prefix.length),m=key.metadata;
 if(!key.name.startsWith(prefix)||!UUID.test(id)||!m||m.id!==id||m.kind!==kind||!metadata(m)||(!Number.isFinite(m.createdAt)||Math.abs(m.createdAt)>8640000000000000)||!Number.isSafeInteger(m.size)||m.size<1)throw Error('document metadata unavailable');
 if(kind==='reference'&&!referenceUrl(m.url))throw Error('invalid reference');
 if(kind==='original'&&(!safeName(m.filename)||TYPE[m.filename.split('.').pop().toLowerCase()]!==m.contentType||m.size>MAX_FILE_BYTES||!/^([a-f0-9]{64})$/.test(m.sha256)))throw Error('invalid original');
 return m;
}
async function inventory(s,{allowPartial=false}={}){
 const [files,refs,archives]=await Promise.all([listKeys(s,FILES),listKeys(s,REFS),listKeys(s,ARCHIVES)]);
 const rows=[],a=new Map(),badArchives=new Set();let unavailable=0;
 for(const [entries,prefix,kind] of [[files,FILES,'original'],[refs,REFS,'reference']]){
  for(const x of entries){try{rows.push(parseEntry(x,prefix,kind))}catch{unavailable++}}
 }
 for(const k of archives){
  const id=k.name.slice(ARCHIVES.length);
  if(!UUID.test(id)||k.metadata?.id!==id||typeof k.metadata.archived!=='boolean'){badArchives.add(id);unavailable++;continue}
  a.set(id,k.metadata.archived);
 }
 if(unavailable&&!allowPartial)throw Error('incomplete inventory');
 const documents=rows.filter(x=>!badArchives.has(x.id)).sort((x,y)=>y.createdAt-x.createdAt||x.id.localeCompare(y.id)).map(x=>({...x,archived:a.get(x.id)===true}));
 return {documents,bytes:unavailable?null:documents.reduce((n,x)=>n+(x.kind==='original'?x.size:0),0),partial:unavailable>0,unavailable};
}
// Shared by the browser and tests; search any words across title, filename, source and category.
export function matchesDocument(d,query,category,state){
 const normalize=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
 const terms=normalize(query).trim().split(/\s+/).filter(Boolean);
 const haystack=normalize([d.title,d.filename,d.source,d.category,d.kind==='original'?'stored original':'saved source link',d.archived?'archived':'active'].join(' '));
 return terms.every(t=>haystack.includes(t))&&(!category||category===d.category)&&(state==='all'||((state==='archived')===d.archived));
}
async function upload(req,s){
 const ct=req.headers.get('content-type')||'';
 if(!ct.toLowerCase().startsWith('multipart/form-data;'))return error('Choose a file to upload.',400);
 const bytes=await bytesOf(req,MAX_BODY);if(!bytes)return error('Originals must be 2 MiB or smaller. Use a private source link for larger files.',413);
 let f;try{f=await new Response(bytes,{headers:{'content-type':ct}}).formData()}catch{return error('Invalid upload form.',400)}
 const m=metadata({title:f.get('title'),category:f.get('category'),source:f.get('source')??''}),file=f.get('file');
 if(!m||!file||typeof file==='string'||typeof file.arrayBuffer!=='function')return error('A valid title, category and file are required.',400);
 if(file.size===0||file.size>MAX_FILE_BYTES)return error('Originals must be nonempty and 2 MiB or smaller.',413);
 const filename=safeName(file.name);const ext=filename?.split('.').pop()?.toLowerCase(),contentType=TYPE[ext];
 if(!filename||!contentType)return error('Unsupported document format.',415);
 const original=new Uint8Array(await file.arrayBuffer());
 if(!signature(ext,original))return error('File contents do not match the supported format.',415);
 const inv=await inventory(s),hash=createHash('sha256').update(original).digest('hex');
 // Preserve the prior record (including its archive marker) when the same upload is retried.
 const match=inv.documents.find(d=>d.kind==='original'&&d.sha256===hash&&d.filename===filename&&d.title===m.title&&d.category===m.category&&d.source===m.source);
 if(match)return reply({document:match,duplicate:true});
 if(inv.documents.length>=MAX_DOCS||inv.bytes+file.size>MAX_TOTAL)return error('Vault capacity reached. Use existing records or request a capacity review.',409);
 const id=referenceId(JSON.stringify(['original',hash,filename,m.title,m.category,m.source])),document={id,kind:'original',...m,filename,contentType,size:file.size,createdAt:Date.now(),sha256:hash};
 if(encodedSize(document)>950)return error('Document properties are too long.',400);
 await s.put(FILES+id,original,{metadata:document});return reply({document:{...document,archived:false}},201);
}
async function references(req,s){
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return error('Use JSON for saved source links.',400);
 const bytes=await bytesOf(req,65536);if(!bytes)return error('Too many source links.',413);
 let body;try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{return error('Invalid source-link JSON.',400)}
 const rows=Array.isArray(body)?body:body?.documents;
 if(!Array.isArray(rows)||rows.length<1||rows.length>MAX_REFS)return error('Supply 1 to 50 source links per batch.',400);
 const all=new Map();
 for(const f of rows){
  if(!f||typeof f!=='object'||Array.isArray(f))return error('Invalid source-link row.',400);
  const m=metadata(f),url=referenceUrl(f.url),filename=f.filename===undefined?'':safeName(f.filename);
  const sourceSize=f.sourceSize??f.size??null;
  if(!m||!url||filename===null||(sourceSize!==null&&(!Number.isSafeInteger(sourceSize)||sourceSize<1||sourceSize>100*1024*1024*1024)))return error('Each source link needs a valid title, category and private Library or Google Drive URL.',400);
  const id=referenceId(url),d={id,kind:'reference',...m,url,filename,sourceSize,size:1,createdAt:Date.now()};
  if(encodedSize(d)>950)return error('A source-link row is too long.',400);if(!all.has(id))all.set(id,d);
 }
 const inv=await inventory(s),seen=new Set(inv.documents.map(x=>x.id)),added=[],duplicates=[];
 const pending=[...all].filter(([id])=>!seen.has(id));if(inv.documents.length+pending.length>MAX_DOCS)return error('Vault record capacity reached.',409);
 for(const [id,d] of all){
  if(seen.has(id)){duplicates.push(id);continue}
  try{await s.put(REFS+id,'1',{metadata:d});added.push(id)}catch{return reply({error:'Some source links could not be saved. Retry the same batch safely.',added,duplicates},503)}
 }
 return reply({added,duplicates},added.length?201:200);
}
async function download(s,id){
 const out=await s.getWithMetadata(FILES+id,'arrayBuffer');
 if(!out?.value||!out.metadata)return error('Original not found.',404);
 const m=parseEntry({name:FILES+id,metadata:out.metadata},FILES,'original');
 if(out.value.byteLength!==m.size||createHash('sha256').update(new Uint8Array(out.value)).digest('hex')!==m.sha256)throw Error('original changed');
 return new Response(out.value,{headers:{...common,'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(m.filename).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase()),'Content-Security-Policy':"default-src 'none'; sandbox",'Content-Length':String(m.size)}});
}
async function archive(s,id,archived){
 const rows=(await inventory(s)).documents;const row=rows.find(x=>x.id===id);
 if(!row)return error('Document not found.',404);
 if(row.archived!==archived)await s.put(ARCHIVES+id,'1',{metadata:{id,archived,size:1,updatedAt:Date.now()}});
 return reply({id,archived});
}
export async function handleDocumentVault(req,current,owner,env){
 if(!owner||!current||current.version!==2||current.email!==owner)return error('Owner access required.',401);
 const u=new URL(req.url),path=u.pathname.replace(/\/+$/,'');
 if(u.origin!==SITE)return error('Invalid vault origin.',403);
 const suffix=path.startsWith(ROOT+'/')?path.slice(ROOT.length+1):path===ROOT?'':null;
 if(suffix===null)return error('Document vault page not found.',404);
 if(req.method==='GET'&&suffix==='')return page();
 if(req.method!=='GET'&&(req.method!=='POST'||req.headers.get('Origin')!==SITE||req.headers.get('X-UGT-Document-Vault')!=='1'))return error('Invalid vault request.',403);
 try{
  const s=storeOf(env);
  if(req.method==='GET'&&suffix==='list')return reply(await inventory(s,{allowPartial:true}));
  if(req.method==='POST'&&suffix==='upload')return await upload(req,s);
  if(req.method==='POST'&&suffix==='reference')return await references(req,s);
  const [action,id,...more]=suffix.split('/');
  if(!more.length&&UUID.test(id||'')){
   if(req.method==='GET'&&action==='download')return await download(s,id);
   if(req.method==='POST'&&(action==='archive'||action==='restore'))return await archive(s,id,action==='archive');
  }
  return error('Document vault item not found.',404);
 }catch{return error('Document storage is temporarily unavailable. Existing records are preserved; retry shortly.',503)}
}

const styles=`
*{box-sizing:border-box}body{margin:0;background:#f7f5f7;color:#241f26;font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:1280px;margin:auto;padding:clamp(14px,3.4vw,42px)}h1{font-size:clamp(29px,5vw,42px);line-height:1.08;margin:5px 0 10px;letter-spacing:-.045em}h2{font-size:20px;line-height:1.15;letter-spacing:-.025em;margin:0 0 9px}p{margin:0 0 12px;color:#655e69}.eyebrow{letter-spacing:.09em;text-transform:uppercase;font-weight:750;color:#a90061;font-size:11px}.head{display:flex;align-items:flex-end;justify-content:space-between;gap:15px;flex-wrap:wrap;margin-bottom:24px}.head p{max-width:650px}.links{display:flex;gap:8px;flex-wrap:wrap}a,button{touch-action:manipulation}.btn,button{display:inline-flex;align-items:center;justify-content:center;border:1px solid #e4dfe5;padding:9px 13px;border-radius:10px;color:#211c23;text-decoration:none;background:white;font:inherit;font-weight:700;cursor:pointer;min-height:44px;white-space:normal;overflow-wrap:anywhere}button.primary,.primary{background:#c60073;color:white;border-color:#c60073}button:disabled{opacity:.55;cursor:wait}a:hover,button:hover{border-color:#c60073}.panels{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}.card{padding:clamp(15px,3vw,24px);border:1px solid #e4dfe5;border-radius:16px;background:#fff;min-width:0}.card>p{font-size:13px}.fields{display:grid;gap:10px}.fields label,.field{display:flex;flex-direction:column;gap:5px;font-weight:650;color:#352d37}.fields label small{font-weight:400;color:#655e69}.fields input,.fields select,.fields textarea,.filters input,.filters select{width:100%;min-width:0;min-height:44px;border:1px solid #d8d3d9;border-radius:9px;padding:9px 10px;font:inherit;font-size:16px;color:#211c23;background:#fff}.fields input[type=file]{padding:10px;white-space:normal}.fields textarea{resize:vertical;min-height:100px}.fields :is(input,select,textarea):focus,.filters :is(input,select):focus{outline:2px solid #10a0b3;outline-offset:1px}a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid #10a0b3;outline-offset:2px}.footnote{margin-top:12px;font-size:12px;color:#655e69}.vault-card{margin-bottom:16px}.vault-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start;margin-bottom:12px}.filters{display:grid;grid-template-columns:minmax(140px,2fr) minmax(100px,1fr) minmax(100px,1fr);gap:8px;margin:12px 0}.paging{display:flex;justify-content:center;align-items:center;gap:10px;margin-top:12px}.paging[hidden]{display:none}.list{list-style:none;margin:0;padding:0}.row{display:grid;grid-template-columns:minmax(0,1fr) minmax(114px,.30fr) minmax(160px,.34fr);gap:12px;align-items:center;border-top:1px solid #ede8ef;padding:13px 3px}.row-title{font-weight:740;font-size:15px}.row-title,.row-meta,.row div{word-break:break-word;overflow-wrap:anywhere;min-width:0}.row-meta{font-size:12px;color:#655e69}.badge{display:inline-flex;border-radius:99px;background:#faedf4;color:#9b185b;font-size:11px;font-weight:750;padding:4px 8px;margin:3px 3px 0 0}.badge.archived{background:#f0eced;color:#655e69}.row-actions{display:flex;justify-content:flex-end;gap:7px;flex-wrap:wrap}.row-actions a,.row-actions button{font-size:12px;min-height:40px}.status{margin:0;min-height:1em;color:#655e69;font-size:13px}.feedback{border:1px solid #e4dfe5;background:#fff;padding:12px 14px;border-radius:10px;margin:12px 0;font-weight:650;color:#196b48}.feedback[data-error=true]{color:#942439;background:#fff7f8;border-color:#efd3df}.feedback:empty{display:none}details summary{font-weight:700;color:#9b185b;cursor:pointer;min-height:44px;display:flex;align-items:center;margin-top:7px}details summary::before{content:"+ ";margin-right:8px}details[open] summary::before{content:"− "}pre{margin:0 0 8px;padding:10px;background:#f7f5f7;border-radius:7px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;color:#514a52}footer{border-top:1px solid #e4dfe5;padding-top:16px;margin-top:25px;color:#655e69;font-size:12px}
@media(max-width:800px){.panels{grid-template-columns:1fr}.row{grid-template-columns:minmax(0,1fr) minmax(100px,.4fr)}.row-actions{grid-column:1/-1;justify-content:flex-start}.filters{grid-template-columns:1fr 1fr}.filters input{grid-column:1/-1}}@media(max-width:440px){main{padding:16px 12px 32px}.card{padding:14px}.row{grid-template-columns:1fr;gap:4px}.row-actions{grid-column:auto}.filters{grid-template-columns:1fr}.filters input{grid-column:auto}.btn,button{white-space:normal;min-height:44px}.head{margin-bottom:14px}}`;
const javascript='const matchesDocument='+matchesDocument.toString()+';\n'+String.raw`
(()=>{'use strict';
 const $=id=>document.getElementById(id),root='/admin/document-vault';
 const category=$('category-filter'),search=$('search'),state=$('state-filter'),list=$('vault-list'),status=$('list-status'),feedback=$('feedback');
 let rows=[],ready=false,loading=false,mutating=false,partial=false,pageIndex=0;
 const fmt=n=>Number.isFinite(n)?(n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB'):'Size not recorded';
 const day=n=>new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeZone:'Africa/Nairobi'}).format(new Date(n));
 function tell(s,bad=false){feedback.textContent=s;feedback.dataset.error=String(bad)}
 function make(tag,text,cls){const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el}
 function action(text,fn){const b=make('button',text);b.type='button';b.addEventListener('click',fn);return b}
 function link(text,url){const a=make('a',text,'btn');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
 function render(){
  list.replaceChildren();$('paging').hidden=true;if(!ready){status.textContent=loading?'Checking document register…':'Document storage unavailable. Retry; existing records are preserved.';return}
  const matches=rows.filter(d=>matchesDocument(d,search.value,category.value,state.value));
  status.textContent=matches.length+' of '+rows.length+' '+(partial?'verified records · some records are unavailable; changes paused':'registered records')+(rows.length||partial?'':' · add an original or saved source link');
  const pageCount=Math.ceil(matches.length/20);pageIndex=Math.max(0,Math.min(pageIndex,pageCount-1));
  $('paging').hidden=pageCount<=1;$('page-label').textContent=(pageIndex+1)+' / '+pageCount;$('prev-page').disabled=pageIndex===0;$('next-page').disabled=pageIndex>=pageCount-1;
  for(const d of matches.slice(pageIndex*20,(pageIndex+1)*20)){
   const li=make('li','','row'),main=make('div'),meta=make('div','','row-meta'),buttons=make('div','','row-actions');
   main.append(make('div',d.title,'row-title'),make('div',[d.filename,d.source].filter(Boolean).join(' · '),'row-meta'),make('span',d.category,'badge'),make('span',d.kind==='original'?'Stored original':'Saved source link','badge'));
   if(d.archived)main.append(make('span','Archived','badge archived'));
   meta.append(make('div',day(d.createdAt)),make('div',fmt(d.kind==='original'?d.size:d.sourceSize)));
   if(d.kind==='original')buttons.append(link('Download original',root+'/download/'+d.id));else buttons.append(link('Open source',d.url));
   const archiveButton=action(d.archived?'Restore':'Archive',()=>mutateArchive(d));archiveButton.disabled=partial||mutating;buttons.append(archiveButton);
   li.append(main,meta,buttons);list.append(li);
  }
  if(!matches.length&&rows.length)list.append(make('li','No documents match these filters.','row-meta'));
 }
 async function result(res){if(res.status===401){rows=[];ready=false;partial=false;render();syncButtons();throw Error('Session expired. Sign in again.');}let d;try{d=await res.json()}catch{throw Error('Document service unavailable. Retry shortly.')}if(!res.ok)throw Error(d.error||'Document service unavailable. Retry shortly.');return d}
 async function load(){
  if(loading)return;loading=true;ready=false;partial=false;render();syncButtons();$('retry').disabled=true;
  try{const d=await result(await fetch(root+'/list',{cache:'no-store'}));if(!Array.isArray(d.documents))throw Error();rows=d.documents;ready=true;partial=d.partial===true;$('capacity').textContent=partial?'Capacity unverified · '+d.unavailable+' invalid record(s) withheld':fmt(d.bytes)+' of 50 MiB original-file allowance · '+rows.length+' of 200 records';if(partial)tell('Some record metadata cannot be verified. Valid records remain available to read; no uploads or archive changes will be accepted.',true);}
  catch(e){tell(e.message||'Document storage unavailable.',true);$('capacity').textContent='Capacity not verified';}finally{loading=false;$('retry').disabled=false;render();syncButtons()}
 }
 function syncButtons(){for(const b of document.querySelectorAll('form button,.row-actions button'))b.disabled=mutating||!ready||partial}
 async function mutation(path,opts,success){
  if(mutating||!ready||partial)return false;mutating=true;syncButtons();
  try{const d=await result(await fetch(root+path,{method:'POST',cache:'no-store',...opts,headers:{'X-UGT-Document-Vault':'1',...(opts.headers||{})}}));tell(success(d));await load();return true}
  catch(e){tell(e.message||'Save could not be confirmed. Retry shortly.',true);return false}
  finally{mutating=false;syncButtons()}
 }
 function mutateArchive(d){const op=d.archived?'restore':'archive';return mutation('/'+op+'/'+d.id,{},()=>d.archived?'Document restored.':'Document archived; original or source link retained.')}
 $('original').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);if(fd.get('file').size>2097152){tell('Originals must be 2 MiB or smaller. Save the source link instead.',true);return}const ok=await mutation('/upload',{body:fd},d=>d.duplicate?'This exact original is already registered. No duplicate added.':'Original uploaded and registered.');if(ok)e.target.reset()});
 function sendReferences(documents){return mutation('/reference',{headers:{'Content-Type':'application/json'},body:JSON.stringify({documents})},d=>d.added.length+' source link'+(d.added.length===1?'':'s')+' registered'+(d.duplicates.length?' · '+d.duplicates.length+' duplicate(s) already saved':'')+'.')}
 $('reference').addEventListener('submit',async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));const ok=await sendReferences([data]);if(ok)e.target.reset()});
 
 function parseBatch(){let v=JSON.parse($('bulk-json').value);v=Array.isArray(v)?v:v.documents;if(!Array.isArray(v)||!v.length||v.length>200)throw Error('Choose a JSON file with 1 to 200 records.');return v}
 function previewBatch(){const p=$('bulk-preview');try{const v=parseBatch();p.textContent=v.length+' records ready for review. '+v.slice(0,5).map(x=>x?.title||'(untitled)').join(' · ')+(v.length>5?' · and '+(v.length-5)+' more':'')+'. Review the JSON and select Register batch to save.';}catch{p.textContent='No valid batch loaded.'}}
 $('bulk-json').addEventListener('input',previewBatch);
 $('bulk-file').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>262144){tell('The selected JSON file is too large.',true);return}try{$('bulk-json').value=await f.text();previewBatch()}catch{tell('Could not read the JSON file.',true)}});
 $('bulk').addEventListener('submit',async e=>{e.preventDefault();let v;try{v=parseBatch()}catch{tell('Paste or choose a valid JSON array or an object with a documents array.',true);return}let done=0;for(let i=0;i<v.length;i+=40){const ok=await sendReferences(v.slice(i,i+40));if(!ok){tell('Batch stopped after '+done+' reviewed records. Retry the same JSON safely; duplicates are not added again. '+feedback.textContent,true);return}done+=Math.min(40,v.length-i)}tell(done+' reference records processed; duplicate links were not added twice.');e.target.reset();previewBatch()});
 for(const el of [search,category,state])el.addEventListener(el===search?'input':'change',()=>{pageIndex=0;render()});$('prev-page').addEventListener('click',()=>{pageIndex--;render()});$('next-page').addEventListener('click',()=>{pageIndex++;render()});$('retry').addEventListener('click',load);load();
})();
`;
function page(){
 const nonce=randomBytes(16).toString('base64'),opts=categories.map(c=>'<option>'+c+'</option>').join('');
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Document vault · Urban Gang Tour</title><style nonce="'+nonce+'">'+styles+'</style></head><body><main><header class="head"><div><span class="eyebrow">Company operations · Private owner access</span><h1>Document vault</h1><p>Store original company documents and register secure external file links. The vault is independent of the sales database; registered documents remain private.</p></div><div class="links"><a class="btn" href="/admin?workspace=operations">Company operations</a><a class="btn" href="/admin?tab=Documents">Issued documents &amp; templates</a></div></header><p id="feedback" class="feedback" aria-live="polite"></p><section class="card vault-card"><div class="vault-head"><div><h2>Company document register</h2><p id="capacity" class="status">Checking document capacity…</p></div><div class="links"><a class="btn primary" href="#add-documents">Add documents</a><button id="retry" type="button">Refresh register</button></div></div><div class="filters"><input type="search" id="search" aria-label="Search documents" placeholder="Search titles, filenames, notes, categories"><select id="category-filter" aria-label="Filter document category"><option value="">All categories</option>'+opts+'</select><select id="state-filter" aria-label="Filter document status"><option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option></select></div><p id="list-status" class="status" role="status">Checking document register…</p><ul id="vault-list" class="list"></ul><div id="paging" class="paging" hidden><button id="prev-page" type="button">Previous</button><span id="page-label" role="status"></span><button id="next-page" type="button">Next</button></div></section><div class="panels" id="add-documents"><section class="card"><h2>Upload original</h2><p>Choose a PDF, PNG, JPEG, DOCX, XLSX, PPTX, CSV or text file up to 2 MiB. Files are preserved as received, never publicly served.</p><form id="original" class="fields"><label>Title<input name="title" maxlength="120" required placeholder="2027 school tour brochure"></label><label>Category<select name="category">'+opts+'</select></label><label>Source / note <small>Optional date, issuer or context.</small><input name="source" maxlength="150"></label><label>Original file<input type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.csv,.txt" name="file" required></label><button class="primary" type="submit">Upload original</button></form><p class="footnote">Use the saved-link option for larger originals.</p></section><section class="card"><h2>Register a source link</h2><p>Keep larger originals in your private ChatGPT Library or Google Drive. The link is saved without fetching the file or changing its sharing settings.</p><form id="reference" class="fields"><label>Title<input name="title" maxlength="120" required></label><label>Category<select name="category">'+opts+'</select></label><label>Private file link<input name="url" type="url" maxlength="350" required placeholder="https://drive.google.com/file/d/…/view"></label><label>Source / note <small>Optional date, issuer or context.</small><input name="source" maxlength="150"></label><button class="primary" type="submit">Save source link</button></form><details><summary>Register several links</summary><form class="fields" id="bulk"><label>Choose a JSON file <small>Loaded locally for review; nothing is sent until you select Register batch.</small><input type="file" id="bulk-file" accept=".json,application/json"></label><p id="bulk-preview" class="status" role="status">No batch loaded.</p><label>Paste or review JSON <small>Up to 200 links; saves in smaller batches without adding duplicates.</small><textarea id="bulk-json" required placeholder="[{…}]"></textarea></label><pre>{"documents":[{"title":"Company brochure","category":"Brand","source":"Library original","url":"https://chatgpt.com/library?file_id=libfile_123456&amp;account_id=personal"}]}</pre><button type="submit">Register batch</button></form></details></section></div><footer>Urban Gang Tour Africa · Owner-only document vault · Archive preserves records; it does not delete or revoke the original source.</footer></main><script nonce="'+nonce+'">'+javascript+'</script></body></html>',{headers:{...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; connect-src 'self'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"' 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
}

