// The JWT authorizes the actor, never the operation. Sign exact UTF-8 bytes,
// including every economic field. Neither the MAC nor this envelope goes to the UI.
export function ledger(actor, hex, invoke) {
  const key = crypto.subtle.importKey(
    'raw',
    Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  async function call(op, ctx, lease = null, actual = null, seconds = undefined) {
    if (ctx.user !== actor) throw Error('AUTH');
    const p_body = JSON.stringify({
      v: 1,
      actor,
      company: ctx.company,
      id: ctx.id ?? null,
      op,
      nonce: crypto.randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 15,
      lease,
      actual,
      seconds,
    });
    const mac = await crypto.subtle.sign('HMAC', await key, new TextEncoder().encode(p_body));
    const p_mac = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const result = await invoke({ p_body, p_mac });
    if (!result || result.error) throw Error('UNAVAILABLE');
    return result;
  }
  return {
    async admit(user, ctx) {
      if (user !== actor) throw Error('AUTH');
      const result = await call('admit', ctx);
      return result.code === 'DISABLED' ? 'DISABLED' : result.accepted;
    },
    access(ctx, lease, signal) {
      signal?.throwIfAborted();
      return call(lease ? 'reserve' : ctx.id ? 'status' : 'usage', ctx, lease);
    },
    // A running conversation (migration 0037): its name at the provider once, later only a sign of life.
    async beat(ctx, live) {
      return (await call('beat', ctx, live ? { live } : null)).state;
    },
    // seconds: length of a conversation, for the package of the workshop (migration 0036).
    // The database corrects it by its own clock (migration 0037).
    async settle(ctx, actual, seconds) {
      return (await call('settle', ctx, null, actual, seconds)).state;
    },
  };
}
