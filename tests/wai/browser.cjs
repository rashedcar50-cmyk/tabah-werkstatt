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
            globalThis.reports = [...(globalThis.reports ?? []), [name, args]];
            return { data: globalThis.reportResult ?? 'ok', error: null };
          },
          functions: {
            async invoke(name, { body, headers }) {
              if (name !== 'werkstatt-ai' || headers.Authorization !== 'Bearer synthetic') throw Error();
              globalThis.calls.push(body);
              const data = {
                request_id: body.request_id,
                mode: globalThis.mode ?? 'mock',
                quota: { used: 1, limit: 10, percent: 10 },
                answer: '<img src=x onerror=alert()>',
                state: 'missing',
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
          for (let i = 0; i < 20 && globalThis.weak.deref(); i++) {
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
