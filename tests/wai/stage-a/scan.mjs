import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Keep the original added-line rules, including JWTs. Never print a match.
const pattern = /-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|xox[abpr]-|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./;
export function check(diff) {
  let hunk = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) hunk = false;
    if (line.startsWith('@@ ')) hunk = true;
    if (hunk && line.startsWith('+') && pattern.test(line)) throw Error('Possible secret in added line');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const refs = process.argv.slice(2);
  if (refs.length !== 2 || refs.some((s) => !/^[0-9a-f]{40}$/.test(s))) throw Error('Two exact commit IDs required');
  const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--text', '-U0', ...refs.map(s => s + '^{commit}'), '--'];
  check(execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 << 20 }));
  console.log('Stage A diff scan clean', ...refs);
}
