// Runtime-neutral, no provider calls, no publication.
export const PRESETS=Object.freeze({
 'instagram-square':{width:1080,height:1080},
 'instagram-portrait':{width:1080,height:1350},
 'story-vertical':{width:1080,height:1920},
 'landscape':{width:1920,height:1080},
 'facebook-link':{width:1200,height:630}
});
const check=(x,m)=>{if(!x)throw new Error(m)};
const safeName=x=>typeof x==='string'&&x.length>0&&x.length<=120&&!/[\\/\x00-\x1F]/.test(x)&&x!=='.'&&x!=='..';
export function validateJob(job){
 check(job&&Array.isArray(job.files)&&job.files.length>=1&&job.files.length<=20,'Choose 1–20 owned image files.');
 check(job.rightsConfirmed===true,'Confirm photo and publication rights, including consent for people pictured.');
 const seen=new Set(),files=job.files.map(f=>{
  check(f&&safeName(f.name)&&!seen.has(f.name),'Use unique safe file names.');seen.add(f.name);
  check(['camera','ai','unknown'].includes(f.origin),'Confirm the actual origin of each image.');
  check(Array.isArray(f.presets)&&f.presets.length>=1&&f.presets.length<=5&&new Set(f.presets).size===f.presets.length&&f.presets.every(p=>Object.hasOwn(PRESETS,p)),'Choose one or more supported platform presets.');
  const format=f.format||'jpeg',fit=f.fit||'contain';check(['jpeg','png','webp'].includes(format),'Choose JPEG, PNG or WebP.');
  check(['contain','crop'].includes(fit),'Choose contain or crop.');check(fit!=='crop'||f.watermarkVisibleConfirmed===true,'Crop requires confirmation that every watermark, disclosure and attribution remains visible.');
  const focal=f.focal||{x:.5,y:.5};check(Number.isFinite(focal.x)&&Number.isFinite(focal.y)&&focal.x>=0&&focal.x<=1&&focal.y>=0&&focal.y<=1,'Focal coordinates must be between 0 and 1.');
  return {name:f.name,origin:f.origin,presets:f.presets,format,fit,focal,watermarkVisibleConfirmed:f.watermarkVisibleConfirmed===true,aiDisclosureRequired:f.origin!=='camera'};
 });
 return {schema:'ugt-media-prepare-v1',rightsConfirmed:true,files};
}
export function cropRect(width,height,targetWidth,targetHeight,focal={x:.5,y:.5}){
 const ratio=targetWidth/targetHeight;let w=width,h=height;
 if(width/height>ratio)w=Math.max(1,Math.floor(height*ratio));else h=Math.max(1,Math.floor(width/ratio));
 const left=Math.max(0,Math.min(width-w,Math.round(focal.x*width-w/2)));
 const top=Math.max(0,Math.min(height-h,Math.round(focal.y*height-h/2)));
 return {left,top,width:w,height:h};
}
