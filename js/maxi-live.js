// The live conversation with OpenAI (GPT-Live over WebRTC, owner 23.12.2026): sound flows directly between this device
// and OpenAI, the workshop's server only opens the session (supabase/functions/maxi-voice). Text of both sides, web
// sources and requests for program commands arrive on the data channel. One conversation lasts at most ten minutes and
// ends by itself after a minute of silence, because every minute costs money. In a loud workshop the microphone is open only while the user holds the button (hold, press).
(function (W) {
  const WP = W.WP = W.WP || {};
  const QUIET = 60000, BEAT = 40000;
  // o: open(sdp) -> {sdp, id, live, seconds}, end(id, seconds, lookups, live), beat(id) -> false when the server ended it, onState, onText(role, delta),
  //    onCommand(text) -> string, onSources(list), onProblem(code), onEnd()
  function create(o) {
    let pc, channel, stream, sound, id = null, live = null, pulse, begun = 0, seconds = 0, lookups = 0, timer, quiet, idle, muted = false, holding = false, pressed = false;
    let closed = false, calls = 0, limit = 600, spoke = null;
    const active = () => !!pc;
    const send = (message) => {
      if (channel?.readyState === 'open') channel.send(JSON.stringify({ event_id: 'c' + (++calls), ...message }));
    };
    const used = () => Math.max(seconds, begun ? (Date.now() - begun) / 1000 : 0);
    // The microphone hears only when nobody muted it and, with the button, only while it is pressed.
    function hear() {
      for (const track of stream?.getAudioTracks?.() || stream?.getTracks() || []) track.enabled = !muted && (!holding || pressed);
    }
    function alive() {
      clearTimeout(quiet);
      quiet = setTimeout(stop, QUIET);
    }
    function speaking() {
      o.onState('speaking');
      clearTimeout(idle);
      idle = setTimeout(() => active() && o.onState('listening'), 1200);
    }
    function sources(item) {
      const list = (item.content || []).flatMap((part) => part.annotations || []).filter((a) => a.type === 'url_citation')
        .map((a) => ({ url: a.url, title: a.title }));
      if (list.length) o.onSources(list);
    }
    async function backend(event) {
      if (event?.type !== 'response.output_item.done' || !event.item) return;
      if (event.item.type === 'message') sources(event.item);
      if (event.item.type !== 'function_call' || event.item.name !== 'workshop_command') return;
      let output;
      try {
        output = await o.onCommand(String(JSON.parse(event.item.arguments).command || '').slice(0, 500));
      } catch {
        output = 'The command failed. Nothing was changed.';
      }
      send({ type: 'response.item.create', item: { type: 'function_call_output', call_id: event.item.call_id, output: JSON.stringify({ status: output }) } });
      send({ type: 'response.create' });
    }
    function receive(raw) {
      let e;
      try {
        e = JSON.parse(raw);
      } catch {
        return;
      }
      switch (e.type) {
        case 'session.started':
          o.onState('listening');
          break;
        case 'session.input_transcript.delta':
          alive();
          o.onText('user', String(e.delta || ''));
          break;
        case 'session.output_transcript.delta':
          alive();
          spoke?.();
          speaking();
          o.onText('maxi', String(e.delta || ''));
          break;
        case 'session.delegation.created':
          alive();
          lookups++;
          o.onState('thinking');
          break;
        case 'response.event':
          alive();
          backend(e.event);
          break;
        case 'session.usage.updated':
          seconds = Number(e.usage?.seconds) || seconds;
          break;
        case 'session.closed':
          seconds = Number(e.usage?.seconds) || seconds;
          finish();
          break;
        case 'error':
          W.console?.warn('maxi live', e.error?.code, e.error?.param);
          break;
      }
    }
    // Takes everything down once: microphone, connection, timers. Then the length goes to the ledger.
    function finish() {
      if (!pc) return;
      const call = id, length = used(), count = lookups, name = live;
      clearInterval(pulse);
      clearTimeout(timer);
      clearTimeout(quiet);
      clearTimeout(idle);
      if (channel) channel.onmessage = channel.onclose = null;
      pc.ontrack = pc.onconnectionstatechange = null;
      for (const track of stream?.getTracks() || []) track.stop();
      pc.close();
      if (sound) sound.srcObject = null;
      pc = channel = stream = sound = null;
      id = live = null;
      begun = seconds = lookups = 0;
      if (call) o.end(call, length, count, name);
      if (!closed) {
        o.onState('idle');
        o.onEnd();
      }
    }
    function stop() {
      if (!pc) return;
      if (channel?.readyState === 'open') {
        send({ type: 'session.close' });
        for (const track of stream?.getTracks() || []) track.stop();
        // The last usage arrives with session.closed. Without it the clock of this device counts.
        clearTimeout(timer);
        timer = setTimeout(finish, 2500);
      } else finish();
    }
    // Must run inside the tap of the user: phones allow microphone and sound only then.
    async function start() {
      if (closed || pc) return;
      const mine = pc = new W.RTCPeerConnection();
      const still = () => pc === mine && !closed;
      const t0 = Date.now(), times = {}, mark = (name) => (times[name] ??= Date.now() - t0);
      spoke = () => {
        spoke = null;
        mark('speaks');
        W.WP.MaxiLive.times = times; // how long each part of the start took, for looking up a slow start
        W.console?.info?.('maxi start ms', JSON.stringify(times));
      };
      o.onState('thinking');
      try {
        sound = new W.Audio();
        sound.autoplay = true;
        sound.setAttribute('playsinline', '');
        mine.ontrack = (e) => {
          if (!still()) return;
          sound.srcObject = e.streams[0] || new W.MediaStream([e.track]);
          sound.muted = muted;
          sound.play?.()?.catch?.(() => {});
        };
        mine.onconnectionstatechange = () => {
          if (mine.connectionState !== 'failed') return;
          finish();
          if (!closed) o.onProblem('lost');
        };
        let mic;
        try {
          mic = await W.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        } catch {
          if (still()) {
            finish();
            o.onProblem('noMic');
          }
          return;
        }
        mark('microphone');
        if (!still()) {
          for (const track of mic.getTracks()) track.stop();
          return;
        }
        stream = mic;
        hear();
        for (const track of mic.getTracks()) mine.addTrack(track, mic);
        channel = mine.createDataChannel('oai-events');
        channel.onmessage = (e) => receive(e.data);
        channel.onclose = finish;
        await mine.setLocalDescription(await mine.createOffer());
        await new Promise((done) => {
          if (mine.iceGatheringState === 'complete') return done();
          // The provider finds the way to this device by itself, a long search for addresses only delays the first word.
          const wait = setTimeout(done, 200);
          mine.onicegatheringstatechange = () => {
            if (mine.iceGatheringState !== 'complete') return;
            clearTimeout(wait);
            done();
          };
        });
        if (!still()) return;
        mark('offer');
        const answer = await o.open(mine.localDescription.sdp);
        mark('server');
        if (!still()) {
          if (answer?.id) o.end(answer.id, 15, 0, answer.live);
          return;
        }
        if (!answer?.sdp) {
          finish();
          o.onProblem(answer?.problem || 'unavailable');
          return;
        }
        id = answer.id;
        live = answer.live || null;
        begun = Date.now();
        // The server hangs up a conversation whose page gives no signs of life, and says so when it did.
        pulse = setInterval(async () => {
          const mineNow = id;
          if (!mineNow || await o.beat?.(mineNow) !== false || id !== mineNow) return;
          // Ended for time, or because the server heard nothing from this page for too long (review A2, B31).
          o.onProblem((Date.now() - begun) / 1000 >= limit - 10 ? 'callTime' : 'callLost');
          finish();
        }, BEAT);
        limit = answer.seconds || limit;
        await mine.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
        timer = setTimeout(() => {
          o.onProblem('callTime');
          stop();
        }, limit * 1000);
        alive();
      } catch {
        if (!still()) return;
        finish();
        o.onProblem('unavailable');
      }
    }
    return {
      start,
      stop,
      active,
      id: () => id,
      used,
      lookups: () => lookups,
      // Something the assistant should know now, for example that a photo was taken.
      tell: (content) => send({ type: 'session.thinking.append', delegation_id: null, content }),
      // Neither listens nor speaks, the conversation goes on.
      mute(on) {
        muted = on;
        hear();
        if (sound) sound.muted = on;
      },
      hold(on) {
        holding = on;
        pressed = false;
        hear();
      },
      press(on) {
        pressed = on;
        hear();
      },
      close() {
        if (channel?.readyState === 'open') send({ type: 'session.close' });
        closed = true;
        finish();
        o = { onState() {}, onEnd() {}, onText() {}, onSources() {}, onProblem() {}, end() {} };
      },
    };
  }
  WP.MaxiLive = { create, supported: () => !!(W.RTCPeerConnection && W.navigator?.mediaDevices?.getUserMedia) };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiLive;
})(typeof window !== 'undefined' ? window : globalThis);
