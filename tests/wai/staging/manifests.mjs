// Strict, bounded verification of pinned official images before any pull (P1-8 staging harness).
// Every value comes from typed JSON; any missing, ambiguous or out-of-range field throws. No shell parsing.
// CLI: node manifests.mjs <pins.json> <out.json>   (anonymous Docker Hub token kept in memory only)
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const DIGEST = /^sha256:[0-9a-f]{64}$/;
const INDEX_TYPES = new Set([
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
]);
const MANIFEST_TYPES = new Set([
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
]);
const CONFIG_TYPES = new Set([
  'application/vnd.oci.image.config.v1+json',
  'application/vnd.docker.container.image.v1+json',
]);
const LAYER_TYPES = new Set([
  'application/vnd.oci.image.layer.v1.tar+gzip',
  'application/vnd.oci.image.layer.v1.tar+zstd',
  'application/vnd.docker.image.rootfs.diff.tar.gzip',
  // Uncompressed tar layers (postgrest/postgrest ships one).
  'application/vnd.oci.image.layer.v1.tar',
  'application/vnd.docker.image.rootfs.diff.tar',
]);
export const LIMITS = { manifest: 1 << 20, config: 256 << 10 };

class VerifyError extends Error {}
const fail = (msg) => {
  throw new VerifyError(msg);
};
const sha = (bytes) => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const posInt = (v, what, max = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isSafeInteger(v) || v <= 0 || v > max) fail(`${what}: not a positive integer within ${max}`);
  return v;
};
const digest = (v, what) => {
  if (typeof v !== 'string' || !DIGEST.test(v)) fail(`${what}: invalid digest`);
  return v;
};
function json(bytes, what) {
  let value;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    fail(`${what}: not valid UTF-8 JSON`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${what}: not an object`);
  return value;
}

export function checkPin(pin) {
  if (!pin || typeof pin !== 'object') fail('pin: not an object');
  for (const k of ['name', 'repo', 'tag']) {
    if (typeof pin[k] !== 'string' || !/^[a-z0-9][a-z0-9._/-]{0,127}$/.test(pin[k])) fail(`pin.${k}: invalid`);
  }
  digest(pin.index, 'pin.index');
  digest(pin.amd64, 'pin.amd64');
  digest(pin.config, 'pin.config');
  posInt(pin.compressed, 'pin.compressed');
  posInt(pin.layers, 'pin.layers', 200);
  if (typeof pin.pull !== 'boolean') fail('pin.pull: not boolean');
  return pin;
}

// get(path, accept, limit) -> { status, type, body: Uint8Array }  (path relative to /v2/<repo>/)
export async function verifyImage(pin, get) {
  checkPin(pin);
  const index = await get(`manifests/${pin.index}`, [...INDEX_TYPES].join(','), LIMITS.manifest);
  if (index.status !== 200) fail(`${pin.name}: index HTTP ${index.status}`);
  if (sha(index.body) !== pin.index) fail(`${pin.name}: index bytes do not match pinned digest`);
  const ix = json(index.body, `${pin.name} index`);
  if (ix.schemaVersion !== 2) fail(`${pin.name}: index schemaVersion`);
  if (!INDEX_TYPES.has(ix.mediaType ?? index.type)) fail(`${pin.name}: index media type`);
  if (!Array.isArray(ix.manifests) || ix.manifests.length < 1 || ix.manifests.length > 64) fail(`${pin.name}: index entries`);
  const amd = ix.manifests.filter((m) => m?.platform?.os === 'linux' && m?.platform?.architecture === 'amd64');
  if (amd.length !== 1) fail(`${pin.name}: expected exactly one linux/amd64 entry, found ${amd.length}`);
  const entry = amd[0];
  if (entry.platform.variant !== undefined) fail(`${pin.name}: unexpected amd64 variant`);
  if (digest(entry.digest, `${pin.name} amd64 entry`) !== pin.amd64) fail(`${pin.name}: amd64 entry differs from pin`);
  if (!MANIFEST_TYPES.has(entry.mediaType)) fail(`${pin.name}: amd64 entry media type`);
  const entrySize = posInt(entry.size, `${pin.name} amd64 entry size`, LIMITS.manifest);
  const digests = new Set(ix.manifests.map((m) => m?.digest));
  if (digests.size !== ix.manifests.length) fail(`${pin.name}: duplicate digests in index`);

  const child = await get(`manifests/${pin.amd64}`, [...MANIFEST_TYPES].join(','), LIMITS.manifest);
  if (child.status !== 200) fail(`${pin.name}: manifest HTTP ${child.status}`);
  if (child.body.length !== entrySize) fail(`${pin.name}: manifest size differs from index entry`);
  if (sha(child.body) !== pin.amd64) fail(`${pin.name}: manifest bytes do not match pinned digest`);
  const mf = json(child.body, `${pin.name} manifest`);
  if (mf.schemaVersion !== 2 || !MANIFEST_TYPES.has(mf.mediaType ?? entry.mediaType)) fail(`${pin.name}: manifest type`);
  const cfg = mf.config;
  if (!cfg || !CONFIG_TYPES.has(cfg.mediaType)) fail(`${pin.name}: config media type`);
  const cfgDigest = digest(cfg.digest, `${pin.name} config`);
  if (cfgDigest !== pin.config) fail(`${pin.name}: config digest differs from pin`);
  const cfgSize = posInt(cfg.size, `${pin.name} config size`, LIMITS.config);
  if (!Array.isArray(mf.layers) || mf.layers.length !== pin.layers) fail(`${pin.name}: layer count differs from pin`);
  const seen = new Set([cfgDigest]);
  let total = 0;
  for (const [i, layer] of mf.layers.entries()) {
    if (!layer || !LAYER_TYPES.has(layer.mediaType)) fail(`${pin.name}: layer ${i} media type`);
    const d = digest(layer.digest, `${pin.name} layer ${i}`);
    if (seen.has(d)) fail(`${pin.name}: duplicate layer/config digest ${i}`);
    seen.add(d);
    total += posInt(layer.size, `${pin.name} layer ${i} size`);
    if (!Number.isSafeInteger(total)) fail(`${pin.name}: size overflow`);
  }
  if (total !== pin.compressed) fail(`${pin.name}: compressed total ${total} differs from pin ${pin.compressed}`);

  const blob = await get(`blobs/${cfgDigest}`, [...CONFIG_TYPES].join(','), LIMITS.config);
  if (blob.status !== 200) fail(`${pin.name}: config HTTP ${blob.status}`);
  if (blob.body.length !== cfgSize || sha(blob.body) !== cfgDigest) fail(`${pin.name}: config bytes do not match`);
  const c = json(blob.body, `${pin.name} config`);
  if (c.os !== 'linux' || c.architecture !== 'amd64') fail(`${pin.name}: config is not linux/amd64`);
  if (c.rootfs?.type !== 'layers' || !Array.isArray(c.rootfs.diff_ids) || c.rootfs.diff_ids.length !== pin.layers) {
    fail(`${pin.name}: config rootfs does not match layers`);
  }
  c.rootfs.diff_ids.forEach((d, i) => digest(d, `${pin.name} diff_id ${i}`));
  const run = c.config ?? {};
  return {
    name: pin.name, repo: pin.repo, tag: pin.tag, pull: pin.pull, index: pin.index, amd64: pin.amd64,
    config: cfgDigest, compressed: total, layers: pin.layers,
    user: typeof run.User === 'string' ? run.User : '',
    entrypoint: Array.isArray(run.Entrypoint) ? run.Entrypoint : [],
    cmd: Array.isArray(run.Cmd) ? run.Cmd : [],
    exposed: run.ExposedPorts && typeof run.ExposedPorts === 'object' ? Object.keys(run.ExposedPorts) : [],
  };
}

export function verifyTotals(pins, results) {
  const sum = results.filter((r) => r.pull).reduce((a, r) => a + r.compressed, 0);
  posInt(pins.maxCompressedTotal, 'maxCompressedTotal');
  if (sum > pins.maxCompressedTotal) fail(`compressed total ${sum} exceeds ${pins.maxCompressedTotal}`);
  if (new Set(results.map((r) => r.config)).size !== results.length) fail('two pins share a config digest');
  return sum;
}

// Network access: anonymous Docker Hub pull token, held in memory, never in argv or output.
async function bounded(res, limit) {
  const declared = Number(res.headers.get('content-length') ?? NaN);
  if (Number.isFinite(declared) && declared > limit) fail(`response larger than ${limit}`);
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      fail(`response larger than ${limit}`);
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) out.set(p, o), (o += p.length);
  return out;
}
export function hubGetter(repo) {
  let token;
  return async (path, accept, limit) => {
    if (!token) {
      const t = await fetch(
        `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`,
        { signal: AbortSignal.timeout(20000) },
      );
      if (t.status !== 200) fail(`token HTTP ${t.status}`);
      token = json(await bounded(t, 64 << 10), 'token').token;
      if (typeof token !== 'string' || token.length < 20) fail('token missing');
    }
    const res = await fetch(`https://registry-1.docker.io/v2/${repo}/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: accept },
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });
    if (new URL(res.url).protocol !== 'https:') fail('non-HTTPS redirect');
    return { status: res.status, type: (res.headers.get('content-type') ?? '').split(';')[0], body: await bounded(res, limit) };
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [pinsPath, outPath] = process.argv.slice(2);
  try {
    const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
    if (!Array.isArray(pins.images) || pins.images.length < 1) fail('pins.images');
    const results = [];
    for (const pin of pins.images) {
      const r = await verifyImage(pin, hubGetter(pin.repo));
      console.log(`verified ${r.name} ${r.repo}:${r.tag} index=${r.index} amd64=${r.amd64} config=${r.config} compressed=${r.compressed} layers=${r.layers} pull=${r.pull}`);
      results.push(r);
    }
    console.log(`compressed total (pulled images) ${verifyTotals(pins, results)}`);
    writeFileSync(outPath, JSON.stringify(results, null, 1));
  } catch (e) {
    console.error(`MANIFEST VERIFY FAILED: ${e instanceof VerifyError ? e.message : 'unexpected error'}`);
    process.exit(1);
  }
}
