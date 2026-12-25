// Phones keep the app open for days. When it comes back to the front (and every half hour) it asks for the current
// version. A newer one loads by itself when nothing is being written or said, else a bar offers it (23.12.2026: an
// iPhone still worked with a page from the morning).
(function (W) {
  const D = W.document, own = (D.currentScript?.src.match(/v=([\d.]+)/) || [])[1] || '';
  let asked = 0, bar = null;
  const kept = (key, value) => {
    try {
      if (value === undefined) return W.sessionStorage.getItem(key);
      if (value === null) W.sessionStorage.removeItem(key);
      else W.sessionStorage.setItem(key, value);
    } catch { /* private mode */ }
    return null;
  };
  const here = () => typeof session !== 'undefined' && session ? session.page : '';
  function busy() {
    if (W.WP?.Fenster?.any()) return true; // the user decides when to interrupt this work
    if (D.querySelector('#modalRoot .modal, .ask-overlay, .maxi-dock, .wai-confirm button:not([hidden])')) return true;
    if (W.WP?.maxiBusy?.()) return true;
    return [...D.querySelectorAll('textarea, input:not([type=hidden]):not([type=checkbox]):not([type=radio])')].some((el) => !el.closest('.wai-log') && el.value && el.value !== el.defaultValue);
  }
  async function load(version) {
    await W.WP?.FensterMerk?.flush(); // open windows come back after the reload
    kept('updatedTo', version);
    if (here()) kept('updatePage', here());
    W.location.reload();
  }
  function offer(version) {
    if (bar?.isConnected) return;
    const ar = typeof db !== 'undefined' && db?.settings?.uiLang === 'ar';
    bar = D.createElement('button');
    bar.type = 'button';
    bar.className = 'update-bar';
    bar.textContent = ar ? '🔄 في نسخة جديدة. اكبس للتحديث' : '🔄 Neue Version. Zum Aktualisieren tippen';
    bar.onclick = () => load(version);
    D.body.append(bar);
  }
  async function check(force) {
    if (D.hidden || !own || (force !== true && Date.now() - asked < 60000) || !W.navigator.onLine) return;
    asked = Date.now();
    try {
      const text = await (await W.fetch('./sw.js?check=' + asked, { cache: 'no-store' })).text();
      const current = (text.match(/baymeister-v([\d.]+)'/) || [])[1];
      if (!current || current === own) return;
      // Only once by itself: if the old page comes again, the user decides.
      if (busy() || kept('updatedTo') === current) offer(current);
      else load(current);
    } catch { /* offline */ }
  }
  // After an update the same page opens again.
  function back() {
    const page = kept('updatePage');
    if (!page) return;
    const started = Date.now(), wait = setInterval(() => {
      if (Date.now() - started > 15000) clearInterval(wait);
      else if (!here()) return;
      else clearInterval(wait);
      kept('updatePage', null);
      if (here() && here() !== page && typeof W.goPage === 'function') W.goPage(page);
    }, 400);
  }
  D.addEventListener('visibilitychange', check);
  W.addEventListener('pageshow', check);
  W.addEventListener('online', check);
  setInterval(check, 1800000);
  back();
  (W.WP = W.WP || {}).Update = { check, busy, own };
})(window);
