import { handler } from './core.mjs';
import { ledger } from './ledger.mjs';
// deno-lint-ignore no-import-prefix -- same pinned driver type as index.ts.
import type postgres from 'npm:postgres@3.4.7';

// Both the deployed bootstrap and the loopback integration test use this entrypoint.
export function edge(env: (key: string) => string | undefined, pool: ReturnType<typeof postgres> | null) {
  const url = env('SUPABASE_URL');
  const anon = env('SUPABASE_ANON_KEY');
  const enabled = env('WAI_MODE') === 'mock' && !!url && !!anon && !!pool;
  return handler({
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
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) return null;
        throw Error('AUTH_UNAVAILABLE');
      }
      return (await response.json()).id;
    },
  });
}
