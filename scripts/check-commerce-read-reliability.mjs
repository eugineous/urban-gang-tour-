import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=name=>fs.readFileSync(new URL('../app/admin/ops/'+name+'.tsx',import.meta.url),'utf8');
test('MerchDesk requires verified full schema, retains and labels previous reads, blocks all mutations',()=>{
 const s=read('MerchDesk');
 assert.match(s,/Array\.isArray\(data\[key\]\)/);
 assert.match(s,/if \(!hasSnapshot\)/);
 assert.match(s,/Last verified merchandise data is stale/);
 assert.match(s,/busy=\{busy \|\| readState !== "ready"\}/);
 for(const name of ['saveSupplier','saveQuote','saveVariant','savePurchaseOrder','saveStock','saveFulfillment'])assert.match(s,new RegExp('const '+name+' = async \\(\\) => \\{\\s*if \\(readState !== "ready"'));
 for(const action of ['merchPurchaseOrder.cancel','merchQuote.delete'])assert.match(s,new RegExp('readState !== "ready"[\\s\\S]{0,350}'+action.replace('.','\\.')));
});
test('Marketplace protects independent reads, no guessed commission, preserves draft, labels unavailable views',()=>{
 const s=read('Marketplace');
 assert.match(s,/useState<number \| null>\(null\)/);
 assert.match(s,/commissionDirty\.current/);
 assert.match(s,/Array\.isArray\(data\.rows\)/);
 assert.match(s,/Last verified values are stale/);
 assert.match(s,/readState\.commission !== 'ready'/);
 for(const k of ['organizers','events','orders','commission'])assert.match(s,new RegExp('readState\\.'+k));
 for(const action of ['approveOrganizer','rejectOrganizer','suspendOrganizer','reinstateOrganizer','approveEvent','rejectEvent','cancelEvent'])assert.match(s,new RegExp('const '+action+' = async[^\\n]+\\n +if \\(readState\\.'));
});
test('Reviews never reports clean queue from failed load; row and bulk mutations require fresh moderation read',()=>{
 const s=read('Reviews');
 assert.match(s,/Array\.isArray\(data\.rows\)/);
 assert.match(s,/Last verified reviews are stale/);
 assert.match(s,/disabled=\{busy \|\| readState !== 'ready'/);
 assert.match(s,/const act = async[^\n]+\n +if \(readState !== 'ready'/);
 assert.match(s,/const bulkApprove = async[^\n]+\n +if \(readState !== 'ready'/);
 assert.match(s,/hasSnapshot \?/);
});
