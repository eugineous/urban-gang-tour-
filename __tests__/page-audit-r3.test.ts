// Release 3 page audit: retired aliases redirect, newsroom trust pages are listed once.
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';

vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn()}));
vi.mock('@/app/_lib/blog',()=>({getBlogPosts:async()=>[]}));

import sitemap from '@/app/sitemap';
import EditorialPolicy,{metadata as policyMeta} from '@/app/editorial-policy/page';
import Corrections,{metadata as correctionsMeta} from '@/app/corrections/page';

it('lists /editorial-policy and /corrections exactly once and never a retired alias',async()=>{
 const urls=(await sitemap()).map(page=>page.url);
 for(const path of ['/editorial-policy','/corrections','/about','/contact-us'])expect(urls.filter(url=>url==='https://urbangangtour.co.ke'+path)).toHaveLength(1);
 for(const path of ['/the-gang','/shop/available'])expect(urls).not.toContain('https://urbangangtour.co.ke'+path);
});

it('keeps permanent redirects for the removed page files, without a chain',()=>{
 const config=readFileSync('next.config.mjs','utf8');
 expect(config).toContain("{ source: '/the-gang', destination: '/about', permanent: true }");
 expect(config).toContain("{ source: '/gang', destination: '/about', permanent: true }");
 expect(config).toContain("{ source: '/shop/available', destination: '/shop', permanent: true }");
});

it('gives each trust page its own title, description and absolute canonical',()=>{
 expect(policyMeta.alternates?.canonical).toBe('https://urbangangtour.co.ke/editorial-policy');
 expect(correctionsMeta.alternates?.canonical).toBe('https://urbangangtour.co.ke/corrections');
 expect(policyMeta.title).not.toBe(correctionsMeta.title);
 expect(policyMeta.description).not.toBe(correctionsMeta.description);
});

it('server-renders the policy rules and real links',()=>{
 const policy=renderToStaticMarkup(createElement(EditorialPolicy));
 for(const href of ['/author/eugine-micah','/author/lucy-ogunde','/corrections','/news'])expect(policy).toContain(`href="${href}"`);
 expect(policy).toMatch(/at least three when the story is about a death/);
 expect(policy).toMatch(/do not republish another publisher/);
 const corrections=renderToStaticMarkup(createElement(Corrections));
 for(const href of ['/contact-us','mailto:admin@urbangangtour.co.ke?subject=Correction%20request','/editorial-policy'])expect(corrections).toContain(`href="${href}"`);
 expect(corrections).toContain('id="correction-subject"');
 expect(corrections).toContain('value="Correction request"');
 expect(corrections).not.toContain('Open the contact form');
 for(const topic of ['Interviews.', 'Firsthand coverage.', 'Primary documents.', 'Urban News Desk'])expect(policy).toContain(topic);
 expect(policy).not.toContain('on every byline');
 expect(policy+corrections).not.toMatch(/opacity:\s*0/);
});
