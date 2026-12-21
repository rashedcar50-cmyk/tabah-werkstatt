// P1-8 PWA end-to-end, inside the network-none stack namespace. Real index.html via the local gateway, the real
// login form (#lu/#lp/#loginBtn), the real vendored Supabase client, real GoTrue and the production Edge entrypoint.
// The only test intervention is switching the default-off feature flag on in the page (WP.features.werkstattAI).
// Any request to a host other than localhost fails the test.
const { createRequire } = require('node:module');
const { readFileSync } = require('node:fs');
const req = createRequire(`${process.env.WAI_TOOLS}/package.json`);
const { chromium } = req('playwright-core');
const PW = readFileSync(`${process.env.WAI_SCRATCH}/secrets/userpw`, 'utf8').trim();
const CHROME = process.env.WAI_CHROME;

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--disable-background-networking', '--no-first-run'] });
  let failed = 0;
  try {
    for (const [lang, width, ask, want] of [['de', 1200, 'Termin bitte', /Mustertext/], ['ar', 360, 'أريد موعد', /نص تجريبي/]]) {
      const ctx = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'block' });
      const page = await ctx.newPage();
      const foreign = [], errors = [];
      page.on('request', (r) => {
        const u = new URL(r.url());
        if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:') foreign.push(u.host);
      });
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(20000);
      try {
        await page.goto('http://localhost:54321/');
        await page.fill('#lu', 'a@wai.invalid');
        await page.fill('#lp', `${PW}-a`);
        await page.click('#loginBtn');
        await page.waitForFunction(() => typeof session !== 'undefined' && session && session.company && session.company.id === 'wai-a');
        await page.evaluate((l) => {
          db.settings.uiLang = l;
          WP.features.werkstattAI = true;
        }, lang);
        await page.waitForFunction(() => roleCan('werkstattai') === true);
        await page.evaluate(() => goPage('werkstattai'));
        await page.waitForSelector('.wai textarea');
        if ((await page.locator('.wai').getAttribute('dir')) !== (lang === 'ar' ? 'rtl' : 'ltr')) throw new Error('direction');
        await page.fill('.wai textarea', ask);
        await page.locator('.wai button').first().click();
        await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('.wai output')?.textContent || ''), want.source);
        const usage = await page.locator('.wai small').nth(1).textContent();
        if (!/\d+ \/ \d+/.test(usage)) throw new Error('quota not shown');
        if (foreign.length) throw new Error(`external requests: ${[...new Set(foreign)].join(',')}`);
        if (errors.length) throw new Error(`page errors: ${errors.slice(0, 3).join(' | ')}`);
        console.log(`PASS pwa ${lang} ${width}px: login via GoTrue, AI page, Edge answer, quota "${usage.trim()}", no external request`);
      } catch (e) {
        failed++;
        console.log(`FAIL pwa ${lang} · ${String(e.message).slice(0, 300)}`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`suite pwa: ${2 - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch((e) => {
  console.log(`FAIL pwa · ${e.message}`);
  process.exitCode = 1;
});
