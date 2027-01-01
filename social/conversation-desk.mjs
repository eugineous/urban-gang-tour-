// Owner-only conversation desk. The existing Social Operator provides
// owner authorization, account access, encrypted refs and provider transport.
export const deskActions=['desk-list','desk-thread'];
export async function conversationDesk(d,h){
 const {account,access,accountGraph,reference,openRef,accountView,check,id,plain,owns,parseMessage,messageDetails,inbound,eligible,recordedDm,retainShoutouts,mac,key,dateMs=Date.parse,list=async()=>[]}=h;
 const opaque=(a,c)=>mac(key,'desk:'+a.id+':'+c);
 const view=(a,m)=>({key:mac(key,'desk-message:'+a.id+':'+m.id),name:owns(a,m.fromId)?'You':m.name,text:m.text,at:Number.isFinite(m.at)?m.at:null,own:owns(a,m.fromId)});
 if(d.action==='desk-list'){
  const a=await access(await account(d.id));
  let cursor;if(d.cursor){const r=openRef(d.cursor);check(r.kind==='desk-list'&&r.account===a.id,'Open this account again.');cursor=plain(r.value,2000)}
  const fb=a.provider==='facebook',result=await accountGraph(a,fb?encodeURIComponent(a.userId)+'/conversations':'me/conversations',{platform:fb?'MESSENGER':'instagram',fields:fb?'id,updated_time,participants{id,name}':'id,updated_time,participants{id,username}',limit:'20',...(cursor?{after:cursor}:{})});
  check(Array.isArray(result.data),'Conversation list unavailable.');
  const rows=[];for(const m of result.data.slice(0,20)){
   if(typeof m?.id!=='string')continue;const conversation=id(m.id);
   const participants=Array.isArray(m.participants?.data)?m.participants.data:[];
   const own=participants.some(p=>owns(a,p?.id));
   // Display only participant names from a conversation explicitly including this account.
   const contacts=own?participants.filter(p=>p?.id&&!owns(a,p.id)).map(p=>plain(fb?p.name:p.username,120)).filter(Boolean).slice(0,5):[];
   rows.push({key:opaque(a,conversation),contact:contacts.join(', ')||'Contact name unavailable',updated:plain(m.updated_time,100),ref:reference({kind:'desk-thread',account:a.id,conversation})});
  }
  return {account:accountView(a),rows,next:result.paging?.next&&result.paging?.cursors?.after?reference({kind:'desk-list',account:a.id,value:plain(result.paging.cursors.after,2000)}):null};
 }
 if(d.action==='desk-thread'){
  const r=openRef(d.ref);check(r.kind==='desk-thread'||r.kind==='desk-history','Open the conversation again.');
  const a=await access(await account(r.account)),fb=a.provider==='facebook',conversation=id(r.conversation);
  let raw=[],next=null,providerLimit=null;
  if(fb){
   const result=await accountGraph(a,encodeURIComponent(conversation)+'/messages',{fields:'id,created_time,from,to,message',limit:'25',...(r.kind==='desk-history'?{after:plain(r.value,2000)}:{})});
   check(Array.isArray(result.data),'Facebook did not return this history.');
   raw=result.data.slice(0,25).map(m=>parseMessage(a,m));
   if(result.paging?.next&&result.paging?.cursors?.after)next=reference({kind:'desk-history',account:a.id,conversation,value:plain(result.paging.cursors.after,2000)});
  }else{
   check(r.kind==='desk-thread','Instagram older message details are not available through this API.');
   const result=await accountGraph(a,encodeURIComponent(conversation),{fields:'messages'});
   check(Array.isArray(result.messages?.data),'Instagram did not return this history.');
   const refs=result.messages.data.filter(x=>x?.id&&Number.isFinite(dateMs(x.created_time))).sort((x,y)=>dateMs(y.created_time)-dateMs(x.created_time)).slice(0,20);
   for(const m of refs)raw.push(await messageDetails(a,String(m.id)));
   providerLimit=20;
  }
  if(retainShoutouts)await retainShoutouts(a,raw.filter(m=>inbound(a,m)&&m.toIds.length===1));
  // Never display a provider response which is not explicitly associated with this account.
  const messages=raw.filter(m=>owns(a,m.fromId)||inbound(a,m)).sort((x,y)=>y.at-x.at).map(m=>view(a,m));
  const unique=[...new Map(messages.map(m=>[m.key,m])).values()],latest=unique[0]||null,latestReply=unique.find(m=>m.own)||null;
  const attempts=(await list('dispatch:')).filter(x=>x.account===a.id&&x.conversationKey===opaque(a,conversation)&&x.kind==='message'&&typeof x.replyText==='string').sort((x,y)=>y.at-x.at).slice(0,30).map(x=>({at:x.at,status:x.status,actor:x.actor==='Dot connector'?'Dot connector':'Control Room',recipient:plain(x.recipientName,120),text:plain(x.replyText,1000),...(typeof x.providerReplyId==='string'?{providerReplyId:x.providerReplyId}:{})}));
  // Only the latest first-page message is eligible; never substitute an older
  // visible message for an unrelated/newer provider response. The same review/approve
  // endpoints still revalidate the exact inbound message before any send.
  const newest=[...raw].sort((x,y)=>(y.at||0)-(x.at||0))[0];
  const reply=r.kind==='desk-thread'&&eligible(a,newest)&&!await recordedDm(a,newest)?reference({kind:'reply',account:a.id,conversation,message:newest.id,recipient:newest.fromId,recipientName:newest.name}):null;
  return {account:accountView(a),key:opaque(a,conversation),attempts,messages:unique,next,providerLimit,latest,latestReply,reply,counts:{loaded:unique.length,incoming:unique.filter(m=>!m.own).length,outgoing:unique.filter(m=>m.own).length},scope:'loaded-page'};
 }
 throw Error('Unknown desk action');
}
