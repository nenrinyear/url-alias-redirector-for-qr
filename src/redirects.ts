import type { RedirectRule } from './redirect-table';

// 印刷するURLは固定し、公開先が決まったら destination だけを変更します。
// destination: null は予約済み（準備中）です。
export const redirects = [
  {
    hostname: 'kusb-qr.nenrin.me',
    pathname: '/56-reg-2_ig',
    destination: 'https://www.instagram.com/reel/DhKbNIHxT5Q',
    note: '初期公開用のURL',
    cachePreparation: true,
  },
] satisfies readonly RedirectRule[];
