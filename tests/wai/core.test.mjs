import test from 'node:test';
import assert from 'node:assert/strict';
import { cost, handler } from '../../supabase/functions/werkstatt-ai/core.mjs';
const actor = crypto.randomUUID(), origin = 'https://test.invalid';
const body = { company_id: 'abc', request_id: crypto.randomUUID(), message: 'Hilfe', lang: 'de' };
const call = { type: 'function_call', name: 'general_chat', call_id: 'abc', arguments: '{"language":"de"}' };
const response = (item = call) => ({
  status: 'completed',
  output: [item],
  usage: { input_tokens: 100, output_tokens: 100 },
});
function fixture(overrides = {}) {
  const events = [];
  let state = 'missing';
  const db = {
    admit: () => true,
    access(ctx, lease) {
      assert.equal(ctx.user, actor);
      assert.equal(ctx.company, 'abc');
      if (lease) {
        events.push(['reserve', lease]);
        state = 'reserved';
        return { state: 'new' };
      }
      events.push(['access']);
      return { state, quota: { used: 1, limit: 100 } };
    },
    settle(_ctx, amount) {
      events.push(['settle', amount]);
      state = amount === null ? 'uncertain' : 'settled';
      return state;
    },
  };
  const h = handler({
    enabled: true,
    model: 'gpt-6-luna',
    key: 'x'.repeat(32),
    origin,
    db,
    verify: (t) => t === 'synthetic' ? actor : null,
    ...overrides,
  });
  const send = (b = body, headers = {}, method = 'POST') =>
    h(
      new Request(origin, {
        method,
        headers: {
          origin,
          authorization: 'Bearer synthetic',
          'content-type': 'application/json',
          ...headers,
        },
        body: method === 'POST' ? typeof b === 'string' ? b : JSON.stringify(b) : undefined,
      }),
    );
  return { events, send, db };
}
test('integer tariff, no fallback, bounds', () => {
  assert.deepEqual(['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol'].map((m) => cost(m, 3000, 700)), [
    650,
    6500,
    13000,
  ]);
  assert.equal(cost('gpt-6-luna', 1, 1), 1);
  for (
    const args of [['other', 1, 1], ['gpt-6-luna', 0, 1], ['gpt-6-luna', 1, 1001], ['gpt-6-luna', 1.2, 2]]
  ) assert.throws(() => cost(...args));
});
test('off by default, unknown configuration, CORS, methods, expired token, size', async () => {
  for (const opts of [{ enabled: undefined }, { enabled: false }, { key: '' }, { model: 'other' }]) {
    const f = fixture(opts);
    assert.equal((await f.send()).status, 503);
    assert.deepEqual(f.events, []);
  }
  const f = fixture();
  for (
    const [headers, status] of [
      [{ authorization: '' }, 401],
      [{ authorization: 'Bearer expired' }, 401],
      [{ origin: 'null' }, 403],
      [{ origin: 'https://other.invalid' }, 403],
      [{ 'content-type': 'application/jsonp' }, 400],
    ]
  ) {
    assert.equal((await f.send(body, headers)).status, status);
  }
  assert.equal((await f.send(body, {}, 'OPTIONS')).status, 204);
  assert.equal((await f.send(body, {}, 'GET')).status, 405);
  assert.equal((await f.send('a'.repeat(12001))).status, 413);
  assert.deepEqual(f.events, []);
});
test('reject extra fields, tool selection, malformed JSON, suspicious inputs before reserve', async () => {
  const f = fixture();
  for (
    const b of [
      '{',
      'null',
      [],
      { ...body, action: 'usage' },
      { ...body, model: 'x' },
      { ...body, user_id: actor },
      { ...body, company_id: '' },
      { ...body, tools: [] },
      { ...body, request_id: 1 },
      ...[
        '',
        '   ',
        '<script>',
        'https://invalid',
        'a@example.invalid',
        '+49 123 456 78',
        'ABC01234567890123',
        'ي'.repeat(2001),
      ].map((message) => ({ ...body, message })),
    ]
  ) {
    assert.equal((await f.send(b)).status, 400);
  }
  assert.deepEqual(f.events, []);
});
test('DE and AR mock, one tool, refresh permissions, no prompt or model returned', async () => {
  for (const lang of ['de', 'ar']) {
    const f = fixture();
    const res = await f.send({ ...body, lang, message: 'synthetic' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const data = await res.json();
    assert.match(data.answer, lang === 'de' ? /Testmodus/ : /تجريبي/);
    assert.equal(data.evidence.length, 1);
    assert.deepEqual(f.events.map((e) => e[0]), ['reserve', 'access', 'settle', 'access']);
    assert.ok(f.events[2][1] > 0 && f.events[2][1] < f.events[0][1].amount);
    assert.doesNotMatch(JSON.stringify([data, f.events]), /synthetic/);
    assert.equal(data.model, undefined);
  }
});
test('usage and request status never call provider or reserve', async () => {
  const f = fixture({ respond: () => assert.fail() });
  for (
    const b of [{ company_id: 'abc', action: 'usage' }, {
      company_id: 'abc',
      action: 'status',
      request_id: body.request_id,
    }]
  ) {
    assert.equal((await f.send(b)).status, 200);
  }
  assert.deepEqual(f.events, [['access'], ['access']]);
});
test('admission: shared limit is 429, missing capacity is 503, nothing reserved', async () => {
  for (const [answer, status, code] of [[false, 429, 'LIMIT'], [undefined, 429, 'LIMIT'], ['DISABLED', 503, 'DISABLED']]) {
    const f = fixture();
    f.db.admit = () => answer;
    const r = await f.send();
    assert.equal(r.status, status);
    assert.deepEqual(await r.json(), { code });
    assert.deepEqual(f.events, []);
  }
});
test('denial, quota, replay, DB outage fail closed', async () => {
  for (const [code, status] of [['DENIED', 403], ['LIMIT', 429], ['DUPLICATE', 409], ['DISABLED', 503]]) {
    let n = 0;
    const f = fixture({ db: { admit: () => true, access: () => ({ code }) }, respond: () => n++ });
    assert.equal((await f.send()).status, status);
    assert.equal(n, 0);
  }
  const f = fixture({
    verify: () => {
      throw Error('sensitive');
    },
  });
  assert.deepEqual(await (await f.send()).json(), { code: 'UNAVAILABLE' });
});
test('no catalog, arbitrary tools, extra args, multiple calls or prototype names', async () => {
  for (
    const item of [
      { ...call, name: 'search_parts_by_number' },
      { ...call, name: 'constructor' },
      { ...call, arguments: '{"language":"de","company_id":"x"}' },
      { ...call, arguments: '{"language":"ar"}' },
      { ...call, arguments: '{"language":"ar","language":"de"}' },
      { ...call, arguments: '[]' },
      { ...call, arguments: '{' },
      { ...call, url: 'x' },
    ]
  ) {
    const f = fixture({ respond: () => response(item) });
    assert.equal((await f.send()).status, 403);
    assert.deepEqual(f.events.map((e) => e[0]), ['reserve', 'settle']);
  }
  const f = fixture({ respond: () => ({ ...response(), output: [call, call] }) });
  assert.equal((await f.send()).status, 503);
});
test('tool loop bounded at two rounds, one tool, no parallel calls or storage', async () => {
  const calls = [];
  const f = fixture({
    respond: (b) => {
      calls.push(b);
      return response();
    },
  });
  assert.equal((await f.send()).status, 403);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].tools[0].strict, true);
  assert.equal(calls[1].tools.length, 0);
  assert.ok(calls.every((b) => b.store === false && b.parallel_tool_calls === false));
  assert.equal(f.events.at(-1)[1], 120);
});
test('lost permission stops tool dispatch, failed settlement suppresses answer', async () => {
  let n = 0;
  const f = fixture({
    respond: () => {
      n++;
      return response();
    },
  });
  f.db.access = (_, lease) => lease ? { state: 'new' } : { code: 'DENIED' };
  assert.equal((await f.send()).status, 403);
  assert.equal(n, 1);
  const g = fixture();
  g.db.settle = () => {
    throw Error('private');
  };
  assert.deepEqual(await (await g.send()).json(), { code: 'UNAVAILABLE' });
});
test('unknown, missing usage, overage and deadline retain entire lease', async () => {
  for (
    const respond of [
      () => {
        throw Error('unknown');
      },
      () => ({}),
      () => ({ ...response(), usage: { input_tokens: 99999, output_tokens: 1 } }),
      () => new Promise(() => {}),
    ]
  ) {
    const f = fixture({ respond, timeout: 80 });
    assert.equal((await f.send()).status, 503);
    await new Promise((resolve) => setTimeout(resolve, 2));
    assert.deepEqual(f.events.at(-1), ['settle', null]);
  }
});
test('reservation committed after the deadline is settled at 0 without a provider call', async () => {
  let calls = 0;
  const f = fixture({
    timeout: 30,
    respond: () => {
      calls++;
      return response();
    },
  });
  const access = f.db.access;
  f.db.access = async (ctx, lease) => {
    if (lease) await new Promise((resolve) => setTimeout(resolve, 60));
    return access(ctx, lease);
  };
  assert.equal((await f.send()).status, 503);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(calls, 0);
  assert.deepEqual(f.events.map((e) => e[0]), ['reserve', 'settle']);
  assert.deepEqual(f.events.at(-1), ['settle', 0]);
});

