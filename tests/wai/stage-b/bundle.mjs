// Offline OCI reader contract. The reader supplies raw chunks from an immutable local bundle.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { requireGate as check } from './control.mjs';

export const pins = Object.freeze(
  JSON.parse(readFileSync(new URL('./images.json', import.meta.url))).map(Object.freeze),
);
const limit = 2 ** 31;
const digest = (value) => 'sha256:' + createHash('sha256').update(value).digest('hex');
export function migrations() {
  const dir = new URL('../../../supabase/migrations/', import.meta.url);
  const files = readdirSync(dir).filter((x) => x.endsWith('.sql')).sort();
  check(
    files.length === 48 && files[24] === '0025_saved_logins.sql' &&
      files[25] === '0026_werkstatt_ai_mock.sql' && files[26] === '0027_werkstatt_ai_rpc.sql' &&
      files[27] === '0028_werkstatt_ai_identity.sql' && files[28] === '0029_werkstatt_ai_limits.sql' &&
      files[29] === '0030_werkstatt_ai_invariants.sql' && files[30] === '0031_werkstatt_ai_report.sql' &&
      files[31] === '0032_werkstatt_ai_web.sql' && files[32] === '0033_repair_diagnoses.sql' &&
      files[33] === '0034_werkstatt_ai_voice.sql' && files[34] === '0035_maxi_log.sql' && files[35] === '0036_maxi_package.sql' &&
      files[36] === '0037_maxi_guard.sql' && files[37] === '0038_maxi_schedule.sql' && files[38] === '0039_workshop_docs.sql' && files[39] === '0040_account_prefs.sql' && files[40] === '0041_ocr_fair_use.sql' && files[41] === '0042_docs_versions.sql' && files[42] === '0043_calls_proof.sql' && files[43] === '0044_own_chats.sql' && files[44] === '0045_ocr_lock.sql' && files[45] === '0046_review_a3.sql' && files[46] === '0047_ocr_workshop.sql' && files[47] === '0048_review_a4.sql' &&
      files.every((f, i) => f.startsWith(String(i + 1).padStart(4, '0') + '_')),
    'migration sequence',
  );
  return files.map((name) => ({ name, hash: digest(readFileSync(new URL(name, dir))) }));
}
export async function verifyImage(pin, read) {
  async function blob(hash, size, metadata = true) {
    check(
      /^sha256:[a-f0-9]{64}$/.test(hash) && (size === undefined ||
        (Number.isSafeInteger(size) && size > 0 && size <= limit)),
      'descriptor',
    );
    const chunks = [], sha = createHash('sha256');
    let bytes = 0;
    for await (const chunk of read(pin.repo, hash)) {
      check(chunk instanceof Uint8Array && chunk.length > 0, 'chunk');
      bytes += chunk.length;
      check(bytes <= (size ?? 1048576) && (!metadata || bytes <= 1048576), 'size');
      sha.update(chunk);
      if (metadata) chunks.push(Buffer.from(chunk));
    }
    check(bytes > 0 && (size === undefined || size === bytes) && 'sha256:' + sha.digest('hex') === hash, 'digest');
    if (metadata) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  const index = await blob(pin.index);
  const children = index.manifests.filter((m) =>
    m.platform?.architecture === 'amd64' && m.platform.os === 'linux'
  );
  check(
    index.schemaVersion === 2 && children.length === 1 && children[0].digest === pin.amd64 &&
      Number.isSafeInteger(children[0].size),
    'platform',
  );
  const manifest = await blob(pin.amd64, children[0].size);
  check(
    manifest.schemaVersion === 2 && manifest.config.digest === pin.config &&
      Number.isSafeInteger(manifest.config.size) && manifest.layers.length === pin.layers,
    'manifest',
  );
  const config = await blob(pin.config, manifest.config.size);
  check(
    config.os === 'linux' && config.architecture === 'amd64' &&
      config.rootfs.diff_ids.length === pin.layers,
    'config',
  );
  let total = 0;
  for (const layer of manifest.layers) {
    check(
      Number.isSafeInteger(layer.size) && layer.size > 0 && !layer.urls &&
        (total += layer.size) <= pin.compressed && total <= limit,
      'layer',
    );
    await blob(layer.digest, layer.size, false);
  }
  check(total === pin.compressed, 'compressed size');
}
export async function verifyBundle(read) {
  check(pins.length === 6 && pins.reduce((n, p) => n + p.compressed, 0) <= limit, 'bundle');
  for (const pin of pins) await verifyImage(pin, read);
}
