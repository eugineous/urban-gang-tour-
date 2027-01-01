import {createRequire} from 'node:module';
import {dirname} from 'node:path';
const require=createRequire(import.meta.url);
const {build}=require(process.env.ESBUILD_MODULE||'esbuild');
export async function galleryFixture(){
 const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import {createRoot} from 'react-dom/client';
 import RestrictedSchoolAlbum,{useVerifiedRestrictedAvailability} from './app/gallery/RestrictedSchoolAlbum';
 function Fixture(){const slug=location.pathname.split('/').at(-1),available=useVerifiedRestrictedAvailability(slug,true);return <main><h1>Gallery · Synthetic school album</h1><a href="/fixture-public-download">Save public recap photo</a><RestrictedSchoolAlbum slug={slug} restrictedAvailable={available}/></main>}
 createRoot(document.getElementById('app')).render(<Fixture/>);`},bundle:true,write:false,outfile:'fixture.js',jsx:'automatic',nodePaths:process.env.FIXTURE_NODE_MODULES?[process.env.FIXTURE_NODE_MODULES]:[],define:{'process.env.NODE_ENV':'"production"'}});
 const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text,css=result.outputFiles.find(f=>f.path.endsWith('.css')).text;
 return function fixture(path){
  if(path==='/fixture-gallery.js')return new Response(js,{headers:{'Content-Type':'application/javascript'}});
  if(path==='/fixture-gallery.css')return new Response(css,{headers:{'Content-Type':'text/css'}});
  if(path==='/fixture-public-download')return new Response('synthetic public recap',{headers:{'Content-Type':'text/plain'}});
  if(!/^\/gallery\/(fixture-school|other-school)$/.test(path))return null;
  return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px/1.45 system-ui;margin:0;background:#faf7fa;color:#231823}main{padding:16px;max-width:600px;margin:auto}h1{font-size:1.4rem;margin:0 0 12px}a{color:#96004f}</style><link rel="stylesheet" href="/fixture-gallery.css"><div id="app"></div><script src="/fixture-gallery.js"></script>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 };
}
