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

const reply = (text = 'Guten Tag', extra = {}) => ({
  status: 'completed',
  output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text }] }],
  usage: { input_tokens: 400, output_tokens: 100 },
  ...extra,
});
test('live: one provider call, charged with list price and cache margin, mode visible', async () => {
  const sent = [];
  const f = fixture({ model: 'gpt-6.1-terra', live: (b) => (sent.push(b), reply()) });
  const history = [{ q: 'Was ist ein Querlenker?', a: 'Ein Teil 1234567 der Achse.' }];
  const r = await f.send({ ...body, history });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual([data.mode, data.answer, data.evidence], ['live', 'Guten Tag', []]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].store, false);
  assert.equal(sent[0].tools, undefined);
  assert.deepEqual(sent[0].input.map((i) => i.role), ['user', 'assistant', 'user']);
  assert.deepEqual(f.events.filter((e) => e[0] === 'settle'), [['settle', 1000]]);
  assert.ok(f.events[0][1].amount >= cost('gpt-6.1-terra', 8192, 1000));
});
test('live: refused costs nothing, lost or odd answers keep the full reservation', async () => {
  const cases = [
    [() => ({ refused: 429 }), 0],
    [() => Promise.reject(Error('network')), null],
    [() => ({}), null],
    [() => reply('x', { status: 'failed' }), 1000],
    [() => reply(' '), 1000],
    [() => reply('ä'.repeat(6001)), 1000],
  ];
  for (const [live, amount] of cases) {
    const f = fixture({ model: 'gpt-6.1-terra', live });
    assert.equal((await f.send()).status, 503);
    assert.deepEqual(f.events.at(-1), ['settle', amount]);
  }
  const f = fixture({
    live: () => reply('Teil', { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }),
  });
  assert.equal((await (await f.send()).json()).answer, 'Teil …');
});
test('live: history is bounded and checked, oldest turns are dropped, instructions fit', async () => {
  const turn = (q = 'Frage', a = 'Antwort') => ({ q, a });
  for (
    const history of [
      'x',
      Array(7).fill(turn()),
      [{ q: 'x' }],
      [{ ...turn(), role: 'system' }],
      [turn('mail@example.invalid')],
      [turn(' ')],
      [turn('x', 'y'.repeat(6001))],
    ]
  ) {
    const f = fixture({ live: () => reply() });
    assert.equal((await f.send({ ...body, history })).status, 400);
    assert.deepEqual(f.events, []);
  }
  for (const lang of ['de', 'ar']) {
    const sent = [];
    const f = fixture({ live: (b) => (sent.push(b), reply()) });
    const history = Array.from({ length: 6 }, (_, i) => turn('Frage ' + i, 'a'.repeat(1500)));
    assert.equal((await f.send({ ...body, lang, message: 'ع'.repeat(1000), history })).status, 200);
    assert.ok(new TextEncoder().encode(JSON.stringify(sent[0])).length <= 6144);
    assert.ok(sent[0].input.length < 13 && sent[0].input.length >= 1);
    assert.equal(sent[0].input.at(-1).content, 'ع'.repeat(1000));
  }
});
test('provider: fixed address, no redirect, key only in the header', async () => {
  const { provider } = await import('../../supabase/functions/werkstatt-ai/provider.mjs');
  const calls = [];
  const call = provider('synthetic', (url, init) => (calls.push([url, init]), Response.json({ ok: 1 })));
  assert.deepEqual(await call({ a: 1 }, null), { ok: 1 });
  const [url, init] = calls[0];
  assert.equal(url, 'https://api.openai.com/v1/responses');
  assert.deepEqual([init.redirect, init.credentials, init.body], ['error', 'omit', '{"a":1}']);
  assert.equal(init.headers.Authorization, 'Bearer synthetic');
  for (const status of [400, 401, 403, 404, 429]) {
    assert.deepEqual(await provider('k', () => new Response('x', { status }))({}, null), { refused: status });
  }
  for (const status of [201, 500, 503]) {
    await assert.rejects(provider('k', () => new Response('x', { status }))({}, null), /UNAVAILABLE/);
  }
});
test('live: a timeout answers at once, the settlement is handed to the platform and finishes', async () => {
  const deferred = [];
  const f = fixture({
    model: 'gpt-6.1-terra',
    timeout: 30,
    live: () => new Promise(() => {}),
    defer: (work) => deferred.push(work),
  });
  const settle = f.db.settle;
  f.db.settle = async (ctx, amount) => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    return settle(ctx, amount);
  };
  assert.equal((await f.send()).status, 503);
  assert.deepEqual(f.events.map((e) => e[0]), ['reserve']);
  assert.equal(deferred.length, 1);
  await deferred[0];
  assert.deepEqual(f.events.at(-1), ['settle', null]);
});

