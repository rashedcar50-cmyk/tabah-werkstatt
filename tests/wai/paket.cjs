// Maxi package on the page "Werkstätten" (owner 26.12.2026: "I switch Maxi on and set the package the customer chose").
// The real page, the cloud function answered by this test, synthetic workshops, no network.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/chromium' });
  try {
    for (const [lang, width] of [['de', 1200], ['ar', 390]]) {
      const page = await browser.newPage({ viewport: { width, height: 800 }, serviceWorkers: 'block', hasTouch: width < 500 });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('dialog', (d) => d.accept());
      page.setDefaultTimeout(20000);
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
        return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      });
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function' && globalThis.WP?.pages?.workshops);
      await page.evaluate((lang) => {
        globalThis.sent = [];
        const pack = (plan, over = {}) => ({ plan, from: '2026-12-01T00:00:00Z', to: '2027-01-01T00:00:00Z', open: true, requests: 12, request_limit: plan === 'text' ? 300 : 600,
          seconds: 180, second_limit: plan === 'live' ? 18000 : 0, cost: 420000, cap: 48000000, staff: false, months: 1, test: false, ...over });
        globalThis.shops = [
          { id: 'de', own: true, name: 'Eigene', active: true, logins: [{ email: 'o@example.org', role: 'developer', active: true }], profile: {}, features: null, maxi: pack('live', { test: true, cap: 100000000 }) },
          { id: 'ws_neu', own: false, name: 'Neue Werkstatt', active: true, logins: [{ email: 'n@example.org', role: 'manager', active: true }], profile: {}, features: null, maxi: null },
          { id: 'ws_alt', own: false, name: 'Alte Werkstatt', active: true, logins: [{ email: 'a@example.org', role: 'manager', active: true }], profile: {}, features: null, maxi: pack('pro', { open: false, to: '2026-11-30T00:00:00Z' }) },
        ];
        const nothing = () => new Proxy(() => {}, { get: (_, k) => k === 'then' ? (ok) => ok({ data: null, error: null }) : () => nothing() });
        globalThis.supabaseClient = {
          from: nothing, rpc: nothing, channel: nothing, storage: { from: nothing },
          auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' }, access_token: 'synthetic' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
          functions: {
            invoke(name, { body }) {
              if (name !== 'workshop-admin') return Promise.resolve({ data: { verifications: [], withoutData: [], profiles: [] } });
              if (body.action === 'list') return Promise.resolve({ data: { workshops: JSON.parse(JSON.stringify(shops)) } });
              sent.push(body);
              const shop = shops.find((s) => s.id === body.companyId);
              if (body.op === 'stop') shop.maxi = { ...shop.maxi, open: false };
              else shop.maxi = pack(body.plan, { months: body.months || 1, staff: body.staff, test: body.testDollars > 0, cap: body.testDollars > 0 ? body.testDollars * 1e6 : 48000000 });
              return Promise.resolve({ data: { companyId: body.companyId, maxi: shop.maxi, budgetMissing: body.months > 1 ? ['2027-02-01'] : [] } });
            },
          },
        };
        const company = db.companies[0];
        Object.assign(db.settings, { uiLang: lang });
        session = { authId: 'u1', user: { id: 'u1', name: 'Test', email: 't@example.org', role: 'developer' }, company, page: 'dashboard' };
        render(true);
      }, lang);
      await page.evaluate(() => goPage('workshops'));
      await page.waitForSelector('[data-wsa-maxi="ws_neu"]');
      const rowOf = (id) => page.locator(`[data-wsa-maxi="${id}"]`).locator('xpath=ancestor::tr');
      // Every workshop shows its package: running with what is used and what it may cost, none, ended.
      const own = await rowOf('de').textContent();
      assert.match(own, /Live/);
      assert.match(own, /12\/600/);
      assert.match(own, /3\/300/);
      assert.match(own, /0,42 \$.*100,00 \$/);
      assert.equal(await rowOf('ws_neu').locator('.badge.bad').count(), 1);
      assert.match(await rowOf('ws_alt').textContent(), /30\.11\.2026/);
      // A new package: the plan the customer chose, three months, with the staff.
      await page.click('[data-wsa-maxi="ws_neu"]');
      await page.waitForSelector('#wsmPlan');
      assert.equal(await page.locator('#wsmStop').count(), 0, 'nothing to stop yet');
      assert.equal(await page.inputValue('#wsmMonths'), '1');
      await page.selectOption('#wsmPlan', 'text');
      await page.fill('#wsmMonths', '3');
      await page.check('#wsmStaff');
      await page.click('#modal .btn.primary, .modal .btn.primary');
      await page.waitForFunction(() => sent.length === 1);
      assert.deepEqual(await page.evaluate(() => sent[0]), { action: 'maxi', op: 'open', companyId: 'ws_neu', plan: 'text', months: 3, staff: true, testDollars: 0 });
      await page.waitForFunction(() => /Text/.test(document.querySelector('[data-wsa-maxi="ws_neu"]')?.closest('tr')?.textContent || ''));
      assert.match(await page.locator('.toast, #toast').last().textContent(), /2027-02-01/, 'the missing platform limit is told');
      // The running one: a test limit of 5 dollars, no further months. A wrong limit is not sent.
      await page.click('[data-wsa-maxi="ws_neu"]');
      await page.waitForSelector('#wsmStop');
      assert.equal(await page.inputValue('#wsmMonths'), '0');
      assert.equal(await page.inputValue('#wsmPlan'), 'text');
      await page.check('#wsmTest');
      await page.fill('#wsmCap', '500');
      await page.click('#modal .btn.primary, .modal .btn.primary');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => sent.length), 1, 'a limit of 500 dollars is refused on the page');
      await page.fill('#wsmCap', '5');
      await page.selectOption('#wsmPlan', 'live');
      await page.click('#modal .btn.primary, .modal .btn.primary');
      await page.waitForFunction(() => sent.length === 2);
      assert.deepEqual(await page.evaluate(() => sent[1]), { action: 'maxi', op: 'open', companyId: 'ws_neu', plan: 'live', months: 0, staff: true, testDollars: 5 });
      await page.waitForFunction(() => /5,00 \$/.test(document.querySelector('[data-wsa-maxi="ws_neu"]')?.closest('tr')?.textContent || ''));
      // Stop asks first, then ends it.
      await page.click('[data-wsa-maxi="ws_neu"]');
      await page.click('#wsmStop');
      await page.waitForFunction(() => sent.length === 3);
      assert.deepEqual(await page.evaluate(() => sent[2]), { action: 'maxi', op: 'stop', companyId: 'ws_neu' });
      await page.waitForFunction(() => document.querySelector('[data-wsa-maxi="ws_neu"]')?.closest('tr')?.querySelector('.badge.bad'));
      // Narrow screens: the card stays inside the page.
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scrolling at ' + width);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Maxi package on the page Werkstätten: shown, opened, changed, test limit, stopped OK');
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
