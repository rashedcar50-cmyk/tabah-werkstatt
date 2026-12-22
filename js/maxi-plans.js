// Maxi packages (owner 22.12.2026): Text 14,99 €, Pro 24,99 €, Live 54,99 € per month, net. Rules as pure
// functions, tried in the simulation on the Maxi page. Nothing here sells, bills or changes the server ledger:
// the money limit of a workshop stays the budget row in the database (migrations 0026 to 0031).
// Owner's rules: a warning before the package is used up, renewal possible several times a month, every renewal
// starts a new month on its own day. Proposed and still to be approved: what is left over expires, a renewal
// with the same number counts once.
(function (W) {
  const WP = W.WP = W.WP || {};
  const VAT = 0.19, order = ['text', 'pro', 'live'], meters = ['messages', 'dictation', 'images', 'live'];
  const plans = {
    text: { net: 14.99, messages: 500, dictation: 0, images: 0, live: 0 },
    pro: { net: 24.99, messages: 2000, dictation: 300, images: 200, live: 0 },
    live: { net: 54.99, messages: 5000, dictation: 600, images: 500, live: 200 },
  };
  const round2 = (n) => Math.round(n * 100) / 100;
  const gross = (net) => round2(net * (1 + VAT));
  // Same day next month, or the last day when the next month is shorter (31.01. -> 28.02.).
  function nextMonth(iso) {
    const [y, m, d] = iso.split('-').map(Number), last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
  }
  const level = (percent) => percent >= 100 ? 'full' : percent >= 90 ? 'warn90' : percent >= 70 ? 'warn70' : 'ok';
  const rank = ['ok', 'warn70', 'warn90', 'full'];
  function usage(state, today) {
    const plan = plans[state.plan], out = { plan: state.plan, from: state.from, to: state.to, expired: today >= state.to, meters: {}, level: 'ok' };
    for (const meter of meters) {
      if (!plan[meter]) continue;
      const used = state.used[meter] || 0, percent = Math.min(100, Math.floor(100 * used / plan[meter]));
      out.meters[meter] = { used, limit: plan[meter], percent, level: level(percent) };
      if (rank.indexOf(level(percent)) > rank.indexOf(out.level)) out.level = level(percent);
    }
    return out;
  }
  // Counts a use. Refused when the month is over, the package lacks this service, or the amount no longer fits.
  function consume(state, meter, amount, today) {
    const limit = plans[state.plan][meter];
    if (!meters.includes(meter) || !(amount > 0)) return { ok: false, reason: 'input', state };
    if (today >= state.to) return { ok: false, reason: 'expired', state };
    if (!limit) return { ok: false, reason: 'notIncluded', state };
    const used = state.used[meter] || 0;
    if (used + amount > limit) return { ok: false, reason: 'full', state };
    return { ok: true, state: { ...state, used: { ...state.used, [meter]: used + amount } } };
  }
  // A renewal (also the first purchase and a change of package) starts a full month today with empty counters.
  // The same renewal number never counts twice, so a double tap or a repeated request costs nothing.
  function renew(state, plan, today, id) {
    if (!plans[plan] || !id || !/^\d{4}-\d\d-\d\d$/.test(today)) throw Error('input');
    if (state && state.renewals.includes(id)) return { state, invoice: null, repeated: true };
    const net = plans[plan].net, next = {
      plan, from: today, to: nextMonth(today), used: {}, renewals: [...(state ? state.renewals.slice(-50) : []), id],
    };
    return { state: next, repeated: false, invoice: { plan, net, vat: round2(gross(net) - net), gross: gross(net), from: next.from, to: next.to } };
  }
  // The next larger package when this one is nearly used up or a wanted service is not in it.
  function suggest(state, today, wanted) {
    const u = usage(state, today), at = order.indexOf(state.plan);
    const missing = wanted && !plans[state.plan][wanted];
    if (!missing && rank.indexOf(u.level) < 2) return null;
    return order.slice(at + 1).find((name) => !wanted || plans[name][wanted]) || null;
  }
  WP.MaxiPlans = { plans, order, meters, gross, nextMonth, level, usage, consume, renew, suggest };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiPlans;
})(typeof window !== 'undefined' ? window : globalThis);