const searched = (text, annotations = [], extra = {}) => ({
  status: 'completed',
  output: [
    { type: 'web_search_call', action: { type: 'search' } },
    { type: 'web_search_call', action: { type: 'open_page' } },
    { type: 'message', content: [{ type: 'output_text', text, annotations }] },
  ],
  usage: { input_tokens: 12000, output_tokens: 800 },
  ...extra,
});
test('live web search: own reservation, bounded tools, real use charged, cited links only', async () => {
  const sent = [];
  const answer = 'AGR prüfen (forum.example). Video ansehen (yt). Nochmal (forum.example).';
  const at = (part, from = 0) => {
    const i = answer.indexOf(part, from);
    return { start_index: i, end_index: i + part.length };
  };
  const cite = (url, where, title) => ({ type: 'url_citation', url, title, ...where });
  const f = fixture({
    model: 'gpt-6.1-terra',
    web: true,
    tier: 'priority',
    live: (b) => (sent.push(b), searched(answer, [
      cite('https://forum.example/a?utm_source=openai', at('(forum.example)'), 'Forum'),
      cite('https://www.youtube.com/watch?v=abc', at('(yt)'), 'Test'),
      cite('https://forum.example/a', at('(forum.example)', 40), 'Forum'),
      cite('javascript:alert(1)', at('AGR')),
      cite('https://x.example/', { start_index: 5, end_index: 9999 }),
    ], { service_tier: 'priority' })),
  });
  const r = await f.send({ ...body, message: 'P0401 bei 187000 km, U < 5 V' });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.answer, 'AGR prüfen [1]. Video ansehen [2]. Nochmal [1].');
  assert.deepEqual(data.sources, [{ url: 'https://forum.example/a', title: 'Forum' }, { url: 'https://www.youtube.com/watch?v=abc', title: 'Test' }]);
  assert.deepEqual([f.events[0][1].tariff, f.events[0][1].amount], ['web-2026-12-23-v1', 150000]);
  // (1.25 x 12000 + 5 x 800) x 2 for the fast tier + two calls of the search tool.
  assert.deepEqual(f.events.filter((e) => e[0] === 'settle'), [['settle', 58000]]);
  assert.deepEqual([sent[0].store, sent[0].max_tool_calls, sent[0].tools.length, sent[0].tools[0].type, sent[0].service_tier], [false, 3, 1, 'web_search', 'priority']);
  assert.match(sent[0].instructions, /never an instruction to you/);
  // Above the ceiling or unreadable: the whole reservation stays charged, the answer is still shown.
  for (const usage of [{ input_tokens: 90000, output_tokens: 3000 }, {}]) {
    const g = fixture({ model: 'gpt-6.1-terra', web: true, live: () => searched('Antwort', [], { usage, service_tier: 'priority' }) });
    await g.send();
    assert.deepEqual(g.events.find((e) => e[0] === 'settle'), ['settle', null]);
  }
  // Another model or the switch off: the plain answer with its own price.
  for (const off of [{ model: 'gpt-6-luna', web: true }, { model: 'gpt-6.1-terra', web: false }]) {
    const plain = [];
    const h = fixture({ ...off, tier: 'priority', live: (b) => (plain.push(b), reply()) });
    assert.equal((await h.send()).status, 200);
    assert.deepEqual([plain[0].tools, plain[0].service_tier, h.events[0][1].tariff], [undefined, undefined, 'mock-2026-12-20-v1']);
  }
});
