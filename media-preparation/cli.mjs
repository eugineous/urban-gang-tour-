// Local runner. Invoke with explicit job file, input directory, new output directory.
// No network request or upload; never overwrite originals or prior runs.
import {readFile,writeFile,mkdir,realpath,lstat} from 'node:fs/promises';
import {resolve,dirname,join,sep} from 'node:path';
import {validateJob} from './plan.mjs';
import {prepareBatch} from './node-runner.mjs';
const [jobPath,inputDir,outputDir]=process.argv.slice(2);
if(!jobPath||!inputDir||!outputDir)throw Error('Usage: node media-preparation/cli.mjs job.json input-dir new-output-dir');
const spec=validateJob(JSON.parse(await readFile(jobPath,'utf8'))),base=await realpath(inputDir),inputs=new Map();let total=0;
for(const f of spec.files){
 const p=resolve(base,f.name),stat=await lstat(p);
 if(!stat.isFile()||stat.isSymbolicLink()||!(await realpath(p)).startsWith(base+sep)||stat.size>12*1024*1024)throw Error('Invalid image file: '+f.name);
 total+=stat.size;if(total>80*1024*1024)throw Error("Input batch exceeds 80 MiB.");inputs.set(f.name,await readFile(p));
}
const output=resolve(outputDir);
await mkdir(output,{mode:0o700}); // fail if already exists, never overwrite
const {manifest,assets}=await prepareBatch(spec,inputs,{onProgress:p=>console.log(p.file+' · '+p.preset)});
for(const [name,bytes]of assets){const p=join(output,name);await mkdir(dirname(p),{recursive:true,mode:0o700});await writeFile(p,bytes,{flag:'wx',mode:0o600})}
await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify({ready:manifest.files.filter(f=>f.status==='ready-for-review').length,held:manifest.files.filter(f=>f.status==='held').length,total:manifest.files.length}));
