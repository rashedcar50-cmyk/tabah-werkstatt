import { handler } from './core.mjs';
import { rpcConfig, transport } from './connect.mjs';

export function edge(env: (key: string) => string | undefined, send = fetch) {
  const config = rpcConfig(env);
  return handler({
    enabled: env('WAI_MODE') === 'mock' && !!config,
    origin: env('WAI_ORIGIN'),
    key: env('WAI_FINGERPRINT_KEY'),
    model: env('WAI_MOCK_MODEL'),
    ...(config ? transport(config, send) : {}),
  });
}
