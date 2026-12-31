import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {validateJob,PRESETS,cropRect} from './plan.mjs';
const digest=b=>createHash('sha256').update(b).digest('hex');
const maxBytes=12*1024*1024,maxPixels=24_000_000,maxBatch=80*1024*1024,maxOutput=12*1024*1024;
const options={limitInputPixels:maxPixels,failOn:'error',pages:1};
const formats={jpeg:'jpg',png:'png',webp:'webp'};
const signature=b=>b[0]===255&&b[1]===216?'jpeg':b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'?'webp':null;
// Conservative marker check: absence is not evidence an image is human-made.
const hasProvenance=b=>/c2pa|jumbf|jumb|content.?credentials|digital.?source.?type|trained.?algorithmic.?media|composite.?synthetic|generative.?ai|generated.?by.?ai/i.test(b.toString('latin1'));
const sameComments=(a,b)=>JSON.stringify(a||[])===JSON.stringify(b||[]);
const kept=(a,b)=>['exif','icc','iptc','xmp'].every(k=>!a[k]?.length||b[k]?.length)&&sameComments(a.comments,b.comments);
export async function prepareBatch(job,inputs,{onProgress=()=>{}}={}){
 const spec=validateJob(job),result={schema:spec.schema,rightsConfirmed:true,createdAt:new Date().toISOString(),files:[]},assets=new Map();
 let total=0, preparedBytes=0;
 for(const f of spec.files){const bytes=inputs.get(f.name);if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxBytes)throw new Error('Missing or oversized input ('+f.name+').');total+=bytes.length;if(total>maxBatch)throw new Error('Batch exceeds 80 MiB.');}
 for(const f of spec.files){
  const original=inputs.get(f.name),format=signature(original),sha=digest(original);
  const record={name:f.name,origin:f.origin,original:{sha256:sha,bytes:original.length,format,asset:'originals/'+sha+'.'+(formats[format]||'bin')},requiresAiDisclosure:f.aiDisclosureRequired,outputs:[],status:'held'};
  assets.set(record.original.asset,Buffer.from(original));result.files.push(record);
  try{
   if(!format)throw new Error('Unsupported image format. Original preserved only.');
   const m=await sharp(original,options).metadata();
   if(m.format!==format||!m.width||!m.height||m.width*m.height>maxPixels||(m.pages||1)>1)throw new Error('Invalid, animated, or oversized image.');
   record.original.width=m.width;record.original.height=m.height;record.original.orientation=m.orientation||1;
   record.original.embeddedMetadata=['exif','icc','iptc','xmp'].filter(k=>m[k]?.length);
   if(f.origin!=='camera'||hasProvenance(original)||hasProvenance(m.xmp||Buffer.alloc(0))){record.requiresAiDisclosure=true;throw new Error('AI/unknown/provenance-bearing original held unchanged; do not strip or recreate content credentials or AI watermark. No derivative produced.');}
   let idx=0;
   for(const preset of f.presets){
    const {width,height}=PRESETS[preset];
    const rotated=[5,6,7,8].includes(m.orientation),iw=rotated?m.height:m.width,ih=rotated?m.width:m.height;
    let pipeline=sharp(original,options).autoOrient();
    if(f.fit==='crop')pipeline=pipeline.extract(cropRect(iw,ih,width,height,f.focal)).resize(width,height,{fit:'fill'});
    else pipeline=pipeline.resize(width,height,{fit:'contain',background:f.format==='jpeg'?'#111111':{r:0,g:0,b:0,alpha:0}});
    if(f.format==='jpeg')pipeline=pipeline.flatten({background:'#111111'}).jpeg({quality:92,chromaSubsampling:'4:4:4'});
    else if(f.format==='png')pipeline=pipeline.png({compressionLevel:6});
    else pipeline=pipeline.webp({quality:93});
    const output=await pipeline.keepMetadata().toBuffer();
    if(output.length>maxOutput||preparedBytes+output.length>100*1024*1024)throw new Error('Derivative or batch output cap reached. Split into smaller batches.');
    const info=await sharp(output,options).metadata();
    if(info.width!==width||info.height!==height||info.format!==f.format||info.orientation&&info.orientation!==1||!kept(m,info))throw new Error('Output format/dimension/metadata check failed. Original retained; no unsafe derivative.');
    const outSha=digest(output),asset='prepared/'+sha+'-'+digest(Buffer.from(f.name)).slice(0,10)+'-'+preset+'-'+outSha.slice(0,12)+'.'+formats[f.format];
    assets.set(asset,output);preparedBytes+=output.length;
    record.outputs.push({asset,sha256:outSha,bytes:output.length,width,height,format:f.format,preset,fit:f.fit,focal:f.focal,metadataRetained:record.original.embeddedMetadata,requiresVisualReview:true,publicationApproved:false});
    onProgress({file:f.name,preset,index:++idx,total:f.presets.length});
   }
   record.status='ready-for-review';
  }catch(error){
   for(const out of record.outputs){assets.delete(out.asset);preparedBytes-=out.bytes;}
   record.outputs=[];record.status='held';record.reason=String(error.message||'Unable to prepare.').slice(0,250);
  }
 }
 return {manifest:result,assets};
}
