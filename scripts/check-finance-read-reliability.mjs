import { readFileSync } from 'node:fs';
import test from 'node:test'; import assert from 'node:assert/strict';
const root=process.env.BASELINE==='1'?'base':'.';
const read=n=>readFileSync(root+'/app/admin/ops/'+n+'.tsx','utf8');
test('Invoices gates records, KPIs and writes until verified list',()=>{const s=read('Invoices');assert.match(s,/verified\.ready \? fmtKES\(outstanding\)/);assert.match(s,/verified\.ready && shown\.map/);assert.match(s,/if \(!verified\.ready/);assert.match(s,/verified\.ready && !shown\.length/);});
test('Event operations gates empty claims, readiness and edits',()=>{const s=read('EventOperations');assert.match(s,/verified\.ready && visible\.map/);assert.match(s,/verified\.ready && !visible\.length/);assert.match(s,/if \(!verified\.ready/);});
test('Budgeter rejects incomplete profit and superseded responses',()=>{const s=read('Budgeter');assert.match(s,/associatedEvent === eventId/);assert.match(s,/request !== requestRef\.current/);assert.match(s,/b\.expectedIncome != null && r\.tbdCount === 0/);assert.match(s,/disabled=\{busy \|\| !canSave\}/);});
