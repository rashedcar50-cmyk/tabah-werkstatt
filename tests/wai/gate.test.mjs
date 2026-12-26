// P1-3-FIX regression: the Werkstatt AI page follows the workshop's section choice and fails closed.
// Real js/config.js, js/workshop-features.js and roleCan() from js/lookup.js in a VM. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const roleCanSrc = read('js/lookup.js').match(/function roleCan\(section\)\{[\s\S]*?\n\}/)[0];

function world() {
  const rows = { a: { data: [], error: null } };
  const reads = [];
  const ctx = {
    console,
    session: { authId: 'u1', company: { id: 'a' }, page: 'dashboard', user: { role: 'manager' } },
    db: { settings: {} },
    document: { addEventListener() {} },
    addEventListener() {},
    supabaseClient: {
      from(table) {
        assert.equal(table, 'workshop_features');
        return {
          select: () => ({
            eq: (_col, cid) => ({
              limit: async () => {
                reads.push(cid);
                const r = rows[cid] || { data: [], error: null };
                if (r.hang) await r.hang;
                return r;
              },
            }),
          }),
        };
      },
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('js/config.js'), ctx);
  vm.runInContext(read('js/workshop-features.js'), ctx);
  vm.runInContext(roleCanSrc, ctx);
  const can = (s = 'werkstattai') => vm.runInContext(`roleCan(${JSON.stringify(s)})`, ctx);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { ctx, rows, reads, can, settle };
}

test('flag off: denied for every role, nothing read', async () => {
  const w = world();
  w.ctx.WP.features.werkstattAI = false;
  for (const role of ['manager', 'developer', 'office', 'mechanic']) {
    w.ctx.session.user.role = role;
    assert.equal(w.can(), false);
  }
  await w.settle();
  assert.deepEqual(w.reads, []);
});

test('unconfigured workshop: hidden until its row was read, then allowed roles only', async () => {
  const w = world();
  w.ctx.WP.features.werkstattAI = true;
  w.ctx.session.user.role = 'developer';
  assert.equal(w.can(), false, 'pending read fails closed');
  await w.settle();
  assert.deepEqual(w.reads, ['a']);
  const expected = { manager: false, developer: true, office: false, mechanic: false, accountant: false, warehouse: false, x: false };
  for (const [role, ok] of Object.entries(expected)) {
    w.ctx.session.user.role = role;
    assert.equal(w.can(), ok, role);
  }
});

test('Maxi package: opens for the manager of that workshop only, closed when it ended, failed or belongs to another one', async () => {
  const pack = (data, error = null) => ({ data, error });
  for (const [answer, ok] of [[pack({ open: true }), true], [pack({ open: false }), false], [pack(null), false], [pack(null, { message: 'x' }), false], [null, false]]) {
    const w = world(), asked = [];
    w.ctx.WP.features.werkstattAI = true;
    w.ctx.session.user.role = 'manager';
    w.ctx.supabaseClient.rpc = (name, args) => (asked.push([name, args.p_company]), answer ? Promise.resolve(answer) : Promise.reject(Error('offline')));
    assert.equal(w.can(), false, 'closed until the answer is there');
    await w.settle();
    await w.settle();
    assert.equal(w.can(), ok);
    assert.deepEqual(asked, [['maxi_package', 'a']]);
    for (const role of ['office', 'mechanic', 'accountant', 'warehouse']) {
      w.ctx.session.user.role = role;
      assert.equal(w.can(), false, role);
    }
    w.ctx.session.user.role = 'manager';
    w.ctx.session.company = { id: 'b' };
    assert.equal(w.can(), false, 'another workshop is not open because of this one');
  }
  // Review A2, B27: the staff only when the package of the workshop includes them, as the server decides.
  for (const [staff, ok] of [[true, true], [false, false]]) {
    const w = world();
    w.ctx.WP.features.werkstattAI = true;
    w.ctx.session.user.role = 'mechanic';
    w.ctx.supabaseClient.rpc = () => Promise.resolve(pack({ open: true, staff }));
    assert.equal(w.can(), false, 'closed until the answer is there');
    await w.settle();
    await w.settle();
    assert.equal(w.can(), ok, 'mechanic with staff ' + staff);
  }
});
test('workshop with an owner section choice: denied for every role, also with all sections ticked', async () => {
  const w = world();
  w.ctx.WP.features.werkstattAI = true;
  w.rows.a = { data: [{ features: w.ctx.WP.Features.KEYS }], error: null };
  w.can();
  await w.settle();
  for (const role of ['manager', 'developer', 'office', 'mechanic']) {
    w.ctx.session.user.role = role;
    assert.equal(w.can(), false, role);
  }
  w.ctx.session.user.role = 'manager';
  assert.equal(w.can('customers'), true, 'ticked sections unchanged');
  w.rows.a = { data: [{ features: [] }], error: null };
  await w.ctx.WP.Features.load();
  assert.equal(w.can('customers'), false, 'unticked section stays hidden');
  w.ctx.session.user.role = 'developer';
  assert.equal(w.can('customers'), true, 'developer shortcut for other sections unchanged');
  assert.equal(w.can(), false);
});

test('running Maxi package: opens also with chosen sections, with the parts catalogue, for the manager only (review A08)', async () => {
  for (const features of [['customers'], null]) {
    const w = world();
    w.ctx.WP.features.werkstattAI = true;
    w.ctx.session.user.role = 'manager';
    w.rows.a = { data: features ? [{ features }] : [], error: null };
    w.ctx.supabaseClient.rpc = () => Promise.resolve({ data: { open: true }, error: null });
    w.can();
    await w.settle();
    await w.settle();
    assert.deepEqual([w.can(), w.can('ttKatalog'), w.can('customers'), w.can('invoices')], [true, true, true, !features]);
    w.ctx.session.user.role = 'mechanic';
    assert.deepEqual([w.can(), w.can('ttKatalog')], [false, !!features]);
  }
});
test('order by words: only the whole number, never a part of it, two equal ones are asked (review A17)', async () => {
  globalThis.window = globalThis;
  globalThis.WP = globalThis.WP || {};
  const { createRequire } = await import('node:module');
  const P = createRequire(import.meta.url)('../../js/maxi-teile.js'), o = (brand, no) => ({ item: { brand, no } });
  const list = [o('A', '12'), o('MEYLE', '37-14 650 0002'), o('X', '33-0538'), o('Y', '33 0538'), o('Z', '33-0538-1')];
  const pick = (text) => P.named(text, list)?.item.brand ?? null;
  assert.deepEqual(['MEYLE 37-14 650 0002', '37146500002 (2 Stück)', '123', '312', '33-0538', 'Y 33-0538', '33-0538-1', '12', ''].map(pick), ['MEYLE', 'MEYLE', null, null, null, 'Y', 'Z', 'A', null]);
});
test('unpaid invoices: what is still open, not the full amount (review A14)', async () => {
  globalThis.window = globalThis;
  globalThis.WP = globalThis.WP || {};
  const { createRequire } = await import('node:module');
  const load = createRequire(import.meta.url);
  load('../../js/payments.js');
  const A = load('../../js/maxi-actions.js');
  const issued = [{ number: 'R1', date: '2026-12-01', total: 100, payment: 'transfer', payments: [{ amount: 60 }] }, { number: 'R2', date: '2026-12-02', total: 50, paid: true, payment: 'transfer' }, { number: 'R3', date: '2026-12-03', total: 20.1, payment: 'transfer', payments: [] }, { number: 'R4', total: 70, status: 'storno', payments: [] }];
  const out = A.plan({ tool: 'invoice_unpaid', args: {} }, { lang: 'de', can: () => true, canEdit: true, issued: () => issued, store: { rows: () => [] } }).text;
  assert.match(out, /60,10/);
  assert.match(out, /R1[^\n]*40,00/);
  assert.doesNotMatch(out, /R2|R4|100,00/);
});

test('failed read, missing client or missing workshop: denied', async () => {
  const w = world();
  w.ctx.WP.features.werkstattAI = true;
  w.rows.a = { data: null, error: { message: 'offline' } };
  w.can();
  await w.settle();
  assert.equal(w.ctx.WP.Features.state.ok, false);
  assert.equal(w.can(), false);
  assert.equal(w.can('customers'), true, 'existing behaviour: a failed read hides no other section');
  w.ctx.supabaseClient = null;
  await w.ctx.WP.Features.load();
  assert.equal(w.can(), false);
  w.ctx.session.company = null;
  assert.equal(w.can(), false);
  const v = world();
  v.ctx.WP.features.werkstattAI = true;
  delete v.ctx.WP.Features.aiAllowed;
  assert.equal(v.can(), false, 'module without the gate fails closed');
});

test('tenant switch: a confirmed workshop never opens another one', async () => {
  const w = world();
  w.ctx.WP.features.werkstattAI = true;
  w.ctx.session.user.role = 'developer';
  w.rows.b = { data: [{ features: ['customers'] }], error: null };
  let release;
  w.rows.c = { data: [], error: null, hang: new Promise((r) => release = r) };
  w.can();
  await w.settle();
  assert.equal(w.can(), true);
  w.ctx.session.company = { id: 'b' };
  assert.equal(w.can(), false, 'switch: pending read of b');
  await w.settle();
  assert.equal(w.can(), false, 'b has a section choice');
  w.ctx.session.company = { id: 'c' };
  assert.equal(w.can(), false);
  w.ctx.session.company = { id: 'a' };
  assert.equal(w.can(), false, 'stale c read in flight');
  release();
  await w.settle();
  assert.equal(w.can(), false, "late c result is not a's confirmation");
  await w.ctx.WP.Features.load();
  assert.equal(w.can(), true);
});

test('role switch and flag switch close immediately', async () => {
  const w = world();
  w.ctx.WP.features.werkstattAI = true;
  w.ctx.session.user.role = 'developer';
  w.can();
  await w.settle();
  assert.equal(w.can(), true);
  w.ctx.session.user.role = 'accountant';
  assert.equal(w.can(), false);
  w.ctx.session.user.role = 'developer';
  w.ctx.WP.features.werkstattAI = 'true';
  assert.equal(w.can(), false, 'only boolean true');
});

test('the page re-checks the gate on every request', () => {
  const src = read('js/werkstatt-ai.js');
  assert.match(src, /WP\.features\.werkstattAI !== true \|\| !roleCan\('werkstattai'\)\) return;/);
  assert.match(src, /const same = \(\) =>[\s\S]*?roleCan\('werkstattai'\) === true;\s+const current = \(\) => page\.isConnected && same\(\);/);
  assert.match(src, /const attach = \(draw\) => \{\s+if \(!same\(\)/);
});

// ---- Maxi texts and voice (owner 22.12.2026) ----
import { createRequire } from 'node:module';
const load = createRequire(import.meta.url);
test('Maxi texts: every language of the program, same keys, nothing empty', () => {
  const texts = load('../../js/maxi-text.js');
  const allowed = read('i18n.js').match(/WP_ALLOWED_LANGS = \[([^\]]+)\]/)[1].match(/[a-z]{2}/g);
  assert.deepEqual(Object.keys(texts).sort(), [...allowed].sort());
  const keys = Object.keys(texts.de).sort();
  for (const [lang, pack] of Object.entries(texts)) {
    assert.deepEqual(Object.keys(pack).sort(), keys, lang);
    for (const [key, value] of Object.entries(pack)) assert.ok(typeof value === 'string' && value.trim(), lang + '.' + key);
  }
  const used = [...read('js/werkstatt-ai.js').matchAll(/\bT\('([a-zA-Z]+)'/g)].map((m) => m[1]);
  assert.ok(used.length > 40);
  for (const key of used) assert.ok(keys.includes(key), 'text for ' + key);
});
test('Maxi voice: a fitting voice per person, bounded retries, mute, fatal errors, close', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const made = [], spoken = [];
  globalThis.SpeechRecognition = class {
    constructor() {
      made.push(this);
    }
    start() {
      this.on = true;
    }
    abort() {
      this.on = false;
    }
    static available() {
      return Promise.resolve('unavailable');
    }
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  globalThis.speechSynthesis = { cancel() {}, getVoices: () => [], speak: (line) => spoken.push(line) };
  const voice = load('../../js/maxi-voice.js');
  const list = [{ name: 'Anna', lang: 'de-DE' }, { name: 'Markus', lang: 'de_DE' }, { name: 'Zira', lang: 'en-US' }];
  assert.equal(voice.pickVoice(list, 'de', 'frau').voice.name, 'Anna');
  assert.equal(voice.pickVoice(list, 'de', 'mann').voice.name, 'Markus');
  assert.deepEqual(voice.pickVoice(list, 'tr', 'mann'), { voice: null, pitch: 0.75 });
  assert.ok(voice.pickVoice([list[0]], 'de', 'mann').pitch < 1, 'only a woman voice: lower pitch for the man');
  const events = [];
  const v = voice.create({
    lang: 'ar',
    face: () => 'frau',
    onState: (s) => events.push(s),
    onMode: (m) => events.push('mode:' + m),
    onDictation: (text) => events.push('text:' + text),
    onUtterance: (text) => events.push('heard:' + text),
    onProblem: (code) => events.push('problem:' + code),
  });
  await v.start('talk', 'مرحبا');
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, 'ar-SA');
  assert.equal(made.length, 0, 'no microphone while Maxi speaks');
  spoken[0].onend();
  assert.equal(made.at(-1).lang, 'ar-SA');
  // Three faults in a row end in "lost", silence alone never does.
  for (let i = 0; i < 4; i++) {
    made.at(-1).onerror({ error: 'no-speech' });
    made.at(-1).onend();
    t.mock.timers.tick(200);
  }
  assert.equal(events.at(-1), 'listening');
  for (let i = 0; i < 3; i++) {
    made.at(-1).onerror({ error: 'network' });
    made.at(-1).onend();
    t.mock.timers.tick(10000);
  }
  assert.equal(events.at(-1), 'lost');
  const count = made.length;
  t.mock.timers.tick(60000);
  assert.equal(made.length, count, 'no endless retries');
  v.reconnect();
  assert.equal(events.at(-1), 'listening');
  v.mute(true);
  assert.equal(made.at(-1).on, false);
  v.speak('x');
  assert.equal(spoken.length, 1, 'muted: nothing is spoken');
  v.mute(false);
  made.at(-1).onerror({ error: 'not-allowed' });
  made.at(-1).onend();
  assert.deepEqual(events.slice(-3), ['idle', 'mode:null', 'problem:not-allowed']);
  assert.equal(v.mode(), null);
  await v.start('dictate');
  made.at(-1).onresult({ results: [[{ transcript: ' Öl ' }], [{ transcript: 'wechsel' }]] });
  assert.equal(events.at(-1), 'text:Öl wechsel');
  const before = events.length;
  v.close();
  assert.equal(made.at(-1).on, false);
  assert.equal(made.at(-1).onresult, null);
  assert.equal(events.length, before, 'a closed page hears nothing more');
});

// ---- Maxi commands (stage 2): rights, confirmation, the workshop's own rows only ----
test('Maxi commands: understood in German, Arabic and English, normal questions pass through', () => {
  const A = load('../../js/maxi-actions.js');
  const rows = {
    vehicles: [{ id: 'v1', plate: 'HH-AB 123' }, { id: 'v2', plate: 'HH-AB 1234' }],
    customers: [{ id: 'c1', name: 'Max Müller' }],
  };
  const cases = [
    ['Neuer Termin morgen 10:30 für HH AB 123: Ölwechsel', 'appointment_create', { vehicleId: 'v1', date: '2026-12-23', time: '10:30', note: 'Ölwechsel' }],
    ['سجل موعد بكرا الساعة 9 للسيارة HH-AB1234: تغيير زيت', 'appointment_create', { vehicleId: 'v2', date: '2026-12-23', time: '09:00', note: 'تغيير زيت' }],
    ['book an appointment 2026-12-31 at 14 for HH-AB 123', 'appointment_create', { vehicleId: 'v1', date: '2026-12-31', time: '14:00', note: '' }],
    ['Neuer Kunde Erika Beispiel, Tel 0176 5554443', 'customer_create', { name: 'Erika Beispiel', phone: '0176 5554443' }],
    ['أضف زبون أحمد خالد هاتف 0176 5554443', 'customer_create', { name: 'أحمد خالد', phone: '0176 5554443' }],
    ['Auftrag HH-AB 123 fertig', 'repair_status', { vehicleId: 'v1', status: 'ready' }],
    ['افتح أمر إصلاح HH-AB 123: صوت بالفرامل', 'repair_create', { vehicleId: 'v1', complaint: 'صوت بالفرامل' }],
    ['Kostenvoranschlag erstellen HH-AB 123 Teile 120,50 Arbeit 80', 'estimate_create', { vehicleId: 'v1', parts: 120.5, labor: 80 }],
    ['Was kosten 2,5 Stunden Arbeit?', 'labor_cost', { hours: 2.5 }],
    ['تقرير أرباح الشهر الماضي', 'report', { period: 'last' }],
    ['offene Rechnungen', 'invoice_unpaid', {}],
    ['Rechnung vorbereiten HH-AB 123', 'invoice_prepare', { vehicleId: 'v1' }],
    ['Bestand knapp', 'stock_low', {}],
    ['Teile suchen für HH-AB 123', 'parts_search', { vehicleId: 'v1' }],
    ['مواعيد 24.12.', 'appointment_list', { date: '2026-12-24' }],
    ['show customer Max Müller', 'customer_find', { query: 'Max Müller' }],
  ];
  for (const [text, tool, args] of cases) assert.deepEqual(A.parse(text, rows, '2026-12-22'), { tool, args }, text);
  for (const text of ['Wie wechsle ich Bremsbeläge?', 'مرحبا ماكسي', 'What is a catalytic converter?', '', 'x'.repeat(1001)]) {
    assert.equal(A.parse(text, rows, '2026-12-22'), null, text);
  }
});
test('Maxi commands: nothing is written before confirmation, rights are checked twice, sums are right', () => {
  const A = load('../../js/maxi-actions.js');
  const data = {
    customers: [{ id: 'c1', name: 'Max Müller', phone: '0160 1234567' }],
    vehicles: [{ id: 'v1', customerId: 'c1', plate: 'HH-AB 123', make: 'VW', model: 'Golf', km: 90000 }],
    repairs: [{ id: 'r1', vehicleId: 'v1', status: 'working', complaint: 'Bremse', date: '2026-12-20' }],
    appointments: [{ date: '2026-12-23', time: '10:30', tech: 'Mechaniker', vehicleId: 'v1' }],
    invoices: [],
    inventory: [{ sku: 'OF1', name: 'Ölfilter', qty: 1, minQty: 2 }, { sku: 'BB', name: 'Bremsbelag', qty: 9 }],
    expenses: [{ date: '2026-12-05', net_amount: 100 }, { date: '2026-11-30', net_amount: 999 }],
    purchases: [{ date: '2026-12-06', subtotal: 200 }],
  };
  const log = [];
  const store = {
    rows: (n) => data[n] || [],
    add: (table, row) => log.push(['add', table, row]),
    status: (r, s) => log.push(['status', r.id, s]),
    invoice: (id) => log.push(['invoice', id]),
    catalogue: (id) => log.push(['catalogue', id]),
  };
  let n = 0;
  const ctx = (over = {}) => ({
    lang: 'de', practice: false, store, today: '2026-12-22', now: '2026-12-22T10:00:00.000Z', can: () => true, canEdit: true,
    companyId: 'a', userName: 'Tester', mechanic: 'Mechaniker', hourlyRate: 100, newId: (p) => p + ++n, kdNr: () => '1002',
    orderNumber: () => 'A-7',
    issued: () => [
      { number: 'R1', date: '2026-12-03', net: 300, total: 357, parts: 200, labor: 100, paid: true },
      { number: 'R2', date: '2026-12-10', net: 100, total: 119, parts: 0, labor: 100, paid: false },
      { number: 'R0', date: '2026-11-10', net: 50, total: 59.5, parts: 50, labor: 0, paid: false },
    ],
    ...over,
  });
  const run = (text, c = ctx()) => A.plan(A.parse(text, data, c.today), c);
  // Every writing command ends in a card, never in a write.
  const writes = ['Neuer Kunde Erika Beispiel, Tel 0176 5554443', 'Neuer Termin morgen 11:00 für HH-AB 123', 'Auftrag anlegen HH-AB 123: Öl',
    'Auftrag HH-AB 123 fertig', 'Kostenvoranschlag erstellen HH-AB 123 Teile 100 Arbeit 50', 'Rechnung vorbereiten HH-AB 123', 'Teile suchen für HH-AB 123'];
  const cards = writes.map((text) => run(text));
  for (const card of cards) assert.equal(card.type, 'confirm');
  assert.deepEqual(log, []);
  assert.ok(cards[4].lines.some((l) => l.includes('178,50 €')), 'estimate 150 net + 19 % = 178,50');
  // Questions back instead of guesses, refusals instead of duplicates.
  assert.equal(run('Neuer Termin morgen 10:30 für HH-AB 123').type, 'answer', 'slot taken');
  assert.equal(run('Neuer Termin für HH-AB 123').type, 'ask');
  assert.equal(run('Neuer Termin morgen 9:00').type, 'ask');
  assert.equal(run('Neuer Kunde Max Müller').type, 'answer', 'customer exists');
  assert.equal(run('Kostenvoranschlag erstellen HH-AB 123').type, 'ask');
  // Rights: a mechanic reads orders, but neither customers of the books nor writes.
  const mechanic = ctx({ can: (s) => ['repairs', 'appointments'].includes(s), canEdit: false });
  assert.equal(run('offene Aufträge', mechanic).type, 'answer');
  for (const text of ['offene Rechnungen', 'Bericht', 'Neuer Termin morgen 11:00 für HH-AB 123', 'Auftrag HH-AB 123 fertig']) {
    assert.equal(run(text, mechanic).type, 'denied', text);
  }
  assert.deepEqual(A.apply(cards[1].action, mechanic).ok, false, 'apply checks the rights again');
  assert.deepEqual(log, []);
  // Apply writes exactly one row in the program's own shape.
  assert.equal(A.apply(cards[1].action, ctx()).ok, true);
  assert.deepEqual(log.pop(), ['add', 'appointments', { id: 'ap1', companyId: 'a', vehicleId: 'v1', customerId: 'c1', date: '2026-12-23', time: '11:00', tech: 'Mechaniker', note: '', status: 'confirmed' }]);
  A.apply(cards[2].action, ctx());
  const repair = log.pop()[2];
  assert.deepEqual([repair.companyId, repair.status, repair.complaint, repair.number, repair.km, repair.tech], ['a', 'intake', 'Öl', 'A-7', 90000, 'Tester']);
  A.apply(cards[3].action, ctx());
  assert.deepEqual(log.pop(), ['status', 'r1', 'ready']);
  A.apply(cards[5].action, ctx());
  assert.deepEqual(log.pop(), ['invoice', 'r1']);
  assert.match(A.apply(cards[0].action, ctx({ practice: true })).text, /^Probe, nichts gespeichert/);
  // Numbers.
  assert.match(run('Was kosten 2,5 Stunden Arbeit?').text, /250,00 € netto, 297,50 €/);
  const report = run('Bericht').text;
  for (const part of ['12/2026: 2 Rechnungen', 'netto 400,00 €', 'Teile 200,00 €', 'Arbeit 200,00 €', 'MwSt 76,00 €', 'brutto 476,00 €', 'Ausgaben netto 100,00 €', 'Wareneinkauf netto 200,00 €', 'Ergebnis 100,00 €']) {
    assert.ok(report.includes(part), part + ' in ' + report);
  }
  assert.match(run('offene Rechnungen').text, /\(2\), zusammen 178,50 €/);
  assert.match(run('Bestand knapp').text, /Ölfilter/);
  assert.doesNotMatch(run('Bestand knapp').text, /Bremsbelag/);
  for (const lang of ['ar', 'en', 'tr']) assert.ok(run('offene Aufträge', ctx({ lang })).text.length > 10);
  assert.ok(run('Was kosten 2 Stunden Arbeit?', ctx({ lang: 'ar' })).text.includes('\u2066200,00 €\u2069'), 'amounts keep their order in Arabic');
});

// ---- Maxi as the mechanic's helper (stage 3) ----
test('Maxi diagnosis: table is consistent, codes are read safely, nothing is invented', () => {
  const D = load('../../js/maxi-diagnose.js');
  const src = read('js/maxi-diagnose.js');
  const keys = (name) => [...src.split('const ' + name + ' = {')[1].split('\n  };')[0].matchAll(/^ {4}(\w+): \[/gm)].map((m) => m[1]);
  const causes = keys('C'), steps = keys('S'), families = keys('F');
  assert.ok(causes.length > 40 && steps.length > 35 && families.length > 35);
  for (const m of src.split('const F = {')[1].split('\n  };')[0].matchAll(/\['([\w ]+)', '([\w ]+)'\]/g)) {
    for (const key of m[1].split(' ')) assert.ok(causes.includes(key), 'cause ' + key);
    for (const key of m[2].split(' ')) assert.ok(steps.includes(key), 'step ' + key);
  }
  assert.ok(Object.keys(D.table).length >= 140);
  for (const [code, row] of Object.entries(D.table)) {
    assert.match(code, /^[PCBU][0-3][0-9A-F]{3}$/);
    assert.ok(families.includes(row[0]), code + ' family');
    assert.ok(row.length === 4 && row.slice(1).every((t) => typeof t === 'string' && t.length > 5), code);
  }
  assert.deepEqual(D.readCodes('p0171, P 0300; U0100 und P0171 nochmal'), ['P0171', 'P0300', 'U0100']);
  for (const text of ['HH-AB 123', 'B-ZZ 999', 'Tel 0176 5554443', 'AP0171X', 'VIN WVWZZZ1KZAP012345', 'BOLD COOL CODE POLE UFOS', '']) assert.deepEqual(D.readCodes(text), [], text);
  // Exactly what the text recognition returned for a sample scan-tool picture (22.12.2026): o for 0, LIFT for LTFT.
  const ocr = 'OBD II - Stored DTC 3\n\nP0171 System Too Lean (Bank 1)\npo302 Cylinder 2 Misfire\n\nU0100 Lost Comm With ECM\n\nSTFT B1 +14.8 % LIFT B1+11.7 %\n\nECT91C RPM 780\n';
  assert.deepEqual(D.readCodes(ocr), ['P0171', 'P0302', 'U0100']);
  const seen = D.analyse({ codes: D.readCodes(ocr), text: ocr, lang: 'de' });
  assert.deepEqual([seen.confidence, seen.notes.includes('lean'), seen.causes[0].key], ['medium', true, 'leak']);
  assert.equal(D.analyse({ codes: ['P0128'], text: 'ECT91C', lang: 'de' }).confidence, 'low');
  assert.equal(D.analyse({ codes: ['P0128'], text: 'ECT 58 C', lang: 'de' }).confidence, 'medium');
  assert.equal(D.analyse({ codes: ['P0171'], text: 'STFT B1 +2 LTFT B1 +3', lang: 'de' }).confidence, 'low');
  const run = (codes, text = '', vehicle = null, lang = 'de') => D.analyse({ codes, text, vehicle, lang });
  // Lean readings move air leaks to the top and raise the confidence to medium, never higher.
  const lean = run(['P0171', 'P0300'], 'STFT +18 LTFT +12');
  assert.deepEqual([lean.causes[0].key, lean.confidence, lean.notes.includes('lean')], ['leak', 'medium', true]);
  assert.equal(run(['P0171']).confidence, 'low');
  // A catalyst code beside misfires is a consequence first.
  const cat = run(['P0420', 'P0302']);
  assert.ok(cat.notes.includes('catFirst') && cat.steps[1].key === 'others' && cat.causes[0].key !== 'cat');
  assert.equal(run(['P0420']).causes[0].key, 'cat');
  const one = run(['P0304']);
  assert.deepEqual([one.causes[0].key, one.steps[1].key, one.notes], ['coil', 'swap', ['oneCyl']]);
  assert.equal(run(['P0128'], 'Kühlmittel 62 Grad').confidence, 'medium');
  assert.equal(run(['P0128'], 'Kühlmittel 92 Grad').confidence, 'low');
  // Manufacturer-specific and unknown codes get no meaning, causes or steps.
  const maker = run(['P1234', 'P0999', 'B1000']);
  assert.deepEqual([maker.known.length, maker.causes.length, maker.steps.length, maker.unknown.map((u) => u.maker)], [0, 0, 0, [true, false, true]]);
  const text = D.report(maker, 'de');
  assert.ok(text.includes('Ich rate nicht') && text.includes('fehlt') && text.includes('TecRMI ist nicht verbunden'));
  // Vehicle and engine: named when known, a warning when the engine is not identified. No plate or VIN in a link.
  const car = { plate: 'HH-AB 123', vin: 'WVWZZZ1KZAP012345', make: 'VW', model: 'Golf', year: '2012' };
  assert.ok(D.report(run(['P0171'], '', car), 'de').includes('Motor nicht eindeutig'));
  assert.ok(!D.report(run(['P0171'], '', { ...car, hsn: '0603', tsn: 'ALV' }), 'de').includes('Motor nicht eindeutig'));
  for (const url of D.links(run(['P0171'], '', car))) assert.ok(url.startsWith('https://') && !/HH|WVW|123/.test(url), url);
  assert.ok(D.report(run(['P0171']), 'ar').includes('ما انذكرت سيارة'));
  for (const lang of ['ar', 'en', 'tr']) assert.ok(D.report(run(['P0300', 'U0100'], '', car, lang), lang).length > 300);
  assert.ok(!D.cardHtml('r1', [{ repairId: 'r1', codes: ['P0171'], meanings: ['<img src=x>'], by: '<b>', causes: [] }], 'de').includes('<img'));
  assert.equal(D.cardHtml('r1', [{ repairId: 'r2', codes: ['P0171'] }], 'de'), '');
});
test('Maxi diagnosis in the action layer: answered on the device, saved only after confirmation', () => {
  load('../../js/maxi-diagnose.js');
  const A = load('../../js/maxi-actions.js');
  const data = {
    customers: [],
    vehicles: [{ id: 'v1', plate: 'HH-AB 123', make: 'VW', model: 'Golf' }],
    repairs: [{ id: 'r1', vehicleId: 'v1', status: 'diag', complaint: 'Ruckelt', date: '2026-12-20' }],
  };
  const saved = [];
  const ctx = (over = {}) => ({
    lang: 'de', practice: false, today: '2026-12-22', now: '2026-12-22T10:00:00.000Z', can: () => true, canEdit: false, companyId: 'a',
    userName: 'Mechaniker 1', newId: (p) => p + 1, store: { rows: (n) => data[n] || [], diagnosis: (row) => saved.push(row) }, ...over,
  });
  const intent = A.parse('P0171 P0300 HH-AB 123 STFT +15 LTFT +10', data, '2026-12-22');
  assert.deepEqual([intent.tool, intent.args.codes, intent.args.vehicleId], ['diagnose', ['P0171', 'P0300'], 'v1']);
  assert.equal(A.parse('Fehlerspeicher auslesen, was nun?', data, '2026-12-22').tool, 'diagnose');
  assert.equal(A.plan(A.parse('Diagnose bitte', data, '2026-12-22'), ctx()).type, 'ask');
  assert.equal(A.parse('Auftrag HH-AB 123 Diagnose', data, '2026-12-22').tool, 'repair_status');
  const answer = A.plan(intent, ctx());
  assert.equal(answer.type, 'answer');
  assert.ok(answer.text.includes('Falschluft') && answer.say.length < 400);
  assert.equal(A.plan(A.parse('P0171', data, '2026-12-22'), ctx()).follow, undefined, 'no order without a vehicle');
  const card = A.plan(answer.follow, ctx());
  assert.equal(card.type, 'confirm');
  assert.deepEqual(saved, []);
  // A mechanic may save the note, someone without the orders section may not.
  assert.equal(A.plan(answer.follow, ctx({ can: () => false })).type, 'denied');
  assert.equal(A.apply(card.action, ctx({ can: () => false })).ok, false);
  assert.equal(A.apply(card.action, ctx()).ok, true);
  assert.deepEqual([saved.length, saved[0].companyId, saved[0].repairId, saved[0].by, saved[0].codes, saved[0].source], [1, 'a', 'r1', 'Mechaniker 1', ['P0171', 'P0300'], 'OBD-II (SAE J2012)']);
});

// ---- Maxi packages and sources (stage 4) ----
test('Maxi packages: contents, warnings at 70/90/100, the numbers of the server, the next larger package', () => {
  const P = load('../../js/maxi-plans.js');
  assert.deepEqual(P.order.map((n) => Object.values(P.plans[n])), [[14.99, 300, false, 0], [24.99, 600, true, 0], [54.99, 600, true, 300]]);
  assert.deepEqual([0, 69, 70, 89, 90, 99, 100, 140].map(P.level), ['ok', 'ok', 'warn70', 'warn70', 'warn90', 'warn90', 'full', 'full']);
  const state = { plan: 'live', from: '2026-12-23T19:00:00Z', to: '2027-01-23T19:00:00Z', open: true, requests: 12, request_limit: 600, seconds: 61, second_limit: 18000 };
  assert.deepEqual(P.usage(state), { plan: 'live', from: '2026-12-23', to: '2027-01-23', open: true, level: 'ok', liveFull: false, meters: { requests: { used: 12, limit: 600, percent: 2, level: 'ok' }, live: { used: 2, limit: 300, percent: 0, level: 'ok' } } });
  const text = P.usage({ ...state, plan: 'text', requests: 280, request_limit: 300, second_limit: 0 });
  assert.deepEqual([Object.keys(text.meters), text.level, P.suggest(text)], [['requests'], 'warn90', 'pro']);
  assert.deepEqual([P.suggest(P.usage(state)), P.suggest(P.usage({ ...state, requests: 600 })), P.usage(null), P.usage({ plan: 'gold' })], [null, null, null, null]);
});
test('Maxi parts: the arrival day leaves out weekends, holidays, 24.12. and 31.12.', () => {
  const K = load('../../js/teile-katalog.js');
  globalThis.db = { settings: { uiLang: 'de' } };
  try {
    const on = (tage, at) => K.statusText({ code: tage > 1 ? 'spaeter' : 'morgen', tage }, new Date(at)).text;
    assert.deepEqual([
      on(1, '2026-12-01T10:00'), on(1, '2026-12-01T17:00'), on(1, '2026-12-04T10:00'), on(1, '2026-12-23T10:00'), on(1, '2026-12-23T19:00'),
      on(1, '2026-12-26T10:00'), on(3, '2026-12-28T09:00'), on(1, '2027-03-25T09:00'), on(1, '2027-05-05T09:00'),
    ], [
      'Morgen da', 'Voraussichtlich Donnerstag 03.12.', 'Voraussichtlich Montag 07.12.', 'Voraussichtlich Montag 28.12.', 'Voraussichtlich Dienstag 29.12.',
      'Voraussichtlich Dienstag 29.12.', 'Voraussichtlich Montag 04.01.', 'Voraussichtlich Dienstag 30.03.', 'Voraussichtlich Freitag 07.05.',
    ]);
  } finally {
    delete globalThis.db;
  }
});
test('Maxi sources: TecRMI stays off until it is switched on, then only the Teiltool server is asked', async () => {
  const Q = load('../../js/maxi-quellen.js');
  const sent = [];
  const send = (url, init) => {
    sent.push([url, init]);
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ configured: false, modul: 'arbeitswerte' }) });
  };
  assert.deepEqual(Q.status().map((s) => [s.id, s.on]), [['obd', true], ['web', true], ['tecrmi', false]]);
  assert.deepEqual(await Q.tecrmi('arbeitswerte', '123', 'de', 'tok', send), { configured: false });
  assert.equal(sent.length, 0);
  globalThis.WP.TECRMI_OPEN = true;
  try {
    for (const bad of [['geheim', '1', 'de', 'tok'], ['wartung', '1;2', 'de', 'tok'], ['wartung', '1', 'de', '']]) {
      assert.deepEqual(await Q.tecrmi(...bad, send), { error: 'input' });
    }
    assert.equal(sent.length, 0);
    assert.deepEqual(await Q.tecrmi('arbeitswerte', 123, 'ar', 'tok', send), { configured: false, modul: 'arbeitswerte' });
    assert.equal(sent[0][0], 'https://teiltool-fahrzeugsuche.onrender.com/wp/tecrmi');
    assert.deepEqual([sent[0][1].headers.Authorization, sent[0][1].body], ['Bearer tok', '{"modul":"arbeitswerte","typ":"123","sprache":"ar"}']);
    assert.deepEqual(await Q.tecrmi('wartung', '1', 'de', 'tok', () => Promise.reject(Error('x'))), { error: 'network' });
    assert.deepEqual(await Q.tecrmi('wartung', '1', 'de', 'tok', () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: 'limit' }) })), { error: 'limit' });
  } finally {
    delete globalThis.WP.TECRMI_OPEN;
  }
});

