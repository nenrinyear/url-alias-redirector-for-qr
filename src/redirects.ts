import type { RedirectRule } from './redirect-table';

// 印刷するURLは固定し、公開先が決まったら destination だけを変更します。
// destination: null は予約済み（準備中）です。
export const redirects = [
  {
    hostname: 'kusb-qr.nenrin.me',
    pathname: '/56-reg-2_ig',
    destination: null,
    message: {
      heading: 'ただいま準備中です',
      body: 'こちらのQRコードのコンテンツは2026年12月20日 17時00分ごろの公開を予定しております',
    },
    note: '初期公開用のURL',
    cachePreparation: true,
  },
] satisfies readonly RedirectRule[];
