import {conversationDeskMarkup,conversationDeskClient} from './conversation-desk-screen.mjs';
import {randomBytes} from 'node:crypto';
import {socialHeaders} from './service.mjs';
function socialClient(exp,deskClient){
 const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
 let state,active='',ref='',ticket='',next=null,version=0,reading=0,listing=0,mode='messages';
 const isFb=a=>a?.provider==='facebook',display=a=>(isFb(a)?'':'@')+a.username,channel=a=>isFb(a)?'Facebook Page':'Instagram';
 const note=(t='',bad=false)=>{$('notice').textContent=t;$('notice').className=bad?'bad':''};
 const button=(text,fn,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){note(e.message,true)}finally{b.disabled=false}};return b};
 async function api(action,data={}){
  const r=await fetch('/admin/social/action',{method:'POST',headers:{'Content-Type':'application/json','X-Tour-Social':'1'},body:JSON.stringify({...data,action}),signal:AbortSignal.timeout(45000)});
  if(r.status===401||r.status===403){location.replace('/admin');throw Error('Sign in again.')}
  const x=await r.json();if(!r.ok)throw Error(x.error||'Request unavailable.');return x;
 }
 setTimeout(()=>{document.body.replaceChildren();location.replace('/admin')},Math.max(0,exp-Date.now()));
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 function clearThread(){reading++;listing++;ref='';ticket='';version++;$('reader').replaceChildren(el('h2','Select a conversation'),el('p','Messages are shown only when opened here. Media and attachments remain in the native provider.'))}
 function renderAccounts(){
  const profile=$('profile').value,a=state.accounts.filter(a=>a.profile===profile);
  $('accounts').replaceChildren();
  if(!a.length)$('accounts').append(el('p','No connected professional Instagram account or Facebook Page in this profile.'));
  for(const account of a){
   const row=el('div',null,'account'),identity=el('div');
   identity.append(el('b',display(account)),el('small',channel(account)+' · '+(account.expires>Date.now()?'Connected':'Reconnect required')));
   row.append(identity,button('Open inbox',async()=>{active=account.id;mode='messages';$('content-workspace').hidden=true;await desk.selectAccount(account.id);$('conversation-desk').scrollIntoView({block:'start'})},'primary'));
   if(state.webhooks?.[isFb(account)?'facebook':'instagram']?.verifiedAt)row.append(button(account.webhookSubscribedAt?'Refresh webhook subscription':'Subscribe webhook alerts',async()=>{if(!confirm('Subscribe this account to incoming activity alerts?'))return;await api('webhook-subscribe',{id:account.id,confirm:true});await refresh();note('Meta confirmed account subscription.')}));
   if(account.capabilities?.posts)row.append(button('Posts & comments',async()=>{active=account.id;mode='posts';$('content-workspace').hidden=false;await loadPosts(false);$('content-workspace').scrollIntoView({block:'start'})}));
   if(account.capabilities?.publish)row.append(button(isFb(account)?'Create Page post':'Create Instagram photo',async()=>{active=account.id;mode='compose';$('content-workspace').hidden=false;composePost(account);$('content-workspace').scrollIntoView({block:'start'})},'primary'));
   if(!account.capabilities?.comments||!account.capabilities?.publish)identity.append(el('small','Some content actions require additional Meta permissions. Reconnect with appropriate grants.'));
   row.append(button('Disconnect',async()=>{
    if(!confirm('Remove local access? Revoke the provider grant in Meta separately if needed.'))return;
    await api('disconnect',{id:account.id,confirm:true});active='';clearThread();$('conversations').replaceChildren();await refresh();
   }));
   $('accounts').append(row);
  }
  $('connect').hidden=!state.configured;$('setup-status').textContent=state.configured?'Instagram app configured.':'Instagram app credentials not configured.';
  $('connect-facebook').hidden=!state.facebookConfigured;$('reuse-meta-secret').disabled=!state.facebookConfigured;$('verify-facebook-app').hidden=!state.facebookConfigured;$('facebook-config-only').hidden=!state.facebookConfigured;$('facebook-config-current').textContent=state.facebookConfigId||'None';$('facebook-setup-status').textContent=state.facebookConfigured?'Facebook app configured.':'Facebook app credentials not configured.';
  const pending=state.facebookPending,box=$('facebook-pages');box.replaceChildren();box.hidden=!(pending&&pending.profile===profile);
  if(!box.hidden){
   box.append(el('h3','Choose the Facebook Page'),el('p','Only Pages Meta authorized you to message from are listed. Selecting one connects that Page to this profile.'));
   for(const p of pending.pages)box.append(button('Connect '+p.name,async()=>{
    if(!confirm('Connect Facebook Page '+p.name+' to the '+profile+' profile?'))return;
    await api('select-facebook',{page:p.id,profile,confirm:true});await refresh();note('Facebook Page connected. Open its inbox.');
   },'primary'));
  }
 }
 function renderWebhooks(){
  for(const p of ['instagram','facebook']){const w=state.webhooks?.[p];$(p+'-webhook-status').textContent=w?.verifiedAt?'Callback verified by Meta. Subscribe the connected account below.':w?.configured?'Awaiting Meta callback verification.':'Not configured.'}
  const accounts=state.accounts.filter(a=>a.profile===$('profile').value);
  const byId=new Map(accounts.map(a=>[a.id,a]));
  const rows=(state.notifications||[]).filter(r=>byId.has(r.account));$('webhook-alerts').replaceChildren(...rows.map(r=>el('p',new Date(r.at).toLocaleString()+' · '+display(byId.get(r.account))+' · Incoming '+r.kind)));
  if(!rows.length)$('webhook-alerts').append(el('p','No recent incoming alerts in this profile. Open inbox or comments to check current activity.'));
 }
 function renderActivity(){
 const byId=new Map((state.accounts||[]).filter(a=>a.profile===$('profile').value).map(a=>[a.id,a]));
 const records=(state.recent||[]).filter(x=>byId.has(x.account));
 const box=$('log');box.replaceChildren();$('activity-status').textContent=records.length+' retained action attempts · '+records.filter(x=>['unknown','pending','declined'].includes(x.status)).length+' need attention · latest five shown · not lifetime totals · last read '+new Date().toLocaleTimeString();
 for(const x of records.slice(0,5)){const row=el('article',null,'activity-entry');row.append(el('small',display(byId.get(x.account))+' · '+(x.actor||'Actor not recorded')+' · '+new Date(x.at).toLocaleString()),el('b',(x.kind||'message')+' · '+(x.status==='accepted'?'Provider accepted; delivery unconfirmed':x.status==='pending'||x.status==='unknown'?'Outcome uncertain — check native provider':x.status)),el('p','To '+(x.recipient||'recipient not retained')),el('p',x.text??'Exact text not retained'));box.append(row);}
 if(!records.length)box.append(el('p','No retained attempts for the selected profile.'));
 }
 async function refresh(){state=await api('state');desk?.updateState(state);renderAccounts();renderConnections();renderWebhooks();renderActivity()}
 async function load(more){
  if(!active)return;
  const selected=active;
  if(!more){clearThread();$('conversations').replaceChildren();next=null}
  const rev=++listing,x=await api('inbox',{id:selected,...(more&&next?{cursor:next}:{})});
  if(selected!==active||mode!=='messages'||rev!==listing)return;
  if(!more)$('inbox-title').textContent=display(x.account)+' · Inbox';
  next=x.next;$('more').hidden=!next;
  for(const m of x.rows){
   const row=button('Conversation · '+(m.updated||'Time unavailable'),async()=>open(m.ref));
   row.classList.add('thread');$('conversations').append(row);
  }
  $('conversations').querySelector('[data-inbox-status]')?.remove();
  if(x.coverage==='continuation-unavailable'||!$('conversations').children.length){
   const message=x.coverage==='continuation-unavailable'?'Meta stopped paging. Inbox coverage is incomplete.':next?'Meta has more pages to check. Select Load more.':'Meta returned no visible conversations. Check the native inbox for messages Meta may not expose.';
   const notice=el('p',message);notice.dataset.inboxStatus='';notice.setAttribute('role','status');$('conversations').append(notice);
  }
 }
 async function open(r){
  const n=++reading;ref='';ticket='';version++;
  const x=await api('thread',{ref:r});if(n!==reading||x.account.id!==active)return;
  const reader=$('reader');reader.replaceChildren(el('h2',display(x.account)+' · Conversation'));
  const messages=el('div',null,'messages');
  for(const m of [...x.messages].reverse()){const card=el('article',null,m.own?'bubble own':'bubble');card.append(el('small',m.name+' · '+(m.at?new Date(m.at).toLocaleString():'')),el('p',m.text));messages.append(card)}
  reader.append(messages);
  if(x.attempt){const a=x.attempt;reader.append(el('p','Recorded reply attempt · '+(a.actor||'Control Room')+' · '+(a.status==='accepted'?'Provider accepted; delivery not confirmed':a.status==='unknown'||a.status==='pending'?'Outcome uncertain; check native inbox before any further action':a.status)),el('p',a.text||''));return}if(!x.reply){reader.append(el('p','No eligible unanswered inbound message in the standard 24-hour reply window. Use the native provider for other permitted replies.','muted'));return}
  ref=x.reply;
  const field=el('textarea');field.placeholder='Write your reply';field.rows=4;field.maxLength=1000;
  const review=el('section',null,'review');
  field.oninput=()=>{ticket='';version++;review.replaceChildren()};
  const previewButton=button('Review exact reply',async()=>{
   const rev=version,reviewRef=ref;
   const y=await api('review',{ref:reviewRef,text:field.value});if(rev!==version||reviewRef!==ref)return;
   ticket=y.ticket;review.replaceChildren(el('h3','Review before sending'),el('p','From '+(y.provider==='facebook'?'':'@')+y.from+' to '+y.to),el('p',y.text,'bubble own'),button('Confirm and send',async()=>{
    if(!ticket||!confirm('Send this exact reply to '+y.to+'?'))return;
    const sendTicket=ticket;ticket='';const result=await api('approve',{ticket:sendTicket,confirm:true});
    note(result.status==='accepted'?channel(x.account)+' accepted your reply.':'Reply '+result.status+'. Check the native inbox before attempting anything further.',result.status!=='accepted');
    await refresh();
    if(n===reading){review.replaceChildren();field.disabled=true;previewButton.disabled=true;ref='';}
   },'primary'));
  },'primary');
  reader.append(field,previewButton,review);
  if(matchMedia('(max-width:760px)').matches)reader.scrollIntoView({block:'start'});
 }
 async function loadPosts(more){
  if(!active)return;
  const accountId=active;if(!more){clearThread();$('conversations').replaceChildren();next=null}
  const selectedAccount=state.accounts.find(a=>a.id===accountId);if(!selectedAccount)return;
  const rev=++listing,x=await api(isFb(selectedAccount)?'facebook-posts':'instagram-posts',{id:accountId,...(more&&next?{cursor:next}:{})});
  if(accountId!==active||mode!=='posts'||rev!==listing)return;
  $('inbox-title').textContent=display(x.account)+' · Published posts';next=x.next;$('more').hidden=!next;
  for(const p of x.rows){const text=(p.at?new Date(p.at).toLocaleDateString()+' · ':'')+p.text;const row=button(text,async()=>{
   if(!x.account.capabilities?.comments){note('Comment management needs additional permission from Meta.',true);return}
   await openComments(p.ref,false);
  });row.classList.add('thread');$('conversations').append(row)}
  if(!$('conversations').children.length)$('conversations').append(el('p','No published posts were returned.'));
 }
 function publicComposer(account,kind,box,commentRef,initialReading){
  const photo=kind==='photo',post=kind==='post',create=photo||post,network=isFb(account)?'facebook':'instagram';
  const textarea=el('textarea');textarea.placeholder=photo?'Write the Instagram photo caption':post?'Write the public Page post':'Write a public comment reply';textarea.rows=4;textarea.maxLength=create?1500:1000;
  const preview=el('section',null,'review'),link=create?el('input'):null,rights=photo?el('input'):null;let editVersion=0;
  if(link){link.type='url';link.placeholder=photo?'Public UGT JPEG image URL':'Optional public HTTPS link';link.maxLength=photo?400:500}
  let rightsLabel;if(rights){rights.type='checkbox';rights.style.width='auto';rights.style.minHeight='auto';rightsLabel=el('label','I confirm ownership or licence and consent from everyone pictured, including guardian permission for minors.');rightsLabel.prepend(rights)}
  const invalidate=()=>{editVersion++;preview.replaceChildren()};
  textarea.oninput=invalidate;if(link)link.oninput=invalidate;if(rights)rights.onchange=invalidate;
  const reviewButton=button('Review public '+(photo?'photo':post?'post':'reply'),async()=>{
   const localVersion=editVersion;
   const y=await api(network+'-review',{kind,...(photo?{id:account.id,image:link.value,rightsConfirmed:rights.checked}:post?{id:account.id,link:link.value}:{ref:commentRef}),text:textarea.value});
   if(initialReading!==reading||active!==account.id||localVersion!==editVersion||!box.isConnected)return;
   let stage='initial';
   const confirmButton=button(photo?'Confirm photo preparation':post?'Confirm and publish':'Confirm and publish reply',async()=>{
    if(initialReading!==reading||active!==account.id||localVersion!==editVersion||!box.isConnected||!confirm(photo&&stage==='initial'?'Prepare this exact unpublished Instagram photo?': 'Publish this exact public '+(create?'post':'comment reply')+' as '+account.username+'?'))return;
    const result=await api(network+'-approve',{ticket:y.ticket,confirm:true,...(photo?{publishPrepared:stage==='prepared'}:{})});
    if(photo&&result.status==='prepared'){
     stage='prepared';confirmButton.textContent='Check and publish prepared photo';
     note('Photo container prepared, not published. Check readiness and confirm publication once it is ready.');return;
    }
    note(result.status==='accepted'?channel(account)+' accepted your public '+(create?'post':'reply')+'.':'Public action '+result.status+'. Check the native provider before retrying.',result.status!=='accepted');
    await refresh();
    if(initialReading===reading&&box.isConnected){textarea.disabled=true;if(link)link.disabled=true;if(rights)rights.disabled=true;reviewButton.remove();preview.replaceChildren(el('p','Attempt recorded: '+result.status));}
   },'primary');
   const imageLink=photo?el('a','Open approved public image in a new tab'):null;
   if(imageLink){imageLink.href=y.image;imageLink.target='_blank';imageLink.rel='noopener noreferrer'}
   preview.replaceChildren(el('h3','Public audience · review carefully'),el('p','From '+y.from+' · '+y.to),el('p',y.text,'bubble own'),...(y.link?[el('p','Link: '+y.link)]:[]),...(photo?[el('p','Image: '+y.image),imageLink]:[]),confirmButton);
  },'primary');
  box.append(textarea,...(link?[link]:[]),...(rightsLabel?[rightsLabel]:[]),reviewButton,preview);
 }
 function composePost(account){
  clearThread();$('conversations').replaceChildren(el('p','Compose a public post in the reading panel.'));next=null;$('more').hidden=true;$('inbox-title').textContent=isFb(account)?'Create public Page post':'Create public Instagram photo';
  const reader=$('reader');reader.replaceChildren(el('h2',display(account)+' · Publish'),el('p',isFb(account)?'This creates a public text or link Page post, not an ad or scheduled post. You must confirm the exact content.':'This publishes one approved UGT-hosted JPEG image and caption to a public Instagram feed. First prepare the photo, then confirm publication separately. No ads, uploads, videos or carousels.'));
  const box=el('section',null,'review');reader.append(box);publicComposer(account,isFb(account)?'post':'photo',box,null,reading);
  if(matchMedia('(max-width:760px)').matches)reader.scrollIntoView({block:'start'});
 }
 async function openComments(r,more){
  const n=more?reading:++reading;
  const selected=state.accounts.find(a=>a.id===active);if(!selected)return;
  const x=await api(isFb(selected)?'facebook-comments':'instagram-comments',{ref:r});if(n!==reading||x.account.id!==active||mode!=='posts')return;
  const reader=$('reader');if(!more){reader.replaceChildren(el('h2','Public comments'),el('p',x.post,'bubble own'));reader.append(el('div',null,'messages'));if(matchMedia('(max-width:760px)').matches)reader.scrollIntoView({block:'start'})}
  const list=reader.querySelector('.messages');
  if(!list)return;
  const previous=reader.querySelector('.more-comments');if(previous)previous.remove();
  for(const c of x.rows){const card=el('article',null,'bubble');card.append(el('small',c.name+' · '+(c.at?new Date(c.at).toLocaleString():'')),el('p',c.text));if(c.attempt){const a=c.attempt;card.append(el('small','Recorded reply attempt · '+(a.actor||'Not recorded')+' · '+(a.status==='accepted'?'Provider accepted; visibility not confirmed':a.status==='declined'?'Provider declined':'Outcome not confirmed; check native provider')+' · '+new Date(a.at).toLocaleString()),el('p',a.text===null?'Exact text not retained':a.text,'bubble own'))}if(c.ref){const box=el('div',null,'review');card.append(button('Write public reply',async()=>{box.replaceChildren();publicComposer(x.account,'comment',box,c.ref,n)}),box)}list.append(card)}
  if(!x.rows.length&&!more)list.append(el('p','No public comments were returned.'));
  if(x.next)reader.append(button('Load older comments',async()=>openComments(x.next,true),'more-comments'));
 }
 $('profile').onchange=()=>{active='';mode='messages';next=null;clearThread();$('conversations').replaceChildren();$('inbox-title').textContent='Inbox';$('more').hidden=true;$('content-workspace').hidden=true;renderAccounts();renderWebhooks();renderActivity();desk.selectProfile($('profile').value);};
 let stateStamp='',scheduleStamp='',webhookStamp='',queueStamp='',polling=false;
 const capability=(account,key)=>account.capabilities?.[key]===true;
 function stateBadge(text,kind){return el('span',text,'status-pill '+kind)}
 function renderConnections(){
  const box=$('connection-grid');box.replaceChildren();
  const profileNames={ugt:'Urban Gang Tour',personal:'Eugine Micah'};
  for(const [p,label] of [['facebook','Facebook Pages'],['instagram','Instagram']]){
   for(const [profile,brand] of Object.entries(profileNames)){
    const matches=state.accounts.filter(a=>(a.provider||'instagram')===p&&a.profile===profile);
    const card=el('article',null,'connection-card');card.append(el('h3',label+' · '+brand));
    if(!matches.length){
     const configured=p==='facebook'?state.facebookConfigured:state.configured;
     card.append(stateBadge(configured?'Not connected':'Setup needed','off'),el('p',configured?'Authorize the exact account to connect it.':'Configure the provider app first.'));
     const link=button('Set up '+(p==='facebook'?'Facebook':'Instagram'),async()=>{$('profile').value=profile;$('profile').dispatchEvent(new Event('change'));if(configured)$(p==='facebook'?'connect-facebook':'connect').click();else{const form=$(p==='facebook'?'facebook-setup':'setup');form.closest('details').open=true;form.scrollIntoView({block:'start'});}});
     card.append(link);
    }else for(const a of matches){
     const valid=a.expires>Date.now(),canPub=capability(a,'publish'),canComments=capability(a,'comments');
     const row=el('div',null,'status-detail');row.append(el('b',display(a)),stateBadge(valid?'Connected · stored grant':'Reconnect required',valid?'on':'off'));
     if(valid){
      const caps=el('div',null,'capability-row');caps.append(stateBadge('Inbox','on'),stateBadge(canComments?'Comments':'Comments need permission',canComments?'on':'warn'),stateBadge(canPub?'Publishing':'Publishing needs permission',canPub?'on':'warn'));
      const verified=state.webhooks?.[p]?.verifiedAt,subbed=a.webhookSubscribedAt;
      caps.append(stateBadge(verified&&subbed?'Webhook subscribed':verified?'Account subscription needed':'Webhook verification pending',verified&&subbed?'on':'warn'));row.append(caps);
     }
     card.append(row);
    }
    box.append(card);
   }
  }
  const wa=state.whatsapp?.status||'unavailable';
  const whatsapp=el('article',null,'connection-card');whatsapp.append(el('h3','WhatsApp Business'),stateBadge(({connected:'Business API connected',test:'Test number only',expired:'Reconnect required','not-connected':'Not connected',unavailable:'Status unavailable'})[wa]||'Status unavailable',wa==='connected'?'on':wa==='not-connected'?'off':'warn'),el('p',wa==='connected'?'Business account grant recorded.':wa==='test'?'Receive-only testing; no live business messaging.':'Finish business authorization in WhatsApp setup.'));
  const wlink=el('a','Open WhatsApp setup');wlink.href='/admin/whatsapp';whatsapp.append(wlink);box.append(whatsapp);
  for(const [label,description] of [['TikTok','Managed separately; TikTok status is not verified by this Meta desk.'],['X','X status is not verified by this Meta desk; no billing enabled.'],['YouTube','Managed separately in YouTube; status is not verified by this Meta desk.']]){
   const card=el('article',null,'connection-card');card.append(el('h3',label),stateBadge('Status not checked here','warn'),el('p',description));box.append(card);
  }
  const ready=state.accounts.filter(a=>a.expires>Date.now()).length;
  $('connection-total').textContent=ready+' active Meta account'+(ready===1?'':'s')+' · '+state.accounts.filter(a=>a.expires>Date.now()&&a.capabilities?.publish).length+' with publishing permission';
  $('connection-check').textContent='Updated '+new Date().toLocaleTimeString()+' · updates every 30 seconds. Stored grants; provider errors are still shown when an action runs.';
 }
 async function autoStatus(){
  if(polling||document.hidden)return;polling=true;
  try{
   const prior=state;state=await api('state');desk.updateState(state);
   const nextStamp=JSON.stringify([state.accounts,state.configured,state.facebookConfigured,state.facebookPending,state.webhooks,state.whatsapp]);
   if(nextStamp!==stateStamp||!prior){stateStamp=nextStamp;renderAccounts();renderConnections();}
   else $('connection-check').textContent='Updated '+new Date().toLocaleTimeString()+' · updates every 30 seconds. Stored grants; provider errors are still shown when an action runs.';
   const ws=JSON.stringify(state.notifications||[]);
   if(ws!==webhookStamp){webhookStamp=ws;renderWebhooks()}
   const activity=JSON.stringify(state.recent||[]);
   if(activity!==queueStamp){queueStamp=activity;renderActivity();}
   const targetStamp=JSON.stringify(state.accounts.filter(a=>a.capabilities?.publish&&a.expires>Date.now()).map(a=>[a.id,a.username,a.profile]));
   if(!scheduleStamp||targetStamp!==scheduleStamp&&!scheduleRows.some(r=>r.enable.checked||r.caption.value||r.date.value||r.asset.value||r.link.value)){scheduleStamp=targetStamp;scheduleInputs();}
   await scheduleList();
  }catch(e){$('connection-check').textContent='Connection status could not be refreshed. Last known state is retained.';$('activity-status').textContent='Activity refresh unavailable · last retained sample shown.';}
  finally{polling=false}
 }
 let schedulingVersion=0;
 const scheduleInvalidate=()=>{schedulingVersion++;$('schedule-review').replaceChildren()};
 const scheduleRows=[];
 function scheduleInputs(){
  scheduleInvalidate();const box=$('schedule-targets');box.replaceChildren();scheduleRows.length=0;
  for(const a of state.accounts.filter(a=>a.capabilities?.publish&&a.expires>Date.now())){
   const card=el('section',null,'account'),enable=el('input'),caption=el('textarea'),date=el('input'),asset=el('input'),provenance=el('select'),rights=el('input'),link=el('input');
   enable.type='checkbox';enable.style.width='auto';enable.setAttribute('aria-label','Include '+display(a));caption.placeholder='Exact '+channel(a)+' caption';caption.maxLength=1500;date.type='datetime-local';date.setAttribute('aria-label','Scheduled local date and time');asset.type='url';asset.placeholder='UGT public JPEG URL '+(isFb(a)?'(optional)':'(required)');link.type='url';link.placeholder='Facebook link (optional, no image)';rights.type='checkbox';rights.style.width='auto';
   for(const [value,label] of [['','Choose content provenance'],['original','Original; not materially AI-generated/edited'],['ai','AI-generated / materially AI-edited']]){const o=el('option',label);o.value=value;provenance.append(o)}
   const title=el('label',display(a)+' · '+channel(a)+' · '+(a.profile==='ugt'?'Urban Gang Tour':'Personal'));title.prepend(enable);
   const consent=el('label','Image licensed/owned; consent from everyone pictured, guardian consent for minors.');consent.prepend(rights);
   card.append(title,caption,date,asset,...(isFb(a)?[link]:[]),provenance,consent);for(const x of [enable,caption,date,asset,link,provenance,rights]){x.oninput=scheduleInvalidate;x.onchange=scheduleInvalidate;}
   box.append(card);scheduleRows.push({a,enable,caption,date,asset,link,provenance,rights});
  }
  if(!scheduleRows.length)box.append(el('p','No connected account has publishing permissions. Reconnect an eligible Page or professional Instagram account.'));
 }
 async function scheduleList(){
  const x=await api('schedule-list');const list=$('schedule-list');list.replaceChildren();
  if(!x.jobs.length)list.append(el('p','No scheduled publications yet.'));
  for(const j of x.jobs){const card=el('article',null,'review');card.append(el('h3',j.username+' · '+j.provider+' · '+j.profile),el('p',new Date(j.at).toLocaleString()+' · '+j.status),el('p',j.text,'bubble own'),...(j.image?[el('p','JPEG: '+j.image)]:[]),...(j.link?[el('p','Link: '+j.link)]:[]),el('p',j.reason||''));
   if(['queued','prepared'].includes(j.status))card.append(button('Cancel scheduled publication',async()=>{if(!confirm('Cancel this scheduled publication?'))return;await api('schedule-cancel',{id:j.id,confirm:true});await scheduleList()}));list.append(card);
  }
 }
 $('schedule-build').onclick=async()=>{try{await refresh();scheduleInputs();await scheduleList()}catch(e){note(e.message,true)}};
 $('schedule-refresh').onclick=()=>scheduleList().catch(e=>note(e.message,true));
 $('schedule-create-review').onclick=async()=>{
  try{const ver=schedulingVersion,selected=scheduleRows.filter(r=>r.enable.checked);
   if(!selected.length)throw Error('Select at least one account.');
   if(selected.some(r=>!r.provenance.value||!r.date.value))throw Error('Choose provenance and scheduled time for each target.');
   const targets=selected.map(r=>({id:r.a.id,text:r.caption.value,at:new Date(r.date.value).getTime(),image:r.asset.value,link:isFb(r.a)?r.link.value:'',rightsConfirmed:r.rights.checked,aiGenerated:r.provenance.value==='ai'}));
   const result=await api('schedule-review',{targets});if(ver!==schedulingVersion)return;
   const review=$('schedule-review');review.replaceChildren();
   for(const j of result.jobs){const card=el('article',null,'review');card.append(el('h3',j.username+' · '+j.provider+' · '+j.profile),el('p','Public publication scheduled for '+new Date(j.at).toLocaleString()),el('p',j.text,'bubble own'),...(j.image?[el('p','Exact verified JPEG: '+j.image)]:[]),...(j.link?[el('p','Link: '+j.link)]:[]),el('p',j.aiGenerated?'AI disclosure included.':'Original content declared.'));
    card.append(button('Approve this scheduled publication',async()=>{if(ver!==schedulingVersion||!card.isConnected||!confirm('Authorize this exact post to publish publicly at the reviewed time?'))return;const saved=await api('schedule-approve',{ticket:j.ticket,confirm:true});card.replaceChildren(el('p','Recorded: '+saved.status));await scheduleList()},'primary'));review.append(card);
   }
  }catch(e){note(e.message,true)}
 };
 $('refresh-webhooks').onclick=()=>refresh().catch(e=>note(e.message,true));
 for(const p of ['instagram','facebook'])$(p+'-webhook-setup').onsubmit=async e=>{
  e.preventDefault();if(!confirm('Generate a new webhook verify token? Existing verification will be reset.'))return;
  const f=new FormData(e.target);try{const x=await api('webhook-configure',{provider:p,confirm:true,...(p==='instagram'?{signingSecret:f.get('signingSecret'),useSavedMetaSecret:f.get('useSavedMetaSecret')==='yes'}:{})});e.target.reset();await refresh();const box=$(p+'-webhook-token');box.replaceChildren(el('p','Copy this token now. It is not stored in plaintext.'),el('code',x.token),button('Copy verify token',async()=>{await navigator.clipboard.writeText(x.token);note('Verify token copied.')}));}catch(e){note(e.message,true)}
 };
 $('setup').onsubmit=async e=>{e.preventDefault();if(!confirm('Save this Instagram app configuration?'))return;const f=new FormData(e.target);
  try{await api('configure',{appId:f.get('appId'),secret:f.get('secret'),confirm:true});e.target.reset();await refresh();note('Instagram app configured. Connect an owned professional account.')}catch(e){note(e.message,true)}
 };
 $('connect').onclick=async()=>{try{location.assign((await api('connect',{profile:$('profile').value})).url)}catch(e){note(e.message,true)}};
 $('facebook-setup').onsubmit=async e=>{e.preventDefault();if(!confirm('Save this Facebook app configuration?'))return;const f=new FormData(e.target);
  try{await api('configure',{provider:'facebook',appId:f.get('appId'),secret:f.get('secret'),configId:f.get('configId'),confirm:true});e.target.reset();await refresh();note('Facebook app configured. Connect a managed Page.')}catch(e){note(e.message,true)}
 };
 $('facebook-config-only').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if(!confirm('Update only the Facebook Login configuration ID? Existing Pages and verified webhook remain connected. Reconnect each Page afterwards to grant the new permissions.'))return;
  try{await api('update-facebook-config-id',{configId:String(f.get('configId')||'').trim(),expectedConfigId:state.facebookConfigId||'',confirm:true});e.target.reset();await refresh();note('Facebook configuration updated without changing app credentials or webhook. Reconnect each Page with the new permissions.')}catch(e){note(e.message,true)}
 };
 $('verify-facebook-app').onclick=async()=>{try{await api('verify-facebook-app');note('Facebook verified the saved app ID and secret.')}catch(e){note(e.message,true)}};
 $('connect-facebook').onclick=async()=>{try{location.assign((await api('connect',{provider:'facebook',profile:$('profile').value})).url)}catch(e){note(e.message,true)}};
 $('more').onclick=()=> (mode==='posts'?loadPosts(true):load(true)).catch(e=>note(e.message,true));
 $('reload').onclick=()=>{if(mode!=='compose')(mode==='posts'?loadPosts(false):load(false)).catch(e=>note(e.message,true))};
 const desk=deskClient(api,refresh);
 refresh().then(()=>{desk.start(state,$('profile').value);scheduleStamp=JSON.stringify(state.accounts.filter(a=>a.capabilities?.publish&&a.expires>Date.now()).map(a=>[a.id,a.username,a.profile]));scheduleInputs();scheduleList().catch(()=>{});setInterval(autoStatus,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)autoStatus()});const params=new URL(location.href).searchParams,result=params.get('connection'),stage=params.get('stage');const stageHint={'code-exchange':'Facebook declined the authorization-code exchange. Check app secret and callback.','long-token':'Facebook declined the long-lived token exchange.','permissions':'Facebook did not return all required Page Messaging permissions.','pages':'Facebook could not return a managed Page with the Messaging task.'}[stage];if(result==='pending-facebook'&&state.facebookPending){$('profile').value=state.facebookPending.profile;$('profile').dispatchEvent(new Event('change'));note('Facebook authorized your account. Select the exact Page to connect.')}else if(result)note(result==='linked'?'Instagram professional account connected. Choose the profile and open its inbox.':(stageHint||'Connection was not confirmed. Check the registered redirect URI, app role, account type and permissions.')+(/^\d{1,6}$/.test(params.get('meta_code')||'')?' Meta error '+params.get('meta_code')+'.':''),result!=='linked')}).catch(e=>note(e.message,true));
}
export function socialScreen(exp){
 const nonce=randomBytes(18).toString('base64'),csp="default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'";
 const css="*{box-sizing:border-box}body{margin:0;background:#f6f2f7;color:#251c29;font:15px/1.6 system-ui,sans-serif}main{max-width:1200px;margin:auto;padding:20px 16px 72px}header{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#32172e;color:#fff;padding:14px 20px;border-radius:18px}header a{color:#fff}h1,h2,h3,p{margin:0}h1{font-size:clamp(26px,5vw,44px);letter-spacing:-.04em}h2{font-size:21px}a{color:#a00056;overflow-wrap:anywhere}small,.muted{font-size:13px;color:#756277}button,input,textarea,select{font:inherit;padding:10px 12px;min-height:44px;border:1px solid #e0d5e2;background:#fff;border-radius:12px;min-width:0;color:inherit}button{cursor:pointer;font-weight:650}button:disabled{opacity:.6}.primary{background:#b40060;color:#fff;border:none}input,select,textarea{width:100%}textarea{resize:vertical}.panel{background:#fff;border:1px solid #eee3ee;border-radius:18px;padding:18px;margin-top:14px;display:grid;gap:12px;min-width:0;overflow-wrap:anywhere}.split{display:grid;grid-template-columns:minmax(260px,.8fr) minmax(0,1.2fr);gap:15px}.account{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#faf4f8;padding:12px;border-radius:12px}.account div{margin-right:auto}.account small{display:block}.thread{text-align:left;width:100%;margin-bottom:6px}.messages,#conversations{max-height:48vh;overflow:auto;overscroll-behavior:contain}.messages{display:grid;gap:8px}.bubble{white-space:pre-wrap;padding:10px 13px;border-radius:15px;background:#f5edf6}.own{background:#fce6f0}.review{display:grid;gap:10px}.review:empty{display:none}.bad{color:#992e1e}#notice{padding:8px 2px;font-weight:600}#notice:empty{display:none}details summary{cursor:pointer;font-weight:700}form,label{display:grid;gap:8px}.providers{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}.provider{padding:12px;border:1px solid #eee3ee;border-radius:12px}.provider a{display:block}.connection-overview .kicker{color:#9e145d}.connection-overview{padding:20px;box-shadow:0 12px 35px #32172e09}.connection-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:10px}.connection-card{display:grid;gap:8px;align-content:start;border:1px solid #eadde8;background:#fff;border-radius:14px;padding:14px;min-width:0}.connection-card h3{font-size:15px;letter-spacing:-.015em}.connection-card p{font-size:13px;color:#70616e}.status-detail{display:grid;gap:6px;border-top:1px solid #f0e7ef;padding-top:8px}.capability-row{display:flex;flex-wrap:wrap;gap:4px}.status-pill{display:inline-flex;align-items:center;gap:6px;justify-self:start;font-size:12px;font-weight:680;padding:4px 8px;border-radius:99px;line-height:1.3;max-width:100%}.status-pill:before{content:'';width:7px;height:7px;flex:0 0 7px;border-radius:50%;background:currentColor}.status-pill.on{background:#e6f7ed;color:#166534}.status-pill.warn{background:#fff2d9;color:#8a4900}.status-pill.off{background:#f6e7e8;color:#99292f}.kicker{color:#f0b5d1;text-transform:uppercase;font-size:11px;letter-spacing:.13em}:focus-visible{outline:3px solid #dc197e;outline-offset:2px}[hidden]{display:none!important}@media(max-width:760px){main{padding:12px}.split{grid-template-columns:1fr}header{flex-wrap:wrap;padding:14px}.panel{padding:14px}.messages,#conversations{max-height:42vh}}";
 const compactCss='body{background:#f4f4f4;color:#151515}main{gap:10px}main>header{background:#151515;padding:12px 18px}header h1{font-size:clamp(22px,4vw,32px)}header p{font-size:13px}#notice:empty{display:none}#active-profile{display:flex;align-items:center;gap:12px;padding:10px 14px}#active-profile h2{font-size:14px;white-space:nowrap}#active-profile select{min-width:0;flex:1}#active-profile{flex-wrap:wrap}#active-platform-status{width:100%;font-size:12px}#active-platform-status p{margin:0}#recent-activity,#conversation-desk{padding:12px 16px}#recent-activity h2,#conversation-desk h2{font-size:18px;margin:0}#recent-activity{display:grid;gap:4px}#recent-activity #log{max-height:100px!important}#recent-activity .activity-entry{padding:6px;font-size:13px}#desk-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:4px}#desk-status,#desk-alerts,#desk-count,#desk-layout{grid-column:1/-1}#desk-status,#desk-alerts,#desk-count{font-size:12px;margin:0}#desk-controls>label{margin:0}#desk-controls>label:nth-of-type(2){grid-column:1/-1}#conversation-desk>p{font-size:13px;margin:4px 0}#desk-thread p{margin:2px 0}#desk-thread h3{margin:0}#desk-thread-count,#desk-last-reply{font-size:12px}#desk-search,#desk-message-search{min-height:36px}#desk-thread .bubble{padding:8px}#desk-controls textarea{min-height:68px}main>details.panel{padding:10px 16px} #recent-activity #log{display:grid;gap:6px;max-height:185px;overflow:auto}.activity-entry{display:grid;gap:2px;padding:9px;border:1px solid #eadde8;border-radius:10px;overflow-wrap:anywhere}.activity-entry p{margin:0;white-space:pre-wrap}.activity-entry small{color:#625862}.desk-layout{grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:12px}.desk-contact{min-height:44px;width:100%}.desk-contact[aria-pressed=true]{border-color:#ad1264;background:#fce8f3;color:#731044}#desk-back{display:none}#desk-list{max-height:55vh!important}#desk-messages{max-height:43vh!important}#desk-composer textarea{width:100%;min-height:72px}#desk-composer{display:grid;gap:6px}#desk-thread{min-width:0}#desk-thread p{white-space:pre-wrap}#desk-last-reply{max-height:5em;overflow:auto}#desk-attempts{max-height:25vh;overflow:auto}#desk-refresh,#desk-account,#desk-history,#desk-more,#desk-back{min-height:44px}@media(max-width:760px){.desk-layout{grid-template-columns:minmax(0,1fr)}#desk-back{display:block}#desk-layout[data-view=thread] #desk-list-pane{display:none}#desk-layout[data-view=list] #desk-thread{display:none}#desk-messages{max-height:38vh!important}#recent-activity #log{max-height:130px}}'; 
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Social Operator · Urban Gang Tour</title><style>'+css+compactCss+'</style></head><body><main><header><div><div class="kicker">Control Room / Owner only</div><h1>Social Operator</h1><p>Separate personal and business conversations. Every reply or post requires approval.</p></div><div><a href="/admin/social/shout-outs">On-air Shout-outs</a> · <a href="/admin">Back to Control Room</a></div></header><p role="status" id="notice"></p><section class="panel" id="active-profile"><h2>Active profile</h2><select id="profile" aria-label="Select personal or business profile"><option value="ugt">Urban Gang Tour · Business</option><option value="personal">Eugine Micah · Personal creator</option></select><div id="active-platform-status"><p id="connection-total" role="status">Checking account connections…</p><p id="connection-check" class="muted">Waiting for saved provider status.</p></div></section><section class="panel" id="recent-activity"><h2>Recent operator activity</h2><p id="activity-status" role="status">Checking retained activity…</p><div id="log"></div></section>'+conversationDeskMarkup+'<details class="panel"><summary>Connected profile actions and setup</summary><div id="accounts"></div><button id="connect" class="primary" hidden>Connect Instagram professional account</button><button id="connect-facebook" class="primary" hidden>Connect Facebook Page</button><div id="facebook-pages" class="panel" hidden></div><details><summary>Instagram app setup</summary><p id="setup-status"></p><p>In <a href="https://developers.facebook.com/apps/">Meta for Developers</a>, create or select a Business app, add Instagram API with Instagram Login, and register this exact OAuth redirect URL:</p><code>https://urbangangtour.co.ke/admin/social/callback/instagram</code><p>Use the Instagram App ID and App Secret from the Instagram product, not a password. Request instagram_business_basic, instagram_business_manage_messages, instagram_business_manage_comments and instagram_business_content_publish. Meta app access and review may be required.</p><form id="setup"><label>Instagram App ID<input name="appId" required inputmode="numeric" autocomplete="off"></label><label>Instagram App Secret<input name="secret" type="password" required autocomplete="new-password"></label><button class="primary">Save encrypted app setup</button></form></details><details><summary>Facebook Page app setup</summary><p id="facebook-setup-status"></p><p>In Meta for Developers, enable the Page messaging use case and Facebook Login for Business. In Valid OAuth Redirect URIs add:</p><code>https://urbangangtour.co.ke/admin/social/callback/facebook</code><p>Enable web OAuth, HTTPS and strict redirects. Grant pages_show_list, pages_messaging, pages_manage_metadata, pages_read_engagement, pages_read_user_content, pages_manage_engagement and pages_manage_posts. Optionally use a Business Login configuration ID with a User access token, Pages and all listed scopes. Meta App Review and verification may be required.</p><form id="facebook-setup"><label>Facebook App ID<input name="appId" required inputmode="numeric" autocomplete="off"></label><label>Facebook App Secret<input name="secret" type="password" required autocomplete="new-password"></label><label>Business Login configuration ID (optional)<input name="configId" inputmode="numeric" autocomplete="off"></label><button class="primary">Save Facebook app setup</button></form><form id="facebook-config-only" hidden><p>Current configuration ID: <span id="facebook-config-current">None</span></p><label>New Business Login configuration ID<input name="configId" required inputmode="numeric" pattern="[0-9]{5,40}" autocomplete="off"></label><p>Updates only the ID. Saved credentials, existing Page connections and verified webhook are preserved.</p><button class="primary" type="submit">Update configuration ID only</button></form><button id="verify-facebook-app" hidden>Verify saved Facebook app</button></details></details><details class="panel connection-overview"><summary>Account health and provider setup</summary><div><span class="kicker">Account health</span><h2>Connected platforms</h2></div><div id="connection-grid" class="connection-grid"></div></details><div class="split" id="content-workspace" hidden><section class="panel"><h2 id="inbox-title">Inbox</h2><button id="reload">Refresh inbox now</button><div id="conversations"><p>Connect an Instagram professional account or Facebook Page to browse customer messages.</p></div><button id="more" hidden>Load older conversations</button></section><section class="panel" id="reader"><h2>Select a conversation</h2><p>Messages stay at the provider until opened. The 24-hour standard reply window is enforced.</p></section></div><details class="panel"><summary>Meta webhook alerts</summary><p>Receive verified incoming activity continuously when Meta delivers it. Alerts are retained for up to seven days and contain no message text. No automatic replies.</p><details><summary>Instagram callback setup</summary><p id="instagram-webhook-status"></p><p><code>https://urbangangtour.co.ke/api/social/webhook/instagram</code></p><p>Paste the Meta App Secret from Basic app settings, not the Instagram OAuth secret. Generate a verify token, enter it with the callback URL in Meta, and select messages and comments.</p><form id="instagram-webhook-setup"><label>Meta App Secret<input name="signingSecret" type="password" autocomplete="off"></label><button type="submit">Generate Instagram verify token</button><label><input id="reuse-meta-secret" type="checkbox" name="useSavedMetaSecret" value="yes"> Reuse the saved Facebook App Secret (same Meta app)</label></form><div id="instagram-webhook-token" style="overflow-wrap:anywhere"></div></details><details><summary>Facebook callback setup</summary><p id="facebook-webhook-status"></p><p><code>https://urbangangtour.co.ke/api/social/webhook/facebook</code></p><p>Uses your encrypted Facebook App Secret. Generate the verify token, enter it with callback URL in Meta and select messages and feed.</p><form id="facebook-webhook-setup"><button type="submit">Generate Facebook verify token</button></form><div id="facebook-webhook-token" style="overflow-wrap:anywhere"></div></details><button id="refresh-webhooks" type="button">Refresh alerts now</button><div id="webhook-alerts"></div></details><details class="panel"><summary>Content scheduling</summary><p>One draft, explicit approval per target. Facebook Pages: text, link or single JPEG. Instagram professional: single JPEG. Times use your current device timezone; review the displayed time before approving. Publishing may occur a few minutes later. No automatic retry after uncertain outcomes. AI-generated or materially edited content must be disclosed in the caption.</p><button id="schedule-build" type="button">Reload publishing accounts</button><div id="schedule-targets"></div><button id="schedule-create-review" type="button">Review target publications</button><div id="schedule-review"></div><h3>Scheduled queue</h3><button id="schedule-refresh" type="button">Refresh queue now</button><div id="schedule-list"></div><p>TikTok, X, YouTube and WhatsApp publication scheduling is unavailable here.</p></details><section class="panel"><details><summary>Platform limits and setup links</summary><div class="providers"><div class="provider"><b>Facebook personal profile</b><p>Only managed Facebook Pages are supported; consumer Facebook Messenger inboxes are not supported.</p><a href="https://business.facebook.com/latest/inbox">Open Meta Business Suite</a></div><div class="provider"><b>Instagram personal consumer</b><p>Only Creator or Business accounts support this API.</p><a href="https://www.instagram.com/direct/inbox/">Open Instagram inbox</a></div><div class="provider"><b>TikTok</b><p>Not connected. Business Messaging API approval is separate from the organic comments API.</p><a href="https://www.tiktok.com/messages">Open TikTok messages</a></div><div class="provider"><b>X</b><p>Not connected. Pay-per-use API and X Chat encryption apply. No charges enabled here.</p><a href="https://x.com/messages">Open X messages</a></div><div class="provider"><b>YouTube</b><p>Not connected. Public comments only; no private DM inbox.</p><a href="https://studio.youtube.com/">Open YouTube Studio</a></div></div></details></section></main><script nonce="'+nonce+'">('+socialClient.toString()+')('+Number(exp)+','+conversationDeskClient.toString()+')</script></body></html>',{headers:{...socialHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp}});
}
