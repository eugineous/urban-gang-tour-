import {describe,expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {cleanNewsParagraph,cleanNewsText,decodeNewsEntities,blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import ArticleText from '@/app/_components/ArticleText';

const feed=vi.hoisted(()=>({items:[] as Record<string,unknown>[]}));
vi.mock('@/app/_lib/public-news-list',()=>({getPublicNewsList:async()=>feed.items}));
vi.mock('@/lib/server/urban-news-mode',()=>({urbanNewsEnabled:()=>true}));
import {GET as rss} from '@/app/feed.xml/route';

const html=(paragraph:string)=>renderToStaticMarkup(createElement(ArticleText,{paragraph}));
const visibleText=(markup:string)=>markup.replace(/<[^>]+>/g,'');

describe('one sanitizer for reader-facing story text',()=>{
 it('cleans real bad headline samples from the feed',()=>{
  expect(cleanNewsText('**Sauti Sol** reunite for Nairobi show')).toBe('Sauti Sol reunite for Nairobi show');
  expect(cleanNewsText('Nyashinski &amp; Khaligraph drop joint single')).toBe('Nyashinski & Khaligraph drop joint single');
  expect(cleanNewsText('Bien&#8217;s new album tops charts')).toBe('Bien’s new album tops charts');
  expect(cleanNewsText('Otile Brown&#39;s tour')).toBe('Otile Brown\'s tour');
  expect(cleanNewsText('<b>Breaking:</b> Harmonize lands in Nairobi')).toBe('Breaking: Harmonize lands in Nairobi');
  expect(cleanNewsText('Diamond&amp;#39;s label signs new act')).toBe('Diamond\'s label signs new act');
  expect(cleanNewsText('__Exclusive__ interview with *Bensoul*')).toBe('Exclusive interview with Bensoul');
  expect(cleanNewsText('## Kenyan drill rises <script>alert(1)</script>')).toBe('Kenyan drill rises');
  expect(cleanNewsText('See [the clip](https://example.com/x) &nbsp; now **')).toBe('See the clip now');
  expect(cleanNewsText('Kenya&#x2019;s &quot;Gengetone&quot; era<br/>returns')).toBe('Kenya’s "Gengetone" era returns');
 });
 it('keeps legitimate characters and words untouched',()=>{
  expect(cleanNewsText('Nairobi’s top 10 — 2026 edition (part 2)')).toBe('Nairobi’s top 10 — 2026 edition (part 2)');
  expect(cleanNewsText('snake_case_name and 5 < 6')).toBe('snake_case_name and 5 < 6');
  expect(decodeNewsEntities('&unknown; stays')).toBe('&unknown; stays');
  expect(cleanNewsText(undefined)).toBe('');
 });
 it('renders article paragraphs with supported markdown and no leftover marks',()=>{
  const bold=html('**Sauti Sol** said the show &amp; tour would go ahead.');
  expect(bold).toContain('<strong>Sauti Sol</strong>');expect(bold).toContain('show &amp; tour');expect(visibleText(bold)).not.toMatch(/\*\*|&amp;amp;|&#/);
  const tags=html('<p>The <b>artist</b> confirmed&#8217; plans</p>');
  expect(tags).toBe('<p lang="en-KE">The artist confirmed’ plans</p>');
  const stray=html('A __half-open marker and ** stray stars with *emphasis* here');
  expect(visibleText(stray)).toBe('A half-open marker and stray stars with emphasis here');
  expect(html('## Heading with &amp;')).toBe('<h2 lang="en-KE">Heading with &amp;</h2>');
  expect(html('[Nation](https://nation.africa/story) reported it.')).toContain('<a href="https://nation.africa/story" rel="noopener noreferrer">Nation</a>');
  expect(html('[bad](javascript:alert(1)) text')).not.toContain('javascript:');
  expect(html('<script>x()</script>')).toBe('');
  expect(cleanNewsParagraph('- one\n- two')).toBe('- one\n- two');
 });
 it('applies the same cleaning to feed.xml titles, descriptions and categories',async()=>{
  feed.items=[{path:'/news/a',headline:'**Bien** &amp; friends',description:'<b>Live</b> at KICC&#8217;s lawn',section:'__music__',datePublished:'2026-12-01T10:00:00Z',image:''}];
  const xml=await (await rss()).text();
  expect(xml).toContain('<title>Bien &amp; friends</title>');
  expect(xml).toContain('<description>Live at KICC’s lawn</description>');
  expect(xml).toContain('<category>music</category>');
  expect(xml).not.toMatch(/\*\*|&amp;amp;|&lt;b&gt;|&#8217;/);
 });
 it('blocks gambling and adult material, including Tushinde Bingo',()=>{
  expect(blockedNewsMaterial('Win big with Tushinde Bingo tonight')).toBe(true);
  expect(blockedNewsMaterial('New SportPesa jackpot')).toBe(true);
  expect(blockedNewsMaterial('Sauti Sol announce tour dates')).toBe(false);
 });
 it('does not hide ordinary stories that use "shabiki" (fan) or mention the DV lottery',()=>{
  for(const text of ['Mashabiki wa Sauti Sol walijaa uwanjani','Shabiki wa Harambee Stars aeleza safari yake','DV lottery results are out for Kenyan applicants','The US green card lottery opens next month']){
   expect(blockedNewsMaterial(text)).toBe(false);
  }
  for(const text of ['Tushinde Bingo','Betway Kenya launches new offer','Play now on Shabiki.com','Shabiki bet tips','Lotto draw tonight']){
   expect(blockedNewsMaterial(text)).toBe(true);
  }
 });
});
