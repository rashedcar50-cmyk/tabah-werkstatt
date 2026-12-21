// Synthetic trigger events for guard.mjs. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, EXPECT } from './guard.mjs';

const HEAD = 'a'.repeat(40), BASE = 'b'.repeat(40);
function input(mut) {
  const pr = {
    number: 199, state: 'open', user: { login: EXPECT.owner },
    head: { sha: HEAD, ref: EXPECT.branch, repo: { full_name: EXPECT.repo } },
    base: { sha: BASE, ref: 'main' }, labels: [{ name: `wai-staging-${HEAD}` }],
  };
  const x = {
    event: {
      action: 'labeled', number: 199, label: { name: `wai-staging-${HEAD}` }, sender: { login: EXPECT.owner },
      pull_request: structuredClone(pr),
      repository: { full_name: EXPECT.repo, private: false, visibility: 'public' },
    },
    live: { repo: { full_name: EXPECT.repo, private: false, visibility: 'public' }, pr: structuredClone(pr) },
    runs: { total_count: 1, workflow_runs: [{ id: 7, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'in_progress', conclusion: null }] },
    runId: 7, runAttempt: '1',
  };
  mut?.(x);
  return x;
}
const fails = (mut) => evaluate(input(mut));

test('exact owner label on the exact head passes', () => {
  assert.deepEqual(fails(), []);
});

test('runs that never started (queued/pending/waiting), lower or higher id, do not block', () => {
  for (const [id, status] of [[9, 'queued'], [5, 'pending'], [11, 'waiting']]) {
    assert.deepEqual(fails((x) => {
      x.runs.workflow_runs.push({ id, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status, conclusion: null });
      x.runs.total_count = 2;
    }), [], `${id} ${status}`);
  }
});

test('a later duplicate (queued behind the concurrency group) does not fail the first run', () => {
  assert.deepEqual(fails((x) => {
    x.runs.workflow_runs.push({ id: 9, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'queued', conclusion: null });
    x.runs.total_count = 2;
  }), []);
});

test('earlier skipped runs (other labels) do not block', () => {
  assert.deepEqual(fails((x) => {
    x.runs.workflow_runs.push({ id: 3, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'skipped' });
    x.runs.total_count = 2;
  }), []);
});

test('every deviation fails closed', () => {
  const cases = {
    'other action': (x) => (x.event.action = 'synchronize'),
    'label for another sha': (x) => (x.event.label.name = `wai-staging-${'c'.repeat(40)}`),
    'short sha label': (x) => (x.event.label.name = 'wai-staging-aaaaaaa'),
    'generic label': (x) => (x.event.label.name = 'wai-staging'),
    'sender not owner': (x) => (x.event.sender.login = 'someone'),
    'author not owner': (x) => (x.event.pull_request.user.login = 'someone'),
    'other PR': (x) => (x.event.number = 198),
    'other branch': (x) => (x.event.pull_request.head.ref = 'main'),
    'fork head': (x) => (x.event.pull_request.head.repo.full_name = 'evil/tabah-werkstatt'),
    'base not main': (x) => (x.event.pull_request.base.ref = 'dev'),
    'event private': (x) => (x.event.repository.private = true),
    'event visibility missing': (x) => delete x.event.repository.visibility,
    'rerun attempt': (x) => (x.runAttempt = '2'),
    'live private': (x) => (x.live.repo.visibility = 'private'),
    'live closed': (x) => (x.live.pr.state = 'closed'),
    'head moved': (x) => (x.live.pr.head.sha = 'd'.repeat(40)),
    'base moved': (x) => (x.live.pr.base.sha = 'e'.repeat(40)),
    'label removed': (x) => (x.live.pr.labels = []),
    'live missing': (x) => (x.live = undefined),
    'run list missing': (x) => (x.runs = undefined),
    'run list truncated': (x) => (x.runs.total_count = 101),
    'current run absent': (x) => (x.runId = 8),
    'label re-applied after a completed run': (x) => {
      x.runs.workflow_runs.push({ id: 5, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'success' });
      x.runs.total_count = 2;
    },
    'earlier failed run': (x) => {
      x.runs.workflow_runs.push({ id: 5, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'failure' });
      x.runs.total_count = 2;
    },
    'earlier cancelled run': (x) => {
      x.runs.workflow_runs.push({ id: 5, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'cancelled' });
      x.runs.total_count = 2;
    },
    'REVERSED ORDER: higher id already completed': (x) => {
      x.runs.workflow_runs.push({ id: 9, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'success' });
      x.runs.total_count = 2;
    },
    'higher id in progress at the same time': (x) => {
      x.runs.workflow_runs.push({ id: 9, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'in_progress', conclusion: null });
      x.runs.total_count = 2;
    },
    'unknown status': (x) => {
      x.runs.workflow_runs.push({ id: 9, head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'mystery', conclusion: null });
      x.runs.total_count = 2;
    },
    'other entry with another head': (x) => {
      x.runs.workflow_runs.push({ id: 3, head_sha: 'f'.repeat(40), path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'skipped' });
      x.runs.total_count = 2;
    },
    'other entry from another event': (x) => {
      x.runs.workflow_runs.push({ id: 3, head_sha: HEAD, path: EXPECT.workflow, event: 'push', run_attempt: 1, status: 'completed', conclusion: 'skipped' });
      x.runs.total_count = 2;
    },
    'current run listed as queued': (x) => (x.runs.workflow_runs[0].status = 'queued'),
    'current run attempt 2': (x) => (x.runs.workflow_runs[0].run_attempt = 2),
    'current run wrong path': (x) => (x.runs.workflow_runs[0].path = '.github/workflows/tests.yml'),
    'current run listed twice': (x) => {
      x.runs.workflow_runs.push({ ...x.runs.workflow_runs[0] });
      x.runs.total_count = 2;
    },
    'earlier run with malformed id': (x) => {
      x.runs.workflow_runs.push({ id: '5', head_sha: HEAD, path: EXPECT.workflow, event: 'pull_request', run_attempt: 1, status: 'completed', conclusion: 'success' });
      x.runs.total_count = 2;
    },
  };
  for (const [name, mut] of Object.entries(cases)) assert.notDeepEqual(fails(mut), [], name);
});
