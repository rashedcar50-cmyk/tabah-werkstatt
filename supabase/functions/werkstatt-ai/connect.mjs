// Ledger database connection (P1-3-FIX-TLS). Fail closed: the pool exists only with a verified TLS peer.
// postgres.js 3.4.7 maps ssl 'require'/'prefer'/'allow' to rejectUnauthorized:false and lets the URL query
// (sslmode, ssl, sslrootcert) or PGSSLMODE choose the mode. So the URL is parsed here, any query, multi-host
// or socket path is refused, and the driver gets explicit fields plus a TLS object with a pinned CA.
import { isIP } from 'node:net';

const PEM = /^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/;
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

// Returns driver options or null (service stays DISABLED). Never logs or returns the URL or password.
export function dbOptions(env) {
  const raw = env('WAI_MOCK_DB_URL'), ca = env('WAI_MOCK_DB_CA');
  if (!raw || !ca) return null;
  // A process-wide switch that would weaken verification elsewhere: refuse to start at all.
  if (env('NODE_TLS_REJECT_UNAUTHORIZED') === '0') return null;
  const pems = ca.replace(/\\n/g, '\n').trim().split(/(?<=-----END CERTIFICATE-----)\s*/).filter(Boolean);
  if (!pems.length || pems.length > 4 || !pems.every((p) => PEM.test(p))) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host.includes(',') || raw.slice(0, raw.indexOf('/', url.protocol.length + 2)).includes(',')) {
    return null;
  }
  // IP literals are refused: under Deno's node:tls the peer certificate was accepted for an IP that is not in
  // its SAN (tests/wai/tls.mjs). Only DNS names, which are checked against the certificate via SNI/servername.
  if (isIP(host) !== 0 || !HOST.test(host)) return null;
  const database = decodeURIComponent(url.pathname.slice(1));
  const user = decodeURIComponent(url.username);
  if (!database || database.includes('/') || !user) return null;
  const port = url.port ? Number(url.port) : 5432;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return {
    host,
    port,
    database,
    user,
    password: decodeURIComponent(url.password),
    ssl: {
      ca: pems,
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
      servername: host,
    },
    prepare: false,
    max: 3,
    idle_timeout: 10,
    connect_timeout: 4,
    onnotice: () => {},
  };
}
