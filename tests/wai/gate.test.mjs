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
