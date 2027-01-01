import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {BOOKING_DRAFT_TTL,BOOKING_DRAFT_KEY,BOOKING_ATTEMPT_KEY,LEGACY_DRAFT_KEY,LEGACY_REQUEST_KEY,bookingDraftFields,readBookingDraft,saveBookingDraft,clearBookingDraft,readBookingAttempt,saveBookingAttempt,clearBookingAttempt,prepareBookingAttempt,firstAttemptRejected,type BookingDraft} from '@/lib/client/booking-draft';
import {INSTALL_VISIT_KEY,currentInstallSection,recordInstallSection,currentInstallOffer} from '@/lib/client/install-offer';
import {catalogueProblems,formatMessage} from '@/lib/i18n/messages';
import {bookingDraftMessages} from '@/ui/i18n/catalogues/booking-draft';
import {appMessages} from '@/ui/i18n/catalogues/app';

function memory(){
 const data=new Map<string,string>();
 return {data,getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value)},removeItem:(key:string)=>{data.delete(key)}};
}
const cryptoApi=webcrypto as unknown as Crypto;
const now=1000000;
const fixture=():BookingDraft=>({...Object.fromEntries(Object.keys(bookingDraftFields).map(key=>[key,''])),name:'Fixture User',email:'fixture@example.invalid',type:'School Booking',schoolContactConfirmed:true} as BookingDraft);

