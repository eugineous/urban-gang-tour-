// Read-only SSR verification for the isolated source build; never submits a payment.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const local=new URL(process.argv[2]||'http://127.0.0.1:4317');
assert(['localhost','127.0.0.1'].includes(local.hostname));
const response=await fetch(new URL('/checkout',local));
assert.equal(response.status,200);
const html=await response.text();
const legal=html.match(/<nav[^>]*aria-label="Checkout policies"[^>]*>[\s\S]*?<\/nav>/);
assert(legal,'legal links must be present in the initial HTML even while cart/payment state loads');
for(const p of ['/terms','/refund-policy','/privacy-policy'])assert(legal[0].includes('href="'+p+'"'),p);
assert.equal((legal[0].match(/rel="noopener"/g)||[]).length,3);
const assets=new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?]+)(?:\?[^"]*)?"/g)].map(m=>m[1]));
assert(assets.size>0);
const digest=x=>createHash('sha256').update(x).digest('hex');
for(const p of assets){
 const next=path.join('.next',p.slice('/_next/'.length));
 const edge=path.join('.open-next','assets',p.slice(1));
 assert.equal(digest(await readFile(next)),digest(await readFile(edge)),p);
}
console.log('PASS checkout legal links in initial SSR plus exact matching static asset bytes:',assets.size);
