export type PreparationMessage = {
  readonly heading: string;
  readonly body: string;
};

export type RedirectRule = {
  readonly hostname: string;
  readonly pathname: string;
  readonly destination: string | null;
  readonly message?: PreparationMessage;
  readonly cachePreparation?: boolean;
  readonly note?: string;
};

const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const whitespaceOrControl = /[\u0000-\u0020\u007f]/;

function createAliasKey(hostname: string, pathname: string): string {
  return `${hostname.toLowerCase()}${pathname}`;
}

function validateSource(rule: RedirectRule): string {
  const hostname = rule.hostname.toLowerCase();
  const { pathname } = rule;
  if (!hostnamePattern.test(hostname)) {
    throw new Error(`Invalid hostname: ${rule.hostname}`);
  }

  const source = createAliasKey(hostname, pathname);
  if (
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    whitespaceOrControl.test(pathname) ||
    new URL(pathname, `https://${hostname}`).pathname !== pathname
  ) {
    throw new Error(`Invalid pathname for ${source}: use an encoded absolute path without query, fragment, or dot segments`);
  }
  if (pathname === '/robots.txt') {
    throw new Error(`/robots.txt is reserved: ${source}`);
  }
  return source;
}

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

function assertNoRedirectCycles(nextAliases: ReadonlyMap<string, string>): void {
  const checked = new Set<string>();
  for (const source of nextAliases.keys()) {
    const chain = new Set<string>();
    let cursor: string | undefined = source;

    // Reserved and unregistered aliases have no outgoing edge and end the chain.
    while (cursor !== undefined && nextAliases.has(cursor) && !checked.has(cursor)) {
      if (chain.has(cursor)) {
        throw new Error(`Redirect cycle detected: ${[...chain, cursor].join(' -> ')}`);
      }
      chain.add(cursor);
      cursor = nextAliases.get(cursor);
    }
    for (const alias of chain) checked.add(alias);
  }
}

/** Validate once at startup and keep lookups independent from the config source. */
export function createRedirectTable(rules: readonly RedirectRule[]) {
  const hosts = new Set<string>();
  const destinations = new Map<string, string | null>();
  const preparations = new Map<string, {
    message: PreparationMessage | undefined;
    cachePreparation: boolean;
  }>();
  const nextAliases = new Map<string, string>();

  for (const rule of rules) {
    const source = validateSource(rule);
    if (destinations.has(source)) {
      throw new Error(`Duplicate redirect rule: ${source}`);
    }

    hosts.add(rule.hostname.toLowerCase());
    if (rule.destination === null) {
      destinations.set(source, null);
      preparations.set(source, {
        message: rule.message === undefined ? undefined : { ...rule.message },
        cachePreparation: rule.cachePreparation === true,
      });
    } else {
      const target = parseDestination(rule.destination, source);
      destinations.set(source, target.href);
      // Matching ignores queries and fragments, so cycle detection does too.
      nextAliases.set(source, createAliasKey(target.hostname, target.pathname));
    }
  }

  assertNoRedirectCycles(nextAliases);

  return {
    hasHostname: (hostname: string) => hosts.has(hostname.toLowerCase()),
    // undefined: unregistered; null: reserved; string: redirect destination.
    resolve: (hostname: string, pathname: string) =>
      destinations.get(createAliasKey(hostname, pathname)),
    preparation: (hostname: string, pathname: string) =>
      preparations.get(createAliasKey(hostname, pathname)),
  };
}