describe('booking drafts and explicit retry identity',()=>{
 it('keeps bounded fields only and never restores consent, then expires at exactly 30 minutes',()=>{
  const storage=memory(),draft=fixture();
  saveBookingDraft(storage,{...draft,message:'x'.repeat(3100)},now+BOOKING_DRAFT_TTL);
  const saved=readBookingDraft(storage,now);
  expect(saved?.draft.name).toBe(draft.name);
  expect(saved?.draft.message?.length).toBe(3000);
  expect(saved?.draft.schoolContactConfirmed).toBeUndefined();
  expect(storage.data.get(BOOKING_DRAFT_KEY)).not.toContain('schoolContactConfirmed');
  expect(readBookingDraft(storage,now+BOOKING_DRAFT_TTL)).toBeNull();
  expect(storage.data.has(BOOKING_DRAFT_KEY)).toBe(false);
 });
 it('rejects future or corrupt expiration and old unbounded raw drafts',()=>{
  const storage=memory();
  storage.setItem(BOOKING_DRAFT_KEY,JSON.stringify({expires:now+BOOKING_DRAFT_TTL+1,draft:fixture()}));
  expect(readBookingDraft(storage,now)).toBeNull();
  storage.setItem(LEGACY_DRAFT_KEY,JSON.stringify(fixture()));
  storage.setItem(LEGACY_REQUEST_KEY,'8da496b3-abc1-42dc-a10f-542cd12070d4');
  const legacy=readBookingAttempt(storage);
  expect(legacy?.fingerprint).toBeNull();
  expect(storage.data.has(LEGACY_DRAFT_KEY)).toBe(false);
  expect(storage.data.has(LEGACY_REQUEST_KEY)).toBe(false);
  expect(storage.data.get(BOOKING_ATTEMPT_KEY)).not.toContain('fixture@example.invalid');
 });
 it('retries same payload with same ID and blocks changed or unbound legacy attempts',async()=>{
  const original=JSON.stringify({name:'Fixture User',email:'fixture@example.invalid',privacyAccepted:true,schoolContactConfirmed:true});
  const attempt=await prepareBookingAttempt(null,original,cryptoApi);
  expect(attempt?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(await prepareBookingAttempt(attempt,original,cryptoApi)).toEqual(attempt);
  expect(await prepareBookingAttempt(attempt,original.replace('Fixture User','Other User'),cryptoApi)).toBeNull();
  expect(await prepareBookingAttempt({requestId:attempt!.requestId,fingerprint:null},original,cryptoApi)).toBeNull();
 });
 it('clears PII without discarding an unconfirmed request; successful completion clears both',async()=>{
  const storage=memory(),draft=fixture();
  const attempt=(await prepareBookingAttempt(null,JSON.stringify(draft),cryptoApi))!;
  saveBookingDraft(storage,draft,now+BOOKING_DRAFT_TTL);saveBookingAttempt(storage,attempt);
  clearBookingDraft(storage);
  expect(readBookingDraft(storage,now)).toBeNull();
  expect(readBookingAttempt(storage)).toEqual(attempt);
  expect(storage.data.get(BOOKING_ATTEMPT_KEY)).not.toContain('Fixture User');
  clearBookingAttempt(storage);expect(readBookingAttempt(storage)).toBeNull();
 });
 it('does not classify ambiguous failure or duplicate conflict as a definite first rejection',()=>{
  expect(firstAttemptRejected(503,'booking_unavailable')).toBe(false);expect(firstAttemptRejected(409,'request_details_changed')).toBe(false);
  expect(firstAttemptRejected(400,'school_contact_confirmation_required')).toBe(true);
  expect(firstAttemptRejected(403,'bad_origin')).toBe(true);expect(firstAttemptRejected(429,'too_many_requests')).toBe(true);
 });
 it('survives denied session storage without an auto-submit or a consent bypass',()=>{
  const storage={getItem(){throw Error('denied')},setItem(){throw Error('denied')},removeItem(){throw Error('denied')}};
  expect(readBookingDraft(storage,now)).toBeNull();expect(readBookingAttempt(storage)).toBeNull();
  expect(()=>saveBookingDraft(storage,fixture(),now+BOOKING_DRAFT_TTL)).not.toThrow();
  expect(saveBookingAttempt(storage,{requestId:'8da496b3-abc1-42dc-a10f-542cd12070d4',fingerprint:'a'.repeat(64)})).toBe(false);
  const legacy=memory();legacy.setItem(LEGACY_REQUEST_KEY,'8da496b3-abc1-42dc-a10f-542cd12070d4');const blocked={...legacy,setItem(){throw Error('denied')}};expect(readBookingAttempt(blocked)?.fingerprint).toBeNull();expect(legacy.data.has(LEGACY_REQUEST_KEY)).toBe(true);
  const source=readFileSync('app/_components/BookingForm.tsx','utf8');
  expect(source).toContain("if(!privacyAccepted||(school&&!form.schoolContactConfirmed))return;");
  expect(source).toContain('if(!attempt){setError(');
  expect(source).toContain('if(!hadAttempt&&firstAttemptRejected');
  expect(source.indexOf('if(!saveBookingAttempt(bookingStorage(),attempt))')).toBeGreaterThan(0);expect(source.indexOf('if(!saveBookingAttempt(bookingStorage(),attempt))')).toBeLessThan(source.indexOf("fetchWithTimeout('/api/bookings'"));
 });
});

describe('current app installation offer',()=>{
 const ready={path:'/gallery',publicSections:2,hasPrompt:true,online:true,installed:false,dirty:false,dismissed:false,panelOpen:false,popupShown:false};
 it('records at most two coarse public landing destinations and no private URL data',()=>{
  const storage=memory();
  expect(recordInstallSection(storage,'/')).toBe(1);
  expect(recordInstallSection(storage,'/')).toBe(1);
  expect(recordInstallSection(storage,'/book?private=1')).toBe(0);
  expect(recordInstallSection(storage,'/gallery')).toBe(2);
  expect(recordInstallSection(storage,'/events')).toBe(2);
  expect(JSON.parse(storage.data.get(INSTALL_VISIT_KEY)!)).toEqual(['/','/gallery']);
  for(const path of ['/news','/admin','/book','/checkout','/cart','/my-tickets','/account','/shop/item','/gallery/school-id','/events/example'])expect(currentInstallSection(path)).toBeNull();
 });
 it('never prompts without browser capability, a current public route, safe state and two sections',()=>{
  expect(currentInstallOffer(ready)).toBe(true);
  for(const override of [{publicSections:1},{hasPrompt:false},{online:false},{installed:true},{dirty:true},{dismissed:true},{panelOpen:true},{popupShown:true},{path:'/news'},{path:'/book'}])expect(currentInstallOffer({...ready,...override})).toBe(false);
  expect(recordInstallSection(null,'/')).toBe(0);
 });
 it('uses current translated UGT guidance and no legacy breaking-news wording',()=>{
  expect(catalogueProblems(bookingDraftMessages)).toEqual([]);expect(catalogueProblems(appMessages)).toEqual([]);
  for(const locale of ['en','sw','fr','es','zh-Hans','ru'] as const){expect(formatMessage(bookingDraftMessages,locale,'uncertain').fallback).toBe(false);expect(formatMessage(appMessages,locale,'install.notNow').fallback).toBe(false)}
  const source=readFileSync('app/_components/InstallableApp.tsx','utf8');
  expect(source).not.toContain('Install Urban News');
  expect(source).not.toContain('Open Breaking News');
  expect(source).toContain("t('page.title')");
 });
});
