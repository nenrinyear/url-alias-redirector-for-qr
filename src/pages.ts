import { html } from 'hono/html';
import type { PreparationMessage } from './redirect-table';

const defaultMessage: PreparationMessage = {
  heading: 'ただいま準備中です',
  body: '公開までしばらくお待ちください。',
};

export function preparingPage({ heading, body }: PreparationMessage = defaultMessage) {
  return html`<!doctype html>
<html lang="ja">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>${heading}</title>
    <style>
      :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
      body { margin: 0; min-height: 100svh; display: grid; place-items: center; }
      main { max-width: 36rem; padding: 2rem; text-align: center; overflow-wrap: anywhere; }
      h1 { font-size: clamp(1.25rem, 5vw, 1.75rem); line-height: 1.6; }
      p { line-height: 1.8; white-space: pre-wrap; }
    </style>
  </head>
  <body>
    <main>
      <h1>${heading}</h1>
      <p>${body}</p>
    </main>
  </body>
</html>`;
}
