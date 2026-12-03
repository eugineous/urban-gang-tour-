import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cf = vi.hoisted(() => ({ context: vi.fn() }));
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: cf.context }));
vi.mock('../lib/server/db', () => ({ db: () => null, q: vi.fn(async () => []), qSchema: vi.fn(async () => undefined) }));
vi.mock('../lib/server/media', () => ({ isMediaUrl: (url: string) => url.startsWith('/media/') }));

import { createTemplateLoader, fromAssets, fromFilesystem, loadDocumentTemplate, templateName } from '@/lib/server/document-templates';
import { ACTIVE_DOC_TYPES, BAND_TEMPLATES, DOC_TYPES, type DocType } from '@/lib/server/docgen';

const root = path.join(process.cwd(), 'public', 'doc-templates');
const onDisk = readdirSync(root).filter(f => f.endsWith('.html'));
const invoiceMaster = onDisk.find(f => f.startsWith('26-invoice'))!;

/** A stand-in for the Worker's ASSETS binding, serving the same public folder. */
function assetsFromPublic() {
  return vi.fn(async (input: Request | string) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const name = decodeURIComponent(url.pathname.replace(/^\/doc-templates\//, ''));
    if (!onDisk.includes(name)) return new Response('not found', { status: 404 });
    return new Response(readFileSync(path.join(root, name), 'utf8'), { headers: { 'content-type': 'text/html' } });
  });
}

beforeEach(() => {
  cf.context.mockReset();
  cf.context.mockImplementation(() => { throw new Error('not in a Worker request'); });
});

describe('document template loading', () => {
  it('reads a master from disk under Node', async () => {
    const html = await loadDocumentTemplate(invoiceMaster);
    expect(html).toBe(readFileSync(path.join(root, invoiceMaster), 'utf8'));
  });

  it('falls back to the Worker ASSETS binding when node:fs is the unenv stub', async () => {
    const fetch = assetsFromPublic();
    cf.context.mockReturnValue({ env: { ASSETS: { fetch } } });
    const workerFs = vi.fn(async () => { throw new Error('[unenv] fs.readFile is not implemented yet!'); });
    const load = createTemplateLoader([async n => { try { return await workerFs(n); } catch { return null; } }, fromAssets]);
    const html = await load(invoiceMaster);
    expect(html).toContain('data-field');
    const [request] = fetch.mock.calls[0];
    expect(new URL((request as Request).url).pathname).toBe(`/doc-templates/${invoiceMaster}`);
    // Cached per isolate: the second preview does not refetch.
    await load(invoiceMaster);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('can serve every registered master of every active document type through ASSETS alone', async () => {
    const fetch = assetsFromPublic();
    cf.context.mockReturnValue({ env: { ASSETS: { fetch } } });
    const load = createTemplateLoader([fromAssets]);
    const files = new Set<string>();
    for (const type of ACTIVE_DOC_TYPES as readonly DocType[]) {
      const def = DOC_TYPES[type];
      for (const f of [def.template, ...(def.pages || [])]) if (f) files.add(f);
    }
    for (const f of Object.values(BAND_TEMPLATES)) files.add(f);
    expect(files.size).toBeGreaterThan(10);
    for (const file of files) expect((await load(file)).length, file).toBeGreaterThan(100);
  });

  it('rejects anything that is not a plain template file name', () => {
    for (const bad of ['../../.env', 'x.js', '', '.html', 'a..b.html', 'doc templates.html']) {
      expect(() => templateName(bad), bad).toThrow('document_template_invalid');
    }
    expect(templateName('nested/26-invoice.html')).toBe('26-invoice.html');
  });

  it('does not cache a miss, and reports an unavailable master clearly', async () => {
    let calls = 0;
    const flaky = async () => (++calls === 1 ? null : '<html>ok</html>');
    const load = createTemplateLoader([flaky]);
    await expect(load('26-invoice.html')).rejects.toThrow('document_template_unavailable');
    await expect(load('26-invoice.html')).resolves.toBe('<html>ok</html>');
  });

  it('returns null instead of throwing when the disk or the binding has no such master', async () => {
    expect(await fromFilesystem('99-missing.html')).toBeNull();
    cf.context.mockReturnValue({ env: { ASSETS: { fetch: assetsFromPublic() } } });
    expect(await fromAssets('99-missing.html')).toBeNull();
  });
});

describe('Document Generator type list', () => {
  it('offers exactly the server-registered active types in the admin picker groups', () => {
    const src = readFileSync(path.join(process.cwd(), 'app/admin/docs/DocGen.tsx'), 'utf8');
    const offered: string[] = [];
    for (const marker of ['const DOCUMENT_GROUPS', 'const PROMO_GROUPS']) {
      const start = src.indexOf(marker);
      expect(start, marker).toBeGreaterThan(-1);
      const block = src.slice(start, src.indexOf('\n];', start));
      for (const group of block.matchAll(/types:\s*\[([^\]]*)\]/g)) {
        offered.push(...[...group[1].matchAll(/['"]([A-Za-z]+)['"]/g)].map(m => m[1]));
      }
    }
    expect(offered.length).toBe(new Set(offered).size); // no type listed twice
    expect(new Set(offered)).toEqual(new Set(ACTIVE_DOC_TYPES));
  });
});
