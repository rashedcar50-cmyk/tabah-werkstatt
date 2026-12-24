// Maxi packages (owner 23.12.2026): Text 14,99 €, Pro 24,99 €, Live 54,99 € per month, net. One request is one
// question, photo or wish, one minute is a minute of conversation from start to end. The server counts and refuses
// (migration 0036), this file only explains the packages and reads the server's numbers. Nothing here sells or bills.
(function (W) {
  const WP = W.WP = W.WP || {};
  const order = ['text', 'pro', 'live'];
  const plans = {
    text: { net: 14.99, requests: 300, photos: false, live: 0 },
    pro: { net: 24.99, requests: 600, photos: true, live: 0 },
    live: { net: 54.99, requests: 600, photos: true, live: 300 },
  };
  const level = (percent) => percent >= 100 ? 'full' : percent >= 90 ? 'warn90' : percent >= 70 ? 'warn70' : 'ok';
  const rank = ['ok', 'warn70', 'warn90', 'full'];
  // state: the answer of maxi_package. null without a package or when it is not readable.
  function usage(state) {
    if (!state || !plans[state.plan]) return null;
    // Days as they are in Germany, whatever clock the device has (review A2, B25). `to` is the last day that counts.
    const day = (value, back = 0) => {
      const at = new Date(new Date(value).getTime() - back);
      return Number.isNaN(at.getTime()) ? String(value).slice(0, 10) : at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
    };
    const out = { plan: state.plan, from: day(state.from), to: day(state.to, 1000), open: state.open === true, meters: {}, level: 'ok', liveFull: false };
    for (const [meter, used, limit] of [['requests', state.requests, state.request_limit], ['live', Math.ceil(state.seconds / 60), Math.floor(state.second_limit / 60)]]) {
      if (!(limit > 0)) continue;
      const percent = Math.min(100, Math.floor(100 * used / limit));
      out.meters[meter] = { used, limit, percent, level: level(percent) };
      // Used-up minutes end the conversations, not the package: questions and photos go on (review A2, B24).
      if (meter === 'live' && percent >= 100) out.liveFull = true;
      else if (rank.indexOf(level(percent)) > rank.indexOf(out.level)) out.level = level(percent);
    }
    // The money limit of the package month, reached before the counted units (migration 0037).
    if (state.full === true) out.level = 'full';
    return out;
  }
  // The next larger package when this one is nearly used up.
  const suggest = (use) => use && rank.indexOf(use.level) >= 2 ? order[order.indexOf(use.plan) + 1] || null : null;
  WP.MaxiPlans = { plans, order, level, usage, suggest };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiPlans;
})(typeof window !== 'undefined' ? window : globalThis);
