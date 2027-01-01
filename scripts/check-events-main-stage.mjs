import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {withEventsRenderer,EVENTS_RELEASE,EVENTS_PREFIX} from '../events-renderer-routing.mjs';
const origin='https://urbangangtour.co.ke',path=resolve('.events-stage-check.mjs'),source=await readFile('events-renderer-routing.mjs','utf8');
assert.equal(source.split('export const EVENTS_ENABLED=true;').length-1,1);
const staged=source.replace('export const EVENTS_ENABLED=true;','export const EVENTS_ENABLED=false;');
await writeFile(path,staged,{flag:'wx'});
try{
 const {withEventsRenderer:stage}=await import(pathToFileURL(path));
 const retained={fetch:async()=>new Response('old-document')};
 const requests=[];
 const service={fetch:async req=>{requests.push(req.url);return req.url.includes('/_next/static/')?new Response('pinned bytes',{headers:{'content-type':'text/javascript'}}):new Response('<html>new-document</html>',{headers:{'content-type':'text/html','x-ugt-events-renderer':EVENTS_RELEASE}})}};
 const env={EVENTS_RENDERER:service};
 const fetch=(wrapper,url)=>wrapper.fetch(new Request(origin+url),env,{});
 for(const wrapper of [stage(retained),withEventsRenderer(retained),stage(retained)]){
  const result=await fetch(wrapper,'/events');
  assert.equal(await (await fetch(wrapper,EVENTS_PREFIX+'/_next/static/file.js')).text(),'pinned bytes');
  assert.equal(await (await fetch(wrapper,'/events?event=old')).text(),'old-document');
  assert.equal(await (await fetch(wrapper,'/_next/static/old.js')).text(),'old-document');
  assert.equal(await (await fetch(wrapper,'/play')).text(),'old-document');
  console.log('document',await result.text(),'pinned asset retained');
 }
 assert.equal(await (await fetch(stage(retained),'/events')).text(),'old-document');
 assert.equal(await (await fetch(withEventsRenderer(retained),'/events')).text(),'<html>new-document</html>');
 assert.equal(await (await fetch(stage(retained),'/events')).text(),'old-document');
}finally{await unlink(path)}

