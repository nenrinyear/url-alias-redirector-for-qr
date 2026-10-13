import { createRedirectTable } from '../src/redirect-table';
import { redirects } from '../src/redirects';

createRedirectTable(redirects);
console.log(`Validated ${redirects.length} redirect rule(s).`);
