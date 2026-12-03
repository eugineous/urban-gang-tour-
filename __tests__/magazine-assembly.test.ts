import {describe,expect,it,vi} from 'vitest';
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn(),qSchema:vi.fn(),db:()=>null}));
import {assembleIssue,applyCopy,type IssueSources,type SourceStory} from '@/lib/server/magazine/build';
import {templateCopy,writeIssueCopy,type CopyWriter} from '@/lib/server/magazine/copy';
import {magazineImage} from '@/lib/server/magazine/images';
import {magazineHtml,slideHtml} from '@/lib/server/magazine/layout';
import {MAGAZINE_BYLINE,SLIDE_MAX,SLIDE_MIN,issueWindow,pageCount,previousIssueId,publicIssue,type MagazineIssue} from '@/lib/shared/magazine';
import type {PublicEvent} from '@/lib/server/public-events';

const story=(slug:string,over:Partial<SourceStory>={}):SourceStory=>({slug,headline:'Headline for '+slug,dek:'A short dek about '+slug+' for readers.',body:['First paragraph of '+slug+' with enough words to count as a paragraph.','Second paragraph of '+slug+' that adds context for readers.'],section:'music',image:'/media/admin-stories/'+'a'.repeat(64)+'/'+slug+'.jpg',imageAlt:slug+' photo',imageRights:'owned',country:'KE',author:'Eugine Micah',publishedAt:'2026-11-10T09:00:00.000Z',urbanNews:true,reads:0,...over});
const event=(slug:string,date:string,status='published'):PublicEvent=>({id:slug,slug,kind:'ticketed',name:'Event '+slug,status,eventDate:date,dateLabel:date,eventTime:'',venue:'KICC',city:'Nairobi',image:'/media/admin-events/'+'b'.repeat(64)+'/'+slug+'.jpg',description:'',accent:'',logo:'',testimonial:'',priority:0,tiers:[],sellable:true,onlineCheckoutAvailable:true});
function fixture():IssueSources{
 return {
  stories:[
   story('kenya-most-read',{reads:900}),
   story('kenya-second',{reads:400,image:'https://evil.example/photo.jpg'}),
   story('uganda-story',{country:'UG',reads:700,section:'screen'}),
   story('global-story',{country:'US',reads:650,imageRights:'none'}),
   story('top-no-5-ke-apple-music-chart-abcd1234',{reads:999}),
   story('old-october',{reads:5000,publishedAt:'2026-10-31T20:59:59.000Z'}),
   story('december-early',{reads:5000,publishedAt:'2026-11-30T21:00:00.000Z'}),
   story('Bad Slug!',{reads:10000}),
  ],
  charts:[{market:'UG',artist:'B',track:'Two',peak:1,daysOn:9},{market:'KE',artist:'A',track:'One',peak:2,daysOn:20},{market:'KE',artist:'C',track:'Three',peak:1,daysOn:3}],
  events:[event('recap-1','2026-11-20','completed'),event('next-1','2026-12-12'),event('next-far','2027-03-01'),event('draft-ish','2026-12-20','cancelled')],
 };
}

