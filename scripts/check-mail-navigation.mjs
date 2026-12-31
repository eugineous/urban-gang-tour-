import assert from 'node:assert/strict';
import {mailLink} from '../mail/gateway.mjs';
function test(owner){const inserted=[],nav={querySelector(selector){if(selector==='a[href="/admin/trivia"]')return owner?{after(l){inserted.push(l)}}:null;if(selector==='a[href="/admin/mail"]')return inserted.find(x=>x.href==='/admin/mail')||null}};const document={querySelector:()=>nav,createElement:()=>({setAttribute(){}})};new Function('document',mailLink+'\nmailShortcut();')(document);return inserted}
const owner=test(true);assert.equal(owner.length,1);assert.equal(owner[0].href,'/admin/mail');assert(owner[0].textContent.includes('Mail Studio'));assert.equal(test(false).length,0);console.log('Owner-only Control Room menu link verified; no duplicate.');
