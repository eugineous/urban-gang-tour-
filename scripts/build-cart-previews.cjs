// Only approved names and colours. Never ship legacy prices or sale status.
const {buildSync}=require('esbuild');
const {readFileSync,writeFileSync,existsSync}=require('node:fs');
const {outputFiles}=buildSync({stdin:{contents:`
 import {officialMerchProducts,getOfficialMerchDesign,getOfficialMerchImage} from './data/official-merch';
 import {eventMerch} from './data/fan-merch';
 export default [...officialMerchProducts,...eventMerch].map(({id,name})=>[
   id,name.replace(/^UGT /,'Urban Gang Tour '),
   getOfficialMerchDesign(id).colours.map(c=>getOfficialMerchImage(id,c).src)
 ]);
`,resolveDir:process.cwd()},bundle:true,write:false,format:'cjs',platform:'node'});
const mod={exports:{}};
new Function('module','exports',outputFiles[0].text)(mod,mod.exports);
const index={};
for(const [id,name,paths] of mod.exports.default){
 const colours=paths.map(path=>{
  if(!existsSync('public'+path))throw Error('Missing '+path);
  return path.split('/').pop().replace('.webp','');
 });
 index[id]=[name,colours];
}
const file='public/installed-app-navigation.js';
const original=readFileSync(file,'utf8');
const target=original.replace(/^  const cartPreviews=.*;$/m,()=> '  const cartPreviews='+JSON.stringify(index)+';');
if(!target.includes(JSON.stringify(index)))throw Error('Cart preview marker missing');
if(process.argv.includes('--check')){
 if(target!==original)throw Error('Regenerate with node scripts/build-cart-previews.cjs');
}else writeFileSync(file,target);
console.log('Verified '+Object.keys(index).length+' designs and all listed preview files.');
