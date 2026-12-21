import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rehearsePreflight } from './preflight.mjs';

const project = 391;
const rates = (gross) => [{ location: 'nbg1', price_hourly: { gross } }];
function fixture(change = () => {}) {
  const paths = [];
  return {
    project,
    paths,
    kind: 'offline-fixture',
    scope: 'dedicated-staging-read-only',
    defaultProject: false,
    get(request) {
      const { url, method, redirect, signal } = request;
      const parsed = new URL(url);
      assert.equal(parsed.origin, 'https://api.hetzner.cloud');
      assert.equal(parsed.username + parsed.password + parsed.hash, '');
      assert.equal(method, 'GET');
      assert.equal(redirect, 'error');
      assert.ok(signal instanceof AbortSignal);
      assert.ok(!('headers' in request) && !('body' in request));
      paths.push(parsed.pathname + parsed.search);
      const key = parsed.pathname.split('/')[2];
      const body = key === 'pricing'
        ? {
          pricing: {
            currency: 'EUR',
            server_types: [{ name: 'ccx23', prices: rates('0.1644000001') }],
            primary_ips: [{ type: 'ipv4', prices: rates('0.001') }],
          },
        }
        : {
          [key]: [],
          meta: {
            pagination: {
              page: 1,
              per_page: 1,
              last_page: 1,
              previous_page: null,
              next_page: null,
              total_entries: 0,
            },
          },
        };
      const response = { project, url, status: 200, redirected: false, body };
      change(response, key);
      return response;
    },
  };
}

async function refused(f) {
  await assert.rejects(
    rehearsePreflight(project, f),
    (e) => e.message === 'Read-only staging preflight refused' && !e.cause && !e.stack.includes('private-fixture'),
  );
}

test('fixed GET inventory and conservative gross quote leave procurement on HOLD', async () => {
  const f = fixture();
  const r = await rehearsePreflight(project, f);
  assert.deepEqual(r, {
    status: 'HOLD',
    checkedCollections: 12,
    location: 'nbg1',
    type: 'ccx23',
    currency: 'EUR',
    serverGrossMicros: 164401,
    ipv4GrossMicros: 1000,
    mandatoryFees: null,
    stock: null,
    providerCutoff: null,
  });
  assert.equal(new Set(f.paths).size, 13);
  assert.equal(f.paths.at(-1), '/v1/pricing');
  for (
    const name of [
      'servers',
      'primary_ips',
      'floating_ips',
      'volumes',
      'load_balancers',
      'networks',
      'firewalls',
      'placement_groups',
      'ssh_keys',
      'certificates',
      'images?type=snapshot',
      'images?type=backup',
    ]
  ) {
    assert.ok(f.paths.includes('/v1/' + name + (name.includes('?') ? '&' : '?') + 'page=1&per_page=1'));
  }
});

test('wrong project, default or non-fixture transport refused before first read', async () => {
  for (
    const patch of [{ project: 1 }, { defaultProject: true }, { defaultProject: undefined }, { scope: 'write' }, {
      kind: 'live',
    }]
  ) {
    const f = Object.assign(fixture(), patch);
    await refused(f);
    assert.equal(f.paths.length, 0);
  }
});

test('reject redirects, origin/path changes, dirty or incomplete inventory and transport errors', async () => {
  for (
    const patch of [
      { project: 2 },
      { redirected: true },
      { status: 302 },
      { status: 401 },
      { status: 429 },
      { status: 500 },
      { url: 'http://api.hetzner.cloud/v1/servers' },
      { url: 'https://api.hetzner.cloud.invalid/v1/servers' },
      { url: 'https://api.hetzner.cloud@invalid.test/v1/servers' },
      { url: 'https://api.hetzner.cloud/v1/pricing' },
    ]
  ) {
    await refused(fixture((r) => Object.assign(r, patch)));
  }
  for (
    const patch of [{ total_entries: 1 }, { next_page: 2 }, { page: 2 }, { last_page: 3 }, {
      total_entries: undefined,
    }]
  ) {
    await refused(fixture((r) => Object.assign(r.body.meta.pagination, patch)));
  }
  await refused(fixture((r, k) => {
    if (k === 'images') r.body.images.push({ name: 'private-fixture' });
  }));
  await refused(fixture(() => {
    throw Error('private-fixture');
  }));
});

test('no currency guesses, fallback locations, net-only or ambiguous prices', async () => {
  for (
    const change of [
      (p) => p.currency = 'USD',
      (p) => p.server_types[0].name = 'cx33',
      (p) => p.primary_ips = [],
      (p) => p.primary_ips[0].prices[0].location = 'fsn1',
      (p) => p.server_types.push(p.server_types[0]),
      (p) => p.server_types[0].prices.push(...rates('0.1')),
      ...[undefined, 0, '0', '-1', '1e-2', 'NaN', '0.001USD'].map((x) => (p) =>
        p.primary_ips[0].prices = rates(x)
      ),
    ]
  ) {
    await refused(fixture((r, k) => {
      if (k === 'pricing') change(r.body.pricing);
    }));
  }
});
