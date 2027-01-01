import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi} from 'vitest';
vi.mock('@/lib/server/website-content',()=>({readWebsiteContent:vi.fn(async()=>null)}));
vi.mock('@/app/_lib/jsonld',()=>({structuredDataForPath:()=>({})}));
vi.mock('@/app/_lib/seo',()=>({metadataForPathDynamic:async()=>({})}));
vi.mock('@/app/_components/RenderedPage',()=>({RenderedPage:()=>null}));
import Page from '@/app/about/page';
import {readWebsiteContent} from '@/lib/server/website-content';
describe('About public reconstruction',()=>{
 it('serves an owned story with real host, service and gallery links, without retired routes',async()=>{
  const html=renderToStaticMarkup(await Page());
  expect(html).toContain('We move <span>different.</span>');
  expect(html).toContain('Eugine Micah');
  expect(html).toContain('Lucy Ogunde');
  for(const href of ['/experiences/schools','/experiences/production','/partnerships','/gallery','/book','/author/eugine-micah','/author/lucy-ogunde','/events?period=past'])expect(html).toContain('href="'+href.replace('&','&amp;')+'"');
  expect(html).not.toContain('href="/experience"');
  expect(html).not.toContain('/gallery/urban-news');
  expect(html).toContain('supervision');
  expect(html.match(/<h1/g)).toHaveLength(1);
 });
 it('preserves published CMS title, summary, body and image rather than ignoring owner edits',async()=>{
  vi.mocked(readWebsiteContent).mockResolvedValueOnce({title:'Owner title',summary:'Owner summary',body:['Owner paragraph'],image:'/assets/gal/campus-rave.jpg',faqs:[]});
  const html=renderToStaticMarkup(await Page());
  for(const value of ['Owner title','Owner summary','Owner paragraph','/assets/gal/campus-rave.jpg'])expect(html).toContain(value);
 });
});
