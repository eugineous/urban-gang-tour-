// Width/height from a JPEG SOF marker. Mirrors lib/shared/magazine.ts jpegSize
// (a test pins the two together) so the renderer refuses a slide the site would.
export function jpegSize(b){
 if(b.length<4||b[0]!==0xff||b[1]!==0xd8)return null;let i=2;
 while(i+9<b.length){if(b[i]!==0xff)return null;const m=b[i+1];if(m===0xff){i++;continue}if(m===0xd8||m>=0xd0&&m<=0xd7||m===0x01){i+=2;continue}
  const len=(b[i+2]<<8)|b[i+3];if(len<2)return null;
  if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return {height:(b[i+5]<<8)|b[i+6],width:(b[i+7]<<8)|b[i+8]};
  if(m===0xda)return null;i+=2+len}
 return null;
}
