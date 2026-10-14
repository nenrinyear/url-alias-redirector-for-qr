import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRedirectTable } from '../src/redirect-table';
import type { RedirectRule } from '../src/redirect-table';

function rule(overrides: Partial<RedirectRule> = {}): RedirectRule {
  return { hostname: 'qr-url.nenrin.me', pathname: '/flyer', destination: 'https://example.com/page', ...overrides };
}

test('rejects duplicate aliases even when hostname casing differs', () => {
  assert.throws(() => createRedirectTable([rule({ destination: null }), rule({ hostname: 'QR-URL.NENRIN.ME' })]), /Duplicate redirect rule/);
});

test('rejects invalid hostnames and a path reserved for robots.txt', () => {
  for (const hostname of ['https://qr-url.nenrin.me', '*.nenrin.me', 'qr-url.nenrin.me:443', 'qr url.nenrin.me', '-qr.nenrin.me', 'qr.nenrin.me/', '']) {
    assert.throws(() => createRedirectTable([rule({ hostname })]), /Invalid hostname/, hostname);
  }
  assert.throws(() => createRedirectTable([rule({ pathname: '/robots.txt' })]), /reserved/);
});

test('rejects paths that would not match a canonical URL pathname', () => {
  for (const pathname of ['flyer', '//example.com/path', '/flyer?source=qr', '/flyer#top', '/a/../flyer', '/a/%2e%2e/flyer', '/fly er', '/flyer\n', '/チラシ', '/a\\flyer']) {
    assert.throws(() => createRedirectTable([rule({ pathname })]), /Invalid pathname/, pathname);
  }
});

test('rejects non-HTTP destinations, credentials, and control characters', () => {
  for (const destination of ['', '/relative', '//example.com/path', 'javascript:alert(1)', 'data:text/html,test', 'ftp://example.com/file', 'https://user:pass@example.com/', 'https://example.com/a b', 'https://example.com/\r\nX-Header:test', 'https://']) {
    assert.throws(() => createRedirectTable([rule({ destination })]), Error, destination);
  }
});

test('accepts HTTP(S) destinations and properly encodes Unicode in a destination', () => {
  const table = createRedirectTable([
    rule({ pathname: '/http', destination: 'http://example.com/' }),
    rule({ pathname: '/unicode', destination: 'https://example.com/チラシ' }),
  ]);
  assert.equal(table.resolve('qr-url.nenrin.me', '/http'), 'http://example.com/');
  assert.equal(table.resolve('qr-url.nenrin.me', '/unicode'), new URL('https://example.com/チラシ').href);
});

test('rejects a self redirect even when the destination has a different query or fragment', () => {
  for (const destination of ['https://qr-url.nenrin.me/flyer', 'https://qr-url.nenrin.me/flyer?new=1#top']) {
    assert.throws(() => createRedirectTable([rule({ destination })]), /Redirect cycle detected/);
  }
});

test('rejects indirect cycles spanning different hosts', () => {
  assert.throws(() => createRedirectTable([
    rule({ destination: 'https://kusb-qr.nenrin.me/' }),
    rule({ hostname: 'kusb-qr.nenrin.me', pathname: '/', destination: 'https://qr-url.nenrin.me/other' }),
    rule({ pathname: '/other', destination: 'https://qr-url.nenrin.me/flyer?source=qr' }),
  ]), /Redirect cycle detected/);
});

test('allows terminating redirect chains and distinguishes reserved from missing aliases', () => {
  const table = createRedirectTable([
    rule({ pathname: '/a', destination: 'https://qr-url.nenrin.me/b' }),
    rule({ pathname: '/b', destination: 'https://example.com/' }),
    rule({ pathname: '/c', destination: 'https://qr-url.nenrin.me/a' }),
    rule({ pathname: '/reserved', destination: null }),
  ]);
  assert.equal(table.resolve('qr-url.nenrin.me', '/a'), 'https://qr-url.nenrin.me/b');
  assert.equal(table.resolve('QR-URL.NENRIN.ME', '/reserved'), null);
  assert.equal(table.resolve('qr-url.nenrin.me', '/missing'), undefined);
  assert.equal(table.hasHostname('QR-URL.NENRIN.ME'), true);
  assert.equal(table.hasHostname('unknown.nenrin.me'), false);
});

test('an empty configuration has no registered hosts or aliases', () => {
  const table = createRedirectTable([]);
  assert.equal(table.hasHostname('qr-url.nenrin.me'), false);
  assert.equal(table.resolve('qr-url.nenrin.me', '/flyer'), undefined);
});

test('normalizes hostname casing while preserving exact path matching', () => {
  const table = createRedirectTable([
    rule({ hostname: 'QR-URL.NENRIN.ME', pathname: '/encoded%2Fpath', destination: null }),
    rule({ hostname: 'QR-URL.NENRIN.ME', pathname: '/Encoded%2Fpath' }),
  ]);
  assert.equal(table.hasHostname('qr-url.nenrin.me'), true);
  assert.equal(table.resolve('Qr-Url.Nenrin.Me', '/encoded%2Fpath'), null);
  assert.equal(table.resolve('qr-url.nenrin.me', '/Encoded%2Fpath'), 'https://example.com/page');
  assert.equal(table.resolve('qr-url.nenrin.me', '/encoded%2fpath'), undefined);
});

test('allows converging chains ending at a reserved or unregistered alias regardless of rule order', () => {
  for (const destination of [null, 'https://qr-url.nenrin.me/unregistered']) {
    const chain = [
      rule({ pathname: '/first', destination: 'https://qr-url.nenrin.me/shared' }),
      rule({ pathname: '/second', destination: 'https://qr-url.nenrin.me/shared' }),
      rule({ pathname: '/shared', destination }),
    ];
    for (const ordered of [chain, [...chain].reverse()]) {
      const table = createRedirectTable(ordered);
      assert.equal(table.resolve('qr-url.nenrin.me', '/first'), 'https://qr-url.nenrin.me/shared');
      assert.equal(table.resolve('qr-url.nenrin.me', '/second'), 'https://qr-url.nenrin.me/shared');
      assert.equal(table.resolve('qr-url.nenrin.me', '/shared'), destination);
    }
  }
});

test('detects a cycle reached through another alias after checking an unrelated chain', () => {
  assert.throws(() => createRedirectTable([
    rule({ pathname: '/external' }),
    rule({ pathname: '/entry', destination: 'https://qr-url.nenrin.me/a' }),
    rule({ pathname: '/a', destination: 'https://QR-URL.NENRIN.ME/b?source=qr#top' }),
    rule({ pathname: '/b', destination: 'http://qr-url.nenrin.me:8080/a' }),
  ]), /Redirect cycle detected/);
});
