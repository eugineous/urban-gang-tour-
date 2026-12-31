import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {youtubeAction,youtubeAlarm,clientId,callback} from '../youtube/service.mjs';
import {handleYouTube,youtubeStorage} from '../youtube/gateway.mjs';
const read='https://www.googleapis.com/auth/youtube.readonly',comments='https://www.googleapis.com/auth/youtube.force-ssl',upload='https://www.googleapis.com/auth/youtube.upload';
const channel='UC'+'a'.repeat(22),other='UC'+'b'.repeat(22),secret='fixture-secret-private-1234',access='fixture-access-token-1234',refresh='fixture-refresh-token-1234';
const env={SESSION_SECRET:'mock-key',CONTROL_ROOM_APPROVER:'owner@example.test',GOOGLE_OAUTH_CLIENT_ID:'unrelated-gmail-client',GOOGLE_OAUTH_CLIENT_SECRET:'unrelated-gmail-secret'};
class Storage{map=new Map;alarm=null;async get(k){return this.map.get(k)}async put(k,v){this.map.set(k,v)}async delete(k){this.map.delete(k)}async list({prefix=''}={}){return new Map([...this.map].filter(([k])=>k.startsWith(prefix)))}async getAlarm(){return this.alarm}async setAlarm(x){this.alarm=x}async transaction(fn){return fn(this)}}
const s=new Storage;let tokenCalls=0,readCalls=0,expectedChallenge,scopes=read,channelRows=[{id:channel,snippet:{title:'UGT fixture',customUrl:'@ugt'}}],clock=Date.now();Date.now=()=>clock;
globalThis.fetch=async (url,opts)=>{
 assert.equal(opts.redirect,'manual');
 const u=new URL(url);if(u.hostname==='oauth2.googleapis.com'){tokenCalls++;assert.equal(u.pathname,'/token');const b=new URLSearchParams(opts.body);assert.equal(b.get('client_id'),clientId);assert.equal(b.get('client_secret'),secret);if(b.get('grant_type')==='authorization_code'){assert.equal(b.get('redirect_uri'),callback);assert.equal(createHash('sha256').update(b.get('code_verifier')).digest('base64url'),expectedChallenge)}
 else assert.equal(b.get('refresh_token'),refresh);
 return Response.json({access_token:access,refresh_token:refresh,expires_in:3600,scope:scopes});}
 assert.equal(u.hostname,'youtube.googleapis.com');assert.equal(opts.method,undefined);assert.equal(opts.headers.Authorization,'Bearer '+access);readCalls++;
 if(u.pathname.endsWith('/channels')){assert.equal(u.searchParams.get('mine'),'true');return Response.json({items:channelRows})}
 if(u.pathname.endsWith('/commentThreads')){assert.equal(u.searchParams.get('allThreadsRelatedToChannelId'),channel);assert.equal(u.searchParams.get('textFormat'),'plainText');return Response.json({items:[{id:'thread',snippet:{channelId:channel,videoId:'video1',topLevelComment:{id:'c1',snippet:{authorDisplayName:'Viewer',textOriginal:'<script>hello</script>'}},totalReplyCount:1}},{id:'ignored',snippet:{channelId:other,videoId:'video2'} }]})}
 throw Error('Unexpected external request');
};
const act=(d)=>youtubeAction(s,env,{session:'owner-session-a',...d});
assert.equal((await act({action:'state'})).configured,false);
await assert.rejects(act({action:'connect',profile:'ugt'}),/secret/);
await act({action:'configure',secret});
assert.equal((await act({action:'state'})).configured,true);assert.ok(!JSON.stringify([...s.map]).includes(secret));
let u=new URL((await act({action:'connect',profile:'ugt'})).url);
assert.equal(u.hostname,'accounts.google.com');assert.equal(u.searchParams.get('redirect_uri'),callback);assert.equal(u.searchParams.get('scope'),read);assert.equal(u.searchParams.get('access_type'),'offline');assert.equal(u.searchParams.get('code_challenge_method'),'S256');expectedChallenge=u.searchParams.get('code_challenge');
let state=u.searchParams.get('state');
await assert.rejects(act({action:'callback',state,code:'4/test',session:'wrong'}),/session/);assert.equal(tokenCalls,0);
await act({action:'callback',state,code:'4/test'});assert.equal(tokenCalls,1);
await assert.rejects(act({action:'callback',state,code:'4/test'}),/expired/);assert.equal(tokenCalls,1);
let status=await act({action:'state'});assert.equal(status.accounts.length,0);assert.equal(status.pending.channels[0].id,channel);assert.ok(!JSON.stringify(status).includes(refresh));assert.ok(!JSON.stringify([...s.map]).includes(refresh));
await assert.rejects(act({action:'select',channelId:other,confirm:true}),/not returned/);
await assert.rejects(act({action:'select',channelId:channel,confirm:false}),/Confirm/);
const selected=await act({action:'select',channelId:channel,confirm:true});assert.equal(selected.account.channel.id,channel);assert.equal(selected.account.capabilities.readComments,false);assert.equal(selected.account.capabilities.writesEnabled,false);
await assert.rejects(act({action:'comments',profile:'ugt',channelId:channel}),/scope/);
assert.equal((await act({action:'diagnostic',profile:'ugt',channelId:channel})).verified,true);
clock+=3601*1000;assert.equal((await act({action:'diagnostic',profile:'ugt',channelId:channel})).verified,true);assert.equal(tokenCalls,2);
scopes=[read,comments,upload].join(' ');u=new URL((await act({action:'connect',profile:'ugt',plannedWriteConsent:true})).url);expectedChallenge=u.searchParams.get('code_challenge');state=u.searchParams.get('state');
await act({action:'callback',state,code:'4/test2'});await act({action:'select',channelId:channel,confirm:true});const data=await act({action:'comments',profile:'ugt',channelId:channel});assert.equal(data.comments.length,1);assert.equal(data.comments[0].text,'<script>hello</script>');
status=await act({action:'state'});assert.equal(status.accounts[0].capabilities.uploadScope,true);assert.equal(status.accounts[0].capabilities.writesEnabled,false);
await assert.rejects(act({action:'publish',profile:'ugt'}),/Unsupported/);
u=new URL((await act({action:'connect',profile:'personal'})).url);expectedChallenge=u.searchParams.get('code_challenge');state=u.searchParams.get('state');await act({action:'callback',state,code:'4/test3'});await assert.rejects(act({action:'select',channelId:channel,confirm:true}),/other profile/);
clock+=301000;await youtubeAlarm(s);assert.equal((await act({action:'state'})).pending,null);
await act({action:'disconnect',profile:'ugt',channelId:channel,confirm:true});assert.equal((await act({action:'state'})).accounts.length,0);
env.UGT_RATE_LIMITER={idFromName:x=>x,get:()=>({fetch:(input,init)=>youtubeStorage(s,new Request(input,init),env)})};
const base='https://urbangangtour.co.ke',current={id:'session',email:env.CONTROL_ROOM_APPROVER,token:'fixture-owner-token'},live={fetch:async()=>Response.json({ok:true,scope:'super_admin',email:env.CONTROL_ROOM_APPROVER})};
assert.equal((await handleYouTube(new Request(base+'/admin/youtube'),null,live,env,{})).status,303);
assert.equal((await handleYouTube(new Request(base+'/admin/youtube'),{...current,email:'intruder@example.test'},live,env,{})).status,403);
assert.equal((await handleYouTube(new Request(base+'/admin/youtube'),current,live,env,{})).status,200);
assert.equal((await handleYouTube(new Request(base+'/admin/youtube/action',{method:'POST',body:'{}'}),current,live,env,{})).status,403);
assert.equal((await handleYouTube(new Request(base+'/admin/youtube/callback?error=access_denied'),current,live,env,{})).headers.get('location'),'/admin/youtube?connection=denied');
console.log('PASS: exact client, state/PKCE, scope selection, expiry/replay, pending selection, encrypted credentials, wrong channel/profile, refresh, read-only comments, no writes, owner and CSRF.');
