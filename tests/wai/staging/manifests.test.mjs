// Synthetic registry fixtures for manifests.mjs. No network. Each case mutates one field and must fail closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verifyImage, verifyTotals } from './manifests.mjs';

const enc = (o) => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o));
const sha = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex');
const fake = (n) => 'sha256:' + String(n).padStart(64, '0');

function build(mut = {}) {
  const layers = [1, 2, 3].map((i) => ({
    mediaType: 'application/vnd.oci.image.layer.v1.tar+gzip', digest: fake(i), size: 1000 * i,
  }));
  const config = { os: 'linux', architecture: 'amd64', rootfs: { type: 'layers', diff_ids: [fake(11), fake(12), fake(13)] }, config: { User: 'x' } };
  mut.config?.(config);
  const cfgBytes = enc(config);
  const manifest = {
    schemaVersion: 2, mediaType: 'application/vnd.oci.image.manifest.v1+json',
    config: { mediaType: 'application/vnd.oci.image.config.v1+json', digest: sha(cfgBytes), size: cfgBytes.length },
    layers,
  };
  mut.manifest?.(manifest);
  const mBytes = enc(manifest);
  const index = {
    schemaVersion: 2, mediaType: 'application/vnd.oci.image.index.v1+json',
    manifests: [
      { mediaType: manifest.mediaType, digest: sha(mBytes), size: mBytes.length, platform: { os: 'linux', architecture: 'amd64' } },
      { mediaType: manifest.mediaType, digest: fake(99), size: 10, platform: { os: 'linux', architecture: 'arm64' } },
    ],
  };
  mut.index?.(index, mBytes);
  const iBytes = enc(index);
  const pin = {
    name: 'demo', repo: 'library/demo', tag: '1.0', pull: true, index: sha(iBytes), amd64: sha(mBytes),
    config: sha(cfgBytes), compressed: 6000, layers: 3,
  };
  mut.pin?.(pin);
  const store = new Map([[`manifests/${sha(iBytes)}`, iBytes], [`manifests/${sha(mBytes)}`, mBytes], [`blobs/${sha(cfgBytes)}`, cfgBytes]]);
  mut.store?.(store, { iBytes, mBytes, cfgBytes });
  const get = (path) => Promise.resolve(store.has(path) ? { status: 200, type: '', body: store.get(path) } : { status: 404, type: '', body: enc('') });
  return { pin, get };
}
const ok = (m) => {
  const { pin, get } = build(m);
  return verifyImage(pin, get);
};
const bad = async (name, m, re) => {
  const { pin, get } = build(m);
  await assert.rejects(verifyImage(pin, get), re, name);
};

test('valid synthetic image passes and reports typed values', async () => {
  const r = await ok();
  assert.equal(r.compressed, 6000);
  assert.equal(r.layers, 3);
  assert.match(r.config, /^sha256:[0-9a-f]{64}$/);
});

test('every malformed or ambiguous field fails closed', async () => {
  await bad('index bytes tampered', { store: (s, b) => s.set([...s.keys()][0], enc(JSON.stringify(JSON.parse(new TextDecoder().decode(b.iBytes))) + ' ')) }, /index bytes/);
  await bad('index 404', { pin: (p) => (p.index = fake(5)) }, /HTTP 404/);
  await bad('no amd64', { index: (i) => (i.manifests[0].platform.architecture = 'riscv64') }, /exactly one linux\/amd64/);
  await bad('two amd64', { index: (i) => i.manifests.push({ ...i.manifests[0], digest: fake(77) }) }, /exactly one/);
  await bad('variant', { index: (i) => (i.manifests[0].platform.variant = 'v3') }, /variant/);
  await bad('duplicate index digests', { index: (i) => i.manifests.push({ ...i.manifests[1] }) }, /duplicate digests/);
  await bad('entry size string', { index: (i) => (i.manifests[0].size = String(i.manifests[0].size)) }, /positive integer/);
  await bad('entry size mismatch', { index: (i) => (i.manifests[0].size += 1) }, /size differs/);
  await bad('pinned amd64 differs', { pin: (p) => (p.amd64 = fake(42)) }, /amd64 entry differs/);
  await bad('config digest differs', { pin: (p) => (p.config = fake(43)) }, /config digest differs/);
  await bad('layer count', { pin: (p) => (p.layers = 4) }, /layer count/);
  await bad('total differs', { pin: (p) => (p.compressed = 6001) }, /compressed total/);
  await bad('zero size', { manifest: (m) => (m.layers[1].size = 0) }, /positive integer/);
  await bad('negative size', { manifest: (m) => (m.layers[1].size = -5) }, /positive integer/);
  await bad('float size', { manifest: (m) => (m.layers[1].size = 1.5) }, /positive integer/);
  // The shell fail-open case found in review: a lost size field must not shift the layer count into size.
  await bad('missing size', { manifest: (m) => delete m.layers[2].size }, /positive integer/);
  await bad('size as count string', { manifest: (m) => (m.layers[2].size = '28') }, /positive integer/);
  await bad('duplicate layer', { manifest: (m) => (m.layers[2].digest = m.layers[0].digest) }, /duplicate layer/);
  await bad('layer equals config', { manifest: (m) => (m.layers[0].digest = m.config.digest) }, /duplicate layer/);
  await bad('bad layer digest', { manifest: (m) => (m.layers[0].digest = 'sha256:XYZ') }, /invalid digest/);
  await bad('unknown layer type', { manifest: (m) => (m.layers[0].mediaType = 'application/x-foreign') }, /media type/);
  await bad('config arm64', { config: (c) => (c.architecture = 'arm64') }, /not linux\/amd64/);
  await bad('diff_ids count', { config: (c) => c.rootfs.diff_ids.pop() }, /rootfs/);
  await bad('config bytes tampered', { store: (s, b) => s.set(`blobs/${sha(b.cfgBytes)}`, enc('{"os":"linux"}')) }, /config bytes/);
  await bad('not JSON', { store: (s, b) => s.set(`manifests/${sha(b.mBytes)}`, b.mBytes.slice(0, 10)) }, /size differs|bytes do not match/);
  await bad('bad pin repo', { pin: (p) => (p.repo = 'Repo With Spaces') }, /pin.repo/);
  await bad('pull not boolean', { pin: (p) => (p.pull = 'yes') }, /pin.pull/);
});

test('totals: cap and unique configs', async () => {
  const a = await ok();
  assert.equal(verifyTotals({ maxCompressedTotal: 6000 }, [a]), 6000);
  assert.throws(() => verifyTotals({ maxCompressedTotal: 5999 }, [a]), /exceeds/);
  assert.throws(() => verifyTotals({ maxCompressedTotal: 99999 }, [a, a]), /share a config/);
  assert.throws(() => verifyTotals({ maxCompressedTotal: '6000' }, [a]), /positive integer/);
});
