// Read-only. No application import, network client, WSL, Docker or launch mode.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const GiB = 2 ** 30;
const pins = '2292b9000975deef99cb18f94c4186a29df371c422a9cb4b88dcad31b292c7a7';
const chain = 'b03fd42c604057f19b23d51d470397fde0742d630cb40b846322ecd44db6c762';
const hash = (data) => createHash('sha256').update(data).digest('hex');
const folders = ['tests/wai/stage-b', 'supabase/migrations', 'supabase/functions/werkstatt-ai'];

function requireCheck(ok) {
  if (!ok) throw Error('unverified input');
}

function git(...args) {
  return execFileSync('git', ['--no-replace-objects', '--no-optional-locks', ...args], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
      GIT_ALLOW_PROTOCOL: '',
      GIT_NO_LAZY_FETCH: '1',
      GIT_TERMINAL_PROMPT: '0',
    },
  });
}

export function inspect([head, ...raw]) {
  requireCheck(typeof head === 'string' && /^[a-f0-9]{40}$/.test(head) && raw.length === 3);
  const [threads, available, free] = raw.map((s) => {
    requireCheck(typeof s === 'string' && /^[1-9][0-9]*$/.test(s) && Number.isSafeInteger(Number(s)));
    return Number(s);
  });
  requireCheck(!git('rev-parse', '--show-prefix').trim() && git('rev-parse', 'HEAD').trim() === head);
  const paths = ['index.html', 'sw.js', 'supabase/config.toml', 'docs/werkstatt-ai-remote-lab.md', ...folders];
  const blobs = new Map();
  for (const entry of git('ls-tree', '-r', '-z', head, '--', ...paths).split('\0').filter(Boolean)) {
    const [meta, file] = entry.split('\t');
    const parts = file.split('/');
    requireCheck(parts.every((_, i) => !lstatSync(parts.slice(0, i + 1).join('/')).isSymbolicLink()));
    const data = readFileSync(file);
    const id = createHash('sha1').update('blob ' + data.length + '\0').update(data).digest('hex');
    requireCheck(meta === '100644 blob ' + id);
    blobs.set(file, hash(data));
  }
  for (const folder of folders) {
    for (const name of readdirSync(folder)) requireCheck(blobs.has(folder + '/' + name));
  }
  const sql = [...blobs.keys()].filter((p) => p.startsWith('supabase/migrations/') && p.endsWith('.sql')).sort();
  const manifest = sql.map((p) => blobs.get(p) + '  ' + p + '\n').join('');
  requireCheck(sql.length === 36 && hash(manifest) === chain);
  requireCheck(blobs.get('tests/wai/stage-b/images.json') === pins);
  requireCheck(blobs.has('tests/wai/stage-b/remote-lab.mjs') && git('rev-parse', 'HEAD').trim() === head);
  // Snapshot thresholds are necessary for the proposed fixed-size VM, never sufficient.
  return {
    status: 'HOLD',
    head,
    pins,
    chain,
    belowThreeThreads: threads < 3,
    belowGuestRam: available < 10 * GiB,
    belowDiskFloor: free < 34 * GiB,
    verifiedIsolation: false,
    externalWatchdogVerified: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(inspect(process.argv.slice(2))));
    process.exitCode = 78;
  } catch {
    console.error('REFUSED');
    process.exitCode = 1;
  }
}