// ---- Parts by chat (stage 5) ----
test('Maxi parts: wish in three languages, vehicle by plate, one deliverable offer per brand, order body', async () => {
  const S = load('../../js/maxi-teile.js'), K = load('../../js/teile-katalog.js');
  assert.deepEqual(S.wish('Ich brauche Bremsen vorne'), { words: ['bremsscheibe', 'bremsbelagsatz'], axle: 'front' });
  assert.deepEqual(S.wish('بدي اطلب فرامل امامية'), { words: ['bremsscheibe', 'bremsbelagsatz'], axle: 'front' });
  assert.deepEqual(S.wish('I need rear brake pads'), { words: ['bremsbelagsatz'], axle: 'rear' });
  assert.deepEqual(S.wish('بدي فلتر زيت'), { words: ['ölfilter'], axle: '' });
  assert.equal(S.wish('Die Bremsen quietschen'), null, 'a complaint is not an order');
  assert.equal(S.wish('Ich brauche einen Termin'), null);
  const cars = [{ id: 'v1', plate: 'HH-AB 123' }, { id: 'v2', plate: 'HH-AB 1234' }, { id: 'v3', plate: 'B' }];
  assert.equal(S.vehicleIn('Bremsen für hh ab1234 bitte', cars).id, 'v2');
  assert.equal(S.vehicleIn('Bremsen bitte', cars), null);
  assert.deepEqual([S.sideOk('Vorderachse', 'front'), S.sideOk('Hinterachse', 'front'), S.sideOk('', 'front'), S.sideOk('Hinterachse', '')], [true, false, true, true]);
  const asked = [];
  const call = (path, opt) => {
    asked.push(path);
    const data = path.startsWith('/fz/kba') ? { vehicles: [{ vehicleId: 9 }] }
      : path.startsWith('/fz/search') ? { matches: path.includes('auspuff') ? [] : [
        { productId: '1000001', brand: 'ATE', articleNo: 'A1', side: ['Vorderachse'] }, { productId: '1000002', brand: 'ATE', articleNo: 'A2', side: ['Vorderachse'] },
        { productId: '1000003', brand: 'Zimmermann', articleNo: 'Z1', side: ['Vorderachse links'] }, { productId: '1000004', brand: 'Brembo', articleNo: 'B1', side: ['Hinterachse'] },
        { productId: '1000005', brand: 'Bosch', articleNo: 'X', side: [] }] }
      : { artikel: [
        { produkt: '1000001', variante: '5000001', paar: true, preis: { netto: '50', brutto: '59.5' }, werkstattpreis: { netto: '40', brutto: '47.6' }, verfuegbar: { stufen: [{ tage: 1, menge: 4 }] } },
        { produkt: '1000002', variante: '5000002', paar: true, preis: { netto: '30', brutto: '35.7' }, verfuegbar: { stufen: [{ tage: 1, menge: 1 }] } },
        { produkt: '1000003', variante: '5000003', paar: true, preis: { netto: '45', brutto: '53.55' }, pfand: '5', verfuegbar: { stufen: [{ tage: 4, menge: null }] } },
        { produkt: '1000005', variante: 'x', paar: false, preis: { netto: '1', brutto: '1.19' }, verfuegbar: { stufen: [{ tage: 1, menge: 5 }] } }] };
    if (path === '/wp/katalog/verfuegbarkeit') assert.deepEqual([opt.headers.Authorization, JSON.parse(opt.body).produkte], ['Bearer tok', ['1000001', '1000002', '1000003', '1000005']]);
    return Promise.resolve({ ok: true, status: 200, data });
  };
  const io = { call, token: 'tok', oneSide: K.oneSide, status: K.status };
  const r = await S.offer({ hsn: '0603', tsn: 'bjm' }, { words: ['bremsscheibe'], axle: 'front' }, io);
  assert.equal(asked[0], '/fz/kba?hsn=0603&tsn=BJM');
  assert.equal(asked[1], '/fz/search?vehicle=9&q=bremsscheibe&page=1');
  // ATE: the cheaper disc has one piece only, a pair is needed, so the dearer deliverable one is offered.
  assert.deepEqual(r.items.map((i) => [i.brand, i.no, i.net, i.qty, i.status.code]), [['ATE', 'A1', 40, 2, 'morgen'], ['Zimmermann', 'Z1', 45, 1, 'spaeter']]);
  assert.deepEqual(S.sum(r.items[0]), { net: 80, gross: 95.2, withDeposit: 95.2 });
  assert.deepEqual(S.orderBody(r.items[0], 'versand', 'Maxi'), { lines: [{ variant: 5000001, qty: 2 }], lieferung: 'versand', notiz: 'Maxi' });
  assert.equal(S.orderBody(r.items[0], 'irgendwas', '').lieferung, 'abholung');
  assert.deepEqual([(await S.offer(null, {}, io)).state, (await S.offer({ hsn: '12', tsn: '' }, {}, io)).state], ['noVehicle', 'noKey']);
  assert.equal((await S.offer({ catalogVehicleId: '9' }, { words: ['auspuff'], axle: '' }, io)).state, 'none');
  assert.equal((await S.offer({ catalogVehicleId: '9' }, { words: ['bremsscheibe'], axle: '' }, { ...io, call: () => Promise.resolve({ ok: false, status: 429, data: null }) })).state, 'error');
  const two = await S.offer({ hsn: '0603', tsn: 'BJM' }, { words: ['bremsscheibe'] }, { ...io, call: () => Promise.resolve({ ok: true, data: { vehicles: [{ vehicleId: 1 }, { vehicleId: 2 }] } }) });
  assert.deepEqual([two.state, two.hits.length], ['pick', 2]);
  // Owner's test 23.12.2026: front wheel bearings left and right for a car known only from its paper.
  const bearing = S.wish('Ich brauche Radlagersatz vorne rechts und links für HSN 8252 TSN 472 Hyundai Getz 49 kW');
  assert.deepEqual(bearing, { words: ['radlagersatz'], axle: 'front', side: 'both' });
  assert.deepEqual(S.wish('بدي رومان دولاب امامي'), { words: ['radlagersatz'], axle: 'front' });
  assert.deepEqual(S.wish('Ich brauche Lichtmaschine für RZ FN 4747').words, ['lichtmaschine']);
  assert.deepEqual(S.wish('Ich brauche Türgriff vorne links für RZ FN 4747'), { words: ['türgriff'], axle: 'front', side: 'left' });
  assert.equal(S.wish('Ich brauche einen Termin für HH-AB 123'), null);
  const getz = S.carIn('Ich brauche Radlagersatz für HSN 8252 TSN 472 Hyundai Getz 49 kW');
  assert.deepEqual(getz, { hsn: '8252', tsn: '472', make: 'Hyundai Getz', engine_power_kw: '49' });
  const hub = (productId, brand, articleNo, side, d, name = 'Radlagersatz') => ({ productId, brand, articleNo, side, name, criteria: [{ name: 'Innendurchmesser', value: d }] });
  const pages = [], shop = (path) => {
    pages.push(path);
    const data = path.startsWith('/fz/kba') ? { vehicles: [{ vehicleId: 1, kw: 71 }, { vehicleId: 2, kw: 49 }] }
      : path.endsWith('page=1') ? { totalPages: 2, matches: [] }
      : path.startsWith('/fz/search') ? { totalPages: 2, matches: [hub('1000001', 'MEYLE', 'M1', ['Vorderachse'], '37 mm'), hub('1000002', 'MEYLE', 'M2', ['Vorderachse'], '38 mm'), hub('1000003', 'FAG', 'F1', ['Hinterachse'], '30 mm'), hub('1000004', 'X', 'X1', ['Vorderachse'], '1', 'Achsmutter')] }
      : { artikel: ['1000001', '1000002'].map((produkt) => ({ produkt, variante: '5' + produkt, paar: false, preis: { netto: '10', brutto: '11.9' }, verfuegbar: { stufen: [{ tage: 1, menge: 9 }] } })) };
    return Promise.resolve({ ok: true, status: 200, data });
  };
  const hubs = await S.offer(getz, bearing, { ...io, call: shop });
  assert.deepEqual([hubs.vehicleId, hubs.items.map((i) => [i.no, i.qty, i.size[0]])], ['2', [['M1', 2, 'Innendurchmesser 37 mm'], ['M2', 2, 'Innendurchmesser 38 mm']]]);
  assert.deepEqual([S.handOk('Vorderachse links', 'right'), S.handOk('Vorderachse links', 'left'), S.handOk('Vorderachse', 'left'), S.handOk('Vorderachse links', 'both')], [false, true, true, true]);
  for (const [, url] of S.elsewhere({ make: 'VW', model: 'Golf', plate: 'HH-AB 123' }, { words: ['bremsscheibe'], axle: 'front' })) assert.ok(url.startsWith('https://') && !/HH|123/.test(url), url);
});

