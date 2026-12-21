import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { rpcConfig } from '../../../supabase/functions/werkstatt-ai/connect.mjs';
import { roleToken } from './jwt.mjs';
import { check } from './scan.mjs';
import { dispatch, assertDenied } from './fixtures.mjs';

assert.notEqual(process.getuid(), 0);
const random = () => randomBytes(32).toString('hex');

test('added-line scan rejects runtime JWT even after literal ++ and ignores removed lines', () => {
  const jwt = roleToken(random(), 'anon');
  const hunk = 'diff --git a/x b/x\n+++ b/x\n@@ -1 +1 @@\n';
  check(hunk + '-' + jwt + '\n+safe');
  for (const prefix of ['+', '+++ ']) assert.throws(() => check(hunk + prefix + jwt), /Possible secret/);
});

test('browser contract excludes setup and restricted database inputs', () => {
  const setup = { signing: random(), pg: random(), service: random() };
  const anon = dispatch('setup', setup, s => roleToken(s.signing, 'anon'));
  const browser = { anon, login: 'test@wai.invalid', password: random() };
  for (const key of [...Object.keys(setup), 'edgepw', 'ca', 'rpcKey', 'fingerprint']) {
    assert.throws(() => dispatch('browser', { ...browser, [key]: random() }, () => {}), /fixture/);
  }
  dispatch('browser', browser, b => assert.deepEqual(Object.keys(b), ['anon', 'login', 'password']));
});

test('unprivileged TLS modes and restricted Edge bootstrap before dispatch', async t => {
  const root = await mkdtemp(tmpdir() + '/wai-a-');
  t.after(() => rm(root, { recursive: true }));
  const dir = root + '/tls';
  execFileSync('bash', [fileURLToPath(new URL('./tls-material.sh', import.meta.url)), dir]);
  for (const file of ['ca.crt', 'server.crt', 'ca.key', 'server.key']) {
    const info = await stat(dir + '/' + file);
    assert.equal(info.uid, process.getuid());
    assert.equal(info.mode & 0o777, file.endsWith('.key') ? 0o600 : 0o644);
  }
  assert.match(await readFile(dir + '/ca.crt', 'utf8'), /CERTIFICATE/);
  const anon = roleToken(random(), 'anon');
  let started = 0;
  const start = f => {
    const env = { WAI_PROJECT_REF:'a'.repeat(20), SUPABASE_URL:'https://'+'a'.repeat(20)+'.supabase.co',
      SUPABASE_ANON_KEY:anon, WAI_RPC_KEY:f.rpcKey, WAI_FINGERPRINT_KEY:f.fingerprint };
    assert.equal(rpcConfig(k => env[k]).key,f.rpcKey);
    started++;
  };
  const fingerprint=random();
  for (const bad of [{ anon, fingerprint }, { anon, fingerprint, rpcKey:' ' }, { anon, fingerprint, pg: random() }]) {
    assert.throws(() => dispatch('edge', bad, start), /fixture/);
  }
  assert.equal(started, 0);
  dispatch('edge', { anon, fingerprint, rpcKey: random() }, start);
  assert.equal(started, 1);
});

test('Unix socket connect distinguishes denial, success, missing path and tool failure', async t => {
  const root = await mkdtemp('/tmp/wai-socket-');
  const path = root + '/probe';
  const server = createServer(s => s.end());
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true });
  });
  server.listen(path);
  await once(server, 'listening');
  const connect = async () => {
    const socket = createConnection(path);
    try { await once(socket, 'connect'); } finally { socket.destroy(); }
  };
  await assert.rejects(assertDenied(connect), /unexpectedly/);
  await chmod(path, 0);
  await assertDenied(connect);
  await assert.rejects(assertDenied(() => { throw Error('probe failed'); }), /probe failed/);
  await assert.rejects(assertDenied(() => readFile(root + '/missing')), { code: 'ENOENT' });
});
