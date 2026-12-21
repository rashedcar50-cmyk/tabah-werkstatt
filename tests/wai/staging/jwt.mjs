// HS256 tokens for synthetic, per-run secrets (P1-8 harness). Never logged.
import { createHmac } from 'node:crypto';
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
export function sign(secret, payload) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('weak secret');
  const head = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(payload);
  return head + '.' + createHmac('sha256', secret).update(head).digest('base64url');
}
export const roleToken = (secret, role, ttl = 7200) =>
  sign(secret, { iss: 'supabase-demo', role, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + ttl });
