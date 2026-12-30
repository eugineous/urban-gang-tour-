// Add the source gateway to a copy of the retained production Worker.
// The input and output must be separate private directories outside git.
import {build} from 'esbuild';
import {readFile,writeFile,cp} from 'node:fs/promises';
import {resolve} from 'node:path';
const [src,dest]=process.argv.slice(2);
if(!src||!dest||resolve(src)===resolve(dest))throw Error('Specify two distinct directories');
const source=await readFile(resolve(src,'worker.js'),'utf8');
const marker='export {\n  LiveHub,\n  SharedRateLimiter,\n  worker_default2 as default\n};';
if(source.split(marker).length!==2)throw Error('Review the active Worker exports');
const result=await build({entryPoints:['control-room.mjs'],bundle:true,platform:'node',format:'esm',write:false});
await cp(src,dest,{recursive:true,errorOnExist:true,force:false});
await writeFile(resolve(dest,'control-room.mjs'),result.outputFiles[0].contents);
await writeFile(resolve(dest,'worker.js'),source.replace(marker,`
import {protectControlRoom as tourProtect,withApprovals as tourApprovals} from './control-room.mjs';
const tourLimiter=tourApprovals(SharedRateLimiter);
const tourProtected=tourProtect(worker_default2);
export {LiveHub,tourLimiter as SharedRateLimiter,tourProtected as default};`));
