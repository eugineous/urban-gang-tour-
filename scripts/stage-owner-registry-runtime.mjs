// Local-only build. No Cloudflare calls, binding changes, or deploy.
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {OWNER_REGISTRY_LIVE_BASE,PREACTIVATION_CUTOVER,stageOwnerRegistryWrapper} from './owner-registry-live-anchors.mjs';
export const RUNTIME_ENTRY=`
export {OWNER_IDLE_MS,OWNER_MAX_MS,ownerBinding,ownerSessionOperation,ownerSessionStorage,ownerSessionAlarm,ownerSessionRequest,ownerSessionRequestDetailed,activityScript,ownerSessionManagement} from './control-owner-session.mjs';
export {registryConfig,ownerRegistryCreate,ownerRegistryCheck,ownerRegistryEnd,registryManagement,ownerRegistryStorage} from './control-owner-registry-gateway.mjs';
export {REGISTRY_KEY,registryAlarm} from './control-owner-registry-candidate.mjs';
`;
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function compileOwnerRegistryRuntime(){
 const output=await build({stdin:{resolveDir:process.cwd(),contents:RUNTIME_ENTRY,sourcefile:'owner-registry-runtime-entry.mjs',loader:'js'},bundle:true,platform:'node',format:'esm',target:'es2022',minify:true,legalComments:'none',write:false,metafile:true});
 const inputs=Object.keys(output.metafile.inputs);
 if(inputs.length!==5||inputs.some(x=>!['control-approval.mjs','control-owner-session.mjs','control-owner-registry-candidate.mjs','control-owner-registry-gateway.mjs','owner-registry-runtime-entry.mjs'].includes(x)))throw Error('Unexpected registry runtime dependency: '+inputs.join(', '));
 return output.outputFiles[0].text;
}
async function main(){
 const [wrapperPath,ownerRuntimePath,outPath,version]=process.argv.slice(2);
 if(!wrapperPath||!ownerRuntimePath||!outPath||!version)throw Error('Usage: node scripts/stage-owner-registry-runtime.mjs LIVE_WRAPPER LIVE_OWNER_RUNTIME NEW_OUTPUT_DIRECTORY ACTIVE_VERSION');
 const [wrapper,oldRuntime]=await Promise.all([readFile(resolve(wrapperPath),'utf8'),readFile(resolve(ownerRuntimePath),'utf8')]);
 const patched=stageOwnerRegistryWrapper(wrapper,oldRuntime,version),compiled=await compileOwnerRegistryRuntime();
 const out=resolve(outPath);await mkdir(out,{recursive:false});
 await writeFile(resolve(out,'control-room.mjs'),patched,{flag:'wx'});
 await writeFile(resolve(out,'ugt-owner-session-runtime.mjs'),compiled,{flag:'wx'});
 const manifest={mode:'preactivation-only; no deployment performed',baseline:OWNER_REGISTRY_LIVE_BASE,expectedPartCount:50,modules:[{name:'control-room.mjs',chars:patched.length,sha256:hash(patched)},{name:'ugt-owner-session-runtime.mjs',chars:compiled.length,sha256:hash(compiled)}],requiresExistingBindings:'all inherited, no credential changes',oneNewBinding:{name:'UGT_OWNER_REGISTRY_CUTOVER_MS',type:'plain_text',text:PREACTIVATION_CUTOVER},warning:'Do not activate registry until authenticated owner entrypoint verified and forward-rollback rehearsal passes; never remove binding/rollback old gate after activation.'};
 await writeFile(resolve(out,'owner-registry-stage-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(manifest));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
