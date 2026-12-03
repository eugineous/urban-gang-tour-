import {afterAll,beforeAll,expect,it} from 'vitest';
import {build} from 'esbuild';
import {chromium,type Browser,type Page} from 'playwright';
import {existsSync} from 'node:fs';

/** Release 5 desk controls in a real browser at phone width: key detection and check, engine settings, breaking approvals. */
const executablePath=['/usr/bin/chromium','C:/Program Files/Google/Chrome/Application/chrome.exe','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(path=>existsSync(path));
const enabled=!!executablePath;
let browser:Browser,script:string,css:string;
const KEY='sk-ant-api03-'+'k'.repeat(36)+'Z9y8';
const HEX='sk-'+'0123456789abcdef'.repeat(2);
const draft={headline:'Local newsroom fixture',dek:'An isolated editing example.',body:['A fictional local newsroom record.'],category:'culture',country:'Global',verification:'confirmed',subjectKind:'organization',risk:'routine',evidence:[],claims:[],image:'',imageAlt:'',imageRights:'none',author:'Eugine Micah',disclosure:''};
const item={id:'n-fixture',revision:1,draftHash:'a'.repeat(64),liveRevision:null,stage:'draft',draft,createdAt:'2026-12-03T06:00:00Z',updatedAt:'2026-12-03T06:00:00Z',slug:null,publishedAt:null,correctionNote:null};
const none={configured:false,keySource:'none'};
const config={discoveryEnabled:false,draftingEnabled:false,provider:'gemini',model:'gemini-3.5-flash-lite',dailyDraftLimit:2,dailyDiscoveryLimit:96,termsConfirmed:false};

beforeAll(async()=>{
 if(!enabled)return;
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`import React from 'react';import {createRoot} from 'react-dom/client';import UrbanNewsDesk from './app/admin/UrbanNewsDesk';createRoot(document.getElementById('app')).render(<UrbanNewsDesk/>);`},bundle:true,write:false,outfile:'r5-desk-fixture.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture-navigation',setup(builder){builder.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'fixture'}));builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const usePathname=()=>"/admin";'}))}}]});
 script=bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text;css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 browser=await chromium.launch({executablePath,args:['--no-sandbox']});
},60000);
afterAll(async()=>{await browser?.close()});

