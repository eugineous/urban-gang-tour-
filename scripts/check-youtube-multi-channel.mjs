import assert from 'node:assert/strict';
import {mac,seal,unseal} from '../control-approval.mjs';
import {youtubeAction,youtubeAlarm,clientId} from '../youtube/service.mjs';
const ids=['a','b','c','d','e'].map(x=>'UC'+x.repeat(22)),[legacy,first,second,third,other]=ids;
const read='https://www.googleapis.com/auth/youtube.readonly',comments='https://www.googleapis.com/auth/youtube.force-ssl',upload='https://www.googleapis.com/auth/youtube.upload',secret='fixture-multi-private-1234';
const scope=[read,comments,upload].join(' '),env={SESSION_SECRET:'fixture-key',CONTROL_ROOM_APPROVER:'owner@example.test',GOOGLE_OAUTH_CLIENT_ID:clientId,GOOGLE_OAUTH_CLIENT_SECRET:secret};
class Storage{map=new Map;alarm=null;async get(k){return this.map.get(k)}async put(k,v){this.map.set(k,v)}async delete(k){this.map.delete(k)}async list({prefix=''}={}){return new Map([...this.map].filter(([k])=>k.startsWith(prefix)))}async getAlarm(){return this.alarm}async setAlarm(x){this.alarm=x}async transaction(fn){return fn(this)}}
const s=new Storage,key=mac(env.SESSION_SECRET,'youtube-control:v1'),act=d=>youtubeAction(s,env,{session:'fixture-owner',...d}),row=id=>({id,snippet:{title:'Channel '+id.slice(-1),customUrl:'@'+id.slice(-1)}}),now=Date.now();
const channel={id:legacy,title:'Legacy Channel',handle:'@legacy'};
const old={profile:'ugt',channel,scopes:[read,comments],access:'fixture-access-legacy-123',refresh:'fixture-refresh-legacy-123',accessUntil:now+3600000,clientProof:mac(key,'youtube-client:'+secret),linkedAt:now-1000,checkedAt:now-1000,unambiguous:true};
await s.put('account:ugt',{data:seal(key,old)});
let authRows=[first,second],grant=0,commentRequests=[],tokenRequests=0,refreshRequests=0;const byAccess=new Map([[old.access,[legacy]]]),byRefresh=new Map([[old.refresh,[legacy]]]);let clock=now;Date.now=()=>clock;
globalThis.fetch=async(url,opts)=>{const u=new URL(url);assert.equal(opts.redirect,'manual');
 if(u.hostname==='oauth2.googleapis.com'){tokenRequests++;const b=new URLSearchParams(opts.body),oldToken=b.get('refresh_token');let owned=[...authRows];if(b.get('grant_type')==='refresh_token'){refreshRequests++;owned=byRefresh.get(oldToken);assert(owned);byRefresh.delete(oldToken)}const access='fixture-access-new-'+(++grant)+'-123',refresh='fixture-refresh-new-'+grant+'-123';byAccess.set(access,owned);byRefresh.set(refresh,owned);return Response.json({access_token:access,refresh_token:refresh,expires_in:3600,scope})}
 const owned=byAccess.get(opts.headers.Authorization.slice(7));assert(owned,'Unrecognized credential');if(u.pathname.endsWith('/channels')){const page=u.searchParams.get('pageToken');if(owned.length>1&&!page)return Response.json({items:[row(owned[0])],nextPageToken:'page-two'});return Response.json({items:(page?owned.slice(1):owned).map(row)})}
 if(u.pathname.endsWith('/commentThreads')){const id=u.searchParams.get('allThreadsRelatedToChannelId');assert(owned.includes(id));commentRequests.push(id);return Response.json({items:[{snippet:{channelId:id,videoId:'video',topLevelComment:{id:'comment',snippet:{textOriginal:'Hello '+id}}}},{snippet:{channelId:other,videoId:'not-ours'}}]})}
 throw Error('Unexpected request');
};
async function consent(profile){const url=new URL((await act({action:'connect',profile,plannedWriteConsent:true})).url);await act({action:'callback',state:url.searchParams.get('state'),code:'4/fixture'});}
const before=await act({action:'state'});assert.deepEqual(before.accounts.map(a=>a.channel.id),[legacy]);assert(!JSON.stringify(before).includes(old.refresh));
await consent('ugt');
await assert.rejects(act({action:'select',channelIds:[first,other],confirm:true}),/returned|authorized/i);
await act({action:'select',channelIds:[first,second],confirm:true});
const state=await act({action:'state'});assert.equal(state.accounts.length,3);assert.deepEqual(new Set(state.accounts.map(a=>a.channel.id)),new Set([legacy,first,second]));assert(!JSON.stringify(state).includes('fixture-refresh'));
assert.equal((await act({action:'diagnostic',profile:'ugt',channelId:legacy})).account.channel.id,legacy);
assert.equal((await act({action:'comments',profile:'ugt',channelId:second})).channel.id,second);assert.deepEqual(commentRequests,[second]);
clock+=3601*1000;const beforeRefresh=refreshRequests;assert.equal((await act({action:'diagnostic',profile:'ugt',channelId:first})).account.channel.id,first);assert.equal((await act({action:'diagnostic',profile:'ugt',channelId:second})).account.channel.id,second);assert.equal(refreshRequests,beforeRefresh+1,'A shared rotating refresh grant must update every selected channel.');
await assert.rejects(act({action:'comments',profile:'ugt'}),/channel/i);
await assert.rejects(act({action:'diagnostic',profile:'personal',channelId:first}),/channel/i);
authRows=[third];await consent('ugt');await act({action:'select',channelIds:[third],confirm:true});
assert.equal((await act({action:'state'})).accounts.length,4);
authRows=[first];await consent('personal');await assert.rejects(act({action:'select',channelIds:[first],confirm:true}),/other profile/i);
await act({action:'disconnect',profile:'ugt',channelId:second,confirm:true});
assert.deepEqual(new Set((await act({action:'state'})).accounts.map(a=>a.channel.id)),new Set([legacy,first,third]));
assert.equal((await act({action:'diagnostic',profile:'ugt',channelId:first})).account.channel.id,first);
await assert.rejects(act({action:'publish',profile:'ugt',channelId:first}),/Unsupported/);
console.log('PASS: migration retained legacy channel, pagination, bulk selection, shared refresh rotation, repeated consent, no cross-profile access, exact channel actions, selective disconnect, no writes.');
