import {createRequire} from 'node:module'
import {delimiter} from 'node:path'
const require=createRequire(import.meta.url),{build}=require('esbuild'),{chromium}=require('playwright')
import assert from 'node:assert/strict'
const result=await build({stdin:{contents:`import React from 'react'; import {createRoot} from 'react-dom/client'; import CampusMoment from '../app/_components/CampusMoment.tsx'; createRoot(document.querySelector('#root')).render(<CampusMoment/>);`,resolveDir:import.meta.dirname,loader:"jsx"},bundle:true,write:false,jsx:'automatic',nodePaths:(process.env.NODE_PATH||'').split(delimiter).filter(Boolean),plugins:[{name:'css',setup(b){b.onResolve({filter:/Studio\.module\.css$/},()=>({path:'studio',namespace:'stub'})); b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default {film:"film",motion:"motion"};',loader:'js'}))}}]});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
  for(const scenario of [{name:'phone',width:360,hasTouch:true,reduce:'no-preference',manual:true},{name:'desktop',width:1280,hasTouch:false,reduce:'no-preference',manual:false},{name:'reduced motion',width:1280,hasTouch:false,reduce:'reduce',manual:true}]) {
    const page=await browser.newPage({viewport:{width:scenario.width,height:800},hasTouch:scenario.hasTouch,reducedMotion:scenario.reduce});
    await page.route('**/*',r=>r.abort());
    await page.setContent('<style>video{width:200px;height:100px;display:block}</style><div id="root"></div>');
    await page.evaluate(()=>{window.playCalls=0; Object.defineProperty(HTMLMediaElement.prototype,'paused',{get(){return !this._mockPlaying;}}); HTMLMediaElement.prototype.play=function(){window.playCalls++;this._mockPlaying=true;this.dispatchEvent(new Event('playing'));return Promise.resolve()};HTMLMediaElement.prototype.pause=function(){this._mockPlaying=false;this.dispatchEvent(new Event('pause'))};document.addEventListener('error',e=>{if(e.target instanceof HTMLMediaElement)e.stopImmediatePropagation()},true);HTMLMediaElement.prototype.load=function(){};Object.defineProperty(navigator,'deviceMemory',{value:8});});
    await page.addScriptTag({content:result.outputFiles[0].text});
    await page.locator('video').waitFor();
    await page.waitForTimeout(100);
    const video=page.locator('video');
    assert.equal(await video.getAttribute('poster'),'/media-library/archive/v25-hero-main-poster.webp');
    assert.equal(await video.getAttribute('preload'),'none');
    if(scenario.manual){
      assert.equal(await video.getAttribute('src'),null);
      assert.equal(await page.evaluate(()=>window.playCalls),0);
      await page.getByRole('button',{name:'Play highlights'}).click();
    } 
    assert.equal(await video.getAttribute('src'),'/media-library/hero-lite-v2.mp4');
    assert.ok(await page.evaluate(()=>window.playCalls)>0);
    await page.getByRole('button',{name:'Pause highlights'}).click();
    await page.getByRole('button',{name:'Play highlights'}).waitFor();
    console.log(scenario.name+' passed');
    await page.close();
  }
} finally { await browser.close(); }
