import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {unzipSync} from 'fflate';

it.skipIf(!browserAvailable)('checks and exports 50 local images without uploading them',async()=>{
  const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import Cleaner from './app/admin/ImageCleaner';
    createRoot(document.getElementById('root')).render(<Cleaner/>);`},
    bundle:true,write:false,outfile:'test.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:320,height:640}});
    page.setDefaultTimeout(7000);
    const requests:string[]=[];
    await page.route('**/*',r=>{requests.push(r.request().url());return r.abort()});
    await page.setContent('<div id="root"></div>');
    await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text});
    await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text});
    const input=page.locator('input');
    const fixture=()=>sharp({create:{width:32,height:24,channels:4,background:'#aa337766'}}).withExif({IFD0:{Artist:'Private Owner'}});
    const jpeg={name:'same.jpg',mimeType:'image/jpeg',buffer:await fixture().withMetadata({orientation:6}).jpeg().toBuffer()};
    const png={name:'sample.png',mimeType:'image/png',buffer:await fixture().png().toBuffer()};
    const webp={name:'sample.webp',mimeType:'image/webp',buffer:await fixture().webp().toBuffer()};
    const files=[jpeg,png,webp,...Array(47).fill(jpeg)];
    await input.setInputFiles([...files,jpeg]);
    await page.getByText(/Select up to 50/).waitFor();
    await input.setInputFiles(files);
    await page.getByText('50 ready · 0 skipped').waitFor();
    expect(await page.getByText(/Removed EXIF/).count()).toBe(50);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
    await page.getByText('Prepare ZIP').click();
    const download=page.waitForEvent('download');
    await page.getByText('Download ZIP').click();
    const output=unzipSync(await readFile(await (await download).path()));
    expect(Object.keys(output)).toHaveLength(50);
    for(const [name,data] of Object.entries(output)){
      const meta=await sharp(data).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
      expect([meta.width,meta.height]).toEqual(name.endsWith('jpg')?[24,32]:[32,24]);
      if(name.endsWith('png'))expect(meta.hasAlpha).toBe(true);
    }
    await input.setInputFiles([png,{...jpeg,buffer:Buffer.from('bad')}]);
    await page.getByText('1 ready · 1 skipped').waitFor();
    const single=page.waitForEvent('download');
    await page.getByText('Download',{exact:true}).click();
    expect((await single).suggestedFilename()).toBe('photo-01.png');
    await page.getByText('Clear',{exact:true}).click();
    expect(await page.locator('li').count()).toBe(0);
    expect(requests).toEqual([]);
  }finally{await browser.close()}
},30000);
