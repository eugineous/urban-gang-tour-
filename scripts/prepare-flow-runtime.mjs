import {cp,mkdir,access} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const destination=path.resolve(process.argv[2]||'/tmp/ugt-flow-runtime');
const root=process.cwd();
if(destination===root||destination.startsWith(root+path.sep))throw Error('Put the frozen runtime outside the source checkout.');
await access('.open-next/worker.js');
// Resolve all Worker imports from the same tree used for the build. Only the
// resulting bundle and the static assets are needed for the frozen runtime.
await mkdir(destination, {recursive:true});
execFileSync(process.execPath, [
  path.resolve('node_modules/wrangler/bin/wrangler.js'),
  'deploy', '--dry-run', '--outdir', path.join(destination, 'bundle'),
], {cwd:root, stdio:'inherit'});
await cp('.open-next/assets', path.join(destination, '.open-next/assets'), {recursive:true});
console.log(JSON.stringify({runtime:destination,command:['node',path.resolve('scripts/serve-flow-runtime.mjs'),destination]}));
