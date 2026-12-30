// Parse container headers without reading or displaying private tag values.
const MiB = 1024 * 1024;
export const batchLimit = 50;
export const outputLimit = 120 * MiB;

function inspect(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (i: number,n: number) => String.fromCharCode(...bytes.subarray(i,i+n));
  const tags = new Set<string>();
  let width=0, height=0, format='';
  const invalid=()=>{throw new Error('Unsupported or damaged image.')};
  const animated=()=>{throw new Error('Animated images are skipped to preserve motion.')};
  if (bytes[0]===137 && text(1,3)==='PNG' && text(12,4)==='IHDR') {
    format='png';
    width=view.getUint32(16); height=view.getUint32(20);
    for(let i=8;i+12<=bytes.length;){
      const name=text(i+4,4);
      if(name==='acTL') animated();
      if(name==='eXIf') tags.add('EXIF');
      if(['iTXt','tEXt','zTXt'].includes(name)) tags.add('Text');
      if(name==='caBX') tags.add('Content credentials');
      if(name==='tIME') tags.add('Timestamp');
      if(name==='IEND') break;
      i+=12+view.getUint32(i);
    }
  } else if(text(0,4)==='RIFF' && text(8,4)==='WEBP'){
    format='webp';
    for(let i=12;i+8<=bytes.length;){
      const name=text(i,4), size=view.getUint32(i+4,true);
      if(name==='ANIM'||name==='ANMF') animated();
      if(name==='EXIF'||name==='XMP ') tags.add(name.trim());
      if(name==='C2PA') tags.add('Content credentials');
      if(name==='VP8X'){
        if(bytes[i+8]&2) animated();
        width=1+(view.getUint32(i+12,true)&0xffffff);
        height=1+(view.getUint32(i+14,true)>>>8);
      } else if(!width && name==='VP8 '){
        width=view.getUint16(i+14,true)&16383; height=view.getUint16(i+16,true)&16383;
      } else if(!width && name==='VP8L'){
        const bits=view.getUint32(i+9,true);
        width=(bits&16383)+1; height=((bits>>>14)&16383)+1;
      }
      i+=8+size+(size%2);
    }
  } else if(view.getUint16(0)===0xffd8){
    format='jpeg';
    for(let i=2;i+4<=bytes.length;){
      if(bytes[i++]!==255) invalid();
      while(bytes[i]===255)i++;
      const marker=bytes[i++];
      if(marker===218||marker===217) break;
      const size=view.getUint16(i);
      if(size<2||i+size>bytes.length) invalid();
      if(marker===225) tags.add(text(i+2,4)==='Exif'?'EXIF':'XMP / APP1');
      if(marker===237) tags.add('IPTC / APP13');
      if(marker===235) tags.add('JUMBF / APP11');
      if(marker===254) tags.add('Comment');
      if([192,193,194].includes(marker)){
        height=view.getUint16(i+3); width=view.getUint16(i+5);
      }
      i+=size;
    }
  }
  if(!width||!height) invalid();
  if(width*height>16_000_000||Math.max(width,height)>8192) throw new Error('Image exceeds 16 megapixels or 8,192 pixels per side.');
  return {format,tags:[...tags],width,height};
}

export async function cleanImage(file: File) {
  if(file.size>20*MiB) throw new Error('File exceeds 20 MB.');
  const input=inspect(new Uint8Array(await file.arrayBuffer()));
  const image=await createImageBitmap(file,{imageOrientation:'from-image'});
  const canvas=document.createElement('canvas');
  try {
    if(image.width*image.height!==input.width*input.height) throw new Error('Unexpected dimensions.');
    canvas.width=image.width; canvas.height=image.height;
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Your device has insufficient image memory.');
    ctx.drawImage(image,0,0);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/'+input.format,0.96));
    if(!blob) throw new Error('Export failed. Try a smaller file.');
    const output=inspect(new Uint8Array(await blob.arrayBuffer()));
    if(output.tags.length||output.width!==image.width||output.height!==image.height) throw new Error('Output check failed.');
    canvas.width=canvas.height=96;
    const side=Math.min(image.width,image.height);
    ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,96,96);
    const preview=canvas.toDataURL('image/jpeg',0.8);
    return {preview,blob,tags:input.tags,width:image.width,height:image.height,ext:output.format==='jpeg'?'jpg':output.format};
  } finally {
    image.close();
    canvas.width=canvas.height=0;
  }
}

export async function archive(items: {name:string;blob:Blob}[]) {
  const {Zip,ZipPassThrough}=await import('fflate');
  const parts:BlobPart[]=[];
  const zip=new Zip((error,data)=>{
    if(error) throw error;
    parts.push(new Blob([data as Uint8Array<ArrayBuffer>]));
  });
  for(const item of items){
    const entry=new ZipPassThrough(item.name);
    zip.add(entry);
    entry.push(new Uint8Array(await item.blob.arrayBuffer()),true);
  }
  zip.end();
  return new Blob(parts,{type:'application/zip'});
}