test('Maxi registration paper: asked for in three languages, vehicle known only by VIN, customer never by name alone', () => {
  const P = load('../../js/maxi-schein.js');
  for (const yes of ['Kunde und Fahrzeug anlegen', 'سجّل الزبون والسيارة', 'سجل سيارة جديدة', 'register customer and vehicle', 'Fahrzeugschein erfassen']) assert.equal(P.wants(yes), true, yes);
  for (const no of ['Ich brauche Bremsen vorne', 'P0171', 'offene Rechnungen', 'Neuen Kunden anlegen: Max Muster', 'سجل زبون جديد']) assert.equal(P.wants(no), false, no);
  const f = P.form({ holder: ' Erika Beispiel ', address: 'Musterweg 1, 21493 Schwarzenbek', plate: 'RZ-EB 77', vin: 'wvwzzz1kz6w000001', hsn: '0603', tsn: 'bjm', make: 'VW', model: 'Golf', seats: 5, raw: { x: 1 } });
  assert.deepEqual([f.owner_name, f.license_plate, f.vin, f.tsn, f.brand, f.seats, f.raw], ['Erika Beispiel', 'RZ-EB 77', 'WVWZZZ1KZ6W000001', 'BJM', 'VW', '5', undefined]);
  assert.deepEqual([P.usable(f), P.usable(P.form({ owner_name: 'Nur Name' })), P.usable(P.form({ plate: 'RZ-EB 77' }))], [true, false, true]);
  globalThis.window = globalThis;
  load('../../js/schein-engine.js');
  const E = globalThis.WP.ScheinEngine;
  const customers = [{ id: 'c1', name: 'Erika Beispiel', address: 'Andere Str. 9, 10115 Berlin' }, { id: 'c2', name: 'Erika Beispiel', address: 'Musterweg 1, 21493 Schwarzenbek' }, { id: 'c3', name: 'Otto Halter' }];
  const fresh = P.decide(f, customers, [{ id: 'v1', customerId: 'c3', plate: 'RZ-EB 77', vin: 'XXXXXXXXXXXXXXXXX' }], E);
  assert.deepEqual([fresh.vehicleDecision, fresh.customerDecision], [{ mode: 'new' }, { mode: 'existing', id: 'c2' }], 'the plate alone is no identity; name and address are');
  const known = P.decide(f, customers, [{ id: 'v2', customerId: 'c3', vin: 'WVWZZZ1KZ6W000001' }], E);
  assert.deepEqual([known.vehicleDecision, known.customerDecision], [{ mode: 'update', id: 'v2' }, { mode: 'existing', id: 'c3' }], 'a known vehicle stays with its customer');
  assert.deepEqual(P.decide(f, [customers[0]], [], E).customerDecision, { mode: 'new' }, 'same name, other address: a new customer');
});

