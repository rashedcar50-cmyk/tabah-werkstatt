// On this device the conversation lives in memory only. Saved here are the chosen person, mute and the consent for
// speech recognition (owner 22.12.2026). For the workshop owner it is kept 90 days in the database (js/maxi-log.js).
(function (W) {
  const WP = W.WP;
  if (!WP.registerPage) return;
  // Defined here on purpose: a function created inside the page would keep it alive.
  const idle = () => {}, none = () => false;
  let dispose = idle, reattach = none;
  function setting(key) {
    try {
      return db.settings[key];
    } catch {
      return undefined;
    }
  }
  function keep(key, value) {
    try {
      db.settings[key] = value;
      if (typeof save === 'function') save();
    } catch { /* stays for this page only */ }
  }
  WP.maxiFace = () => setting('maxiFace') === 'mann' ? 'mann' : 'frau'; // also for the button in the top bar
  WP.hook('beforeRender', () => {
    if (!reattach(false)) dispose();
  });
  WP.registerPage('werkstattai', () => {
    // A background sync redraws the shell. The same user, workshop and language
    // keep the running question and its answer instead of losing a counted turn.
    if (reattach(true)) return;
    dispose();
    if (WP.features.werkstattAI !== true || !roleCan('werkstattai')) return;
    const owner = session, company = owner.company.id, uid = owner.authId, sb = W.supabaseClient;
    const ui = db.settings.uiLang, lang = WP.MaxiText[ui] ? ui : 'de';
    // Free questions with contact, bank or vehicle numbers stay on this device.
    const PRIVATE = /[\p{Cc}\p{Cf}]|\S@\S|https?:|www\.|(?:\p{N}[ .()+/-]*){9}|[a-z0-9]{17}|\b(?:iban|password|passwort|bearer)\b|sk-/iu;
    const T = (key) => WP.MaxiText[lang][key] || WP.MaxiText.de[key];
    const speech = WP.MaxiVoice, control = WP.MaxiControl;
    const root = document.getElementById('content');
    const page = document.createElement('form');
    page.className = 'wai';
    page.dir = lang === 'ar' ? 'rtl' : 'ltr';
    page.lang = lang;
    page.dataset.state = 'idle';
    root.replaceChildren(page);
    function add(parent, tag, text, cls) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      el.textContent = text;
      if (tag === 'button') el.type = 'button';
      parent.append(el);
      return el;
    }
    // Text with links the user can open. Only https, always in a new tab.
    // [1] in the text is a source of the web search and opens it.
    function fill(el, text, sources = []) {
      el.replaceChildren();
      for (const part of String(text).split(/(https:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]]|\[\d{1,2}\])/)) {
        if (!part) continue;
        const source = /^\[\d+\]$/.test(part) ? sources[part.slice(1, -1) - 1]?.url : undefined;
        if (part.startsWith('https://') || source) {
          const link = add(el, 'a', part);
          link.href = source || part;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        } else el.append(part);
      }
    }
    const header = add(page, 'header', '');
    add(header, 'h1', 'Werkstatt AI');
    const badge = add(header, 'span', '');
    // Maxi (owner 22.12.2026): the woman by default, the man on request. AI-generated portraits, shown as
    // background pictures: a loading <img> keeps a closed page in memory for a while.
    const persona = add(page, 'div', '', 'wai-maxi');
    const portrait = add(persona, 'button', '', 'wai-portrait');
    portrait.setAttribute('aria-label', T('picture'));
    const who = add(persona, 'div', '');
    add(who, 'strong', 'Maxi');
    const stateText = add(who, 'span', '', 'wai-state');
    const choice = add(who, 'div', '');
    const faces = [['frau', T('woman')], ['mann', T('man')]].map(([key, text]) => {
      const pick = add(choice, 'button', text, 'wai-face');
      pick.onclick = () => {
        keep('maxiFace', key);
        show(key);
        changeVoice();
      };
      return [key, pick];
    });
    // The voice belongs to the person: a running conversation starts again with the other voice.
    function changeVoice() {
      if (!phone.active()) return;
      phone.stop();
      const wait = setInterval(() => {
        if (phone.active()) return;
        clearInterval(wait);
        if (current()) begin('talk');
      }, 200);
    }
    function show(key) {
      page.dataset.face = key;
      for (const [k, pick] of faces) pick.setAttribute('aria-pressed', String(k === key));
      document.querySelector('#maxiBtn img')?.setAttribute('src', `img/maxi-${key}.jpg`);
    }
    show(WP.maxiFace());
    const hint = add(page, 'small', '');
    // The server says whether a real model answers. Until then it is the simulation.
    let isLive = false, pack = null;
    function setMode(live) {
      const wasLive = isLive;
      isLive = live;
      badge.textContent = T(live ? 'live' : 'mock');
      hint.textContent = T(live ? 'hintLive' : 'hintMock') + (live ? ' ' + T('logNote') : '');
      logButton.hidden = !live;
      if (live === wasLive) return;
      buttons();
      if (live) readPack();
    }
    // Practice mode (default): commands run on a copy of the data and nothing is saved.
    const modeRow = add(page, 'div', '', 'wai-mode');
    const practice = add(modeRow, 'button', '', 'wai-face');
    const plansButton = add(modeRow, 'button', T('plans'), 'wai-face');
    const logButton = add(modeRow, 'button', '🗂 ' + T('logTitle'), 'wai-face');
    const plansBox = add(page, 'div', '', 'wai-plans');
    plansBox.hidden = true;
    const logBox = add(page, 'div', '', 'wai-plans');
    logBox.hidden = true;
    setMode(false);
    const usage = add(page, 'small', '');
    // The conversation: earlier turns in the log, the running one below it. Memory only.
    const log = add(page, 'div', '', 'wai-log');
    const question = add(page, 'div', '', 'wai-q');
    question.hidden = true;
    const answer = add(page, 'output', '');
    // Sources of the web search: https links with their titles, videos marked.
    let cited = [];
    const refs = add(page, 'div', '', 'wai-refs');
    const safe = (list) => (Array.isArray(list) ? list : []).filter((x) => /^https:\/\/[^\s"'<>]+$/.test(x?.url || '')).slice(0, 20);
    function sourceList(box, sources) {
      box.replaceChildren();
      if (!sources.length) return;
      // A small icon, the list opens by a tap (owner 23.12.2026).
      const show = add(box, 'button', '🌐 ' + sources.length, 'wai-src'), list = add(box, 'div', '');
      show.setAttribute('aria-label', T('sources'));
      show.title = T('sources');
      show.setAttribute('aria-expanded', 'false');
      list.hidden = true;
      show.onclick = () => {
        list.hidden = !list.hidden;
        show.setAttribute('aria-expanded', String(!list.hidden));
      };
      sources.forEach((s, i) => {
        const host = new URL(s.url).hostname.replace(/^www\./, '');
        const link = add(list, 'a', '[' + (i + 1) + '] ' + (/(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(host) ? '▶ ' : '') + String(s.title || host) + ' · ' + host);
        link.href = s.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      });
    }
    const flag = add(page, 'div', '', 'wai-flag');
    // Report an answer without leaving the app (Google Play: AI-generated content).
    function reportable(box, q, a) {
      const open = add(box, 'button', T('report'));
      open.onclick = () => {
        box.replaceChildren();
        add(box, 'span', T('reportWhy'));
        for (const reason of ['offensive', 'wrong', 'other', '']) {
          const pick = add(box, 'button', T(reason || 'cancel'));
          pick.onclick = async () => {
            box.replaceChildren();
            if (!reason) {
              reportable(box, q, a);
              return;
            }
            let ok = false;
            try {
              const { data, error } = await sb.rpc('wai_report_v1', {
                p_company: company,
                p_reason: reason,
                p_question: q,
                p_answer: a.slice(0, 6000),
              });
              ok = !error && data === 'ok';
            } catch { /* shown below */ }
            if (!current() || !box.isConnected) return;
            if (!ok) reportable(box, q, a);
            add(box, 'span', T(ok ? 'reportOk' : 'reportNo'));
          };
        }
      };
    }
    const consent = add(page, 'div', '', 'wai-consent');
    consent.hidden = true;
    const label = add(page, 'label', T('label'));
    const input = add(label, 'textarea', '');
    input.maxLength = 1000;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = T('example');
    // Files that wait beside the text until the user presses send (owner 25.12.2026 20:51).
    const tray = add(page, 'div', '', 'wai-files');
    tray.hidden = true;
    const actions = add(page, 'footer', '');
    const send = add(actions, 'button', T('send'), 'btn primary');
    send.type = 'submit';
    const stop = add(actions, 'button', T('stop'), 'btn ghost');
    const retry = add(actions, 'button', T('check'), 'btn ghost');
    // Speech and files. Recognition and the voice come from the browser, no paid service.
    const voiceRow = add(page, 'div', '', 'wai-voice');
    const dictate = add(voiceRow, 'button', '', 'btn ghost');
    const talk = add(voiceRow, 'button', '', 'btn ghost');
    const mute = add(voiceRow, 'button', '', 'btn ghost');
    const reconnect = add(voiceRow, 'button', T('reconnect'), 'btn ghost');
    reconnect.hidden = true;
    const shoot = add(voiceRow, 'button', T('camera'), 'btn ghost');
    const snap = add(voiceRow, 'input', '');
    snap.type = 'file';
    snap.accept = 'image/*';
    snap.setAttribute('capture', 'environment');
    snap.hidden = true;
    const clip = add(voiceRow, 'button', T('attach'), 'btn ghost');
    const file = add(voiceRow, 'input', '');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/csv,.csv,.tsv,.xlsx,.xlsm,.xls,.docx,.json,.xml,.vcf';
    file.multiple = true;
    file.hidden = true;
    const noise = add(voiceRow, 'button', '🏭 ' + T('noise'), 'btn ghost');
    noise.hidden = true;
    const sheet = add(page, 'button', T('paperHere'), 'wai-sheet');
    sheet.hidden = true;
    const status = add(page, 'p', '');
    status.setAttribute('role', 'status');
    // A long conversation (owner 23.12.2026): the page opens at its end, where one writes, and stays there while it
    // grows. Whoever scrolls up gets an arrow back to the message box.
    const downButton = add(page, 'button', '↓', 'wai-down');
    downButton.hidden = true;
    downButton.setAttribute('aria-label', T('toEnd'));
    let atEnd = true;
    const toEnd = (behavior = 'instant') => {
      if (page.isConnected && !page.closest('#maxiDock')) status.scrollIntoView({ block: 'end', behavior });
    };
    downButton.onclick = () => {
      atEnd = true;
      toEnd('smooth');
    };
    const endSeen = new IntersectionObserver(([e]) => {
      if (!page.isConnected) return;
      atEnd = e.isIntersecting;
      downButton.hidden = atEnd || e.boundingClientRect.top < 0;
    }, { rootMargin: '0px 0px -80px 0px' });
    endSeen.observe(actions);
    const growth = new ResizeObserver(() => atEnd && toEnd());
    growth.observe(log);
    // In the small form the conversation scrolls inside its own box.
    const added = new MutationObserver((list) => {
      // When a card appeared: a spoken yes counts only after it.
      for (const m of list) for (const n of m.addedNodes) if (n.classList?.contains('wai-confirm')) n.dataset.at = Date.now();
      if (page.closest('#maxiDock')) log.scrollTop = log.scrollHeight;
    });
    added.observe(log, { childList: true, subtree: true, characterData: true });
    // The large picture, its small form at the bottom of the screen, and a viewer for pictures of the conversation.
    const stage = add(page, 'div', '', 'wai-stage');
    stage.hidden = true;
    const bar = add(stage, 'div', '');
    const shrink = add(bar, 'button', '▁ ' + T('shrink'), 'btn ghost');
    const shut = add(bar, 'button', '✕ ' + T('close'), 'btn ghost');
    const big = add(stage, 'div', '', 'wai-big');
    big.setAttribute('role', 'img');
    big.setAttribute('aria-label', T('picture'));
    add(stage, 'strong', 'Maxi · ' + T('live'));
    const stageState = add(stage, 'div', '', 'wai-state');
    stageState.setAttribute('aria-live', 'polite');
    // Loud workshop: the microphone hears only while one of these is held (js/maxi-live.js).
    const holds = [add(stage, 'button', '🎤 ' + T('hold'), 'btn primary wai-hold'), add(page, 'button', '🎤 ' + T('hold'), 'btn primary wai-hold')];
    for (const b of holds) b.hidden = true;
    const mini = add(page, 'button', '', 'wai-mini');
    mini.hidden = true;
    mini.setAttribute('aria-label', T('picture'));
    const viewer = add(page, 'div', '', 'wai-view');
    viewer.hidden = true;
    const viewed = add(viewer, 'div', '');
    viewed.setAttribute('role', 'img');
    const viewShut = add(viewer, 'button', '✕ ' + T('close'), 'btn ghost');
    function view(mode) {
      stage.hidden = mode !== 'big';
      mini.hidden = mode !== 'mini';
      page.classList.toggle('wai-docked', mode === 'mini');
      page.classList.toggle('wai-open', mode === 'big');
      stage.classList.remove('wai-full');
      const kept = setting('maxiFrame');
      if (mode === 'big' && kept && [kept.w, kept.x, kept.y].every(Number.isFinite)) place(kept);
    }
    portrait.onclick = mini.onclick = () => view('big');
    // The large picture sits in a frame (owner 22.12.2026): moved by dragging the picture, resized at the corner,
    // and a double tap or double click fills the screen and brings the frame back. Size and place are kept.
    const grip = add(stage, 'div', '', 'wai-grip');
    const fit = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));
    const frame = () => {
      const r = stage.getBoundingClientRect();
      return { w: Math.round(r.width), x: Math.round(r.left), y: Math.round(r.top) };
    };
    function place(f) {
      stage.style.inset = 'auto';
      stage.style.width = fit(f.w, 160, Math.min(W.innerWidth, W.innerHeight * 0.8)) + 'px';
      const r = stage.getBoundingClientRect();
      stage.style.left = fit(f.x, 0, W.innerWidth - r.width) + 'px';
      stage.style.top = fit(f.y, 0, W.innerHeight - r.height) + 'px';
    }
    let lastTap = 0;
    function track(el, move, end) {
      el.onpointerdown = (e) => {
        const from = frame(), x = e.clientX, y = e.clientY;
        let moved = false;
        el.setPointerCapture?.(e.pointerId);
        el.onpointermove = (m) => {
          const dx = m.clientX - x, dy = m.clientY - y;
          if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
          if (moved && !stage.classList.contains('wai-full')) move(from, dx, dy);
        };
        el.onpointerup = el.onpointercancel = (up) => {
          el.onpointermove = null;
          if (moved && !stage.classList.contains('wai-full')) keep('maxiFrame', frame());
          else end?.(up);
        };
      };
    }
    track(big, (f, dx, dy) => place({ w: f.w, x: f.x + dx, y: f.y + dy }), (up) => {
      if (up.type !== 'pointerup') return;
      if (up.timeStamp - lastTap < 400) {
        lastTap = 0;
        stage.classList.toggle('wai-full');
      } else lastTap = up.timeStamp;
    });
    track(grip, (f, dx, dy) => place({ w: f.w + (Math.abs(dx) > Math.abs(dy) ? dx : dy), x: f.x, y: f.y }));
    shrink.onclick = () => view('mini');
    shut.onclick = () => view('');
    viewShut.onclick = () => viewer.hidden = true;
    page.onkeydown = (e) => {
      if (e.key !== 'Escape') return;
      if (!viewer.hidden) viewer.hidden = true;
      else if (!stage.hidden) view('');
    };
    function setState(s) {
      page.dataset.state = s;
      stateText.textContent = stageState.textContent = s === 'idle' ? '' : T(s);
      reconnect.hidden = s !== 'lost';
    }
    // The button for a loud workshop counts for this visit only, so nobody wonders later why Maxi does not hear.
    let held = false;
    let paper = null;
    const waitingFiles = [];
    let recorder, micTimer, waiting = false, base = '', muted = setting('maxiMuted') === true;
    const urls = [];
    function note(text, sources) {
      fill(add(log, 'div', '', 'wai-a'), text, sources);
      if (sources?.length) sourceList(add(log, 'div', '', 'wai-refs'), sources);
    }
    // Keeps the order of the conversation: the finished turn moves up into the log.
    function flush() {
      if (question.textContent) add(log, 'div', question.textContent, 'wai-q');
      if (answer.textContent) {
        note(answer.textContent, cited);
        reportable(add(log, 'div', '', 'wai-flag'), question.textContent, answer.textContent);
      }
      flag.replaceChildren();
      refs.replaceChildren();
      cited = [];
      question.textContent = answer.textContent = '';
      question.hidden = true;
    }
    const voice = speech.create({
      lang,
      face: WP.maxiFace,
      onState: setState,
      onMode: buttons,
      onDictation(text) {
        input.value = ((base ? base + ' ' : '') + text).slice(0, 1000);
      },
      onUtterance(text) {
        input.value = text.slice(0, 1000);
        if (!submit()) voice.speak(status.textContent);
      },
      onProblem(code) {
        note(T(code === 'start' || code === 'language-not-supported' ? 'noSpeech' : 'noMic'));
      },
    });
    voice.mute(muted);
    // ---- Live conversation and dictation through OpenAI (js/maxi-live.js, supabase/functions/maxi-voice) ----
    // The workshop's ledger keeps a conversation open until its length is reported. If the page disappears in the
    // middle, the note on this device reports it at the next visit.
    // Refused because of the package: the reason stands in the answer.
    const packProblem = async (error) => {
      if (error.context?.status !== 429) return '';
      const why = await error.context.json?.().catch(() => null);
      return { PACKAGE_FULL: 'packFull', PACKAGE_MINUTES: 'packMinutes', PACKAGE_MISSING: 'packMissing', PACKAGE_EXPIRED: 'packExpired' }[why?.code] || '';
    };
    async function voiceCall(body) {
      const { data: auth } = await sb.auth.getSession();
      if (!uid || auth.session?.user?.id !== uid) return { problem: 'relogin' };
      const { data, error } = await sb.functions.invoke('maxi-voice', { body, headers: { Authorization: 'Bearer ' + auth.session.access_token } });
      if (error) return { problem: await packProblem(error) || { 401: 'relogin', 403: 'denied', 429: 'limit' }[error.context?.status] || 'unavailable' };
      return data;
    }
    async function endCall(id, seconds, lookups, live) {
      const done = await voiceCall({ action: 'end', company_id: company, request_id: id, seconds: Math.round(seconds), lookups, ...(live ? { live } : {}) }).catch(() => null);
      if (done?.state && setting('maxiCall')?.id === id) keep('maxiCall', null);
      readPack();
    }
    let noted = 0, lostAt = 0, retried = 0;
    // Owner 25.12.2026 19:54: the conversation must begin at once. What does not need the tap is done before it: a
    // conversation left open is ended when Maxi opens, and the server is woken when the finger comes down.
    let tidy = Promise.resolve(), woken = 0;
    function wake() {
      if (!isLive || Date.now() - woken < 60000 || phone.active()) return;
      woken = Date.now();
      voiceCall({ action: 'warm', company_id: company, request_id: crypto.randomUUID() }).catch(() => {});
    }
    const occupied = WP.maxiBusy = () => phone.active() || looking || !!recorder;
    // Memory (owner 23.12.2026): everything of this conversation, before it what was said in earlier ones.
    let earlier = [], lastPaper = null;
    const memo = [];
    const remembering = uid && WP.MaxiLog?.recent
      ? WP.MaxiLog.recent(company, uid).then(({ lines, rows }) => {
        earlier = lines;
        if (current()) before(rows);
      })
      : Promise.resolve();
    // Like every messenger: what was said in the last day stands above the new conversation.
    let lastTalk = 0;
    function before(rows) {
      const day = rows.filter((x) => Date.now() - Date.parse(x.at) < 864e5 && (x.question + x.answer).length > 12).slice(-12);
      if (!day.length) return;
      lastTalk = Date.parse(day.at(-1).at);
      const old = document.createDocumentFragment();
      add(old, 'small', T('earlierTalk'), 'wai-earlier');
      for (const x of day) {
        if (x.question && !x.question.startsWith('⚙️')) add(old, 'div', (x.has_photo ? '📷 ' : '') + x.question, 'wai-q');
        if (x.answer) fill(add(old, 'div', '', 'wai-a'), x.answer.slice(0, 1200));
        const out = x.question?.startsWith('⚙️') && x.answer?.startsWith(T('siteOpen')) && shop?.site(x.question);
        if (out) siteButton(old, out, String(shop.vehicleIn(x.question, live('vehicles'))?.vin || ''));
      }
      add(old, 'small', '— ' + T('newTalk') + ' —', 'wai-earlier');
      for (const el of old.children) el.dataset.local = '1';
      log.prepend(old);
      log.scrollTop = log.scrollHeight;
      if (atEnd || W.scrollY < 80) toEnd();
    }
    function memory(most) {
      const list = [...earlier, ...memo], out = [];
      let size = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const text = list[i].slice(0, 2500);
        size += text.length + 1;
        if (size > most) break;
        out.unshift(text);
      }
      return out.length ? '(Prices, stock and delivery below are from that moment. For current ones run the command again.)\n' + out.join('\n') : '';
    }
    // For the log of the workshop: one entry per question and answer.
    const keepEntry = (row) => {
      if (!isLive) return;
      memo.push('User: ' + String(row.question || '') + (row.answer ? '\nMaxi: ' + row.answer : ''));
      WP.MaxiLog?.write(company, row);
    };
    // What a command put on the screen, as text: part offers, papers, answers. Not the spoken bubbles, and not records of
    // customers, invoices or appointments that the program looked up: those stay on this device.
    const shownSince = (mark) => [...log.children].slice(mark).filter((el) => !el.dataset.spoken && !el.dataset.local && !el.matches('.wai-q, .wai-flag, .wai-pic'))
      .map((el) => [el.innerText || '', ...[...el.querySelectorAll('input')].map((i) => i.value)].join('\n').replace(/\s*\n\s*/g, ' · ').trim()).filter(Boolean).join('\n').slice(0, 3500);
    let said = { q: '', a: '', sources: [] }, spokenAt = { user: 0, maxi: 0 }, bubbles = {};
    function keepTalk() {
      const { q, a, sources } = said;
      said = { q: '', a: '', sources: [] };
      if (q.trim() || sources.length) keepEntry({ channel: 'voice', question: q.trim(), answer: a.trim(), sources });
    }
    let queue = Promise.resolve();
    async function runCommand(text) {
      if (!current()) return 'The page was closed. Nothing was changed.';
      const recall = text.match(/^\s*erinnern\s*:\s*([^]+)/i);
      if (recall) return (await WP.MaxiLog?.find(company, uid, recall[1]) || []).join('\n').slice(0, 5000) || 'Nothing about this in earlier conversations.';
      const said = text.match(/^\s*(bestätigen|abbrechen)\b/i);
      if (said) return spokenYes(/^b/i.test(said[1]));
      const about = text.match(/^\s*datei fragen\b([^:]*):\s*([^]+)/i);
      if (about) return fileAnswer(about[1], about[2]);
      const mark = log.children.length, photo = text.match(/^\s*(foto|bedienen)\s*:\s*([^]+)/i);
      bubbles = {};
      try {
        const out = siteFlow(!photo ? text : /bedienen/i.test(photo[1]) ? photo[2] : '');
        if (out) return out;
        if (photo) {
          const again = /foto/i.test(photo[1]);
          // "Take the B906" chooses from the list of cars that is open, no other page is needed for it.
          // The same for a part of a named car, however the order is worded: the offers belong into the conversation. The
          // shop would open in another tab that Maxi cannot see (owner 25.12.2026).
          if (!again && (cars && shop.pickCar(photo[2], cars.hits) || shop.forCar(photo[2], live('vehicles')))) {
            relayed = true;
            let found;
            try {
              found = partsFlow(photo[2]);
            } finally {
              relayed = false;
            }
            if (await found) {
              const shown = shownSince(mark);
              keepEntry({ channel: 'work', question: '⚙️ ' + photo[2], answer: shown });
              return 'On the screen now:\n' + shown;
            }
          }
          if (again && !paper && !lastPaper) lastPaper = await WP.MaxiLog?.photo(company, uid);
          if (again && !paper && !lastPaper) return 'There is no photo yet. Ask the user to tap the camera button.';
          const answer = await look(photo[2], true, again);
          return answer ? answer.slice(0, 5000) : 'That did not work: ' + shownSince(mark);
        }
        const known = await carryOut(text);
        if (!known) return 'Not understood, nothing was done. Use one of the listed forms.';
        const shown = shownSince(mark), card = [...log.children].slice(mark).filter((el) => el.matches('.wai-confirm') && el.querySelector('button.btn.ghost')).at(-1);
        keepEntry({ channel: 'work', question: '⚙️ ' + text, answer: shown });
        return (shown ? 'On the screen now:\n' + shown : 'The result is on the screen. It holds records of the workshop that are not sent to you, the user reads them.') +
          (!card ? '' : card.dataset.tap ? '\nA card is on the screen. Nothing is ordered until the user taps "' + T('confirm') + '" on it himself, his voice is not enough for this. Tell him.'
            : '\nA card on the screen waits, nothing is saved yet. Ask the user aloud, in one short sentence, whether to do it. On his clear spoken yes run the command "Bestätigen", on his no run "Abbrechen". Never run Bestätigen before he has answered.');
      } finally {
        bubbles = {};
      }
    }
    const phone = WP.MaxiLive.create({
      async open(sdp) {
        await tidy;
        const old = setting('maxiCall');
        if (old?.id && old.company === company) await endCall(old.id, old.seconds, old.lookups, old.live);
        await remembering;
        const request_id = crypto.randomUUID();
        keep('maxiCall', { id: request_id, company, seconds: 60, lookups: 0, at: Date.now() });
        // Within half an hour, or after a lost connection, Maxi goes on where the conversation stopped.
        const begin = lostAt && Date.now() - lostAt < 18e5 ? 'dropped' : memo.length || Date.now() - lastTalk < 18e5 ? 'back' : 'new';
        lostAt = 0;
        const answer = await voiceCall({ action: 'start', company_id: company, request_id, lang, face: WP.maxiFace(), begin, sdp, memory: memory(7000) }).catch(() => null);
        if (answer?.sdp) keep('maxiCall', { id: request_id, live: answer.live, company, seconds: 60, lookups: 0, at: Date.now() });
        else keep('maxiCall', null);
        return answer?.sdp ? { ...answer, id: request_id } : answer;
      },
      end: endCall,
      // Only a clear answer of the server ends the conversation, a gap in the network does not.
      beat: async (id) => (await voiceCall({ action: 'beat', company_id: company, request_id: id }).catch(() => null))?.state !== 'missing',
      onState: setState,
      // Both sides as text in the conversation, one bubble per turn.
      onText(role, delta) {
        if (!current()) return;
        // Both can speak at once. A new turn begins only after the other side was quiet for a moment.
        const now = Date.now(), other = role === 'user' ? 'maxi' : 'user';
        if (role === 'user' && said.a && now - spokenAt.maxi > 1500 && now - spokenAt.user > 1500) keepTalk();
        said[role === 'user' ? 'q' : 'a'] += delta;
        if (!bubbles[role] || (spokenAt[other] > spokenAt[role] && now - spokenAt[role] > 1500)) {
          bubbles[role] = add(log, 'div', '', role === 'user' ? 'wai-q' : 'wai-a');
          bubbles[role].dataset.spoken = '1';
          delta = delta.trimStart();
        }
        spokenAt[role] = now;
        bubbles[role].append(delta);
        if (Date.now() - noted > 5000 && phone.id()) {
          noted = Date.now();
          keep('maxiCall', { ...setting('maxiCall'), id: phone.id(), company, seconds: Math.round(phone.used()), lookups: phone.lookups(), at: Date.now() });
        }
      },
      onSources(list) {
        said.sources.push(...safe(list));
        if (current() && safe(list).length) sourceList(add(log, 'div', '', 'wai-refs'), safe(list));
        bubbles = {};
      },
      // Runs on this device. The text of the result goes back, so that Maxi can speak about it (owner 23.12.2026).
      // One after the other: two at once would report each other's results.
      onCommand(text) {
        const mine = queue.then(() => runCommand(text));
        queue = mine.catch(() => {});
        return mine;
      },
      onProblem(code) {
        if (!current()) return;
        if (!['lost', 'callTime'].includes(code)) return note(T(code));
        if (code === 'lost') lostAt = Date.now();
        // A short gap: call again once by itself. In the background or after a second loss the user taps.
        if (code === 'lost' && !document.hidden && navigator.onLine && Date.now() - retried > 120000) {
          retried = Date.now();
          note(T('callAgain'));
          phone.start();
          buttons();
          return;
        }
        note(T(code === 'lost' ? 'callLost' : code));
        const again = add(log, 'button', '▶️ ' + T('goOn'), 'btn primary');
        again.onclick = () => {
          again.remove();
          // The old conversation may still be closing.
          const wait = setInterval(() => {
            if (current() && phone.active()) return;
            clearInterval(wait);
            if (current()) begin('talk');
          }, 200);
        };
      },
      onEnd() {
        keepTalk();
        bubbles = {};
        buttons();
      },
    });
    phone.mute(muted);
    if (isLive) {
      const left = setting('maxiCall');
      // A minute without a word: no other tab is still talking in it.
      if (left?.id && left.company === company && Date.now() - (left.at || 0) > 90000) tidy = endCall(left.id, left.seconds, left.lookups, left.live).catch(() => {});
      wake();
      talk.addEventListener('pointerdown', wake);
    }
    async function dictated(blob, seconds) {
      const body = new FormData();
      for (const [k, v] of Object.entries({ action: 'dictate', company_id: company, request_id: crypto.randomUUID(), lang, seconds: String(Math.max(1, Math.round(seconds))) })) body.set(k, v);
      body.set('file', blob, 'diktat');
      status.textContent = T('writing');
      const answer = await voiceCall(body).catch(() => null);
      if (!current()) return;
      status.textContent = answer?.text ? T('connected') : T(answer?.problem || 'unclearSpeech');
      if (answer?.text) input.value = ((base ? base + ' ' : '') + answer.text).slice(0, 1000);
    }
    function buttons() {
      const mode = phone.active() ? 'talk' : voice.mode();
      dictate.textContent = recorder
        ? T(isLive ? 'dictateEnd' : 'recordEnd')
        : isLive
        ? T('dictate')
        : mode === 'dictate'
        ? T('dictateEnd')
        : T(speech.supported() ? 'dictate' : 'record');
      talk.textContent = T(mode === 'talk' ? 'talkEnd' : 'talk');
      mute.textContent = T(muted ? 'unmute' : 'mute');
      mute.setAttribute('aria-pressed', String(muted));
      noise.hidden = !isLive;
      noise.setAttribute('aria-pressed', String(held));
      for (const b of holds) b.hidden = !(held && phone.active());
      dictate.disabled = mode === 'talk';
      talk.disabled = mode === 'dictate' || !!recorder;
    }
    // Most browsers recognise speech at their maker. The user agrees once, unless the device does it itself.
    async function begin(kind) {
      if (!current()) return;
      // Through OpenAI there is no extra question (owner 23.12.2026): the line above the chat and the privacy page say it.
      if (!isLive && setting('maxiSpeechOk') !== true && !(await speech.onDevice(lang))) {
        if (!current()) return;
        consent.replaceChildren();
        consent.hidden = false;
        add(consent, 'p', T('consent'));
        add(consent, 'button', T('agree'), 'btn primary').onclick = () => {
          keep('maxiSpeechOk', true);
          consent.hidden = true;
          consent.replaceChildren();
          begin(kind);
        };
        add(consent, 'button', T('cancel'), 'btn ghost').onclick = () => {
          consent.hidden = true;
          consent.replaceChildren();
        };
        return;
      }
      if (!current()) return;
      base = input.value.trim();
      if (isLive) {
        if (kind === 'dictate') return record();
        if (!pending) flush();
        // Who taps on the conversation wants to hear and be heard: a mute button left from before is released.
        if (muted) mute.click();
        const call = phone.start();
        if (held) note(T('noiseOn'));
        if (!beside) view('big'); // at once, the user closes it or leaves it (owner 23.12.2026)
        buttons();
        return call;
      }
      if (kind === 'talk') {
        if (!pending) flush();
        note(T('hello'));
      }
      await voice.start(kind, kind === 'talk' ? T('hello') : '');
    }
    let dropRecording = false;
    function stopTracks(stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    // Without speech recognition (some browsers): a recording that stays on the device.
    async function record() {
      if (recorder) {
        recorder.stop();
        return;
      }
      if (waiting || !current()) return;
      // Muted means muted: no recording is started and nothing is sent (review A4, D06).
      if (muted) {
        note(T('mutedNow'));
        return;
      }
      waiting = true;
      let stream;
      try {
        const mutedBefore = muted;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Left the page, or muted while the browser was still asking for the microphone (review A3, B09): nothing is recorded.
        if (!current() || (muted && !mutedBefore)) {
          stopTracks(stream);
          return;
        }
        const chunks = [], since = Date.now();
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
          clearTimeout(micTimer);
          stopTracks(stream);
          const type = recorder?.mimeType;
          recorder = null;
          if (!current()) return;
          buttons();
          // Muted while dictating (review A2, B09): the recording is thrown away, nothing leaves the device.
          if (dropRecording) {
            dropRecording = false;
            chunks.length = 0;
            return;
          }
          if (isLive) {
            dictated(new Blob(chunks, { type: (type || 'audio/mp4').split(';')[0] }), (Date.now() - since) / 1000);
            return;
          }
          if (!pending) flush();
          const audio = add(log, 'audio', '', 'wai-q');
          audio.controls = true;
          audio.src = URL.createObjectURL(new Blob(chunks, { type }));
          urls.push(audio.src);
          note(T('recorded'));
        };
        recorder.start();
        buttons();
        micTimer = setTimeout(() => recorder?.stop(), isLive ? 120000 : 60000);
      } catch {
        if (stream) stopTracks(stream);
        recorder = null;
        if (current()) note(T('noMic'));
      } finally {
        waiting = false;
      }
    }
    dictate.onclick = () => {
      if (recorder) recorder.stop();
      else if (isLive) begin('dictate');
      else if (!speech.supported()) record();
      else if (voice.mode() === 'dictate') voice.stop();
      else begin('dictate');
    };
    talk.onclick = () => {
      if (phone.active()) phone.stop();
      else if (isLive && WP.MaxiLive.supported()) begin('talk');
      else if (!speech.supported()) note(T('noSpeech'));
      else if (voice.mode() === 'talk') voice.stop();
      else begin('talk');
    };
    mute.onclick = () => {
      muted = !muted;
      keep('maxiMuted', muted);
      if (muted && recorder) {
        dropRecording = true;
        recorder.stop();
      }
      voice.mute(muted);
      phone.mute(muted);
      buttons();
    };
    noise.onclick = () => {
      const on = held = !held;
      phone.hold(on);
      note(T(on ? 'noiseOn' : 'noiseOff'));
      buttons();
    };
    for (const b of holds) {
      let late;
      b.oncontextmenu = (e) => e.preventDefault();
      b.onpointerdown = (e) => {
        e.preventDefault();
        clearTimeout(late);
        b.setPointerCapture?.(e.pointerId);
        b.classList.add('wai-held');
        phone.press(true);
      };
      // A moment longer, so that the last word is not cut off.
      b.onpointerup = b.onpointercancel = () => {
        b.classList.remove('wai-held');
        clearTimeout(late);
        late = setTimeout(() => phone.press(false), 500);
      };
    }
    reconnect.onclick = () => voice.reconnect();
    // Pictures and documents of the conversation. They stay on this device and open inside the page.
    clip.onclick = () => file.click();
    // Phones open their own camera, computers the camera window of the program.
    shoot.onclick = () => {
      if (typeof W.openCameraForPurchase === 'function' && !W.matchMedia?.('(pointer: coarse)').matches) {
        W.openCameraForPurchase((f) => current() && take(f));
      } else snap.click();
    };
    snap.onchange = (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f && current()) take(f);
    };
    file.onchange = (e) => {
      const all = [...e.target.files];
      e.target.value = '';
      if (current()) for (const f of all) attached(f);
    };
    // Documents go into the tray, a picture goes the way of a photo. Without the service a file only opens here.
    const sheets = WP.MaxiDatei;
    let loose = false; // the picture came as a file: sent without words it is read and put where it belongs
    const drawTray = () => {
      tray.replaceChildren();
      tray.hidden = !waitingFiles.length;
      for (const f of waitingFiles) {
        const b = add(tray, 'button', '📄 ' + f.name + '  ✕', 'wai-file');
        b.onclick = () => {
          waitingFiles.splice(waitingFiles.indexOf(f), 1);
          drawTray();
        };
      }
    };
    function attached(f) {
      const kind = sheets?.kind(f);
      if (!isLive || !kind || kind === 'image' || f.size > 15e6) {
        loose = kind === 'image';
        return take(f);
      }
      if (kind === 'xls') return note(T('fileOld'));
      // A whole workshop comes in many files (test 26.12.2026: the 11th and 12th were left out without a word).
      if (waitingFiles.length >= 40) note('⚠ ' + (lang === 'ar' ? 'أكتر شي 40 ملف بالمرة. هالملف ما انضاف: ' : 'Höchstens 40 Dateien auf einmal. Nicht hinzugefügt: ') + f.name);
      else if (!waitingFiles.some((x) => x.name === f.name && x.size === f.size)) waitingFiles.push(f);
      drawTray();
      input.focus({ preventScroll: true });
    }
    // Pulled in with the mouse from any folder, anywhere on the screen while Maxi is open.
    const carries = (e) => current() && page.isConnected && [...(e.dataTransfer?.types || [])].includes('Files') && !e.target.closest?.('input[type=file]');
    const over = (e) => {
      if (!carries(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      page.dataset.drop = T('fileDrop');
      page.classList.add('wai-drop');
    };
    const undrop = (e) => {
      if (e?.type !== 'dragleave' || !e.relatedTarget) page.classList.remove('wai-drop');
    };
    const drop = (e) => {
      undrop();
      if (!carries(e)) return;
      e.preventDefault();
      for (const f of e.dataTransfer.files) attached(f);
    };
    document.addEventListener('dragover', over);
    document.addEventListener('dragleave', undrop);
    document.addEventListener('drop', drop);
    function take(f) {
      if (f.size > 15e6 || !(f.type.startsWith('image/') || file.accept.split(',').includes(f.type))) {
        note(T('attachBad'));
        return;
      }
      if (!pending) flush();
      const url = URL.createObjectURL(f);
      urls.push(url);
      if (f.type.startsWith('image/')) {
        const pic = add(log, 'button', '', 'wai-pic');
        pic.style.backgroundImage = `url("${url}")`;
        pic.setAttribute('aria-label', f.name);
        pic.onclick = () => {
          viewed.style.backgroundImage = pic.style.backgroundImage;
          viewer.hidden = false;
        };
      } else {
        const doc = add(log, 'a', '📄 ' + f.name, 'wai-doc');
        doc.href = url;
        doc.target = '_blank';
        doc.rel = 'noopener';
      }
      if (isLive && f.type !== 'text/plain') {
        // Any paper: it stays with the conversation until the next one or until the user puts it away.
        paper = lastPaper = f;
        sheet.hidden = false;
        note(T('paperAsk'));
        phone.tell('The user has just taken a photo of a paper. To read it or to act on it use workshop_command with "Foto: " and the instruction of the user. If the user has not said what to do, ask.');
        return;
      }
      note(T('attachNote'));
      offerScan(f);
      if (f.type !== 'text/plain') offerSchein(f);
    }
    sheet.onclick = () => {
      loose = false;
      paper = null;
      sheet.hidden = true;
    };
    async function small(f, side = 2000, quality = 0.85) {
      const picture = await createImageBitmap(f.type === 'application/pdf' ? await WP.pdfToImage(f) : f, { imageOrientation: 'from-image' });
      const scale = Math.min(1, side / Math.max(picture.width, picture.height)), canvas = document.createElement('canvas');
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      const g = canvas.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(picture, 0, 0, canvas.width, canvas.height);
      picture.close();
      return new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));
    }
    // Maxi beside any page of the program: the same conversation, small, at the bottom of the screen.
    let beside = null;
    const dockBar = add(page, 'div', '', 'wai-dockbar');
    const dockName = add(dockBar, 'strong', 'Maxi'), dockMode = add(dockBar, 'button', '🧪'), dockFold = add(dockBar, 'button', '▾'), dockBig = add(dockBar, 'button', '⤢'), dockEnd = add(dockBar, 'button', '✕');
    dockName.dir = 'ltr';
    dockFold.setAttribute('aria-label', T('fold'));
    dockBig.setAttribute('aria-label', T('bigView'));
    dockEnd.setAttribute('aria-label', T('endDock'));
    // The switch between practice and real work is also in the small window: there Maxi says "switch practice off" (owner 25.12.2026).
    dockMode.onclick = () => practice.click();
    dockFold.onclick = () => {
      dockFold.textContent = beside?.classList.toggle('maxi-folded') ? '▴' : '▾';
      fitDock();
    };
    // With a window of the program open the full page of Maxi would open behind it: the small window grows instead.
    dockBig.onclick = () => {
      if (document.querySelector('#modalRoot .modal')) {
        beside?.classList.remove('maxi-folded');
        dockFold.textContent = '▾';
        beside?.classList.toggle('maxi-tall');
        fitDock();
      } else W.goPage('werkstattai');
    };
    // Moved by its bar with finger or mouse (owner 25.12.2026). The place is kept until the program is closed.
    function fitDock() {
      const at = WP.maxiDockAt;
      if (!beside || !at) return;
      const r = beside.getBoundingClientRect();
      beside.style.inset = 'auto';
      beside.style.margin = '0';
      beside.style.left = Math.max(0, Math.min(at.x, W.innerWidth - Math.min(r.width, W.innerWidth))) + 'px';
      beside.style.top = Math.max(0, Math.min(at.y, W.innerHeight - 48)) + 'px';
      beside.style.maxHeight = 'calc(100dvh - ' + Math.round(beside.getBoundingClientRect().top) + 'px - .5rem)';
    }
    dockBar.onpointerdown = (e) => {
      if (!beside || e.target.closest('button') || (e.button !== undefined && e.button > 0)) return;
      const r = beside.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      beside.style.width = r.width + 'px';
      dockBar.setPointerCapture?.(e.pointerId);
      dockBar.onpointermove = (m) => {
        WP.maxiDockAt = { x: m.clientX - dx, y: m.clientY - dy };
        fitDock();
      };
      dockBar.onpointerup = dockBar.onpointercancel = () => {
        dockBar.onpointermove = dockBar.onpointerup = dockBar.onpointercancel = null;
      };
      e.preventDefault();
    };
    const refit = () => fitDock();
    W.addEventListener('resize', refit);
    dockEnd.onclick = () => close();
    function leave() {
      if (beside) return;
      beside = document.createElement('div');
      beside.id = 'maxiDock';
      beside.className = 'maxi-dock';
      document.body.append(beside);
      beside.append(page);
      document.body.classList.add('maxi-beside');
      fitDock();
      log.scrollTop = log.scrollHeight;
    }
    function comeBack() {
      beside?.remove();
      beside = null;
      document.body.classList.remove('maxi-beside');
    }
    // A step that saves, deletes, sends or pays. The tap itself presses the button, so printing and windows open.
    function askStep(label, act) {
      if (setting('maxiPractice') !== false) {
        note(T('stepPractice'));
        return Promise.resolve(null);
      }
      // Owner 25.12.2026 21:51: in a voice conversation Maxi must not fall silent until the card is tapped. The card
      // waits, Maxi asks aloud, and the spoken yes confirms it (spokenYes). What deletes, sends, costs money or cannot
      // be undone still needs the tap, and Maxi says so.
      const spoken = phone.active();
      let card;
      const waited = new Promise((done) => {
        card = add(log, 'div', '', 'wai-confirm');
        add(card, 'strong', T('stepAsk'));
        add(card, 'div', label);
        if (TAP.test(label)) card.dataset.tap = '1';
        const yes = add(card, 'button', T('confirm'), 'btn primary'), no = add(card, 'button', T('cancel'), 'btn ghost');
        const end = (result) => {
          yes.remove();
          no.remove();
          if (giveUp === drop) giveUp = null;
          done(result);
          if (!spoken || !current()) return;
          note(T(result === true ? 'stepDone' : 'cancelled'));
          // Tapped by hand while Maxi waits: it is told, so that it answers.
          if (!byVoice) setTimeout(() => phone.tell('The user tapped the card "' + label + '": ' + (result === true ? 'confirmed, it is done.' + programSays() : 'cancelled, nothing was changed.') + ' Tell him in one short sentence.'), 700);
        };
        const drop = () => end(false);
        giveUp = drop;
        yes.onclick = () => end(current() && setting('maxiPractice') === false ? act() : false);
        no.onclick = () => end(false);
        log.scrollTop = log.scrollHeight;
      });
      return spoken ? Promise.resolve(card.dataset.tap ? 'tap' : 'later') : waited;
    }
    const TAP = /lösch|entfern|storn|send|schick|mail|whatsapp|zahl|buch|bestell|ausstell|erstatt|kasse|delete|remove|pay|order|issue|refund|حذف|مسح|إرسال|ارسال|ابعت|دفع|طلب|إصدار|اصدار|استرداد|صندوق|إلغاء الفاتورة/i;
    let byVoice = false;
    // What the program itself says after a step: its short message, or a question of its own that waits for the user.
    function programSays() {
      const asks = document.querySelector('.ask-overlay')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 300), told = [...document.querySelectorAll('.toast')].map((x) => x.textContent.trim()).filter(Boolean).at(-1);
      return (told ? ' The program says: ' + told.slice(0, 200) : '') + (asks ? ' The program now asks the user on the screen: ' + asks + ' He answers that himself by tapping.' : '');
    }
    // "Yes" or "no" said to Maxi for the card that waits. The yes counts only when the user spoke after the card appeared.
    async function spokenYes(yes) {
      const card = [...log.querySelectorAll('.wai-confirm')].filter((c) => c.querySelector('button.btn.primary:not([disabled])') && c.querySelector('button.btn.ghost')).at(-1);
      if (!card) return 'No card is waiting on the screen. Nothing was done.';
      byVoice = true;
      try {
        if (!yes) {
          card.querySelector('button.btn.ghost').click();
          return 'Cancelled, nothing was changed.';
        }
        if (card.dataset.tap) return 'NOT DONE: this deletes, sends, costs money or cannot be undone. The user must tap "' + T('confirm') + '" on the card himself, his voice is not enough for this. Tell him that in one short sentence.';
        if (!(spokenAt.user > Number(card.dataset.at))) return 'NOT DONE: the user has not answered since the card appeared. Ask him aloud and wait for his spoken yes.';
        const mark = log.children.length;
        card.querySelector('button.btn.primary').click();
        await new Promise((go) => setTimeout(go, 900));
        if (!current()) return 'The page was closed.';
        const shown = shownSince(mark);
        return 'The user said yes, the card was confirmed.' + (shown ? ' On the screen now: ' + shown : '') + programSays();
      } finally {
        byVoice = false;
      }
    }
    // A small copy for the log.
    async function copy(f) {
      const blob = await small(f, 1000, 0.6).catch(() => null);
      if (!blob || blob.size > 440000) return undefined;
      return new Promise((done) => {
        const r = new FileReader();
        r.onload = () => done(r.result);
        r.onerror = () => done(undefined);
        r.readAsDataURL(blob);
      });
    }
    // Shows the photo or the program (labels only) with the user's words to the model. It answers and names commands
    // or steps. Commands run like typed ones, steps on the open page, until the wish is done.
    let looking = false, halted = false, giveUp = null;
    async function look(message, silent, again) {
      if (looking) return null;
      if (again && !paper && !lastPaper && WP.MaxiLog?.photo) {
        looking = true;
        lastPaper = await WP.MaxiLog.photo(company, uid);
        looking = false;
        if (!current()) return null;
      }
      const sheetNow = paper || (again ? lastPaper : null);
      looking = true;
      halted = false;
      if (!pending) flush();
      if (!silent) add(log, 'div', message, 'wai-q');
      const wait = add(log, 'div', T(sheetNow ? 'paperReading' : 'stepWork'), 'wai-a'), done = [], photo = sheetNow && await small(sheetNow).catch(() => null);
      send.disabled = true;
      stop.hidden = false;
      if (!phone.active()) setState('thinking');
      let data = null, problem = sheetNow && !photo ? 'paperFail' : '', cancelled = false;
      const shown = sheetNow, entry = (answer, sources) => (shown ? copy(shown) : Promise.resolve()).then((photo) => keepEntry({ channel: shown ? 'photo' : 'work', question: (silent ? '⚙️ ' : '') + message, answer, sources, photo }));
      const past = turns.slice(-4).map((t) => ({ q: t.q.slice(0, 900), a: t.a.slice(0, 900) }));
      const ran = new Set();
      // The steps that follow belong to the first request, or to the conversation that asked for them.
      let wish = silent ? phone.id() : null, why = '', asked = '';
      let early = '';
      for (let round = 0; round < 10 && !problem && !halted; round++) {
        data = null;
        try {
          const body = new FormData();
          const parts = { action: 'look', company_id: company, request_id: crypto.randomUUID(), lang, message: message.slice(0, 1500), history: JSON.stringify(past), screen: control.screen(), memory: memory(9000), part: wish ? '1' : '', parent: wish || '', done: done.join('\n').slice(-5900) };
          for (const [k, v] of Object.entries(parts)) if (v) body.set(k, v);
          if (photo) body.set('file', photo, 'papier.jpg');
          wish ||= parts.request_id;
          data = await voiceCall(body);
        } catch { /* below */ }
        if (!current()) return null;
        if (!Array.isArray(data?.commands)) {
          problem = data?.problem || (photo ? 'paperFail' : 'unavailable');
          break;
        }
        const steps = data.steps || [];
        // Part offers come first, then Maxi speaks about them: cheapest, difference, advice. In a call the voice does that.
        const orders = data.commands.filter((c) => !ran.has(c));
        if (!steps.length && !silent && orders.length && round < 9) {
          const before = offered, mark = log.children.length;
          for (const c of orders) {
            ran.add(c);
            await carryOut(c);
            if (!current()) return null;
          }
          early += shownSince(mark) + '\n';
          if (offered !== before && offered.length) {
            log.append(wait);
            done.push('command ' + orders.join(' | ') + ' -> ok. Offers on the screen now, answer the user from them (cheapest, differences, advice), do not run the command again:\n' + shownSince(mark));
            continue;
          }
        }
        let failed = false;
        for (const s of steps) {
          if (halted) break;
          log.append(wait);
          const r = await control.step(s, { leave, ask: askStep }).catch(() => ({ ok: false, text: 'failed' }));
          if (!current()) return null;
          done.push([s.do, s.target, s.row, s.do === 'fill' || s.do === 'choose' ? '= ' + s.value.slice(0, 80) : '', '->', r.ok ? 'ok' : 'FAILED:', r.text].filter(Boolean).join(' '));
          if (r.stop) {
            cancelled = halted = true;
            why = /^waits: /.test(r.text) ? r.text.slice(7) : /practice/.test(r.text) ? 'practice' : /keeps the open invoice/.test(r.text) ? 'invoice' : 'no';
            asked = [s.target, s.row].filter(Boolean).join(' · ');
          }
          if (!r.ok) {
            failed = true;
            break;
          }
        }
        if (!steps.length || (!data.more && !failed)) break;
        if (round === 9) problem = 'stepLong';
      }
      looking = false;
      wait.remove();
      controls();
      if (!phone.active()) setState('idle');
      if (why === 'later' || why === 'tap') {
        const text = why === 'later'
          ? 'WAITING: "' + asked + '" is prepared and NOT done yet, a card on the screen waits. Ask the user now aloud, in one short sentence, whether to do it. On his clear spoken yes run the command "Bestätigen", on his no run "Abbrechen". Never run Bestätigen before he has answered.'
          : 'NOT DONE YET: "' + asked + '" deletes, sends, costs money or cannot be undone. The user must tap "' + T('confirm') + '" on the card himself, his voice is not enough for this. Tell him that now in one short sentence.';
        entry(T('stepAsk') + ' ' + asked);
        if (!silent) phone.tell(text);
        return text;
      }
      if (halted) problem = 'stepStop';
      if (problem) {
        note(T(problem));
        entry(T(problem));
        if (!silent && !cancelled && !input.value) input.value = message;
        if (!cancelled) return null;
        // Maxi must tell the user what is waiting, not only that it stopped.
        return why === 'practice' ? 'NOT DONE: the practice mode (button 🧪 at the top of the conversation window) is on, so "' + asked + '" was not carried out and nothing was changed. Tell the user to switch the practice mode off with that button and to say it again.'
          : why === 'invoice' ? 'NOT DONE: an invoice that is not saved is open. The user must save or close it first.'
          : 'NOT DONE: a card on the screen asked the user to confirm "' + asked + '" and it was not confirmed. Nothing was changed. Ask the user whether to do it; if yes, run the same command again and tell the user to tap "' + T('confirm') + '" on the card.';
      }
      readPack();
      const text = data.answer || T('stepDone');
      note(text, safe(data.sources));
      reportable(add(log, 'div', '', 'wai-flag'), message, text);
      const mark = log.children.length;
      for (const command of data.commands) if (!ran.has(command)) await carryOut(command);
      if (!current()) return null;
      // Everything legible on the photo and what the commands showed stays in the memory, not only the short answer.
      const all = [text, data.facts && '📄 ' + data.facts, early.trim(), shownSince(mark)].filter(Boolean).join('\n');
      entry(all, safe(data.sources));
      turns.push({ q: message.slice(0, 900), a: text.slice(0, 900) });
      log.scrollTop = log.scrollHeight;
      return all;
    }
    // One command in a fixed form, from the photo or from the conversation.
    let relayed = false;
    // The button to a catalogue outside, and one that copies the FIN. Also under the same turn of an earlier conversation:
    // after the program was opened again only the sentence stood there (owner 25.12.2026).
    function siteButton(box, out, vin) {
      const a = add(box, 'a', '🔗 ' + out[0], 'wai-doc');
      a.href = out[2];
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      if (vin) {
        const copy = add(box, 'button', T('copyVin') + ' ' + vin, 'btn ghost');
        copy.onclick = () => navigator.clipboard?.writeText(vin).then(() => (copy.textContent = '✓ ' + vin), () => {});
      }
    }
    // A catalogue of a vehicle maker: a button for the user, Maxi itself stays out of it (owner 25.12.2026).
    function siteFlow(asked) {
      const out = asked && shop?.site(asked);
      if (!out) return '';
      const car = shop.vehicleIn(asked, live('vehicles')), vin = String(car?.vin || '');
      note(T('siteOpen'));
      siteButton(log, out, vin);
      keepEntry({ channel: 'work', question: '⚙️ ' + asked, answer: T('siteOpen') + ' ' + out[0] });
      return 'A button "' + out[0] + '" is in the conversation now. Only the user can open the site: he taps the button, it opens in a new tab and he signs in there himself. You cannot see or operate that site, its terms forbid any program to do so. Say in one short sentence: tap the button, search there with the FIN' + (vin ? ' ' + vin + ' (a button copies it)' : '') + ', and tell me the OE number of the part. With that number use "Ich brauche OE NUMMER für KENNZEICHEN", the name of the part is not needed.';
    }
    function carryOut(text) {
      relayed = true;
      try {
        return perform(text);
      } finally {
        relayed = false;
      }
    }
    function perform(text) {
      if (siteFlow(text.replace(/^\s*bedienen\s*:\s*/i, ''))) return true;
      const pick = text.match(/^\s*bestellen\s*:\s*(.+)/i);
      if (pick) {
        const hit = shop.named(pick[1], offered);
        if (hit) orderCard(hit.item, hit.vehicle, hit.token);
        else note(T('partsPickOne'));
        return true;
      }
      const receipt = /beleg als ausgabe/i.test(text), bill = /lieferantenrechnung erfassen/i.test(text);
      if (/^\s*fahrzeugschein\b/i.test(text)) return paperFlow(text);
      const about = text.match(/^\s*datei fragen\b([^:]*):\s*([^]+)/i);
      if (about) return fileAnswer(about[1], about[2]).then((a) => (note(a.replace(/^[^\n]*\n/, '')), true));
      if (/^\s*datei einlesen\b/i.test(text)) {
        // The file that waits beside the text, else the one read last: "fill it in from the file" said to Maxi.
        const all = waitingFiles.length ? waitingFiles.splice(0) : lastFiles.length ? lastFiles : paper || lastPaper ? [paper || lastPaper] : [];
        drawTray();
        return all.length ? readFiles('', all, true) : false;
      }
      const billed = billFlow(text);
      if (billed) return billed;
      if (/^\s*(?:neuer?|kunde|auftrag|angebot|rechnung|lager)\b/i.test(text)) return command(text, true);
      if (!receipt && !bill) return paperFlow(text) || partsFlow(text) || command(text, true);
      const open = receipt ? W.scanExpenseDocument : W.scanPurchaseDocument, section = receipt ? 'expenses' : 'purchases';
      if (!paper || typeof open !== 'function') return false;
      if (call('canEdit') !== true || roleCan(section) !== true) note(T('denied'));
      else if (setting('maxiPractice') !== false) note(T('scheinPractice'));
      else if (WP.ScanClean && /^image\//.test(paper.type)) {
        // Cut out, straightened, shadows out (js/scan-clean.js). The form shows the result before anything is saved.
        const wait = add(log, 'div', T('scanCleaning'), 'wai-a');
        return WP.ScanClean.clean(paper).then((r) => {
          wait.remove();
          if (!current()) return true;
          note(T(r.cut ? 'scanCut' : 'scanBright'));
          open(r.blob);
          return true;
        });
      } else open(paper);
      return true;
    }
    buttons();
    // ---- Packages (js/maxi-plans.js): what they hold and what this workshop has used, counted by the server ----
    // In Arabic text amounts and dates keep their left-to-right order.
    const ltr = (text) => lang === 'ar' ? '\u2066' + text + '\u2069' : text;
    const packs = WP.MaxiPlans, money = (n) => ltr(n.toFixed(2).replace('.', ',') + ' €');
    const packName = (name) => 'Maxi ' + name[0].toUpperCase() + name.slice(1);
    async function readPack() {
      try {
        const { data, error } = await sb.rpc('maxi_package', { p_company: company });
        if (!current() || error) return;
        pack = packs.usage(data);
      } catch {
        return;
      }
      if (!pack) return;
      usage.dataset.level = pack.open ? pack.level : 'full';
      usage.textContent = packName(pack.plan) + ' · ' + packLines().join(' · ') + warning();
      if (!plansBox.hidden) drawPlans();
    }
    const packLines = () => Object.entries(pack.meters).map(([meter, m]) => ltr(m.used + ' / ' + m.limit) + ' ' + T(meter === 'live' ? 'liveMin' : 'requests'));
    const warning = () => !pack.open ? ' · ' + T('packExpired') : (pack.level === 'ok' ? '' : ' · ' + T(pack.level === 'full' ? 'level100' : pack.level === 'warn90' ? 'level90' : 'level70')) +
      (pack.liveFull && pack.level !== 'full' ? ' · ' + T('packMinutes') : '');
    function drawPlans() {
      plansBox.replaceChildren();
      if (pack) {
        const state = add(plansBox, 'div', '', 'wai-plan');
        state.dataset.level = pack.open ? pack.level : 'full';
        add(state, 'strong', T('packMine') + ' ' + packName(pack.plan) + ' · ' + T('until') + ' ' + ltr(pack.to));
        for (const line of packLines()) add(state, 'span', line);
        if (warning()) add(state, 'span', warning().slice(3));
        const better = packs.suggest(pack);
        if (better) add(state, 'span', T('upgrade') + ' ' + packName(better));
      }
      for (const name of packs.order) {
        const p = packs.plans[name], row = add(plansBox, 'div', '', 'wai-plan');
        add(row, 'strong', packName(name));
        add(row, 'span', money(p.net) + ' netto · ' + T('perMonth'));
        add(row, 'span', p.requests + ' ' + T(p.photos ? 'requestsPhoto' : 'requests') + (p.live ? ' · ' + p.live + ' ' + T('liveMin') : ''));
      }
      add(plansBox, 'small', T('planNote'));
    }
    // Conversations of the people in this workshop: the owner sees all, everyone else the own ones.
    const boss = () => typeof isWorkshopOwner === 'function' && isWorkshopOwner() === true;
    logButton.onclick = () => {
      logBox.hidden = !logBox.hidden;
      logButton.setAttribute('aria-pressed', String(!logBox.hidden));
      if (!logBox.hidden) WP.MaxiLog.show(logBox, { company, T, add, locale: lang === 'ar' ? 'ar-u-nu-latn' : lang, owner: boss(), sources: (box, list) => sourceList(box, safe(list)), alive: current });
    };
    plansButton.onclick = () => {
      plansBox.hidden = !plansBox.hidden;
      plansButton.setAttribute('aria-pressed', String(!plansBox.hidden));
      if (!plansBox.hidden) drawPlans();
    };
    // ---- Commands (js/maxi-actions.js): planned and run on this device, written only after confirmation ----
    const acts = WP.MaxiActions, call = (name, ...a) => typeof W[name] === 'function' ? W[name](...a) : undefined;
    const live = (name) => call('companyRows', name) || [];
    let box = {};
    const sandbox = {
      rows: (name) => box[name] || (box[name] = live(name).map((x) => ({ ...x }))),
      add(table, row) {
        sandbox.rows(table).push(row);
      },
      status(r, s) {
        r.status = s;
      },
      invoice() {},
      catalogue() {},
      diagnosis(row) {
        sandbox.rows('maxiDiagnosen').push(row);
      },
    };
    const sync = { customers: 'upsertCustomerCloud', appointments: 'upsertAppointmentCloud', repairs: 'upsertRepairCloud' };
    const real = {
      rows: live,
      add(table, row, detail) {
        (db[table] = db[table] || []).push(row);
        call('flushRows');
        call(sync[table], row);
        if (call('audit', 'maxi.' + table + '.create', detail) === undefined) call('save');
      },
      status(r, s) {
        call('setRepairStatus', r.id, s);
      },
      invoice(rid) {
        call('convertRepairToInvoice', rid);
      },
      catalogue(vid) {
        WP.Katalog?.open(vid);
      },
      // Kept in the repair order itself, so every device of the workshop shows it (owner 23.12.2026).
      diagnosis({ companyId: _company, repairId, ...row }) {
        const repair = live('repairs').find((r) => r.id === repairId);
        if (!repair) return;
        repair.maxiDiagnosen = [...(repair.maxiDiagnosen || []), row].slice(-50);
        call('flushRows');
        call('upsertRepairCloud', repair);
        if (call('audit', 'maxi.diagnosis.save', row.codes.join(' ')) === undefined) call('save');
      },
    };
    function actionCtx() {
      const test = setting('maxiPractice') !== false;
      return {
        lang,
        practice: test,
        store: test ? sandbox : real,
        today: call('todayISO') || new Date().toISOString().slice(0, 10),
        now: new Date().toISOString(),
        can: (section) => roleCan(section) === true,
        canEdit: call('canEdit') === true,
        companyId: company,
        userName: owner.user?.name || '',
        mechanic: call('t', 'mechanic') || 'Mechaniker',
        hourlyRate: Number(call('workshop')?.hourlyRate || setting('hourlyRate') || 100),
        newId: (prefix) => test ? 'maxi_' + crypto.randomUUID() : call('id', prefix),
        kdNr: () => test ? '' : call('nextKdNr') || '',
        orderNumber: () => test ? '' : call('nextAuftragNumber') || '',
        estimateNumber: () => test ? '' : call('nextEstimateNumber') || '',
        tecrmi: WP.MaxiSources?.open() === true,
        issued: () => call('issuedInvoices') || live('invoices').filter((x) => x.number && x.lifecycle !== 'draft'),
      };
    }
    function practiceText() {
      const test = setting('maxiPractice') !== false;
      practice.textContent = T(test ? 'practiceOn' : 'practiceOff');
      practice.setAttribute('aria-pressed', String(!test));
      dockMode.textContent = test ? '🧪' : '✍';
      dockMode.title = T(test ? 'practiceOn' : 'practiceOff');
      dockMode.setAttribute('aria-label', dockMode.title);
    }
    // A card belongs to the mode in which it was made. After a change nothing old can be confirmed any more.
    function expire() {
      const open = [...log.querySelectorAll('.wai-confirm')].filter((card) => card.querySelector('button'));
      giveUp?.();
      for (const card of open) {
        for (const b of card.querySelectorAll('button')) b.remove();
        for (const field of card.querySelectorAll('input')) field.disabled = true;
      }
      if (open.length) note(T('cardOld'));
    }
    practice.onclick = () => {
      keep('maxiPractice', setting('maxiPractice') === false);
      expire();
      box = {};
      practiceText();
    };
    // The same when the mode was changed on another device of this person and arrived with the sync (review A2, B07).
    const modeChanged = () => {
      expire();
      box = {};
      practiceText();
    };
    W.addEventListener('maxi-mode', modeChanged);
    practiceText();
    // Shows a result: an answer, or a card that must be confirmed. Returns what Maxi says during a call.
    // Values that can be corrected on a card. Enter must not send the message box below.
    function editable(card, fields) {
      const values = {};
      for (const { key, name, kind, value } of fields) {
        const row = add(card, 'label', name), field = add(row, 'input', '');
        field.type = kind;
        field.value = values[key] = value;
        field.dir = 'auto';
        field.oninput = () => { values[key] = field.value.trim(); };
        field.onkeydown = (e) => e.key === 'Enter' && e.preventDefault();
      }
      return values;
    }
    function present(result) {
      if (result.type !== 'confirm') {
        note(result.text);
        if (result.follow) {
          const more = add(log, 'button', T('saveDiag'), 'btn ghost');
          more.onclick = () => {
            more.remove();
            const next = current() && acts.plan(result.follow, actionCtx());
            if (next) present(next);
          };
        }
        return result.say || result.text;
      }
      const card = add(log, 'div', '', 'wai-confirm');
      add(card, 'strong', result.title);
      for (const line of result.lines) add(card, 'div', line);
      const values = editable(card, result.fields || []), mode = setting('maxiPractice') !== false;
      if (result.note) add(card, 'small', result.note);
      add(card, 'small', T(setting('maxiPractice') !== false ? 'practiceOn' : 'practiceOff') + (isLive ? '' : ' · ' + T('localNote')));
      const yes = add(card, 'button', T('confirm'), 'btn primary'), no = add(card, 'button', T('cancel'), 'btn ghost');
      const finish = (text) => {
        yes.remove();
        no.remove();
        if (current()) note(text);
      };
      yes.onclick = () => {
        if (!current()) return;
        const action = { ...result.action, args: { ...result.action.args, ...values } };
        if (mode !== (setting('maxiPractice') !== false)) return finish(T('cardOld'));
        if (values.name === '') return card.querySelector('input')?.focus();
        yes.disabled = true;
        const done = acts.apply(action, actionCtx());
        finish(done.text);
        if (done.ok && done.customerId && setting('maxiPractice') === false && typeof W.editCustomer === 'function') {
          add(log, 'button', '✏️ ' + T('edit'), 'btn ghost').onclick = () => W.editCustomer(done.customerId);
        }
      };
      no.onclick = () => finish(T('cancelled'));
      return result.title + ' ' + T('confirmScreen');
    }
    // A recognised command never goes to the server. Reading answers at once, writing shows a card first.
    function command(message, fixed) {
      const ctx = actionCtx();
      const intent = acts.parse(message, { vehicles: ctx.store.rows('vehicles'), customers: ctx.store.rows('customers') }, ctx.today);
      const result = intent && acts.plan(intent, ctx);
      if (!result) return false;
      // Nothing found on this device: the assistant knows the conversation and answers, instead of "nothing found".
      // The same when the message leaves something out: it may have been said before.
      if (isLive && !fixed && WP.MaxiLog && (result.type === 'ask' || acts.empty(result, lang))) return false;
      // "My car has a fault" is no search. Without a hit the assistant answers, a number plate stays on the device.
      if (isLive && intent.tool === 'vehicle_find' && acts.empty(result, lang) && !/\p{L}{1,3}[- ]\p{L}{1,2}[- ]?\d{1,4}/u.test(message)) return false;
      if (intent.tool === 'vehicle_find' && acts.empty(result, lang) && shop?.similar(message, live('vehicles')).length) {
        flush();
        if (!relayed) add(log, 'div', message, 'wai-q');
        input.value = '';
        return nearNote(message);
      }
      flush();
      const mark = log.children.length;
      if (!relayed) add(log, 'div', message, 'wai-q');
      input.value = '';
      aloud(present(result));
      if (!(isLive && WP.MaxiLog)) for (const el of [...log.children].slice(mark)) el.dataset.local = '1';
      // The built-in table answers at once, then the assistant looks the same fault up on the web.
      if (isLive && !phone.active() && intent.tool === 'diagnose' && result.type === 'answer' && intent.args.codes.length) ask(webQuestion(message, intent.args, ctx));
      if (intent.tool === 'vehicle_find' && intent.args.vehicleId && shop?.engine) return engineNote(intent.args.vehicleId).then(() => true);
      return true;
    }
    // Under a car of the workshop: its engine codes from the catalogue.
    async function engineNote(id) {
      const codes = await shop.engine(live('vehicles').find((v) => v.id === id), shopCall).catch(() => '');
      if (codes && current()) note(T('engineCodes') + '\n' + codes);
    }
    // Codes, vehicle type and the described symptoms. Plate, VIN and owner stay on this device.
    function webQuestion(message, args, ctx) {
      const v = ctx.store.rows('vehicles').find((x) => x.id === args.vehicleId);
      const type = v ? [v.make, v.model, String(v.year || v.firstRegistration || '').match(/\d{4}/)?.[0], v.engine_displacement_cm3 && v.engine_displacement_cm3 + ' cm3', v.engine_power_kw && v.engine_power_kw + ' kW', v.fuel_type].filter(Boolean).join(' ') : '';
      let text = message;
      if (v?.plate) text = text.replace(v.plate, ' ');
      text = text.replace(/(?<!\p{L})\p{L}{1,3}[- ]\p{L}{1,2}[- ]?\d{1,4}(?!\d)/gu, ' ').replace(/ {2,}/g, ' ').trim();
      return T('webAsk') + ' ' + [args.codes.join(', '), type, text].filter(Boolean).join(' · ');
    }
    // Trouble codes from a photo or report of the scan tool, read on this device (owner 22.12.2026).
    async function fileText(f) {
      if (f.type === 'text/plain') return f.text();
      if (WP.maxiOcr) return WP.maxiOcr(f);
      const picture = f.type === 'application/pdf' ? await WP.pdfToImage(f) : f;
      await WP.loadOcr();
      return (await W.Tesseract.recognize(picture, 'eng'))?.data?.text || '';
    }
    function offerScan(f) {
      const scan = add(log, 'button', T('readCodes'), 'btn ghost');
      scan.onclick = async () => {
        scan.disabled = true;
        scan.textContent = T('reading');
        let text = '';
        try {
          text = await fileText(f);
        } catch { /* nothing recognised */ }
        if (!current()) return;
        scan.remove();
        const codes = WP.MaxiDiagnose.readCodes(text);
        if (!codes.length || !command(codes.join(' '))) note(T('noCodes'));
      };
    }
    // Registration paper (owner 23.12.2026): the program's own scan wizard reads it, the user checks the fields,
    // then customer and vehicle are saved with the usual matching. The vehicle is remembered for the next wish.
    let lastVehicle = null, wanted = null;
    function offerSchein(f) {
      paper = f;
      sheet.hidden = false;
      if (WP.OCR?.read || WP.maxiPaper) note(T('scheinHint'));
    }
    const readPaper = async (f) => WP.maxiPaper ? WP.maxiPaper(f) : WP.OCR.read(WP.pdfToImage ? await WP.pdfToImage(f) : f);
    async function registerPaper(name) {
      const wait = add(log, 'div', T('scheinReading'), 'wai-a'), papers = WP.MaxiSchein;
      let f = null;
      try {
        f = papers.form(await readPaper(paper) || {});
      } catch { /* not readable */ }
      if (!current()) return;
      wait.remove();
      if (!f || !papers.usable(f)) {
        note(T('scheinFail'));
        return aloud(T('scheinFail'));
      }
      // "Take the plate as the name": the user's word counts more than a name in the shadow of a photo.
      if (name) f.owner_name = name;
      const d = papers.decide(f, live('customers'), live('vehicles'), WP.ScheinEngine);
      const card = add(log, 'div', '', 'wai-confirm');
      add(card, 'strong', T('scheinAsk'));
      if (d.customer) add(card, 'div', T('knownCustomer') + ': ' + d.customer.name + (f.address ? ' · ' + f.address : ''));
      else {
        // A new customer can be corrected before saving.
        const values = editable(card, [{ key: 'owner_name', name: T('newCustomer'), kind: 'text', value: f.owner_name || '' }, { key: 'address', name: T('address'), kind: 'text', value: f.address || '' }]);
        card.addEventListener('input', () => Object.assign(f, values));
      }
      add(card, 'div', T(d.vehicle ? 'knownVehicle' : 'newVehicle'));
      add(card, 'div', [f.license_plate, f.brand, f.model, f.first_registration].filter(Boolean).map(ltr).join(' · '));
      add(card, 'div', ltr(['VIN ' + (f.vin || '–'), 'HSN/TSN ' + (f.hsn || '–') + '/' + (f.tsn || '–')].join(' · ')));
      add(card, 'small', T('scheinCheck'));
      const test = setting('maxiPractice') !== false;
      add(card, 'small', T(test ? 'practiceOn' : 'practiceOff'));
      const yes = add(card, 'button', T('confirm'), 'btn primary'), no = add(card, 'button', T('cancel'), 'btn ghost');
      const done = (text) => {
        yes.remove();
        no.remove();
        if (!current()) return;
        note(text);
        phone.tell('The user tapped the card. On the screen: ' + text);
        memo.push('Maxi: ' + text);
      };
      yes.onclick = async () => {
        if (!current() || yes.disabled) return;
        yes.disabled = no.disabled = true;
        if (test !== (setting('maxiPractice') !== false)) return done(T('cardOld'));
        if (test) return done(T('scheinPractice'));
        if (call('canEdit') !== true || roleCan('customers') !== true || roleCan('vehicles') !== true) return done(T('denied'));
        const saved = await WP.ScheinWizard.executeSave({ form: f, vehicleDecision: d.vehicleDecision, customerDecision: d.customerDecision });
        lastVehicle = saved.vehicle.id;
        paper = null;
        sheet.hidden = true;
        done(T('scheinDone') + ' ' + [saved.customer.name, saved.vehicle.plate, saved.vehicle.make, saved.vehicle.model].filter(Boolean).join(' · '));
      };
      no.onclick = () => done(T('cancelled'));
      aloud(T('scheinAsk') + ' ' + T('confirmScreen'));
    }
    // ---- Files (js/maxi-datei.js, supabase/functions/maxi-voice/datei.mjs) ----
    // One file at a time to the service: what is it, and what stands where. A long list goes in parts.
    async function understand(c, f, message, tell) {
      const pieces = c.sheets ? [sheets.sample(c.sheets)] : c.pages || sheets.parts(c.text);
      let got = null, wish = null, steps = 0;
      const one = async (i) => {
        const photo = c.pages && await small(pieces[i]);
        for (let n = 0, full = 0; n < 3; n++) {
          const body = new FormData(), id = crypto.randomUUID();
          // Ten further steps belong to one wish.
          const under = wish && steps < 10 ? wish : null;
          if (under) steps++;
          else [wish, steps] = [id, 0];
          const parts = { action: 'read', company_id: company, request_id: id, lang, message: (message || T('paperWhat')).slice(0, 1500), name: f.name.slice(0, 200), doc: photo ? '' : pieces[i], expect: got?.kind === 'customers' ? 'customers' : '', part: under ? '1' : '', parent: under || '' };
          for (const [k, v] of Object.entries(parts)) if (v) body.set(k, v);
          if (photo) body.set('file', photo, 'seite.jpg');
          const r = await voiceCall(body).catch(() => null);
          if (!current() || halted) return null;
          if (r?.kind) return r;
          if (!under) wish = null; // a wish that failed carries no further steps
          if (r?.problem === 'limit' && full++ < 8) {
            // Ten requests a minute (0029): many files wait their turn, none is left out.
            n--;
            await new Promise((next) => setTimeout(next, WP.maxiWait ?? 9000));
            if (!current() || halted) return null;
          } else if (r?.problem && r.problem !== 'unavailable') return { problem: r.problem };
        }
        return { problem: 'fileFail' }; // a list with a hole is not entered
      };
      // The first part says what the file is. The rest of a long list goes two parts at a time, kept in order.
      for (let i = 0; i < pieces.length;) {
        const both = got?.kind === 'customers' && !phone.active() && i + 1 < pieces.length ? 2 : 1;
        if (pieces.length > 1) tell(i + both, pieces.length);
        for (const data of await Promise.all(Array.from({ length: both }, (_, k) => one(i + k)))) {
          if (!data || data.problem) return data;
          if (!got) got = data;
          else {
            got.records.push(...data.records);
            got.extra.push(...data.extra);
            for (const [k, v] of Object.entries(data.vehicle)) got.vehicle[k] ||= v;
          }
        }
        i += both;
        if (got.kind !== 'customers' && !(c.pages && got.kind === 'vehicle' && i < 4)) break;
      }
      return got;
    }
    // A question about the files that are kept with a vehicle (owner 25.12.2026 23:04: "read it without opening it on
    // my screen, all pages, and analyse it"). The files are fetched and read here, page by page, nothing opens.
    async function fileAnswer(which, question) {
      const v = shop?.vehicleIn(which + ' ' + question, live('vehicles')) || live('vehicles').find((x) => x.id === lastVehicle);
      if (!v) return 'NOT DONE: which vehicle? Name its number plate in the command.';
      const kept = (v.factoryData?.files || []).slice(-3);
      if (!kept.length) return 'No file is kept with ' + (v.plate || v.vin) + '. Ask the user to put the file into the conversation.';
      const wait = add(log, 'div', T('fileReading'), 'wai-a'), out = [];
      try {
        for (const k of kept) {
          const blob = await call('receiptFile', k.ref);
          if (!current()) return 'The page was closed.';
          if (!blob) {
            out.push(k.name + ': could not be fetched.');
            continue;
          }
          const c = await sheets.open(new File([blob], k.name, { type: k.type || blob.type })).catch(() => null);
          if (!c) {
            out.push(k.name + ': could not be read.');
            continue;
          }
          const text = c.sheets ? sheets.sample(c.sheets) : c.text || '', pieces = c.pages || Array.from({ length: Math.min(6, Math.ceil(text.length / 22000)) }, (_, i) => text.slice(i * 22000, (i + 1) * 22000 + 500));
          const answers = [];
          for (let i = 0; i < pieces.length; i++) {
            wait.textContent = T('fileReading') + ' ' + ltr(k.name + (pieces.length > 1 ? ' ' + (i + 1) + ' / ' + pieces.length : ''));
            const photo = c.pages && await small(pieces[i]), body = new FormData();
            const parts = { action: 'read', company_id: company, request_id: crypto.randomUUID(), lang, message: question.slice(0, 1400), name: k.name.slice(0, 200), doc: photo ? '' : pieces[i] };
            for (const [key, x] of Object.entries(parts)) if (x) body.set(key, x);
            if (photo) body.set('file', photo, 'seite.jpg');
            const r = await voiceCall(body).catch(() => null);
            if (!current()) return 'The page was closed.';
            answers.push(r?.kind ? r.answer || 'nothing about this in this part' : 'this part could not be read');
          }
          const size = c.pages ? pieces.length + (c.more ? ' of more' : '') + ' scanned pages' : c.lines ? c.lines.length + ' lines of text, complete' : 'the table';
          out.push('FILE ' + k.name + ' (read: ' + size + (text.length > 6 * 22000 ? ', only the first part of a very long file' : '') + '):\n' + answers.join('\n'));
        }
      } finally {
        wait.remove();
      }
      readPack();
      return 'Read from the files kept with ' + (v.plate || v.vin) + ', nothing was opened on the screen and nothing was changed. Answer the user from this, and say plainly when something is not in the files.\n' + out.join('\n').slice(0, 4500);
    }
    let lastFiles = [];
    async function readFiles(message, all, silent) {
      lastFiles = all;
      // Reading takes some seconds: Maxi knows at once that the file has arrived.
      if (!silent) phone.tell('The user has just put ' + all.length + ' file(s) into the conversation: ' + all.map((f) => f.name).join(', ').slice(0, 300) + '. The program is reading now, all pages, this takes some seconds. If the user asks, say that the file has arrived and is being read. Never say that it has not arrived.');
      looking = true;
      halted = false;
      if (!pending) flush();
      if (!silent) {
        for (const f of all) if (f !== paper) {
          const url = URL.createObjectURL(f), doc = add(log, 'a', '📄 ' + f.name, 'wai-doc');
          urls.push(url);
          doc.href = url;
          doc.target = '_blank';
          doc.rel = 'noopener';
        }
        if (message) add(log, 'div', message, 'wai-q');
      }
      const wait = add(log, 'div', T('fileReading'), 'wai-a'), mark = log.children.length, rows = [], cars = [], later = [], other = {}, spare = [];
      let shopData = null;
      let hidden = '';
      // "Read all files and enter everything" is an order, not a question: plain tables are then read here at once, and
      // no remark of the service per file (it sees one file at a time and would say that the others are missing).
      // A question or a restriction ("only the customers") goes to the service with every file.
      const order = /سج[ًّ]*ل|حط|ضيف|[أا]ضف|نز[ّ]?ل|[أا]دخل|دخ[ّ]ل|استورد|احفظ|عب[ّ]?ي|ein(?:zu|ge)?trag|\btrag(?:e|en|t)?\b.*\bein\b|erfass|import|übernehm|anleg|speicher|aufnehm|\b(?:enter|save|add|register)\b|kaydet|ekle|sačuvaj|unesi|сохрани|внеси|zapisz|wprowad|guarda|registra/i.test(message || '') &&
        !/[?؟]|\b(?:nur|ohne|nicht|kein\w*|only|except|without|not)\b|بس|ماعدا|ما عدا|بدون|لا ت/i.test(message);
      send.disabled = true;
      stop.hidden = false;
      if (!phone.active()) setState('thinking');
      // Two files at a time (the server takes two requests of one person), one beside a voice conversation.
      // What was read is worked through below in the order of the files.
      const reads = [];
      let next = 0, ready = 0;
      const progress = () => wait.textContent = T('fileReading') + (all.length > 1 ? ' ' + ltr(ready + ' / ' + all.length) : '');
      const readOne = async (f) => {
        let c = null, got = null, problem = '';
        try {
          c = await sheets.open(f);
          // A page of a maker's catalogue: its long equipment list is read here, every value of the page by the service,
          // which knows the pages of all makers. Without the service what was read here counts.
          const maker = sheets.pl24(c);
          if (maker) {
            const read = await understand(c, f, message, () => {});
            if (!current()) return null;
            got = { kind: 'vehicle', answer: '', extra: read?.kind === 'vehicle' ? read.extra : [], data: maker.data, vehicle: { ...maker.vehicle, ...(read?.kind === 'vehicle' ? read.vehicle : {}) } };
            for (const [k, v] of Object.entries(maker.vehicle)) got.vehicle[k] ||= v;
          }
          // Plain headings need no service. Every sheet must be understood, else the service looks at all of them.
          const maps = c.sheets?.map((x) => sheets.tableOf(x.rows));
          if (maps?.length && maps.every((m) => m?.sure) && (!message || order)) got = { kind: 'customers', answer: '', tables: maps.map((m, i) => ({ sheet: i, ...m })), records: [] };
          got ||= await understand(c, f, message, (i, n) => wait.textContent = T('fileReading') + ' ' + ltr(i + ' / ' + n));
          if (got?.problem) problem = got.problem;
          else if (maps && got?.tables) got.tables = got.tables.map((t) => sheets.agree(t, maps[t.sheet]));
          if (!problem && got?.kind === 'customers' && c.sheets && !got.tables.length && (c.sheets.reduce((n, x) => n + x.rows.length, 0) > 40 || !got.records.length)) {
            // It saw only the beginning and named no columns: single entries would leave the rest out. The headings that
            // the program knows help, else the whole table is read like a printed list.
            got.tables = maps.flatMap((m, i) => (m ? [{ sheet: i, ...m }] : []));
            got.records = [];
            if (!got.tables.length) {
              got = await understand({ text: c.sheets.flatMap((x) => x.rows.map((r) => r.filter(Boolean).join(' | '))).join('\n') }, f, message, (i, n) => wait.textContent = T('fileReading') + ' ' + ltr(i + ' / ' + n));
              if (got?.problem) problem = got.problem;
            }
          }
        } catch (e) {
          console.error('datei', e);
          problem = 'fileFail';
        }
        ready++;
        if (all.length > 1) progress();
        return { c, got, problem };
      };
      const worker = async () => {
        while (next < all.length && current() && !halted) {
          const at = next++;
          reads[at] = await readOne(all[at]);
        }
      };
      if (all.length > 1) progress();
      await Promise.all(phone.active() || all.length < 2 ? [worker()] : [worker(), worker()]);
      for (let at = 0; at < all.length; at++) {
        const f = all[at], { c, got, problem } = reads[at] || {};
        if (!current()) return true;
        if (halted) break;
        if (problem || !got) {
          note(f.name + ': ' + (T(problem) || T('fileFail')));
          continue;
        }
        if (c.more) note(T('filePages'));
        if (got.answer && (got.kind === 'other' || message && !order)) note(got.answer);
        if (got.kind === 'customers') {
          for (const t of got.tables) if (c.sheets?.[t.sheet]) {
            // One by one: a list of many thousand lines is too long for a single call.
            const into = !t.type || t.type === 'customers' ? rows : other[t.type] ||= [];
            for (const r of sheets.take(c.sheets[t.sheet].rows, t)) into.push(r);
            spare.push(...sheets.spare(c.sheets[t.sheet].rows, t));
          }
          rows.push(...got.records);
        } else if (got.kind === 'workshop') shopData = { ...shopData, ...got.workshop };
        else if (got.kind === 'vehicle') cars.push([got, f]);
        else if (got.kind !== 'other') later.push([got.kind, f]);
        if (got.kind !== 'customers') hidden += '\n📄 ' + f.name + ': ' + (got.kind === 'vehicle' ? JSON.stringify({ ...got.vehicle, extra: got.extra }) : String(c.text || '')).slice(0, 3000);
      }
      wait.remove();
      looking = false;
      controls();
      if (!phone.active()) setState('idle');
      if (halted) {
        note(T('stepStop'));
        return true;
      }
      // A data sheet of a vehicle that only comes with the list of the same message waits for that list (test workshop
      // 26.12.2026: it was offered as a new vehicle although it stood in the list beside it).
      const coming = rows.length ? sheets.plan(rows, { customers: [], vehicles: [] }, (kind, x) => ({ id: W.id(kind), companyId: company, ...x })).vehicles : [], waiting = [];
      for (const [got, f] of cars) {
        const info = sheets.vehicle(got.vehicle), hit = sheets.find(info, live('vehicles'), message).length ? [] : sheets.find(info, coming, '');
        if (hit.length === 1) {
          waiting.push([got, f, hit[0].plate || hit[0].vin]);
          continue;
        }
        await carFile(got, f, message);
        if (!current()) return true;
      }
      if (rows.length || Object.keys(other).length || shopData) await listCard(rows, other, shopData, waiting, spare);
      // Papers with a way of their own: the program's reader and its form.
      for (const [kind, f] of later.slice(0, 1)) {
        paper = lastPaper = f;
        sheet.hidden = false;
        await carryOut({ registration: 'Fahrzeugschein: Kunde und Fahrzeug anlegen', purchase: 'Lieferantenrechnung erfassen', expense: 'Beleg als Ausgabe erfassen' }[kind]);
        if (!current()) return true;
      }
      readPack();
      const text = shownSince(mark - 1);
      if (!silent) {
        keepEntry({ channel: 'work', question: '📄 ' + all.map((f) => f.name).join(', ') + (message ? ' · ' + message : ''), answer: (text + hidden).slice(0, 6000) });
        turns.push({ q: (message || all[0].name).slice(0, 900), a: text.slice(0, 900) });
      }
      phone.tell('The user has sent a file. The program has read it and entered what belongs into the records by itself, the result stands on the screen. Do not read values or lists aloud. Say in one short sentence what was done, and name only what needs his decision (a difference, a card to confirm, a vehicle that was not found). On the screen: ' + text.slice(0, 2500));
      log.scrollTop = log.scrollHeight;
      return true;
    }
    const FIELD = { plate: 'plate', make: 'make', model: 'model', year: 'year', firstRegistration: 'firstReg', engine: 'engineCode', engine_power_kw: 'powerKw', engine_displacement_cm3: 'displacement', fuel_type: 'fuel', km: 'km', paint: 'paintCode', gearboxCode: 'gearboxCode', brakeCodeFront: 'brakeCodeFront', brakeCodeRear: 'brakeCodeRear', seats: 'seats', maxWeight: 'maxWeight', vehicleClass: 'vClass', ratedRpm: 'ratedRpm', nextServiceKm: 'nextService' };
    const IDENT_NAME = { engineNumber: ['Motornummer', 'رقم المحرك'], modelCode: ['Modell-Code', 'كود الموديل'], bodyCode: ['Karosserie', 'الهيكل'], trimCode: ['Polster / Innenausstattung', 'كود الفرش'], productionDate: ['Produktionsdatum', 'تاريخ الإنتاج'] };
    const mayCars = () => call('canEdit') === true && roleCan('vehicles') === true;
    async function carFile(got, f, message) {
      const info = sheets.vehicle(got.vehicle), hits = sheets.find(info, live('vehicles'), message);
      const label = (v) => ltr([v.plate, v.make, v.model, v.vin].filter(Boolean).join(' · '));
      if (hits.length === 1) return saveCar(hits[0].id, info, got, f);
      const card = add(log, 'div', '', 'wai-confirm');
      add(card, 'strong', T(hits.length ? 'fileWhich' : 'fileNoCar'));
      if (!hits.length) add(card, 'div', label(info) || f.name);
      for (const v of hits.slice(0, 12)) {
        const b = add(card, 'button', label(v), 'btn');
        b.onclick = () => {
          card.remove();
          saveCar(v.id, info, got, f);
        };
      }
      if (hits.length) return;
      const b = add(card, 'button', T('fileNewCar'), 'btn primary');
      b.onclick = async () => {
        if (!current() || b.disabled) return;
        if (!mayCars()) return note(T('denied'));
        if (setting('maxiPractice') !== false) return note(T('filePractice'));
        b.disabled = true;
        // It may have come into the program meanwhile (a list confirmed below, another device): never a second one.
        const there = sheets.find(info, live('vehicles'), '');
        if (there.length === 1) {
          card.remove();
          return saveCar(there[0].id, info, got, f);
        }
        const kept = await call('uploadVehicleFile', f).catch(() => null);
        if (!current()) return;
        if (!kept) note(T('fileNotKept'));
        card.remove();
        leave();
        // The usual window, filled: the user names the customer and saves.
        call('vehicleModal', { ...info, factoryData: sheets.data(null, got, kept) });
      };
    }
    async function saveCar(id, info, got, f) {
      const find = () => live('vehicles').find((x) => x.id === id), name = (k) => FIELD[k] && call('t', FIELD[k]) || { nextHu: 'HU', vin: 'FIN', tireAxle1: '15.1', tireAxle2: '15.2', emissionClass: '14', emissionCode: '14.1', unladenWeight: 'G' }[k] || k.toUpperCase();
      if (!find()) return;
      if (!mayCars()) return note(T('denied'));
      const test = setting('maxiPractice') !== false, had = (find().factoryData?.files || []).some((x) => x.name === f.name && x.size === f.size);
      const kept = test || had ? null : await call('uploadVehicleFile', f).catch((e) => (console.error('datei', e), null));
      if (!current()) return;
      const v = find(); // the account may have brought a newer copy meanwhile
      if (!v) return;
      const was = v.factoryData?.ident || {}, next = sheets.data(v.factoryData, got, null), more = sheets.IDENT.filter((k) => next.ident?.[k] && !was[k]).map((k) => IDENT_NAME[k][lang === 'ar' ? 1 : 0] + ': ' + ltr(next.ident[k]));
      if (next.productionDate && !v.factoryData?.productionDate) more.push(IDENT_NAME.productionDate[lang === 'ar' ? 1 : 0] + ': ' + ltr(next.productionDate));
      const { put, differs } = sheets.fill(v, info), said = [T('fileCar') + ' ' + ltr([v.plate, v.make || put.make, v.model || put.model].filter(Boolean).join(' · '))];
      const list = Object.entries(put).filter(([k]) => k !== 'kba').map(([k, x]) => name(k) + ': ' + ltr(x)).concat(more);
      said.push(list.length ? T('fileFilled') + ' ' + list.join(lang === 'ar' ? '، ' : ', ') : T('fileNothing'));
      // What the user will look for and the file did not give: said at once, so that nobody searches for it.
      const none = ['engine', 'firstRegistration', 'engine_power_kw', 'engine_displacement_cm3'].filter((k) => !String({ ...v, ...put }[k] || '').trim() && !info[k]).map(name);
      if (none.length) said.push('ℹ️ ' + T('fileMissing') + ' ' + none.join(lang === 'ar' ? '، ' : ', '));
      if (differs.length) said.push('⚠ ' + T('fileDiffers') + ' ' + differs.map(([k, a, b]) => name(k) + ' ' + ltr(a + ' ≠ ' + b)).join(lang === 'ar' ? '، ' : ', '));
      if (test) return note([...said.slice(1), T('filePractice')].join('\n'));
      if (put.km) put.km = +put.km;
      Object.assign(v, put, { factoryData: sheets.data(v.factoryData, got, kept), updatedAt: new Date().toISOString() });
      call('save');
      call('upsertVehicleCloud', v);
      call('audit', 'vehicle.file', (v.plate || v.vin || '') + ' ' + f.name);
      lastVehicle = v.id;
      said.push(T(kept || had ? 'fileKept' : 'fileNotKept'));
      note(said.join('\n'));
      leave();
      call('openVehicle', v);
    }
    // Customers with their vehicles from another program. Counted and shown first, one tap enters all of them.
    // Everything else a workshop keeps comes on the same card (owner 26.12.2026 00:15): staff and pay, expenses, invoices of
    // suppliers, stock, appointments, repair orders, and the data of the workshop itself.
    const BOOKS = { employees: ['👷', 'Mitarbeiter', 'موظفين', 'employees'], expenses: ['💶', 'Ausgaben', 'مصروفات', 'expenses'], purchases: ['🧾', 'Lieferantenrechnungen', 'فواتير موردين', 'purchases'], stock: ['📦', 'Lagerartikel', 'قطع بالمخزن', 'inventory'],
      appointments: ['📅', 'Termine', 'مواعيد', 'appointments'], repairs: ['🔧', 'Aufträge', 'طلبات شغل', 'repairs'],
      invoices: ['🗄', 'alte Kundenrechnungen (Archiv)', 'فاتورة زبون قديمة (أرشيف)', 'oldInvoices'],
      tyres: ['🛞', 'eingelagerte Reifensätze', 'طقم إطارات بالمستودع', 'tyreSets'] };
    const SHOP = { name: 'workshopName', owner: 'workshopOwner', address: 'workshopAddress', phone: 'workshopPhone', email: 'workshopEmail', taxNo: 'workshopSteuerNr', vatId: 'workshopTaxId' };
    const L = (de, ar) => (lang === 'ar' ? ar : de);
    async function listCard(rows, other = {}, shopData = null, waiting = [], spare = []) {
      const make = (kind, x) => ({ id: W.id(kind), companyId: company, ...x, updatedAt: new Date().toISOString() });
      const plan = () => sheets.plan(rows, { customers: live('customers'), vehicles: live('vehicles') }, make);
      const p = plan(), n = (x) => ltr(x.toLocaleString('de-DE'));
      // Staff lives in the account only: who is there already is asked once.
      const staff = other.employees ? (await sb.from('wp_employees').select('name').eq('company_id', company).then((r) => r.data, () => null)) || [] : [];
      if (!current()) return;
      const sheetsNow = async () => {
        for (const [got, f] of waiting) if (current()) await carFile(got, f, '');
      };
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
      const books = (cars, now) => Object.fromEntries(Object.keys(BOOKS).filter((k) => other[k]?.length).map((k) => [k, sheets.book(k, other[k], k === 'employees' ? staff : live(BOOKS[k][3]), cars, make, today, { customers: [...live('customers'), ...now.customers.filter((c) => !db.customers.includes(c))], numbers: now.numbers })]));
      const b = books([...live('vehicles'), ...p.vehicles], p);
      // Data of the workshop: only what is still empty. Rate and margin only while no invoice was written here.
      const shopPut = () => {
        const w = call('workshop') || {}, put = {};
        for (const [k, key] of Object.entries(SHOP)) if (shopData?.[k] && !String(w[key] || '').trim()) put[key] = shopData[k];
        if (!live('invoices').length) {
          const rate = sheets.amount(shopData?.hourlyRate), margin = sheets.amount(shopData?.markup);
          if (rate > 0 && rate !== Number(w.hourlyRate)) put.hourlyRate = rate;
          if (margin >= 0 && margin !== null && margin <= 500 && margin !== Number(w.partsMarkup)) put.partsMarkup = margin;
        }
        return put;
      };
      const sp = shopData ? shopPut() : {};
      const warn = [[p.known, 'fileKnown'], [p.fills.length + p.links.length, 'fileFills'], [p.loose, 'fileLoose'], [p.bad, 'fileBad'], [p.odd, 'fileOdd']].filter(([x]) => x);
      const bookLines = Object.entries(b).map(([k, o]) => BOOKS[k][0] + ' ' + n(o.add.length) + ' ' + L(BOOKS[k][1], BOOKS[k][2]) +
        (o.fill?.size ? ' · ➕ ' + n(o.fill.size) + ' ' + L('werden ergänzt (Lagerplatz, EAN, Hersteller)', 'بينضافلهم مكان الرف وEAN والشركة') : '') + (o.skip ? ' · ✓ ' + n(o.skip) + ' ' + L('schon vorhanden', 'موجودين من قبل') : '') + (o.bad ? ' · ⚠ ' + n(o.bad) + ' ' + L('Zeilen unbrauchbar', 'أسطر ناقصة') : '') +
        (o.lost.length ? ' · ⚠ ' + L('kein Fahrzeug mit Kennzeichen: ', 'ما في سيارة بهاللوحة: ') + ltr([...new Set(o.lost)].slice(0, 6).join(', ')) : ''));
      if (b.invoices?.add.length) bookLines.push('🔒 ' + L('Archiv: nur zum Nachlesen, mit den alten Nummern. Zählt nicht zu Umsatz, offenen Posten oder Steuer.', 'الأرشيف للقراءة بس، بأرقامها القديمة. ما بيدخل بالمبيعات ولا بالمبالغ المفتوحة ولا بالضريبة.'));
      for (const o of Object.values(b)) {
        if (o.why.length) bookLines.push('⚠ ' + L('Unbrauchbar: ', 'ناقصة: ') + ltr(o.why.join(' ‖ ') + (o.bad > o.why.length ? ' …' : '')));
        if (o.differ.length) bookLines.push('⚠ ' + L('Gleiche Nummer mit anderem Betrag, nur der erste Eintrag zählt: ', 'نفس الرقم بمبلغ مختلف، انحسب أول سطر بس: ') + ltr([...new Set(o.differ)].slice(0, 6).join(', ')));
      }
      if (p.oddOnes.length) bookLines.push('⚠ ' + L('Fahrgestellnummer prüfen: ', 'راجع رقم الشاسيه: ') + ltr(p.oddOnes.slice(0, 5).join(' ‖ ')));
      if (p.clash.length) bookLines.push('⚠ ' + L('Kundennummer zweimal für verschiedene Personen, beide angelegt: ', 'رقم زبون مكرر لشخصين مختلفين، انضافوا التنين: ') + ltr([...new Set(p.clash)].slice(0, 6).join(', ')));
      if (spare.length) bookLines.push('ℹ ' + L('Spalten ohne Feld im Programm, nicht übernommen: ', 'أعمدة ما إلها خانة بالبرنامج وما نزلت: ') + ltr([...new Set(spare)].slice(0, 15).join(', ')));
      const shopLines = Object.entries(sp).map(([k, x]) => (({ hourlyRate: L('Stundensatz', 'سعر الساعة'), partsMarkup: L('Aufschlag auf Teile %', 'نسبة الربح على القطع %'), workshopOwner: L('Inhaber', 'صاحب الورشة'), workshopSteuerNr: L('Steuernummer', 'الرقم الضريبي'), workshopTaxId: L('USt-IdNr.', 'رقم ضريبة المبيعات') })[k] || call('t', { workshopName: 'wsLegal', workshopAddress: 'address', workshopPhone: 'phone', workshopEmail: 'email' }[k] || '') || k.replace('workshop', '')) + ': ' + ltr(String(x)));
      const named = String(shopData?.name || '').trim(), here = String((call('workshop') || {}).workshopName || '').trim();
      const nameLine = named && here && named.toLowerCase() !== here.toLowerCase() ? '🏠 ' + L('Name in der Datei: ', 'الاسم بالملف: ') + ltr(named) + ' · ' + L('im Programm bleibt: ', 'بالبرنامج بيضل: ') + ltr(here) : '';
      const some = Object.values(b).some((o) => o.add.length || o.fill?.size) || shopLines.length;
      if (!p.customers.length && !p.vehicles.length && !p.fills.length && !p.links.length && !some) {
        note([T('fileNone'), ...warn.map(([x, k]) => n(x) + ' ' + T(k)), ...bookLines].join('\n'));
        return sheetsNow();
      }
      const card = add(log, 'div', '', 'wai-confirm');
      add(card, 'strong', T('fileList'));
      // Into which workshop: a list for a test workshop must never land in the real one unnoticed.
      add(card, 'div', '🏠 ' + (lang === 'ar' ? 'بتنزل على ورشة: ' : 'Wird eingetragen in Werkstatt: ') + String(owner.company?.name || company));
      if (rows.length) add(card, 'div', '👤 ' + n(p.customers.length) + ' ' + T('fileNewCust') + '  ·  🚗 ' + n(p.vehicles.length) + ' ' + T('fileNewCars'));
      for (const line of bookLines) add(card, 'div', line);
      if (shopLines.length) add(card, 'div', '🏠 ' + L('Daten der Werkstatt: ', 'بيانات الورشة: ') + shopLines.join(lang === 'ar' ? '، ' : ', '));
      if (nameLine) add(card, 'div', nameLine);
      for (const [, f, name] of waiting) add(card, 'div', '📄 ' + ltr(f.name) + ' ← ' + L('kommt danach in das Fahrzeug ', 'بينزل بعدها جوّا السيارة ') + ltr(name));
      for (const [x, k] of warn) add(card, 'div', (/Bad|Odd|Loose/.test(k) ? '⚠ ' : '✓ ') + n(x) + ' ' + T(k));
      const box = add(card, 'div', '', 'wai-list');
      for (const c of p.customers.slice(0, 200)) {
        const own = p.vehicles.filter((v) => v.customerId === c.id);
        add(box, 'div', [c.name, c.phone, c.address].filter(Boolean).join(' · ') + own.map((v) => '\n   🚗 ' + ltr([v.plate, v.make, v.model, v.vin].filter(Boolean).join(' · '))).join(''));
      }
      if (!p.customers.length) for (const v of p.vehicles.slice(0, 200)) add(box, 'div', '🚗 ' + ltr([v.plate, v.make, v.model, v.vin].filter(Boolean).join(' · ')));
      if (p.customers.length > 200) add(box, 'div', '…');
      const test = setting('maxiPractice') !== false;
      add(card, 'small', T(test ? 'practiceOn' : 'practiceOff'));
      const yes = add(card, 'button', T('confirm'), 'btn primary'), no = add(card, 'button', T('cancel'), 'btn ghost');
      // Practice is on in every new workshop: what was read must not be lost, one tap ends practice and enters it.
      const real = test ? add(card, 'button', L('Probemodus ausschalten und eintragen', 'طفّي وضع التدريب واحفظ'), 'btn ghost') : null;
      const done = (text) => {
        yes.remove();
        no.remove();
        real?.remove();
        note(text);
        phone.tell('The user tapped the card. On the screen: ' + text);
        memo.push('Maxi: ' + text);
      };
      no.onclick = () => {
        done(T('cancelled'));
        sheetsNow();
      };
      yes.onclick = () => {
        if (!current() || yes.disabled) return;
        yes.disabled = no.disabled = true;
        if (test !== (setting('maxiPractice') !== false)) return done(T('cardOld'));
        if (test) return done(T('filePractice'));
        return enter();
      };
      if (real) real.onclick = () => {
        if (!current() || yes.disabled) return;
        for (const b of [yes, no, real]) b.remove(); // so that the change of mode does not end this card
        if (setting('maxiPractice') !== false) practice.onclick();
        return enter();
      };
      const enter = async () => {
        if (rows.length && (!mayCars() || roleCan('customers') !== true) || call('canEdit') !== true) return done(T('denied'));
        const now = plan(), at = new Date().toISOString(), changed = new Set(); // against what is there at this moment
        for (const [row, x] of now.fills) {
          if (x.km) x.km = +x.km;
          Object.assign(row, x, { updatedAt: at });
          changed.add(row);
        }
        for (const l of now.links) {
          Object.assign(l.vehicle, { customerId: l.customer.id, updatedAt: at });
          changed.add(l.vehicle);
        }
        db.customers.push(...now.customers);
        db.vehicles.push(...now.vehicles);
        // The rest against what is there at this moment, the vehicles of this import included. Each kind needs its right.
        const nowBooks = books(live('vehicles').concat(now.vehicles.filter((v) => !live('vehicles').includes(v))), now), told = [], denied = [], groups = [];
        const may = { employees: () => call('isWorkshopOwner') === true, expenses: () => roleCan('expenses') === true, purchases: () => roleCan('purchases') === true, stock: () => roleCan('inventory') === true, appointments: () => roleCan('appointments') === true, repairs: () => roleCan('repairs') === true, invoices: () => roleCan('invoices') === true, tyres: () => roleCan('tyres') === true };
        for (const [k, o] of Object.entries(nowBooks)) {
          // Articles that were here already get only what is still empty at them.
          if (o.fill?.size && may[k]()) {
            for (const [row, x] of o.fill) Object.assign(row, x, { updatedAt: at });
            groups.push([[...o.fill.keys()], 'upsertInventoryCloud']);
            told.push(BOOKS[k][0] + ' ' + n(o.fill.size) + ' ' + L('ergänzt', 'انضافلهم معلومات'));
          }
          if (!o.add.length) continue;
          const label = n(o.add.length) + ' ' + L(BOOKS[k][1], BOOKS[k][2]);
          if (!may[k]()) {
            denied.push(L(BOOKS[k][1], BOOKS[k][2]));
            continue;
          }
          if (k === 'employees') {
            const r = await sb.from('wp_employees').upsert(o.add.map((e) => ({ company_id: company, id: W.id('e'), user_id: null, ...e })), { onConflict: 'company_id,id' }).then((x) => x, (e) => ({ error: e }));
            if (!current()) return;
            if (r?.error) {
              denied.push(L(BOOKS[k][1], BOOKS[k][2]));
              continue;
            }
          } else if (k === 'repairs') {
            for (const r of o.add) r.number = call('nextAuftragNumber');
            db.repairs.push(...o.add);
            groups.push([o.add, 'upsertRepairCloud']);
          } else if (k === 'expenses') {
            db.expenses.push(...o.add);
            // Every expense has its line in the journal, like one typed by hand.
            for (const x of o.add) db.journal.push({ id: W.id('j'), companyId: company, date: x.date, account: call('t', 'expenses'), debit: x.total_amount, credit: 0, note: x.note });
            groups.push([o.add, 'upsertExpenseCloud']);
          } else if (k === 'tyres') {
            for (const r of o.add) {
              r.number = WP.Tyres.nextNo();
              r.createdAt = at;
              (db.tyreSets ||= []).push(r);
              call('flushRows');
            }
          } else if (k === 'invoices') (db.oldInvoices ||= []).push(...o.add); // goes to the account with the documents (js/doc-sync.js)
          else {
            const table = { purchases: 'purchases', stock: 'inventory', appointments: 'appointments' }[k];
            (db[table] ||= []).push(...o.add);
            groups.push([o.add, { purchases: 'upsertPurchaseCloud', stock: 'upsertInventoryCloud', appointments: 'upsertAppointmentCloud' }[k]]);
          }
          told.push(BOOKS[k][0] + ' ' + label);
        }
        const shopNow = shopData && call('isWorkshopOwner') === true ? shopPut() : {};
        if (Object.keys(shopNow).length) {
          Object.assign(call('workshop'), shopNow);
          told.push('🏠 ' + L('Daten der Werkstatt', 'بيانات الورشة'));
        }
        call('save');
        call('audit', 'import.customers', now.customers.length + ' / ' + now.vehicles.length + (told.length ? ' · ' + told.join(' · ') : ''));
        done(T('fileSaved') + (rows.length ? ' 👤 ' + n(now.customers.length) + ' ' + T('fileNewCust') + ' · 🚗 ' + n(now.vehicles.length) + ' ' + T('fileNewCars') : '') + (told.length ? ' · ' + told.join(' · ') : '') +
          (denied.length ? '\n⚠ ' + L('Nicht eingetragen (keine Berechtigung oder Fehler): ', 'ما نزلوا (ما في صلاحية أو صار خطأ): ') + denied.join(lang === 'ar' ? '، ' : ', ') : ''));
        if (beside) call('render');
        toCloud([[[...now.customers, ...[...changed].filter((x) => live('customers').includes(x))], 'upsertCustomerCloud'], [[...now.vehicles, ...[...changed].filter((x) => live('vehicles').includes(x))], 'upsertVehicleCloud'], ...groups], !!(nowBooks.invoices?.add.length || nowBooks.tyres?.add.length)).then(sheetsNow);
      };
    }
    // Owners before their vehicles, vehicles before what belongs to them; new rows go in packets (js/cloud.js). What does
    // not arrive now is sent by the usual sync later.
    async function toCloud(groups, papers) {
      const total = groups.reduce((x, [rows]) => x + rows.length, 0);
      if (!total && !papers) return;
      const line = add(log, 'div', '', 'wai-a'), people = groups.flatMap(([rows]) => rows);
      const show = (n) => line.textContent = '☁️ ' + T('fileCloud') + ' ' + ltr(n + ' / ' + total);
      const table = { upsertCustomerCloud: 'customers', upsertVehicleCloud: 'vehicles', upsertRepairCloud: 'repairs', upsertExpenseCloud: 'expenses', upsertPurchaseCloud: 'purchases', upsertInventoryCloud: 'inventory', upsertAppointmentCloud: 'appointments' };
      let sent = 0;
      show(0);
      for (const [rows, send] of groups) {
        if (!rows.length || !same()) continue;
        await Promise.resolve(call('upsertManyCloud', table[send], rows, W[send], (n) => show(sent + n))).catch(() => {});
        sent += rows.length;
      }
      if (papers && same()) await Promise.resolve(WP.DocSync?.run()).catch(() => {});
      const left = people.filter((x) => !x.cloudId || x.syncError).length;
      line.textContent = left ? '⚠ ' + ltr(String(left)) + ' ' + T('fileCloudLeft') : '☁️ ' + T('fileCloudDone');
    }
    // "Register customer and vehicle", written or spoken. The program's own reader, the program's own save.
    function paperFlow(message) {
      if (!WP.MaxiSchein?.wants(message) || !(WP.OCR?.read || WP.maxiPaper)) return false;
      if (!paper && !/schein|zulassung|registration\s+paper|ورق|استمار/i.test(message)) return false;
      flush();
      if (!relayed) add(log, 'div', message, 'wai-q');
      input.value = '';
      const none = () => {
        note(T('scheinNoFile'));
        aloud(T('scheinNoFile'));
        return true;
      };
      const go = (f) => {
        if (!current()) return true;
        if (!f) return none();
        paper = lastPaper = f;
        return registerPaper(message.match(/\bname\s*:?\s+([^,;\n]{2,80})\s*$/i)?.[1]).then(() => true);
      };
      if (paper || lastPaper) return go(paper || lastPaper);
      // The paper sent in an earlier conversation.
      return isLive && WP.MaxiLog?.photo ? WP.MaxiLog.photo(company, uid).then(go) : none();
    }
    // ---- Parts by chat (js/maxi-teile.js): Teiltool only, the user picks, a card to confirm, then the order ----
    const shop = WP.MaxiParts;
    let offered = []; // the last offers, so that "take the Meyle" works by voice
    async function shopCall(path, opt) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
      try {
        const r = await fetch('https://teiltool-fahrzeugsuche.onrender.com' + path, { ...opt, signal: ctl.signal });
        return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) };
      } catch {
        return { ok: false, status: 0, data: null };
      } finally {
        clearTimeout(timer);
      }
    }
    const bearer = async () => (await W.supabaseClient?.auth.getSession())?.data?.session?.access_token || '';
    function orderCard(item, vehicle, token) {
      const total = shop.sum(item), card = add(log, 'div', '', 'wai-confirm');
      card.dataset.tap = '1'; // an order costs money: the tap of the user, never his voice alone
      add(card, 'strong', T('partsOrder'));
      add(card, 'div', [item.brand, item.no, item.name, item.side].filter(Boolean).join(' · '));
      add(card, 'div', item.qty + ' ' + T('pieces') + ' · ' + money(total.net) + ' ' + T('net') + ' · ' + money(total.gross) + ' ' + T('gross'));
      if (item.deposit > 0) {
        add(card, 'div', '+ ' + T('deposit') + ' ' + item.qty + ' × ' + money(item.deposit));
        add(card, 'strong', T('withDeposit') + ': ' + money(total.withDeposit) + ' ' + T('gross'));
      }
      const where = add(card, 'div', '');
      add(card, 'small', T('partsExtra'));
      const test = setting('maxiPractice') !== false;
      add(card, 'small', T(test ? 'practiceOn' : 'practiceOff'));
      const yes = add(card, 'button', T('confirm'), 'btn primary'), no = add(card, 'button', T('cancel'), 'btn ghost');
      let delivery = 'abholung';
      yes.disabled = !test;
      // The account decides: shipping when it has a delivery address, else pick-up.
      if (!test) {
        shopCall('/wp/katalog/konto', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: '{}' }).then((r) => {
          if (!card.isConnected) return;
          delivery = r.ok && r.data?.adresse ? 'versand' : 'abholung';
          where.textContent = T(delivery === 'versand' ? 'shipping' : 'pickup');
          yes.disabled = false;
        });
      }
      const done = (text) => {
        yes.remove();
        no.remove();
        if (!current()) return;
        note(text);
        phone.tell('The user tapped the card. On the screen: ' + text);
        memo.push('Maxi: ' + text);
      };
      yes.onclick = async () => {
        if (!current() || yes.disabled) return;
        if (test !== (setting('maxiPractice') !== false)) return done(T('cardOld'));
        // From here on the order is on its way, it can no longer be cancelled here.
        yes.disabled = no.disabled = true;
        if (test) return done(T('partsPractice'));
        const r = await shopCall('/wp/katalog/bestellen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify(shop.orderBody(item, delivery, 'Maxi · ' + (vehicle.plate || ''))),
        });
        if (r.ok && r.data?.ok) {
          call('audit', 'maxi.parts.order', String(r.data.bestellung || ''));
          return done(T('partsOrdered') + ' ' + ltr(String(r.data.bestellung || '')));
        }
        // Without a clear answer the order may have arrived: look first, never order twice.
        done(r.data?.message && [400, 409, 422].includes(r.status) ? r.data.message : T(!r.status || r.status >= 500 ? 'partsUnsure' : 'partsError'));
      };
      no.onclick = () => done(T('cancelled'));
    }
    let cars = null; // the cars to choose from, so that "take the B906" works by voice
    async function findParts(vehicle, want) {
      cars = null;
      const wait = add(log, 'div', T('partsSearching'), 'wai-a'), token = await bearer();
      const K = WP.Katalog || {};
      const r = await shop.offer(vehicle, want, { call: shopCall, token, leaves: K.leaves, findLeaves: K.findLeaves, oneSide: K.oneSide, status: K.status });
      if (!current()) return;
      wait.remove();
      if (r.state === 'pick') {
        note(T('partsPick'));
        cars = { hits: r.hits, vehicle, want };
        for (const hit of r.hits) {
          add(log, 'button', [hit.make, hit.model, hit.engine, hit.kw ? Math.round(hit.kw) + ' kW' : ''].filter(Boolean).join(' · '), 'btn ghost').onclick = () => {
            if (current()) findParts({ ...vehicle, catalogVehicleId: String(hit.vehicleId) }, want);
          };
        }
        return;
      }
      if (r.state === 'none') {
        note(T('partsNone'));
        for (const [name, url] of shop.elsewhere(vehicle, want)) {
          const a = add(log, 'a', '🔎 ' + name, 'wai-doc');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener';
        }
        return aloud(T('partsNone'));
      }
      if (r.state !== 'ok') return note(T(r.state === 'noKey' ? 'partsNoKey' : 'partsError'));
      note(T('partsFound'));
      offered = r.items.map((item) => ({ item, vehicle, token }));
      known = known.concat(offered).slice(-300);
      for (const item of r.items) {
        const row = add(log, 'div', '', 'wai-part');
        add(row, 'strong', item.brand + ' ' + item.no);
        add(row, 'span', [item.category, item.side, ...item.size, ...(item.fit || []), item.qty > 1 ? item.qty + ' ' + T('pieces') : ''].filter(Boolean).join(' · '));
        add(row, 'span', money(item.net) + ' ' + T('net') + (item.qty > 1 ? ' / 1' : '') + ' · ' + (K.statusText ? K.statusText(item.status).text : ''));
        add(row, 'button', T('choose'), 'btn ghost').onclick = () => {
          if (current()) orderCard(item, vehicle, token);
        };
      }
      aloud(T('partsFound'));
    }
    // An invoice for a car of the workshop (owner 25.12.2026: Maxi opens it and writes the parts into it itself). It fills
    // the form of the program or adds to the invoice that is open. Nothing is saved, the user checks and saves.
    let known = []; // every offer of this conversation
    function billFlow(message) {
      const edit = shop?.billEdit(message);
      if (edit) {
        flush();
        if (!relayed) add(log, 'div', message, 'wai-q');
        input.value = '';
        return editBill(edit).then(() => true);
      }
      const want = shop?.bill(message);
      if (!want) return false;
      const vehicle = shop.vehicleIn(want.car, live('vehicles'));
      if (!vehicle) {
        if (!shop.similar(want.car, live('vehicles')).length) return false;
        flush();
        if (!relayed) add(log, 'div', message, 'wai-q');
        input.value = '';
        return nearNote(want.car);
      }
      if (!want.lines.length) {
        // An open repair order becomes the invoice, with its parts and work (js/maxi-actions.js).
        const ctx = actionCtx(), intent = acts.parse('Rechnung erstellen für ' + vehicle.plate, { vehicles: ctx.store.rows('vehicles'), customers: ctx.store.rows('customers') }, ctx.today);
        if (acts.plan(intent, ctx)?.type === 'card') return false;
      }
      flush();
      if (!relayed) add(log, 'div', message, 'wai-q');
      input.value = '';
      return writeBill(vehicle, want.lines).then(() => true);
    }
    // The lines of the open invoice as they stand there, numbered, so that they can be named, changed and removed.
    const billRows = () => [...document.querySelectorAll('#modalRoot .modal #invRows tr')];
    // The invoice may be folded to an icon: the one of this car, or the only one, is opened again.
    async function billBack(vehicleId) {
      if (billRows().length || !WP.Fenster) return;
      const all = WP.Fenster.list().filter((w) => w.invoice), mine = vehicleId ? all.filter((w) => w.vehicle === String(vehicleId)) : all;
      if (mine.length === 1) await WP.Fenster.open(mine[0].id);
    }
    const rowText = (tr, i) => {
      const v = (q) => String(tr.querySelector(q)?.value || '').trim(), price = W.latNum(v('.c-price')) || 0;
      return (i + 1) + ') ' + [v('.c-qty') + ' ×', v('.c-name'), v('.c-sku'), money(price) + ' ' + T('net')].filter(Boolean).join(' ');
    };
    const billNow = () => billRows().filter((tr) => tr.querySelector('.c-name')?.value || tr.querySelector('.c-sku')?.value).map((tr) => rowText(tr, billRows().indexOf(tr))).join('\n');
    // Works in the open form only. Nothing is saved, so no card is needed.
    async function editBill(edit) {
      if (call('canEdit') !== true || roleCan('invoices') !== true) return note(T('denied'));
      await billBack();
      const rows = billRows(), pct = (n) => ltr(String(n).replace('.', ',') + ' %');
      // The margin of the workshop itself is a setting: asked first like everything that is saved.
      if (edit.do === 'marginAll') {
        return askStep(T('marginAll') + ' ' + pct(edit.value), () => (W.setPartsMarkup(edit.value), true)).then((yes) => {
          if (!current()) return;
          if (yes === true && document.querySelector('#fmk')) document.querySelector('#fmk').value = String(edit.value).replace('.', ',');
          note(yes === true ? T('marginNow') + ' ' + pct(W.partsMarkup()) : yes === null ? '' : T('cancelled'));
        });
      }
      if (edit.do === 'margin' && !rows.length) return note(T('marginNow') + ' ' + pct(W.partsMarkup()) + '\n' + T('billNone'));
      if (!rows.length) return note(T('billNone'));
      if (edit.do === 'margin') {
        for (const tr of rows) {
          if (tr.dataset.buy == null || tr.dataset.buy === '') continue;
          const el = tr.querySelector('.c-price');
          el.value = String(W.applyMarkup(tr.dataset.buy, edit.value));
        }
      } else if (edit.do === 'delete') {
        const low = (x) => String(x || '').toLowerCase(), hits = new Set();
        for (const w of edit.which) {
          if (/^\d{1,2}$/.test(w)) hits.add(rows[Number(w) - 1]);
          else for (const tr of rows) if (low(tr.querySelector('.c-name')?.value + ' ' + tr.querySelector('.c-sku')?.value).includes(low(w))) hits.add(tr);
        }
        hits.delete(undefined);
        if (!hits.size) return note(T('billNoRow') + '\n' + billNow());
        for (const tr of hits) tr.remove();
        W.numberInvoiceRows();
      } else if (edit.do === 'set') {
        const tr = rows[edit.row - 1];
        if (!tr) return note(T('billNoRow') + '\n' + billNow());
        for (const [k, q] of [['kind', '.c-kind'], ['sku', '.c-sku'], ['name', '.c-name'], ['qty', '.c-qty'], ['price', '.c-price']]) {
          if (edit[k] === undefined) continue;
          const el = tr.querySelector(q);
          el.value = ['qty', 'price'].includes(k) ? String(edit[k]).replace('.', ',') : edit[k];
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      W.refreshInvoiceSums();
      note([edit.do === 'margin' ? T('marginBill') + ' ' + ltr(String(edit.value).replace('.', ',') + ' %') + ' · ' + T('marginNow') + ' ' + ltr(String(W.partsMarkup()).replace('.', ',') + ' %') : '', T('billOpen'), billNow()].filter(Boolean).join('\n'));
    }
    async function writeBill(vehicle, wanted) {
      if (call('canEdit') !== true || roleCan('invoices') !== true || typeof W.invoiceDesigner !== 'function') return note(T('denied'));
      const lines = [], bare = [], unsure = [], searched = {}, K = WP.Katalog || {};
      const wait = add(log, 'div', T('stepWork'), 'wai-a');
      for (const l of wanted) {
        let pool = known.filter((o) => o.vehicle.id === vehicle.id), hit = l.labor ? null : shop.lineOffer(l.text, pool);
        const part = !hit && !l.labor && l.price === null && shop.wish('brauche ' + l.text);
        if (part && WP.Katalog && roleCan('ttKatalog') === true) {
          const key = JSON.stringify(part);
          if (!searched[key]) {
            const token = await bearer(), r = await shop.offer(vehicle, part, { call: shopCall, token, oneSide: K.oneSide, status: K.status });
            if (!current()) return;
            searched[key] = r.state === 'ok' ? r.items.map((item) => ({ item, vehicle, token })) : [];
            known = known.concat(searched[key]).slice(-300);
          }
          pool = searched[key];
          hit = shop.lineOffer(l.text, pool);
        }
        // Several versions of this brand fit the car: none is written until the user names one.
        const twins = hit && !shop.named(l.text, pool) ? shop.versions(hit, pool) : [];
        if (twins.length) {
          unsure.push(...twins.map((o) => '• ' + [o.item.brand + ' ' + o.item.no, ...o.item.size, ...(o.item.fit || []), money(o.item.net) + ' ' + T('net')].join(' · ')));
          continue;
        }
        const buy = hit ? hit.item.net : null, price = l.price ?? (hit ? W.applyMarkup(buy, W.partsMarkup()) : l.time ? Number(W.workshop?.().hourlyRate || db.settings.hourlyRate) || 0 : 0);
        lines.push({ sku: hit ? hit.item.no : '', name: hit ? [hit.item.brand, hit.item.name].join(' ') : l.text, qty: l.qty || hit?.item.qty || 1, tax: 19, kind: l.labor ? 'labor' : 'parts', price, ...(hit ? { buy, autoPrice: l.price === null } : {}) });
        if (!price) bare.push(l.text);
      }
      wait.remove();
      const which = unsure.length ? T('billVersions') + '\n' + unsure.join('\n') : '';
      if (!lines.length && which) return note(which);
      const open = () => document.querySelector('#modalRoot .modal #invRows');
      if (!open() || String(document.querySelector('#fv')?.value || vehicle.id) !== String(vehicle.id)) await billBack(vehicle.id);
      const here = open(), same = here && (!document.querySelector('#fv')?.value || String(document.querySelector('#fv').value) === String(vehicle.id));
      if (same) {
        for (const tr of [...here.children]) if (!tr.querySelector('.c-sku')?.value && !tr.querySelector('.c-name')?.value) tr.remove();
        for (const l of lines) W.addInvoiceRow(l);
        W.refreshInvoiceSums();
      } else {
        // Another window is folded to an icon, also an invoice that is not saved (owner 25.12.2026).
        const gone = await control.step({ do: 'page', target: 'invoices', row: '', value: '' }, { leave, ask: askStep });
        if (!current()) return;
        if (!gone.ok || open()) return note(T('billBusy'));
        W.invoiceDesigner('invoice', vehicle.customerId || '', null, vehicle.id, lines.length ? { lines, tax: 19, discount: 0 } : null);
      }
      leave();
note([T('billOpen'), billNow(), bare.length ? T('billBare') + ' ' + bare.join(', ') : '', which].filter(Boolean).join('\n'));
    }
    // A plate that fits no car, often misheard ("HH XR 425" for "HH XA 425"): the cars with a similar plate are named,
    // nothing is done for a guess.
    function nearNote(message) {
      const close = shop?.similar(message, live('vehicles')) || [];
      if (!close.length) return false;
      note(T('plateNear') + '\n' + close.map((v) => '• ' + [v.plate, v.make, v.model].filter(Boolean).join(' · ')).join('\n'));
      return true;
    }
    // A wish for a part: the vehicle comes from the plate in the message, else from the paper just scanned.
    function partsFlow(message) {
      if (!shop || !WP.Katalog || roleCan('ttKatalog') !== true) return false;
      const other = shop.vehicleIn(message, live('vehicles')), wish = shop.wish(message);
      const car = cars && (!other || other.id === cars.vehicle.id) && shop.pickCar(message, cars.hits);
      if (car) {
        const open = cars;
        flush();
        if (!relayed) add(log, 'div', message, 'wai-q');
        input.value = '';
        return findParts({ ...open.vehicle, catalogVehicleId: String(car.vehicleId) }, wish || open.want).then(() => true);
      }
      const want = wish || (wanted && other ? wanted : null);
      if (!want) return false;
      // "For the same car" is something the assistant knows from the conversation. Only a plate decides at once.
      if (isLive && WP.MaxiLog && !relayed && !shop.vehicleIn(message, live('vehicles'))) return false;
      const vehicle = shop.vehicleIn(message, live('vehicles')) || shop.carIn(message) || live('vehicles').find((v) => v.id === lastVehicle);
      flush();
      if (!relayed) add(log, 'div', message, 'wai-q');
      input.value = '';
      if (!vehicle) {
        wanted = want;
        if (nearNote(message)) return true;
        note(T('partsWhich'));
        aloud(T('partsWhich'));
        return true;
      }
      wanted = null;
      if (vehicle.id) lastVehicle = vehicle.id;
      return findParts(vehicle, want).then(() => true);
    }
    let active = true, controller, pending, canRetry = false;
    const turns = []; // earlier turns of this page, memory only
    const same = () =>
      active && session === owner && owner.authId === uid &&
      owner.company?.id === company && (beside || owner.page === 'werkstattai') && WP.features.werkstattAI === true &&
      roleCan('werkstattai') === true;
    const current = () => page.isConnected && same();
    const offline = T('offline'), unavailable = T('unavailable'), unclear = T('unclear'), invalid = T('invalid');
    const errors = { 400: invalid, 401: T('relogin'), 403: T('denied'), 429: T('limit') };
    // During a conversation Maxi says the result, then listens again.
    const aloud = (text) => {
      if (voice.mode() === 'talk') voice.speak(text);
    };
    function controls() {
      stop.hidden = !controller && !looking;
      retry.textContent = T(canRetry ? 'resend' : 'check');
      retry.hidden = !!controller || (!pending && status.textContent !== unavailable);
      send.disabled = !!controller || looking || !!pending || !navigator.onLine;
      input.disabled = !!pending;
    }
    function cancel() {
      if (looking) {
        halted = true;
        giveUp?.();
        return;
      }
      const running = !!controller;
      controller?.abort();
      controller = null;
      status.textContent = navigator.onLine ? (pending ? unclear : unavailable) : offline;
      controls();
      if (running) aloud(status.textContent);
      if (voice.mode() !== 'talk') setState('idle');
    }
    const dropped = () => {
      cancel();
      voice.interrupted();
    };
    const online = () => {
      if (!current()) return;
      run('usage');
      voice.reconnect();
    };
    // A phone stops the microphone when the app goes to the background.
    const visible = () => {
      if (document.hidden) voice.interrupted();
      else voice.reconnect();
    };
    const observer = new MutationObserver(() => {
      if (!page.isConnected) close();
    });
    observer.observe(document.getElementById('app') || root, { childList: true, subtree: true });
    function close() {
      // A conversation belongs to its workshop and ends when another one is opened (also a new one that Maxi just saved).
      // Said at once, so that nobody takes it for a lost connection (owner 26.12.2026 00:03).
      if (active && phone.active() && typeof session !== 'undefined' && session?.company && session.company.id !== company) call('toast', lang === 'ar' ? 'تغيّرت الورشة. محادثة ماكسي تابعة للورشة السابقة فانتهت. افتح ماكسي من جديد بهالورشة.' : 'Die Werkstatt wurde gewechselt. Das Gespräch mit Maxi gehörte zur vorigen Werkstatt und ist beendet. Bitte Maxi in dieser Werkstatt neu öffnen.');
      if (active) keepTalk();
      if (WP.maxiBusy === occupied) WP.maxiBusy = null;
      active = false;
      halted = true;
      giveUp?.();
      comeBack();
      controller?.abort();
      controller = null;
      pending = null;
      turns.length = 0;
      box = {};
      clearTimeout(micTimer);
      if (recorder) {
        stopTracks(recorder.stream);
        recorder.ondataavailable = recorder.onstop = null;
        recorder = null;
      }
      voice.close();
      phone.close();
      bubbles = {};
      for (const url of urls.splice(0)) URL.revokeObjectURL(url);
      // No text, picture or callback stays behind on logout or workshop change.
      page.onsubmit = page.onkeydown = input.onkeydown = file.onchange = snap.onchange = null;
      paper = null;
      for (const el of page.querySelectorAll('*')) {
        el.onclick = el.onpointerdown = el.onpointermove = el.onpointerup = el.onpointercancel = null;
        if ('value' in el) el.value = '';
        if (el.style.backgroundImage) el.style.backgroundImage = '';
        if (!el.children.length) el.textContent = '';
      }
      page.replaceChildren();
      observer.disconnect();
      endSeen.disconnect();
      growth.disconnect();
      added.disconnect();
      document.removeEventListener('dragover', over);
      document.removeEventListener('dragleave', undrop);
      document.removeEventListener('drop', drop);
      waitingFiles.length = 0;
      lastFiles = [];
      W.removeEventListener('resize', refit);
      W.removeEventListener('maxi-mode', modeChanged);
      W.removeEventListener('offline', dropped);
      W.removeEventListener('online', online);
      W.removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', visible);
      document.getElementById('company')?.removeEventListener('change', close, true);
      document.getElementById('logout')?.removeEventListener('click', close, true);
      subscription?.unsubscribe();
      subscription = null;
      // Nothing at module level keeps the closed page, its text or its callbacks.
      if (dispose === close) dispose = idle;
      if (reattach === attach) reattach = none;
    }
    let subscription;
    dispose = close;
    W.addEventListener('offline', dropped);
    W.addEventListener('online', online);
    W.addEventListener('pagehide', close);
    document.addEventListener('visibilitychange', visible);
    function bind() {
      document.getElementById('company')?.addEventListener('change', close, true);
      document.getElementById('logout')?.addEventListener('click', close, true);
    }
    bind();
    // Any change of the app language closes the page.
    const attach = (draw) => {
      if (!same() || db.settings.uiLang !== ui) return false;
      if (draw) {
        comeBack();
        document.getElementById('content').replaceChildren(page);
        requestAnimationFrame(() => atEnd && toEnd());
        bind();
      }
      return true;
    };
    reattach = attach;
    subscription = sb?.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT' || s?.user?.id !== uid) close();
    }).data.subscription;
    async function run(action) {
      if (!current() || controller) return;
      if (!navigator.onLine) {
        cancel();
        return;
      }
      if (action === 'send') canRetry = false;
      const ctl = controller = new AbortController();
      const valid = () => current() && controller === ctl;
      const timer = setTimeout(() => {
        if (valid()) cancel();
      }, 110000);
      status.textContent = T('connecting');
      if (action === 'send') setState('thinking');
      controls();
      let say = '';
      try {
        const auth = (await sb.auth.getSession()).data.session;
        if (!valid()) return;
        if (!uid || auth?.user?.id !== uid || !auth.access_token) {
          close();
          return;
        }
        const body = { company_id: company, ...(action === 'send' ? pending : { action }) };
        if (action === 'status') body.request_id = pending.request_id;
        const { data, error } = await sb.functions.invoke('werkstatt-ai', {
          body,
          signal: ctl.signal,
          headers: { Authorization: 'Bearer ' + auth.access_token },
        });
        if (!valid()) return;
        if (error) {
          const code = error.context?.status, why = await packProblem(error);
          if (!valid()) return;
          if (action === 'send' && [400, 401, 403, 429].includes(code)) pending = null;
          say = status.textContent = (why && T(why)) || errors[code] || (pending ? unclear : unavailable);
          return;
        }
        if (!['mock', 'live'].includes(data?.mode) || data.request_id !== body.request_id || !data.quota) throw Error();
        const q = data.quota;
        setMode(data.mode === 'live');
        if (action === 'send') readPack();
        // Without a package only the money limit of the workshop counts.
        const filled = packs.level(q.percent);
        if (!pack) {
          usage.dataset.level = filled;
          usage.textContent = T('month') + ' ' + q.used + ' / ' + q.limit +
            (filled === 'ok' ? '' : ' · ' + T(filled === 'full' ? 'level100' : filled === 'warn90' ? 'level90' : 'level70'));
        }
        status.textContent = T('connected');
        if (action === 'send') {
          if (typeof data.answer !== 'string') throw Error();
          cited = safe(data.sources);
          fill(answer, data.answer, cited);
          sourceList(refs, cited);
          say = data.answer.replace(/\s*\[\d{1,2}\]/g, '');
          reportable(flag, pending.message, data.answer);
          // Long answers are shortened in the memory of the conversation, so the follow-up keeps its context.
          keepEntry({ channel: 'text', question: pending.message, answer: data.answer, sources: cited });
          if (data.mode === 'live') turns.push({ q: pending.message, a: data.answer.slice(0, 900) });
          input.value = '';
          pending = null;
        } else if (action === 'status') {
          if (data.state === 'missing') {
            canRetry = true;
            status.textContent = T('missing');
          } else if (data.state === 'settled') {
            pending = null;
            input.value = '';
            status.textContent = T('settled');
          } else status.textContent = unclear;
        } else if (pending) status.textContent = unclear;
      } catch {
        if (valid()) say = status.textContent = pending ? unclear : unavailable;
      } finally {
        clearTimeout(timer);
        if (valid()) {
          controller = null;
          controls();
          if (action === 'send') {
            if (voice.mode() === 'talk') voice.speak(say);
            else setState('idle');
          }
        }
      }
    }
    stop.onclick = cancel;
    retry.onclick = () => run(canRetry ? 'send' : pending ? 'status' : 'usage');
    function submit() {
      if (!current() || controller || pending) return false;
      // Phones add line breaks and invisible direction marks (dictation, Arabic keyboards). They are not personal
      // data and must not block the message (owner's iPhone, 23.12.2026).
      const message = input.value.replace(/\p{Cc}+/gu, ' ').replace(/\p{Cf}+/gu, '').replace(/ {2,}/g, ' ').trim();
      if (waitingFiles.length || isLive && paper && loose && !message) {
        if (looking || !navigator.onLine) return false;
        const all = waitingFiles.length ? waitingFiles.splice(0) : [paper];
        loose = false;
        input.value = base = '';
        drawTray();
        readFiles(message, all);
        return true;
      }
      // With a photo at hand every message is about it, except the plate that Maxi has just asked for.
      if (isLive && paper && message && wanted && partsFlow(message)) return true;
      // "Register customer and vehicle" needs no second look: the program reads the registration paper itself.
      if (isLive && paper && /schein|zulassung|استمار|(?=[^]*(?:kunde|customer|زبون|عميل))(?=[^]*(?:fahrzeug|auto\b|vehicle|car\b|سيار))/i.test(message) &&
        !/rechnung|beleg|invoice|receipt|فاتور|إيصال|وصل/i.test(message) && paperFlow(message)) return true;
      if (isLive && paper) {
        if (looking || !navigator.onLine) return false;
        input.value = base = '';
        look(message || T('paperWhat'));
        return true;
      }
      // Operating the program: "open", "change", "print" at once, "show" and "create" when no quick command knows them.
      const able = isLive && message && control && !/\b[PBCU][0-3][\dA-F]{3}\b/i.test(message);
      const operate = () => {
        if (looking || !navigator.onLine) return false;
        input.value = base = '';
        // "What stood on the photo?" shows the last photo again.
        look(message, false, /\bfoto|\bphoto|\bbild|fahrzeugschein|صور|ورق/i.test(message));
        return true;
      };
      if (able && control.first(message) && !(cars && shop.pickCar(message, cars.hits))) return operate();
      // Without a photo at hand a question about "the paper" goes to the assistant, which remembers it.
      const mark = log.children.length, known = message && (!(isLive && WP.MaxiLog) && paperFlow(message) || billFlow(message) || partsFlow(message) || command(message));
      if (known) {
        Promise.resolve(known).then(() => keepEntry({ channel: 'work', question: message, answer: shownSince(mark) }));
        return true;
      }
      // With a memory every other message goes the same way, so that nothing said before is forgotten.
      return able && (beside || control.later(message)) || isLive && message && WP.MaxiLog && control ? operate() : ask(message);
    }
    function ask(message) {
      if (!navigator.onLine) return false;
      if (
        !message || PRIVATE.test(message.normalize('NFKC'))
      ) {
        status.textContent = invalid;
        return false;
      }
      // The server accepts six earlier turns and a small request. The oldest go first.
      while (turns.length > 6 || new TextEncoder().encode(JSON.stringify([message, turns])).length > 5000) {
        if (!turns.shift()) break;
      }
      pending = { message, lang, request_id: crypto.randomUUID(), ...(turns.length ? { history: [...turns] } : {}) };
      flush();
      question.textContent = message;
      question.hidden = false;
      run('send');
      return true;
    }
    // Enter sends, Shift+Enter starts a new line. The phone keyboard shows "send" on the key.
    input.enterKeyHint = 'send';
    input.onkeydown = (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      if (!send.disabled) page.requestSubmit();
    };
    page.onsubmit = (e) => {
      e.preventDefault();
      if (voice.mode() === 'dictate') voice.stop();
      submit();
    };
    run('usage');
  });
})(window);
