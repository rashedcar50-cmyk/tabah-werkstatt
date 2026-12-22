// Pure rehearsal. No API client, environment access, creation, deletion or launch permission.
export function requireGate(ok, category) {
  if (!ok) throw Error(category);
}
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const hour = 3600000;
const up = (n, unit) => Math.ceil(n / unit);
const cents = (micros) => up(micros, 10000);

// Gross integer micro-EUR. Round each resource separately, even across two short runs.
// Reserve a full 12 billable hours for each independent run including teardown uncertainty.
export function exposure(quote, runs) {
  const { server, ipv4, fees, currency, gross, location, type, extras } = quote;
  requireGate(
    currency === 'EUR' && gross === true && location === 'nbg1' && type === 'ccx23' &&
      Array.isArray(extras) && !extras.length && [server, ipv4].every(positive) &&
      Number.isSafeInteger(fees) && fees >= 0 && Math.max(server, ipv4, fees) <= 5000000,
    'quote',
  );
  requireGate(Array.isArray(runs) && runs.length === 2, 'two runs');
  let hours = 0, cost = 0;
  for (const run of runs) {
    requireGate(positive(run.serverMs) && positive(run.ipMs), 'incomplete lifetime');
    const h = up(run.serverMs, hour), ip = up(run.ipMs, hour);
    requireGate(h <= 12 && ip <= 12, 'lease ceiling');
    hours += h;
    cost += cents(h * server) + cents(ip * ipv4) + cents(fees);
  }
  requireGate(hours <= 24 && cost <= 500, 'gross ceiling');
  return { hours, cents: cost };
}

// Independent controller input is an immutable creation receipt and an authenticated
// fresh inventory from a project-scoped reader. An ambiguous lookup never means gone.
export function reconcile(receipt, inventory, now) {
  const { project, server, ip, run, start } = receipt;
  requireGate(
    [project, server, ip, start, now].every(positive) && now >= start &&
      /^[a-f0-9]{32}$/.test(run) && typeof run === 'string',
    'receipt',
  );
  requireGate(
    inventory.project === project && inventory.complete === true &&
      inventory.at <= now && positive(inventory.at) && inventory.at >= start &&
      now - inventory.at <= 15000 && Array.isArray(inventory.resources),
    'scope or freshness',
  );
  const pending = new Set();
  for (const row of inventory.resources) {
    const expected = row.kind === 'server' ? server : row.kind === 'ipv4' ? ip : null;
    requireGate(
      expected && row.id === expected && row.project === project && row.run === run &&
        !pending.has(row.kind) && (row.kind === 'server'
          ? row.type === 'ccx23' && row.location === 'nbg1'
          : row.assigned === server || row.assigned === null),
      'ownership',
    );
    pending.add(row.kind);
  }
  requireGate(
    !(pending.has('server') && inventory.serverAbsent) && !(pending.has('ipv4') && inventory.ipAbsent),
    'contradictory inventory',
  );
  const elapsed = now - start;
  if (!pending.size) {
    requireGate(inventory.serverAbsent === true && inventory.ipAbsent === true, 'absence unconfirmed');
    return { state: 'absent', late: elapsed > 20 * 60000 };
  }
  if (!pending.has('server')) {
    requireGate(inventory.serverAbsent === true && inventory.resources[0].assigned === null, 'IP still attached');
  }
  return {
    state: pending.has('server') ? 'retire-server' : 'retire-ip',
    alarm: elapsed >= 20 * 60000,
    overBudgetWindow: elapsed >= 12 * hour,
  };
}

// Never translate an error into a successful deletion. Retain the receipt for the next poll.
export async function deletionWatch(binding, { inventory, propose, alarm, sleep, now }) {
  const receipt = Object.freeze({ ...binding });
  for (;;) {
    try {
      const snapshot = await bounded('cleanup', inventory, performance.now() + 5000);
      const decision = reconcile(receipt, snapshot, now());
      if (decision.state === 'absent') {
        if (decision.late) alarm('late confirmation');
        return decision;
      }
      if (decision.alarm) alarm('cleanup overdue');
      await bounded('cleanup', (signal) => propose(decision.state, receipt, signal), performance.now() + 5000);
    } catch {
      alarm('unconfirmed inventory or action');
    }
    await sleep(5000);
  }
}

export const phases = Object.freeze({ acquire: 300000, offline: 720000, cleanup: 180000 });
export async function bounded(stage, task, totalDeadline, clock = performance) {
  requireGate(Object.hasOwn(phases, stage), 'phase');
  const deadline = Math.min(totalDeadline, clock.now() + phases[stage]);
  const remaining = deadline - clock.now();
  requireGate(remaining > 0, 'deadline');
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Error('deadline'));
    }, remaining);
  });
  try {
    const value = await Promise.race([timeout, task(controller.signal)]);
    requireGate(clock.now() < deadline, 'deadline');
    return value;
  } finally {
    clearTimeout(timer);
  }
}

// A calculator for a dry run, never an authorization. Each 12h reservation includes
// provisioning, partial hours, deletion retries and any separately billed IP tail.
export function reservation(quote, proof, now) {
  requireGate(
    positive(now) && positive(proof.quotedAt) && proof.quotedAt <= now &&
      now - proof.quotedAt <= 60000 && proof.stock === true && proof.feesComplete === true &&
      positive(proof.project) && proof.project === proof.readerProject &&
      proof.project === proof.controllerProject && proof.isDedicatedEmpty === true &&
      proof.noConcurrentLease === true && proof.externalWatchdog === true &&
      proof.providerCutoff === true && proof.maxGrossCents === 500 &&
      proof.serverAndIpExpiryHours === 12 && proof.allFeesBounded === true,
    'missing billing evidence',
  );
  requireGate(
    typeof proof.head === 'string' && /^[a-f0-9]{40}$/.test(proof.head) &&
      proof.reviewed === proof.head && proof.requested === proof.head,
    'review',
  );
  const full = { serverMs: 12 * hour, ipMs: 12 * hour };
  return exposure(quote, [full, full]);
}

export function independent(first, second) {
  requireGate(
    first.actor === 'Codex' && second.actor === 'Claude' && first.head === second.head &&
      /^[a-f0-9]{40}$/.test(first.head) && first.project === second.project &&
      first.server !== second.server && first.ip !== second.ip && first.run !== second.run &&
      positive(first.absentAt) && first.absentAt >= first.start && first.absentAt - first.start < 12 * hour &&
      second.start > first.absentAt,
    'fresh lease',
  );
  for (const item of [first, second]) {
    requireGate(
      positive(item.project) && positive(item.start) && positive(item.server) &&
        positive(item.ip) && /^[a-f0-9]{32}$/.test(item.run) && item.cleanBoot === true,
      'incomplete lease',
    );
  }
}