async function open(){
 const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();
 const requests:Record<string,unknown>[]=[],errors:string[]=[];
 let providers:Record<string,unknown>={gemini:none,openai:none,qwen:none,nvidia:{configured:true,keySource:'managed'},anthropic:none,deepseek:none,groq:none,mistral:none,openrouter:none};
 let keys:Record<string,unknown>={nvidia:{configured:true,keySource:'managed',last4:'n1n2'}};
 let engine={enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:30,perRunLimit:2},engineRevision=4;
 const later=new Date(Date.now()+3600_000).toISOString();
 const readiness=()=>({storageAvailable:true,providers,discoveryAvailable:true,draftsUsedToday:0,discoveriesUsedToday:0,lastRun:null,budget:{monthlyLimitCents:500,reservedCents:0,revision:1,enabledProviders:{qwen:true,gemini:false,openai:false,nvidia:true,anthropic:false,deepseek:false,groq:false,mistral:false,openrouter:false}}});
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!=='http://127.0.0.1')return route.abort();
  if(url.pathname==='/fixture.js')return route.fulfill({contentType:'text/javascript',body:script});
  if(url.pathname==='/admin')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:0 16px}${css}</style><div id="app"></div><script src="/fixture.js"></script>`});
  if(url.pathname!=='/api/admin/urban-news')return route.abort();
  if(request.method()==='GET'){
   const view=url.searchParams.get('view');
   if(view==='keys')return route.fulfill({json:{ok:true,keys}});
   if(view==='engine')return route.fulfill({json:{ok:true,engine,engineRevision,breaking:null}});
   if(view==='breaking')return route.fulfill({json:{ok:true,canClear:true,banner:{live:{id:'engine-1',headline:'Fixture artist wins the award',url:'/news/fixture-artist-wins',expiresAt:later},active:true,source:'engine',approvedBy:null},hosts:[{slug:'eugine-micah',name:'Eugine Micah'},{slug:'lucy-ogunde',name:'Lucy Ogunde'}],you:{host:'lucy-ogunde',canDecide:true},proposals:[{id:'p-1',headline:'Fixture singer announces Nairobi date',url:'/news/fixture-singer-date',live:true,edition:'kenya',score:0.91,outlets:4,watchlisted:['Fixture Singer'],status:'proposed',createdAt:'2026-12-03T06:00:00Z',expiresAt:later},{id:'p-2',headline:'Second fixture proposal headline',url:null,live:false,edition:'global',score:0.8,outlets:3,watchlisted:[],status:'proposed',createdAt:null,expiresAt:later}]}});
   return route.fulfill({json:{ok:true,items:[item],nextCursor:null,counts:{draft:1},config,configRevision:1,providers:readiness(),canPublish:true,enabled:true}});
  }
  const body=request.postDataJSON();requests.push(body);
  if(body.action==='key.save'){
   if(body.provider==='deepseek')return route.fulfill({status:422,json:{error:'news_key_provider_unknown'}});
   providers={...providers,[body.provider]:{configured:true,keySource:'managed'}};keys={...keys,[body.provider]:{configured:true,keySource:'managed',last4:String(body.key).slice(-4)}};
   return route.fulfill({json:{ok:true,config,configRevision:2,providers:readiness(),keyHint:{provider:body.provider,last4:String(body.key).slice(-4)},check:{provider:body.provider,valid:true,modelListed:true,latencyMs:410}}});
  }
  if(body.action==='key.check'){
   if(body.provider==='nvidia')return route.fulfill({json:{ok:true,check:{provider:'nvidia',valid:false,modelListed:false,latencyMs:180}}});
   return route.fulfill({json:{ok:true,access:'private_catalogue',check:{provider:body.provider,valid:true,modelListed:true,latencyMs:420}}});
  }
  if(body.action==='engine.save'){engine={...engine,...body.settings};engineRevision++;return route.fulfill({json:{ok:true,engine,engineRevision}})}
  if(body.action==='breaking.approve')return route.fulfill({json:{ok:true,id:body.id,approvedBy:'host@example.test',host:'lucy-ogunde',banner:{headline:'Fixture singer announces Nairobi date',url:'/news/fixture-singer-date',expiresAt:later},push:{sent:true,delivered:12,complete:true}}});
  if(body.action==='breaking.reject')return route.fulfill({json:{ok:true,id:body.id,rejected:true}});
  if(body.action==='breaking.clear')return route.fulfill({json:{ok:true,cleared:true}});
  return route.fulfill({status:400,json:{error:'invalid_news_request'}});
 });
 await page.goto('http://127.0.0.1/admin');
 await page.getByLabel('Headline',{exact:true}).waitFor({timeout:8000}).catch(()=>{throw Error('Newsroom fixture failed: '+errors.join('; '))});
 return {context,page,requests,errors};
}
const noHorizontalScroll=(page:Page)=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);

it.skipIf(!enabled)('detects the provider from the prefix after a short pause and checks a saved key',async()=>{
 const {context,page,requests,errors}=await open();
 try{
  await page.getByText('Provider access and automation',{exact:true}).click();
  const input=page.getByLabel('API key',{exact:true});
  await input.fill('gsk_'+'b'.repeat(40));
  await page.getByText('Recognized Groq key format.').waitFor({timeout:2000});
  expect(await page.getByLabel('Credential provider',{exact:true}).inputValue()).toBe('groq');
  await input.fill(KEY);
  await page.getByText('Recognized Anthropic key format.').waitFor({timeout:2000});
  await page.getByRole('button',{name:'Save key',exact:true}).click();
  await page.getByText('Key works').waitFor();
  expect(requests).toEqual([{action:'key.save',provider:'anthropic',key:KEY},{action:'key.check',provider:'anthropic',model:'claude-opus-5-5'}]);
  expect(await page.locator('body').textContent()).toContain('420 ms');
  await page.getByText('••••Z9y8').waitFor();
  const text=await page.locator('body').textContent();
  expect(text).not.toContain(KEY.slice(0,-4));
  expect(await input.inputValue()).toBe('');
  expect(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).not.toContain('Z9y8');
  expect(await noHorizontalScroll(page)).toBe(true);
  expect(errors).toEqual([]);
 }finally{await context.close()}
},30000);

it.skipIf(!enabled)('asks for a provider on a plain sk- key and words the 422 for people',async()=>{
 const {context,page,requests}=await open();
 try{
  await page.getByText('Provider access and automation',{exact:true}).click();
  await page.getByLabel('API key',{exact:true}).fill(HEX);
  await page.getByText(/come from OpenAI, DeepSeek or QwenCloud/).waitFor({timeout:2000});
  const save=page.getByRole('button',{name:'Save key',exact:true});
  expect(await save.isDisabled()).toBe(true);
  await page.getByLabel('Credential provider',{exact:true}).selectOption('deepseek');
  await save.click();
  await page.getByText('We could not tell which provider issued this key',{exact:false}).first().waitFor();
  expect(requests).toEqual([{action:'key.save',provider:'deepseek',key:HEX}]);
  expect(await page.locator('body').textContent()).not.toContain('{"error"');
  expect(await page.locator('body').textContent()).not.toContain('news_key_provider_unknown');
 }finally{await context.close()}
},30000);

it.skipIf(!enabled)('shows a red state for a rejected key and the saved last four only',async()=>{
 const {context,page}=await open();
 try{
  await page.getByText('Provider access and automation',{exact:true}).click();
  await page.getByLabel('Credential provider',{exact:true}).selectOption('nvidia');
  await page.getByText('••••n1n2').waitFor();
  await page.getByRole('button',{name:'Check key',exact:true}).click();
  await page.getByText('Key rejected').waitFor();
  await page.getByText(/NVIDIA rejected this key/).waitFor();
 }finally{await context.close()}
},30000);

it.skipIf(!enabled)('validates engine settings inline before saving with the current revision',async()=>{
 const {context,page,requests}=await open();
 try{
  await page.getByText('Provider access and automation',{exact:true}).click();
  const perDay=page.getByLabel('Stories per day',{exact:true});
  expect(await perDay.inputValue()).toBe('30');
  await perDay.fill('99');
  await page.getByText('Enter a whole number from 1 to 60.').waitFor();
  expect(await perDay.getAttribute('aria-invalid')).toBe('true');
  const save=page.getByRole('button',{name:'Save engine settings',exact:true});
  expect(await save.isDisabled()).toBe(true);
  await perDay.fill('12');
  await save.click();
  await page.getByText('Engine settings saved.').waitFor();
  expect(requests).toEqual([{action:'engine.save',settings:{enabled:true,factBriefs:true,aiDrafts:true,dailyStoryLimit:12,perRunLimit:2},expectedRevision:4}]);
  expect(await noHorizontalScroll(page)).toBe(true);
 }finally{await context.close()}
},30000);

it.skipIf(!enabled)('approves or dismisses breaking proposals as the host the server links to the session, after confirmation',async()=>{
 const {context,page,requests}=await open();
 try{
  await page.getByText('Fixture artist wins the award').waitFor();
  expect(await page.getByRole('button',{name:'Clear banner',exact:true}).isEnabled()).toBe(true);
  const approve=page.getByRole('button',{name:'Approve and send',exact:true});
  // No host picker: the server decides who this session approves as.
  expect(await page.getByLabel('Approving host',{exact:true}).count()).toBe(0);
  await page.getByText('You approve as',{exact:false}).waitFor();
  expect(await approve.first().isEnabled()).toBe(true);
  // The draft-only proposal cannot raise the banner.
  expect(await approve.nth(1).isDisabled()).toBe(true);
  await page.getByText('The story is not published yet.',{exact:false}).waitFor();
  const answers=[false,true,true];const dialogs:string[]=[];
  page.on('dialog',dialog=>{dialogs.push(dialog.message());void(answers.shift()?dialog.accept():dialog.dismiss())});
  await approve.first().click();
  expect(requests).toEqual([]);
  await approve.first().click();
  await page.getByText('Push sent to 12 subscribers.',{exact:false}).waitFor();
  expect(dialogs[1]).toContain('approved by Lucy Ogunde');
  await page.getByRole('button',{name:'Dismiss',exact:true}).nth(1).click();
  await page.getByText('Proposal dismissed. Nothing was sent.').waitFor();
  expect(requests).toEqual([{action:'breaking.approve',id:'p-1'},{action:'breaking.reject',id:'p-2'}]);
  const box=await approve.first().boundingBox();expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(await noHorizontalScroll(page)).toBe(true);
 }finally{await context.close()}
},30000);
