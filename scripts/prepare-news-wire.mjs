// Apply only to the retained production renderer until it is retired.
// The legacy publisher rotates by quarter hour and must not run three times per slot.
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const dir=process.argv[2];
const file=join(dir,'worker.js');
const source=await readFile(file,'utf8');
const marker='var worker_default2 = installAppBridge(';
if(source.split(marker).length!==2||source.includes('withNewsWire('))throw Error('Check renderer before adapting.');
await build({entryPoints:['lib/server/news-wire.ts'],bundle:true,platform:'node',format:'esm',target:'es2022',minify:true,outfile:join(dir,'news-wire.mjs')});
const wrapper=`import {wireTick,wireResponse,newsHealthResponse} from './news-wire.mjs';
function withNewsWire(original){
 return {...original,
  async fetch(request,env,ctx){
   if(request.method==='GET'&&new URL(request.url).pathname==='/api/site-data/news-wire')return wireResponse(env);
   const result=await original.fetch(request,env,ctx);
   if(request.method==='GET'&&new URL(request.url).pathname==='/api/health/news')return newsHealthResponse(result,env);
   return result;
  },
  async scheduled(controller,env,ctx){
   const time=controller.scheduledTime;
   if(Number.isFinite(time)){
    await wireTick(env,time);
    if(Math.floor(time/60000)%15!==0)return;
   }
   return original.scheduled(controller,env,ctx);
  }
 };
}
`;
const line=source.split('\n').find(line=>line.startsWith(marker));
if(!line?.endsWith(');'))throw Error('Expected one renderer entry point');
await writeFile(file,source.replace(line,wrapper+line.replace('= installAppBridge(', '= withNewsWire(installAppBridge(').slice(0,-1)+');'));
