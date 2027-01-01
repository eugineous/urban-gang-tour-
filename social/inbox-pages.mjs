const MAX_PAGES = 3;
const BUDGET_MS = 9000;
const conversationId = /^[A-Za-z0-9_.:+/=\-]{1,512}$/;
const validCursor = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 2000 && !/[\x00-\x1f\x7f]/.test(value);

export function conversationRequest(account) {
  const facebook = account.provider === 'facebook';
  return {
    facebook,
    path: facebook ? encodeURIComponent(account.userId) + '/conversations' : 'me/conversations',
    platform: facebook ? 'MESSENGER' : 'instagram',
  };
}

// Export only an opaque cursor. Rebuild subsequent requests on the configured
// Graph endpoint so tokens, query parameters and hosts in next are never followed.
export function continuation(page, account, path) {
  const paging = page.paging;
  if (!paging?.next) return {state: 'provider-end', cursor: null};
  const cursor = paging.cursors?.after;
  if (validCursor(cursor)) return {state: 'more', cursor};
  const next = paging.next;
  if (typeof next === 'string' && next.length <= 8192) {
    try {
      const url = new URL(next);
      const instagram = account.provider !== 'facebook';
      const host = instagram ? 'graph.instagram.com' : 'graph.facebook.com';
      const endpoint = url.pathname.replace(/^\/v\d+\.\d+\//, '/');
      const matchingPath = endpoint === '/' + path ||
        (instagram && /^\d{1,40}$/.test(account.userId) && endpoint === '/' + account.userId + '/conversations');
      const values = url.searchParams.getAll('after');
      if (url.origin === 'https://' + host && matchingPath && !url.username &&
          !url.password && values.length === 1 && validCursor(values[0])) {
        return {state: 'more', cursor: values[0]};
      }
    } catch {
      // A malformed link is an incomplete read.
    }
  }
  return {state: 'continuation-unavailable', cursor: null};
}

export async function readConversationPage(account, {accountGraph, check, cursor, fields, fingerprint, previous = []}) {
  const {path, platform} = conversationRequest(account);
  const seen = new Set(previous);
  const started = performance.now();
  let pages = 0;
  let after = cursor;
  for (; pages < MAX_PAGES;) {
    const remaining = Math.floor(BUDGET_MS - (performance.now() - started));
    if (pages && remaining < 1000) break;
    if (after) seen.add(fingerprint(after));
    const page = await accountGraph(account, path, {
      platform, limit: '20', ...(fields ? {fields} : {}), ...(after ? {after} : {}),
    }, remaining);
    pages++;
    check(Array.isArray(page?.data) && page.data.length <= 20 &&
      page.data.every(item => typeof item?.id === 'string' && conversationId.test(item.id)),
    'Meta returned an invalid conversation list. Try again.');
    const rows = [...new Map(page.data.map(item => [item.id, item])).values()];
    const next = continuation(page, account, path);
    if (next.cursor && seen.has(fingerprint(next.cursor))) {
      return {rows, cursor: null, seen: [], pages, coverage: 'continuation-unavailable'};
    }
    if (rows.length || !next.cursor) {
      return {rows, cursor: next.cursor, seen: [...seen].slice(-12), pages, coverage: next.state};
    }
    after = next.cursor;
  }
  return {rows: [], cursor: after, seen: [...seen].slice(-12), pages, coverage: 'more'};
}
