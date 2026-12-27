import { deflateRawSync } from 'node:zlib';
import { isSuperAdmin, adminActor, verifyAdminSession } from '@/lib/server/session';
import { rateLimit, clientIp } from '@/lib/server/ratelimit';
import { q, db } from '@/lib/server/db';

// Owner-only operational reports. Disaster recovery uses the encrypted
// PostgreSQL archive, which is kept separate from spreadsheet downloads.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Table names come from information_schema, never from user input, so
// interpolating them into SQL is safe - this regex is defense-in-depth only.
const TABLE_NAME_RE = /^[a-z_][a-z0-9_]*$/;

const privateTables = new Set([
  'admin_credentials', 'admin_reply_drafts', 'admin_integrations', 'admin_sessions', 'push_subscriptions',
  'customer_email_proofs', 'customer_security_email_outbox', 'editor_tool_keys',
  'urban_news_provider_keys', 'urban_news_provider_lease',
]);
function exportable(table: string) {
  return TABLE_NAME_RE.test(table) && !privateTables.has(table)
    && !/(?:^|_)(?:tokens?|passkeys?|sessions?|credentials?|secrets?)(?:_|$)/.test(table);
}
const REDACTED = '[REDACTED]';
function sensitive(name: string, table?: string) {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (table === 'tickets' && key === 'code') return true;
  return /(?:ticketcode|password|passhash|passsalt|secret|token|ciphertext|encrypted|authorization|apikey|privatekey|accesscode|nonce|sessionid|resetlink|magiclink|checkouturl|signature|otp|credential)/.test(key);
}
function redactJson(key: string, value: unknown) {
  return value != null && sensitive(key) ? REDACTED : value;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return JSON.stringify(v, redactJson);
  return String(v);
}
// Public form text (booking names, pitches, order names) must not run as a
// spreadsheet formula when the owner opens the backup. Only text cells are
// guarded, and a plain number (pg returns NUMERIC as text) stays restorable.
function csvEsc(v: unknown): string {
  const cell = csvCell(v);
  const safe = typeof v === 'string' && /^(?:[\t\r\n]|\s*[=+\-@])/.test(cell) && !/^[-+]?\d+(\.\d+)?$/.test(cell) ? "'" + cell : cell;
  return `"${safe.replace(/"/g, '""')}"`;
}

// --- Minimal hand-rolled ZIP writer (store or deflate, no external deps) ---
// Verified against `unzip -l`/`unzip -p` during development; produces a
// standard PK\x03\x04 archive any zip tool can open.
let crcTable: Uint32Array | null = null;
function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  crcTable = t;
  return t;
}
function crc32(buf: Buffer): number {
  const t = getCrcTable();
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosDateTime(d: Date): { time: number; date: number } {
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
  const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0xf) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}
function buildZip(files: { name: string; data: Buffer }[]): Buffer {
  const { time, date } = dosDateTime(new Date());
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const dataBuf = f.data;
    const compressed = deflateRawSync(dataBuf);
    const useCompressed = compressed.length < dataBuf.length;
    const method = useCompressed ? 8 : 0;
    const payload = useCompressed ? compressed : dataBuf;
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // bit 11: filenames are UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + payload.length;
  }

  const centralStart = offset;
  const centralBuf = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(centralStart, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, end]);
}
// --- end ZIP writer ---

function exportError() {
  return new Response('Export unavailable. No file was generated. Please retry.', {
    status: 503, headers: { 'Cache-Control': 'private, no-store' },
  });
}

// Super-admin only. Reports contain personal data from multiple modules.
export async function GET(req: Request) {
  if (!(await verifyAdminSession(req)) || !isSuperAdmin(req)) return new Response('unauthorized', { status: 401 });
  if (!rateLimit('bak:' + clientIp(req), 2, 60_000)) {
    return new Response('too_many_requests', { status: 429 });
  }
  if (!db()) return new Response('db not configured', { status: 503 });

  let tableNames: string[];
  try {
    const rows = await q<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
       ORDER BY table_name`
    );
    tableNames = rows.map((r) => r.table_name).filter(exportable);
    if (!tableNames.length) return exportError();
  } catch {
    return exportError();
  }

  const files: { name: string; data: Buffer }[] = [];
  let totalRows = 0;

  for (const table of tableNames) {
    if (!TABLE_NAME_RE.test(table)) continue; // defense-in-depth, redundant with the filter above

    try {
      const colRows = await q<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = $1
         ORDER BY ordinal_position`,
        [table]
      );
      const cols = colRows.map((c) => c.column_name);
      if (!cols.length) return exportError();
      // Explicit projections also exclude new fields added after discovery.
      const projection = cols.map(c => {
        const id = '"' + c.replace(/"/g, '""') + '"';
        return sensitive(c, table) ? `'${REDACTED}' AS ${id}` : id;
      });
      const dataRows = await q(`SELECT ${projection.join(',')} FROM "${table}"`);
      totalRows += dataRows.length;

      const header = cols.map((c) => csvEsc(c)).join(',');
      const lines = dataRows.map((r: any) =>
        cols
          .map((c) => (sensitive(c, table) && r[c] != null ? csvEsc(REDACTED) : csvEsc(r[c])))
          .join(',')
      );
      const csv = [header, ...lines].join('\n') + '\n';
      files.push({ name: `${table}.csv`, data: Buffer.from(csv, 'utf8') });
    } catch {
      return exportError();
    }
  }

  const zipBuf = buildZip(files);
  const stamp = new Date().toISOString().slice(0, 10);
  const actor = adminActor(req);

  try {
    await q(
      `INSERT INTO audit_log (actor, action, detail) VALUES ($1,'full_backup_download',$2)`,
      [actor, JSON.stringify({ tableCount: tableNames.length, approxRowCount: totalRows })]
    );
  } catch {
    return exportError();
  }

  return new Response(zipBuf, {
    headers: {
      'Content-Type': 'application/zip',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `attachment; filename="ugt-backup-${stamp}.zip"`,
      'Content-Length': String(zipBuf.length),
    },
  });
}