test('Maxi: a free question goes to the assistant, a short command stays a search in the records', () => {
  load('../../js/maxi-diagnose.js');
  const A = load('../../js/maxi-actions.js');
  const rows = { vehicles: [{ id: 'v1', plate: 'HH-AB 123' }], customers: [{ id: 'c1', name: 'Max Muster' }] };
  const tool = (text) => A.parse(text, rows, '2026-12-23')?.tool ?? null;
  for (const free of [
    'سيارة ديزل عم تطلع دخان أسود وقت التسارع والعزم ضعيف. شو أول ثلاث شغلات بفحصهن؟',
    'Mein Auto ruckelt beim Beschleunigen, was soll ich zuerst prüfen?',
    'Schreib mir bitte einen kurzen Text für einen Kunden: Die Bremsen vorne sind verschlissen.',
    'Diagnose: Motor geht im Leerlauf aus und startet warm schlecht, was prüfen?',
  ]) assert.equal(tool(free), null, free);
  assert.equal(tool('Auto Golf'), 'vehicle_find');
  assert.equal(tool('Kunde Muster'), 'customer_find');
  assert.equal(tool('Zeig mir bitte alles was wir über das Fahrzeug HH-AB 123 haben'), 'vehicle_find');
  assert.equal(tool('Zeig mir bitte alle Daten vom Kunden Max Muster an'), 'customer_find');
  assert.equal(tool('Mein Auto hat P0171 und ruckelt beim Beschleunigen im dritten Gang'), 'diagnose');
});

