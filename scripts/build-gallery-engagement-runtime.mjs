import {build} from 'esbuild';
import {readFile,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=process.cwd(),out=path.resolve(process.argv[2]||'/tmp/ugt-gallery-engagement-runtime');
await mkdir(out,{recursive:true});
const temp=path.join(root,'gallery-engagement','.runtime-build');await mkdir(temp,{recursive:false});
try{
 const client=await build({stdin:{contents:"import React from 'react';import {createRoot} from 'react-dom/client';import Desk from '../app/admin/gallery-engagement/GalleryEngagementDesk.tsx';createRoot(document.querySelector('#root')).render(<Desk/>);",resolveDir:path.join(root,'gallery-engagement'),sourcefile:'desk.tsx',loader:'tsx'},bundle:true,format:'iife',platform:'browser',jsx:'automatic',minify:true,write:false,outfile:path.join(temp,'desk.js'),loader:{'.css':'local-css'},define:{'process.env.NODE_ENV':'"production"'}});
 const js=client.outputFiles.find(f=>f.path.endsWith('.js'))?.text,css=client.outputFiles.find(f=>f.path.endsWith('.css'))?.text;
 if(!js||!css)throw Error('desk_bundle_missing');
 const source=await readFile(path.join(root,'gallery-engagement/runtime.ts'),'utf8');
 const replaced=source.replace('declare const SCHOOL_DESK_JS:string;', ()=> 'const SCHOOL_DESK_JS='+JSON.stringify(js)+';').replace('declare const SCHOOL_DESK_CSS:string;',()=> 'const SCHOOL_DESK_CSS='+JSON.stringify(css)+';');
 if(replaced===source||replaced.includes('declare const SCHOOL_DESK_'))throw Error('desk_bundle_anchor_missing');
 await writeFile(path.join(temp,'runtime.ts'),replaced);
 // Wrangler's Node compatibility bundler mirrors the existing retained Worker modules.
 await writeFile(path.join(temp,'wrangler.toml'),'name = "ugt-gallery-engagement-candidate"\nmain = "runtime.ts"\ncompatibility_date = "2024-09-23"\ncompatibility_flags = ["nodejs_compat", "cache_option_enabled"]\n');
 const bin=path.join(root,'node_modules/.bin/wrangler');
 const r=spawnSync(bin,['deploy','--dry-run','--outdir',path.join(temp,'dist'),'--config',path.join(temp,'wrangler.toml')],{cwd:root,stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
 if(r.status!==0)throw Error('dry_run_failed');
 const artifact=path.join(out,'ugt-gallery-engagement-runtime.mjs');
 await copyFile(path.join(temp,'dist/runtime.js'),artifact);
 const bytes=await readFile(artifact);console.log(bytes.length,createHash('sha256').update(bytes).digest('hex'),artifact);
}finally{await rm(temp,{recursive:true,force:true})}
