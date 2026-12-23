import assert from 'node:assert/strict';
import { generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { edge } from '../../supabase/functions/werkstatt-ai/entry.ts';

// Loopback-only Auth stand-in, with a new signing key per run. No project credentials.
export async function testEntry({ invoke, secret }, actor, rows) {
  const toml = Deno.readTextFileSync('supabase/config.toml');
  assert.match(toml, /^\[functions\.werkstatt-ai\]\s+verify_jwt\s*=\s*true\s+\[functions\.maxi-voice\]\s+verify_jwt\s*=\s*true\s*$/);
  const pair = await generateKeyPair('ES256');
  const key = crypto.getRandomValues(new Uint8Array(32));
  const issue = (subject, exp = '1m', signer = key) =>
    new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' }).setSubject(subject).setIssuer('fixture')
      .setAudience('authenticated').setExpirationTime(exp).sign(signer);
  const asymmetric = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'ES256' })
    .setSubject(actor).setIssuer('fixture').setAudience('authenticated').setExpirationTime('1m').sign(
      pair.privateKey,
    );
  const anon = await new SignJWT({ role: 'anon' }).setProtectedHeader({ alg: 'HS256' })
    .setIssuer('fixture').setExpirationTime('1m').sign(key);
  const publicKey = 'sb_publishable_' + crypto.randomUUID().replaceAll('-', '').slice(0, 22) + '_' +
    crypto.randomUUID().slice(0, 8);
  const validate = (token, user) =>
    jwtVerify(token, (header) => header.alg === 'ES256' ? pair.publicKey : key, {
      algorithms: ['HS256', 'ES256'],
      issuer: 'fixture',
      ...(user ? { audience: 'authenticated' } : {}),
    });
  const local = { hostname: '127.0.0.1', port: 0, onListen() {} };
  const base = (server) => 'http://127.0.0.1:' + server.addr.port;
  let checks = 0;
  const auth = Deno.serve(local, async (req) => {
    if (
      new URL(req.url).pathname !== '/auth/v1/user' || req.method !== 'GET' ||
      req.headers.get('apikey') !== publicKey
    ) return new Response(null, { status: 400 });
    checks++;
    try {
      const token = req.headers.get('authorization').match(/^Bearer (\S+)$/)[1];
      const { payload } = await validate(token, true);
      return Response.json({ id: payload.sub });
    } catch {
      return new Response(null, { status: 401 });
    }
  });
  const config = {
    WAI_MODE: 'mock',
    WAI_MOCK_MODEL: 'gpt-6-luna',
    WAI_FINGERPRINT_KEY: crypto.randomUUID(),
    WAI_PROJECT_REF: 'a'.repeat(20),
    WAI_RPC_KEY: secret,
    SUPABASE_URL: 'https://' + 'a'.repeat(20) + '.supabase.co',
    SUPABASE_ANON_KEY: publicKey,
  };
  const handlers = Array.from({ length: 4 }, () =>
    edge((k) => config[k], async (url, init) => {
      if (url === config.SUPABASE_URL + '/auth/v1/user') return fetch(base(auth) + '/auth/v1/user', init);
      assert.equal(url, config.SUPABASE_URL + '/rest/v1/rpc/wai_mock_v1');
      assert.equal(init.headers.apikey, publicKey);
      const { payload } = await validate(init.headers.Authorization.slice(7), true);
      return Response.json(await invoke(payload.sub, JSON.parse(init.body)));
    }));
  let calls = 0;
  const forward = (request) => handlers[calls++ % handlers.length](request);
  const server = Deno.serve(local, forward);
  // JWT-only fixture path, with no apikey fallback. Not a hosted gateway.
  const gateway = Deno.serve(local, async (req) => {
    try {
      await validate(req.headers.get('authorization')?.slice(7) ?? '', false);
    } catch {
      return Response.json({ code: 'FIXTURE_GATEWAY' }, { status: 401 });
    }
    return forward(req);
  });
  const post = async (token, body, target = server) => {
    const res = await fetch(base(target) + '/functions/v1/werkstatt-ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  };
  try {
    const body = { company_id: 'a', request_id: crypto.randomUUID(), lang: 'de', message: 'Test' };
    const good = await issue(actor);
    for (
      const token of [
        '',
        'invalid',
        await issue(actor, 1),
        await issue(actor, '1m', crypto.getRandomValues(new Uint8Array(32))),
      ]
    ) {
      const before = calls;
      assert.deepEqual(await post(token, body, gateway), { status: 401, data: { code: 'FIXTURE_GATEWAY' } });
      assert.equal(calls, before);
      assert.deepEqual(await post(token, body), { status: 401, data: { code: 'AUTH' } });
    }
    assert.deepEqual(await post(anon, body, gateway), { status: 401, data: { code: 'AUTH' } });
    assert.equal((await post(publicKey, body)).status, 401);
    assert.equal((await post('sb_publishable_fixture', body)).status, 401);
    assert.equal(checks, 3);
    assert.equal((await post(await issue(crypto.randomUUID()), body)).status, 403);
    assert.equal((await post(good, { ...body, company_id: 'b' })).status, 403);
    assert.equal((await rows()).length, 0);
    assert.equal((await post(good, body, gateway)).status, 200);
    assert.equal((await post(good, body)).status, 409);
    const status = { action: 'status', company_id: 'a', request_id: body.request_id };
    assert.equal((await post(asymmetric, status, gateway)).data.state, 'settled');
    // Four calls for this principal above. All endpoint types share a window.
    const probes = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        post(
          good,
          i % 3 === 0
            ? { ...status, company_id: 'b' }
            : i % 3 === 1
            ? status
            : { action: 'usage', company_id: 'a' },
        )),
    );
    assert.equal(probes.filter((r) => r.status === 429).length, 4);
    assert.ok(probes.every((r) => [200, 403, 429].includes(r.status)));
    assert.equal((await post(good, { ...body, request_id: crypto.randomUUID() })).status, 429);
    assert.equal((await rows()).length, 1);
    console.log(
      'local HS256/ES256 JWT fixtures: gateway vs function, anon refused, four bounded workers, 401/403/409/429, restricted SQL and settlement OK',
    );
  } finally {
    await gateway.shutdown();
    await server.shutdown();
    await auth.shutdown();
  }
}
