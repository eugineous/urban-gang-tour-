// Deliver the scanner from this revision on the retained membership Worker.
// Standard Next builds already include the same GateApp at /admin/gate.
import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const target=process.argv[2];
if(!target||resolve(target)===resolve('tour-public.mjs'))throw Error('Choose a staging output file');
const result=await build({
 stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import GateApp from './app/admin/gate/GateApp';
 createRoot(document.getElementById('gate')).render(<GateApp/>);`},
 jsx:'automatic',bundle:true,write:false,minify:true,target:'es2020',platform:'browser',
 define:{'process.env.NODE_ENV':'"production"'}
});
const source=readFileSync('tour-public.mjs','utf8');
const marker='const legacyGateClient = null;';
if(source.split(marker).length!==2)throw Error('Review gate routing before staging');
writeFileSync(target,source.replace(marker,()=> 'const legacyGateClient = '+JSON.stringify(result.outputFiles[0].text)+';'));
