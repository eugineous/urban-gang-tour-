// Bundled into the private HTML. Never render incoming email as HTML.
export function mailClient(expiry){
 const $=id=>document.getElementById(id);
 const notice=$('notice'),letter=$('letter'),style=$('style'),field=letter.elements;
 $('feedback').append(notice);
 const frames=document.querySelector('#send iframe');
 let state,ref='',ticket='',version=0,messages=[],pages={},loading=0,reading=0,selectedMessage=null,running='',reviewing=false;
 let inboxScope=null,inboxFailures=new Map(),inboxVerified=new Set(),inboxVerifiedAt=new Map();
 let newsletterDraft=false,bulkDraft=false,subscribers=[],newsletterNext=null,selectedSchools=new Set();
 let prospects=[],prospectNext=null,prospectLoaded=false;
 const names={gmail:'Gmail',zoho:'Zoho Mail',outlook:'Outlook',resend:'Official sender'};
 function element(tag,text,cls){
  const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el;
 }
 function notify(text='',bad=false){
  notice.className=bad?'bad':'';notice.textContent=text;
  if(text)notice.scrollIntoView({block:'nearest'});
 }
 function close(){document.body.replaceChildren();location.replace('/admin?tab=Inbox&return=mail')}
 setTimeout(close,Math.max(0,expiry-Date.now()));
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 async function api(action,data={}){
  const r=await fetch('/admin/mail/action',{method:'POST',headers:{'Content-Type':'application/json','X-Tour-Mail':'1'},body:JSON.stringify({...data,action}),signal:AbortSignal.timeout(45000)});
  if(r.status===401||r.status===403){close();throw Error('Sign in again.')}
  const result=await r.json();
  if(!r.ok)throw Error(result.error||'Request unavailable.');
  return result;
 }
 async function busy(button,fn){
  if(button.disabled)return;
  button.disabled=true;button.setAttribute('aria-busy','true');notify();
  try{await fn()}catch(e){notify(e.name==='Error'?e.message:'Connection interrupted. Check activity before retrying.',true)}
  finally{button.disabled=false;button.removeAttribute('aria-busy')}
 }
 function button(text,fn,cls){
  const b=element('button',text,cls);b.type='button';b.onclick=()=>busy(b,fn);return b;
 }
 function tab(key){
  for(const btn of document.querySelectorAll('[data-tab]')){
   const on=btn.dataset.tab===key;
   $(btn.dataset.tab).hidden=!on;btn.setAttribute('aria-current',String(on));
   if(on)btn.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  notify();
  if(key==='history'){historyFill();historyDesk();}
  if(key==='brand')preview();
  if(key==='activity')showJobs();
  if(key==='newsletter')newsletterLoad().catch(e=>notify(e.message,true));
  if(key==='prospects')prospectLoad().catch(e=>notify(e.message,true));
 }
 function invalidate(){
  ticket='';version++;
  $('copy').hidden=true;$('approve').hidden=true;frames.hidden=true;frames.removeAttribute('srcdoc');
  $('details').textContent='Check the recipients and branded email before sending.';
  const group=newsletterDraft||bulkDraft||field.to.value.split(/[,;\n]/).filter(s=>s.trim()).length>1;
  $('consent').hidden=!group;field.consent.required=group;
  if(!group)field.consent.checked=false;
 }
 function reset(){
  letter.reset();ref='';newsletterDraft=false;bulkDraft=false;field.sender.disabled=false;field.to.readOnly=false;
  letter.querySelector('h2').textContent='New email';invalidate();
 }
 function discard(){return !(field.to.value||field.subject.value||field.body.value)||confirm('Discard this draft?')}
 function reply(message){
  if(!discard())return;
  reset();ref=message.ref;
  field.sender.value=message.box.id+'|'+message.box.email;field.sender.disabled=true;
  field.to.value=message.from.match(/<([^<>]+)>\s*$/)?.[1]||message.from;field.to.readOnly=true;
  field.subject.value=(/^re:/i.test(message.subject)?'':'Re: ')+message.subject;
  letter.querySelector('h2').textContent='Reply';tab('send');field.body.focus();
 }
 let historyEpoch=0,historyRead=0,historyContact='',historyScope='',historyRecords=new Map(),historyPages=new Map(),historyErrors=new Map(),historyBodies=new Map(),historyThreads=new Map();
 function historyFill(){
  const select=$('history-account'),old=select.value;
  select.replaceChildren(new Option('All connected mailboxes',''));
  for(const a of state.accounts.filter(a=>['gmail','zoho'].includes(a.provider)))select.append(new Option(a.email,a.id));
  if([...select.options].some(o=>o.value===old))select.value=old;
 }
 function historyReset(){$('history').dataset.view='list';historyBodies.clear();historyThreads.clear();$('history-last').hidden=true;historyEpoch++;historyRead++;historyContact='';historyRecords=new Map();historyPages=new Map();historyErrors=new Map();$('history-list').replaceChildren();$('history-count').textContent='Choose a correspondent.';$('history-reader').replaceChildren(element('h2','Conversation'),element('p','Select a message.','meta'));$('history-more').hidden=true;}
 function historyOpen(message){
  tab('history');$('history-contact').value=message.from.match(/<([^<>]+)>\s*$/)?.[1]||message.from;$('history-account').value='';return historyLoad(false);
 }
 async function historyReadMessage(m){$('history').dataset.view='detail';
  const epoch=historyEpoch,selection=++historyRead;
  let body=historyBodies.get(m.stableId);if(!body){body=await api('read',{id:m.box.id,ref:m.ref});if(epoch===historyEpoch)historyBodies.set(m.stableId,body);}
  if(epoch!==historyEpoch||selection!==historyRead)return;
  const metadata=element('div',null,'reader-meta stack');
  metadata.append(element('span',names[m.box.provider]+' · '+m.box.email+' · '+m.direction,'tag'),element('h2',m.subject||'No subject'),element('p','From: '+(m.from||'Not returned')),element('p','To: '+(m.to||'Not returned')),element('small',new Date(m.date).toLocaleString()));
  if(m.cc)metadata.append(element('p','Cc: '+m.cc));if(m.bcc)metadata.append(element('p','Bcc: '+m.bcc));const actions=element('div',null,'row');if(m.direction==='inbound')actions.append(button('Reply',()=>reply(m),'primary'));if(m.threadKey&&m.box.provider==='gmail')actions.append(button('Open exact Gmail thread',()=>historyThread(m)));
  $('history-reader').replaceChildren(metadata,element('p',body.body||'No readable text. Open the original in your mail provider.','body'),actions);
  $('history-reader').focus({preventScroll:true});if(matchMedia('(max-width:740px)').matches)$('history-reader').scrollIntoView({block:'start'});
 }
 async function historyThread(m){
  const epoch=historyEpoch,selection=++historyRead;let data=historyThreads.get(m.threadKey);
  if(!data){data=await api('thread',{id:m.box.id,ref:m.ref});if(epoch===historyEpoch)historyThreads.set(m.threadKey,data);}
  if(epoch!==historyEpoch||selection!==historyRead)return;
  const reader=$('history-reader');reader.replaceChildren(element('h2','Exact Gmail thread'),element('p',data.truncated?'Latest 40 messages shown, older messages remain in Gmail.':'Provider thread · drafts, spam and trash excluded.','meta'));
  for(const row of data.messages){const card=element('article',null,'panel stack');card.append(element('span',row.direction==='sent'?'Sent':'Received','tag'),element('b',row.subject||'No subject'),element('p','From: '+(row.from||'Not returned')),element('p','To: '+(row.to||'Not returned')),element('small',new Date(row.date).toLocaleString()));if(row.cc)card.append(element('p','Cc: '+row.cc));if(row.bcc)card.append(element('p','Bcc: '+row.bcc));card.append(element('p',row.body||'No readable text','body'));reader.append(card);}
  reader.focus({preventScroll:true});
 }
 function historyDesk(){
  const jobs=state?.jobs||[],entries=jobs.flatMap(j=>j.entries||[]),counts={accepted:0,unknown:0,ready:0,failed:0};
  for(const e of entries)if(Object.hasOwn(counts,e.status))counts[e.status]++;
  $('history-activity').textContent=jobs.length+' retained jobs · '+counts.accepted+' provider accepted · '+counts.ready+' ready · '+(counts.unknown+counts.failed)+' need attention. Accepted is not delivery.';
  if(prospectLoaded)historyProspects();
  historyRecent();
 }
 function historyRecent(){
  const area=$('history-recent'),contacts=new Map();area.replaceChildren();
  for(const m of messages){const email=(m.from.match(/<([^<>]+)>\s*$/)?.[1]||m.from).trim().toLowerCase();if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))continue;if(!contacts.has(email))contacts.set(email,m);}
  $('history-recent-count').textContent=contacts.size+' distinct correspondents in loaded inbox pages (not lifetime total).';
  for(const m of [...contacts.values()].slice(0,30)){area.append(button((m.from||'Correspondent')+' · '+m.box.email,()=>historyOpen(m)))}
  if(!contacts.size)area.append(element('p','No correspondents returned by the loaded inboxes.','meta'));
 }
 function historyProspects(){
  const box=$('history-prospects');box.replaceChildren();$('history-prospect-count').textContent=prospects.length+' verified register contacts loaded'+(prospectNext?' · more in School contacts':'');
  for(const p of prospects.slice(0,20)){const b=button((p.school||'School contact')+' · '+(p.status||'recorded'),async()=>{historyReset();$('history-contact').value=p.email;$('history-account').value='';await historyLoad(false)});box.append(b);}
  if(!prospects.length)box.append(element('p','No verified contacts returned.','meta'));
 }
 function historyRows(){
  const groups=new Map();for(const m of historyRecords.values()){if(!groups.has(m.duplicateKey))groups.set(m.duplicateKey,[]);groups.get(m.duplicateKey).push(m)}
  const sorted=[...groups.values()].sort((a,b)=>Math.max(...b.map(m=>m.date))-Math.max(...a.map(m=>m.date)));
  const sent=sorted.filter(c=>c[0].direction==='sent').length,last=sorted[0]?.[0];
  const complete=[...historyPages.values()].every(v=>v===null)&&historyErrors.size===0;const latestSent=sorted.find(c=>c[0].direction==='sent')?.[0];const lastButton=$('history-last');lastButton.hidden=!latestSent;if(latestSent){lastButton.textContent='Read latest sent '+(complete?'message':'message loaded')+' · '+new Date(latestSent.date).toLocaleString();lastButton.onclick=()=>busy(lastButton,()=>historyReadMessage(latestSent));}
  $('history-count').textContent=sorted.length+' unique messages loaded · '+(sorted.length-sent)+' received · '+sent+' sent'+(last?' · Latest '+last.direction+' '+new Date(last.date).toLocaleDateString():'')+(complete?' · Search complete':' · Partial search');
  const list=$('history-list');list.replaceChildren();
  for(const copies of sorted){
   const m=copies[0],item=element('div',null,'panel stack');item.append(element('small',new Date(m.date).toLocaleString()+' · '+(m.direction==='sent'?'Sent':'Received'),'meta'),element('b',m.subject||'No subject'),element('p','From: '+(m.from||'Not returned')+' · To: '+(m.to||'Not returned'),'meta'),element('p',m.snippet||'No preview','meta'));
   const actions=element('div',null,'row');for(const copy of copies)actions.append(button('Open '+names[copy.box.provider]+' · '+copy.box.email,()=>historyReadMessage(copy)));item.append(actions);list.append(item);
  }
  if(!sorted.length)list.append(element('p',historyErrors.size?'History unavailable from one or more sources. No verified match count.':'No matches loaded. Try another address or load more.','meta'));
  $('history-more').hidden=complete;if(historyErrors.size)notify([...historyErrors.values()].join(' / '),true);
 }
 async function historyLoad(more=false){
  const epoch=++historyEpoch;
  if(!more){
   const contact=$('history-contact').value.trim().toLowerCase();if(!$('history-contact').checkValidity()||!contact)throw Error('Enter the exact correspondent email address.');
   historyContact=contact;historyScope=$('history-account').value;historyBodies.clear();historyThreads.clear();$('history-last').hidden=true;historyRecords=new Map();historyPages=new Map();historyErrors=new Map();historyRead++;
   $('history-reader').replaceChildren(element('h2','Conversation'),element('p','Select a message to read it.','meta'));$('history-list').textContent='Looking for conversation…';$('history-more').hidden=true;
   const selected=state.accounts.filter(a=>['gmail','zoho'].includes(a.provider)&&(!historyScope||a.id===historyScope));for(const a of selected)historyPages.set(a.id,'');if(!selected.length)throw Error('Connect a Gmail or Zoho mailbox first.');
  }else if(historyContact!==$('history-contact').value.trim().toLowerCase()||historyScope!==$('history-account').value)throw Error('Run a new history search first.');
  const boxes=state.accounts.filter(a=>historyPages.has(a.id)&&historyPages.get(a.id)!==null);
  for(const box of boxes){
   try{const result=await api('history',{id:box.id,contact:historyContact,cursor:historyPages.get(box.id)||undefined});if(epoch!==historyEpoch)return;historyPages.set(box.id,result.next||null);historyErrors.delete(box.id);for(const row of result.messages)historyRecords.set(row.stableId,{...row,box});}
   catch(e){if(epoch!==historyEpoch)return;historyErrors.set(box.id,box.email+' · '+e.message)}
  }
  if(epoch===historyEpoch){historyRows();if(!more&&historyRecords.size){const latest=[...historyRecords.values()].sort((a,b)=>b.date-a.date)[0];await historyReadMessage(latest);}}
 }

 async function readInboxMessage(m){
    const reader=$('reader'),selection=++reading;
    selectedMessage=m;
    $('inbox').dataset.view='detail';for(const btn of $('list').querySelectorAll('.message'))btn.setAttribute('aria-pressed',String(btn.dataset.message===m.ref));
    reader.replaceChildren(element('h2',m.subject||'No subject'),element('p','Loading message…','meta'));
    const result=await api('read',{id:m.box.id,ref:m.ref});
    if(selection!==reading||!messages.includes(m))return;
    const metadata=element('div',null,'reader-meta stack');
    metadata.append(element('span',m.box.email,'tag'),element('h2',m.subject||'No subject'),element('p','From: '+(m.from||'Not returned')),element('p','To: '+(m.to||'Not returned')),element('small',new Date(m.date).toLocaleString()));
    const actions=element('div',null,'row');
    actions.append(button('Reply',()=>reply(m),'primary'),button('History',()=>historyOpen(m)),button('Save school contact',async()=>{
     const school=prompt('Verified school or institution name');
     if(!school?.trim())return;
     const saved=await api('prospect_save',{id:m.box.id,ref:m.ref,school:school.trim()});notify('✓ Saved '+saved.school+' · '+saved.email+' in School contacts.');
    }));
    reader.replaceChildren(metadata,element('p',result.body||'No readable text. Open the original in your mail provider.','body'),actions);
    reader.focus({preventScroll:true});
    if(matchMedia('(max-width:740px)').matches)reader.scrollIntoView({block:'nearest'});

 }
 function rows(preserve=false){
  const list=$('list'),query=$('search').value.trim().toLowerCase(),oldScroll=preserve?list.scrollTop:0;
  historyRecent();
  list.replaceChildren();
  const shown=messages.filter(m=>[m.subject,m.from,m.snippet,m.box.email].join(' ').toLowerCase().includes(query));
  $('mail-count').textContent=inboxFailures.size?((messages.length?messages.length+' previously/partially loaded':'No verified messages loaded')+' · '+inboxFailures.size+' mailbox source(s) unavailable') : query?shown.length+' matching · '+messages.length+' loaded':messages.length+' loaded'+(Object.values(pages).some(Boolean)?' · More available':'');
  if(inboxVerifiedAt.size)$('mail-count').textContent+=' · Last verified '+new Date(Math.min(...[...inboxVerifiedAt.values()])).toLocaleTimeString()+' (oldest loaded source)';
  for(const m of shown){
   const row=button('',()=>readInboxMessage(m),'message');row.dataset.message=m.ref;

   row.setAttribute('aria-pressed',String(m===selectedMessage));
   row.append(element('small',m.box.email+' · '+new Date(m.date).toLocaleDateString()),element('b',m.subject||'No subject'),element('span',m.from),element('span',m.snippet,'meta'));list.append(row);
  }
  if(!list.children.length)list.append(element('p',inboxFailures.size?'Inbox source unavailable; no verified empty-inbox claim.':query?'No matches in loaded messages.':'No messages to show.','reader-placeholder'));
  list.scrollTop=oldScroll;
 }
 async function load(more=false){
  const id=++loading,scope=$('account').value,priorSelection=selectedMessage,priorView=$('inbox').dataset.view;
  const boxes=state.accounts.filter(a=>a.provider!=='resend'&&(!scope||a.id===scope)&&(!more||pages[a.id]));
  const scoped=state.accounts.filter(a=>a.provider!=='resend'&&(!scope||a.id===scope));
  const allowed=new Set(scoped.map(a=>a.id));
  if(scope!==inboxScope){inboxScope=scope;messages=[];pages={};inboxFailures.clear();inboxVerified.clear();inboxVerifiedAt.clear();selectedMessage=null;reading++;$('inbox').dataset.view='list';$('reader').replaceChildren(element('h2','Read a conversation'),element('p','Select a message to open it here.'));}
  messages=messages.filter(m=>allowed.has(m.box.id));if(selectedMessage&&!allowed.has(selectedMessage.box.id)){selectedMessage=null;reading++;$('reader').replaceChildren(element('h2','Read a conversation'));}
  for(const k of inboxFailures.keys())if(!allowed.has(k))inboxFailures.delete(k);for(const k of inboxVerifiedAt.keys())if(!allowed.has(k))inboxVerifiedAt.delete(k);
  if(!scoped.length){
   const card=element('div',null,'empty stack');card.append(element('h3','Bring your inboxes together'),element('p','Connect a mailbox to read and send.'),button('Link a mailbox',()=>tab('settings'),'primary'));$('list').replaceChildren(card);$('mail-count').textContent='No inbox linked';$('more').hidden=true;return;
  }
  $('mail-count').textContent='Checking mail…';
  const errors=[];
  await Promise.all(boxes.map(async box=>{
   try{const result=await api('inbox',{id:box.id,cursor:more?pages[box.id]:undefined});
    if(id!==loading)return;if(!Array.isArray(result.messages))throw Error('Invalid mailbox response.');
    inboxVerified.add(box.id);inboxVerifiedAt.set(box.id,Date.now());inboxFailures.delete(box.id);pages[box.id]=result.next||null;
    if(!more)messages=messages.filter(m=>m.box.id!==box.id);
    const unique=new Set(messages.map(m=>m.box.id+':'+m.ref));for(const m of result.messages)if(!unique.has(box.id+':'+m.ref)){messages.push({...m,box});unique.add(box.id+':'+m.ref);}
   }catch(e){if(id!==loading)return;inboxFailures.set(box.id,e.message);errors.push(box.email+' · '+e.message);}
  }));
  if(id!==loading)return;messages.sort((a,b)=>b.date-a.date);rows(more);
  $('more').hidden=!Object.values(pages).some(Boolean);
  if(errors.length){notify(errors.join(' / '),true);if(selectedMessage&&inboxFailures.has(selectedMessage.box.id)){for(const btn of $('reader').querySelectorAll('button'))btn.disabled=true;}}
  if(!more&&$('inbox').hidden===false&&messages.length&&(!selectedMessage||!messages.includes(selectedMessage))){const latest=messages.find(m=>!inboxFailures.has(m.box.id));if(latest){await readInboxMessage(latest);if(priorSelection&&priorView==='list')$('inbox').dataset.view='list';}}
 }
 function fill(){
  const old=field.sender.value,oldInbox=$('account').value;
  field.sender.replaceChildren();$('boxes').replaceChildren();$('providers').replaceChildren();
  $('account').replaceChildren(new Option('All inboxes',''));
  for(const a of state.accounts){
   const row=element('div',null,'bar');
   const label=element('div');label.append(element('b',a.email),element('p',names[a.provider]+' · '+(a.provider==='resend'?'Send only':a.addresses.join(', ')),'meta'));row.append(label);
   if(a.provider!=='resend'){
    $('account').append(new Option(a.email,a.id));
    row.append(button('Refresh senders',async()=>{
     await api('sync',{id:a.id});invalidate();await refresh();notify('Verified sender list updated.');
    }));
    if(a.provider==='zoho'&&a.email.endsWith('@urbangangtour.co.ke')){
     const details=element('details'),form=element('form'),label=element('label','New address at urbangangtour.co.ke');
     const input=element('input');input.placeholder='bookings';input.required=true;input.maxLength=64;
     label.append(input);
     const confirmButton=element('button','Request alias in Zoho','primary');
     form.append(label,element('small','Mail goes to '+a.email+'. This shares your inbox and requires Zoho administrator approval.'),confirmButton);
     form.onsubmit=e=>{e.preventDefault();busy(confirmButton,async()=>{
      if(!discard())return;
      const alias=input.value.trim().toLowerCase()+'@urbangangtour.co.ke';
      if(!confirm('Create '+alias+' for '+a.email+' after approving access in Zoho?'))return;
      const result=await api('connect',{provider:'zoho',alias,id:a.id,confirm:true});
      location.assign(result.url);
     })};
     details.append(element('summary','Add a company address'),form);row.append(details);
    }
    row.append(button('Disconnect',async()=>{
     if(!confirm('Disconnect '+a.email+' from Mail studio?'))return;
     await api('disconnect',{id:a.id});historyReset();reset();await refresh();await load();notify('Mailbox disconnected.');
    }));
   }
   $('boxes').append(row);
   for(const from of a.addresses)field.sender.append(new Option(from+' · '+names[a.provider],a.id+'|'+from));
  }
  if([...$('account').options].some(o=>o.value===oldInbox))$('account').value=oldInbox;
  if(!state.accounts.length)$('boxes').textContent='Connect a provider below to start sending.';
  if([...field.sender.options].some(o=>o.value===old))field.sender.value=old;
  else {const company=state.accounts.find(a=>a.provider==='zoho'&&a.addresses.includes('admin@urbangangtour.co.ke'));if(company)field.sender.value=company.id+'|admin@urbangangtour.co.ke';}
  for(const p of state.providers){
   const row=element('div',null,'bar');
   row.append(element('b',names[p.name]));
   if(!p.ready)row.append(element('span','OAuth setup needed','tag'));
   else row.append(button('Connect '+names[p.name],async()=>{
    if(!discard())return;
    if(p.name==='gmail')location.href='/admin/mail?connect=gmail';
    else location.assign((await api('connect',{provider:p.name})).url);
   }));
   if(p.editable&&p.name!=='gmail'){
    if(p.ready)row.append(button('Remove app',async()=>{
     if(!confirm('Remove the saved application credentials?'))return;
     await api('provider',{provider:p.name,remove:true});await refresh();notify('Credentials removed.');
    }));
    else{
     const setup=element('details'),form=element('form');
     setup.append(element('summary','Set up '+names[p.name]),form);
     const instructions=element('a',p.name==='zoho'?'Zoho API console':'Microsoft app registrations');
     instructions.href=p.name==='zoho'?'https://api-console.zoho.com/':'https://entra.microsoft.com/';
     instructions.target='_blank';instructions.rel='noopener noreferrer';
     form.append(instructions,element('p','Register a web application. Use this callback address: '+location.origin+'/admin/mail/callback'));
     const input=(key,title,type='text')=>{
      const label=element('label',title),field=element('input');
      field.name=key;field.type=type;field.autocomplete='off';field.required=true;
      label.append(field);form.append(label);
     };
     if(p.name==='zoho'){
      const label=element('label','Zoho data centre'),region=element('select');region.name='region';
      for(const code of ['com','eu','in','com.au','jp','ca','sa'])region.append(new Option('zoho.'+code,code));
      label.append(region);form.append(label);
     }
     input('clientId','Client ID');input('secret','Client secret','password');
     const submit=element('button','Save encrypted credentials','primary');
     form.append(submit);form.onsubmit=e=>{e.preventDefault();busy(submit,async()=>{
      const payload=Object.fromEntries(new FormData(form));form.reset();
      await api('provider',{provider:p.name,...payload});await refresh();notify('Saved. Connect your mailbox now.');
     })};
     row.append(setup);
    }
   }
   $('providers').append(row);
  }
  for(const [key,value] of Object.entries(state.style))style.elements.namedItem(key).value=value;
 }
 function prospectRows(){
  const list=$('prospect-list'),query=$('prospect-search').value.trim().toLowerCase();list.replaceChildren();
  const labels={contacted:'Outbound only',warm:'Warm relationship',inbound:'Inbound inquiry',replied:'Replied'};
  for(const s of prospects.filter(s=>[s.school,s.email,s.status,...s.evidence.map(e=>e.source)].join(' ').toLowerCase().includes(query)).sort((a,b)=>b.date.localeCompare(a.date))){
   const panel=element('div',null,'panel stack'),top=element('div',null,'bar');
   top.append(element('b',s.school),element('span',labels[s.status]||s.status,'status-pill '+(['warm','inbound','replied'].includes(s.status)?'accepted':'inactive')));
   panel.append(top,element('p',s.email),element('small','Evidence date: '+s.date));
   const details=element('details');details.append(element('summary','Evidence'));for(const e of s.evidence)details.append(element('p',e.date+' · '+e.source));panel.append(details);
   panel.append(button('Prepare follow-up',async()=>{
    if(!discard())return;
    reset();const company=state.accounts.find(a=>a.provider==='zoho'&&a.addresses.includes('admin@urbangangtour.co.ke'));if(company)field.sender.value=company.id+'|admin@urbangangtour.co.ke';
    field.to.value=s.email;invalidate();tab('send');field.subject.focus();
   }));
   list.append(panel);
  }
  if(!list.children.length)list.append(element('p',query?'No matching schools.':'No school contacts saved yet.','reader-placeholder'));
  $('prospect-count').textContent=prospects.length+' loaded contacts'+(prospectNext?' · More available':'');
  $('prospect-more').hidden=!prospectNext;
 }
 async function prospectLoad(more=false){
  if(!more){prospects=[];prospectNext=null}
  const r=await api('prospect_list',more&&prospectNext?{cursor:prospectNext}:{});
  prospects=[...prospects,...r.rows];prospectNext=r.next;prospectLoaded=true;prospectRows();historyProspects();
 }
 $('prospect-file').onchange=async()=>{try{const file=$('prospect-file').files[0];if(!file)return;if(file.size>90000)throw Error('Choose a text import under 90 KB.');$('prospect-rows').value=await file.text()}catch(e){notify(e.message,true)}};
 $('prospect-import').onsubmit=e=>{e.preventDefault();busy($('prospect-add'),async()=>{
  const rows=$('prospect-rows').value.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const parts=x.split('|').map(y=>y.trim());if(parts.length!==5)throw Error('Use School | email | relationship | date | evidence.');return {school:parts[0],email:parts[1],status:parts[2],date:parts[3],source:parts[4]}});
  const r=await api('prospect_import',{rows,verified:$('prospect-verified').checked});$('prospect-import').reset();await prospectLoad();notify('✓ '+r.added+' added · '+r.updated+' updated. No newsletter subscriptions changed.');
 })};
 $('prospect-refresh').onclick=()=>busy($('prospect-refresh'),()=>prospectLoad());$('prospect-more').onclick=()=>busy($('prospect-more'),()=>prospectLoad(true));$('prospect-search').oninput=prospectRows;
 function newsletterRows(){
  const list=$('newsletter-list'),query=$('newsletter-search').value.trim().toLowerCase(),scroll=list.scrollTop;list.replaceChildren();
  for(const s of subscribers.filter(s=>[s.school,s.email,s.source].join(' ').toLowerCase().includes(query))){
   const row=element('div',null,'subscriber stack'),top=element('div',null,'row'),box=element('input');box.type='checkbox';box.checked=selectedSchools.has(s.email);box.disabled=!s.active;box.setAttribute('aria-label','Select '+s.email);
   box.onchange=()=>{if(box.checked){if(selectedSchools.size>=100){box.checked=false;notify('Select at most 100 contacts.',true);return}selectedSchools.add(s.email)}else selectedSchools.delete(s.email);updateNewsletterSelection()};
   top.append(box,element('b',s.school),element('span',s.status,'status-pill '+(s.active?'active':'inactive')));row.append(top,element('p',s.email),element('small','Consent: '+s.source));
   if(s.active)row.append(button('Remove from newsletter',async()=>{
    if(!confirm('Remove '+s.email+' from group mail?'))return;
    await api('newsletter_remove',{email:s.email});selectedSchools.delete(s.email);await newsletterLoad();notify('Subscription removed.');
   }));
   list.append(row);
  }
  if(!list.children.length)list.append(element('p',query?'No matching contacts.':'No school subscribers yet.'));
  list.scrollTop=scroll;updateNewsletterSelection();
 }
 function updateNewsletterSelection(){
  $('newsletter-count').textContent=subscribers.filter(s=>s.active).length+' subscribed · '+selectedSchools.size+' selected'+(newsletterNext?' · More available':'');
  $('newsletter-compose').disabled=selectedSchools.size===0;
  $('newsletter-more').hidden=!newsletterNext;
 }
 async function newsletterLoad(more=false){
  if(!more){subscribers=[];newsletterNext=null;selectedSchools.clear()}
  const r=await api('newsletter_list',more&&newsletterNext?{cursor:newsletterNext}:{});
  subscribers=[...subscribers,...r.rows];newsletterNext=r.next;newsletterRows();
 }
 $('newsletter-import').onsubmit=e=>{e.preventDefault();busy($('newsletter-add'),async()=>{
  const rows=$('newsletter-rows').value.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const parts=x.split('|').map(y=>y.trim());if(parts.length!==3)throw Error('Use school name | email | consent source on each line.');return {school:parts[0],email:parts[1],source:parts[2]}});
  const r=await api('newsletter_import',{rows,consent:$('newsletter-consent').checked});
  $('newsletter-import').reset();await newsletterLoad();notify('✓ '+r.added+' added · '+r.existing+' existing · '+r.blocked+' unsubscribed.');
 })};
 $('newsletter-refresh').onclick=()=>busy($('newsletter-refresh'),()=>newsletterLoad());$('newsletter-more').onclick=()=>busy($('newsletter-more'),()=>newsletterLoad(true));
 $('newsletter-search').oninput=newsletterRows;
 $('newsletter-select').onclick=()=>{for(const s of subscribers.filter(s=>s.active)){if(selectedSchools.size>=100)break;selectedSchools.add(s.email)}newsletterRows()};
 $('newsletter-clear').onclick=()=>{selectedSchools.clear();newsletterRows()};
 $('newsletter-compose').onclick=()=>busy($('newsletter-compose'),async()=>{
  const company=state.accounts.find(a=>a.provider==='zoho'&&a.addresses.includes('admin@urbangangtour.co.ke'));
  if(!company)throw Error('Connect the official Zoho mailbox first.');
  if(!discard())return;
  const r=await api('newsletter_prepare',{emails:[...selectedSchools]});
  reset();newsletterDraft=true;field.sender.value=company.id+'|admin@urbangangtour.co.ke';field.sender.disabled=true;field.to.value=r.emails.join('\n');field.to.readOnly=true;letter.querySelector('h2').textContent='School newsletter';invalidate();field.consent.checked=true;tab('send');field.subject.focus();
 });
 function showJobs(){
  const top=$('mail-activity-top');top.replaceChildren();const jobs=state.jobs||[],needs=jobs.reduce((n,j)=>n+j.entries.filter(e=>['unknown','failed','ready','sending'].includes(e.status)).length,0);
  top.append(element('p',jobs.length+' retained send jobs · '+needs+' recipient actions need attention · provider acceptance is not delivery.','meta'));
  for(const job of jobs.slice(0,3)){const first=job.entries[0],row=element('div',null,'mail-activity-row');row.append(element('b',job.subject),element('small',job.from+' · '+(first?.email||'Recipient not retained')+' · '+(first?.status||'Unknown')+(job.entries.length>1?' · '+job.entries.length+' recipients':'')));top.append(row);}
  top.append(button('Open sending activity',()=>tab('activity')));
  const list=$('jobs');list.replaceChildren();
  if(!state.jobs.length)list.append(element('p','No recent mail sent here.','reader-placeholder'));
  for(const job of state.jobs){
   const panel=element('article',null,'panel stack job-card');
   const done=job.entries.filter(x=>x.status==='accepted').length,waiting=job.entries.some(x=>['ready','sending'].includes(x.status));
   const counts={};for(const entry of job.entries)counts[entry.status]=(counts[entry.status]||0)+1;
   const processed=job.entries.filter(x=>!['ready','sending'].includes(x.status)).length;
   const head=element('div',null,'job-head'),title=element('div',null,'stack'),meta=element('div',null,'job-meta');
   title.append(element('h3',job.subject));
   meta.append(element('span',job.routine?'Dot routine reply':job.group?'Group campaign':'Individual email','tag'),element('small',job.from+' · '+new Date(job.created).toLocaleString()));
   title.append(meta);
   const jobStatus=running===job.id?'Sending':waiting?'Ready / paused':counts.unknown||counts.failed?'Needs attention':counts.cancelled?'Cancelled':'Processed';
   head.append(title,element('span',jobStatus,'status-pill '+(running===job.id?'sending':waiting?'ready':counts.unknown||counts.failed?'unknown':counts.cancelled?'cancelled':'accepted')));
   const progress=element('progress');progress.max=job.entries.length;progress.value=processed;
   progress.setAttribute('aria-label','Recipients processed');
   const progressBox=element('div',null,'job-progress'),summary=element('div',null,'job-summary');
   summary.append(element('b',done+' of '+job.entries.length+' accepted'),element('small',processed+' processed'));
   progressBox.append(summary,progress);
   const stats=element('div',null,'job-stats');
   for(const key of ['ready','sending','accepted','failed','unknown','unsubscribed','cancelled'])if(counts[key])stats.append(element('span',counts[key]+' '+key));
   panel.append(head,progressBox,stats);
   const bodyBox=element('section',null,'stack');panel.append(button('View stored message',async()=>{const result=await api('job_detail',{id:job.id});bodyBox.replaceChildren(element('p','Stored approved message · exact text; recipients listed below.','meta'),element('p',result.body===null?'Exact text not retained.':result.body,'body'));}),bodyBox);
   if(waiting){
    const buttons=element('div',null,'row job-controls');
    if(!running)buttons.append(button('Continue send',()=>run(job),'primary'));
    if(running===job.id)buttons.append(button('Pause after this email',()=>{running='';showJobs()}));
    buttons.append(button('Cancel remaining',async()=>{
     if(!confirm('Cancel all unsent copies?'))return;
     if(running===job.id)running='';
     update((await api('cancel',{id:job.id})).job);
    }));panel.append(buttons);
   }
   const details=element('details'),wrap=element('div',null,'results-wrap'),table=element('table',null,'results-table');
   details.append(element('summary','Recipients and results · '+job.entries.length));
   const thead=element('thead'),tr=element('tr');
   for(const name of ['Recipient','Status','Details']){const th=element('th',name);th.scope='col';tr.append(th)}
   thead.append(tr);table.append(thead);
   const tbody=element('tbody');
   for(const entry of job.entries){
    const row=element('tr'),status=element('td');
    status.append(element('span',entry.status,'status-pill '+entry.status));
    row.append(element('td',entry.email),status,element('td',entry.error||(entry.providerId?'Provider accepted ID '+entry.providerId+' · delivery not confirmed':'—')));tbody.append(row);
   }
   table.append(tbody);wrap.append(table);details.append(wrap);panel.append(details);list.append(panel);
  }
 }
 function update(job){state.jobs=[job,...state.jobs.filter(j=>j.id!==job.id)].slice(0,30);showJobs()}
 async function run(job){
  if(running)throw Error('Pause the other send first.');
  running=job.id;update(job);
  try{
   while(running===job.id&&job.entries.some(e=>['ready','sending'].includes(e.status))){
    const result=await api('next',{id:job.id});
    job=result.job;update(job);
    if(result.halt){notify(result.reason||'Sending paused. Resume from Activity when available.',true);return}
    if(result.retryAfterMs&&result.retryAfterMs>10000){notify('A send is already in progress or a provider cooldown is active. Resume shortly.');break}
    if(result.retryAfterMs){await new Promise(r=>setTimeout(r,Math.max(250,result.retryAfterMs)));continue}
    if(job.entries.some(e=>e.status==='sending')){notify('A send is already in progress. Refresh activity shortly.');break}
    if(job.entries.some(e=>e.status==='ready'))await new Promise(r=>setTimeout(r,850));
   }
   if(job.entries.every(e=>e.status==='accepted'))notify('✓ Accepted by the sending provider.');
   else if(job.entries.some(e=>['unknown','failed'].includes(e.status)))notify('Some messages require attention. Open recipients and results.',true);
  }finally{if(running===job.id)running='';showJobs()}
 }
 async function refresh(){state=await api('state');fill();showJobs()}
 async function preview(){await busy($('sampleButton'),async()=>{$('sample').srcdoc=(await api('sample',{style:Object.fromEntries(new FormData(style))})).html})}
 $('sampleButton').onclick=preview;
 for(const id of ['publishArt','restoreArt'])$(id).onclick=()=>busy($(id),async()=>{
  const restore=id==='restoreArt';
  let image;
  if(!restore){
   const file=$('art').files[0];
   if(!file||file.size>80000)throw Error('Choose a JPEG or PNG up to 80 KB.');
   const bitmap=await createImageBitmap(file);
   const ratio=bitmap.width/bitmap.height;
   bitmap.close();
   if(Math.abs(ratio-3)>.05)throw Error('Choose a wide 3:1 banner.');
   const bytes=new Uint8Array(await file.arrayBuffer());
   image=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
  }
  if(!confirm(restore?'Restore the Urban Gang show banner?':'Publish this banner for new emails?'))return;
  await api('banner',{restore,image});invalidate();$('art').value='';await preview();notify('✓ Banner updated.');
 });
 style.onsubmit=e=>{
  e.preventDefault();busy(style.querySelector('button'),async()=>{
   state.style=(await api('style',{style:Object.fromEntries(new FormData(style))})).style;
   invalidate();await preview();notify('✓ Signature and theme saved.');
  });
 };
 letter.oninput=e=>{if(e.target===field.to)field.consent.checked=false;invalidate()};
 letter.onsubmit=e=>{
  e.preventDefault();
  busy($('review'),async()=>{
   const [id,from]=field.sender.value.split('|'),revision=version;
   if(!id)throw Error('Link a sending account first.');
   const result=await api('review',{id,from,subject:field.subject.value,body:field.body.value,to:field.to.value,consent:field.consent.checked,ref,newsletter:newsletterDraft,group:bulkDraft||newsletterDraft});
   if(revision!==version)return;
   ticket=result.ticket;
   $('copy').hidden=result.job.group||!navigator.clipboard?.write||!window.ClipboardItem;
   frames.srcdoc=result.html;frames.hidden=false;
   $('details').textContent='From '+from+' · '+result.job.theme+' · To '+result.job.entries.map(e=>e.email).join(', ');
   $('approve').textContent='Confirm send to '+result.job.entries.length;$('approve').hidden=false;
   $('approve').scrollIntoView({block:'nearest'});
  });
 };
 $('copy').onclick=()=>busy($('copy'),async()=>{
  await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([frames.srcdoc],{type:'text/html'}),'text/plain':new Blob([field.body.value],{type:'text/plain'})})]);
  notify('Copied. Paste into your mail composer and check the formatting.');
 });
 $('approve').onclick=()=>busy($('approve'),async()=>{
  if(!ticket||reviewing||running)throw Error('Finish the current send first.');
  reviewing=true;
  try{
   const job=(await api('approve',{ticket})).job;
   reset();tab('activity');await run(job);
  }finally{reviewing=false}
 });
 $('bulk-compose').onclick=()=>{if(discard()){reset();bulkDraft=true;letter.querySelector('h2').textContent='Bulk messaging';invalidate();tab('send');field.to.focus()}};
 $('discard').onclick=()=>{if(discard())reset()};
 $('compose').onclick=()=>{if(discard()){reset();tab('send');field.to.focus()}};
 $('reload').onclick=()=>busy($('reload'),async()=>{state.jobs=(await api('state')).jobs;showJobs()});
 $('history-load-prospects').onclick=()=>busy($('history-load-prospects'),async()=>{if(!prospectLoaded)await prospectLoad();else historyProspects()}); $('history-form').onsubmit=e=>{e.preventDefault();return busy($('history-search'),()=>historyLoad(false));}; $('history-more').onclick=()=>busy($('history-more'),()=>historyLoad(true)); $('history-contact').oninput=historyReset; $('history-account').onchange=historyReset;
 $('mail-back').onclick=()=>{$('inbox').dataset.view='list';};$('history-back').onclick=()=>{$('history').dataset.view='list';};
 $('search').oninput=()=>rows();$('account').onchange=()=>load();
 $('refresh').onclick=()=>busy($('refresh'),()=>load());$('more').onclick=()=>busy($('more'),()=>load(true));
 for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
 refresh().then(()=>{
  const params=new URL(location.href).searchParams,status=params.get('connection'),requested=params.get('tab');
  tab(status?'settings':['inbox','history','send','prospects','newsletter','activity','brand','settings'].includes(requested)?requested:'inbox');
  if(status)notify(status==='alias'?'✓ Zoho accepted the alias. Refresh senders after verification.':status==='linked'?'✓ Mailbox connected.':'Could not confirm the request. Check your account at the provider before retrying.',status==='failed');
  return load();
 }).catch(e=>notify(e.message,true));
}
