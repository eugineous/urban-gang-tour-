// Document Generator HTML masters (public/doc-templates/*.html), loaded in a
// way that works on the Cloudflare Worker as well as under Node.
//
// lib/server/docgen.ts used fs.readFile(process.cwd()/public/doc-templates/..).
// On the Worker (compatibility_date 2024-09-23 + nodejs_compat) node:fs is the
// unenv polyfill and readFile throws "[unenv] fs.readFile is not implemented
// yet!", and the public folder is not in the Worker bundle anyway: it is
// served by the ASSETS binding (.open-next/assets/doc-templates). So every
// preview and every generate call failed in production.
//
// Order: the filesystem first (next dev, next start, Vitest), then the
// Worker's ASSETS binding. Successful reads are cached per isolate; failures
// are not, so a transient asset miss is retried on the next request.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { getCloudflareContext } from '@opennextjs/cloudflare';

const TEMPLATE_NAME = /^[a-z0-9][a-z0-9._-]{0,150}\.html$/i;
// Any host works: an ASSETS binding fetch never leaves the Worker.
const ASSET_ORIGIN = 'https://assets.invalid';
const MAX_TEMPLATE_BYTES = 2_000_000;

export type TemplateSource = (name: string) => Promise<string | null>;
type AssetsBinding = { fetch(input: Request | string): Promise<Response> };

/** The master's own file name: never a path, so it can never leave the templates folder. */
export function templateName(file: string): string {
  const name = String(file || '').split(/[\\/]/).pop() || '';
  if (!TEMPLATE_NAME.test(name) || name.includes('..')) throw new Error('document_template_invalid');
  return name;
}

export const fromFilesystem: TemplateSource = async (name) => {
  try {
    return await fs.readFile(path.join(process.cwd(), 'public', 'doc-templates', name), 'utf8');
  } catch {
    return null;
  }
};

function assetsBinding(): AssetsBinding | null {
  try {
    const env = getCloudflareContext().env as unknown as { ASSETS?: AssetsBinding };
    return env.ASSETS && typeof env.ASSETS.fetch === 'function' ? env.ASSETS : null;
  } catch {
    return null; // not running inside the Worker (or no request context)
  }
}

export const fromAssets: TemplateSource = async (name) => {
  const assets = assetsBinding();
  if (!assets) return null;
  try {
    const res = await assets.fetch(new Request(`${ASSET_ORIGIN}/doc-templates/${encodeURIComponent(name)}`));
    if (!res.ok) return null;
    const html = await res.text();
    return html.length > 0 && html.length <= MAX_TEMPLATE_BYTES ? html : null;
  } catch {
    return null;
  }
};

export function createTemplateLoader(sources: TemplateSource[]) {
  const cache = new Map<string, string>();
  return async function loadDocumentTemplate(file: string): Promise<string> {
    const name = templateName(file);
    const hit = cache.get(name);
    if (hit !== undefined) return hit;
    for (const source of sources) {
      const html = await source(name);
      if (typeof html === 'string' && html.length > 0) {
        cache.set(name, html);
        return html;
      }
    }
    throw new Error('document_template_unavailable');
  };
}

/** Load one Document Generator master by file name. Throws document_template_invalid / document_template_unavailable. */
export const loadDocumentTemplate = createTemplateLoader([fromFilesystem, fromAssets]);
