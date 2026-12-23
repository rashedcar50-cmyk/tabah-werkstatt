import { handler } from './core.mjs';
import { rpcConfig, transport } from './connect.mjs';
import { provider } from './provider.mjs';

export function edge(env: (key: string) => string | undefined, send = fetch) {
  const config = rpcConfig(env);
  // 'live' needs its own switch and a provider key. Anything else is the simulation or off.
  const live = env('WAI_MODE') === 'live';
  const secret = live ? env('WAI_OPENAI_KEY') || env('OPENAI_API_KEY') : undefined;
  const ready = live ? /^sk-[A-Za-z0-9_-]{20,}$/.test(secret ?? '') : env('WAI_MODE') === 'mock';
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;
  return handler({
    defer: (work: Promise<unknown>) => runtime?.waitUntil(work),
    enabled: ready && !!config,
    origin: env('WAI_ORIGIN'),
    key: env('WAI_FINGERPRINT_KEY'),
    model: env(live ? 'WAI_MODEL' : 'WAI_MOCK_MODEL'),
    ...(ready && secret ? { live: provider(secret, send) } : {}),
    // Web search is part of the live mode, WAI_WEB=off switches it off. The fast tier costs twice as much, so it
    // needs WAI_TIER=fast (owner 23.12.2026).
    web: env('WAI_WEB') !== 'off',
    tier: env('WAI_TIER') === 'fast' ? 'priority' : undefined,
    ...(config ? transport(config, send) : {}),
  });
}
