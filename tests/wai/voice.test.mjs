import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { command, dictation, handler, live, session } from '../../supabase/functions/maxi-voice/voice.mjs';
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
  assert.deepEqual(await r.json(), { request_id: id, sdp: 'v=0 answer', seconds: 600 });
  assert.deepEqual(f.events, [['reserve', 'abc', 'gpt-live-1.2', 'voice-2026-12-23-v1', 600000]]);
  const [path, body, type] = f.sent[0], sentBody = JSON.parse(body);
  assert.deepEqual([path, type, sentBody.session.audio.output.voice, sentBody.transport], ['live/sessions', 'application/json', 'cedar', { type: 'webrtc', sdp: start.sdp }]);
  assert.equal(session('de', 'frau').audio.output.voice, 'marin');
  assert.match(sentBody.session.instructions, /a man[^]*Arabic[^]*masculine/);
  assert.deepEqual(sentBody.session.delegation.responses.tools.map((t) => t.type), ['web_search', 'function']);
  // Ninety seconds and two lookups. Never less than the opening charge, never more than reserved.
  for (const [seconds, lookups, amount] of [[90, 2, 145000], [0, 0, 12500], [9999, 99, 600000]]) {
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
  ]) {
    const f = fixture(over);
    assert.equal((await f.send(b, headers)).status, status);
    assert.equal(f.sent.length, 0);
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
    f.replace(/ \((?:order|after)[^]*$/, '').replace('NAME', 'Erika Beispiel').replace('NUMMER', '0160 1112223').replace('KENNZEICHEN', 'HH-AB 123')
      .replace('JJJJ-MM-TT', '2026-12-28').replace('HH:MM', '10:30').replace(/GRUND|BESCHWERDE/, 'Ölwechsel').replace('TEIL', 'Ölfilter')
  );
  assert.equal(forms.length, 17);
  const got = forms.map((f) => S.wants(f) ? 'paper' : P.wish(f) ? 'parts' : A.parse(f, rows, '2026-12-23')?.tool);
  assert.deepEqual(got, [
    'customer_find', 'customer_create', 'vehicle_find', 'appointment_list', 'appointment_list', 'appointment_create', 'repair_list', 'repair_create',
    'repair_status', 'estimate_create', 'invoice_unpaid', 'invoice_prepare', 'stock_find', 'stock_low', 'report', 'parts', 'paper',
  ]);
  assert.equal(A.parse('Neuer Kunde: Erika Beispiel, Tel. 0160 1112223', rows, '2026-12-23').args.name, 'Erika Beispiel');
  assert.equal(A.parse('Kunde: Erika Beispiel', rows, '2026-12-23').args.query, 'Erika Beispiel');
});
