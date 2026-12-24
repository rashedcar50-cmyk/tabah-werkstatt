// Isolated UI contract, all network requests intercepted. No real Auth or data.
// Page callbacks use globalThis, which is the page's window in Chromium (also lint-clean under Deno rules).
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    args: ['--js-flags=--expose-gc'],
  });
  try {
    for (const [lang, width, scheme] of [['de', 1200, 'light'], ['ar', 360, 'dark']]) {
      const page = await browser.newPage({ viewport: { width, height: 760 }, colorScheme: scheme });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(3000);
      await page.route(
        '**/*',
        (r) =>
          r.request().isNavigationRequest()
            ? r.fulfill({
              contentType: 'text/html',
              body: '<div id="app"><select id="company"></select><div id="content"></div></div>',
            })
            : r.abort(),
      );
      await page.goto('https://mock.invalid');
      for (const path of ['css/app.css', 'css/werkstatt-ai.css']) await page.addStyleTag({ path });
      await page.addScriptTag({ path: 'js/config.js' });
      await page.addScriptTag({
        content:
          fs.readFileSync('js/lookup.js', 'utf8').match(/function roleCan\(section\)\{[\s\S]*?\n\}/)[0],
      });
      await page.evaluate((lang) => {
        globalThis.db = { settings: { uiLang: lang } };
        globalThis.session = {
          authId: 'test',
          company: { id: 'a' },
          page: 'werkstattai',
          user: { role: 'developer' },
        };
        globalThis.calls = [];
        // Two workshops in one browser store, as in the app. Synthetic rows only.
        Object.assign(globalThis.db, {
          customers: [{ id: 'c1', companyId: 'a', name: 'Max Muster', phone: '0160 1112223' }, { id: 'c9', companyId: 'b', name: 'Fremd Kunde', phone: '0170 9998887' }],
          vehicles: [{ id: 'v1', companyId: 'a', customerId: 'c1', plate: 'HH-AB 123', make: 'VW', model: 'Golf' }, { id: 'v9', companyId: 'b', customerId: 'c9', plate: 'B-ZZ 999', make: 'BMW', model: '3' }],
          repairs: [{ id: 'r1', companyId: 'a', vehicleId: 'v1', status: 'working', complaint: 'Ruckelt', date: '2026-12-20' }, { id: 'r9', companyId: 'b', vehicleId: 'v9', status: 'working', complaint: 'Fremd' }],
          appointments: [],
        });
        globalThis.audits = [];
        globalThis.companyRows = (name) => (globalThis.db[name] || []).filter((x) => x.companyId === globalThis.session.company.id);
        globalThis.canEdit = () => true;
        globalThis.todayISO = () => '2026-12-22';
        globalThis.id = (prefix) => prefix + '_' + crypto.randomUUID();
        globalThis.audit = (action, detail) => globalThis.audits.push([action, detail]);
        globalThis.save = () => {};
        // The browser's speech services, replaced by stand-ins the test drives by hand.
        globalThis.recs = [];
        globalThis.spoken = [];
        globalThis.SpeechRecognition = class {
          constructor() {
            globalThis.recs.push(this);
          }
          start() {
            this.on = true;
          }
          abort() {
            this.on = false;
          }
          static available() {
            return Promise.resolve('unavailable');
          }
        };
        globalThis.SpeechSynthesisUtterance = class {
          constructor(text) {
            this.text = text;
          }
        };
        Object.defineProperty(globalThis, 'speechSynthesis', {
          configurable: true,
          value: {
            cancel() {},
            getVoices: () => [],
            speak(line) {
              globalThis.spoken.push(line.text);
              globalThis.lastLine = line;
            },
          },
        });
        const s = { user: { id: 'test' }, access_token: 'synthetic' };
        globalThis.features = { data: [], error: null };
        globalThis.supabaseClient = {
          from: (table) => ({
            select: () => ({
              eq: (col, cid) => ({
                // Same contract as the Supabase builder: a Promise that rejects on an unexpected query.
                limit: () =>
                  new Promise((resolve) => {
                    if (table !== 'workshop_features' || col !== 'company_id' || cid !== 'a') throw Error();
                    resolve(globalThis.features);
                  }),
              }),
            }),
          }),
          auth: {
            getSession: () => ({ data: { session: s } }),
            onAuthStateChange: (fn) => {
              globalThis.authEvent = fn;
              return { data: { subscription: { unsubscribe() {} } } };
            },
          },
          rpc: (name, args) => {
            if (name === 'maxi_package') return Promise.resolve({ data: globalThis.packState ?? null, error: null });
            globalThis.reports = [...(globalThis.reports ?? []), [name, args]];
            return { data: globalThis.reportResult ?? 'ok', error: null };
          },
          functions: {
            async invoke(name, { body, headers }) {
              if (name === 'maxi-voice') {
                const b = body instanceof FormData ? Object.fromEntries(body) : body;
                globalThis.voiceCalls = [...(globalThis.voiceCalls ?? []), b];
                return b.action === 'start'
                  ? { data: { request_id: b.request_id, sdp: 'v=0 answer', seconds: 600 } }
                  : b.action === 'look'
                  ? { data: globalThis.lookAnswer }
                  : { data: b.action === 'end' ? { state: 'settled' } : { text: 'Radlager vorne links macht Geräusche' } };
              }
              if (name !== 'werkstatt-ai' || headers.Authorization !== 'Bearer synthetic') throw Error();
              globalThis.calls.push(body);
              const data = {
                request_id: body.request_id,
                mode: globalThis.mode ?? 'mock',
                quota: { used: 1, limit: 10, percent: 10 },
                answer: globalThis.answerText ?? '<img src=x onerror=alert()>',
                state: 'missing',
                ...(globalThis.answerSources ? { sources: globalThis.answerSources } : {}),
              };
              if (!body.action && globalThis.delay) await new Promise((resolve) => globalThis.finish = resolve);
              return { data };
            },
          },
        };
      }, lang);
      await page.addScriptTag({ path: 'js/workshop-features.js' });
      await page.addScriptTag({ path: 'js/maxi-text.js' });
      await page.addScriptTag({ path: 'js/maxi-voice.js' });
      await page.addScriptTag({ path: 'js/maxi-live.js' });
      await page.addScriptTag({ path: 'js/maxi-control.js' });
      await page.addScriptTag({ path: 'js/maxi-plans.js' });
      await page.addScriptTag({ path: 'js/teile-katalog.js' });
      await page.addScriptTag({ path: 'js/maxi-teile.js' });
      await page.addScriptTag({ path: 'js/schein-engine.js' });
      await page.addScriptTag({ path: 'js/maxi-schein.js' });
      await page.addScriptTag({ path: 'js/maxi-quellen.js' });
      await page.addScriptTag({ path: 'js/maxi-diagnose.js' });
      await page.addScriptTag({ path: 'js/maxi-actions.js' });
      await page.addScriptTag({ path: 'js/werkstatt-ai.js' });
      assert.equal(await page.evaluate(() => roleCan('werkstattai')), false);
      // Fail closed: a workshop with an owner section choice, then a failed read, never shows the page.
      for (const rows of [{ data: [{ features: ['customers'] }], error: null }, { data: null, error: { message: 'x' } }]) {
        await page.evaluate(async (rows) => {
          globalThis.features = rows;
          WP.features.werkstattAI = true;
          await WP.Features.load();
          WP.pages.werkstattai();
        }, rows);
        assert.equal(await page.evaluate(() => roleCan('werkstattai')), false);
        assert.equal(await page.locator('.wai').count(), 0);
      }
      await page.evaluate(async () => {
        globalThis.features = { data: [], error: null };
        await WP.Features.load();
        WP.pages.werkstattai();
      });
      const input = page.locator('.wai textarea'), send = page.locator('.wai footer button').first();
      await page.waitForFunction(() => globalThis.calls.length === 1);
      assert.equal(await page.locator('.wai').getAttribute('dir'), lang === 'ar' ? 'rtl' : 'ltr');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await input.fill('a@example.invalid');
      await send.click();
      assert.equal(await page.evaluate(() => calls.length), 1);
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => document.querySelector('output').textContent.includes('<img'));
      assert.equal(await page.locator('output img').count(), 0);
      // Report the answer inside the page: first a refused, then an accepted report.
      await page.evaluate(() => globalThis.reportResult = 'limit');
      await page.locator('.wai-flag button').first().click();
      await page.locator('.wai-flag button').nth(1).click();
      await page.waitForFunction(() => document.querySelector('.wai-flag span') && document.querySelector('.wai-flag button'));
      await page.evaluate(() => globalThis.reportResult = 'ok');
      await page.locator('.wai-flag button').first().click();
      await page.locator('.wai-flag button').first().click();
      await page.waitForFunction(() => document.querySelector('.wai-flag span') && !document.querySelector('.wai-flag button'));
      assert.deepEqual(await page.evaluate(() => globalThis.reports), ['wrong', 'offensive'].map((r) => ['wai_report_v1', {
        p_company: 'a', p_reason: r, p_question: 'Test', p_answer: '<img src=x onerror=alert()>',
      }]));
      await page.context().setOffline(true);
      await page.waitForFunction(() => document.querySelector('.wai footer button').disabled);
      await page.context().setOffline(false);
      await page.evaluate(() => globalThis.delay = true);
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => !!globalThis.finish);
      await page.locator('.wai footer button').nth(1).click();
      await page.locator('.wai footer button').last().click();
      assert.equal(await page.evaluate(() => calls.at(-1).action), 'status');
      await page.evaluate(() => {
        globalThis.delay = false;
        globalThis.finish();
      });
      await page.locator('.wai footer button').last().click();
      assert.equal(await page.evaluate(() => new Set(calls.slice(-3).map((c) => c.request_id)).size), 1);
      // A background sync rebuilds the whole shell while an answer is on its way.
      const redraw = () =>
        page.evaluate(() => {
          document.querySelector('#app').innerHTML = '<select id="company"></select><div id="content"></div>';
          WP.run('beforeRender', globalThis.session);
          WP.pages.werkstattai();
        });
      await page.evaluate(() => {
        globalThis.delay = true;
        globalThis.finish = null;
      });
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => !!globalThis.finish);
      const before = await page.evaluate(() => calls.length);
      await redraw();
      await page.evaluate(() => globalThis.finish());
      await page.waitForFunction(() => document.querySelector('output')?.textContent.includes('<img'));
      await redraw();
      assert.ok(await page.evaluate(() => document.querySelector('output').textContent.includes('<img')));
      assert.equal(await page.evaluate(() => calls.length), before, 'redraw sends nothing');
      // ---- Picture, voice and files (owner 22.12.2026) ----
      const state = (want) => page.waitForFunction((s) => document.querySelector('.wai').dataset.state === s, want);
      const say = (text) =>
        page.evaluate((text) => {
          const r = globalThis.recs.at(-1);
          r.onresult({ results: [Object.assign([{ transcript: text }], { isFinal: true })] });
          r.onend();
        }, text);
      const voiceButton = (n) => page.locator('.wai-voice button').nth(n);
      await page.evaluate(() => globalThis.delay = false);
      // Large picture inside the screen, then small at the bottom while the conversation goes on.
      await page.locator('.wai-portrait').click();
      assert.ok(await page.locator('.wai-stage').isVisible());
      assert.ok(await page.evaluate(() => {
        const b = document.querySelector('.wai-big').getBoundingClientRect();
        return b.width >= 240 && b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
      }));
      // The large picture can be moved out of the way and stays inside the screen.
      const grab = await page.locator('.wai-big').boundingBox();
      await page.mouse.move(grab.x + 20, grab.y + 20);
      await page.mouse.down();
      await page.mouse.move(-500, -500, { steps: 3 });
      await page.mouse.up();
      assert.deepEqual(await page.locator('.wai-stage').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.top)];
      }), [0, 0]);
      // The frame grows and shrinks at its corner to any size inside the screen. Size and place are kept.
      const size = () => page.locator('.wai-stage').evaluate((el) => Math.round(el.getBoundingClientRect().width));
      const pull = async (dx) => {
        const g = await page.locator('.wai-grip').boundingBox();
        await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
        await page.mouse.down();
        await page.mouse.move(g.x + g.width / 2 + dx, g.y + g.height / 2, { steps: 3 });
        await page.mouse.up();
      };
      const first = await size();
      await pull(-120);
      assert.equal(await size(), first - 120);
      await pull(5000);
      assert.ok(await page.locator('.wai-stage').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 300 && r.right <= innerWidth && r.bottom <= innerHeight;
      }));
      await pull(-5000);
      assert.equal(await size(), 160);
      assert.deepEqual(await page.evaluate(() => db.settings.maxiFrame), { w: 160, x: 0, y: 0 });
      // Two taps fill the screen, two more bring the frame back.
      const twice = async () => {
        const b = await page.locator('.wai-big').boundingBox();
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { clickCount: 2 });
      };
      await twice();
      assert.deepEqual(await page.locator('.wai-stage').evaluate((el) => {
        const r = el.getBoundingClientRect(), b = el.querySelector('.wai-big').getBoundingClientRect();
        return [r.left, r.top, r.width === innerWidth, r.height === innerHeight, b.width > 250 && b.bottom <= innerHeight];
      }), [0, 0, true, true, true]);
      await twice();
      assert.equal(await size(), 160);
      await pull(140);
      assert.equal(await size(), 300);
      // No backdrop: the page behind the large picture stays visible and usable.
      assert.ok(await page.evaluate(() => {
        const s = document.querySelector('.wai-stage').getBoundingClientRect();
        return s.width * s.height < innerWidth * innerHeight * 0.6 && !document.querySelector('.wai-stage').contains(document.elementFromPoint(innerWidth - 4, innerHeight - 4));
      }));
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => document.querySelector('output')?.textContent.includes('<img'));
      assert.ok(await page.locator('.wai-stage').isVisible());
      await page.locator('.wai-stage button').first().click();
      assert.ok(await page.locator('.wai-mini').isVisible());
      assert.equal(await page.locator('.wai-stage').isVisible(), false);
      assert.ok(await page.evaluate(() => {
        const m = document.querySelector('.wai-mini').getBoundingClientRect();
        return [...document.querySelectorAll('.wai footer button, .wai textarea, .wai-voice button')].every((el) => {
          el.scrollIntoView({ block: 'center' });
          const r = el.getBoundingClientRect();
          return !r.width || m.right <= r.left || m.left >= r.right || m.bottom <= r.top || m.top >= r.bottom;
        });
      }), 'the small picture covers neither the text field nor the send button');
      await page.evaluate(() => globalThis.answerText = 'Siehe https://example.invalid/a?b=1. Ende');
      await input.fill('Test');
      await send.click();
      await page.waitForSelector('output a');
      assert.deepEqual(
        await page.locator('output a').evaluate((a) => [a.getAttribute('href'), a.target, a.rel, a.parentNode.textContent]),
        ['https://example.invalid/a?b=1', '_blank', 'noopener noreferrer', 'Siehe https://example.invalid/a?b=1. Ende'],
      );
      await page.evaluate(() => globalThis.answerText = undefined);
      await page.locator('.wai-mini').click();
      assert.ok(await page.locator('.wai-stage').isVisible());
      await page.locator('.wai-stage button').nth(1).click();
      assert.equal(await page.locator('.wai-stage, .wai-mini').evaluateAll((l) => l.filter((el) => !el.hidden).length), 0);
      // Dictation: asks once before the browser's speech service is used, then writes into the text field.
      await voiceButton(0).click();
      assert.equal(await page.evaluate(() => globalThis.recs.length), 0);
      await page.locator('.wai-consent button').first().click();
      await state('listening');
      assert.equal(await page.evaluate(() => db.settings.maxiSpeechOk), true);
      await page.evaluate(() =>
        globalThis.recs[0].onresult({ results: [Object.assign([{ transcript: 'Bremse vorne' }], { isFinal: true })] })
      );
      assert.equal(await input.inputValue(), 'Bremse vorne');
      await voiceButton(0).click();
      await state('idle');
      await input.fill('');
      // Conversation: greeting, listening, question, spoken answer, listening again.
      const sent = await page.evaluate(() => calls.length);
      await voiceButton(1).click();
      await state('speaking');
      assert.equal(await page.evaluate(() => globalThis.spoken.length), 1);
      await page.evaluate(() => globalThis.lastLine.onend());
      await state('listening');
      await say('Test');
      await page.waitForFunction(() => globalThis.spoken.length === 2);
      assert.deepEqual(await page.evaluate(() => [calls.at(-1).message, globalThis.spoken[1]]), ['Test', '<img src=x onerror=alert()>']);
      // The picture grows and shrinks during the call without ending it.
      await page.locator('.wai-portrait').click();
      await page.locator('.wai-stage button').first().click();
      await page.evaluate(() => globalThis.lastLine.onend());
      await state('listening');
      // Personal data is not sent. Maxi says so and listens again.
      await say('a@example.invalid');
      await page.waitForFunction(() => globalThis.spoken.length === 3);
      assert.equal(await page.evaluate(() => calls.length), sent + 1);
      await page.evaluate(() => globalThis.lastLine.onend());
      await state('listening');
      // Mute: no sound, microphone closed, the call stays. The choice is kept.
      await voiceButton(2).click();
      await state('idle');
      assert.deepEqual(await page.evaluate(() => [globalThis.recs.at(-1).on, db.settings.maxiMuted]), [false, true]);
      await voiceButton(2).click();
      await state('listening');
      // Interruption and reconnection.
      await page.context().setOffline(true);
      await state('lost');
      assert.ok(await voiceButton(3).isVisible());
      await page.context().setOffline(false);
      await state('listening');
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await state('listening');
      await voiceButton(1).click();
      await state('idle');
      assert.equal(await page.evaluate(() => globalThis.recs.at(-1).on), false);
      // Pictures and documents open inside the page, other file types are refused.
      const files = page.locator('.wai input[type=file]:not([capture])');
      await files.setInputFiles({
        name: 'tester.png',
        mimeType: 'image/png',
        buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
      });
      await page.locator('.wai-pic').click();
      assert.ok(await page.locator('.wai-view').isVisible());
      await page.locator('.wai-view button').click();
      assert.equal(await page.locator('.wai-view').isVisible(), false);
      await files.setInputFiles({ name: 'bericht.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
      assert.match(await page.locator('.wai-doc').getAttribute('href'), /^blob:/);
      await files.setInputFiles({ name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('<script>1</script>') });
      assert.equal(await page.locator('.wai-pic, .wai-doc').count(), 2);
      // ---- Commands: on the device, a card before every write, practice mode first ----
      const counts = () => page.evaluate(() => [calls.length, db.customers.length, db.appointments.length, audits.length]);
      const order = async (text) => {
        await input.fill(text);
        await send.click();
      };
      const start = await counts();
      await order('Neuer Kunde Erika Beispiel, Tel 0176 5554443');
      await page.waitForSelector('.wai-confirm button');
      assert.deepEqual(await counts(), start, 'a command with a phone number is neither sent nor written before confirmation');
      await page.locator('.wai-confirm button').nth(1).click();
      assert.equal(await page.locator('.wai-confirm button').count(), 0);
      assert.deepEqual(await counts(), start, 'cancel writes nothing');
      await order('Neuer Kunde Erika Beispiel, Tel 0176 5554443');
      await page.locator('.wai-confirm button').first().click();
      assert.deepEqual(await counts(), start, 'practice mode saves nothing');
      // The practice copy remembers the new customer, the real data does not.
      await order('Kunde Erika Beispiel');
      await page.waitForFunction(() => document.querySelector('.wai-log').lastElementChild.textContent.includes('0176 5554443'));
      await page.locator('.wai-mode button').first().click();
      assert.equal(await page.evaluate(() => db.settings.maxiPractice), false);
      // Real mode: written once, into this workshop only, with an audit line.
      await order('Neuer Termin morgen 10:30 für HH-AB 123: Ölwechsel');
      await page.locator('.wai-confirm button').first().click();
      assert.deepEqual(await page.evaluate(() => [db.appointments.length, audits.at(-1)[0], calls.length]), [1, 'maxi.appointments.create', start[0]]);
      assert.deepEqual(
        await page.evaluate(() => (({ companyId, vehicleId, customerId, date, time, note, status }) => [companyId, vehicleId, customerId, date, time, note, status])(db.appointments[0])),
        ['a', 'v1', 'c1', '2026-12-23', '10:30', 'Ölwechsel', 'confirmed'],
      );
      // The same slot again is refused, a vehicle or order of another workshop is unknown.
      const cards = await page.locator('.wai-confirm').count();
      await order('Neuer Termin morgen 10:30 für HH-AB 123');
      await order('Neuer Termin morgen 11:00 für B-ZZ 999');
      await order('offene Aufträge');
      assert.equal(await page.locator('.wai-confirm').count(), cards);
      assert.equal(await page.evaluate(() => db.appointments.length), 1);
      assert.ok(!(await page.locator('.wai-log').innerText()).includes('Fremd'));
      // ---- Mechanic's helper: codes typed or read from a scan-tool file, saved to the order after confirmation ----
      await page.evaluate(() => { globalThis.synced = []; globalThis.upsertRepairCloud = (r) => synced.push(r.id); });
      await order('P0171 P0300 HH-AB 123 STFT +15 LTFT +10');
      const reportText = await page.locator('.wai-log .wai-a').last().innerText();
      for (const part of ['P0171', 'P0300', 'SAE J2012', 'TecRMI']) assert.ok(reportText.includes(part), part);
      assert.ok(!/HH-?AB|123/.test(await page.locator('.wai-log .wai-a').last().locator('a').first().getAttribute('href')), 'no plate in the search link');
      await page.locator('.wai-log > button').last().click();
      await page.locator('.wai-confirm button').first().click();
      assert.deepEqual(
        await page.evaluate(() => [db.repairs[0].maxiDiagnosen.length, db.repairs[0].maxiDiagnosen[0].codes.join(' '), db.repairs[1].maxiDiagnosen, audits.at(-1)[0], synced]),
        [1, 'P0171 P0300', undefined, 'maxi.diagnosis.save', ['r1']],
      );
      await page.evaluate(() => WP.maxiOcr = () => Promise.resolve('ENGINE  DTC 2\n p0420 Catalyst\n P0302 Misfire'));
      await files.setInputFiles({ name: 'tester2.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
      await page.locator('.wai-log > button').last().click();
      await page.waitForFunction(() => /P0420[^]*P0302/.test(document.querySelector('.wai-log').textContent));
      await files.setInputFiles({ name: 'leer.txt', mimeType: 'text/plain', buffer: Buffer.from('nichts') });
      await page.locator('.wai-log > button').last().click();
      await page.waitForFunction(() => !document.querySelector('.wai-log > button:disabled'));
      assert.equal(await page.evaluate(() => [calls.length, db.repairs[0].maxiDiagnosen.length].join()), [start[0], 1].join(), 'without the live model a diagnosis never calls the server');
      await page.evaluate(() => delete WP.maxiOcr);
      await page.locator('.wai-mode button').first().click();
      assert.equal(await page.evaluate(() => db.settings.maxiPractice), true);
      // ---- Packages: what they hold, the numbers come from the server ----
      await page.locator('.wai-mode button').nth(1).click();
      assert.equal(await page.locator('.wai-plan').count(), 3);
      const priced = (await page.locator('.wai-plan').nth(2).innerText()).replace(/\p{Cf}/gu, '');
      assert.ok(priced.includes('54,99 € netto') && priced.includes('600') && priced.includes('300'), priced);
      assert.equal(await page.evaluate(() => calls.length), start[0]);
      await page.locator('.wai-mode button').nth(1).click();
      assert.equal(await page.locator('.wai-plans').first().isVisible(), false);
      await page.locator('.wai-sheet').click();
      // ---- Phones: line breaks and invisible marks must not block a message, Enter sends (owner's iPhone) ----
      {
        await page.evaluate(() => { globalThis.mode = 'live'; globalThis.answerText = 'Radlager prüfen.'; });
        const at = await page.evaluate(() => calls.length);
        await input.fill('\u200fهناك صوت صرير\u200e عند الإطارات\n');
        await input.press('Enter');
        await page.waitForFunction((n) => calls.length === n + 1, at);
        assert.equal(await page.evaluate(() => calls.at(-1).message), 'هناك صوت صرير عند الإطارات');
        await page.waitForFunction(() => !document.querySelector('.wai textarea').disabled);
        // No such record: with the live model the assistant answers instead of "nothing found".
        await input.fill('عندي عطل بالسيارة');
        await send.click();
        await page.waitForFunction((n) => calls.length === n + 2, at);
        await page.waitForFunction(() => !document.querySelector('.wai textarea').disabled);
        // A trouble code: the built-in table answers at once, then the web is asked. No plate, sources as links.
        await page.evaluate(() => {
          globalThis.answerText = 'AGR prüfen [1]. Video [2]. [9]';
          globalThis.answerSources = [{ url: 'https://forum.example/a', title: 'Forum' }, { url: 'https://www.youtube.com/watch?v=x', title: 'Test' }, { url: 'javascript:alert(1)', title: 'x' }];
        });
        await input.fill('P0401 HH-AB 123 ruckelt im Leerlauf');
        await send.click();
        await page.waitForFunction((n) => calls.length === n + 3, at);
        const asked = await page.evaluate(() => calls.at(-1).message);
        assert.ok(asked.includes('P0401') && asked.includes('VW Golf') && asked.includes('ruckelt im Leerlauf') && !/HH|AB|123/.test(asked), asked);
        await page.waitForFunction(() => document.querySelectorAll('.wai-refs a').length === 2);
        assert.deepEqual(await page.locator('output a').evaluateAll((l) => l.map((a) => a.href)), ['https://forum.example/a', 'https://www.youtube.com/watch?v=x']);
        assert.equal(await page.locator('.wai-refs a').last().isVisible(), false, 'only a small icon until it is tapped');
        await page.locator('.wai-src').last().click();
        assert.ok((await page.locator('.wai-refs a').last().innerText()).includes('▶'));
        assert.ok((await page.locator('.wai-log').innerText()).includes('P0401'));
        await page.evaluate(() => { globalThis.answerSources = undefined; });
        // Mileage and voltages are no personal data, a phone number is.
        await input.fill('Motor klopft bei 187000 km, 12,5 V < 13 V');
        await send.click();
        await page.waitForFunction((n) => calls.length === n + 4, at);
        assert.equal(await page.locator('.wai-log .wai-refs a').count(), 2, 'the links move up with their answer');
        await page.waitForFunction(() => !document.querySelector('.wai textarea').disabled);
        await input.fill('Ruf 0160 1112223 an');
        await send.click();
        assert.equal(await page.evaluate(() => calls.length), at + 4);
        // A number plate stays on the device.
        await input.fill('Fahrzeug HH-XX 99');
        await send.click();
        await page.waitForTimeout(100);
        assert.equal(await page.evaluate(() => calls.length), at + 4);
        start[0] = at + 4;
        // ---- Conversation through OpenAI: one tap, both sides as text, commands run here, nothing private goes back ----
        await page.evaluate(() => {
          globalThis.live = { sent: [], tracks: [], muted: null };
          const track = () => {
            const t = { enabled: true, stopped: false, stop() { t.stopped = true; } };
            live.tracks.push(t);
            return t;
          };
          globalThis.keptMedia = navigator.mediaDevices;
          Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => { const t = [track()]; return Promise.resolve({ getTracks: () => t }); } } });
          globalThis.Audio = class { setAttribute() {} play() { return Promise.resolve(); } };
          globalThis.RTCPeerConnection = class {
            constructor() { live.pc = this; this.iceGatheringState = 'complete'; }
            addTrack() {}
            createDataChannel() { return live.channel = { readyState: 'open', send: (m) => live.sent.push(JSON.parse(m)) }; }
            createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0 offer' }); }
            setLocalDescription(d) { this.localDescription = d; return Promise.resolve(); }
            setRemoteDescription(d) { live.answer = d.sdp; return Promise.resolve(); }
            close() { live.closed = true; }
          };
          globalThis.event = (e) => live.channel?.onmessage?.({ data: JSON.stringify(e) });
        });
        assert.ok(await page.locator('.wai button').filter({ hasText: '🏭' }).isVisible(), 'the button for a loud workshop is there before the first call');
        const talkButton = page.locator('.wai button').filter({ hasText: /💬|Gespräch beenden|إنهاء المحادثة/ });
        // Muted before: the call starts audible, a forgotten mute button must not look like a broken call.
        const muteButton = page.locator('.wai-voice button').nth(2);
        if (await muteButton.getAttribute('aria-pressed') !== 'true') await muteButton.click();
        await talkButton.click();
        await page.waitForFunction(() => globalThis.live.answer === 'v=0 answer');
        assert.deepEqual([await muteButton.getAttribute('aria-pressed'), await page.evaluate(() => live.tracks.at(-1).enabled)], ['false', true]);
        assert.ok(await page.locator('.wai-stage').isVisible(), 'the large picture opens with the call');
        await page.locator('.wai-stage button').nth(1).click();
        assert.equal(await page.locator('.wai').getAttribute('data-state'), 'thinking', 'closing the picture does not end the call');
        assert.deepEqual(await page.evaluate(() => (({ action, company_id, face, sdp }) => [action, company_id, face, sdp])(voiceCalls[0])), ['start', 'a', await page.evaluate(() => WP.maxiFace()), 'v=0 offer']);
        await page.evaluate(() => {
          event({ type: 'session.started', session: { id: 's' } });
          event({ type: 'session.input_transcript.delta', delta: 'في صوت ' });
          event({ type: 'session.input_transcript.delta', delta: 'صرير' });
          event({ type: 'session.output_transcript.delta', delta: 'من قدام ولا من ورا؟' });
        });
        assert.equal(await page.evaluate(() => voiceCalls[0].begin), 'back');
        assert.equal(await page.locator('.wai').getAttribute('data-state'), 'speaking');
        assert.deepEqual(await page.locator('.wai-log > div').evaluateAll((l) => l.slice(-2).map((e) => [e.className, e.textContent])), [['wai-q', 'في صوت صرير'], ['wai-a', 'من قدام ولا من ورا؟']]);
        await page.evaluate(() => {
          event({ type: 'session.delegation.created' });
          event({ type: 'response.event', delegation_id: 'd', event: { type: 'response.output_item.done', item: { type: 'function_call', name: 'workshop_command', call_id: 'k1', arguments: JSON.stringify({ command: 'Kunde: Muster' }) } } });
          event({ type: 'response.event', delegation_id: 'd', event: { type: 'response.output_item.done', item: { type: 'message', content: [{ type: 'output_text', text: 'x', annotations: [{ type: 'url_citation', url: 'https://forum.example/b', title: 'Forum' }, { type: 'url_citation', url: 'javascript:1', title: 'x' }] }] } } });
        });
        await page.waitForFunction(() => live.sent.some((m) => m.type === 'response.create'));
        assert.ok((await page.locator('.wai-log').innerText()).includes('0160 1112223'), 'the record is on the screen');
        const back = await page.evaluate(() => JSON.stringify(live.sent));
        assert.ok(back.includes('"call_id":"k1"') && !/0160|Max(?!i)|Muster/.test(back), 'no customer data goes back to the provider');
        assert.equal(await page.locator('.wai-refs a').last().getAttribute('href'), 'https://forum.example/b');
        // A photo during the conversation: Maxi hears of it, acts on it through "Foto:" and gets the answer back.
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
        const camera = page.locator('.wai input[capture]'), sheet = page.locator('.wai-sheet');
        await camera.setInputFiles({ name: 'karte.png', mimeType: 'image/png', buffer: png });
        assert.ok(await sheet.isVisible());
        assert.equal(await page.evaluate(() => live.sent.at(-1).type), 'session.thinking.append');
        const cardsBefore = await page.locator('.wai-confirm').count();
        await page.evaluate(() => {
          globalThis.lookAnswer = { answer: 'Visitenkarte von Karl Karte.', commands: ['Neuer Kunde: Karl Karte, Tel. 0170 9998887, Mail karl@example.org, Adresse Weg 2, 20095 Hamburg'], sources: [] };
          event({ type: 'response.event', delegation_id: 'd', event: { type: 'response.output_item.done', item: { type: 'function_call', name: 'workshop_command', call_id: 'k2', arguments: JSON.stringify({ command: 'Foto: Kunden anlegen' }) } } });
        });
        await page.waitForFunction(() => JSON.stringify(live.sent).includes('Visitenkarte von Karl'));
        assert.equal(await page.locator('.wai-confirm').count(), cardsBefore + 1);
        assert.deepEqual(await page.locator('.wai-confirm').last().locator('input').evaluateAll((l) => l.map((i) => i.value)), ['Karl Karte', '0170 9998887', 'karl@example.org', 'Weg 2, 20095 Hamburg']);
        assert.deepEqual(await page.evaluate(() => { const c = voiceCalls.pop(); return [c.action, c.message, c.file.type, voiceCalls.length]; }), ['look', 'Kunden anlegen', 'image/jpeg', 1]);
        // A part of a named car, worded as an order to operate the program (owner 25.12.2026): the offers come into the
        // conversation for the exact car, the program is not operated and nothing opens outside.
        await page.route('https://teiltool-fahrzeugsuche.onrender.com/**', (r) => {
          const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, url = new URL(r.request().url());
          const body = {
            '/fz/kba': { vehicles: [['41', 'Sprinter (B906)', '314 CDI (906.633)'], ['42', 'Sprinter (B907)', '314 CDI (907.633)']].map(([vehicleId, model, engine]) => ({ vehicleId, make: 'MB', model, engine, kw: 105 })) },
            '/fz/search': { totalPages: 1, matches: url.searchParams.get('vehicle') === '41' ? [{ productId: '1000009', brand: 'BOSCH', articleNo: 'F026', name: 'Ölfilter', side: [] }] : [] },
            '/wp/katalog/verfuegbarkeit': { artikel: [{ produkt: '1000009', variante: '5000009', paar: false, preis: { netto: '9.90', brutto: '11.78' }, verfuegbar: { stufen: [{ tage: 1, menge: 9 }] } }] },
          }[url.pathname];
          return r.fulfill({ status: body ? 200 : 204, headers: cors, contentType: 'application/json', body: body ? JSON.stringify(body) : '' });
        });
        await page.evaluate(() => {
          globalThis.keptCar = db.vehicles[0];
          db.vehicles[0] = { ...keptCar, hsn: '1313', tsn: 'GMQ', vin: 'WDB9066331P000000', engine_power_kw: 105 };
          event({ type: 'response.event', delegation_id: 'd', event: { type: 'response.output_item.done', item: { type: 'function_call', name: 'workshop_command', call_id: 'k3', arguments: JSON.stringify({ command: 'Bedienen: Beim geöffneten Sprinter, HH-AB 123, HSN und TSN prüfen und damit die Teiltool-Ölfiltersuche fortsetzen; nichts bestellen.' }) } } });
        });
        await page.waitForFunction(() => JSON.stringify(live.sent).includes('BOSCH F026'));
        assert.equal(await page.locator('.wai-part').count(), 1);
        assert.equal(await page.evaluate(() => { db.vehicles[0] = keptCar; document.querySelector('.wai-part').remove(); return voiceCalls.length; }), 1);
        await page.unroute('https://teiltool-fahrzeugsuche.onrender.com/**');
        // Loud workshop: the microphone hears only while the button is held.
        const noise = page.locator('.wai button').filter({ hasText: '🏭' }), hold = page.locator('.wai > .wai-hold'), hears = () => page.evaluate(() => live.tracks.at(-1).enabled);
        assert.equal(await hold.isVisible(), false);
        await noise.click();
        assert.deepEqual([await hold.isVisible(), await hears()], [true, false]);
        await hold.dispatchEvent('pointerdown', { pointerId: 1 });
        assert.equal(await hears(), true);
        await hold.dispatchEvent('pointerup', { pointerId: 1 });
        await page.waitForFunction(() => live.tracks.at(-1).enabled === false);
        await noise.click();
        assert.deepEqual([await hold.isVisible(), await hears()], [false, true]);
        await page.evaluate(() => { globalThis.packState = { plan: 'live', from: '2026-12-23T18:00:00Z', to: '2027-01-23T18:00:00Z', open: true, requests: 550, request_limit: 600, seconds: 90, second_limit: 18000 }; });
        await page.evaluate(() => event({ type: 'session.usage.updated', usage: { seconds: 42 } }));
        await talkButton.click();
        await page.evaluate(() => event({ type: 'session.closed', usage: { seconds: 43 } }));
        await page.waitForFunction(() => globalThis.voiceCalls.length === 2);
        assert.deepEqual(await page.evaluate(() => [voiceCalls[1].action, voiceCalls[1].seconds, voiceCalls[1].lookups, live.closed, live.tracks.every((t) => t.stopped), voiceCalls[1].request_id === voiceCalls[0].request_id]), ['end', 43, 1, true, true, true]);
        await page.waitForFunction(() => !db.settings.maxiCall);
        // The end of the call reads the package again: numbers and warning stand above the conversation.
        await page.waitForFunction(() => /550 \/ 600[^]*2 \/ 300[^]*90 %/.test(document.querySelector('.wai small[data-level=warn90]')?.textContent.replace(/\p{Cf}/gu, '') || ''));
        // The connection drops: one new call by itself, which goes on with the conversation. The next time the user taps.
        const before = await page.evaluate(() => voiceCalls.length);
        const drop = () => { live.pc.connectionState = 'failed'; live.pc.onconnectionstatechange(); };
        await page.evaluate(() => { live.answer = ''; });
        await talkButton.click();
        await page.waitForFunction((n) => voiceCalls.length === n + 1 && live.answer === 'v=0 answer', before);
        await page.locator('.wai-stage button').nth(1).click();
        await page.evaluate(() => { event({ type: 'session.started', session: { id: 's' } }); live.sent.length = 0; live.answer = ''; });
        await page.evaluate(drop);
        await page.waitForFunction((n) => voiceCalls.filter((c) => c.action === 'start').length >= 3 && voiceCalls.length >= n + 3 && live.answer === 'v=0 answer', before);
        await page.evaluate(() => event({ type: 'session.started', session: { id: 's' } }));
        assert.deepEqual(await page.evaluate(() => voiceCalls.filter((c) => c.action === 'start').slice(1).map((c) => c.begin)), ['back', 'dropped']);
        await page.evaluate(drop);
        await page.locator('.wai-log button', { hasText: '▶️' }).waitFor();
        assert.equal(await page.evaluate(() => voiceCalls.filter((c) => c.action === 'start').length), 3);
        await page.waitForFunction(() => !db.settings.maxiCall);
        await page.evaluate(() => voiceCalls.splice(2));
        // Dictation: a recording becomes text in the message box.
        await page.evaluate(() => {
          globalThis.keptRecorder = globalThis.MediaRecorder;
          globalThis.MediaRecorder = class {
            constructor(stream) { this.stream = stream; this.mimeType = 'audio/mp4;codecs=x'; }
            start() {}
            stop() { this.ondataavailable({ data: new Blob(['x']) }); this.onstop(); }
          };
        });
        const dictateButton = page.locator('.wai button').filter({ hasText: /🎤|Diktat beenden|إنهاء الإملاء/ }).first();
        await dictateButton.click();
        await page.waitForTimeout(50);
        await dictateButton.click();
        await page.waitForFunction(() => document.querySelector('.wai textarea').value.includes('Radlager vorne links'));
        assert.deepEqual(await page.evaluate(() => [voiceCalls[2].action, voiceCalls[2].file.type]), ['dictate', 'audio/mp4']);
        assert.equal(await page.evaluate(() => calls.length), at + 4);
        // Typed: every message is about the photo until it is put away. A receipt opens the program's own form with it.
        await page.evaluate(() => {
          globalThis.opened = [];
          globalThis.scanExpenseDocument = (f) => opened.push(['expense', f.name]);
          globalThis.scanPurchaseDocument = (f) => opened.push(['purchase', f.name]);
          globalThis.lookAnswer = { answer: 'Tankbeleg.', commands: ['Beleg als Ausgabe erfassen'], sources: [] };
        });
        const ask = async (text) => {
          const n = await page.evaluate(() => voiceCalls.length);
          await input.fill(text);
          await send.click();
          await page.waitForFunction((n) => voiceCalls.length === n + 1 && !document.querySelector('.wai footer button[type=submit], .wai button[type=submit]')?.disabled, n);
        };
        await camera.setInputFiles({ name: 'beleg.png', mimeType: 'image/png', buffer: png });
        await ask('Max@example.org سجله');
        assert.deepEqual(await page.evaluate(() => opened), [], 'practice mode opens no form');
        await page.locator('.wai-mode button').first().click();
        await ask('سجله');
        await page.evaluate(() => { lookAnswer = { answer: 'Rechnung.', commands: ['Lieferantenrechnung erfassen'], sources: [] }; });
        await ask('وهي كمان');
        assert.deepEqual(await page.evaluate(() => opened), [['expense', 'beleg.png'], ['purchase', 'beleg.png']]);
        await page.evaluate(() => { lookAnswer = { problem: 'unavailable' }; });
        await ask('x');
        assert.ok(!/KI-Anbieter|مزود/.test(await page.locator('.wai-confirm').last().innerText()), 'no wrong promise on a card from a photo');
        await page.locator('.wai-mode button').first().click();
        await sheet.click();
        assert.equal(await sheet.isVisible(), false);
        assert.equal(await page.evaluate(() => calls.length), at + 4);
        await input.fill('');
        await page.evaluate(() => {
          Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: globalThis.keptMedia });
          globalThis.MediaRecorder = globalThis.keptRecorder;
          globalThis.live = globalThis.voiceCalls = undefined;
        });
        await page.evaluate(() => { globalThis.mode = undefined; globalThis.answerText = undefined; });
      }
      // ---- Registration paper in the conversation: read, show, save only after the yes ----
      {
        await page.evaluate(() => {
          globalThis.saves = [];
          WP.maxiPaper = () => Promise.resolve(globalThis.paperAnswer);
          WP.ScheinWizard = { executeSave: (x) => { globalThis.saves.push(x); return { customer: { name: x.form.owner_name }, vehicle: { id: 'vNew', plate: x.form.license_plate, make: x.form.brand, model: x.form.model } }; } };
          globalThis.paperAnswer = { owner_name: 'Erika Beispiel', address: 'Musterweg 1, 21493 Schwarzenbek', license_plate: 'RZ-EB 77', vin: 'wvwzzz1kz6w000001', hsn: '0603', tsn: 'bjm', brand: 'VW', model: 'Golf' };
        });
        const say = async (text) => {
          await input.fill(text);
          await send.click();
        };
        await files.setInputFiles({ name: 'schein.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
        await say(lang === 'ar' ? 'سجّل الزبون والسيارة' : 'Kunde und Fahrzeug anlegen');
        const paperCard = page.locator('.wai-confirm').last();
        await paperCard.waitFor();
        const shown = await paperCard.innerText() + (await paperCard.locator('input').evaluateAll((l) => l.map((i) => i.value))).join(' ');
        assert.ok(shown.includes('Musterweg 1') && shown.includes('Erika Beispiel') && shown.includes('RZ-EB 77') && shown.includes('WVWZZZ1KZ6W000001') && shown.includes('0603') && shown.includes('BJM'), shown);
        await paperCard.locator('button').first().click();
        assert.equal(await page.evaluate(() => saves.length), 0, 'practice mode saves nothing');
        await page.locator('.wai-mode button').first().click();
        // The name can be given in words and corrected on the card.
        await say('Fahrzeugschein: Kunde und Fahrzeug anlegen, Name RZ-EB 77');
        const named = page.locator('.wai-confirm').last();
        await page.waitForFunction(() => [...document.querySelectorAll('.wai-confirm input')].some((i) => i.value === 'RZ-EB 77'));
        await named.locator('input').last().fill('Neuer Weg 5');
        await named.locator('button').first().click();
        await page.waitForFunction(() => saves.length === 1);
        assert.deepEqual(await page.evaluate(() => [saves[0].form.owner_name, saves[0].form.address]), ['RZ-EB 77', 'Neuer Weg 5']);
        assert.deepEqual(await page.evaluate(() => [saves[0].vehicleDecision, saves[0].customerDecision, saves[0].form.tsn]), [{ mode: 'new' }, { mode: 'new' }, 'BJM']);
        // A paper nobody can read: Maxi says so and saves nothing.
        await files.setInputFiles({ name: 'leer.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
        await page.evaluate(() => { globalThis.paperAnswer = { owner_name: 'Nur Name' }; });
        const cards = await page.locator('.wai-confirm').count();
        await say(lang === 'ar' ? 'سجّل الزبون والسيارة' : 'Kunde und Fahrzeug anlegen');
        await page.waitForTimeout(150);
        assert.deepEqual([await page.locator('.wai-confirm').count(), await page.evaluate(() => saves.length)], [cards, 1]);
        await page.locator('.wai-mode button').first().click();
        await page.evaluate(() => { delete WP.maxiPaper; delete WP.ScheinWizard; });
        await page.locator('.wai-sheet').click();
        assert.equal(await page.evaluate(() => calls.length), start[0], 'the paper never went to the AI function');
      }
      // ---- Parts by chat: Teiltool only, one offer per brand, a card to confirm, then the order ----
      {
        const shopCalls = [];
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        await page.route('https://teiltool-fahrzeugsuche.onrender.com/**', (r) => {
          const q = r.request(), path = new URL(q.url()).pathname;
          if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
          shopCalls.push([path, q.postData()]);
          const answers = {
            '/fz/search': { totalPages: 1, matches: new URL(q.url()).searchParams.get('q') === 'bremsscheibe'
              ? [{ productId: '1000001', brand: 'ATE', articleNo: '24.0125', name: 'Bremsscheibe', side: ['Vorderachse'] }, { productId: '1000002', brand: 'BOSCH', articleNo: '0986', name: 'Bremsscheibe', side: ['Vorderachse'] }, { productId: '1000003', brand: 'ATE', articleNo: '24.0999', name: 'Bremsscheibe', side: ['Hinterachse'] }]
              : [{ productId: '1000004', brand: 'TRW', articleNo: 'GDB1', name: 'Bremsbelagsatz', side: ['Vorderachse'] }] },
            '/wp/katalog/verfuegbarkeit': { artikel: [
              { produkt: '1000001', variante: '5000001', paar: true, preis: { netto: '40.00', brutto: '47.60' }, werkstattpreis: { netto: '33.33', brutto: '39.66' }, verfuegbar: { stufen: [{ tage: 1, menge: 9 }] } },
              { produkt: '1000002', variante: '5000002', paar: true, preis: { netto: '30.00', brutto: '35.70' }, werkstattpreis: null, verfuegbar: { stufen: [] } },
              { produkt: '1000004', variante: '5000004', paar: false, preis: { netto: '25.00', brutto: '29.75' }, werkstattpreis: null, verfuegbar: { stufen: [{ tage: 3, menge: null }] } },
            ] },
            '/wp/katalog/konto': { konto: true, adresse: 'x' },
            '/wp/katalog/bestellen': { ok: true, bestellung: '#TT-TEST-1' },
          };
          return r.fulfill({ status: answers[path] ? 200 : 404, headers: cors, contentType: 'application/json', body: JSON.stringify(answers[path] || {}) });
        });
        const ask = async (text) => {
          await input.fill(text);
          await send.click();
        };
        await ask(lang === 'ar' ? 'بدي فرامل أمامية' : 'Ich brauche Bremsen vorne');
        assert.ok((await page.locator('.wai-a').last().innerText()).length > 5, 'asks for the vehicle');
        assert.equal(shopCalls.length, 0);
        await page.evaluate(() => { globalThis.db.vehicles[0].catalogVehicleId = '777'; });
        await ask('HH-AB 123');
        await page.locator('.wai-part').first().waitFor();
        // Rear disc and the undeliverable brand are left out: one front disc (pair) and the pads remain.
        assert.deepEqual(await page.locator('.wai-part strong').allInnerTexts(), ['TRW GDB1', 'ATE 24.0125']);
        assert.ok((await page.locator('.wai-part').last().innerText()).includes('33,33'));
        assert.equal(await page.evaluate(() => calls.length), start[0], 'nothing went to the AI function');
        await page.locator('.wai-part').last().locator('button').click();
        const card = page.locator('.wai-confirm').last();
        assert.ok((await card.innerText()).includes('66,66') && (await card.innerText()).includes('79,32'));
        await card.locator('button').first().click();
        assert.equal(shopCalls.filter((c) => c[0] === '/wp/katalog/bestellen').length, 0, 'practice mode orders nothing');
        // Real mode: the order goes out once, only after the tap on the card.
        await page.locator('.wai-mode button').first().click();
        await page.locator('.wai-part').last().locator('button').click();
        assert.equal(shopCalls.filter((c) => c[0] === '/wp/katalog/bestellen').length, 0);
        const real = page.locator('.wai-confirm').last();
        await page.waitForFunction(() => ![...document.querySelectorAll('.wai-confirm')].pop().querySelector('button').disabled);
        await real.locator('button').first().click();
        await page.locator('.wai-a', { hasText: '#TT-TEST-1' }).waitFor();
        const orders = shopCalls.filter((c) => c[0] === '/wp/katalog/bestellen');
        assert.equal(orders.length, 1);
        assert.deepEqual(JSON.parse(orders[0][1]), { lines: [{ variant: 5000001, qty: 2 }], lieferung: 'versand', notiz: 'Maxi · HH-AB 123' });
        await page.locator('.wai-mode button').first().click();
        await page.evaluate(() => { delete globalThis.db.vehicles[0].catalogVehicleId; });
        await page.unroute('https://teiltool-fahrzeugsuche.onrender.com/**');
      }
      // The chosen person is kept for the next visit of the page.
      await page.locator('.wai-face').nth(1).click();
      await page.evaluate(() => {
        document.querySelector('#company').dispatchEvent(new Event('change'));
        WP.pages.werkstattai();
      });
      assert.deepEqual(
        await page.evaluate(() => [db.settings.maxiFace, document.querySelector('.wai').dataset.face, WP.maxiFace()]),
        ['mann', 'mann', 'mann'],
      );
      await page.evaluate(() => {
        globalThis.recs.length = globalThis.spoken.length = 0;
        globalThis.lastLine = null;
      });
      await page.waitForSelector('.wai textarea');
      // Another workshop or language never inherits the page.
      for (const change of ['company', 'language', 'same-text language']) {
        const old = await page.$('.wai');
        await page.evaluate((change) => {
          globalThis.keep = [session.company, db.settings.uiLang];
          if (change === 'company') session.company = { id: 'b' };
          else if (change === 'language') db.settings.uiLang = db.settings.uiLang === 'ar' ? 'de' : 'ar';
          else db.settings.uiLang = 'en';
        }, change);
        await redraw();
        assert.equal(await old.evaluate((el) => el.textContent), '', change);
        await page.evaluate(async () => {
          [session.company, db.settings.uiLang] = globalThis.keep;
          await WP.Features.load();
        });
        await redraw();
        await page.waitForSelector('.wai textarea');
      }
      await page.evaluate(() => {
        globalThis.delay = true;
        globalThis.finish = null;
      });
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => !!globalThis.finish);
      await page.evaluate(() => {
        document.querySelector('#company').dispatchEvent(new Event('change'));
        globalThis.finish();
      });
      assert.equal(await page.locator('.wai').innerText(), '');
      await page.evaluate(() => {
        WP.pages.werkstattai();
        globalThis.authEvent('SIGNED_OUT', null);
      });
      assert.equal(await page.locator('textarea').count(), 0);
      // Each way out empties every node and leaves nothing that keeps the page alive.
      for (const way of ['company', 'logout', 'SIGNED_OUT', 'pagehide', 'other page', 'removed']) {
        await page.evaluate(() => {
          globalThis.delay = false;
          document.querySelector('#app').innerHTML =
            '<select id="company"></select><button id="logout"></button><div id="content"></div>';
          WP.pages.werkstattai();
        });
        await input.fill('Test');
        await send.click();
        await page.waitForFunction(() => document.querySelector('output')?.textContent.includes('<img'));
        const left = await page.evaluate(async (way) => {
          await new Promise((done) => setTimeout(done));
          const nodes = [...document.querySelectorAll('.wai, .wai *')];
          globalThis.weak = new WeakRef(nodes[0]);
          const texts = () => nodes.filter((n) => !/^(H1|SPAN|LABEL|BUTTON|FOOTER|HEADER)$/.test(n.tagName));
          if (way === 'company') document.querySelector('#company').dispatchEvent(new Event('change'));
          if (way === 'logout') document.querySelector('#logout').click();
          if (way === 'SIGNED_OUT') globalThis.authEvent('SIGNED_OUT', null);
          if (way === 'pagehide') globalThis.dispatchEvent(new Event('pagehide'));
          if (way === 'other page') {
            session.page = 'dashboard';
            WP.run('beforeRender', session);
            session.page = 'werkstattai';
          }
          if (way === 'removed') document.querySelector('#content').replaceChildren();
          await new Promise((done) => setTimeout(done));
          document.querySelector('#app').replaceChildren();
          return texts().map((n) => (n.value || '') + (n.children.length ? '' : n.textContent)).join('')
            .replace(/^(Nur Testfragen|للأسئلة)[^]*?(Buchungen\.|معاملات\.)/, '');
        }, way);
        assert.equal(left, '', way);
        // The auth stub keeps the last callback, a real client drops it on unsubscribe.
        const alive = await page.evaluate(async () => {
          globalThis.authEvent = null;
          for (let i = 0; i < 60 && globalThis.weak.deref(); i++) {
            await new Promise((done) => setTimeout(done, 20));
            globalThis.gc();
          }
          return !!globalThis.weak.deref();
        });
        assert.equal(alive, false, 'closed page released: ' + way);
      }
      assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
      assert.deepEqual(errors, []);
      console.log(lang, width, scheme, 'render, offline, retry, XSS, identity cleanup OK');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
