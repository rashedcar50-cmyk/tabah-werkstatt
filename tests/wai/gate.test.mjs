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
  for (const text of ['Wie wechsle ich Bremsbeläge?', 'مرحبا ماكسي', 'What does P0420 mean?', '', 'x'.repeat(1001)]) {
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
