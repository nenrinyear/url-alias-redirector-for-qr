import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../src/app';
import type { RedirectRule } from '../src/redirect-table';

const rules: readonly RedirectRule[] = [
  { hostname: 'kusb-qr.nenrin.me', pathname: '/', destination: null },
  { hostname: 'kusb-qr.nenrin.me', pathname: '/flyer', destination: 'https://example.com/kusb?utm_source=print#details' },
  { hostname: 'qr-url.nenrin.me', pathname: '/flyer', destination: 'https://example.org/event' },
  { hostname: 'qr-url.nenrin.me', pathname: '/encoded%2Fpath', destination: 'https://example.org/encoded' },
];
const app = createApp(rules);

function assertCommonHeaders(response: Response) {
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
}

test('redirects with 307 and preserves the configured destination query and fragment', async () => {
  const response = await app.request('https://kusb-qr.nenrin.me/flyer');
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://example.com/kusb?utm_source=print#details');
  assertCommonHeaders(response);
});

test('the same path on different hostnames has independent destinations', async () => {
  const response = await app.request('https://qr-url.nenrin.me/flyer');
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://example.org/event');
});

test('incoming query parameters cannot change or pollute the destination', async () => {
  const response = await app.request('https://kusb-qr.nenrin.me/flyer?url=https://untrusted.example/&utm_source=other');
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://example.com/kusb?utm_source=print#details');
});

test('a reserved alias serves a Japanese preparation page without redirecting', async () => {
  const response = await app.request('https://kusb-qr.nenrin.me/');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('location'), null);
  assert.equal(response.headers.get('cloudflare-cdn-cache-control'), null);
  assert.match(response.headers.get('content-type') ?? '', /text\/html; charset=UTF-8/i);
  const body = await response.text();
  assert.match(body, /ただいま準備中です/);
  assert.match(body, /公開までしばらくお待ちください。/);
  assert.match(body, /<html lang="ja">/);
  assert.match(body, /<meta name="robots" content="noindex, nofollow">/);
  assertCommonHeaders(response);
});

test('a reserved alias renders its custom heading and multiline body as plain text', async () => {
  const customApp = createApp([{
    hostname: 'kusb-qr.nenrin.me',
    pathname: '/custom',
    destination: null,
    message: {
      heading: '公開予定 <お知らせ>',
      body: '公開日 & 時刻\n<script>example</script>',
    },
  }]);
  const response = await customApp.request('https://kusb-qr.nenrin.me/custom');
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.ok(body.includes('<title>公開予定 &lt;お知らせ&gt;</title>'));
  assert.ok(body.includes('<h1>公開予定 &lt;お知らせ&gt;</h1>'));
  assert.ok(body.includes('<p>公開日 &amp; 時刻\n&lt;script&gt;example&lt;/script&gt;</p>'));
  assert.ok(!body.includes('<script>'));
});

test('changing the destination keeps the printed URL and returns the new uncached response', async () => {
  const printedUrl = 'https://kusb-qr.nenrin.me/';
  const reserved: RedirectRule = {
    hostname: 'kusb-qr.nenrin.me',
    pathname: '/',
    destination: null,
    message: { heading: '公開準備中', body: '公開までお待ちください。' },
    cachePreparation: true,
  };
  const reservedApp = createApp([reserved]);
  const before = await reservedApp.request(printedUrl);
  const head = await reservedApp.request(printedUrl, { method: 'HEAD' });
  const published = createApp([{ ...reserved, destination: 'https://example.com/first' }]);
  const after = await published.request(printedUrl);
  const changed = createApp([{ hostname: 'kusb-qr.nenrin.me', pathname: '/', destination: 'https://example.com/updated' }]);
  const updated = await changed.request(printedUrl);
  assert.equal(before.status, 200);
  assert.equal(before.headers.get('cloudflare-cdn-cache-control'), 'max-age=300, must-revalidate');
  assert.equal(before.headers.get('vary'), 'Host');
  assert.deepEqual([...head.headers], [...before.headers]);
  assert.equal(await head.text(), '');
  assert.equal(after.status, 307);
  assert.equal(after.headers.get('cloudflare-cdn-cache-control'), null);
  assert.equal(after.headers.get('location'), 'https://example.com/first');
  assert.equal(updated.status, 307);
  assert.equal(updated.headers.get('location'), 'https://example.com/updated');
  for (const response of [before, after, updated]) assertCommonHeaders(response);
});

test('unknown hosts and paths return 404, including unexpected subdomains', async () => {
  for (const url of [
    'https://kusb-qr.nenrin.me/missing',
    'https://qr-url.nenrin.me/',
    'https://unknown.nenrin.me/flyer',
    'https://nested.kusb-qr.nenrin.me/flyer',
    'https://unknown.nenrin.me/robots.txt',
  ]) {
    const response = await app.request(url);
    assert.equal(response.status, 404, url);
    assert.equal(response.headers.get('location'), null);
    assertCommonHeaders(response);
  }
});

test('path matching distinguishes case, trailing slash, and encoded slash', async () => {
  for (const path of ['/Flyer', '/flyer/', '/encoded/path', '/encoded%2fpath', '/%ZZ']) {
    const response = await app.request(`https://qr-url.nenrin.me${path}`);
    assert.equal(response.status, 404, path);
    assertCommonHeaders(response);
  }
  const encoded = await app.request('https://qr-url.nenrin.me/encoded%2Fpath');
  assert.equal(encoded.status, 307);
  assert.equal(encoded.headers.get('location'), 'https://example.org/encoded');
});

test('hostname matching uses the request URL rather than forwarded host headers', async () => {
  const response = await app.request('https://unknown.nenrin.me/flyer', {
    headers: { Host: 'kusb-qr.nenrin.me', 'X-Forwarded-Host': 'kusb-qr.nenrin.me' },
  });
  assert.equal(response.status, 404);
});

test('robots.txt is served on every configured hostname and permits reading noindex', async () => {
  for (const hostname of ['kusb-qr.nenrin.me', 'qr-url.nenrin.me']) {
    const response = await app.request(`https://${hostname}/robots.txt?ignored=1`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/plain/i);
    assert.equal(await response.text(), 'User-agent: *\nDisallow:\n');
    assert.equal(response.headers.get('location'), null);
    assertCommonHeaders(response);
  }
});

test('HEAD returns GET status and headers with an empty body for all normal response types', async () => {
  for (const path of ['/', '/flyer', '/robots.txt', '/missing']) {
    const url = `https://kusb-qr.nenrin.me${path}`;
    const get = await app.request(url);
    const head = await app.request(url, { method: 'HEAD' });
    assert.equal(head.status, get.status, path);
    assert.deepEqual([...head.headers], [...get.headers], path);
    assert.equal(await head.text(), '', path);
    assertCommonHeaders(head);
  }
});

test('unsupported methods return 405 and never forward a request body', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    for (const path of ['/', '/flyer', '/robots.txt', '/missing']) {
      const response = await app.request(`https://kusb-qr.nenrin.me${path}`, { method });
      assert.equal(response.status, 405, `${method} ${path}`);
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
      assert.equal(response.headers.get('location'), null);
      assertCommonHeaders(response);
    }
  }
});

test('query parameters cannot turn a reserved alias into an arbitrary redirect', async () => {
  const response = await app.request('https://kusb-qr.nenrin.me/?url=https://untrusted.example/&destination=https://untrusted.example/');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('location'), null);
  assert.match(await response.text(), /ただいま準備中です/);
  assertCommonHeaders(response);
});
