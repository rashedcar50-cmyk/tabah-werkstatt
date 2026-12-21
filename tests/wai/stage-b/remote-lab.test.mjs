import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { inspect } from './remote-lab.mjs';

const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const ample = [head, '4', '17179869184', '68719476736'];

test('an adequate snapshot still cannot enable a run', () => {
  const result = inspect(ample);
  assert.equal(result.status, 'HOLD');
  assert.equal(result.belowGuestRam || result.belowDiskFloor || result.belowThreeThreads, false);
  assert.equal(result.verifiedIsolation || result.externalWatchdogVerified, false);
});

test('each capacity shortfall is visible even one byte below the floor', () => {
  const result = inspect([head, '2', '10737418239', '36507222015']);
  assert.ok(result.belowGuestRam && result.belowDiskFloor && result.belowThreeThreads);
  assert.equal(result.status, 'HOLD');
});

test('reject a different SHA, extra modes, malformed and absent measurements', () => {
  for (
    const args of [
      ['0'.repeat(40), ...ample.slice(1)],
      ['HEAD', ...ample.slice(1)],
      [...ample, '--start'],
      ample.slice(0, 3),
      ...['', '0', '-1', 'Infinity', '1e10', '4.8', '9007199254740992'].map((n) => [head, '4', n, ample[3]]),
    ]
  ) assert.throws(() => inspect(args), /unverified input/);
});
