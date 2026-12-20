import assert from 'node:assert/strict';
import { jwtVerify, SignJWT } from 'npm:jose@6.1.3';
import { edge } from '../../supabase/functions/werkstatt-ai/entry.ts';

// Loopback-only Auth stand-in, with a new signing key per run. No project credentials.
export async function testEntry(pool, actor, rows) {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const issue = (subject, exp = '1m', signer = key) =>
    new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' }).setSubject(subject).setIssuer('fixture')
      .setAudience('authenticated').setExpirationTime(exp).sign(signer);
  const local = { hostname: '127.0.0.1', port: 0, onListen() {} };
  const base = (server) => 'http://127.0.0.1:' + server.addr.port;
  let checks = 0;
  const auth = Deno.serve(local, async (req) => {
    if (
      new URL(req.url).pathname !== '/auth/v1/user' || req.method !== 'GET' ||
      req.headers.get('apikey') !== 'fixture'
    ) return new Response(null, { status: 400 });
    checks++;
    try {
      const token = req.headers.get('authorization').match(/^Bearer (\S+)$/)[1];
      const { payload } = await jwtVerify(token, key, {
        algorithms: ['HS256'],
        issuer: 'fixture',
        audience: 'authenticated',
      });
      return Response.json({ id: payload.sub });
    } catch {
      return new Response(null, { status: 401 });
    }
  });
  const config = {
    WAI_MODE: 'mock',
    WAI_MOCK_MODEL: 'gpt-6-luna',
    WAI_FINGERPRINT_KEY: crypto.randomUUID(),
    SUPABASE_URL: base(auth),
    SUPABASE_ANON_KEY: 'fixture',
  };
  const server = Deno.serve(local, edge((k) => config[k], pool));
  const post = async (token, body) => {
    const res = await fetch(base(server) + '/functions/v1/werkstatt-ai', {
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
      assert.equal((await post(token, body)).status, 401);
    }
    assert.equal(checks, 3);
    assert.equal((await post(await issue(crypto.randomUUID()), body)).status, 403);
    assert.equal((await post(good, { ...body, company_id: 'b' })).status, 403);
    assert.equal((await rows()).length, 0);
    assert.equal((await post(good, body)).status, 200);
    assert.equal((await post(good, body)).status, 409);
    const status = { action: 'status', company_id: 'a', request_id: body.request_id };
    assert.equal((await post(good, status)).data.state, 'settled');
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
    console.log('loopback Edge + signed fixture JWT, 401/403/409/429, restricted SQL and settlement OK');
  } finally {
    await server.shutdown();
    await auth.shutdown();
  }
}
