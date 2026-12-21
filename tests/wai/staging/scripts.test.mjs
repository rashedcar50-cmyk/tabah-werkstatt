// Regression checks for the P1-8/P1-9 review findings that can be verified without root or containers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const here = new URL('.', import.meta.url).pathname;
const read = (f) => readFileSync(here + f, 'utf8');

test('F1 slice name is flat (no dash nesting) and the cgroup path matches', () => {
  const out = execFileSync('bash', [here + 'limits.sh', 'names'], { env: { WAI_ID: '50727054818', PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(out.trim(), 'slice=wai50727054818.slice cgroup=/sys/fs/cgroup/wai50727054818.slice user=wai50727054818 run=/run/wai-50727054818');
  const limits = read('limits.sh');
  assert.match(limits, /systemctl show -p ControlGroup --value "\$SLICE"\) == "\/\$SLICE"/);
  assert.match(limits, /cgroups\(\) \{[\s\S]*containerd-shim[\s\S]*in_slice/);
  assert.doesNotMatch(read('stack.sh') + read('run.sh'), /wai-\$ID\.slice|wai-\$ID-(edge|static|dockerd|containerd)/);
});

test('F2 caps fixture maps each actor to its own tenant and rejects unexpected outcomes', () => {
  const s = read('suite.mjs');
  assert.doesNotMatch(s, /with ordinality/);
  assert.match(s, /unnest\(\$\{actors\}::uuid\[\], \$\{companies\}::text\[\]\)/);
  assert.match(s, /actor\/tenant fixture mapping/);
  assert.match(s, /unexpected outcomes/);
});

test('F3 lifecycle cannot pass without a committed, blocked, killed reservation', () => {
  const s = read('suite.mjs');
  assert.doesNotMatch(s, /killed before reservation|worker finished before the kill/);
  assert.match(s, /wait_event = 'advisory'/);
  assert.match(s, /row\?\.state === 'reserved' && row\.actual === null/);
  assert.match(s, /replay after restart not denied/);
  assert.match(read('fixtures.sql'), /pg_advisory_xact_lock\(424242\)/);
  assert.match(read('run.sh'), /still alive after SIGKILL/);
});

test('F5 teardown only removes owned resources and never deletes below a mount', () => {
  const l = read('limits.sh');
  assert.match(l, /owned\(\) \{/);
  assert.match(l, /findmnt -rno TARGET/);
  assert.match(l, /losetup -nO BACK-FILE/);
  assert.match(l, /rm -rf --one-file-system/);
  assert.match(l, /mkdir -m 0755 -- "\$1" \|\| die/);
});

test('F6 tools are integrity-locked without lifecycle scripts; host processes drop privileges', () => {
  const lock = JSON.parse(read('tools/package-lock.json'));
  const pkgs = Object.entries(lock.packages).filter(([k]) => k);
  assert.deepEqual(pkgs.map(([k, v]) => `${k}@${v.version}`).sort(),
    ['node_modules/@deno/linux-x64-glibc@2.9.9', 'node_modules/playwright-core@1.66.1', 'node_modules/postgres@3.4.7']);
  for (const [k, v] of pkgs) {
    assert.match(v.integrity, /^sha512-/, k);
    assert.ok(!v.hasInstallScript, `${k} has install scripts`);
  }
  assert.match(JSON.stringify(JSON.parse(read('tools/edge.lock'))), /postgres@3\.4\.7/);
  const run = read('run.sh'), stack = read('stack.sh');
  assert.match(run, /npm ci --prefix "\$DATA\/tools" --ignore-scripts/);
  assert.match(run, /--lock="\$SCR\/edge\.lock" --frozen/);
  assert.doesNotMatch(stack + run, /--init-groups|npm install /);
  assert.match(stack, /--clear-groups --no-new-privs --inh-caps=-all --bounding-set=-all/);
  assert.match(stack, /sslmode=verify-full&sslrootcert=\/etc\/wai-ca\.crt/);
});

test('F7 PWA test asserts config, gateway-only traffic, tenant switch, logout and no persisted AI text', () => {
  const p = read('pwa.cjs');
  for (const re of [/served Supabase config is not the local gateway/, /u\.origin !== GW/, /AI page survived the workshop switch/,
    /AI page survived logout/, /AI text persisted/, /serviceWorkers: 'allow'/, /browser pid .* in another network namespace/]) {
    assert.match(p, re);
  }
});
