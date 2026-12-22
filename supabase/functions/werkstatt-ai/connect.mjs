import { ledger } from './ledger.mjs';

// A role filter, never a signature check. GoTrue and PostgREST verify the JWT independently.
function claims(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[2]) return null;
    return JSON.parse(atob(parts[1].replaceAll('-', '+').replaceAll('_', '/')));
  } catch {
    return null;
  }
}

// This is an application key only. Supabase validates it on both HTTPS routes.
// Do not guess a key from a map or fall back to privileged environment variables.
function publicKey(value) {
  if (typeof value !== 'string') return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{22}_[A-Za-z0-9_-]{8}$/.test(value)) return true;
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value)) return false;
  const payload = claims(value);
  if (payload?.role !== 'anon' || 'sub' in payload) return false;
  try {
    const header = value.split('.')[0].replaceAll('-', '+').replaceAll('_', '/');
    return JSON.parse(atob(header)).alg === 'HS256';
  } catch {
    return false;
  }
}

export function rpcConfig(env) {
  const ref = env('WAI_PROJECT_REF');
  const anon = env('SUPABASE_ANON_KEY');
  const key = env('WAI_RPC_KEY');
  if (
    !ref || !/^[a-z]{20}$/.test(ref) || !publicKey(anon) ||
    !key || !/^[a-f0-9]{64}$/.test(key) || key === env('WAI_FINGERPRINT_KEY') || key === anon
  ) return null;
  const origin = 'https://' + ref + '.supabase.co';
  return env('SUPABASE_URL') === origin ? { origin, anon, key } : null;
}

export function transport({ origin, anon, key }, send = fetch) {
  let active = 0;
  async function request(token, payload, signal) {
    const url = origin + (payload ? '/rest/v1/rpc/wai_mock_v1' : '/auth/v1/user');
    const deadline = AbortSignal.timeout(3500);
    const response = await send(url, {
      method: payload ? 'POST' : 'GET',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      headers: { apikey: anon, Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: payload && JSON.stringify(payload),
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
    if (response.status !== 200 || response.redirected) {
      await response.body?.cancel();
      if (!payload && [401, 403].includes(response.status)) return null;
      throw Error('UNAVAILABLE');
    }
    return response.json();
  }
  return {
    enter() {
      if (active >= 16) return null;
      active++;
      return () => {
        active--;
      };
    },
    async verify(token, signal) {
      if (token === anon || token.startsWith('sb_')) return null;
      const jwt = claims(token);
      if (jwt?.role && jwt.role !== 'authenticated') return null;
      const user = await request(token, undefined, signal);
      return jwt?.role === 'authenticated' && jwt.sub === user?.id ? user?.id : null;
    },
    forUser(token, actor) {
      return ledger(actor, key, (payload) => request(token, payload));
    },
  };
}
