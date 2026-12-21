// Synthetic, per-role inputs only. No fallback to process.env or a shared secret directory.
const fields = {
  browser: ['anon', 'login', 'password'],
  edge: ['rpcKey', 'fingerprint', 'anon'],
  setup: ['pg', 'signing', 'service'],
};

export function dispatch(role, input, start) {
  if (!Object.hasOwn(fields, role)) throw Error('Unknown fixture role');
  const keys = fields[role];
  if (Object.keys(input).length !== keys.length ||
      keys.some(k => !Object.hasOwn(input, k) || typeof input[k] !== 'string' || !input[k].trim())) {
    throw Error('Missing or unexpected fixture');
  }
  return start(Object.freeze(Object.fromEntries(keys.map(k => [k, input[k]]))));
}

// Missing paths, dead services, wrong object types and probe errors prove no denial.
export async function assertDenied(probe) {
  try {
    await probe();
  } catch (e) {
    if (e.code === 'EACCES' || e.code === 'EPERM') return;
    throw e;
  }
  throw Error('Access unexpectedly succeeded');
}
