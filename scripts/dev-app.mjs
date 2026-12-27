// Run the installed-app and trivia Workers in front of the Next development
// server. Both listeners stay on loopback. Game data lasts for this process.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import nextEnv from '@next/env';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

nextEnv.loadEnvConfig(process.cwd(), true);
const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid local PORT');
const socket = createServer();
socket.listen(0, host);
await once(socket, 'listening');
const backendPort = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const origin = 'http://' + host + ':' + backendPort;

const {outputFiles} = await build({
  stdin: { resolveDir:process.cwd(), contents:`
    import { serveFanTrivia } from './fan-trivia-bridge.mjs';
    import { tourPublic } from './tour-public.mjs';
    import { installAppBridge } from './installed-app-bridge.mjs';
    export { SharedRateLimiter } from './shared-rate-limit.mjs';

    async function forward(request) {
      const url = new URL(request.url);
      url.host = new URL(BACKEND).host;
      return fetch(new Request(url, request), {redirect:'manual'});
    }
    async function asset(name) {
      const response = await fetch(BACKEND + '/' + name.replace(/^\\//,''));
      if (!response.ok) throw Error('Local asset unavailable: ' + name);
      return response.text();
    }
    export default tourPublic(installAppBridge(serveFanTrivia({fetch:forward}, asset), asset));
  ` },
  define: { BACKEND: JSON.stringify(origin) },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack',
  '--hostname', host, '--port', String(backendPort)], {stdio:'inherit', env:{
    ...process.env, PORT:String(backendPort), URBAN_NEWS_ENABLED:process.env.URBAN_NEWS_ENABLED ?? 'false',
  }});
let worker;
let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (next.exitCode === null && next.signalCode === null) next.kill('SIGTERM');
  await worker?.dispose();
  process.exitCode = code;
}
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => void stop(0));
next.once('exit', code => void stop(code ?? 1));
try {
  for (let i = 0; !stopping; i++) {
    if (i >= 200) throw Error('Next.js did not start');
    try {
      const response = await fetch(origin + '/fan-trivia.js', {signal:AbortSignal.timeout(2000)});
      await response.body?.cancel();
      if (response.ok) break;
    } catch { /* Next is still compiling. */ }
    await wait(250);
  }
  if (!stopping) {
    worker = new Miniflare(convertV4MiniflareOptions({
      host, port, modules:true, script:outputFiles[0].text,
      compatibilityDate:'2024-09-23', compatibilityFlags:['nodejs_compat','cache_option_enabled'],
      durableObjects:{UGT_RATE_LIMITER:{className:'SharedRateLimiter',useSQLite:true}},
      bindings:{ SESSION_SECRET:process.env.SESSION_SECRET || randomBytes(32).toString('hex') },
    }));
    console.log('Urban Gang Tour app ready at', String(await worker.ready));
  }
} catch (error) {
  await stop(1);
  throw error;
}
