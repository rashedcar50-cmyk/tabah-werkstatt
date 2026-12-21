// Configuration regressions for the review findings that need systemd/containers to run (checked statically here).
// Behavioral regressions live in limits.behavior.sh (root, loop filesystems) and pwa.behavior.cjs (Chromium, real SW).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const here = new URL('.', import.meta.url).pathname;
const read = (f) => readFileSync(here + f, 'utf8');

test('slice is flat, identities are separate, images live in a root-owned location', () => {
  const out = execFileSync('bash', [here + 'limits.sh', 'names'], { env: { WAI_ID: '50727054818', PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(out.trim(), 'slice=wai50727054818.slice cgroup=/sys/fs/cgroup/wai50727054818.slice users=wai50727054818t wai50727054818e wai50727054818w run=/run/wai-50727054818 img=/var/lib/wai-staging-50727054818');
  const l = read('limits.sh');
  assert.match(l, /systemctl show -p ControlGroup --value "\$SLICE"\) == "\/\$SLICE"/);
  assert.match(l, /containers: \[\$got\] expected \[\$want\]/);
  assert.match(l, /expected \$n shims/);
});

test('caps fixture maps actors to their own tenant; lifecycle requires a provably blocked, killed worker', () => {
  const s = read('suite.mjs');
  assert.doesNotMatch(s, /with ordinality|killed before reservation|worker finished before the kill/);
  assert.match(s, /unnest\(\$\{actors\}::uuid\[\], \$\{companies\}::text\[\]\)/);
  assert.match(s, /wait_event = 'advisory'/);
  assert.match(s, /existsSync\(`\$\{SIGNALS\}\/\$\{name\}`\)/);
  const r = read('run.sh');
  assert.match(r, /find -P "\$U" -maxdepth 1 -name "\$1" -type f/);
  assert.doesNotMatch(r, /sudo touch/);
  assert.match(r, /restart-edge\n\s+root bash "\$SH\/limits\.sh" cgroups/);
});

test('TLS material: public CA 0644 and private keys 0600 even under umask 077 (behavioral)', { skip: process.getuid() !== 0 && !process.env.WAI_TLS_TEST }, () => {
  const d = mkdtempSync(`${tmpdir()}/wai-tls-`);
  try {
    execFileSync('bash', ['-c', `umask 077; bash ${here}tls-material.sh ${d}`]);
    assert.equal((statSync(`${d}/ca.crt`).mode & 0o777).toString(8), '644');
    assert.equal((statSync(`${d}/ca.key`).mode & 0o777).toString(8), '600');
    assert.equal((statSync(`${d}/server.key`).mode & 0o777).toString(8), '600');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test('host services are sandboxed per identity with an enforced mount allowlist', () => {
  const st = read('stack.sh');
  for (const re of [/-p User="\$u"/, /-p SupplementaryGroups= /, /-p NoNewPrivileges=yes/, /-p CapabilityBoundingSet=\n?/,
    /-p ProtectSystem=strict/, /-p ProtectHome=yes/, /-p PrivateTmp=yes/, /InaccessiblePaths=.*\$RUN\/secrets.*\$RUN\/docker\.sock.*\$MNT\/db/,
    /-p "ReadWritePaths=\$SCR\/\$r"/, /NetworkNamespacePath=/, /readable_as_service "wai-\$ID-gotrue" \/etc\/wai-ca\.crt yes/,
    /readable_as_service "\$DB" \/etc\/wai-tls\/server\.key no 65534 65534/, /can write the checkout copy/]) {
    assert.match(st, re);
  }
  assert.doesNotMatch(st, /--init-groups|nsenter --net=.*setpriv/);
  assert.match(st, /sslmode=require/); // Storage limitation stays explicit
  const lock = JSON.parse(read('tools/package-lock.json'));
  for (const [k, v] of Object.entries(lock.packages).filter(([k]) => k)) {
    assert.match(v.integrity, /^sha512-/, k);
    assert.ok(!v.hasInstallScript, k);
  }
  assert.match(read('run.sh'), /npm ci --prefix "\$DATA\/tools" --ignore-scripts/);
  assert.match(read('run.sh'), /--lock="\$SCR\/e\/edge\.lock" --frozen/);
});

test('PWA test uses separate origins, context-level traffic, SW control, visible controls and redacted output', () => {
  const p = read('pwa.cjs');
  for (const re of [/ctx\.on\('request'/, /navigator\.serviceWorker\.controller/, /service worker cache positive control empty/,
    /clickVisible\(page, '\.side-logout', '#menu'\)/, /#moreBtn/, /AI view still attached after the workshop switch/,
    /lastCompanyId = 'wai-a'/, /WP\.hook\('afterRender'/, /CORS from app to API origin failed/, /\[url\]/]) {
    assert.match(p, re);
  }
  assert.doesNotMatch(read('kong.yml'), /name: app/);
});
