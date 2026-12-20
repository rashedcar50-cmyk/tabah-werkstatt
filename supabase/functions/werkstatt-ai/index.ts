// deno-lint-ignore no-import-prefix -- pinned like the fiscal Edge function, no shared import map.
import postgres from 'npm:postgres@3.4.7';
import { handler } from './core.mjs';
import { ledger } from './ledger.mjs';

const env = Deno.env.get;
const url = env('SUPABASE_URL');
const anon = env('SUPABASE_ANON_KEY');
const dbUrl = env('WAI_MOCK_DB_URL');
const enabled = env('WAI_MODE') === 'mock' && !!url && !!anon && !!dbUrl;
const pool = enabled
  ? postgres(dbUrl!, {
    prepare: false,
    ssl: 'require',
    max: 3,
    idle_timeout: 10,
    connect_timeout: 4,
    onnotice: () => {},
  })
  : null;

Deno.serve(handler({
  enabled,
  origin: env('WAI_ORIGIN'),
  key: env('WAI_FINGERPRINT_KEY'),
  model: env('WAI_MOCK_MODEL'),
  db: pool && ledger(pool),
  async verify(token: string, signal: AbortSignal) {
    const response = await fetch(new URL('/auth/v1/user', url!), {
      headers: { apikey: anon!, Authorization: 'Bearer ' + token },
      signal,
      redirect: 'error',
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw Error('AUTH_UNAVAILABLE');
    return (await response.json()).id;
  },
}));
