// Copy every object (uploads and private control records) out of the Cloudflare
// UGT_MEDIA KV namespace into the file layout used by lib/server/kv-store.ts.
// Read-only on Cloudflare. Run from the repo root on a machine logged in with
// `wrangler login`:
//   node deploy/oracle/export-kv.mjs <output-dir>
// Then copy <output-dir>/objects to /srv/ugt/storage/objects on the server.
import {execFile} from 'node:child_process';
import {mkdir,writeFile,readFile,stat} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {promisify} from 'node:util';

const run=promisify(execFile);
const NAMESPACE='3f75011384624e01b1da3baeed95f6b1';
const out=resolve(process.argv[2]||'kv-export');
const SEGMENT=/^[A-Za-z0-9._:-]+$/;
const wrangler=(...args)=>run(process.platform==='win32'?'npx.cmd':'npx',['--no-install','wrangler',...args],{encoding:'buffer',maxBuffer:64*1024*1024,shell:process.platform==='win32'});

function target(key){
  const parts=key.split('/');
  if(parts.some(part=>!SEGMENT.test(part)||part==='.'||part==='..'))throw Error('unsupported key '+key);
  return resolve(out,'objects',...parts.map(encodeURIComponent));
}

const {stdout}=await wrangler('kv','key','list','--namespace-id',NAMESPACE,'--remote');
const text=stdout.toString('utf8');
const keys=JSON.parse(text.slice(text.indexOf('[')));
console.log(`${keys.length} keys to export into ${out}`);

let copied=0,skipped=0;const failed=[];
for(const {name,metadata} of keys){
  const path=target(name);
  const expected=metadata?.size;
  try{
    const have=await stat(path).catch(()=>null);
    if(have&&(!Number.isSafeInteger(expected)||have.size===expected)){skipped++;continue}
    let value;
    for(let attempt=1;;attempt++){
      try{value=(await wrangler('kv','key','get',name,'--namespace-id',NAMESPACE,'--remote')).stdout;break}
      catch(error){if(attempt>=5)throw error;await new Promise(r=>setTimeout(r,2000*attempt))}
    }
    if(Number.isSafeInteger(expected)&&value.byteLength!==expected)throw Error(`size ${value.byteLength} != metadata ${expected}`);
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,value);
    if(metadata!==undefined)await writeFile(path+'.meta.json',JSON.stringify(metadata));
    copied++;
    if(copied%20===0)console.log(`  ${copied} copied`);
  }catch(error){failed.push(`${name}: ${error.message}`)}
}
console.log(`copied ${copied}, already present ${skipped}, failed ${failed.length}`);
for(const line of failed)console.log('  FAILED',line);
await writeFile(resolve(out,'export-manifest.json'),JSON.stringify({exportedAt:new Date().toISOString(),keys:keys.map(k=>k.name),failed},null,1));
process.exit(failed.length?1:0);
