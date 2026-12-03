#!/usr/bin/env node
// Renders one Urban News Magazine issue in headless Chromium (GitHub Actions,
// .github/workflows/magazine.yml) and uploads it to the site's private storage:
//   1. GET  /api/internal/cron/magazine/render?issue=YYYY-MM&ensure=1  -> layout HTML
//   2. PDF  (A4, print backgrounds, web fonts)            -> PUT ...&kind=pdf
//   3. 6-10 carousel slides, 1080x1350 JPEG under 400 KB  -> PUT ...&kind=slide&n=
//   4. POST ...?issue=&revision=  -> the site publishes it and posts the carousel.
// Env: SITE_URL (default https://urbangangtour.co.ke), UGT_CRON_SECRET (required),
//      MAGAZINE_ISSUE (optional; default: the oldest built issue awaiting render).
// The secret is sent only as the x-ugt-cron header and is never printed.
import {chromium} from 'playwright';
import {jpegSize} from './render-jpeg.mjs';

const SITE=(process.env.SITE_URL||'https://urbangangtour.co.ke').replace(/\/$/,'');
const SECRET=process.env.UGT_CRON_SECRET||'';
const ISSUE=(process.env.MAGAZINE_ISSUE||'').trim();
const SLIDE_W=1080,SLIDE_H=1350,SLIDE_MAX=400*1024,PDF_MAX=24*1024*1024;
if(!SECRET){console.error('::error::UGT_CRON_SECRET is not set');process.exit(1)}
if(ISSUE&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(ISSUE)){console.error('::error::MAGAZINE_ISSUE must be YYYY-MM');process.exit(1)}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function call(method,path,body,contentType){
 for(let attempt=1;;attempt++){
  try{
   const response=await fetch(SITE+path,{method,headers:{'x-ugt-cron':SECRET,'user-agent':'ugt-magazine-render/1',...(contentType?{'content-type':contentType}:{})},...(body?{body}:{})});
   const text=await response.text();
   let data={};try{data=JSON.parse(text)}catch{}
   if(response.status>=500&&attempt<3){await sleep(attempt*5000);continue}
   return {status:response.status,data};
  }catch(error){if(attempt>=3)throw error;await sleep(attempt*5000)}
 }
}
async function settle(page){
 await page.waitForLoadState('networkidle',{timeout:60_000}).catch(()=>{});
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.complete?null:new Promise(r=>{img.onload=img.onerror=r})))});
}

const query=ISSUE?`?issue=${ISSUE}&ensure=1`:'';
const payload=await call('GET','/api/internal/cron/magazine/render'+query);
if(payload.status!==200||!payload.data.ok){console.error(`::error::render payload unavailable (HTTP ${payload.status}${payload.data.error?' '+payload.data.error:''})`);process.exit(1)}
if(!payload.data.issue){console.log('No issue is waiting to be rendered.');process.exit(0)}
const {id,revision}=payload.data.issue;
const slides=payload.data.slides;
if(!Array.isArray(slides)||slides.length<6||slides.length>10){console.error('::error::layout returned '+(slides?.length??0)+' slides (expected 6-10)');process.exit(1)}
console.log(`Rendering ${id} (revision ${revision}): PDF + ${slides.length} slides`);

const browser=await chromium.launch();
try{
 const context=await browser.newContext({viewport:{width:1240,height:1754},deviceScaleFactor:1});
 const page=await context.newPage();
 await page.setContent(payload.data.magazine,{waitUntil:'load',timeout:120_000});
 await settle(page);
 const pdf=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,margin:{top:'0',right:'0',bottom:'0',left:'0'}});
 if(pdf.byteLength>PDF_MAX)throw Error('pdf_too_large_'+pdf.byteLength);
 const put=await call('PUT',`/api/internal/cron/magazine/render?issue=${id}&revision=${revision}&kind=pdf`,pdf,'application/pdf');
 if(put.status!==200)throw Error('pdf_upload_failed_'+put.status+'_'+(put.data.error||''));
 console.log(`PDF uploaded (${(pdf.byteLength/1048576).toFixed(1)} MB)`);
 await page.close();

 const slidePage=await (await browser.newContext({viewport:{width:SLIDE_W,height:SLIDE_H},deviceScaleFactor:1})).newPage();
 for(const slide of slides){
  await slidePage.setContent(slide.html,{waitUntil:'load',timeout:60_000});
  await settle(slidePage);
  let jpeg=null;
  for(const quality of [86,80,74,68,62,56,50,44]){
   const shot=await slidePage.screenshot({type:'jpeg',quality,clip:{x:0,y:0,width:SLIDE_W,height:SLIDE_H}});
   if(shot.byteLength<SLIDE_MAX){jpeg=shot;break}
  }
  if(!jpeg)throw Error('slide_too_large_'+slide.n);
  const size=jpegSize(jpeg);
  if(!size||size.width!==SLIDE_W||size.height!==SLIDE_H)throw Error('slide_wrong_size_'+slide.n);
  const up=await call('PUT',`/api/internal/cron/magazine/render?issue=${id}&revision=${revision}&kind=slide&n=${slide.n}`,jpeg,'image/jpeg');
  if(up.status!==200)throw Error('slide_upload_failed_'+slide.n+'_'+up.status+'_'+(up.data.error||''));
  console.log(`Slide ${slide.n}/${slides.length} uploaded (${Math.round(jpeg.byteLength/1024)} KB)`);
 }
}finally{await browser.close()}

const done=await call('POST',`/api/internal/cron/magazine/render?issue=${id}&revision=${revision}`);
if(done.status!==200){console.error(`::error::completion refused (HTTP ${done.status} ${done.data.error||''})`);process.exit(1)}
console.log(`Issue ${id} is ${done.data.status} with ${done.data.slides} slides.`);
