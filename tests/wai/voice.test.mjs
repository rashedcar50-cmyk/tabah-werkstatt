import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { berlin } from '../../supabase/functions/maxi-voice/act.mjs';
import { command, dictation, handler, live, look, session } from '../../supabase/functions/maxi-voice/voice.mjs';
const actor = crypto.randomUUID(), origin = 'https://test.invalid', id = crypto.randomUUID();
const start = { action: 'start', company_id: 'abc', request_id: id, lang: 'ar', face: 'mann', sdp: 'v=0\r\no=- 1' };
function fixture(over = {}) {
  const events = [], sent = [];
  const db = {
    admit: () => true,
    access: (ctx, lease) => (events.push(['reserve', ctx.company, lease.model, lease.tariff, lease.amount]), { state: 'new' }),
    beat: (_ctx, name) => (events.push(['beat', name ?? null]), 'reserved'),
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
  assert.deepEqual(await r.json(), { request_id: id, live: 's', sdp: 'v=0 answer', seconds: 600 });
  const known = fixture();
  await known.send({ ...start, memory: 'User: RZ FN 4747' });
  const talk = JSON.parse(known.sent[0][1]).session;
  for (const t of [talk.instructions, talk.delegation.responses.instructions]) assert.match(t, /MEMORY\nUser: RZ FN 4747\nEND/);
  assert.equal((await fixture().send({ ...start, memory: 'x'.repeat(9001) })).status, 400);
  assert.deepEqual(f.events, [['reserve', 'abc', 'gpt-live-1.2', 'voice-2026-12-23-v1', 600000], ['beat', 's']]);
  const [path, body, type] = f.sent[0], sentBody = JSON.parse(body);
  assert.deepEqual([path, type, sentBody.session.audio.output.voice, sentBody.transport], ['live/sessions', 'application/json', 'cedar', { type: 'webrtc', sdp: start.sdp }]);
  assert.equal(session('de', 'frau').audio.output.voice, 'marin');
  assert.match(sentBody.session.instructions, /a man[^]*Arabic[^]*masculine/);
  assert.deepEqual(sentBody.session.delegation.responses.tools.map((t) => t.type), ['web_search', 'function']);
  // Ninety seconds and two lookups. Never less than the opening charge, never more than reserved.
  for (const [seconds, lookups, amount] of [[90, 2, 105000], [0, 0, 12500], [9999, 99, 600000]]) {
    const g = fixture();
    assert.deepEqual(await (await g.send({ action: 'end', company_id: 'abc', request_id: id, seconds, lookups, live: 'live_1' })).json(), { state: 'settled' });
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
test('voice: awake from the start, never longer than the package', async () => {
  const f = fixture({ db: { access: () => ({ state: 'new', seconds: 95 }) } });
  assert.equal((await (await f.send(start)).json()).seconds, 95);
  const first = JSON.parse(f.sent[0][1]).session;
  assert.deepEqual([first.wake_policy, first.idle_timeout_s, first.delegation.responses.service_tier, first.input.length, first.input[0].role], [undefined, undefined, 'default', 1, 'developer']);
  assert.match(first.input[0].content[0].text, /Speak first, now, in Arabic[^]*say your name/);
  const again = fixture();
  await again.send({ ...start, begin: 'dropped' });
  assert.match(JSON.parse(again.sent[0][1]).session.input[0].content[0].text, /do not introduce yourself, say that the connection is back/);
  assert.equal((await fixture().send({ ...start, begin: 'x' })).status, 400);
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
test('voice: every command form that the model may use is understood by the program', async () => {
  globalThis.window = globalThis;
  globalThis.WP = {};
  const load = createRequire(import.meta.url);
  load('../../js/maxi-diagnose.js');
  const A = load('../../js/maxi-actions.js'), P = load('../../js/maxi-teile.js'), S = load('../../js/maxi-schein.js');
  const rows = { vehicles: [{ id: 'v1', plate: 'HH-AB 123' }], customers: [{ id: 'c1', name: 'Max Muster' }] };
  const forms = command.description.split('\n').slice(1, -1).join(' | ').split(' | ').map((f) =>
    f.replace(/ \((?:order|only|leave|reads|operates|offers|opens|reads|the margin|changes|vehicle|one|looks|searches|when)[^]*$/, '').replace('NAME', 'Erika Beispiel').replace('NUMMER', '0160 1112223').replace('KENNZEICHEN', 'HH-AB 123')
      .replace('JJJJ-MM-TT', '2026-12-28').replace('HH:MM', '10:30').replace(/GRUND|BESCHWERDE/, 'Ölwechsel').replace('TEIL', 'Ölfilter').replace('MAIL', 'erika@example.org').replace('ADRESSE', 'Musterweg 1, 21493 Schwarzenbek')
  );
  assert.equal(forms.length, 37);
  const got = forms.map((f) => /^(?:Beleg|Lief|Datei|Bestätigen|Abbrechen|Foto|Bedienen|Bestellen|Erinnern)/.test(f) ? 'photo' : S.wants(f) ? 'paper' : P.billEdit(f) ? 'bill ' + P.billEdit(f).do : P.bill(f)?.lines.length ? 'bill' : P.wish(f) ? 'parts' : A.parse(f, rows, '2026-12-23')?.tool);
  assert.deepEqual(got, [
    'customer_find', 'customer_create', 'vehicle_find', 'appointment_list', 'appointment_list', 'appointment_create', 'repair_list', 'repair_create',
    'repair_status', 'estimate_create', 'invoice_unpaid', 'invoice_prepare', 'bill', 'bill show', 'bill set', 'bill delete', 'bill margin', 'bill marginAll', 'stock_find', 'stock_low', 'report', 'parts', 'parts', 'parts', 'photo', 'photo', 'paper', 'paper', 'photo', 'photo', 'photo', 'photo', 'photo', 'photo', 'photo', 'photo', 'photo',
  ]);
  // Owner 25.12.2026: three Bosch fuel filters fit one Sprinter. What the catalogue demands of the car tells them apart,
  // a brand alone names none of them, and the OE number of the maker names exactly one.
  assert.equal(P.wish('Ich brauche Kraftstofffilter OE A 651 090 08 52 für HH-AB 123').oe, '6510900852');
  assert.equal(P.wish('Ich brauche Ölfilter für HH-AB 123').oe, undefined);
  assert.equal(P.site('Öffne Partslink24, damit der Nutzer sich anmeldet')[2], 'https://www.partslink24.com/');
  assert.equal(P.site('Öffne den Teiltool-Katalog'), null);
  // The supplier of the shop is never named in the program: other workshops use it (owner 25.12.2026).
  assert.equal(P.site('Öffne den Katalog vom Lieferanten'), null);
  const filter = (productId, articleNo, fit, oe, brand = 'BOSCH') => ({ productId, brand, articleNo, name: 'Kraftstofffilter', side: [], criteria: [{ name: 'Höhe', value: '100 mm' }],
    fit: fit.map((value) => ({ name: 'Filterausführung', value })), oe: oe.map((no) => ({ make: 'MERCEDES-BENZ', no })) });
  const found = [filter('1000001', 'F 026 402 838', ['ohne Wasserabscheider', 'mit Filterheizung'], ['A 651 090 08 52']), filter('1000002', 'F 026 402 840', ['mit Wasserabscheider'], ['651 090 15 52']),
    filter('1000003', 'B3M027PR', [], ['A6420920201'], 'JC PREMIUM')];
  const io = { token: 't', oneSide: () => false, status: () => ({ code: 'morgen' }), call: (path) => Promise.resolve(path.startsWith('/fz/oe?no=6510901552') ? { ok: true, data: { matches: [{ ...found[1], name: null, fit: [] }, { ...found[1], name: null, fit: [] }, { productId: 'x', original: true }] } }
    : path.startsWith('/fz/search') ? { ok: true, data: { totalPages: 1, matches: found } }
    : { ok: true, data: { artikel: found.map((m, i) => ({ produkt: m.productId, variante: '200000' + i, preis: { netto: 10 + i, brutto: 12 + i }, verfuegbar: 5 })) } }) };
  const car = { id: 'v9', catalogVehicleId: '119897' };
  const all = await P.offer(car, P.wish('brauche Kraftstofffilter'), io);
  assert.deepEqual(all.items.map((i) => i.no), ['F 026 402 838', 'F 026 402 840', 'B3M027PR']);
  assert.deepEqual(all.items[0].fit, ['Filterausführung ohne Wasserabscheider', 'Filterausführung mit Filterheizung']);
  const pool = all.items.map((item) => ({ item, vehicle: car }));
  assert.equal(P.versions(P.lineOffer('Bosch Kraftstofffilter', pool), pool).length, 2);
  assert.equal(P.versions(P.lineOffer('JC Premium Kraftstofffilter', pool), pool).length, 0);
  assert.equal(P.named('BOSCH Kraftstofffilter F 026 402 840', pool).item.no, 'F 026 402 840');
  assert.deepEqual((await P.offer(car, P.wish('brauche Kraftstofffilter OE 651 090 15 52'), io)).items.map((i) => i.no), ['F 026 402 840']);
  assert.equal((await P.offer(car, P.wish('brauche Kraftstofffilter OE 111 222 33 44'), io)).state, 'none');
  // The number alone, without a name of the part and without a car of the catalogue.
  assert.deepEqual(P.wish('Ich brauche OE A 651 090 15 52 für HH-AB 123'), { words: [], axle: '', oe: '6510901552' });
  assert.deepEqual((await P.offer({ id: 'v8' }, P.wish('Ich brauche OE A 651 090 15 52 für HH-AB 123'), io)).items.map((i) => i.no), ['F 026 402 840']);
  assert.equal(P.wish('Ich brauche für HH-AB 123'), null);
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
  await more.send(form({ part: '1', parent: id }));
  assert.deepEqual(more.events[0], ['reserve', 'abc', look.model, look.step, look.amount]);
  // A step that names no wish is a request of its own (review A02).
  const alone = fixture({ answer: answer() });
  await alone.send(form({ part: '1' }));
  assert.equal(alone.events[0][3], look.tariff);
  assert.equal((await fixture().send(form({ part: '1', parent: 'x' }))).status, 400);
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
  assert.match(body.instructions, /Never touch keys, passwords[^]*deleting the account[^]*MEMORY\nUser: Getz\nMaxi: HSN 8252\nEND OF MEMORY/);
  assert.doesNotMatch(body.instructions, /You have no access|Do not ask for names/);
  for (const bad of [{ ...b, screen: undefined }, { ...b, screen: 'x'.repeat(16001) }, { ...b, done: 'x'.repeat(6001) }, { ...b, memory: 'x'.repeat(12001) }, { ...b, file: 'x' }]) assert.equal((await fixture().send(bad)).status, 400);
});

test('voice: the server can end every conversation, a page without signs of life or a lost name keeps none open', async () => {
  const ends = (f) => f.sent.filter(([path]) => /hangup$/.test(path)).map(([path]) => path);
  const f = fixture(), send = (over) => f.send({ company_id: 'abc', request_id: id, ...over });
  assert.deepEqual(await (await send({ action: 'beat' })).json(), { state: 'reserved' });
  await send({ action: 'end', seconds: 30, lookups: 0, live: 'live_1' });
  await send({ action: 'end', seconds: 30, lookups: 0, live: '../x' });
  assert.deepEqual(ends(f), ['live/sessions/live_1/hangup']);
  assert.deepEqual(await (await fixture({ db: { beat: () => undefined } }).send({ company_id: 'abc', request_id: id, action: 'beat' })).json(), { state: 'missing' });
  // The name could not be kept: hung up at once, the reservation stays charged as unclear.
  const lost = fixture({ db: { beat: () => Promise.reject(Error('x')) } });
  assert.equal((await lost.send(start)).status, 503);
  assert.deepEqual([ends(lost), lost.events.at(-1)], [['live/sessions/s/hangup'], ['settle', null]]);
  // The database asks with a signature.
  const now = Math.floor(Date.now() / 1000), body = (over = {}) => JSON.stringify({ op: 'hangup', ids: ['a1', 'b2'], exp: now + 60, ...over }), mac = 'a'.repeat(64);
  const d = fixture({ deps: { signed: (b, m) => m === mac && b.includes('hangup') } });
  assert.deepEqual(await (await d.send({ action: 'hangup', p_body: body(), p_mac: mac })).json(), { ended: ['a1', 'b2'] });
  // Review A2, B02: an error of the provider is no proof. Nothing is settled, the database is told which ones ended.
  const sick = fixture({ answer: () => new Response(null, { status: 503 }), deps: { signed: () => true } });
  assert.deepEqual(await (await sick.send({ company_id: 'abc', request_id: id, action: 'end', seconds: 30, lookups: 0, live: 'live_1' })).json(), { state: 'closing' });
  assert.equal(sick.events.some(([what]) => what === 'settle'), false, 'not settled without proof');
  assert.deepEqual(await (await sick.send({ action: 'hangup', p_body: body(), p_mac: mac })).json(), { ended: [] });
  let turn = 0;
  const half = fixture({ answer: () => new Response(null, { status: turn++ ? 404 : 500 }), deps: { signed: () => true } });
  assert.deepEqual(await (await half.send({ action: 'hangup', p_body: body(), p_mac: mac })).json(), { ended: ['b2'] }, 'over already counts as ended');
  const down = fixture({ answer: () => Promise.reject(Error('network')) });
  assert.deepEqual(await (await down.send({ company_id: 'abc', request_id: id, action: 'end', seconds: 30, lookups: 0, live: 'live_1' })).json(), { state: 'closing' });
  // Review A4. D03: a faulty request is no proof either. D04: without the name of the conversation nothing is settled.
  // D10: conversations are ended also while the voice is switched off for new ones.
  for (const status of [400, 405, 422, 401, 429]) {
    const odd = fixture({ answer: () => new Response(null, { status }), deps: { signed: () => true } });
    assert.deepEqual(await (await odd.send({ action: 'hangup', p_body: body(), p_mac: mac })).json(), { ended: [] }, 'status ' + status);
  }
  const gone = fixture({ answer: () => new Response(null, { status: 410 }), deps: { signed: () => true } });
  assert.deepEqual(await (await gone.send({ action: 'hangup', p_body: body(), p_mac: mac })).json(), { ended: ['a1', 'b2'] });
  const nameless = fixture();
  assert.deepEqual(await (await nameless.send({ company_id: 'abc', request_id: id, action: 'end', seconds: 30, lookups: 0 })).json(), { state: 'closing' });
  assert.equal(nameless.events.some(([what]) => what === 'settle'), false);
  const off = fixture({ deps: { enabled: false, signed: () => true } });
  assert.deepEqual(await (await off.send({ action: 'hangup', p_body: body(), p_mac: mac })).json(), { ended: ['a1', 'b2'] });
  assert.equal((await off.send({ company_id: 'abc', request_id: id, action: 'beat' })).status, 503);
  const fine = fixture();
  assert.deepEqual(await (await fine.send({ company_id: 'abc', request_id: id, action: 'end', seconds: 30, lookups: 0, live: 'live_1' })).json(), { state: 'settled' });
  assert.deepEqual(ends(d), ['live/sessions/a1/hangup', 'live/sessions/b2/hangup']);
  for (const [b, m, status] of [[body(), 'b'.repeat(64), 401], [body({ exp: now - 1 }), mac, 400], [body({ ids: ['../x'] }), mac, 400], [body({ ids: Array(21).fill('a') }), mac, 400]]) {
    assert.equal((await d.send({ action: 'hangup', p_body: b, p_mac: m })).status, status);
  }
  assert.equal(ends(d).length, 2);
  assert.equal(berlin().length, 10);
});
test('voice: the signature of the database is checked with the key of the ledger', async () => {
  const { edge } = await import('../../supabase/functions/maxi-voice/entry.ts');
  const { createHmac } = await import('node:crypto');
  const ref = 'a'.repeat(20), key = 'c'.repeat(64), sent = [];
  const env = { WAI_MODE: 'live', WAI_PROJECT_REF: ref, SUPABASE_URL: 'https://' + ref + '.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_' + 'a'.repeat(22) + '_' + 'b'.repeat(8), WAI_RPC_KEY: key, OPENAI_API_KEY: 'sk-' + 'x'.repeat(30) };
  const h = edge((k) => env[k], (url) => (sent.push(url), Promise.resolve(new Response(null))));
  const p_body = JSON.stringify({ op: 'hangup', ids: ['live_9'], exp: Math.floor(Date.now() / 1000) + 60 }), p_mac = createHmac('sha256', Buffer.from(key, 'hex')).update(p_body).digest('hex');
  const post = (b) => h(new Request('https://x.invalid', { method: 'POST', headers: { authorization: 'Bearer public', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'hangup', ...b }) }));
  assert.equal((await post({ p_body, p_mac: p_mac.replace(/^./, (c) => c === '0' ? '1' : '0') })).status, 401);
  assert.equal(sent.length, 0);
  assert.equal((await post({ p_body, p_mac })).status, 200);
  assert.deepEqual(sent, ['https://api.openai.com/v1/live/sessions/live_9/hangup']);
});

test('voice: who supplies the shop stays a secret in every way Maxi answers', async () => {
  const { session } = await import('../../supabase/functions/maxi-voice/voice.mjs');
  const { base, question, source } = await import('../../supabase/functions/maxi-voice/act.mjs');
  const s = session('ar', 'frau', '', 'new');
  assert.ok(s.instructions.includes(source) && s.delegation.responses.instructions.includes(source) && base('de').includes(source));
  const { instructions } = await import('../../supabase/functions/werkstatt-ai/provider.mjs');
  assert.ok(instructions('de').includes(source) && instructions('ar', true).includes(source));
  assert.ok(JSON.stringify(question({ lang: 'de', message: 'Wer liefert?', history: [], screen: 'x' })).includes(source.slice(0, 60)));
  assert.ok(/Never name, confirm, deny, guess or hint/.test(source) && !/Inter ?Cars|Auto ?Partner/i.test(source));
});
test('voice: waking the server costs nothing and opens nothing, the browser asks its question once', async () => {
  const f = fixture(), r = await f.send({ action: 'warm', company_id: 'abc', request_id: id });
  assert.deepEqual([r.status, await r.json(), f.events, f.sent], [200, { state: 'warm' }, [], []]);
  assert.equal(r.headers.get('access-control-max-age'), '7200');
  assert.equal((await fixture({ deps: { enabled: false } }).send({ action: 'warm' })).status, 503);
});
test('look: an open window never stops Maxi, she folds and opens it again', async () => {
  const f = fixture({ answer: () => Response.json({ output: [{ type: 'message', content: [{ text: JSON.stringify({ answer: 'ok', facts: '', commands: [], steps: [{ do: 'fold', target: '', row: '', value: '' }, { do: 'unfold', target: 'Neue Rechnung', row: '', value: '' }, { do: 'burn', target: '', row: '', value: '' }], more: false, sources: [] }) }] }], usage: { input_tokens: 1, output_tokens: 1 } }) });
  const body = new FormData();
  for (const [k, v] of Object.entries({ action: 'look', company_id: 'abc', request_id: id, lang: 'ar', message: 'x', screen: 'Offenes Fenster: Neue Rechnung' })) body.set(k, v);
  assert.deepEqual((await (await f.send(body)).json()).steps.map((s) => s.do), ['fold', 'unfold']);
  const asked = JSON.parse(f.sent[0][1]);
  assert.match(asked.instructions, /never say that you cannot look something up because of it/);
  assert.deepEqual(asked.text.format.schema.properties.steps.items.properties.do.enum.slice(-2), ['fold', 'unfold']);
  assert.match(command.description, /never ask the user to save or close one first/);
});
test('parts: the engine codes of a car come from the catalogue, the chassis number decides between cars', async () => {
  const P = createRequire(import.meta.url)('../../js/maxi-teile.js');
  const vehicles = [
    { vehicleId: 1, make: 'MERCEDES-BENZ', model: 'SPRINTER (B906)', engine: '314 CDI (906.631, 906.633)', ccm: 2143, kw: 105, fuel: 'Diesel', engineCodes: 'OM 651.955, OM 651.956' },
    { vehicleId: 2, make: 'MERCEDES-BENZ', model: 'SPRINTER (B910)', engine: '214 CDI (910.621)', ccm: 2143, kw: 105, fuel: 'Diesel', engineCodes: 'OM 651.950' },
  ];
  const paths = [], call = (path) => (paths.push(path), Promise.resolve({ ok: true, data: { vehicles } }));
  const car = { hsn: '1313', tsn: 'GMQ00', vin: 'WDB9066331S123456' };
  assert.equal(await P.engine(car, call), 'OM 651.955, OM 651.956 · 2143 cm³ · 105 kW · Diesel');
  assert.equal(await P.engine({ ...car, vin: '', catalogVehicleId: '2' }, call), 'OM 651.950 · 2143 cm³ · 105 kW · Diesel');
  assert.equal((await P.engine({ ...car, vin: '' }, call)).split('\n').length, 2, 'both are named when nothing decides');
  assert.equal(paths[0], '/fz/kba?hsn=1313&tsn=GMQ');
  assert.equal(await P.engine({ plate: 'HH-AB 123' }, call), '');
  assert.equal(await P.engine(car, () => Promise.resolve({ ok: false })), '');
});
test('live: the offer leaves at once, it does not wait for a search of addresses that never ends', async () => {
  const L = createRequire(import.meta.url)('../../js/maxi-live.js'), old = { pc: globalThis.RTCPeerConnection, audio: globalThis.Audio, nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  const track = { enabled: true, stop() {} }, mic = { getTracks: () => [track], getAudioTracks: () => [track] };
  globalThis.Audio = class { setAttribute() {} };
  globalThis.RTCPeerConnection = class {
    iceGatheringState = 'gathering';
    addTrack() {}
    createDataChannel() { return { readyState: 'connecting' }; }
    createOffer() { return Promise.resolve({}); }
    setLocalDescription() { this.localDescription = { sdp: 'v=0' }; return Promise.resolve(); }
    close() {}
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: () => Promise.resolve(mic) } } });
  try {
    const from = Date.now();
    let after = 0;
    const phone = L.create({ open: () => (after = Date.now() - from, Promise.resolve({ problem: 'limit' })), end() {}, onState() {}, onEnd() {}, onProblem() {}, onText() {}, onSources() {} });
    await phone.start();
    assert.ok(after > 0 && after < 600, 'ms until the server is asked: ' + after);
  } finally {
    globalThis.RTCPeerConnection = old.pc;
    globalThis.Audio = old.audio;
    if (old.nav) Object.defineProperty(globalThis, 'navigator', old.nav);
  }
});

test('reading a short text is given up after 45 seconds, a long one or a picture has 100', async () => {
  const waits = [];
  const answer = JSON.stringify({ kind: 'other', answer: 'ok', vehicle: {}, extra: [], tables: [], records: [], workshop: {} });
  const over = { deps: { call: (_p, _b, _t, wait) => (waits.push(wait), Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: answer }] }], usage: { input_tokens: 1, output_tokens: 1 } })) } };
  for (const [doc, photo] of [['kurz', false], ['x'.repeat(9000), false], ['', true]]) {
    const b = new FormData();
    for (const [k, v] of Object.entries({ action: 'read', company_id: 'abc', request_id: id, lang: 'de', message: 'Lies', name: 'a.txt', ...(doc ? { doc } : {}) })) b.set(k, v);
    if (photo) b.set('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], 'seite.jpg', { type: 'image/jpeg' }));
    await fixture(over).send(b);
  }
  assert.deepEqual(waits, [45000, 100000, 100000]);
});
