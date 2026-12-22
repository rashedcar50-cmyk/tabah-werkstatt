// A worker that dies between reservation and settlement. Run as its own process and
// killed by the parent with SIGKILL, so no finally block or abort handler can run.
import postgres from 'postgres';
import { ledger } from '../../supabase/functions/werkstatt-ai/ledger.mjs';
import { handler } from '../../supabase/functions/werkstatt-ai/core.mjs';
const [host, actor, secret, body] = Deno.args;
const sql = postgres({ host, user: 'supabase_admin', database: 'postgres', port: 5432, max: 2, onnotice: () => {} });
const invoke = (payload) =>
  sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`select set_config('request.jwt.claims',${JSON.stringify({ role: 'authenticated', sub: actor })},true)`;
    const [r] = await tx`select public.wai_mock_v1(${payload.p_body},${payload.p_mac}) as result`;
    return r.result;
  });
const serve = handler({
  enabled: true,
  key: 'synthetic-fingerprint-key-for-tests-only',
  model: 'gpt-6-luna',
  verify: () => actor,
  forUser: () => ledger(actor, secret, invoke),
  // The provider call started, its answer never comes.
  respond: () => {
    console.log('dispatched');
    return new Promise(() => {});
  },
});
const early = await serve(
  new Request('http://worker.invalid', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer synthetic' },
    body,
  }),
);
console.log('ended early', early.status, await early.text());
