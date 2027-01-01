// Patch only the exact service worker inside a copy of the retained bundle.
import {readFile,writeFile,rename} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const [base,out]=process.argv.slice(2);
assert(base && out && resolve(base)!==resolve(out));
const file='installed-app-assets.mjs';
const original=await readFile(join(base,file),'utf8');
const target=join(out,file);
assert.equal(await readFile(target,'utf8')===original,true,'Destination changed');
const old=JSON.stringify(execFileSync('git',['show','4a1b9a20:public/sw.js'],{encoding:'utf8'}));
const replacement=JSON.stringify(await readFile('public/sw.js','utf8'));
const parts=original.split(old);
assert.equal(parts.length,2);
assert(parts[0].endsWith('"/sw.js":'));
assert.notEqual(old,replacement);
const temp=target+'.new';
await writeFile(temp,parts.join(replacement),{flag:'wx'});
await rename(temp,target);
