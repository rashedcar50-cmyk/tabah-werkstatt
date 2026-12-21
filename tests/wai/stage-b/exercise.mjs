// No provider, SSH, command runner or default transport. All operations must be supplied by a reviewed adapter.
// Measurements are normalized by the adapter. Missing controls and probe errors must fail.
import { isDeepStrictEqual as same } from 'node:util';
import { randomUUID } from 'node:crypto';
import { bounded, requireGate as check } from './control.mjs';
import { migrations, pins, verifyBundle } from './bundle.mjs';

export const roles = Object.freeze([...pins.map((p) => p.name), 'browser', 'app', 'setup']);
const GiB = 2 ** 30;
export function limits(m) {
  check(
    m.cpuMax === 3 && m.ramMax === 10 * GiB && m.swapMax === 0 &&
      m.free >= 8 * GiB && Number.isSafeInteger(m.free) &&
      same(m.diskMax, [20, 4, 2].map((n) => n * GiB)) && m.logMax === 16 * 1024 ** 2 &&
      m.logInsideData === true && m.allWritersCounted === true && m.tmpInsideScratch === true &&
      m.externalKillArmed === true && m.noHostShares === true && m.readOnlyBase === true,
    'resource boundary',
  );
}
export async function isolation(probe) {
  const identities = new Set();
  for (const role of roles) {
    const p = await probe(role);
    check(Number.isSafeInteger(p.uid) && p.uid > 0 && !identities.has(p.uid), 'identity');
    identities.add(p.uid);
    check(
      same(p.interfaces, ['lo']) && same(p.externalRoutes, []) && p.loopback === 'nonce-verified' &&
        p.ownRead === 'ok' && p.foreignRead === 'EACCES' && p.hostSocket === 'EACCES' &&
        p.foreignWrite === 'EROFS' && p.noCapabilities === true,
      'isolation',
    );
    for (const channel of ['ipv4', 'ipv6', 'dnsUDP', 'dnsTCP', 'metadata']) {
      check(p[channel]?.control === 'nonce-verified' && p[channel].denied === 'ENETUNREACH', 'egress ' + channel);
    }
    if (role === 'browser') {
      check(
        same(p.inputs, ['anon', 'login', 'password']) &&
          p.adminMounts === 0 && p.serviceSecrets === 0 && p.privateProfile === true,
        'browser',
      );
    }
  }
}
export async function tlsMatrix(probe) {
  for (const role of ['gotrue', 'postgrest', 'storage', 'edge-auth', 'edge-rpc', 'setup']) {
    for (
      const [mode, expected] of [
        ['trusted', 'verified'],
        ['plaintext', 'tls-required'],
        ['wrong-host', 'name-mismatch'],
        ['wrong-ca', 'untrusted-ca'],
        ['trusted', 'verified'],
      ]
    ) {
      const result = await probe(role, mode);
      check(
        result.outcome === expected && result.fresh === true &&
          result.client === role &&
          (role.startsWith('edge-')
            ? result.dbLogin === false && result.httpsRequest === (mode === 'trusted') &&
              result.redirectDenied === true && result.fixedOrigin === true
            : result.dbLogin === (mode === 'trusted')),
        'TLS ' + role,
      );
    }
  }
}

export async function tenants(client) {
  const a = await client.passwordGrant('a'), b = await client.passwordGrant('b');
  check(a && b && a !== b, 'GoTrue');
  for (const [who, own, other, lang] of [[a, 'wai-a', 'wai-b', 'de'], [b, 'wai-b', 'wai-a', 'ar']]) {
    const rows = await client.read(who, own);
    check(
      rows.length === 1 && rows[0].company_id === own && same(await client.read(who, other), []),
      'PostgREST RLS',
    );
    check((await client.edge(who, { company_id: other, action: 'usage' })).status === 403, 'foreign tenant');
    const body = {
      company_id: own,
      lang,
      message: lang === 'de' ? 'Termin bitte' : 'أريد موعد',
      request_id: randomUUID(),
    };
    const result = await client.edge(who, body);
    check(
      result.status === 200 && result.data.evidence[0].source === 'mock' &&
        result.data.answer.includes(lang === 'de' ? 'Mustertext' : 'نص تجريبي'),
      'mock response',
    );
    check((await client.edge(who, body)).status === 409, 'duplicate');
  }
  await client.revoke(a);
  check(
    same(await client.read(a, 'wai-a'), []) &&
      (await client.edge(a, { company_id: 'wai-a', action: 'usage' })).status === 403,
    'revocation',
  );
}

export async function exercise(adapter) {
  const stop = performance.now() + 1200000;
  try {
    await bounded('acquire', async (signal) => {
      limits(await adapter.measure(signal));
      await verifyBundle((repo, hash) => adapter.chunks(repo, hash, signal));
      signal.throwIfAborted();
      check(await adapter.disconnect(signal) === 'offline', 'disconnect');
    }, stop);
    await bounded('offline', async (signal) => {
      const sandbox = await adapter.offline(signal);
      limits(await adapter.measure(signal));
      await isolation(sandbox.probe);
      await tlsMatrix(sandbox.tls);
      for (const script of migrations()) {
        signal.throwIfAborted();
        check(await sandbox.apply(script) === script.hash, 'migration');
      }
      check(await sandbox.workerDigest() === pins.find((p) => p.name === 'edge').amd64, 'Edge Runtime');
      signal.throwIfAborted();
      await tenants(sandbox.client);
      for (const [lang, width] of [['de', 1200], ['ar', 360]]) {
        signal.throwIfAborted();
        check(same(await sandbox.browser(lang, width), ['wai-a', 'wai-b', 'logout']), 'PWA');
      }
      signal.throwIfAborted();
      check(
        same(await sandbox.interruptSettlement(), [
          'reserved',
          'worker-gone',
          'uncertain',
          'charge-held',
          'replay-denied',
        ]),
        'worker',
      );
      await isolation(sandbox.probe);
      limits(await adapter.measure(signal));
    }, stop);
  } finally {
    await bounded(
      'cleanup',
      async (signal) => check(await adapter.stopOwnWork(signal) === 'quiescent', 'stop'),
      stop,
    );
  }
}
