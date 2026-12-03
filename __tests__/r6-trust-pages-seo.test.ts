// Release 6 E-E-A-T: trust pages in the footer, the ownership page, the
// site-wide robots directive and the dual default title.
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn()}));
vi.mock('@/app/_lib/blog',()=>({getBlogPosts:async()=>[]}));

import Ownership,{metadata as ownershipMeta} from '@/app/ownership/page';
import EditorialPolicy,{metadata as policyMeta} from '@/app/editorial-policy/page';
import Corrections,{metadata as correctionsMeta} from '@/app/corrections/page';
import {metadata as layoutMeta} from '@/app/layout';
import {FOOTER_NAVIGATION,NEWSROOM_TRUST_PAGES} from '@/lib/site-navigation';
import {SITE_ROBOTS_CONTENT,metadataForPath} from '@/app/_lib/seo';
import sitemap from '@/app/sitemap';

it('links About, Contact, Editorial policy, Corrections and Ownership from the footer',()=>{
 const footer=FOOTER_NAVIGATION.flatMap(group=>group.items).map(([,href])=>href);
 for(const href of NEWSROOM_TRUST_PAGES)expect(footer).toContain(href);
 expect(NEWSROOM_TRUST_PAGES).toEqual(['/about','/contact-us','/editorial-policy','/corrections','/ownership']);
});

it('gives /ownership its own title, description and canonical',()=>{
 expect(ownershipMeta.alternates?.canonical).toBe('https://urbangangtour.co.ke/ownership');
 const titles=[ownershipMeta.title,policyMeta.title,correctionsMeta.title,metadataForPath('/about').title];
 expect(new Set(titles).size).toBe(titles.length);
 const canonicals=[ownershipMeta,policyMeta,correctionsMeta,metadataForPath('/about')].map(meta=>meta.alternates?.canonical);
 expect(new Set(canonicals).size).toBe(canonicals.length);
 expect(ownershipMeta.description).not.toBe(policyMeta.description);
});

it('states only the known ownership facts, with no invented legal details',()=>{
 const html=renderToStaticMarkup(createElement(Ownership));
 expect(html).toMatch(/<h1[^>]*>Who <span[^>]*>runs<\/span> Urban News<\/h1>/);
 // The legal owners are unconfirmed (Hype Ola is a partner): no ownership claim until the owner signs it off.
 expect(html).not.toMatch(/\bowns\b|owned and run|owned by/i);
 expect(html).toContain('founded and is run by Eugine Micah and Lucy Ogunde');
 for(const fact of ['Eugine Micah','Lucy Ogunde','Hype Ola','Kenya, East Africa and Global'])expect(html).toContain(fact);
 for(const href of ['/author/eugine-micah','/author/lucy-ogunde','/editorial-policy','/corrections','/contact-us'])expect(html).toContain(`href="${href}"`);
 // Owner inputs not yet supplied: no registration number, street address or editorial email.
 expect(html).not.toMatch(/registration|registered|PVT-|Kindaruma|Chelezo|P\.?O\.? Box|@urbangangtour/i);
 expect(html).not.toMatch(/tushinde|betika|sportpesa|odibets/i);
 const ld=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(match=>JSON.parse(match[1]));
 expect(ld[0]).toMatchObject({'@type':'AboutPage',url:'https://urbangangtour.co.ke/ownership',mainEntity:{'@type':'NewsMediaOrganization',name:'Urban News'}});
 expect(ld[0].mainEntity.founder.map((person:{name:string})=>person.name)).toEqual(['Eugine Micah','Lucy Ogunde']);
});

it('cross-links the trust pages',()=>{
 expect(renderToStaticMarkup(createElement(EditorialPolicy))).toContain('href="/ownership"');
 expect(renderToStaticMarkup(createElement(Corrections))).toContain('href="/ownership"');
 expect(readFileSync('app/about/page.tsx','utf8')).toContain('href="/ownership"');
});

it('lists /ownership exactly once in the sitemap',async()=>{
 const urls=(await sitemap()).map(page=>page.url);
 expect(urls.filter(url=>url==='https://urbangangtour.co.ke/ownership')).toHaveLength(1);
});

it('renders max-image-preview:large on every page from the root layout',()=>{
 expect(SITE_ROBOTS_CONTENT).toBe('max-image-preview:large');
 const source=readFileSync('app/layout.tsx','utf8');
 const head=source.slice(source.indexOf('<head>'),source.indexOf('</head>'));
 expect(head).toContain('<meta name="robots" content={SITE_ROBOTS_CONTENT} />');
});

it('defaults to a title that names both the newsroom and the events business',()=>{
 const title=(layoutMeta.title as {default:string}).default;
 expect(title).toMatch(/Urban News/);
 expect(title).toMatch(/Events/);
 expect(String(layoutMeta.description)).toMatch(/Urban News/);
 expect(String(layoutMeta.description)).toMatch(/events/);
});
