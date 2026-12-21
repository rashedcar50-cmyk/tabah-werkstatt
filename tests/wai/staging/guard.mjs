// Trigger guard for the WAI staging harness (P1-8). Fails closed on any mismatch or missing evidence.
// Pure check: evaluate(input) -> list of failures. CLI reads the event file and the live GitHub API
// (token from GITHUB_TOKEN env, sent as a header, never printed) and exits 1 on any failure.
import { readFileSync } from 'node:fs';

export const EXPECT = Object.freeze({
  repo: 'rashedcar50-cmyk/tabah-werkstatt',
  owner: 'rashedcar50-cmyk',
  pr: 199,
  branch: 'codex/werkstatt-ai-p0-p1',
  baseRef: 'main',
  workflow: '.github/workflows/wai-staging.yml',
});
const SHA = /^[0-9a-f]{40}$/;

export function evaluate({ event, live, runs, runId, runAttempt, expect = EXPECT }) {
  const f = [];
  const need = (cond, msg) => {
    if (!cond) f.push(msg);
  };
  const pr = event?.pull_request;
  const head = pr?.head?.sha;
  need(event?.action === 'labeled', 'event is not labeled');
  need(typeof head === 'string' && SHA.test(head), 'head sha missing');
  need(event?.label?.name === `wai-staging-${head}`, 'label is not wai-staging-<exact head sha>');
  need(event?.sender?.login === expect.owner, 'label not applied by the repository owner');
  need(pr?.user?.login === expect.owner, 'PR author is not the repository owner');
  need(pr?.number === expect.pr && event?.number === expect.pr, 'not PR #199');
  need(pr?.head?.ref === expect.branch, 'wrong head branch');
  need(pr?.head?.repo?.full_name === expect.repo, 'head is not from this repository');
  need(pr?.base?.ref === expect.baseRef && SHA.test(pr?.base?.sha ?? ''), 'wrong base');
  need(event?.repository?.full_name === expect.repo, 'wrong repository');
  need(event?.repository?.private === false && event?.repository?.visibility === 'public', 'event repository not public');
  need(runAttempt === '1', 'not the first run attempt');
  // Live state, read after the event: the PR must still point at the labelled head and base.
  need(live?.repo?.full_name === expect.repo && live.repo.private === false && live.repo.visibility === 'public', 'live repository not public');
  need(live?.pr?.number === expect.pr && live.pr.state === 'open', 'live PR not open #199');
  need(live?.pr?.head?.sha === head, 'live head moved since the label');
  need(live?.pr?.base?.sha === pr?.base?.sha, 'live base moved since the label');
  need(live?.pr?.head?.ref === expect.branch && live?.pr?.head?.repo?.full_name === expect.repo, 'live head branch changed');
  need(Array.isArray(live?.pr?.labels) && live.pr.labels.some((l) => l?.name === `wai-staging-${head}`), 'label no longer on PR');
  // Once per SHA, independent of id order: every listed run must be a well-formed run of this workflow for this
  // head. The current run must be listed as in_progress, attempt 1. Any OTHER run that has executed (in_progress,
  // or completed with any conclusion except skipped) blocks. Runs that never started (queued/pending/waiting/
  // requested) do not block this run; they are rejected by their own guard once this run is listed. Unknown
  // states fail closed.
  need(Array.isArray(runs?.workflow_runs) && Number.isSafeInteger(runs?.total_count), 'run list missing');
  if (Array.isArray(runs?.workflow_runs)) {
    need(runs.total_count === runs.workflow_runs.length && runs.total_count <= 100, 'run list incomplete');
    const NOT_STARTED = new Set(['queued', 'pending', 'waiting', 'requested']);
    let current = 0;
    for (const r of runs.workflow_runs) {
      const tag = `run ${r?.id}`;
      need(Number.isSafeInteger(r?.id) && r.id > 0, `${tag}: invalid id`);
      need(r?.head_sha === head, `${tag}: different head`);
      need(r?.path === expect.workflow || r?.path?.startsWith(`${expect.workflow}@`), `${tag}: other workflow`);
      need(r?.event === 'pull_request', `${tag}: event ${r?.event}`);
      if (r?.id === runId) {
        current++;
        need(r.status === 'in_progress' && r.run_attempt === 1, `${tag}: current run not in_progress attempt 1`);
        continue;
      }
      if (r?.status === 'completed' && r?.conclusion === 'skipped') continue;
      if (NOT_STARTED.has(r?.status)) continue;
      f.push(`${tag} for this head already executed or unknown (${r?.status}/${r?.conclusion}): once per SHA`);
    }
    need(current === 1, 'current run not listed exactly once');
  }
  return f;
}

async function api(path) {
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status !== 200) throw new Error(`GitHub API ${path.split('?')[0]} HTTP ${res.status}`);
  return res.json();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    if (!process.env.GITHUB_TOKEN) throw new Error('no token');
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const head = event?.pull_request?.head?.sha ?? '';
    if (!SHA.test(head)) throw new Error('head sha missing');
    const [repo, pr, runs] = await Promise.all([
      api(`repos/${EXPECT.repo}`),
      api(`repos/${EXPECT.repo}/pulls/${EXPECT.pr}`),
      api(`repos/${EXPECT.repo}/actions/workflows/wai-staging.yml/runs?head_sha=${head}&per_page=100`),
    ]);
    const failures = evaluate({
      event, live: { repo, pr }, runs, runId: Number(process.env.GITHUB_RUN_ID), runAttempt: process.env.GITHUB_RUN_ATTEMPT,
    });
    if (failures.length) {
      for (const x of failures) console.error(`GUARD: ${x}`);
      process.exit(1);
    }
    console.log(`guard ok: PR #${EXPECT.pr} head ${head} base ${pr.base.sha} public, first and only run ${process.env.GITHUB_RUN_ID}`);
  } catch (e) {
    console.error(`GUARD FAILED: ${e.message}`);
    process.exit(1);
  }
}