test('stalled upload is cancelled and unlocked before 503, late completion cannot authenticate', async () => {
  let auth = 0, access = 0, cancelled = false, producer;
  const h = handler({
    enabled: true,
    model: 'gpt-6-luna',
    key: 'x'.repeat(32),
    timeout: 30,
    verify() {
      auth++;
      return actor;
    },
    db: {
      admit() {
        access++;
        return true;
      },
      access() {
        access++;
      },
    },
  });
  const stream = new ReadableStream({
    start(c) {
      producer = c;
      c.enqueue(new TextEncoder().encode('{'));
    },
    cancel() {
      cancelled = true;
      return new Promise(() => {});
    },
  });
  const req = new Request(origin, {
    method: 'POST',
    duplex: 'half',
    body: stream,
    headers: { authorization: 'Bearer synthetic', 'content-type': 'application/json' },
  });
  const res = await h(req);
  assert.equal(res.status, 503);
  const observed = { cancelled, locked: req.body.locked };
  try {
    producer.enqueue(new TextEncoder().encode(JSON.stringify(body).slice(1)));
    producer.close();
  } catch (e) {
    assert.ok(e instanceof TypeError);
  }
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual({ ...observed, auth, access }, { cancelled: true, locked: false, auth: 0, access: 0 });
});

