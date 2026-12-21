import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { rpcConfig, transport } from '../../supabase/functions/werkstatt-ai/connect.mjs';
import { handler } from '../../supabase/functions/werkstatt-ai/core.mjs';
import { roleToken, sign } from './stage-a/jwt.mjs';

const key = () => randomBytes(32).toString('hex');
const actor = randomUUID(), ref = 'a'.repeat(20), origin = 'https://' + ref + '.supabase.co';
const env = {
  WAI_PROJECT_REF: ref,
  SUPABASE_URL: origin,
  SUPABASE_ANON_KEY: roleToken(key(), 'anon'),
  WAI_RPC_KEY: key(),
  WAI_FINGERPRINT_KEY: key(),
};
const config = (changes = {}) => rpcConfig((k) => ({ ...env, ...changes })[k]);
const token = sign(key(), { role: 'authenticated', sub: actor });
test('fixed HTTPS project and independent capability only, no direct DB driver or credentials', () => {
  assert.equal(config().origin, origin);
  for (const name of Object.keys(env).filter((k) => k !== 'WAI_FINGERPRINT_KEY')) {
    assert.equal(config({ [name]: '' }), null);
  }
  for (
    const url of [
      origin + '/',
      origin + '/path',
      origin + '?x',
      origin + '#y',
      origin + ':443',
      origin + '@example.invalid',
      origin + '.invalid',
      origin.replace('https', 'http'),
      origin.replace(ref, 'b'.repeat(20)),
    ]
  ) {
    assert.equal(config({ SUPABASE_URL: url }), null);
  }
  for (const ref of ['localhost', 'A'.repeat(20), '@'.repeat(20)]) {
    assert.equal(config({ WAI_PROJECT_REF: ref }), null);
  }
  for (const value of [key().slice(1), key().toUpperCase(), env.WAI_FINGERPRINT_KEY]) {
    assert.equal(config({ WAI_RPC_KEY: value }), null);
  }
  assert.equal(config({ SUPABASE_ANON_KEY: roleToken(key(), 'service_role') }), null);
  const dir = new URL('../../supabase/functions/werkstatt-ai/', import.meta.url);
  for (const name of readdirSync(dir)) {
    assert.doesNotMatch(
      readFileSync(new URL(name, dir), 'utf8'),
      /postgres(?:ql)?[:@'"]|DB_URL|DB_PASSWORD|MOCK_DB|service_role|Deno\.(?:connect|startTls)/i,
    );
  }
});
test('verified subject, role and exact protected paths, no prompt or signing keys on wire', async () => {
  const api = transport(config(), (url, o) => {
    assert.equal(o.redirect, 'error');
    assert.equal(o.cache, 'no-store');
    assert.equal(o.credentials, 'omit');
    assert.ok(o.signal instanceof AbortSignal);
    if (o.method === 'GET') {
      assert.equal(url, origin + '/auth/v1/user');
      return Response.json({ id: actor });
    }
    assert.equal(url, origin + '/rest/v1/rpc/wai_mock_v1');
    assert.equal(o.headers.Authorization, 'Bearer ' + token);
    for (const value of [env.WAI_RPC_KEY, env.WAI_FINGERPRINT_KEY, 'PrivateMessage']) {
      assert.ok(!o.body.includes(value));
    }
    return Response.json({ accepted: false });
  });
  assert.equal(await api.verify(token), actor);
  assert.equal(await api.verify(sign(key(), { role: 'authenticated', sub: randomUUID() })), null);
  assert.equal(await api.verify(sign(key(), { role: 'service_role', sub: actor })), null);
  assert.equal(
    await api.forUser(token, actor).admit(actor, { company: 'a', user: actor, message: 'PrivateMessage' }),
    false,
  );
});
test('bounded worker overload, RPC outage and recovery, no hidden retries', async () => {
  let calls = 0, outage = true;
  const api = transport(config(), (_url, o) => {
    if (o.method === 'GET') return Response.json({ id: actor });
    calls++;
    return outage ? new Response(null, { status: 503 }) : Response.json({ accepted: false });
  });
  const app = handler({ ...api, enabled: true, key: key(), model: 'gpt-6-luna' });
  const run = () =>
    app(
      new Request('https://localhost', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify({ company_id: 'a', action: 'usage' }),
      }),
    );
  const held = Array.from({ length: 16 }, () => api.enter());
  const busy = await run();
  assert.equal(busy.status, 503);
  assert.equal(busy.headers.get('Retry-After'), '2');
  assert.equal(calls, 0);
  held.forEach((leave) => leave());
  assert.equal((await run()).status, 503);
  assert.equal(calls, 1);
  outage = false;
  assert.equal((await run()).status, 429);
  assert.equal(calls, 2);
});
