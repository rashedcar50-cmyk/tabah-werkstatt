import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bounded, deletionWatch, exposure, independent, reconcile, reservation } from './control.mjs';
import { migrations, pins, verifyBundle, verifyImage } from './bundle.mjs';
import { exercise, isolation, limits, roles, tenants, tlsMatrix } from './exercise.mjs';
import { gateway } from './gateway.mjs';

const quote = {
  type: 'ccx23',
  location: 'nbg1',
  currency: 'EUR',
  gross: true,
  server: 164400,
  ipv4: 1000,
  fees: 0,
  extras: [],
}; // arbitrary split for rounding tests
const max = { serverMs: 43200000, ipMs: 43200000 };
test('two separate rounded leases, mandatory charges and no add-ons', () => {
  assert.deepEqual(exposure(quote, [max, max]), { hours: 24, cents: 400 });
  const short = { serverMs: 1, ipMs: 1 };
  assert.deepEqual(exposure(quote, [short, short]), { hours: 2, cents: 36 });
  for (
    const change of [{ fees: 500001 }, { fees: null }, { gross: false }, { extras: ['backup'] }, {
      location: 'fsn1',
    }, { type: 'cx33' }]
  ) {
    assert.throws(() => exposure({ ...quote, ...change }, [max, max]));
  }
  for (const invalid of [{ serverMs: max.serverMs + 1 }, { ipMs: max.ipMs + 1 }, { ipMs: 0 }]) {
    assert.throws(() => exposure(quote, [max, { ...max, ...invalid }]));
  }
});

const receipt = Object.freeze({ project: 31, server: 10, ip: 20, run: 'a'.repeat(32), start: 1000 });
const server = {
  kind: 'server',
  id: 10,
  project: 31,
  run: receipt.run,
  type: 'ccx23',
  location: 'nbg1',
  status: 'off',
};
const ip = { kind: 'ipv4', id: 20, project: 31, run: receipt.run, assigned: 10 };
const inventory = { at: 2000, project: 31, complete: true, resources: [server, ip] };
test('no scope guessing, powered off still pending, absence needs independent confirmation', () => {
  assert.equal(reconcile(receipt, inventory, 2000).state, 'retire-server');
  for (
    const patch of [
      { project: 30 },
      { complete: false },
      { resources: [] },
      { resources: [ip] },
      { resources: [server, server] },
      { resources: [{ ...server, id: 11 }] },
      { resources: [{ ...server, run: 'b'.repeat(32) }] },
      { resources: [{ ...ip, assigned: 99 }] },
      { resources: [{ ...server, type: 'cx33' }] },
    ]
  ) {
    assert.throws(() => reconcile(receipt, { ...inventory, ...patch }, 2000));
  }
  assert.throws(() => reconcile(receipt, inventory, 18000));
  const now = receipt.start + 43200000;
  assert.ok(reconcile(receipt, { ...inventory, at: now }, now).overBudgetWindow);
});

test('external controller rehearsal retries lost responses, confirms IP separately', async () => {
  const calls = [];
  let i = 0;
  const result = await deletionWatch(receipt, {
    now: () => 2000,
    sleep: () => {
      if (++i > 5) throw Error('runaway');
    },
    inventory: () => {
      if (i === 0) throw Error('timeout');
      if (i < 3) return inventory;
      return {
        ...inventory,
        serverAbsent: true,
        ipAbsent: i === 4,
        resources: i === 3 ? [{ ...ip, assigned: null }] : [],
      };
    },
    propose: (state) => {
      calls.push(state);
      if (i === 1) throw Error('lost reply');
    },
    alarm: () => calls.push('alarm'),
  });
  assert.equal(result.state, 'absent');
  assert.deepEqual(calls, ['alarm', 'retire-server', 'alarm', 'retire-server', 'retire-ip']);
});

test('phase abort and late completion cannot pass', async () => {
  let aborted = false;
  await assert.rejects(
    bounded(
      'offline',
      (signal) => new Promise(() => signal.addEventListener('abort', () => aborted = true)),
      performance.now() + 30,
    ),
    /deadline/,
  );
  assert.ok(aborted);
  let t = 0;
  await assert.rejects(
    bounded(
      'cleanup',
      () => {
        t = 180001;
      },
      1200000,
      { now: () => t },
    ),
    /deadline/,
  );
});

