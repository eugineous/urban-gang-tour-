import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const cwd=process.cwd(),temp=await mkdtemp(path.join(tmpdir(),'ugt-gallery-engagement-'));
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import GalleryEngagement from ${JSON.stringify(path.join(cwd,'ui/components/GalleryEngagement.tsx'))};import Desk from ${JSON.stringify(path.join(cwd,'app/admin/gallery-engagement/GalleryEngagementDesk.tsx'))};const params=new URLSearchParams(location.search);createRoot(document.querySelector('#root')).render(params.has('owner')?<Desk/>:<main style={{maxWidth:640,margin:'auto',padding:16,color:'#fff',background:'#181318',borderRadius:16}}><h2>Sample UGT production</h2><div style={{width:'100%',aspectRatio:'16/9',background:'linear-gradient(135deg,#a80060,#2b1726)',display:'grid',placeItems:'center',fontSize:20}}>Synthetic media preview</div><GalleryEngagement id="42"/></main>);`;
await build({stdin:{contents:entry,sourcefile:'preview.tsx',resolveDir:cwd,loader:'tsx'},bundle:true,format:'iife',platform:'browser',jsx:'automatic',outfile:path.join(temp,'preview.js'),loader:{'.css':'local-css'}});
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;font:16px system-ui}button,textarea,input{font:inherit}*{box-sizing:border-box}</style><link rel="stylesheet" href="/preview.css"><div id="root"></div><script src="/preview.js"></script>';
const fixture=()=>({ok:true,eligible:true,downloadable:false,likes:3,liked:false,comments:[{id:'sample',body:'Wonderful production!',createdAt:'2027-01-01T00:00:00Z'}]});
let mode='eligible',state=fixture(),calls=[];
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');if(url.pathname==='/preview.js'||url.pathname==='/preview.css'){res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':'text/css');res.end(await readFile(path.join(temp,url.pathname.slice(1))));return;}
 if(url.pathname.startsWith('/api/')){let body='';for await(const c of req)body+=c;const data=body?JSON.parse(body):null;calls.push({path:url.pathname,method:req.method,data});res.setHeader('Content-Type','application/json');
  if(url.pathname.includes('/admin/')){const school=url.searchParams.get('id')==='43';const result=url.searchParams.has('id')?{ok:true,asset:{id:school?43:42,version:1,url:'/media/gallery/sample/hash/photo.webp',caption:school?'Synthetic school photograph':'Synthetic production image',category:school?'High schools':'Live events',engagement:false,downloadable:false,evidence:null,schoolPhoto:school,youth:school}}:req.method==='POST'?{ok:true}:{ok:true,pending:[{id:'abc',asset_id:42,asset_version:1,body:'Wonderful event!',caption:'Synthetic production',created_at:'2027-01-01T00:00:00Z'}]};res.end(JSON.stringify(result));return;}
  if(mode==='unavailable'){res.statusCode=503;res.end(JSON.stringify({ok:false,error:'engagement_unavailable'}));return;}
  if(mode==='school'){res.end(JSON.stringify({ok:true,eligible:false,downloadable:true,downloadUrl:'/api/site-data/gallery-engagement?id=42&download=1'}));return;}
  if(mode==='ineligible'){res.end(JSON.stringify({ok:true,eligible:false,downloadable:false}));return;}
  if(data?.action==='like')state={...state,likes:data.liked?4:3,liked:data.liked};
  if(data?.action==='comment'){res.statusCode=202;res.end(JSON.stringify({ok:true,status:'pending'}));return;}
  res.end(JSON.stringify(state));return;
 }
 res.setHeader('Content-Type','text/html');res.end(html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const assert=(v,m)=>{if(!v)throw Error(m)};
try{
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:850}});
  state=fixture();mode='eligible';await page.goto(base);await page.getByRole('button',{name:/Like · 3/}).waitFor();assert(await page.getByRole('link',{name:/Download/}).count()===0,'general audience download exposed');
  await page.getByRole('button',{name:/Like · 3/}).click();await page.getByRole('button',{name:/Like · 4/}).waitFor();
  await page.getByRole('button',{name:/Comments/}).click();await page.getByRole('textbox').fill('Great show!');
  await page.getByText('Contains no identifying or private information.').click();await page.getByRole('button',{name:'Submit for moderation'}).click();
  await page.getByText(/not public yet/).waitFor();assert(await page.getByText('Great show!',{exact:true}).count()===0,'pending content appeared in public');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+width);
  if(process.env.UGT_PREVIEW_DIR&&[390,1280].includes(width))await page.screenshot({path:path.join(process.env.UGT_PREVIEW_DIR,'Gallery-Feedback-Synthetic-'+width+'.png'),fullPage:true});
  mode='school';await page.reload();await page.getByRole('link',{name:/Download/}).waitFor();assert(await page.getByRole('button',{name:/Like|Comments/}).count()===0,'school interaction exposed');
  if(process.env.UGT_PREVIEW_DIR&&[390,1280].includes(width))await page.screenshot({path:path.join(process.env.UGT_PREVIEW_DIR,'School-Photo-Download-Synthetic-'+width+'.png'),fullPage:true});
  mode='ineligible';await page.reload();await page.waitForTimeout(100);assert(await page.getByRole('button',{name:/Like|Comments/}).count()===0,'ineligible controls');
  mode='unavailable';await page.reload();await page.getByText('Feedback is temporarily unavailable.').waitFor();assert(await page.getByRole('button',{name:/Like/}).count()===0,'unavailable counts');
  mode='eligible';await page.goto(base+'/?owner=1');await page.getByText('Wonderful event!').waitFor();
  assert(await page.getByRole('button',{name:'Approve',exact:true}).isDisabled(),'approval not required');
  await page.getByRole('textbox',{name:'Gallery asset ID'}).fill('42');await page.getByRole('button',{name:'Look up'}).click();await page.getByText('#42 · version 1').waitFor();
  await page.getByText('Enable UGT likes and moderated comments').click();assert(await page.getByRole('button',{name:'Save exact asset permissions'}).isDisabled(),'owner review not required');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'owner overflow '+width);
  if(process.env.UGT_PREVIEW_DIR&&[390,1280].includes(width))await page.screenshot({path:path.join(process.env.UGT_PREVIEW_DIR,'Gallery-Feedback-Owner-Synthetic-'+width+'.png'),fullPage:true});
  await page.getByRole('textbox',{name:'Gallery asset ID'}).fill('43');await page.getByRole('button',{name:'Look up'}).click();await page.getByText('#43 · version 1').waitFor();assert(await page.getByLabel('Enable UGT likes and moderated comments').isDisabled(),'school engagement checkbox enabled');await page.getByLabel('Enable public school-photo download').check();await page.getByLabel('Exact school album').selectOption('school-lari');assert(await page.getByRole('button',{name:'Save exact asset permissions'}).isDisabled(),'school release consent bypass');
  if(process.env.UGT_PREVIEW_DIR&&[390,1280].includes(width))await page.screenshot({path:path.join(process.env.UGT_PREVIEW_DIR,'School-Photo-Owner-Review-Synthetic-'+width+'.png'),fullPage:true});
  await page.close();console.log('Gallery engagement + owner review fixtures passed '+width+'px');
 }
 assert(calls.some(c=>c.data?.action==='comment'),'missing mock comment action');
}finally{await browser.close();await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true})}
