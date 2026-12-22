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

function chatRequest(jwt, id, signal) {
  return new Request('https://localhost', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + jwt, 'content-type': 'application/json' },
    body: JSON.stringify({ company_id: 'a', request_id: id, message: 'Test', lang: 'de' }),
    signal,
  });
}

for (const valid of [true, false]) {
  test('64 blocked Auth calls, ' + (valid ? 'same signed JWT and turn' : 'invalid tokens'), async () => {
    const id = randomUUID();
    const barrier = Promise.withResolvers(), release = Promise.withResolvers();
    let auth = 0, busy = 0, state = 'missing';
    const calls = { admit: 0, reserve: 0, settle: 0, status: 0 };
    // Account for every request before releasing any Auth call. No scheduling sleeps.
    const arrived = () => {
      if (auth + busy === 64) barrier.resolve();
    };
    const api = transport(config(), async (_url, init) => {
      if (init.method === 'GET') {
        auth++;
        arrived();
        await release.promise;
        return valid ? Response.json({ id: actor }) : new Response(null, { status: 401 });
      }
      const proof = JSON.parse(JSON.parse(init.body).p_body);
      assert.equal(proof.id, id);
      assert.equal(proof.actor, actor);
      calls[proof.op]++;
      if (proof.op === 'admit') return Response.json({ accepted: true });
      if (proof.op === 'reserve') {
        if (state !== 'missing') return Response.json({ code: 'DUPLICATE' });
        state = 'reserved';
        return Response.json({ state: 'new' });
      }
      if (proof.op === 'settle') {
        assert.equal(state, 'reserved');
        state = 'settled';
      }
      return Response.json({ state });
    });
    const app = handler({ ...api, enabled: true, key: key(), model: 'gpt-6-luna' });
    const requests = Array.from({ length: 64 }, async () => {
      const res = await app(chatRequest(valid ? token : randomUUID(), id));
      if (res.status === 503) {
        busy++;
        arrived();
        assert.equal(res.headers.get('Retry-After'), '2');
        assert.equal((await res.json()).code, 'BUSY');
      }
      return res.status;
    });
    await barrier.promise;
    const peak = auth;
    const before = calls.admit;
    release.resolve();
    const statuses = await Promise.all(requests);
    assert.equal(peak, 16);
    assert.equal(before, 0);
    assert.equal(auth, 16);
    assert.equal(busy, 48);
    assert.equal(statuses.filter((s) => s === 401).length, valid ? 0 : 16);
    assert.equal(statuses.filter((s) => s === 200).length, valid ? 1 : 0);
    assert.equal(statuses.filter((s) => s === 409).length, valid ? 15 : 0);
    assert.deepEqual(
      calls,
      valid
        ? { admit: 16, reserve: 16, settle: 1, status: 2 }
        : { admit: 0, reserve: 0, settle: 0, status: 0 },
    );
    checkCapacity(api);
  });
}

function checkCapacity(api) {
  const slots = Array.from({ length: 16 }, () => api.enter());
  assert.ok(slots.every((leave) => typeof leave === 'function'));
  assert.equal(api.enter(), null);
  slots.forEach((leave) => leave());
}

test('Auth rejection, network failure, cancellation and stalled deadline restore all slots', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let mode, rpc = 0, cancelled = 0;
  let pending;
  const late = Promise.withResolvers();
  const api = transport(config(), (_url, init) => {
    if (init.method !== 'GET') {
      rpc++;
      return Response.json({ accepted: false });
    }
    if (mode === 'rejected') return new Response(null, { status: 403 });
    if (mode === 'failure') throw Error('offline');
    if (mode === 'recovered') return Response.json({ id: actor });
    pending.resolve();
    // Even an uncooperative Auth stand-in must not hold capacity or resume the ledger.
    if (mode === 'deadline') return late.promise;
    return new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => {
        cancelled++;
        reject(init.signal.reason);
      }, { once: true });
    });
  });
  const app = handler({ ...api, enabled: true, key: key(), model: 'gpt-6-luna', timeout: 100 });
  for (mode of ['rejected', 'failure', 'cancel', 'deadline']) {
    pending = Promise.withResolvers();
    const controller = new AbortController();
    const response = app(chatRequest(token, randomUUID(), controller.signal));
    if (mode === 'cancel' || mode === 'deadline') {
      await pending.promise;
      if (mode === 'cancel') controller.abort();
      else t.mock.timers.tick(100);
    }
    const result = await response;
    assert.equal(result.status, mode === 'rejected' ? 401 : 503);
    assert.equal(rpc, 0);
    checkCapacity(api);
  }
  assert.equal(cancelled, 1);
  late.resolve(Response.json({ id: actor }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(rpc, 0);
  checkCapacity(api);
  mode = 'recovered';
  assert.equal((await app(chatRequest(token, randomUUID()))).status, 429);
  assert.equal(rpc, 1);
  checkCapacity(api);
});

test('publishable or legacy anon only as apikey, verified user JWT required on both routes', async () => {
  const part = (n) => randomBytes(n).toString('base64url');
  const publishable = 'sb_publishable_' + part(16) + '_' + part(6);
  const privileged = roleToken(key(), 'service_role');
  const secret = 'sb_secret_' + part(16) + '_' + part(6);
  for (
    const bad of [
      undefined,
      '',
      secret,
      privileged,
      token,
      'sb_publishable_',
      publishable.slice(0, -1),
      publishable + ' ',
      publishable + '\n',
      publishable.replace('_', '/'),
      'Bearer ' + publishable,
      env.SUPABASE_ANON_KEY.split('.').slice(0, 2).join('.') + '.x',
      sign(key(), { role: 'anon', sub: actor }),
    ]
  ) {
    assert.equal(config({ SUPABASE_ANON_KEY: bad }), null);
  }
  for (const apikey of [publishable, env.SUPABASE_ANON_KEY]) {
    const paths = [];
    const api = transport(config({ SUPABASE_ANON_KEY: apikey }), (url, init) => {
      paths.push(url);
      assert.equal(init.headers.apikey, apikey);
      assert.equal(init.headers.Authorization, 'Bearer ' + token);
      return Response.json(init.method === 'GET' ? { id: actor } : { accepted: true });
    });
    for (const wrong of [publishable, secret, privileged, env.SUPABASE_ANON_KEY]) {
      assert.equal(await api.verify(wrong), null);
    }
    assert.equal(paths.length, 0);
    assert.equal(await api.verify(token), actor);
    assert.equal(await api.forUser(token, actor).admit(actor, { company: 'a', user: actor }), true);
    assert.deepEqual(paths, [origin + '/auth/v1/user', origin + '/rest/v1/rpc/wai_mock_v1']);
  }
});
