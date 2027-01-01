import assert from 'node:assert/strict';
import {mailLink} from '../mail/gateway.mjs';
function run(ownerMarker){
 const inserted=[],nav={querySelector(selector){
  if(selector==='a[data-ugt-owner-shortcut="true"],a[href="/admin/trivia"]')return ownerMarker?{after(l){inserted.push(l)}}:null;
  if(selector==='a[href="/admin/mail"]')return inserted.find(x=>x.href==='/admin/mail')||null;
 }};
 const document={querySelector:()=>nav,createElement:()=>({setAttribute(){}})};
 new Function('document',mailLink+'\nmailShortcut();')(document);return inserted
}
for(const marker of ['explicit owner-only navigation','retained hidden owner-only navigation']){
 const owner=run(marker);assert.equal(owner.length,1);assert.equal(owner[0].href,'/admin/mail');assert(owner[0].textContent.includes('Mail Studio'));
}
assert.equal(run(null).length,0);
console.log('Owner-only Control Room menu link verified; no duplicate.');