describe('issue assembly from our own published stories',()=>{
 it('covers exactly the previous Nairobi month on the 1st',()=>{
  expect(previousIssueId(Date.parse('2026-12-01T00:30:00+03:00'))).toBe('2026-11');
  expect(previousIssueId(Date.parse('2027-01-01T05:00:00+03:00'))).toBe('2026-12');
  expect(issueWindow('2026-11')).toEqual({start:'2026-10-31T21:00:00.000Z',end:'2026-11-30T21:00:00.000Z'});
 });
 it('ranks by reads then recency per edition, keeps chart stories separate and drops out-of-month rows',()=>{
  const a=assembleIssue('2026-11',fixture());
  expect(a.storyCount).toBe(5);
  expect(a.sections.coverStory?.slug).toBe('kenya-most-read');
  expect(a.sections.coverStory?.body.length).toBe(2);
  const byEdition=Object.fromEntries(a.sections.features.editions.map(e=>[e.edition,e.stories.map(s=>s.slug)]));
  expect(byEdition).toEqual({kenya:['kenya-second'],'east-africa':['uganda-story'],global:['global-story']});
  expect(a.sections.charts.stories.map(s=>s.slug)).toEqual(['top-no-5-ke-apple-music-chart-abcd1234']);
  expect(a.sections.charts.rows.map(r=>r.track)).toEqual(['Three','One','Two']);
  expect(a.sections.events.recap.map(e=>e.slug)).toEqual(['recap-1']);
  expect(a.sections.events.upcoming.map(e=>e.slug)).toEqual(['next-1']);
  expect(a.sections.letter.byline).toBe(MAGAZINE_BYLINE);
 });
 it('prints only images we hold rights to, each with a credit',()=>{
  const a=assembleIssue('2026-11',fixture());
  const all=[a.sections.coverStory!,...a.sections.features.editions.flatMap(e=>e.stories)];
  for(const s of all){expect(s.image?.src.startsWith('/')).toBe(true);expect(s.image?.credit).toBeTruthy()}
  // An external photo and a snapshot without image rights fall back to our edition card.
  expect(all.find(s=>s.slug==='kenya-second')?.image?.src).toBe('/news-cards/kenya-v1-4x3.jpg');
  expect(all.find(s=>s.slug==='global-story')?.image?.src).toBe('/news-cards/global-v1-4x3.jpg');
  expect(magazineImage('https://other-publisher.example/a.jpg','x','x')).toBeNull();
  expect(magazineImage('/news/photos/not-in-library.webp','x','x')).toBeNull();
  expect(magazineImage('/news/photos/tiwa-savage-960.webp','x','x')?.credit).toMatch(/^Photo: MTV International \(CC BY 3\.0\)$/);
  expect(magazineImage('/media/../secret.pdf','x','x')).toBeNull();
 });
 it('falls back to a complete template-written issue when no AI key is configured',async()=>{
  const a=assembleIssue('2026-11',fixture());
  const copy=await writeIssueCopy(a.copyInput,null);
  expect(copy.source).toBe('template');
  expect(copy.letter.length).toBeGreaterThanOrEqual(3);
  expect(copy.headline).toBe('Headline for kenya-most-read');
  expect(copy.coverLines.length).toBeGreaterThanOrEqual(2);
 });
 it('uses the provider chain for letter, cover lines and intros, only with our own stories as owned evidence',async()=>{
  const a=assembleIssue('2026-11',fixture());
  const seen:string[][]=[];
  const writer:CopyWriter=async(input)=>{
   seen.push(input.evidence.map(e=>e.url));
   expect(input.evidence.every(e=>e.rights==='owned'&&e.url.startsWith('https://urbangangtour.co.ke/'))).toBe(true);
   if(input.headline.startsWith('Cover lines'))return {provider:'anthropic',draft:{...input,headline:'Lines',dek:'',body:['Short line one here','Short line two here','Short line three here']}};
   return {provider:'anthropic',draft:{...input,headline:'November belonged to the city',dek:'The month in Urban News, from the editors who lived it.',body:['Paragraph one of the letter, warm and confident.','Paragraph two of the letter, with the month in view.']}};
  };
  const copy=await writeIssueCopy(a.copyInput,writer);
  expect(copy.source).toBe('ai');expect(copy.provider).toBe('anthropic');
  expect(copy.headline).toBe('November belonged to the city');
  expect(copy.coverLines).toEqual(['Short line one here','Short line two here','Short line three here']);
  expect(seen.length).toBeGreaterThanOrEqual(4);
 });
 it('keeps template text for any part whose provider call fails',async()=>{
  const a=assembleIssue('2026-11',fixture());
  const copy=await writeIssueCopy(a.copyInput,async()=>{throw Error('provider_unavailable')});
  expect(copy).toEqual(templateCopy(a.copyInput));
 });
});

function issueOf(sources=fixture()):MagazineIssue{
 const a=assembleIssue('2026-11',sources),{cover,sections}=applyCopy(a,templateCopy(a.copyInput));
 return {id:'2026-11',title:'Urban News Magazine: November 2026',monthLabel:'November 2026',cover,sections,priceKes:200,status:'published',pdfKey:'magazine-private/2026-11/issue-'+'c'.repeat(32)+'.pdf',pdfBytes:1,slides:[{n:1,key:'magazine-private/2026-11/slide-01-'+'d'.repeat(32)+'.jpg',bytes:1}],copySource:'template',copyProvider:null,instagram:null,autoPublish:true,titleLocked:false,revision:2,createdAt:'',updatedAt:'',publishedAt:null};
}
describe('layout and carousel',()=>{
 it('renders 6 to 10 slides ending with the buy slide',()=>{
  for(const sources of [fixture(),{...fixture(),charts:[],events:[],stories:fixture().stories.slice(0,3)}]){
   const slides=slideHtml(issueOf(sources));
   expect(slides.length).toBeGreaterThanOrEqual(SLIDE_MIN);expect(slides.length).toBeLessThanOrEqual(SLIDE_MAX);
   expect(slides.map(s=>s.n)).toEqual(slides.map((_,i)=>i+1));
   expect(slides.at(-1)!.html).toContain('Buy the full issue at urbangangtour.co.ke/magazine');
   expect(slides[0].html).toContain('width:1080px;height:1350px');
  }
 });
 it('escapes story text and only loads first-party images',()=>{
  const sources=fixture();sources.stories[0]={...sources.stories[0],headline:'<script>alert(1)</script> & co'};
  const html=magazineHtml(issueOf(sources));
  expect(html).not.toContain('<script>');expect(html).toContain('&lt;script&gt;');
  const srcs=[...html.matchAll(/src="([^"]+)"/g)].map(m=>m[1]);
  expect(srcs.length).toBeGreaterThan(0);
  expect(srcs.every(src=>src.startsWith('https://urbangangtour.co.ke/'))).toBe(true);
  expect((html.match(/class="page/g)||[]).length).toBe(pageCount(issueOf(sources)));
 });
 it('public projection exposes no storage keys',()=>{
  const view=JSON.stringify(publicIssue(issueOf()));
  expect(view).not.toContain('magazine-private');expect(view).not.toContain('pdfKey');
  expect(view).toContain('/api/magazine/2026-11/slides/1');
 });
});
