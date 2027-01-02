import {browserExecutable,browserAvailable} from './helpers/browser-executable';
import {it,expect} from 'vitest';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {parsePlan} from '@/lib/shared/partnership';

it.skipIf(!browserAvailable)('routes public briefs to a reviewed, private opportunity without an automatic lead write',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client';
  import {LanguageProvider} from './ui/i18n/LanguageProvider';
  import {BookingForm} from './app/_components/BookingForm';
  import BookingsInbox from './app/admin/BookingsInbox';
  import Pipeline from './app/admin/ops/Pipeline';
  const root=createRoot(document.getElementById('app'));
  root.render(<LanguageProvider><BookingForm/></LanguageProvider>);
  window.older=booking=>{
    const rows=[booking];
    const render=()=>root.render(<BookingsInbox rows={[...rows]} cursor="B-TESTONLY2027TOUR01" onChanged={()=>{}} googleClientId="" say={()=>{}} extend={async(kind,value)=>{
      rows.push({...booking,name:kind==='before'?'Earlier request':'Archived contact',id:kind==='before'?'B-EARLIER':value,status:kind==='before'?'new':'closed'});
      render();return true;
    }}/>);
    render();
  };
  window.desk=booking=>root.render(<BookingsInbox rows={[booking]} onChanged={()=>{}} googleClientId="" say={()=>{}} onPlan={id=>root.render(<Pipeline booking={booking}/>)} />);
 `},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','process.env':'{}'},plugins:[{name:'fixture',setup(b){
  b.onResolve({filter:/^next\/navigation$/},()=>({path:'navigation',namespace:'fixture'}));
  b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const usePathname=()=>"/book";'}));
  b.onLoad({filter:/\.css$/},()=>({contents:'export default {};',loader:'js'}));
 }}]});
 const browser=await chromium.launch({executablePath:browserExecutable,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:375,height:780}});
  page.setDefaultTimeout(5500);
  let firstAttempt=true;
  const saved:Record<string,string>[]=[];
  const attempts:string[]=[];
  const leads:{kind:string;data:{partnership:unknown}}[]=[];
  let leadReads=0;
  let leadRows:Record<string,unknown>[]=[];
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;
   if(path==='/api/bookings/capabilities')return route.fulfill({json:{ok:true,contract:'booking-privacy-v2',privateReceipt:true}});
   if(path==='/book')return route.fulfill({contentType:'text/html',body:'<div id="app"></div>'});
   if(path==='/api/bookings'){
    expect(req.headers()['x-booking-receipt']).toBe('private');
    const payload=req.postDataJSON();
    const requestId=payload.requestId;
    expect(requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    attempts.push(requestId);
    if(firstAttempt){firstAttempt=false;return route.fulfill({status:503,json:{error:'booking_unavailable'}})}
    const id='B-'+requestId.replaceAll('-','').toUpperCase();
    saved.push({...payload,id});
    return route.fulfill({json:{ok:true,id,privateStatus:true}});
   }
   if(path==='/api/admin/ops'&&req.method()==='GET'&&url.searchParams.get('view')==='leads'){
    leadReads++;
    // An incomplete response is not an empty verified pipeline. Require the
    // real editor to block until the user retries the complete read.
    return route.fulfill({json:leadReads===1?{ok:true,rows:[]}:{ok:true,rows:leadRows,complete:true}});
   }
   if(path==='/api/admin/ops'&&req.method()==='POST'){
    const request=req.postDataJSON();leads.push(request);
    expect(request.kind).toBe('lead.save');
    const {data:d}=request,plan=parsePlan(d.partnership);expect(plan).not.toBeNull();
    const row={id:101,revision:'a'.repeat(32),name:d.name,org:d.org,phone:d.phone,email:d.email,note:d.note,stage:'new',lost_reason:'',event_id:null,updated_at:'2027-01-01T00:00:00Z',partnership:plan};
    leadRows=[row];
    return route.fulfill({json:{ok:true,row}});
   }
   return route.fulfill({json:{ok:true,rows:[],replies:[]}});
  });
  for(const role of ['referral','agency']){
   await page.goto('http://localhost/book?type=partnership&role='+role);
   await page.addScriptTag({content:bundle.outputFiles[0].text});
   const form=page.locator('form.booking2-form');
   await form.locator('[name="role"]').waitFor();
   if(role==='agency'){
    await form.getByText('Services needed',{exact:false}).click();
    for(const choice of ['Stage, sound and lighting','Dancers and live acts'])await form.getByLabel(choice).check();
   }else{
    expect(await form.locator('[name="programme"]').count()).toBe(0);
    expect(await form.locator('[name="document"]').count()).toBe(0);
   }
   for(const [key,value] of Object.entries({org:'Example organisation',name:'Test Producer',email:'office@example.org',message:'A private meeting request'}))await form.locator('[name="'+key+'"]').fill(value);
   await form.locator('input[type=checkbox][required]').check();
   await form.locator('button[type=submit]').click();
   if(role==='referral'){
    const fallback=form.locator('[role="alert"] a[href^="mailto:"]');
    expect(await fallback.getAttribute('href')).toBe('mailto:admin@urbangangtour.co.ke?subject=Urban%20Gang%20Tour%20enquiry');
    expect(await form.locator('[name="message"]').inputValue()).toBe('A private meeting request');
    await form.locator('button[type=submit]').click();
   }
   await page.locator('.booking-confirmation').waitFor();
   const receipt=page.locator('.booking-confirmation');
   expect(await receipt.locator('strong').textContent()).toBe(saved.at(-1)?.id);
   expect(await receipt.locator('a.button').getAttribute('href')).toBe('/book/status?ref='+saved.at(-1)?.id);
  }
  expect(attempts).toEqual([expect.any(String),attempts[0],expect.any(String)]);
  expect(attempts[2]).not.toBe(attempts[0]);
  expect(saved[0].eventBrief).toContain('School introduction');
  expect(saved[1].eventBrief).toContain('Stage, sound and lighting');
  expect(saved[1].eventBrief).toContain('Dancers and live acts');
  expect(saved[1]).not.toHaveProperty('scope');
  await page.evaluate(row=>Reflect.get(window,'desk')(row),{...saved[1],event_brief:saved[1].eventBrief,status:'new',created_at:'2026-12-01'});
  await page.getByText('Review in pipeline',{exact:false}).click();
  await page.getByText('Lead records unavailable.',{exact:false}).waitFor();
  expect(await page.getByRole('button',{name:'Prepare lead'}).count()).toBe(0);
  expect(leads).toHaveLength(0);
  await page.getByRole('button',{name:'Retry leads'}).click();
  await page.getByRole('button',{name:'Prepare lead'}).click();
  expect(leads).toHaveLength(0);
  await page.getByText('Save lead',{exact:true}).click();
  await expect.poll(()=>leads.length).toBe(1);
  await page.getByRole('button',{name:'Open linked lead'}).waitFor();
  await page.getByText('Saved and verified.',{exact:false}).waitFor();
  expect(leadReads).toBeGreaterThanOrEqual(4);
  expect(leads).toHaveLength(1);
  expect(leads[0].kind).toBe('lead.save');
  expect(parsePlan(leads[0].data.partnership)).toMatchObject({related:saved[1].id,programme:'Agency production'});
  expect(JSON.stringify(leads)).not.toContain('private meeting');
  await page.evaluate(()=>Reflect.get(window,'older')({name:'Latest',email:'fixture@example.test',id:'B-TESTONLY2027TOUR01',type:'School Booking',status:'new',created_at:'2026-12-01'}));
  await page.getByRole('button',{name:'Load older enquiries'}).click();
  await page.getByText('Earlier request',{exact:true}).first().waitFor();
  const ref='C-'+'a'.repeat(40);
  await page.getByLabel('Search bookings').fill(ref.toUpperCase());
  await page.getByRole('button',{name:'Find reference in all enquiries'}).click();
  await page.getByText('Reference '+ref,{exact:true}).waitFor();
  expect(await page.getByLabel('Booking status').inputValue()).toBe('closed');
 }finally{await browser.close()}
},30000);
