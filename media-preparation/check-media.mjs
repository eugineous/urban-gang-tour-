import sharp from 'sharp';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareBatch} from './node-runner.mjs';
import {validateJob,PRESETS,cropRect} from './plan.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const jpeg=await sharp({create:{width:1500,height:1000,channels:3,background:'#5599bb'}}).withExif({IFD0:{Copyright:'UGT fixture'}}).jpeg().toBuffer();
const rotated=await sharp({create:{width:800,height:1200,channels:3,background:'#33aa66'}}).withMetadata({orientation:6}).jpeg().toBuffer();
const png=await sharp({create:{width:700,height:400,channels:4,background:{r:245,g:30,b:55,alpha:.5}}}).png().toBuffer();
const ai=await sharp(jpeg).withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">DigitalSourceType trainedAlgorithmicMedia</x:xmpmeta>').jpeg().toBuffer();
const defaults={origin:'camera',presets:['instagram-portrait','story-vertical'],format:'jpeg'};
const spec={rightsConfirmed:true,files:[
 {name:'camera.jpg',...defaults,presets:Object.keys(PRESETS)},
 {name:'rotated.jpg',...defaults,fit:'crop',watermarkVisibleConfirmed:true,focal:{x:.8,y:.2}},
 {name:'alpha.png',...defaults,format:'png'},
 {name:'ai.jpg',...defaults,origin:'ai'},
 {name:'unknown.jpg',...defaults,origin:'unknown'},
 {name:'provenance.jpg',...defaults},
 {name:'bad.txt',...defaults},
]};
const inputs=new Map([['camera.jpg',jpeg],['rotated.jpg',rotated],['alpha.png',png],['ai.jpg',jpeg],['unknown.jpg',jpeg],['provenance.jpg',ai],['bad.txt',Buffer.from('not an image')]]);
const {manifest,assets}=await prepareBatch(spec,inputs);
console.log(manifest.files.map(f=>[f.name,f.status,f.reason,f.outputs.length]));
for(const f of manifest.files){assert.equal(hash(assets.get(f.original.asset)),hash(inputs.get(f.name)));assert.equal(f.original.sha256,hash(inputs.get(f.name)));}
for(const f of manifest.files.slice(0,3)){assert.equal(f.status,'ready-for-review',f.reason);for(const out of f.outputs){const bytes=assets.get(out.asset);assert.equal(hash(bytes),out.sha256);const m=await sharp(bytes).metadata();assert.equal(m.width,out.width);assert.equal(m.height,out.height);assert.equal(m.format,out.format);assert.equal(out.publicationApproved,false);assert.equal(out.requiresVisualReview,true);}}
assert.ok((await sharp(assets.get(manifest.files[0].outputs[0].asset)).metadata()).exif);
assert.ok((await sharp(assets.get(manifest.files[2].outputs[0].asset)).metadata()).hasAlpha);
for(const f of manifest.files.slice(3)){assert.equal(f.status,'held');assert.equal(f.outputs.length,0);if(f.name!=='bad.txt')assert.equal(f.requiresAiDisclosure,true);}
assert.throws(()=>validateJob({...spec,rightsConfirmed:false}),/rights/);assert.throws(()=>validateJob({rightsConfirmed:true,files:[{...defaults,name:'../secret'}]}),/safe/);assert.throws(()=>validateJob({rightsConfirmed:true,files:[{...defaults,name:'a',fit:'crop'}]}),/watermark/);
assert.equal(cropRect(1500,1000,1080,1920,{x:1,y:.5}).left,938);
console.log('Media preparation fixtures passed: exact dimensions, orientation, focal crop, alpha, original digest, metadata, AI hold, format and consent guards.');
