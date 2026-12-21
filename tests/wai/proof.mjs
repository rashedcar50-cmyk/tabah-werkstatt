import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { ledger } from '../../supabase/functions/werkstatt-ai/ledger.mjs';

export async function testProof({ sql, invoke, secret, actor, ctx, lease, rows, db }) {
  const c = ctx();
  let packet;
  const capture = ledger(actor, secret, (p) => {
    packet = p;
    return {};
  });
  await capture.access(c, lease);
  const original = JSON.parse(packet.p_body);
  const forged = (changes) => ({ ...packet, p_body: JSON.stringify({ ...original, ...changes }) });
  const signed = (changes) => {
    const p = forged(changes);
    p.p_mac = createHmac('sha256', Buffer.from(secret, 'hex')).update(p.p_body).digest('hex');
    return p;
  };
  for (const role of ['anon', 'service_role', 'authenticated']) {
    await sql.begin(async (tx) => {
      await tx.unsafe('set local session authorization ' + role);
      const [access] = await tx`select
        has_function_privilege(current_user,'public.wai_mock_v1(text,text)','execute') as exec,
        has_schema_privilege(current_user,'werkstatt_ai_private','usage') as priv,
        pg_has_role(current_user,'wai_rpc_owner','member') as member`;
      assert.deepEqual({ ...access }, { exec: role === 'authenticated', priv: false, member: false });
    });
    for (
      const statement of ['set local role wai_rpc_owner', 'select material from werkstatt_ai_private.signer']
    ) {
      await assert.rejects(
        sql.begin(async (tx) => {
          await tx.unsafe('set local session authorization ' + role);
          await tx.unsafe(statement);
        }),
        (e) => e.code === '42501',
      );
    }
  }
  const other = crypto.randomUUID();
  const bad = { error: 'invalid' };
  async function invalidClaims(packet) {
    // The same valid proof must not work with absent or inconsistent claims.
    for (
      const [claims, legacy] of [
        ['', actor],
        ['{', actor],
        ['null', ''],
        ['{}', ''],
        [JSON.stringify({ role: 'anon', sub: actor }), actor],
        [JSON.stringify({ role: 'authenticated', sub: 'bad' }), ''],
        [JSON.stringify({ role: 'authenticated', user_metadata: { sub: actor } }), ''],
        [JSON.stringify({ role: 'authenticated', sub: actor }), other],
      ]
    ) {
      const result = await sql.begin(async (tx) => {
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claims',${claims},true),
        set_config('request.jwt.claim.sub',${legacy},true)`;
        const [row] = await tx`select public.wai_mock_v1(${packet.p_body},${packet.p_mac}) as result`;
        return row.result;
      });
      assert.deepEqual(result, bad);
    }
  }
  await invalidClaims(packet);
  assert.deepEqual(await invoke(other, packet), bad);
  for (
    const p of [
      { ...packet, p_mac: '0'.repeat(64) },
      { ...packet, p_body: 'x'.repeat(1025) },
      { ...packet, p_body: '{bad' },
      { ...packet, p_body: null },
      { ...packet, p_mac: null },
      forged({ actor: other }),
      forged({ company: 'b' }),
      forged({ id: other }),
      forged({ op: 'usage' }),
      forged({ op: 'settle', actual: 0 }),
      forged({ op: 'quarantine' }),
      forged({ nonce: other }),
      ...[{ model: 'other' }, { amount: 0 }, { tariff: 'free' }, { fingerprint: '0'.repeat(64) }].map(
        (change) => forged({ lease: { ...lease, ...change } }),
      ),
      signed({ exp: original.exp - 100 }),
      signed({ exp: original.exp + 100 }),
      signed({ lease: { ...lease, amount: 0 }, nonce: crypto.randomUUID() }),
      signed({ company: "a' or true", nonce: crypto.randomUUID() }),
    ]
  ) assert.deepEqual(await invoke(actor, p), bad);
  assert.equal((await rows()).length, 0);
  const attempts = await Promise.all(Array.from({ length: 20 }, () => invoke(actor, packet)));
  assert.equal(attempts.filter((x) => x.state === 'new').length, 1);
  assert.equal(attempts.filter((x) => x.error === 'invalid').length, 19);
  assert.deepEqual(await invoke(actor, forged({ op: 'settle', actual: 0 })), bad);
  await capture.settle(c, 7);
  const altered = { ...packet, p_body: JSON.stringify({ ...JSON.parse(packet.p_body), actual: 0 }) };
  assert.deepEqual(await invoke(actor, altered), bad);
  await invalidClaims(packet);
  assert.deepEqual(await invoke(other, packet), bad);
  assert.equal((await rows())[0].state, 'reserved');
  assert.deepEqual(await invoke(actor, packet), { state: 'settled' });
  assert.deepEqual(await invoke(actor, packet), bad);
  assert.equal(await db.settle(c, 0), undefined);
  assert.equal((await rows())[0].actual, 7);
  // Lost response after commit: identical signed packet fails, fresh retry
  // finds the existing row. Never issue a compensating release on uncertainty.
  const lost = ctx();
  const interrupted = ledger(actor, secret, async (p) => {
    await invoke(actor, p);
    throw Error('lost');
  });
  await assert.rejects(interrupted.access(lost, lease), /lost/);
  assert.equal((await db.access(lost, lease)).code, 'DUPLICATE');
  assert.equal((await db.access(lost)).state, 'reserved');
  assert.equal((await rows()).length, 2);
  console.log(
    'direct RPC privileges, binding, tamper, expiry, 1/20 nonce, zero settlement forgery, lost reply and recovery OK',
  );
}
