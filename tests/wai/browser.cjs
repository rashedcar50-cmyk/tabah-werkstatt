// Isolated UI contract, all network requests intercepted. No real Auth or data.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium' });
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
        window.db = { settings: { uiLang: lang } };
        window.session = {
          authId: 'test',
          company: { id: 'a' },
          page: 'werkstattai',
          user: { role: 'manager' },
        };
        window.calls = [];
        const s = { user: { id: 'test' }, access_token: 'synthetic' };
        window.features = { data: [], error: null };
        window.supabaseClient = {
          from: (table) => ({
            select: () => ({
              eq: (col, cid) => ({
                limit: async () => {
                  if (table !== 'workshop_features' || col !== 'company_id' || cid !== 'a') throw Error();
                  return window.features;
                },
              }),
            }),
          }),
          auth: {
            getSession: () => ({ data: { session: s } }),
            onAuthStateChange: (fn) => {
              window.authEvent = fn;
              return { data: { subscription: { unsubscribe() {} } } };
            },
          },
          functions: {
            async invoke(name, { body, headers }) {
              if (name !== 'werkstatt-ai' || headers.Authorization !== 'Bearer synthetic') throw Error();
              window.calls.push(body);
              const data = {
                request_id: body.request_id,
                mode: 'mock',
                quota: { used: 1, limit: 10, percent: 10 },
                answer: '<img src=x onerror=alert()>',
                state: 'missing',
              };
              if (!body.action && window.delay) await new Promise((resolve) => window.finish = resolve);
              return { data };
            },
          },
        };
      }, lang);
      await page.addScriptTag({ path: 'js/workshop-features.js' });
      await page.addScriptTag({ path: 'js/werkstatt-ai.js' });
      assert.equal(await page.evaluate(() => roleCan('werkstattai')), false);
      // Fail closed: a workshop with an owner section choice, then a failed read, never shows the page.
      for (const rows of [{ data: [{ features: ['customers'] }], error: null }, { data: null, error: { message: 'x' } }]) {
        await page.evaluate(async (rows) => {
          window.features = rows;
          WP.features.werkstattAI = true;
          await WP.Features.load();
          WP.pages.werkstattai();
        }, rows);
        assert.equal(await page.evaluate(() => roleCan('werkstattai')), false);
        assert.equal(await page.locator('.wai').count(), 0);
      }
      await page.evaluate(async () => {
        window.features = { data: [], error: null };
        await WP.Features.load();
        WP.pages.werkstattai();
      });
      const input = page.locator('.wai textarea'), send = page.locator('.wai button').first();
      await page.waitForFunction(() => window.calls.length === 1);
      assert.equal(await page.locator('.wai').getAttribute('dir'), lang === 'ar' ? 'rtl' : 'ltr');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await input.fill('a@example.invalid');
      await send.click();
      assert.equal(await page.evaluate(() => calls.length), 1);
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => document.querySelector('output').textContent.includes('<img'));
      assert.equal(await page.locator('output img').count(), 0);
      await page.context().setOffline(true);
      await page.waitForFunction(() => document.querySelector('.wai button').disabled);
      await page.context().setOffline(false);
      await page.evaluate(() => window.delay = true);
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => !!window.finish);
      await page.locator('.wai button').nth(1).click();
      await page.locator('.wai button').last().click();
      assert.equal(await page.evaluate(() => calls.at(-1).action), 'status');
      await page.evaluate(() => {
        window.delay = false;
        window.finish();
      });
      await page.locator('.wai button').last().click();
      assert.equal(await page.evaluate(() => new Set(calls.slice(-3).map((c) => c.request_id)).size), 1);
      await page.evaluate(() => {
        window.delay = true;
        window.finish = null;
      });
      await input.fill('Test');
      await send.click();
      await page.waitForFunction(() => !!window.finish);
      await page.evaluate(() => {
        document.querySelector('#company').dispatchEvent(new Event('change'));
        window.finish();
      });
      assert.equal(await page.locator('.wai').innerText(), '');
      await page.evaluate(() => {
        WP.pages.werkstattai();
        window.authEvent('SIGNED_OUT', null);
      });
      assert.equal(await page.locator('textarea').count(), 0);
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
