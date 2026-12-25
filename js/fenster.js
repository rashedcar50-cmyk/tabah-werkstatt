// Every window of the program can be folded to an icon and opened again exactly as it was (owner 25.12.2026 19:51:
// "fold any open page to an icon, go on working, open it from the icon and continue; also Maxi; and every icon can be
// moved with mouse or finger"). The program has one place for windows (#modalRoot). A folded window leaves the page
// with all that is typed in it and comes back as the same window, so two windows never mix their fields. Folding is not
// saving. What is open or folded is kept on this device (js/fenster-merk.js) and stands there again after the program
// or the computer was closed.
(function (W) {
  const WP = W.WP = W.WP || {}, D = W.document;
  const list = [];            // folded windows, the oldest first
  let nextKey = '', work = 0, idle = [];
  const say = (de, ar) => (typeof db !== 'undefined' && db?.settings?.uiLang === 'ar' ? ar : de);
  const root = () => D.getElementById('modalRoot');
  const back = () => root()?.querySelector(':scope > .modal-back') || null;
  const box = () => back()?.querySelector('.modal') || null;
  const who = () => {
    const s = typeof session !== 'undefined' ? session : null;
    return s?.company ? (s.authId || s.user?.email || '') + '|' + s.company.id : '';
  };
  const mine = () => list.filter((w) => w.who === who() && !w.under);
  // Values of the program that belong to the open invoice, not to the page: they travel with their window.
  const keep = () => ({ exact: typeof invCalcExact === 'undefined' ? true : invCalcExact, pending: W.__invPendingVehicle || null, est: W.__estOpen || null });
  function give(k) {
    if (typeof invCalcExact !== 'undefined') invCalcExact = k.exact; // eslint-disable-line no-undef
    W.__invPendingVehicle = k.pending;
    W.__estOpen = k.est;
  }
  const values = (m) => JSON.stringify([...m.querySelectorAll('input:not([type=hidden]):not([type=file]), select, textarea')].map((e) => (/^(?:checkbox|radio)$/.test(e.type) ? e.checked : e.value)));
  // Something was typed or chosen that is not saved.
  function dirty(m = box()) {
    if (!m) return false;
    if (typeof m._unsaved === 'function') return !!m._unsaved();
    return m._start !== undefined && values(m) !== m._start;
  }
  // A window that saves or reads a photo must not leave the page in the middle of it.
  const busy = () => work > 0 || !!D.querySelector('.ask-overlay') || !!box()?.querySelector('#msave[data-busy]') || (typeof invIssuing !== 'undefined' && invIssuing);
  function during(promise) {
    work++;
    const end = () => setTimeout(() => {
      work--;
      if (!work) for (const f of idle.splice(0)) f();
    }, 60);
    Promise.resolve(promise).then(end, end);
    return promise;
  }
  async function ready(ms) {
    const until = Date.now() + ms;
    while (busy() && Date.now() < until) await new Promise((go) => { idle.push(go); setTimeout(go, 200); });
    return !busy();
  }
  // Called by the windows themselves or by js/fenster-merk.js: how this window is opened again after a restart.
  // fixed: what was typed one step earlier (reading a registration document has several steps).
  function how(name, args, fixed) {
    const m = box();
    if (m) m._how = { name, args: JSON.parse(JSON.stringify(args || [])), fixed: fixed || null };
  }
  function describe(m) {
    const h = m.querySelector('.modal-head h2, h1, h2')?.textContent.trim() || say('Fenster', 'نافذة');
    const v = (q) => String(m.querySelector(q)?.value || '').trim();
    const sub = m.querySelector('#invRows') ? [v('#fvText'), v('#fcustName')].filter(Boolean).join(' · ') : m.querySelector('.vf') ? v('#pl') : '';
    const icon = m.querySelector('#invRows, .prev-foot') ? '🧾' : m.querySelector('.vf') ? '🚗' : m.querySelector('img, input[type=file]') ? '🖼️' : (m._key || '').startsWith('customer:') ? '👤' : (m._key || '').startsWith('repair:') ? '🔧' : '🗂️';
    return { title: h.slice(0, 60), sub: sub.slice(0, 60), icon };
  }
  // Takes the open window off the page. under: it returns by itself when the window above it is closed.
  function take(under) {
    const b = back(), m = box();
    if (!b || !m) return null;
    const w = { ...describe(m), id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), key: m._key || '', node: b, box: m, top: m.scrollTop, who: m._who || who(), state: keep(), under: !!under };
    m.contains(D.activeElement) && D.activeElement.blur();
    b.remove();
    list.push(w);
    return w;
  }
  function put(w) {
    const i = list.indexOf(w);
    if (i < 0 || w.who !== who()) return false;
    list.splice(i, 1);
    root().replaceChildren(w.node);
    give(w.state);
    w.box.scrollTop = w.top;
    draw();
    return true;
  }
  // Folds the open window. Waits while it saves or reads. False: nothing was folded.
  async function fold(ms = 25000) {
    if (!box()) return false;
    D.activeElement?.closest?.('#modalRoot') && D.activeElement.blur(); // a number just typed is still looked up
    const m = box(), b = m.querySelector('#xfold');
    if (busy()) {
      if (b) b.textContent = '⏳';
      const free = await ready(ms);
      if (b) b.textContent = '▁';
      if (!free) {
        if (typeof toast === 'function') toast(say('Das Fenster arbeitet noch. Bitte gleich noch einmal.', 'النافذة لسا عم تشتغل. جرّب بعد لحظة.'));
        return false;
      }
      if (!box()) return false; // it was finished and closed meanwhile
    }
    const w = take(false);
    draw();
    return w || false;
  }
  async function open(id) {
    const w = mine().find((x) => x.id === id);
    if (!w) return false;
    if (box() && !await fold()) return false;
    return put(w);
  }
  // The window of a record that is already folded is opened again instead of a second one.
  function again(key) {
    const w = mine().find((x) => x.key === key);
    if (w) {
      if (box()) {
        if (busy()) return false;
        take(false);
      }
      return put(w);
    }
    nextKey = key;
    return false;
  }
  // Called by modal() before it writes a new window and after it, and by closeModal().
  function before() {
    const m = box();
    // An invoice that is not saved is never overwritten by another window (a scan, a photo from WhatsApp, a preview).
    if (m?._unsaved && dirty(m)) take(true);
  }
  function opened() {
    const m = box();
    if (!m) return;
    m._key = nextKey;
    m._who = who();
    nextKey = '';
    WP.FensterMerk?.born(m);
    const close = m.querySelector('#xmod');
    if (close && !m.querySelector('#xfold')) {
      const b = D.createElement('button');
      b.type = 'button';
      b.id = 'xfold';
      b.className = 'btn ghost small';
      b.textContent = '▁';
      b.title = say('Einklappen', 'طوي');
      b.setAttribute('aria-label', b.title);
      b.onclick = () => fold();
      const pair = D.createElement('span');
      pair.className = 'modal-tools';
      close.replaceWith(pair);
      pair.append(b, close);
    }
    m._start = undefined;
    setTimeout(() => { if (m.isConnected && m._start === undefined) m._start = values(m); }, 0);
    draw();
    WP.FensterMerk?.soon();
  }
  function closed() {
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i].under) continue;
      if (list[i].who === who()) {
        const w = list[i];
        w.under = false;
        put(w);
      }
      break;
    }
    draw();
    WP.FensterMerk?.soon();
  }
  // For a window that only helps the one below it: that one returns when the helper is closed.
  function over() {
    if (box() && !busy()) take(true);
  }
  // ---- moving with mouse or finger ----
  const fit = (el, x, y) => {
    el.style.left = Math.max(4, Math.min(x, W.innerWidth - el.offsetWidth - 4)) + 'px';
    el.style.top = Math.max(4, Math.min(y, W.innerHeight - el.offsetHeight - 4)) + 'px';
  };
  // A short touch opens, a movement moves. moved(x, y) gets the new place.
  function drag(handle, start, moved, tap) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('button, input, select, textarea, a') && e.target.closest('button, input, select, textarea, a') !== handle) return;
      const from = start();
      if (!from) return;
      let far = false;
      const move = (m) => {
        const dx = m.clientX - e.clientX, dy = m.clientY - e.clientY;
        if (!far && Math.hypot(dx, dy) < 7) return;
        far = true;
        moved(from.x + dx, from.y + dy);
      };
      const end = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', end);
      };
      const up = () => {
        end();
        if (!far) tap?.();
      };
      handle.setPointerCapture?.(e.pointerId);
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', end);
    });
  }
  // On a large screen the window itself is moved by its head. On a phone it fills the screen.
  D.addEventListener('pointerdown', (e) => {
    const headBar = e.target.closest?.('#modalRoot .modal-head');
    if (!headBar || headBar._drag) return;
    headBar._drag = true;
    const m = headBar.closest('.modal');
    drag(headBar, () => {
      const r = m.getBoundingClientRect();
      if (r.width > W.innerWidth - 12) return null;
      m._at = m._at || { x: 0, y: 0 };
      m._from = { r, at: { ...m._at } };
      return { x: 0, y: 0 };
    }, (dx, dy) => {
      const { r, at } = m._from;
      const x = Math.max(80 - r.right, Math.min(dx, W.innerWidth - 80 - r.left)), y = Math.max(4 - r.top, Math.min(dy, W.innerHeight - 60 - r.top));
      m._at = { x: at.x + x, y: at.y + y };
      m.style.transform = 'translate(' + m._at.x + 'px,' + m._at.y + 'px)';
    });
  }, true);
  const chips = new Map();
  function draw() {
    if (!D.body) return;
    WP.FensterMerk?.seen();
    const now = mine();
    for (const [id, el] of chips) {
      if (now.some((w) => w.id === id)) continue;
      el.remove();
      chips.delete(id);
    }
    now.forEach((w, i) => {
      if (chips.has(w.id)) return;
      const el = D.createElement('button');
      el.type = 'button';
      el.className = 'win-chip';
      el.dataset.win = w.id;
      el.title = say('Öffnen (ziehen zum Verschieben): ', 'فتح (اسحب للتحريك): ') + w.title;
      el.setAttribute('aria-label', el.title);
      const pic = D.createElement('span'), text = D.createElement('span'), name = D.createElement('b');
      pic.className = 'win-pic';
      pic.textContent = w.icon;
      text.className = 'win-text';
      name.textContent = w.title;
      text.append(name);
      if (w.sub) {
        const s = D.createElement('small');
        s.dir = 'auto';
        s.textContent = w.sub;
        text.append(s);
      }
      el.append(pic, text);
      D.body.append(el);
      chips.set(w.id, el);
      const at = w.at || WP.fensterAt;
      const step = [...chips.values()].indexOf(el) * (el.offsetHeight + 8);
      if (w.at) fit(el, at.x, at.y);
      else if (at) fit(el, at.x, at.y - i * (el.offsetHeight + 8));
      else fit(el, 12, W.innerHeight - el.offsetHeight - 92 - step);
      drag(el, () => {
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top };
      }, (x, y) => {
        fit(el, x, y);
        w.at = { x, y };
        WP.FensterMerk?.soon();
      }, () => open(w.id));
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open(w.id);
        }
      };
    });
  }
  W.addEventListener('resize', () => {
    for (const el of chips.values()) fit(el, parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0);
  });
  W.addEventListener('beforeunload', (e) => {
    WP.FensterMerk?.flush();
    if (!loose().length) return;
    e.preventDefault();
    e.returnValue = '';
  });
  // Folded, changed and not kept on the device: the few windows that cannot be opened again (or no storage at all).
  const loose = () => list.filter((w) => !(w.box._how && WP.FensterMerk?.works()) && dirty(w.box));
  // Signing out: what is open stays on the device for this user and comes back with the next sign-in.
  async function leaving(go) {
    const end = async () => {
      await WP.FensterMerk?.away();
      list.length = 0;
      root()?.replaceChildren();
      draw();
      go();
    };
    await WP.FensterMerk?.flush();
    const lost = loose();
    if (!lost.length) return end();
    const names = lost.map((w) => '• ' + [w.title, w.sub].filter(Boolean).join(' · ')).join('\n');
    W.askConfirm(say('Trotzdem abmelden?', 'بدك تطلع هيك؟'), say('Eingeklappte Fenster gehen verloren, sie sind nicht gespeichert:', 'النوافذ المطوية بتضيع، مو محفوظة:') + '\n' + names, end);
  }
  // Reading a photo and asking the shop write their answer into the open window: it is folded after that.
  function watch(owner, name) {
    const plain = owner?.[name];
    if (typeof plain !== 'function' || plain._watched) return;
    owner[name] = function (...args) {
      const out = plain.apply(this, args);
      return box() && typeof out?.then === 'function' ? during(out) : out;
    };
    owner[name]._watched = true;
  }
  D.addEventListener('DOMContentLoaded', () => {
    watch(WP.OCR, 'read');
    watch(WP, 'pdfToImage');
    for (const n of ['article', 'kba']) watch(WP.Teiltool, n);
  });
  const names = () => mine().map(({ id, title, sub, key, box: m }) => ({ id, title, sub, key, invoice: !!m.querySelector('#invRows'), vehicle: String(m.querySelector('#fv')?.value || '') }));
  // For js/fenster-merk.js, which puts everything back after a restart.
  const inner = { list, box, who, keep, give, take, put, values, ready };
  const lastPage = (uid) => WP.FensterMerk?.lastPage(uid) || '';
  const fields = () => (box() && WP.FensterMerk ? WP.FensterMerk.fields(box()) : null);
  WP.Fenster = { inner, how, lastPage, fields, returned: () => mine().some((w) => w.box._back), before, opened, closed, over, fold, open, again, during, dirty, busy, drag, draw, leaving, list: names, any: () => list.length > 0 };
})(window);
