// Build exact retained MAIN module, with the companion Gallery runtime external.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const {build}=await import(process.env.ESBUILD_MODULE||'esbuild');
const outfile=resolve(process.argv[2]||'dist/ugt-restricted-school-runtime.mjs');
await build({entryPoints:['school-photos/retained-runtime.mjs'],outfile,bundle:true,format:'esm',platform:'node',target:'es2022',external:['./ugt-gallery-engagement-runtime.mjs','node:*'],nodePaths:process.env.FIXTURE_NODE_MODULES?[process.env.FIXTURE_NODE_MODULES]:[],minify:true,legalComments:'none'});
const bytes=await readFile(outfile);console.log(JSON.stringify({outfile,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}));
