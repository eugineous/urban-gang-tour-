// Read only, no image data or embedded fields in output.
const {readdirSync}=require('node:fs');
const sharp=require('sharp');
async function check(dir){
 let count=0,flagged=0;
 for(const name of readdirSync(dir,{recursive:true})){
  if(!/\.(jpe?g|webp|png|avif)$/i.test(name))continue;
  count++;
  try{
   const image=await sharp(dir+'/'+name).metadata();
   if(!image.exif&&!image.xmp&&!image.iptc)continue;
  }catch{/* Invalid files also need review. */}
  flagged++;
 }
 console.log(dir,count,'images,',flagged,'require review');
 if(!count||flagged)process.exitCode=1;
}
(async()=>{
 for(const dir of ['public/media-library','public/assets/gal','public/assets/team'])await check(dir);
})().catch(()=>{console.error('Could not check the portfolio directories.');process.exitCode=1});
