import assert from 'node:assert/strict';
import { transport } from '../../supabase/functions/werkstatt-ai/connect.mjs';

const read = (file) => Deno.readTextFileSync(Deno.args[0] + '/' + file);
const local = { hostname: '127.0.0.1', port: 0, onListen() {} };
let leaked = 0;
const trap = Deno.serve(local, () => {
  leaked++;
  return new Response();
});
const actor = crypto.randomUUID(),
  bearer = 'fixture.' + btoa(JSON.stringify({ role: 'authenticated', sub: actor })) + '.fixture';
const origin = 'https://' + 'a'.repeat(20) + '.supabase.co';
try {
  for (
    const mode of [
      'server',
      'server-b',
      'expired',
      'server-other-host',
      'self',
      'plaintext',
      'redirect',
      'stalled',
      'server',
    ]
  ) {
    let received = 0;
    const name = ['redirect', 'stalled'].includes(mode) ? 'server' : mode;
    const tls = mode === 'plaintext' ? {} : { key: read(name + '.key'), cert: read(name + '.crt') };
    const server = Deno.serve({ ...local, ...tls }, (req) => {
      received++;
      if (mode === 'stalled') {
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array([123]));
            },
          }),
        );
      }
      if (mode === 'redirect') return Response.redirect('http://127.0.0.1:' + trap.addr.port, 307);
      if (req.headers.get('authorization') !== 'Bearer ' + bearer) return new Response(null, { status: 401 });
      return Response.json(req.method === 'GET' ? { id: actor } : { accepted: true });
    });
    const client = Deno.createHttpClient({ caCerts: [read('ca-good.crt')] });
    try {
      const api = transport(
        { origin, anon: crypto.randomUUID(), key: crypto.randomUUID().replaceAll('-', '').repeat(2) },
        (url, init) =>
          fetch(url.replace(origin, 'https://localhost:' + server.addr.port), { ...init, client }),
      );
      const auth = () => api.verify(bearer);
      const admit = () => api.forUser(bearer, actor).admit(actor, { user: actor, company: 'a' });
      if (mode === 'server') {
        assert.equal(await auth(), actor);
        assert.equal(await admit(), true);
      } else if (mode === 'stalled') {
        await Promise.all(
          [auth, admit].map((fn) =>
            assert.rejects(fn, (e) => e.name === 'TimeoutError' || /timed out/i.test(String(e)))
          ),
        );
      } else {
        const pattern = ({
          'server-b': /UnknownIssuer/i,
          expired: /expired/i,
          'server-other-host': /NotValidForName|not valid for name/i,
          self: /UnknownIssuer|CaUsedAsEndEntity/i,
          plaintext: /CorruptMessage|InvalidContentType|unexpected eof|closed|reset/i,
          redirect: /redirect/i,
        })[mode];
        for (const call of [auth, admit]) {
          await assert.rejects(call, (e) => pattern.test(String(e.cause ?? e)));
        }
      }
      assert.equal(received, ['server', 'redirect', 'stalled'].includes(mode) ? 2 : 0);
      assert.equal(leaked, 0);
      console.log('HTTPS Auth + RPC', mode, 'OK');
    } finally {
      client.close();
      await server.shutdown();
    }
  }
} finally {
  await trap.shutdown();
}
