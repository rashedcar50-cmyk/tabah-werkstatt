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
