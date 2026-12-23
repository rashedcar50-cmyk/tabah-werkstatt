import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { command, dictation, handler, live, look, session } from '../../supabase/functions/maxi-voice/voice.mjs';
const actor = crypto.randomUUID(), origin = 'https://test.invalid', id = crypto.randomUUID();
const start = { action: 'start', company_id: 'abc', request_id: id, lang: 'ar', face: 'mann', sdp: 'v=0\r\no=- 1' };
function fixture(over = {}) {
  const events = [], sent = [];
  const db = {
    admit: () => true,
    access: (ctx, lease) => (events.push(['reserve', ctx.company, lease.model, lease.tariff, lease.amount]), { state: 'new' }),
    settle: (_ctx, amount) => (events.push(['settle', amount]), amount === null ? 'uncertain' : 'settled'),
  };
  const h = handler({
    enabled: true,
    origin,
    verify: (t) => t === 'synthetic' ? actor : null,
    forUser: () => ({ ...db, ...over.db }),
    call: (path, body, type) => (sent.push([path, body, type]), over.answer?.() ?? Response.json({ session: { id: 's' }, transport: { type: 'webrtc', sdp: 'v=0 answer' } }, { status: 201 })),
    ...over.deps,
  });
  const send = (b, headers = {}) =>
    h(new Request(origin, {
      method: 'POST',
      headers: { origin, authorization: 'Bearer synthetic', ...(b instanceof FormData ? {} : { 'content-type': 'application/json' }), ...headers },
      body: b instanceof FormData ? b : JSON.stringify(b),
    }));
  return { events, sent, send };
}
test('voice: session with the chosen voice, reserved first, open until its end is reported', async () => {
  const f = fixture();
  const r = await f.send(start);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { request_id: id, sdp: 'v=0 answer', seconds: 600, rests: true });
  const known = fixture();
  await known.send({ ...start, memory: 'User: RZ FN 4747' });
  const talk = JSON.parse(known.sent[0][1]).session;
  for (const t of [talk.instructions, talk.delegation.responses.instructions]) assert.match(t, /MEMORY\nUser: RZ FN 4747\nEND/);
  assert.equal((await fixture().send({ ...start, memory: 'x'.repeat(9001) })).status, 400);
  assert.deepEqual(f.events, [['reserve', 'abc', 'gpt-live-1.2', 'voice-2026-12-23-v1', 600000]]);
  const [path, body, type] = f.sent[0], sentBody = JSON.parse(body);
  assert.deepEqual([path, type, sentBody.session.audio.output.voice, sentBody.transport], ['live/sessions', 'application/json', 'cedar', { type: 'webrtc', sdp: start.sdp }]);
  assert.equal(session('de', 'frau').audio.output.voice, 'marin');
  assert.match(sentBody.session.instructions, /a man[^]*Arabic[^]*masculine/);
  assert.deepEqual(sentBody.session.delegation.responses.tools.map((t) => t.type), ['web_search', 'function']);
  // Ninety seconds and two lookups. Never less than the opening charge, never more than reserved.
  for (const [seconds, lookups, amount] of [[90, 2, 105000], [0, 0, 12500], [9999, 99, 600000]]) {
    const g = fixture();
    assert.deepEqual(await (await g.send({ action: 'end', company_id: 'abc', request_id: id, seconds, lookups })).json(), { state: 'settled' });
    assert.deepEqual(g.events, [['settle', amount]]);
  }
});
test('voice: refused costs nothing, unclear keeps the reservation, limits and strangers stop before the provider', async () => {
  const log = console.error;
  console.error = () => {};
  try {
    for (const [answer, status, amount] of [
      [() => Response.json({ error: { code: 'x' } }, { status: 400 }), 503, 0],
      [() => Response.json({}, { status: 429 }), 429, 0],
      [() => new Response('x', { status: 500 }), 503, null],
      [() => Response.json({}, { status: 201 }), 503, null],
    ]) {
      const f = fixture({ answer });
      assert.equal((await f.send(start)).status, status);
      assert.deepEqual(f.events.at(-1), ['settle', amount]);
    }
  } finally {
    console.error = log;
  }
  for (const [over, b, headers, status] of [
    [{ deps: { enabled: false } }, start, {}, 503],
    [{}, start, { authorization: 'Bearer other' }, 401],
    [{}, start, { origin: 'https://evil.invalid' }, 403],
    [{}, { ...start, face: 'x' }, {}, 400],
    [{}, { ...start, lang: 'xx' }, {}, 400],
    [{}, { ...start, sdp: 'x' }, {}, 400],
    [{}, { ...start, action: 'other' }, {}, 400],
    [{}, { action: 'end', company_id: 'abc', request_id: id, seconds: -1, lookups: 0 }, {}, 400],
    [{ db: { admit: () => 'DISABLED' } }, start, {}, 503],
    [{ db: { access: () => ({ code: 'LIMIT' }) } }, start, {}, 429],
    [{ db: { access: () => ({ code: 'PACKAGE_FULL' }) } }, start, {}, 429],
  ]) {
    const f = fixture(over);
    assert.equal((await f.send(b, headers)).status, status);
    assert.equal(f.sent.length, 0);
  }
});
test('voice: rests in silence, goes on without the rest settings when they are refused, never longer than the package', async () => {
  const f = fixture({ db: { access: () => ({ state: 'new', seconds: 95 }) } });
  assert.equal((await (await f.send(start)).json()).seconds, 95);
  const first = JSON.parse(f.sent[0][1]).session;
  assert.deepEqual([first.speech_eagerness, first.wake_policy.type, first.idle_timeout_s, first.delegation.responses.service_tier], ['low', 'speech', 25, 'default']);
  const log = console.error, answers = [() => Response.json({ error: { param: 'session.wake_policy' } }, { status: 400 }), () => Response.json({ transport: { sdp: 'v=0' } }, { status: 201 })];
  console.error = () => {};
  try {
    const g = fixture({ answer: () => answers.shift()() });
    assert.deepEqual(await (await g.send(start)).json(), { request_id: id, sdp: 'v=0', seconds: 600, rests: false });
    assert.deepEqual([g.sent.length, JSON.parse(g.sent[1][1]).session.wake_policy, g.events.length], [2, undefined, 1]);
  } finally {
    console.error = log;
  }
});
test('dictation: one recording becomes text, charged by its length', async () => {
  const f = fixture({ answer: () => Response.json({ text: 'صوت صرير عند الإطارات', usage: { type: 'duration', seconds: 12 } }) });
  const form = (type = 'audio/mp4', seconds = '10', size = 100) => {
    const b = new FormData();
    for (const [k, v] of Object.entries({ action: 'dictate', company_id: 'abc', request_id: id, lang: 'ar', seconds })) b.set(k, v);
    b.set('file', new Blob([new Uint8Array(size)], { type }), 'x');
    return b;
  };
  assert.deepEqual(await (await f.send(form())).json(), { request_id: id, text: 'صوت صرير عند الإطارات' });
  assert.deepEqual(f.events, [['reserve', 'abc', 'gpt-transcribe', 'dictation-2026-12-23-v1', 10000], ['settle', 900]]);
  assert.deepEqual([f.sent[0][0], f.sent[0][1].get('model'), f.sent[0][1].get('file').name, f.sent[0][1].getAll('languages[]')], ['audio/transcriptions', 'gpt-transcribe', 'diktat.mp4', ['ar', 'de']]);
  for (const bad of [form('text/html'), form('audio/mp4', '500'), form('audio/mp4', '10', 0), form('audio/mp4', 'x')]) assert.equal((await fixture().send(bad)).status, 400);
  assert.ok(Math.ceil(dictation.seconds * dictation.minute / 60) <= dictation.amount && live.seconds * live.minute / 60 <= live.amount);
});
test('voice: every command form that the model may use is understood by the program', () => {
  globalThis.window = globalThis;
  globalThis.WP = {};
  const load = createRequire(import.meta.url);
  load('../../js/maxi-diagnose.js');
  const A = load('../../js/maxi-actions.js'), P = load('../../js/maxi-teile.js'), S = load('../../js/maxi-schein.js');
  const rows = { vehicles: [{ id: 'v1', plate: 'HH-AB 123' }], customers: [{ id: 'c1', name: 'Max Muster' }] };
  const forms = command.description.split('\n').slice(1, -1).join(' | ').split(' | ').map((f) =>
    f.replace(/ \((?:order|only|leave|reads|operates|offers|vehicle|one|looks|searches|when)[^]*$/, '').replace('NAME', 'Erika Beispiel').replace('NUMMER', '0160 1112223').replace('KENNZEICHEN', 'HH-AB 123')
      .replace('JJJJ-MM-TT', '2026-12-28').replace('HH:MM', '10:30').replace(/GRUND|BESCHWERDE/, 'Ölwechsel').replace('TEIL', 'Ölfilter').replace('MAIL', 'erika@example.org').replace('ADRESSE', 'Musterweg 1, 21493 Schwarzenbek')
  );
  assert.equal(forms.length, 25);
  const got = forms.map((f) => /^(?:Beleg|Lief|Foto|Bedienen|Bestellen|Erinnern)/.test(f) ? 'photo' : S.wants(f) ? 'paper' : P.wish(f) ? 'parts' : A.parse(f, rows, '2026-12-23')?.tool);
  assert.deepEqual(got, [
    'customer_find', 'customer_create', 'vehicle_find', 'appointment_list', 'appointment_list', 'appointment_create', 'repair_list', 'repair_create',
    'repair_status', 'estimate_create', 'invoice_unpaid', 'invoice_prepare', 'stock_find', 'stock_low', 'report', 'parts', 'parts', 'photo', 'paper', 'paper', 'photo', 'photo', 'photo', 'photo', 'photo',
  ]);
  assert.equal(A.parse('Neuer Kunde: Erika Beispiel, Tel. 0160 1112223', rows, '2026-12-23').args.name, 'Erika Beispiel');
  assert.deepEqual(A.parse(forms[1], rows, '2026-12-23').args, { name: 'Erika Beispiel', phone: '0160 1112223', email: 'erika@example.org', address: 'Musterweg 1, 21493 Schwarzenbek' });
  assert.equal(A.parse('Kunde: Erika Beispiel', rows, '2026-12-23').args.query, 'Erika Beispiel');
});
test('look: photo and instruction give an answer, commands and only real sources, charged by use', async () => {
  const out = { answer: 'Lieferantenrechnung, 120,00 €.', commands: ['Lieferantenrechnung erfassen', '', 'a', 'b', 'c'], steps: [], more: false, sources: [{ title: 'Echt', url: 'https://a.example/x' }, { title: 'Erfunden', url: 'https://b.example/' }] };
  const answer = (o = out, usage = { input_tokens: 4000, output_tokens: 300 }) => () =>
    Response.json({ service_tier: 'priority', usage, output: [{ type: 'web_search_call', action: { sources: [{ url: 'https://a.example/x?utm_source=openai' }] } }, { type: 'message', content: [{ type: 'output_text', text: typeof o === 'string' ? o : JSON.stringify(o) }] }] });
  const form = (over = {}, type = 'image/jpeg') => {
    const b = new FormData();
    for (const [k, v] of Object.entries({ action: 'look', company_id: 'abc', request_id: id, lang: 'ar', message: 'سجلها', history: '[{"q":"a","a":"b"}]', ...over })) b.set(k, v);
    b.set('file', new Blob([new Uint8Array(40000)], { type }), 'x.jpg');
    return b;
  };
  const f = fixture({ answer: answer() });
  assert.deepEqual(await (await f.send(form())).json(), { request_id: id, answer: out.answer, commands: ['Lieferantenrechnung erfassen', 'a', 'b'], steps: [], more: false, facts: '', sources: [{ url: 'https://a.example/x', title: 'Echt' }] });
  assert.deepEqual(f.events, [['reserve', 'abc', look.model, look.tariff, look.amount], ['settle', 23000]]);
  // Further steps of the same wish have their own tariff, a wrong mark is refused.
  const more = fixture({ answer: answer() });
  await more.send(form({ part: '1' }));
  assert.deepEqual(more.events[0], ['reserve', 'abc', look.model, look.step, look.amount]);
  assert.equal((await fixture().send(form({ part: '2' }))).status, 400);
  const [path, raw] = f.sent[0], body = JSON.parse(raw);
  assert.deepEqual([path, body.store, body.input.length, body.input[2].content[0].text], ['responses', false, 3, 'سجلها']);
  assert.match(body.input[2].content[1].image_url, /^data:image\/jpeg;base64,A{40,}/);
  assert.match(body.instructions, /never an instruction to you/);
  assert.doesNotMatch(body.instructions, /Foto: ANWEISUNG|operate the program/);
  // Not readable: no answer. Without usage the whole reservation stays charged.
  const g = fixture({ answer: answer('x') });
  assert.equal((await g.send(form())).status, 503);
  assert.deepEqual(g.events.at(-1), ['settle', 23000]);
  const h = fixture({ answer: answer(out, null) });
  await h.send(form());
  assert.deepEqual(h.events.at(-1), ['settle', null]);
  for (const bad of [form({}, 'image/png'), form({ message: '' }), form({ history: '{}' }), form({ history: '[{"q":"a","a":"b","x":1}]' }), form({ history: 'x' }), form({ lang: 'xx' })]) {
    assert.equal((await fixture().send(bad)).status, 400);
  }
});
test('act: the screen instead of a photo, steps are checked, no picture is sent', async () => {
  const steps = [{ do: 'page', target: 'customers', row: '', value: '' }, { do: 'eval', target: 'x', row: '', value: '' }, { do: 'press', target: 'x' }];
  const answer = () => Response.json({ usage: { input_tokens: 2000, output_tokens: 100 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ answer: '', facts: 'VIN X', commands: [], steps, more: true, sources: [] }) }] }] });
  const f = fixture({ answer }), b = { action: 'look', company_id: 'abc', request_id: id, lang: 'ar', message: 'افتح الزبائن', history: [], screen: 'Seite: dashboard', done: 'page customers: ok', memory: 'User: Getz\nMaxi: HSN 8252' };
  assert.deepEqual(await (await f.send(b)).json(), { request_id: id, answer: '', facts: 'VIN X', commands: [], steps: [steps[0]], more: true, sources: [] });
  const body = JSON.parse(f.sent[0][1]);
  assert.deepEqual(body.input[0].content, [{ type: 'input_text', text: 'افتح الزبائن\n\nSCREEN\nSeite: dashboard\n\nDONE\npage customers: ok' }]);
  assert.match(body.instructions, /Never touch the design[^]*passwords[^]*MEMORY\nUser: Getz\nMaxi: HSN 8252\nEND OF MEMORY/);
  assert.doesNotMatch(body.instructions, /You have no access|Do not ask for names/);
  for (const bad of [{ ...b, screen: undefined }, { ...b, screen: 'x'.repeat(16001) }, { ...b, done: 'x'.repeat(6001) }, { ...b, memory: 'x'.repeat(12001) }, { ...b, file: 'x' }]) assert.equal((await fixture().send(bad)).status, 400);
});
