import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readConversationPage} from '../social/inbox-pages.mjs';

const account = {provider: 'instagram', userId: '12345'};
const fingerprint = value => createHash('sha256').update(value).digest('hex');
const check = (condition, message) => assert(condition, message);
const page = (after, rows = []) => ({
  data: rows, ...(after ? {paging: {next: 'ignored', cursors: {after}}} : {}),
});
async function fixture(results, {cursor, previous} = {}) {
  const requests = [];
  const result = await readConversationPage(account, {
    cursor, previous, check, fingerprint,
    accountGraph: async (selected, path, params, timeout) => {
      assert.equal(selected, account);
      assert.equal(path, 'me/conversations');
      assert.equal(params.platform, 'instagram');
      assert.equal(params.limit, '20');
      assert(timeout > 0 && timeout <= 9000);
      assert.deepEqual(Object.keys(params).sort(), params.after ? ['after', 'limit', 'platform'] : ['limit', 'platform']);
      requests.push(params.after);
      assert(results.length);
      const value = results.shift();
      if (value instanceof Error) throw value;
      return value;
    },
  });
  return {result, requests};
}

test('finds conversations after a blank page and rebuilds requests without provider URL parameters', async () => {
  const first = {data: [], paging: {next: 'https://graph.instagram.com/v27.0/12345/conversations?access_token=not-for-logs&after=next'}};
  const {result, requests} = await fixture([first, page(null, [{id: 'a'}, {id: 'a'}, {id: 'b'}])]);
  assert.deepEqual(requests, [undefined, 'next']);
  assert.deepEqual(result.rows, [{id: 'a'}, {id: 'b'}]);
  assert.equal(result.pages, 2);
  assert.equal(result.coverage, 'provider-end');
  assert(!JSON.stringify(result).includes('not-for-logs'));
});

test('three-page budget returns a resumable position and detects a cycle across invocations', async () => {
  const initial = await fixture([page('a'), page('b'), page('c')]);
  assert.equal(initial.result.coverage, 'more');
  assert.equal(initial.result.cursor, 'c');
  assert.equal(initial.result.pages, 3);
  assert.deepEqual(initial.result.seen, ['a','b'].map(fingerprint));
  const next = await fixture([page('a')], {cursor: initial.result.cursor, previous: initial.result.seen});
  assert.equal(next.result.coverage, 'continuation-unavailable');
  assert.equal(next.result.cursor, null);
  assert.deepEqual(next.requests, ['c']);
});

test('unusable provider links and malformed data never imply a verified empty inbox', async () => {
  for (const next of [
    'https://graph.facebook.com/v27.0/12345/conversations?after=wrong-host',
    'https://graph.instagram.com/v27.0/99999/conversations?after=wrong-profile',
    'https://graph.instagram.com/v27.0/me/conversations?after=two&after=values',
    'https://graph.instagram.com/v27.0/me/conversations?after=%00',
  ]) {
    const {result, requests} = await fixture([{data: [], paging: {next}}]);
    assert.equal(result.coverage, 'continuation-unavailable');
    assert.deepEqual(requests, [undefined]);
  }
  await assert.rejects(fixture([page('continue'), {data: [{id: null}]}]), /invalid conversation list/);
  await assert.rejects(fixture([page('continue'), Error('provider rate limited')]), /rate limited/);
});