test('drawn during a second read of the same package: drawn again, the button comes back (26.12.2026)', async () => {
  const w = world();
  w.rows.a = { data: [{ features: ['customers'] }], error: null };
  w.ctx.supabaseClient.rpc = () => Promise.resolve({ data: { open: true, staff: false }, error: null });
  assert.equal(await w.ctx.WP.Features.load(), true);
  assert.equal(w.can(), true);
  assert.equal(await w.ctx.WP.Features.load(), false, 'nothing drawn meanwhile: no second drawing');
  const again = w.ctx.WP.Features.load();
  assert.equal(w.can(), false, 'hidden while the read is running');
  assert.equal(await again, true, 'drawn again');
  assert.equal(w.can(), true);
  assert.equal(await w.ctx.WP.Features.load(), false);
});

test('a package opened meanwhile appears when the user comes back to the program', async () => {
  const w = world(), seen = [];
  const ctx = w.ctx;
  let open = false, drawn = 0;
  ctx.document = { visibilityState: 'visible', addEventListener: (type, f) => type === 'visibilitychange' && seen.push(f) };
  vm.runInContext(read('js/workshop-features.js'), ctx);
  ctx.render = () => drawn++;
  w.rows.a = { data: [{ features: ['customers'] }], error: null };
  ctx.supabaseClient.rpc = () => Promise.resolve({ data: { open, staff: false }, error: null });
  await ctx.WP.Features.load();
  assert.equal(w.can(), false);
  open = true;
  seen.at(-1)();
  for (let i = 0; i < 5; i++) await w.settle();
  assert.deepEqual([w.can(), drawn], [true, 1]);
  const n = w.reads.length;
  seen.at(-1)();
  assert.equal(w.reads.length, n, 'nothing is asked again while Maxi is there');
});
