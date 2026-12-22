// Memory only. No chat history, backup, analytics or provider settings.
(function (W) {
  const WP = W.WP;
  if (!WP.registerPage) return;
  // Defined here on purpose: a function created inside the page would keep it alive.
  const idle = () => {}, none = () => false;
  let dispose = idle, reattach = none;
  let face = 'frau'; // chosen portrait, memory only
  WP.maxiFace = () => face; // for the Maxi button in the top bar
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
    const ui = db.settings.uiLang, ar = ui === 'ar', lang = ar ? 'ar' : 'de';
    const tr = (de, arabic) => ar ? arabic : de;
    const root = document.getElementById('content');
    const page = document.createElement('form');
    page.className = 'wai';
    page.dir = ar ? 'rtl' : 'ltr';
    page.lang = lang;
    root.replaceChildren(page);
    function add(parent, tag, text, cls) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      el.textContent = text;
      parent.append(el);
      return el;
    }
    const header = add(page, 'header', '');
    add(header, 'h1', 'Werkstatt AI');
    const badge = add(header, 'span', '');
    // Maxi (owner 22.12.2026): the woman by default, the man on request. AI-generated portraits.
    const persona = add(page, 'div', '', 'wai-maxi');
    // a background picture, not <img>: a loading image keeps a closed page in memory for a while
    const portrait = add(persona, 'div', '', 'wai-portrait');
    portrait.setAttribute('role', 'img');
    const who = add(persona, 'div', '');
    add(who, 'strong', 'Maxi');
    const choice = add(who, 'div', '');
    const faces = [['frau', tr('Frau', 'امرأة')], ['mann', tr('Mann', 'رجل')]].map(([key, text]) => {
      const pick = add(choice, 'button', text, 'wai-face');
      pick.type = 'button';
      pick.onclick = () => show(key);
      return [key, pick];
    });
    function show(key) {
      face = key;
      portrait.dataset.face = key;
      portrait.setAttribute('aria-label', tr('Maxi (KI-erzeugtes Bild)', 'ماكسي (صورة مولَّدة بالذكاء الاصطناعي)'));
      for (const [k, pick] of faces) pick.setAttribute('aria-pressed', String(k === key));
      document.querySelector('#maxiBtn img')?.setAttribute('src', `img/maxi-${key}.jpg`);
    }
    show(face);
    const hint = add(page, 'small', '');
    // The server says whether a real model answers. Until then it is the simulation.
    function setMode(live) {
      badge.textContent = live ? tr('KI-Assistenz', 'مساعد ذكاء اصطناعي') : tr('Simulation · 0 $', 'محاكاة · ٠ دولار');
      hint.textContent = live
        ? tr(
          'Maxi ist eine KI und kann sich irren. Ihre Nachricht geht an OpenAI. Keine Namen, Kennzeichen, FIN oder Zahlungsdaten eingeben. Kein Zugriff auf Werkstattdaten.',
          'ماكسي ذكاء اصطناعي وممكن يغلط. رسالتك تُرسل إلى OpenAI. لا تُدخل أسماء أو لوحات أو رقم الهيكل أو بيانات دفع. لا يصل ماكسي إلى بيانات الورشة.',
        )
        : tr(
          'Nur Testfragen. Keine Namen, Fahrzeug- oder Zahlungsdaten eingeben. Keine Live-Daten oder Buchungen.',
          'للأسئلة التجريبية فقط. لا تُدخل أسماء أو بيانات سيارات أو دفع. لا توجد بيانات حية أو معاملات.',
        );
    }
    setMode(false);
    const usage = add(page, 'small', '');
    // The conversation: earlier turns in the log, the running one below it. Memory only.
    const log = add(page, 'div', '', 'wai-log');
    const question = add(page, 'div', '', 'wai-q');
    question.hidden = true;
    const answer = add(page, 'output', '');
    const flag = add(page, 'div', '', 'wai-flag');
    // Report an answer without leaving the app (Google Play: AI-generated content).
    function reportable(box, q, a) {
      const open = add(box, 'button', tr('⚑ Antwort melden', '⚑ إبلاغ عن الرد'));
      open.type = 'button';
      open.onclick = () => {
        box.replaceChildren();
        add(box, 'span', tr('Frage und Antwort werden an Teiltool gesendet. Grund:', 'يُرسل السؤال والرد إلى Teiltool. السبب:'));
        for (
          const [reason, text] of [
            ['offensive', tr('Anstößig', 'مسيء')],
            ['wrong', tr('Falsch oder gefährlich', 'خطأ أو خطير')],
            ['other', tr('Anderes', 'سبب آخر')],
            ['', tr('Abbrechen', 'إلغاء')],
          ]
        ) {
          const pick = add(box, 'button', text);
          pick.type = 'button';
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
                p_answer: a,
              });
              ok = !error && data === 'ok';
            } catch { /* shown below */ }
            if (!current() || !box.isConnected) return;
            if (!ok) reportable(box, q, a);
            add(box, 'span', ok
              ? tr('Danke, die Meldung ist angekommen.', 'شكراً، وصل البلاغ.')
              : tr('Meldung nicht gesendet. Bitte erneut versuchen.', 'لم يُرسل البلاغ. حاول مجدداً.'));
          };
        }
      };
    }
    const label = add(page, 'label', tr('Nachricht an Maxi', 'رسالة إلى ماكسي'));
    const input = add(label, 'textarea', '');
    input.maxLength = 1000;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = tr('Beispiel: Text für einen Termin', 'مثال لطلب موعد');
    const actions = add(page, 'footer', '');
    const send = add(actions, 'button', tr('Senden', 'إرسال'), 'btn primary');
    const stop = add(actions, 'button', tr('Stoppen', 'إيقاف'), 'btn ghost');
    const retry = add(actions, 'button', tr('Status prüfen', 'تحقق من الحالة'), 'btn ghost');
    stop.type = retry.type = 'button';
    // Voice: recorded in the browser and only played back here. Nothing is uploaded or stored.
    const voiceRow = add(page, 'div', '', 'wai-voice');
    const mic = add(voiceRow, 'button', '', 'btn ghost');
    mic.type = 'button';
    const micText = (on) => {
      mic.textContent = on ? tr('⏹ Aufnahme beenden', '⏹ إنهاء التسجيل') : tr('🎤 Sprachnachricht', '🎤 تسجيل صوتي');
    };
    micText(false);
    // Voice conversation and mute (owner 22.12.2026). Maxi can speak through the browser's own voice; she
    // cannot listen until the AI is connected. Mute silences her and the open microphone.
    const talk = add(voiceRow, 'button', '', 'btn ghost');
    const mute = add(voiceRow, 'button', '', 'btn ghost');
    talk.type = mute.type = 'button';
    let live, muted = false;
    const talkText = () => {
      talk.textContent = live ? tr('⏹ Gespräch beenden', '⏹ إنهاء المحادثة') : tr('💬 Gespräch', '💬 محادثة صوتية');
      mic.disabled = !!live;
    };
    const muteText = () => {
      mute.textContent = muted ? tr('🔊 Ton an', '🔊 تشغيل الصوت') : tr('🔇 Stumm', '🔇 كتم الصوت');
      mute.setAttribute('aria-pressed', String(muted));
      for (const track of live?.getTracks() || []) track.enabled = !muted;
    };
    function speak(text) {
      if (muted || !W.speechSynthesis) return;
      W.speechSynthesis.cancel();
      const line = new W.SpeechSynthesisUtterance(text);
      line.lang = ar ? 'ar-SA' : 'de-DE';
      W.speechSynthesis.speak(line);
    }
    function hangUp() {
      if (live) stopTracks(live);
      live = null;
      W.speechSynthesis?.cancel();
    }
    let recorder, micTimer, waiting = false;
    const urls = [];
    const note = (text) => add(log, 'div', text, 'wai-a');
    // Keeps the order of the conversation: the finished turn moves up into the log.
    function flush() {
      if (question.textContent) add(log, 'div', question.textContent, 'wai-q');
      if (answer.textContent) {
        note(answer.textContent);
        reportable(add(log, 'div', '', 'wai-flag'), question.textContent, answer.textContent);
      }
      flag.replaceChildren();
      question.textContent = answer.textContent = '';
      question.hidden = true;
    }
    function stopTracks(stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    async function converse() {
      if (live) {
        hangUp();
        talkText();
        return;
      }
      if (waiting || recorder || !current()) return;
      waiting = true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!current()) {
          stopTracks(stream);
          return;
        }
        live = stream;
        talkText();
        muteText();
        const hello = tr('Hallo, ich bin Maxi. Zuhören kann ich erst, wenn die KI verbunden ist.',
          'مرحبا، أنا ماكسي. بقدر اسمعك بعد ما ينربط الذكاء الاصطناعي.');
        if (!pending) flush();
        note(hello);
        speak(hello);
      } catch {
        if (current()) note(tr('Mikrofon nicht verfügbar. Bitte im Browser erlauben.', 'المايك غير متاح. اسمح باستخدامه من المتصفح.'));
      } finally {
        waiting = false;
      }
    }
    async function record() {
      if (recorder) {
        recorder.stop();
        return;
      }
      if (waiting || live || !current()) return;
      waiting = true;
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!current()) {
          stopTracks(stream);
          return;
        }
        const chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
          clearTimeout(micTimer);
          stopTracks(stream);
          const type = recorder?.mimeType;
          recorder = null;
          if (!current()) return;
          micText(false);
          if (!pending) flush();
          const audio = add(log, 'audio', '', 'wai-q');
          audio.controls = true;
          audio.src = URL.createObjectURL(new Blob(chunks, { type }));
          urls.push(audio.src);
          note(tr('Sprache kann ich noch nicht verstehen: Die KI ist noch nicht verbunden. Die Aufnahme bleibt nur auf diesem Gerät.',
            'لسا ما بقدر أفهم الصوت: الذكاء الاصطناعي لسا مو مربوط. التسجيل بيبقى على هالجهاز بس.'));
        };
        recorder.start();
        micText(true);
        micTimer = setTimeout(() => recorder?.stop(), 60000);
      } catch {
        if (stream) stopTracks(stream);
        recorder = null;
        if (current()) note(tr('Mikrofon nicht verfügbar. Bitte im Browser erlauben.', 'المايك غير متاح. اسمح باستخدامه من المتصفح.'));
      } finally {
        waiting = false;
      }
    }
    mic.onclick = record;
    talk.onclick = converse;
    mute.onclick = () => {
      muted = !muted;
      if (muted) W.speechSynthesis?.cancel();
      muteText();
    };
    talkText();
    muteText();
    const status = add(page, 'p', '');
    status.setAttribute('role', 'status');
    let active = true, controller, pending, canRetry = false;
    const turns = []; // earlier turns of this page, memory only
    const same = () =>
      active && session === owner && owner.authId === uid &&
      owner.company?.id === company && owner.page === 'werkstattai' && WP.features.werkstattAI === true &&
      roleCan('werkstattai') === true;
    const current = () => page.isConnected && same();
    const offline = tr('Offline. Bitte Verbindung prüfen.', 'لا يوجد اتصال. تحقّق من الشبكة.');
    const unavailable = tr('Testdienst nicht verfügbar.', 'خدمة الاختبار غير متاحة.');
    const unclear = tr('Ergebnis offen. Erst Status prüfen.', 'النتيجة غير مؤكدة. تحقّق من الحالة أولاً.');
    const invalid = tr('Testfrage ohne persönliche Daten eingeben.', 'أدخل سؤالاً تجريبياً بلا بيانات شخصية.');
    const errors = {
      400: invalid,
      401: tr('Bitte erneut anmelden.', 'سجّل الدخول مجدداً.'),
      403: tr('Kein Zugriff.', 'لا تملك صلاحية الوصول.'),
      429: tr('Limit erreicht.', 'تم بلوغ الحد.'),
    };
    function controls() {
      stop.hidden = !controller;
      retry.textContent = canRetry
        ? tr('Erneut senden', 'إعادة الإرسال')
        : tr('Status prüfen', 'تحقق من الحالة');
      retry.hidden = !!controller || (!pending && status.textContent !== unavailable);
      send.disabled = !!controller || !!pending || !navigator.onLine;
      input.disabled = !!pending;
    }
    function cancel() {
      controller?.abort();
      controller = null;
      status.textContent = navigator.onLine ? (pending ? unclear : unavailable) : offline;
      controls();
    }
    const online = () => {
      if (current()) run('usage');
    };
    const observer = new MutationObserver(() => {
      if (!page.isConnected) close();
    });
    observer.observe(document.getElementById('app') || root, { childList: true, subtree: true });
    function close() {
      active = false;
      controller?.abort();
      controller = null;
      pending = null;
      input.value = '';
      turns.length = 0;
      clearTimeout(micTimer);
      if (recorder) {
        stopTracks(recorder.stream);
        recorder.ondataavailable = recorder.onstop = null;
        recorder = null;
      }
      hangUp();
      for (const url of urls.splice(0)) URL.revokeObjectURL(url);
      for (const el of [answer, status, usage, question, flag, badge, hint, mic, talk, mute, ...log.children]) el.textContent = '';
      log.replaceChildren();
      for (const el of page.querySelectorAll('button')) el.onclick = null;
      page.onsubmit = null;
      // no text stays behind on logout or workshop change
      for (const el of persona.querySelectorAll('strong, button')) el.textContent = '';
      for (const el of [flag, log, persona]) el.replaceChildren();
      page.replaceChildren();
      observer.disconnect();
      W.removeEventListener('offline', cancel);
      W.removeEventListener('online', online);
      W.removeEventListener('pagehide', close);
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
    W.addEventListener('offline', cancel);
    W.addEventListener('online', online);
    W.addEventListener('pagehide', close);
    function bind() {
      document.getElementById('company')?.addEventListener('change', close, true);
      document.getElementById('logout')?.addEventListener('click', close, true);
    }
    bind();
    // Any change of the app language closes the page, also between two languages
    // that both show it in German.
    const attach = (draw) => {
      if (!same() || db.settings.uiLang !== ui) return false;
      if (draw) {
        document.getElementById('content').replaceChildren(page);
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
      }, 28000);
      status.textContent = tr('Verbindung …', 'جارٍ الاتصال…');
      controls();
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
          const code = error.context?.status;
          if (action === 'send' && [400, 401, 403, 429].includes(code)) pending = null;
          status.textContent = errors[code] || (pending ? unclear : unavailable);
          return;
        }
        if (!['mock', 'live'].includes(data?.mode) || data.request_id !== body.request_id || !data.quota) throw Error();
        const q = data.quota;
        setMode(data.mode === 'live');
        usage.textContent = tr('Monat · Nachrichten', 'رسائل الشهر') + ' ' + q.used + ' / ' + q.limit +
          (q.percent >= 70 ? ' · ' + tr('Auslastung', 'الاستهلاك') + ' ' + q.percent + '%' : '');
        status.textContent = tr('Verbunden', 'متصل');
        if (action === 'send') {
          if (typeof data.answer !== 'string') throw Error();
          answer.textContent = data.answer;
          speak(data.answer);
          reportable(flag, pending.message, data.answer);
          if (data.mode === 'live') turns.push({ q: pending.message, a: data.answer });
          input.value = '';
          pending = null;
        } else if (action === 'status') {
          if (data.state === 'missing') {
            canRetry = true;
            status.textContent = tr('Kein Eintrag. Erneut senden möglich.', 'لا يوجد سجل. يمكن إعادة الإرسال.');
          } else if (data.state === 'settled') {
            pending = null;
            input.value = '';
            status.textContent = tr(
              'Abgeschlossen. Antwort nicht gespeichert.',
              'اكتمل الطلب ولم تُحفظ الإجابة.',
            );
          } else status.textContent = unclear;
        } else if (pending) status.textContent = unclear;
      } catch {
        if (valid()) status.textContent = pending ? unclear : unavailable;
      } finally {
        clearTimeout(timer);
        if (valid()) {
          controller = null;
          controls();
        }
      }
    }
    stop.onclick = cancel;
    retry.onclick = () => run(canRetry ? 'send' : pending ? 'status' : 'usage');
    page.onsubmit = (e) => {
      e.preventDefault();
      if (!current() || controller || pending || !navigator.onLine) return;
      const message = input.value.trim();
      if (
        !message ||
        /[<>@\p{Cc}\p{Cf}]|https?:|www\.|\p{N}{5}|(?:\p{N}[ .()+/-]*){7}|[a-z0-9]{17}|\b(?:iban|vin|password|passwort|bearer)\b|sk-/iu
          .test(message.normalize('NFKC'))
      ) {
        status.textContent = invalid;
        return;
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
    };
    run('usage');
  });
})(window);
