export type RedirectRule = {
  readonly hostname: string;
  readonly pathname: string;
  readonly destination: string | null;
  readonly note?: string;
};

const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const whitespaceOrControl = /[\u0000-\u0020\u007f]/;

function parseDestination(destination: string, source: string): URL {
  if (!/^https?:\/\//.test(destination) || whitespaceOrControl.test(destination)) {
    throw new Error(`Invalid destination for ${source}: use an absolute HTTP(S) URL without spaces or control characters`);
  }

  const url = new URL(destination);
  if (!url.hostname || url.username || url.password) {
    throw new Error(`Invalid destination for ${source}: credentials are not allowed`);
  }
  return url;
}

/** Validate once at startup and keep lookups independent from the config source. */
export function createRedirectTable(rules: readonly RedirectRule[]) {
  const hosts = new Set<string>();
  const destinations = new Map<string, string | null>();
  const nextAliases = new Map<string, string>();

  for (const rule of rules) {
    const hostname = rule.hostname.toLowerCase();
    if (!hostnamePattern.test(hostname)) {
      throw new Error(`Invalid hostname: ${rule.hostname}`);
    }

    const source = `${hostname}${rule.pathname}`;
    if (
      !rule.pathname.startsWith('/') ||
      rule.pathname.startsWith('//') ||
      whitespaceOrControl.test(rule.pathname) ||
      new URL(rule.pathname, `https://${hostname}`).pathname !== rule.pathname
    ) {
      throw new Error(`Invalid pathname for ${source}: use an encoded absolute path without query, fragment, or dot segments`);
    }
    if (rule.pathname === '/robots.txt') {
      throw new Error(`/robots.txt is reserved: ${source}`);
    }
    if (destinations.has(source)) {
      throw new Error(`Duplicate redirect rule: ${source}`);
    }

    hosts.add(hostname);
    if (rule.destination === null) {
      destinations.set(source, null);
    } else {
      const target = parseDestination(rule.destination, source);
      destinations.set(source, target.href);
      // Matching ignores queries and fragments, so cycle detection does too.
      nextAliases.set(source, `${target.hostname}${target.pathname}`);
    }
  }

  const checked = new Set<string>();
  for (const source of destinations.keys()) {
    const chain = new Set<string>();
    let cursor: string | undefined = source;

    while (cursor !== undefined && destinations.has(cursor) && !checked.has(cursor)) {
      if (chain.has(cursor)) {
        throw new Error(`Redirect cycle detected: ${[...chain, cursor].join(' -> ')}`);
      }
      chain.add(cursor);
      cursor = nextAliases.get(cursor);
    }
    for (const alias of chain) checked.add(alias);
  }

  return {
    hasHostname: (hostname: string) => hosts.has(hostname.toLowerCase()),
    // undefined: unregistered; null: reserved; string: redirect destination.
    resolve: (hostname: string, pathname: string) =>
      destinations.get(`${hostname.toLowerCase()}${pathname}`),
  };
}
