// Stage only an independently bundled legacy admin renderer. No bindings,
// deployment credentials, API writes, or existing Next assets are changed.
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const dest=resolve(process.argv[2]??'.admin-client-build');
const payload=await readFile(resolve(dest,'admin-payload.json'),'utf8');
const active=process.argv[3]==='--default';
const source=await readFile('admin-client/runtime.mjs','utf8');
const marker='{defaultEnabled:false}';
if(source.split(marker).length!==2)throw Error('Review default route gate');
await build({stdin:{contents:source.replace(marker,'{defaultEnabled:'+active+'}'),resolveDir:process.cwd(),loader:'js'},bundle:true,platform:'neutral',format:'esm',minify:true,define:{UGT_ADMIN_CLIENT_PAYLOAD:payload},outfile:resolve(dest,'ugt-legacy-admin-runtime.mjs')});
