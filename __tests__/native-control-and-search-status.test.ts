import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import SiteSearch from '@/app/_components/SiteSearch';
import type {SiteSearchResult} from '@/lib/shared/site-search';

describe('explicit native controls and reliable search states',()=>{
 it('preserves native GET actions and keyboard submit in both gallery searches',()=>{
  const photos=readFileSync('app/_components/TourPhotoStream.tsx','utf8');
  const films=readFileSync('app/gallery/page.tsx','utf8');
  expect(photos).toContain('method="get" action="/gallery#latest-published-photos"');
  expect(photos).toContain('<button type="submit">{t(\'findPhotos\')}</button>');
  expect(films).toContain('method="get" action="/gallery#latest-published-films"');
  expect(films).toContain('<button type="submit">Search</button>');
 });
 it('keeps gate event selection an actual form submission under the single AppShell main landmark',()=>{
  const app=readFileSync('app/admin/gate/GateApp.tsx','utf8');
  const event=readFileSync('app/admin/gate/GateEvent.tsx','utf8');
  expect(app).not.toMatch(/<main\b/);
  expect(app).toContain("<div style={{...wrap,overflowY:'auto'}}><GateEvent start={setSelection}/></div>");
  expect(event).toContain('onSubmit={e=>{e.preventDefault();if(validId(id))start(');
  expect(event).toMatch(/<button type="submit"[^\n]+disabled=\{!validId\(id\)\}>Start checking tickets<\/button>/);
 });
 function render(query:string,unavailable:boolean,results:SiteSearchResult[]=[]){
  return renderToStaticMarkup(createElement(SiteSearch,{query,unavailable,results}));
 }
 it('reports definitive absence only after complete search',()=>{
  expect(render('unknown',false)).toContain('No matching results.');
  expect(render('unknown',true)).not.toContain('No matching results.');
  expect(render('unknown',true)).toContain('Live listings may be missing.');
 });
 it('preserves indexed matches despite unavailable live data and prompts for an empty query',()=>{
  const partial=render('Loreto',true,[{group:'albums',items:[{href:'/gallery/school-loreto',title:'Loreto Kiambu Girls',description:'School visit'}]}]);
  expect(partial).toContain('Live listings may be missing.');
  expect(partial).toContain('/gallery/school-loreto');
  expect(partial).not.toContain('No matching results.');
  expect(render('',false)).toContain('Enter a name, topic, event or product.');
 });
});
