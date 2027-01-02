import {expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
const f=vi.hoisted(()=>({get:vi.fn(),schema:vi.fn()}));
vi.mock('@/lib/server/docgen',()=>({ensureDocgenSchema:f.schema,getDocumentBySerial:f.get,DOC_TYPES:{certw:{label:'Winner Certificate'},certp:{label:'Participation Certificate'},spass:{label:'Student Pass'},rel:{label:'Talent Media Release'},cons:{label:'Parental Consent Letter'}},isOperationalDoc:()=>false}));
vi.mock('next/navigation',()=>({notFound:()=>{throw Error('not_found')}}));
import VerifyPage from '@/app/verify/[serial]/page';
const render=async(type:string,status:string,pdf_url='',png_url='')=>{
 f.get.mockResolvedValue({type,status,serial:'UGT-CERTW-27-001',issued_to:'PRIVATE PUPIL',event:'PRIVATE SCHOOL',void_reason:'PRIVATE REASON',pdf_url,png_url,created_at:'2027-01-01'});
 return renderToStaticMarkup(await VerifyPage({params:Promise.resolve({serial:'UGT-CERTW-27-001'})}));
};
it('public school document verification never exposes identifying rows or reasons',async()=>{
 for(const type of ['certw','certp','spass','rel','cons']){
  const html=await render(type,'final','/media/documents/fixture.pdf','/media/documents/fixture.png');
  for(const secret of ['PRIVATE PUPIL','PRIVATE SCHOOL','PRIVATE REASON'])expect(html).not.toContain(secret);
  expect(html).toContain('UGT-CERTW-27-001');
 }
});
it('reserved, unknown and backend failure records do not appear verified or absent',async()=>{
 expect(await render('certw','final')).toContain('Verification incomplete');
 expect(await render('certw','pending','/media/documents/fixture.pdf','/media/documents/fixture.png')).toContain('Verification incomplete');
 const cancelled=await render('certw','void');expect(cancelled).not.toContain('PRIVATE REASON');expect(cancelled).toContain('Document cancelled');
 f.get.mockRejectedValueOnce(Error('private database failure'));
 const unavailable=renderToStaticMarkup(await VerifyPage({params:Promise.resolve({serial:'UGT-CERTW-27-001'})}));
 expect(unavailable).toContain('Verification temporarily unavailable');expect(unavailable).not.toContain('private database failure');
 expect(f.schema).not.toHaveBeenCalled();
});
