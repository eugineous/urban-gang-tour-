import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp,writeFile,symlink,rm,cp} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// Run a real development server with no project .env files or external credentials.
// Copy source: Next's route discovery does not traverse a symlinked app directory.
const root=process.cwd(),temp=await mkdtemp(join(tmpdir(),'ugt-dev-smoke-'));
const listener=createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const env={PORT:String(port),PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',URBAN_NEWS_ENABLED:'false'};
let child;let output='';
try{
 for(const path of ['app','lib','tour-public.mjs','scheduler.mjs','news-snapshot.mjs','fan-trivia-bridge.mjs','installed-app-bridge.mjs','shared-rate-limit.mjs','ui','components','content','data','public','node_modules','tsconfig.json','next.config.mjs','next.config.ts','next.config.js','postcss.config.mjs','postcss.config.js']){
  if(!existsSync(join(root,path)))continue;
  if(path==='node_modules'||path==='public')await symlink(join(root,path),join(temp,path));
  else await cp(join(root,path),join(temp,path),{recursive:true});
 }
 await writeFile(join(temp,'package.json'),JSON.stringify({private:true,name:'ugt-development-smoke'}));
 child=spawn(process.execPath,[join(root,'scripts/dev-app.mjs')],{cwd:temp,env,stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',chunk=>{output=(output+chunk).slice(-12000);process.stdout.write(chunk)});child.stderr.on('data',chunk=>{output=(output+chunk).slice(-12000);process.stdout.write(chunk)});
 const base=`http://127.0.0.1:${port}`,deadline=Date.now()+120000;
 let ready=false;while(Date.now()<deadline){if(child.exitCode!==null||child.signalCode!==null)throw Error('Development server exited early');try{const r=await fetch(base+'/_ugt/app-release',{signal:AbortSignal.timeout(1500)});if(r.status===200){ready=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,350))}
 if(!ready)throw Error('Development server did not become ready');
 const routes=[
  ['/play',410,'Page retired'],['/api/trivia',410,'retired'],
  ['/admin/trivia',302,''],['/api/admin/trivia',410,'retired'],
  ['/_ugt/trivia/fan-trivia.js',410,''],['/_ugt/trivia-retirement.css',200,'display:none!important'],
  ['/',200,'Urban Gang Tour'],['/events',200,'Events'],['/shop',200,'Shop'],
  ['/book',200,'Contact'],['/my-tickets',200,'My tickets'],['/orders/track',200,'Track your order'],
  ['/watch',200,'Gallery'],['/search?q=Lucy',200,'Lucy Ogunde'],
  ...['/news','/blog','/news-preferences','/for-you','/editorial-policy'].map(path=>[path,410,'Page retired']),
  ['/api/account/news-preferences',401,'sign_in_required'],['/admin',200,'Control Room'],
  ['/api/admin/urban-news',401,'unauthorized'],['/api/site-data/posts',410,'retired'],
  ['/api/site-data/news-wire',410,'retired']
 ];
 for(const [path,expected,text] of routes){
  const response=await fetch(base+path,{headers:{accept:'text/html'},signal:AbortSignal.timeout(180000),...(path==='/admin/trivia'?{redirect:'manual'}:{})}),body=await response.text();
  if(path==='/watch' && response.url!==base+'/gallery?type=videos')throw Error('Video gallery redirect failed: '+response.url);
  if(path==='/admin/trivia'&&response.headers.get('location')!=='/admin?workspace=social')throw Error('Retired staff route did not redirect to Social Media');
  if(path==='/' && (!body.includes('ugt-app-release')||body.includes('fan-trivia-invite.js')||!body.includes('trivia-retirement.css')))throw Error('Home did not retain installed app and retire legacy Trivia');
  if(response.status!==expected||!body.toLowerCase().includes(text.toLowerCase()))throw Error(`Development smoke failed: ${path} returned ${response.status}`);
  console.log(`PASS ${path}: ${response.status}`);
 }
 console.log('Development startup and credential-free routes passed. Authenticated editing and SQL behavior are covered by isolated tests.');
}catch(error){console.error(error.message);console.error(output);process.exitCode=1}
finally{if(child&&child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>{child.once('exit',resolve);setTimeout(()=>{child.kill('SIGKILL');resolve()},5000).unref()})}await rm(temp,{recursive:true,force:true})}
