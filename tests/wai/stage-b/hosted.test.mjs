// PARTIAL only. No process launcher, daemon, unpack-to-disk or network reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { pins } from './bundle.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const GiB = 2 ** 30;

test('six reviewed index/amd64/config tuples remain pinned together', () => {
  const raw = readFileSync(new URL('./images.json', import.meta.url));
  assert.equal(hash(raw), '2292b9000975deef99cb18f94c4186a29df371c422a9cb4b88dcad31b292c7a7');
  assert.equal(pins.length, 6);
  assert.equal(pins.reduce((n, p) => n + p.layers, 0), 58);
  assert.equal(pins.reduce((n, p) => n + p.compressed, 0), 1459989551);
});

// Small in-memory fixture limits, deliberately unrelated to Docker's layer store.
// Charge each member against the same budget. Never expose decompressed bytes.
function measure(layers) {
  let input = 256, output = 4096;
  assert.ok(layers.length > 0 && layers.length <= 8);
  for (const { bytes, size, digest, diffId } of layers) {
    assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length === size && size <= input, 'input');
    input -= size;
    assert.equal(hash(bytes), digest, 'compressed digest');
    assert.ok(output > 0, 'expanded budget exhausted');
    const raw = gunzipSync(bytes, { maxOutputLength: output });
    assert.equal(hash(raw), diffId, 'expanded digest');
    output -= raw.length;
  }
  return { compressed: 256 - input, expanded: 4096 - output };
}

function fixture(n) {
  const raw = Buffer.alloc(n, 65), bytes = gzipSync(raw);
  return { bytes, size: bytes.length, digest: hash(bytes), diffId: hash(raw) };
}

test('exact boundary, cumulative expansion and highly compressible overflow', () => {
  const half = fixture(2048);
  assert.deepEqual(measure([half, half]), { compressed: half.size * 2, expanded: 4096 });
  assert.throws(() => measure([half, fixture(2049)]), { code: 'ERR_BUFFER_TOO_LARGE' });
  assert.throws(() => measure([fixture(65536)]), { code: 'ERR_BUFFER_TOO_LARGE' });
  assert.throws(() => measure([fixture(4096), half]), /budget exhausted/);
  const bytes = Buffer.concat([half.bytes, half.bytes, half.bytes]);
  assert.throws(() => measure([{ ...half, bytes, size: bytes.length, digest: hash(bytes) }]), {
    code: 'ERR_BUFFER_TOO_LARGE',
  });
});

test('reject size mismatch, cumulative input, truncation and either digest mismatch', () => {
  const f = fixture(100);
  const bytes = f.bytes.subarray(0, -1);
  assert.throws(() => measure([{ ...f, size: 2 }]), /input/);
  assert.throws(() => measure([f, { ...f, bytes: Buffer.alloc(250), size: 250 }]), /input/);
  assert.throws(() => measure([{ ...f, bytes, size: bytes.length, digest: hash(bytes) }]), {
    code: 'Z_BUF_ERROR',
  });
  assert.throws(() => measure([{ ...f, digest: f.diffId }]), /compressed digest/);
  assert.throws(() => measure([{ ...f, diffId: f.digest }]), /expanded digest/);
});

// Conservative disk-backed envelope. Even ample space cannot supply a daemon quota.
function capacity(free) {
  assert.ok(Number.isSafeInteger(free) && free >= 0);
  return free < (20 + 4 + 2 + 8) * GiB ? 'INSUFFICIENT' : 'BLOCKED_UNBOUNDED_DAEMON';
}

test('neither published disk nor historical free space authorizes acquisition', () => {
  assert.equal(capacity(14 * GiB), 'INSUFFICIENT');
  assert.equal(capacity(34 * GiB - 1), 'INSUFFICIENT');
  assert.equal(capacity(34 * GiB), 'BLOCKED_UNBOUNDED_DAEMON');
  assert.equal(capacity(91104202752), 'BLOCKED_UNBOUNDED_DAEMON');
  for (const bad of [undefined, NaN, Infinity, -1, '91104202752']) assert.throws(() => capacity(bad));
});
