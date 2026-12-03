import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
vi.mock('next/navigation',()=>({usePathname:()=>'/advertise'}));
import AdvertisePage,{metadata} from '@/app/advertise/page';
import {metadata as editorialMeta} from '@/app/editorial-policy/page';
import {ADVERTISING_LIMITS,EMPTY_ADVERTISING_DRAFT,advertisingEnquiryBody,advertisingError} from '@/app/advertise/enquiry';
import {parseContactEnquiry} from '@/lib/server/contact-enquiries';
import {GET as adsTxt} from '@/app/ads.txt/route';

afterEach(()=>vi.unstubAllEnvs());

describe('/advertise page',()=>{
  it('has its own title, description and absolute canonical',()=>{
    expect(metadata.alternates?.canonical).toBe('https://urbangangtour.co.ke/advertise');
    expect(metadata.title).toBe('Advertise with Urban News and Urban Gang Tour');
    expect(metadata.title).not.toBe(editorialMeta.title);
    expect(String(metadata.description)).toMatch(/rate card/);
    expect(metadata.openGraph).toMatchObject({url:'https://urbangangtour.co.ke/advertise'});
  });
  it('server-renders the real formats and standards without invented prices, audience numbers or a mailto box',()=>{
    const html=renderToStaticMarkup(createElement(AdvertisePage));
    for(const text of ['Sponsored tile','In-story placement','Site announcement','Ask for our rate card','No gambling or adult content','Never in checkout or tickets','Eugine Micah','Lucy Ogunde','Hype Ola'])expect(html).toContain(text);
    expect(html).toContain('id="enquiry"');
    expect(html).not.toContain('mailto:');
    // No prices, audience counts or invented advertisers.
    expect(html).not.toMatch(/KES|Ksh|USD|\$\s?\d|\d[\d,.]*\s?(?:k|m)?\s?(?:readers|visitors|views|impressions|followers|monthly)/i);
    expect(html).not.toMatch(/tushinde|betika|sportpesa/i);
    // Legal facts the owner has not supplied are not invented.
    expect(html).not.toMatch(/registration number|registered office|P\.O\. Box|PVT|Ltd\b/i);
    expect(html).toContain('href="/editorial-policy"');
  });
  it('posts the form to the existing rate-limited /api/contact endpoint',()=>{
    const source=readFileSync('app/advertise/AdvertiseEnquiry.tsx','utf8');
    expect(source).toContain("fetchWithTimeout('/api/contact'");
    expect(source).not.toMatch(/\/api\/advertis/);
  });
});

describe('advertising enquiry body',()=>{
  const draft={...EMPTY_ADVERTISING_DRAFT,name:'  Amani Fixture ',email:'Amani@Example.test',organisation:'Fixture Records',promoting:'A music release',placements:['Sponsored tile','In-story placement','Injected choice'],timing:'March',message:'We would like to promote a new single for two weeks.'};
  it('matches the contact endpoint schema exactly and is accepted by its parser',()=>{
    const body=advertisingEnquiryBody(draft,'fixture-request-0000000000001','');
    expect(Object.keys(body).sort()).toEqual(['email','message','name','privacyAccepted','requestId','subject','website']);
    const parsed=parseContactEnquiry(body as never);
    expect(parsed.enquiry.subject).toBe('Advertising enquiry: Fixture Records');
    expect(parsed.enquiry.message).toContain('Placements of interest: Sponsored tile, In-story placement');
    expect(parsed.enquiry.message).not.toContain('Injected choice');
    expect(parsed.enquiry.message).toContain('Promoting: A music release');
    expect(parsed.enquiry.name).toBe('Amani Fixture');
  });
  it('stays inside the endpoint limits for the longest allowed input',()=>{
    const long={...draft,name:'n'.repeat(500),organisation:'o'.repeat(500),timing:'t'.repeat(500),message:'m'.repeat(9000)};
    const body=advertisingEnquiryBody(long,'fixture-request-0000000000002');
    expect(body.name.length).toBeLessThanOrEqual(ADVERTISING_LIMITS.name);
    expect(body.subject.length).toBeLessThanOrEqual(150);
    expect(body.message.length).toBeLessThanOrEqual(3000);
    expect(()=>parseContactEnquiry(body as never)).not.toThrow();
  });
  it('keeps the honeypot so the endpoint can reject bots',()=>{
    expect(()=>parseContactEnquiry(advertisingEnquiryBody(draft,'fixture-request-0000000000003','http://spam.test') as never)).toThrow('invalid_submission');
  });
  it('maps endpoint errors to reader copy',()=>{
    expect(advertisingError('too_many_requests')).toMatch(/ten minutes/);
    expect(advertisingError('unknown')).toMatch(/try again/);
  });
});

describe('ads.txt',()=>{
  it('serves 200 text/plain with the Google seller line once the publisher is configured',async()=>{
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT','ca-pub-1234567890123456');
    const response=await adsTxt();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  });
  it('publishes no seller line until the owner configures one',async()=>{
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT','');
    const response=await adsTxt();
    expect(await response.text()).not.toContain('google.com');
  });
});
