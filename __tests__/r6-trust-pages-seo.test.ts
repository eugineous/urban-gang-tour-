// Active company trust pages, not the retired newsroom masthead.
import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ArchivedOwnership from '@/app/ownership/page';
vi.mock('@/lib/server/db',()=>({hasDb:()=>false,q:vi.fn()}));
vi.mock('@/app/_lib/blog',()=>({getBlogPosts:async()=>[]}));
import {metadata as privacyMeta} from '@/app/privacy-policy/page';
import {metadata as cookiesMeta} from '@/app/cookie-policy/page';
import {metadata as termsMeta} from '@/app/terms/page';
import {metadata as refundMeta} from '@/app/refund-policy/page';
import {metadata as ticketMeta} from '@/app/ticket-terms/page';
import {metadata as layoutMeta} from '@/app/layout';
import {FOOTER_NAVIGATION,FOOTER_POLICIES} from '@/lib/site-navigation';
import {SITE_ROBOTS_CONTENT,metadataForPath} from '@/app/_lib/seo';
import sitemap from '@/app/sitemap';

const active=[['/about',metadataForPath('/about')],['/book',metadataForPath('/book')],['/privacy-policy',privacyMeta],['/cookie-policy',cookiesMeta],['/terms',termsMeta],['/refund-policy',refundMeta],['/ticket-terms',ticketMeta]] as const;
it('links canonical company identity, contact and active policies from footer, not newsroom trust aliases',()=>{
 const footer=[...FOOTER_NAVIGATION.flatMap(group=>group.items),...FOOTER_POLICIES].map(([,href])=>href);
 for(const href of ['/about','/book','/privacy-policy','/cookie-policy','/terms','/refund-policy'])expect(footer).toContain(href);
 for(const href of ['/contact-us','/editorial-policy','/corrections','/ownership','/news'])expect(footer).not.toContain(href);
});
it('gives each active trust page a distinct title, description and absolute canonical',()=>{
 for(const [path,meta] of active){expect(meta.alternates?.canonical).toBe('https://urbangangtour.co.ke'+path);expect(meta.title).toBeTruthy();expect(meta.description).toBeTruthy()}
 expect(new Set(active.map(([,m])=>m.title)).size).toBe(active.length);
 expect(new Set(active.map(([,m])=>m.description)).size).toBe(active.length);
});
it('keeps the active legal pages cross-linked to each other and canonical contact',()=>{
 const source=readFileSync('app/_components/LegalPage.tsx','utf8');
 for(const href of ['/privacy-policy','/cookie-policy','/terms','/refund-policy','/book'])expect(source).toContain('href="'+href+'"');
 for(const href of ['/editorial-policy','/ownership','/news','/contact-us'])expect(source).not.toContain('href="'+href+'"');
 const privacy=readFileSync('app/privacy-policy/page.tsx','utf8');
 for(const phrase of ['admin@urbangangtour.co.ke','applicable Kenyan data protection law','Ticket verification and safety','Children and media'])expect(privacy).toContain(phrase);
 const ticket=readFileSync('app/ticket-terms/page.tsx','utf8');
 expect(ticket).toContain('Attendance alone does not establish permission to publish an identifiable child');
});
it('lists canonical company trust pages and never advertises retired ownership',async()=>{
 const urls=(await sitemap()).map(page=>page.url);
 for(const [path] of active)expect(urls.filter(url=>url==='https://urbangangtour.co.ke'+path)).toHaveLength(1);
 expect(urls).not.toContain('https://urbangangtour.co.ke/ownership');
});
it('renders max-image-preview:large on every page from the root layout',()=>{
 expect(SITE_ROBOTS_CONTENT).toBe('max-image-preview:large');
 const source=readFileSync('app/layout.tsx','utf8');
 const head=source.slice(source.indexOf('<head>'),source.indexOf('</head>'));
 expect(head).toContain('<meta name="robots" content={SITE_ROBOTS_CONTENT} />');
});
it('uses the events-led company default title without reviving the newsroom',()=>{
 const title=(layoutMeta.title as {default:string}).default;
 expect(title).toMatch(/Urban Gang Tour/);
 expect(title).toMatch(/Events/i);
 expect(String(layoutMeta.description)).toMatch(/event/i);
 expect(title).not.toMatch(/Urban News/);
});

// This source stays archival and is never linked/indexed by the active public site.
it('preserves archived ownership source facts without inventing legal details',()=>{
 const html=renderToStaticMarkup(createElement(ArchivedOwnership));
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
