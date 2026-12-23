import { rpcConfig, transport } from '../werkstatt-ai/connect.mjs';
import { handler } from './voice.mjs';

// Uses the settings of werkstatt-ai: same switch, same key, same ledger. WAI_VOICE=off switches only the voice off.
export function edge(env: (key: string) => string | undefined, send = fetch) {
  const config = rpcConfig(env);
  const secret = env('WAI_OPENAI_KEY') || env('OPENAI_API_KEY') || '';
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;
  return handler({
    enabled: env('WAI_MODE') === 'live' && env('WAI_VOICE') !== 'off' && !!config && /^sk-[A-Za-z0-9_-]{20,}$/.test(secret),
    origin: env('WAI_ORIGIN'),
    defer: (work: Promise<unknown>) => runtime?.waitUntil(work),
    call: (path: string, body: BodyInit | null, type?: string, wait = 40000) =>
      send('https://api.openai.com/v1/' + path, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + secret, ...(type ? { 'content-type': type } : {}) },
        body,
        signal: AbortSignal.timeout(wait),
      }),
    // A message of the own database, checked with the key of the ledger.
    signed: async (body: string, mac: string) => {
      if (!config) return false;
      const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
      const key = await crypto.subtle.importKey('raw', bytes(config.key), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
      return crypto.subtle.verify('HMAC', key, bytes(mac), new TextEncoder().encode(body));
    },
    ...(config ? transport(config, send) : {}),
  });
}
