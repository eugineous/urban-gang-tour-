// Render the static components of the email as compact, broadly supported JPEGs.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const dir='public/mail-media/v1/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
const data=(name,type)=>'data:'+type+';base64,'+readFileSync(name).toString('base64');
async function component(name,width,height,content){
 const page=await browser.newPage({viewport:{width,height}});
 await page.setContent('<style>body{margin:0;background:#100d12;color:white;overflow:hidden}body *{position:absolute;box-sizing:border-box;white-space:nowrap}</style>'+content);
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:dir+name+'.jpg',quality:83});
 await page.close();
}
await component('hosts',1000,440,`<style>
@font-face{font-family:tour;src:url(${data('assets/fonts/shop/bebas.woff2','font/woff2')})}
body{width:100%;height:100%;font-family:tour;background:radial-gradient(#3a2332 1px,transparent 2px) 1px 1px/9px 9px,#100e12}
.sticker{background:#d50082;transform:rotate(-3deg);padding:5px 18px;font: bold 20px Arial;letter-spacing:2px}
</style>
<div style="right:0;width:565px;height:100%;background:#ec008e;clip-path:polygon(12% 0,100% 0,100% 100%,0 100%,6% 74%,4% 75%,9% 43%,7% 44%)"></div>
<img src="${data('assets/color-blast/models/eugine-lucy-studio.webp','image/webp')}" style="width:585px;right:-35px;top:-5px;clip-path:polygon(14% 0,100% 0,100% 100%,0 100%,8% 45%,6% 46%,11% 26%,9% 27%)">
<div class="sticker" style="top:38px;left:50px">NAIROBI  /  KENYA</div>
<div style="left:48px;top:104px;font-size:159px;line-height:.84;letter-spacing:-3px;transform:rotate(-3deg)">URBAN<br><span style="color:#ff289a">GANG</span></div>
<div style="left:304px;top:272px;background:white;color:black;font-size:55px;padding:2px 10px;transform:rotate(-10deg)">TOUR</div>
<div style="top:378px;left:52px;font:bold 18px Arial;letter-spacing:3px">ON AIR &nbsp; × &nbsp; ON STAGE</div>
<div class="sticker" style="bottom:32px;right:28px">LUCY + EUGINE</div>`);
for(const [name,time] of [['studio','0.45'],['school','1.4']]){
 const frame=execFileSync('ffmpeg',['-loglevel','error','-ss',time,'-i',dir+name+'.mp4','-frames:v','1','-f','image2pipe','-vcodec','png','-']);
 await component(name,480,270,`<img width="480" src="data:image/png;base64,${frame.toString('base64')}"><div style="background:#bd006c;border:4px solid white;width:86px;height:86px;left:197px;top:92px;border-radius:50%"><div style="top:20px;left:29px;border-left:29px solid white;border-block:19px solid transparent"></div></div>`);
}
await component("logo",168,100,`<img width="168" style="background:white" src="${data("assets/ugt-logo.png","image/png")}">`);
await browser.close();
