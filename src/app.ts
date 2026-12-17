import { Hono } from 'hono';
import { preparingPage } from './pages';
import { createRedirectTable } from './redirect-table';
import type { RedirectRule } from './redirect-table';

export function createApp(rules: readonly RedirectRule[]) {
  const table = createRedirectTable(rules);
  const app = new Hono();

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('X-Robots-Tag', 'noindex, nofollow');
    c.header('X-Content-Type-Options', 'nosniff');
    await next();
  });

  app.all('*', (c) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      c.header('Allow', 'GET, HEAD');
      return c.text('Method Not Allowed', 405);
    }

    const url = new URL(c.req.url);
    if (!table.hasHostname(url.hostname)) {
      return c.text('Not Found', 404);
    }

    if (url.pathname === '/robots.txt') {
      // Allow crawlers to read noindex; Disallow: / would prevent that.
      return c.text('User-agent: *\nDisallow:\n');
    }

    const destination = table.resolve(url.hostname, url.pathname);
    if (destination === undefined) {
      return c.text('Not Found', 404);
    }
    if (destination === null) {
      const preparation = table.preparation(url.hostname, url.pathname);
      if (preparation?.cachePreparation) {
        c.header('Cloudflare-CDN-Cache-Control', 'max-age=300, must-revalidate');
        c.header('Vary', 'Host', { append: true });
      }
      return c.html(preparingPage(preparation?.message));
    }

    return c.redirect(destination, 307);
  });

  app.onError((error, c) => {
    console.error('Request failed', error);
    return c.text('Internal Server Error', 500);
  });

  return app;
}