test('six pins agree with docs, exact migration chain and tamper rejection', async () => {
  const { readFileSync } = await import('node:fs');
  const doc = readFileSync(new URL('../../../docs/werkstatt-ai-p1.md', import.meta.url), 'utf8');
  const chain = migrations();
  assert.equal(chain.length, 48);
  assert.deepEqual(chain.slice(-17).map((f) => f.name), ['0032_werkstatt_ai_web.sql', '0033_repair_diagnoses.sql', '0034_werkstatt_ai_voice.sql', '0035_maxi_log.sql', '0036_maxi_package.sql', '0037_maxi_guard.sql', '0038_maxi_schedule.sql', '0039_workshop_docs.sql', '0040_account_prefs.sql', '0041_ocr_fair_use.sql', '0042_docs_versions.sql', '0043_calls_proof.sql', '0044_own_chats.sql', '0045_ocr_lock.sql', '0046_review_a3.sql', '0047_ocr_workshop.sql', '0048_review_a4.sql']);
  assert.equal(pins.reduce((n, p) => n + p.compressed, 0), 1459989551);
  for (const p of pins) assert.ok(doc.includes(p.repo + ':' + p.tag + ' | ' + p.index + ' | ' + p.amd64));
  await assert.rejects(verifyBundle(() => []), /digest/);
  const bytes = new Map();
  function add(data) {
    const b = Buffer.from(JSON.stringify(data));
    const digest = 'sha256:' + createHash('sha256').update(b).digest('hex');
    bytes.set(digest, b);
    return { digest, size: b.length };
  }
  const layer = add('synthetic layer');
  const config = add({ os: 'linux', architecture: 'amd64', rootfs: { diff_ids: [layer.digest] } });
  const child = add({ schemaVersion: 2, config, layers: [layer] });
  const descriptor = { ...child, platform: { os: 'linux', architecture: 'amd64' } };
  const index = add({ schemaVersion: 2, manifests: [descriptor] });
  const pin = {
    repo: 'synthetic',
    index: index.digest,
    amd64: child.digest,
    config: config.digest,
    compressed: layer.size,
    layers: 1,
  };
  const read = (_, hash) => [bytes.get(hash)];
  await verifyImage(pin, read);
  const dup = add({ schemaVersion: 2, manifests: [descriptor, descriptor] });
  await assert.rejects(verifyImage({ ...pin, index: dup.digest }, read), /platform/);
  for (const d of [layer, config, child, index]) {
    const b = bytes.get(d.digest);
    b[0] ^= 1;
    await assert.rejects(verifyImage(pin, read), /digest/);
    b[0] ^= 1;
  }
});

const GiB = 2 ** 30;
const measurements = {
  cpuMax: 3,
  ramMax: 10 * GiB,
  swapMax: 0,
  free: 8 * GiB,
  diskMax: [20 * GiB, 4 * GiB, 2 * GiB],
  logMax: 16 * 1024 ** 2,
  logInsideData: true,
  allWritersCounted: true,
  tmpInsideScratch: true,
  externalKillArmed: true,
  noHostShares: true,
  readOnlyBase: true,
};
test('limits fail closed before acquisition and cleanup still runs', async () => {
  limits(measurements);
  for (
    const change of [
      { swapMax: 1 },
      { free: 8 * GiB - 1 },
      { tmpInsideScratch: false },
      { logInsideData: false },
      { cpuMax: 4 },
      { diskMax: [] },
    ]
  ) {
    assert.throws(() => limits({ ...measurements, ...change }));
  }
  let stopped = false;
  await assert.rejects(
    exercise({
      measure: () => ({}),
      stopOwnWork: () => {
        stopped = true;
        return 'quiescent';
      },
    }),
    /resource/,
  );
  assert.ok(stopped);
});

test('all identities including browser need positive and negative network controls', async () => {
  const control = { control: 'nonce-verified', denied: 'ENETUNREACH' };
  const probe = (r) => ({
    uid: 1000 + roles.indexOf(r),
    interfaces: ['lo'],
    externalRoutes: [],
    loopback: 'nonce-verified',
    ownRead: 'ok',
    foreignRead: 'EACCES',
    foreignWrite: 'EROFS',
    hostSocket: 'EACCES',
    noCapabilities: true,
    ipv4: control,
    ipv6: control,
    dnsTCP: control,
    dnsUDP: control,
    metadata: control,
    inputs: ['anon', 'login', 'password'],
    adminMounts: 0,
    serviceSecrets: 0,
    privateProfile: true,
  });
  await isolation(probe);
  for (
    const change of [
      { uid: 1000 },
      { serviceSecrets: 1 },
      { adminMounts: 1 },
      { inputs: ['service'] },
      { ipv6: null },
      { dnsUDP: { ...control, denied: 'timeout' } },
      { metadata: { ...control, control: 'failed' } },
      { hostSocket: 'ENOENT' },
    ]
  ) {
    await assert.rejects(isolation((r) => r === 'browser' ? { ...probe(r), ...change } : probe(r)));
  }
});

