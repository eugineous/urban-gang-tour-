import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const source=readFileSync(new URL('../app/partnerships/page.tsx',import.meta.url),'utf8');
test('brand promotion opens a real booking enquiry rather than the retired advertising redirect',()=>{
 const card=source.match(/\['Brand promotion','[^']*','([^']+)'\]/);
 assert.ok(card,'Brand promotion card missing');
 const link=new URL(card[1],'https://urbangangtour.co.ke');
 assert.equal(link.pathname,'/book');
 assert.equal(link.searchParams.get('type'),'partnership');
 assert.equal(link.searchParams.get('role'),'brand');
 assert.equal(link.hash,'#booking-enquiry');
 assert.doesNotMatch(source,/['"]\/advertise['"]/);
});