test('upload reader released after oversized, malformed, errored and disconnected bodies', async () => {
  const h = handler({
    enabled: true,
    model: 'gpt-6-luna',
    key: 'x'.repeat(32),
    verify() {
      assert.fail();
    },
  });
  for (const [kind, status] of [['large', 413], ['invalid', 400], ['error', 503], ['abort', 503]]) {
    const ctl = new AbortController();
    let cancelled = false;
    const stream = new ReadableStream({
      start(c) {
        if (kind === 'large') c.enqueue(new Uint8Array(12001));
        if (kind === 'invalid') {
          c.enqueue(new Uint8Array([255]));
          c.close();
        }
        if (kind === 'error') c.error(Error());
      },
      cancel() {
        cancelled = true;
      },
    });
    const req = new Request(origin, {
      method: 'POST',
      duplex: 'half',
      signal: ctl.signal,
      body: stream,
      headers: { authorization: 'Bearer synthetic', 'content-type': 'application/json' },
    });
    const result = h(req);
    if (kind === 'abort') ctl.abort();
    assert.equal((await result).status, status);
    assert.equal(req.body.locked, false);
    if (kind === 'abort' || kind === 'large') assert.ok(cancelled);
  }
});

test('verified endpoint throttle fails closed before any ledger access', async () => {
  for (
    const payload of [body, { company_id: 'abc', action: 'usage' }, {
      company_id: 'abc',
      action: 'status',
      request_id: body.request_id,
    }]
  ) {
    const f = fixture();
    f.db.admit = (user) => {
      assert.equal(user, actor);
      return false;
    };
    assert.equal((await f.send(payload)).status, 429);
    f.db.admit = () => {
      throw Error('offline');
    };
    assert.equal((await f.send(payload)).status, 503);
    assert.deepEqual(f.events, []);
  }
});