test('Storage must actually distinguish wrong CA, wrong host and plaintext from client failure', async () => {
  const probe = (client, mode) => ({
    client,
    fresh: true,
    dbLogin: !client.startsWith('edge-') && mode === 'trusted',
    httpsRequest: mode === 'trusted', redirectDenied: true, fixedOrigin: true,
    outcome: ({
      trusted: 'verified',
      plaintext: 'tls-required',
      'wrong-ca': 'untrusted-ca',
      'wrong-host': 'name-mismatch',
    })[mode],
  });
  await tlsMatrix(probe);
  for (const role of ['edge-auth','edge-rpc']) {
    for (const failure of [{dbLogin:true},{fixedOrigin:false},{redirectDenied:false},{httpsRequest:true}]) {
      await assert.rejects(tlsMatrix((client,mode)=>client===role
        ? {...probe(client,mode),...failure} : probe(client,mode)), /TLS edge/);
    }
  }
  for (const variant of ['wrong-ca', 'wrong-host', 'plaintext', 'trusted']) {
    await assert.rejects(
      tlsMatrix((client, mode) =>
        client === 'storage' && mode === variant
          ? { ...probe(client, mode), outcome: 'timeout' }
          : probe(client, mode)
      ),
      /TLS storage/,
    );
  }
});

test('gateway request contract for two tenants, cross-read, replay and revocation', async () => {
  function fake(leak) {
    const seen = new Set(), revoked = new Set();
    function transport(url, opts) {
      const u = new URL(url);
      assert.equal(u.origin, 'http://127.0.0.1:54321');
      assert.equal(opts.redirect, 'error');
      const token = opts.headers.authorization.slice(7);
      const body = opts.body && JSON.parse(opts.body);
      if (u.pathname === '/auth/v1/token') {
        return Response.json({ user: { email: body.email }, access_token: body.email[0] });
      }
      const own = 'wai-' + token;
      if (u.pathname === '/rest/v1/customers') {
        const requested = u.searchParams.get('company_id').slice(3);
        return Response.json(
          leak || (own === requested && !revoked.has(token)) ? [{ company_id: requested }] : [],
        );
      }
      assert.equal(u.pathname, '/functions/v1/werkstatt-ai');
      if (body.company_id !== own || revoked.has(token)) return Response.json({}, { status: 403 });
      if (seen.has(body.request_id)) return Response.json({}, { status: 409 });
      seen.add(body.request_id);
      return Response.json({
        answer: body.lang === 'ar' ? 'نص تجريبي' : 'Mustertext',
        evidence: [{ source: 'mock' }],
      });
    }
    return gateway(
      transport,
      { anon: 'fixture', passwords: { a: 'synthetic', b: 'synthetic' } },
      (t) => revoked.add(t),
    );
  }
  await tenants(fake(false));
  await assert.rejects(tenants(fake(true)), /PostgREST RLS/);
});

test('approval is insufficient without matching project, cutoff, exact review and fresh stock', () => {
  const head = 'a'.repeat(40);
  const proof = {
    quotedAt: 1000,
    stock: true,
    feesComplete: true,
    project: 31,
    controllerProject: 31,
    readerProject: 31,
    isDedicatedEmpty: true,
    noConcurrentLease: true,
    externalWatchdog: true,
    providerCutoff: true,
    maxGrossCents: 500,
    serverAndIpExpiryHours: 12,
    allFeesBounded: true,
    head,
    requested: head,
    reviewed: head,
  };
  assert.equal(reservation(quote, proof, 2000).cents, 400);
  for (const field of Object.keys(proof)) {
    assert.throws(() => reservation(quote, { ...proof, [field]: undefined }, 2000));
  }
  assert.throws(() => reservation(quote, proof, 70000));
  const first = { ...receipt, actor: 'Codex', head, absentAt: 4000, cleanBoot: true };
  const second = {
    ...receipt,
    actor: 'Claude',
    head,
    server: 11,
    ip: 21,
    run: 'b'.repeat(32),
    start: 5000,
    cleanBoot: true,
  };
  independent(first, second);
  for (const key of ['actor', 'server', 'ip', 'run', 'start']) {
    assert.throws(() => independent(first, { ...second, [key]: first[key] }));
  }
});
