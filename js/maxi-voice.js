// Speech for Maxi: dictation, conversation, speaking, mute and reconnection. Uses only what the browser offers,
// no paid service. Speech recognition of most browsers runs at the browser maker, so the page asks first, unless
// the browser can do it on the device.
(function (W) {
  const WP = W.WP = W.WP || {};
  const locales = {
    de: 'de-DE', ar: 'ar-SA', en: 'en-GB', tr: 'tr-TR', sr: 'sr-RS', ru: 'ru-RU', pl: 'pl-PL', es: 'es-ES',
  };
  const names = {
    frau: /female|woman|anna|petra|hedda|katja|vicki|marlene|helena|laila|hoda|salma|zariyah|amira|zira|samantha|susan|hazel|sonia|libby|seda|emel|yelda|filiz|irina|svetlana|milena|zosia|paulina|zofia|ewa|monica|mónica|elvira|laura|sophie|sofija/i,
    mann: /\bmale|\bman\b|markus|stefan|conrad|yannick|hans|viktor|martin|maged|majed|naayf|hamed|shakir|tarik|david|george|ryan|daniel|thomas|ahmet|cem|tolga|dmitry|pavel|yuri|marek|adam|krzysztof|jorge|pablo|alvaro|álvaro|diego|nicholas/i,
  };
  const recognizer = () => W.SpeechRecognition || W.webkitSpeechRecognition;
  // The voice that fits the chosen person. Without a matching one the pitch makes the difference.
  function pickVoice(voices, lang, face) {
    const own = voices.filter((v) => String(v.lang).replace('_', '-').toLowerCase().startsWith(lang));
    const other = face === 'mann' ? 'frau' : 'mann';
    const match = own.find((v) => names[face].test(v.name) && !(face === 'mann' && /female/i.test(v.name)));
    const voice = match || own.find((v) => !names[other].test(v.name)) || own[0] || null;
    return { voice, pitch: match ? 1 : face === 'mann' ? 0.75 : 1.1 };
  }
  // True when the browser can recognise this language on the device, without sending the voice anywhere.
  async function onDevice(lang) {
    try {
      const state = await recognizer().available({ langs: [locales[lang]], processLocally: true });
      return state === 'available';
    } catch {
      return false;
    }
  }
  function create(o) {
    let rec, mode = null, muted = false, tries = 0, timer, closed = false, local = false, speaking = false;
    const state = (s) => !closed && o.onState(s);
    function drop() {
      clearTimeout(timer);
      if (!rec) return;
      const old = rec;
      rec = null;
      old.onresult = old.onerror = old.onend = null;
      try {
        old.abort();
      } catch { /* already stopped */ }
    }
    function listen() {
      drop();
      if (closed || !mode || muted || speaking) return;
      const R = recognizer(), mine = new R();
      rec = mine;
      let final = '', fatal = '';
      mine.lang = locales[o.lang] || 'de-DE';
      mine.interimResults = mode === 'dictate';
      mine.continuous = mode === 'dictate';
      if (local) mine.processLocally = true;
      mine.onresult = (e) => {
        tries = 0;
        let text = '';
        for (const r of e.results) text += r[0].transcript + ' ';
        text = text.replace(/\s+/g, ' ').trim();
        if (mode === 'dictate') o.onDictation(text);
        else if (e.results[e.results.length - 1].isFinal) final = text;
      };
      mine.onerror = (e) => {
        if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) {
          fatal = e.error;
        } else if (e.error !== 'no-speech' && e.error !== 'aborted') tries++;
      };
      mine.onend = () => {
        if (rec !== mine) return;
        rec = null;
        if (fatal) {
          stop();
          o.onProblem(fatal);
        } else if (mode === 'dictate') {
          stop();
        } else if (final) {
          state('thinking');
          o.onUtterance(final);
        } else if (tries >= 3) {
          state('lost');
        } else {
          // Silence starts again at once, a real fault waits longer each time.
          timer = setTimeout(listen, tries ? 300 * 3 ** tries : 150);
        }
      };
      try {
        mine.start();
        state('listening');
      } catch {
        drop();
        stop();
        o.onProblem('start');
      }
    }
    // A conversation may open with a greeting; listening starts when it has been spoken.
    async function start(kind, greeting) {
      if (closed) return;
      stop();
      mode = kind;
      tries = 0;
      local = await onDevice(o.lang);
      if (closed || mode !== kind) return;
      o.onMode(kind);
      if (greeting) speak(greeting);
      else listen();
    }
    function stop() {
      mode = null;
      drop();
      hush();
      state('idle');
      if (!closed) o.onMode(null);
    }
    function hush() {
      speaking = false;
      W.speechSynthesis?.cancel();
    }
    // Speaks the text, then listens again during a conversation. Muted: no sound, the conversation goes on.
    function speak(text) {
      const next = () => {
        speaking = false;
        if (closed) return;
        if (mode === 'talk') listen();
        else state('idle');
      };
      hush();
      drop();
      if (muted || !W.speechSynthesis || !W.SpeechSynthesisUtterance || !text) {
        next();
        return;
      }
      const line = new W.SpeechSynthesisUtterance(text.slice(0, 2000));
      const { voice, pitch } = pickVoice(W.speechSynthesis.getVoices?.() || [], o.lang, o.face());
      line.lang = locales[o.lang] || 'de-DE';
      if (voice) line.voice = voice;
      line.pitch = pitch;
      line.onend = line.onerror = () => speaking && next();
      speaking = true;
      state('speaking');
      W.speechSynthesis.speak(line);
    }
    return {
      start,
      stop,
      speak,
      mode: () => mode,
      muted: () => muted,
      mute(on) {
        muted = on;
        if (on) {
          drop();
          if (speaking) {
            hush();
          }
          state('idle');
        } else if (mode) listen();
      },
      // After an interruption (network, sleeping phone): same conversation, new recogniser.
      reconnect() {
        tries = 0;
        if (mode) listen();
      },
      interrupted() {
        if (!mode) return;
        drop();
        hush();
        state('lost');
      },
      close() {
        mode = null;
        drop();
        hush();
        closed = true;
        o = { lang: 'de' };
      },
    };
  }
  WP.MaxiVoice = { create, pickVoice, onDevice, supported: () => !!recognizer() };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiVoice;
})(typeof window !== 'undefined' ? window : globalThis);
