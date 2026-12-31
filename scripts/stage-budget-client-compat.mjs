// Local staging only. Preserve the exact retained renderer's JS/CSS serving,
// owner-only session gate, CSP, defaultEnabled flag and module exports.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
export const BASE_ADMIN_RUNTIME_SHA='2d26d921e9d9b31b740686a5f4f398722e1de139bc8d804d08681e43d0ab5821';
export const BASE_ADMIN_VERSION='10029daf258086c8c0f9';
const hash=s=>createHash('sha256').update(s).digest('hex');
const prefix=/^var j=\{version:"([a-f0-9]{20})",js:"([A-Za-z0-9+/=]+)",css:"([A-Za-z0-9+/=]+)"\};/;
const ownerGuard='X?.version!==2||!X.token||!t||X.email!==t';
const rendererGuard='defaultEnabled:!0';
function decode(value){
 if(typeof value!=='string'||!value.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('invalid encoded admin payload');
 const compressed=Buffer.from(value,'base64');
 if(compressed.toString('base64')!==value)throw Error('noncanonical admin payload');
 return gunzipSync(compressed,{maxOutputLength:16*1024*1024});
}
export function patchBudgetClientRuntime(runtime,payload,{baseSha=BASE_ADMIN_RUNTIME_SHA,baseVersion=BASE_ADMIN_VERSION}={}){
 if(hash(runtime)!==baseSha)throw Error('Retained admin runtime revision changed');
 const old=prefix.exec(runtime);
 if(!old||old[1]!==baseVersion)throw Error('Unexpected retained payload');
 const suffix=runtime.slice(old[0].length);
 if(suffix.split(ownerGuard).length!==2||suffix.split(rendererGuard).length!==2||!suffix.includes('legacyAdminAsset')||!suffix.includes('legacyAdminPage'))throw Error('Retained owner/runtime guard mismatch');
 if(!payload||typeof payload.version!=='string'||!/^[a-f0-9]{20}$/.test(payload.version)||payload.version===old[1])throw Error('Candidate payload version is missing or unchanged');
 const js=decode(payload.js),css=decode(payload.css);
 const version=createHash('sha256').update(js).update(css).digest('hex').slice(0,20);
 if(version!==payload.version)throw Error('Candidate payload hash mismatch');
 const text=js.toString('utf8');
 if(!text.includes('expectedVersion')||!text.includes('expectedEventRevision')||!text.includes('budget.save')||!text.includes('Reload verified event'))throw Error('Budget compare-save UI not present in rebuilt payload');
 const replacement='var j={version:'+JSON.stringify(version)+',js:'+JSON.stringify(payload.js)+',css:'+JSON.stringify(payload.css)+'};';
 const result=replacement+suffix;
 const parsed=prefix.exec(result);
 if(!parsed||parsed[1]!==version||result.slice(parsed[0].length)!==suffix||old[0]+result.slice(parsed[0].length)!==runtime)throw Error('Unrelated renderer bytes changed');
 return {result,version,sha:hash(result),jsBytes:js.length,cssBytes:css.length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [,,path,payloadPath,outPath]=process.argv;
 if(!path||!payloadPath||!outPath)throw Error('Usage: stage-budget-client-compat.mjs ugt-legacy-admin-runtime.mjs admin-payload.json staged-legacy-admin-runtime.mjs');
 const runtime=await readFile(path,'utf8'),payload=JSON.parse(await readFile(payloadPath,'utf8'));
 const {result,...report}=patchBudgetClientRuntime(runtime,payload);
 await writeFile(outPath,result,{flag:'wx'});
 console.log(JSON.stringify({before:BASE_ADMIN_RUNTIME_SHA,oldVersion:BASE_ADMIN_VERSION,...report,reverse:true}));
}
