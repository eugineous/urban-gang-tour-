// Minimal stored (uncompressed) ZIP writer for the admin "download all slides"
// button. JPEGs do not compress further, so STORE keeps this tiny and CPU-cheap.
const TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
export function crc32(bytes:Uint8Array):number{let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=TABLE[(c^bytes[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0}
export function storedZip(files:{name:string;bytes:Uint8Array}[]):Uint8Array{
 const enc=new TextEncoder(),locals:Uint8Array[]=[],centrals:Uint8Array[]=[];let offset=0;
 for(const file of files){
  if(!/^[A-Za-z0-9._-]{1,100}$/.test(file.name))throw Error('invalid_zip_name');
  const name=enc.encode(file.name),crc=crc32(file.bytes),size=file.bytes.byteLength;
  const local=new Uint8Array(30+name.length+size),lv=new DataView(local.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(8,0,true);lv.setUint32(14,crc,true);lv.setUint32(18,size,true);lv.setUint32(22,size,true);lv.setUint16(26,name.length,true);
  local.set(name,30);local.set(file.bytes,30+name.length);
  const central=new Uint8Array(46+name.length),cv=new DataView(central.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint32(16,crc,true);cv.setUint32(20,size,true);cv.setUint32(24,size,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
  central.set(name,46);
  locals.push(local);centrals.push(central);offset+=local.length;
 }
 const centralSize=centrals.reduce((n,c)=>n+c.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
 const out=new Uint8Array(offset+centralSize+22);let at=0;
 for(const part of [...locals,...centrals,end]){out.set(part,at);at+=part.length}
 return out;
}
