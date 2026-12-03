import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
vi.mock('next/navigation',()=>({usePathname:vi.fn()}));
import {usePathname} from 'next/navigation';
import {AppShell} from '@/app/_components/AppShell';
import {readFileSync} from 'node:fs';
// Release 3: the shell no longer wraps page content in a Suspense boundary. A
// client boundary there let the shell flush a 200 before a page's notFound()
// ran, so missing pages answered 200 instead of 404.
it.each(['/','/shop/available','/cart','/checkout','/admin','/verify'])('renders page content without a shell Suspense boundary on %s',path=>{
 vi.mocked(usePathname).mockReturnValue(path);
 const html=renderToString(createElement(AppShell,null,createElement('h1',null,'Test page')));
 expect(html).toContain('<h1>Test page</h1>');
 expect(html).not.toContain('<!--$--><h1>Test page</h1><!--/$-->');
 expect((html.match(/<main(?:\s|>)/g)||[]).length).toBe(1);
});
it('keeps Suspense out of the shell source',()=>{
 const source=readFileSync('app/_components/AppShell.tsx','utf8');
 expect(source).not.toMatch(/<Suspense\b/);
 expect(source).not.toContain('RouteLoading');
});
