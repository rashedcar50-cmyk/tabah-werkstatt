// Offline contract only. The caller supplies a project-bound fixture transport.
// No token parameter, default client, network primitive, environment or CLI.
const origin = 'https://api.hetzner.cloud';
const collections = [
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
];

function demand(ok) {
  if (!ok) throw Error('invalid preflight input');
}

function one(list, match) {
  demand(Array.isArray(list));
  const rows = list.filter(match);
  demand(rows.length === 1);
  return rows[0];
}

// Convert gross EUR/hour to integer micro-EUR, rounding any excess precision UP.
function hourly(item) {
  const price = one(item.prices, (p) => p.location === 'nbg1').price_hourly.gross;
  demand(typeof price === 'string' && /^(0|[1-9]\d?)(\.\d{1,12})?$/.test(price));
  const [whole, fraction = ''] = price.split('.');
  const micros = Number(whole) * 1000000 + Number(fraction.padEnd(6, '0').slice(0, 6)) +
    Number(/[1-9]/.test(fraction.slice(6)));
  demand(micros > 0 && micros <= 5000000);
  return micros;
}

export async function rehearsePreflight(expectedProject, fixture) {
  try {
    demand(Number.isSafeInteger(expectedProject) && expectedProject > 0);
    demand(
      fixture.kind === 'offline-fixture' && fixture.project === expectedProject &&
        fixture.scope === 'dedicated-staging-read-only' && fixture.defaultProject === false,
    );
    const signal = AbortSignal.timeout(5000);
    const read = async (path) => {
      const url = origin + '/v1/' + path;
      const response = await fixture.get(Object.freeze({ url, method: 'GET', redirect: 'error', signal }));
      signal.throwIfAborted();
      // Project is out-of-band transport evidence, never inferred from an empty API page.
      demand(
        response.project === expectedProject && response.url === url &&
          response.redirected === false && response.status === 200,
      );
      return response.body;
    };
    for (const resource of collections) {
      const body = await read(resource + (resource.includes('?') ? '&' : '?') + 'page=1&per_page=1');
      const list = body[resource.split('?')[0]], page = body.meta.pagination;
      demand(
        Array.isArray(list) && list.length === 0 && page.page === 1 &&
          page.per_page === 1 && page.previous_page === null && page.next_page === null &&
          [0, 1].includes(page.last_page) && page.total_entries === 0,
      );
    }
    const { pricing } = await read('pricing');
    demand(pricing.currency === 'EUR');
    const server = hourly(one(pricing.server_types, (t) => t.name === 'ccx23'));
    const ipv4 = hourly(one(pricing.primary_ips, (t) => t.type === 'ipv4'));
    // Never invent mandatory fees, stock, absence guarantees or a provider cutoff.
    return Object.freeze({
      status: 'HOLD',
      checkedCollections: collections.length,
      location: 'nbg1',
      type: 'ccx23',
      currency: 'EUR',
      serverGrossMicros: server,
      ipv4GrossMicros: ipv4,
      mandatoryFees: null,
      stock: null,
      providerCutoff: null,
    });
  } catch {
    // Drop original causes and never return transport headers, identifiers or response bodies.
    throw Error('Read-only staging preflight refused');
  }
}
