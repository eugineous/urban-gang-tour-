// Add the source gateway to a copy of the retained production Worker.
// The input and output must be separate private directories outside git.
import {build} from 'esbuild';
import {readFile,writeFile,cp} from 'node:fs/promises';
import {resolve} from 'node:path';
const [src,dest]=process.argv.slice(2);
if(!src||!dest||resolve(src)===resolve(dest))throw Error('Specify two distinct directories');
const source=await readFile(resolve(src,'worker.js'),'utf8');
const marker='export {\n  LiveHub,\n  SharedRateLimiter,\n  worker_default2 as default\n};';
const wrapped=source.includes('const tourProtected=tourProtect(worker_default2);')&&source.includes("from './control-room.mjs'");
if(!wrapped&&source.split(marker).length!==2)throw Error('Review the active Worker exports');
const media=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import ImageCleaner from './app/admin/ImageCleaner';
 const root=createRoot(document.getElementById('photos'));
 root.render(<ImageCleaner/>);
 window.addEventListener('pagehide',()=>root.unmount(),{once:true});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 `},bundle:true,write:false,outfile:'photos.js',jsx:'automatic',minify:true,target:'es2020',define:{'process.env.NODE_ENV':'"production"'}});
const js=media.outputFiles.find(f=>f.path.endsWith('.js')).text;
const css=media.outputFiles.find(f=>f.path.endsWith('.css')).text;
if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Review inline photo assets');
const files={};
for(const name of ['studio.mp4','school.mp4','hosts.jpg','logo.jpg','studio.jpg','school.jpg'])files['v1/'+name]=(await readFile('public/mail-media/v1/'+name)).toString('base64');
for(const name of ['studio.mp4','school.mp4','banner.jpg','studio.jpg','school.jpg'])files['v2/'+name]=(await readFile('public/mail-media/v2/'+name)).toString('base64');
for(const name of ['studio.gif','school.gif'])files['v3/'+name]=(await readFile('public/mail-media/v3/'+name)).toString('base64');
for(const name of ['studio.mp4','school.mp4','studio.jpg','school.jpg','studio.gif','school.gif','instagram.png','tiktok.png','facebook.png','x.png','youtube.png'])files['v4/'+name]=(await readFile('public/mail-media/v4/'+name)).toString('base64');
for(const name of ['instagram.png','tiktok.png','facebook.png','x.png','youtube.png'])files['v5/'+name]=(await readFile('public/mail-media/v5/'+name)).toString('base64');
for(const name of ['studio.gif','school.gif'])files['v6/'+name]=(await readFile('public/mail-media/v6/'+name)).toString('base64');
const result=await build({define:{TOUR_LETTER_FILES:JSON.stringify(files),TOUR_PHOTO_BUNDLE:JSON.stringify({js,css})},entryPoints:['control-room.mjs'],bundle:true,platform:'node',format:'esm',write:false});
await cp(src,dest,{recursive:true,errorOnExist:true,force:false});
await writeFile(resolve(dest,'control-room.mjs'),result.outputFiles[0].contents);
if(!wrapped)await writeFile(resolve(dest,'worker.js'),source.replace(marker,`
import {protectControlRoom as tourProtect,withApprovals as tourApprovals} from './control-room.mjs';
const tourLimiter=tourApprovals(SharedRateLimiter);
const tourProtected=tourProtect(worker_default2);
export {LiveHub,tourLimiter as SharedRateLimiter,tourProtected as default};`));
