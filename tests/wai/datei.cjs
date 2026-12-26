// A file pulled into the conversation with Maxi (owner 25.12.2026 20:51): the real page, synthetic rows, no network.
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
      const page = await browser.newPage({ viewport: { width, height: 800 }, serviceWorkers: 'block' });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.setDefaultTimeout(20000);
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url()), file = path.join(root, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
        if (url.host !== 'app.invalid' || !file.startsWith(root) || !fs.existsSync(file) || url.pathname.endsWith('sw.js')) return r.abort();
        return r.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/plain' });
      });
      await page.goto('https://app.invalid/');
      await page.waitForFunction(() => typeof globalThis.goPage === 'function' && globalThis.WP?.MaxiDatei);
      await page.evaluate((lang) => {
        Object.assign(globalThis, { script: [], asked: [], uploads: [], inserted: [] });
        const nothing = () => new Proxy(() => {}, { get: (_, k) => k === 'then' ? (ok) => ok({ data: null, error: null }) : () => nothing() });
        let n = 0;
        const refuse = (name, row) => name === 'inventory' && Array.isArray(row) && row.some((x) => x.sku === 'BAD');
        const table = (name) => {
          const q = new Proxy({}, { get: (_, k) => k === 'upsert' ? (rows) => (inserted.push([name, rows]), q) : k === 'insert' ? (row) => (inserted.push([name, row]), { select: () => ({ single: () => Promise.resolve({ data: { id: name + ++n }, error: null }), then: (ok) => ok(refuse(name, row) ? { data: null, error: { code: '23514', message: 'refused' } } : { data: [].concat(row).map((x) => ({ ...x, id: name + ++n })), error: null }) }) }) : k === 'then' ? (ok) => ok({ data: null, error: null }) : () => q });
          return q;
        };
        globalThis.supabaseClient = {
          from: table,
          rpc: nothing,
          channel: nothing,
          storage: { from: () => ({ upload: (p, f, o) => (uploads.push([p, f.size, o.contentType]), Promise.resolve({ error: globalThis.noStore ? { message: 'x' } : null })), download: () => Promise.resolve({ data: new Blob(['FIN WVWZZZ1KZ6W000001'], { type: 'text/plain' }), error: null }), createSignedUrl: (p) => Promise.resolve({ data: { signedUrl: 'https://app.invalid/' + p } }) }) },
          auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' }, access_token: 'synthetic' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
          functions: {
            invoke(name, { body }) {
              if (name === 'werkstatt-ai') return Promise.resolve({ data: { request_id: body.request_id, mode: 'live', quota: { used: 1, limit: 10, percent: 10 }, state: 'missing' } });
              const b = body instanceof FormData ? Object.fromEntries(body) : body;
              if (b.action !== 'read') return Promise.resolve({ data: { state: 'warm', commands: [], steps: [], sources: [], answer: '' } });
              asked.push(b);
              const next = script.shift();
              if (next?.limit) return Promise.resolve({ data: null, error: { context: { status: 429, json: () => Promise.resolve({ code: 'LIMIT' }) } } });
              if (next?.slow) {
                globalThis.running = (globalThis.running || 0) + 1;
                globalThis.most = Math.max(globalThis.most || 0, running);
                return new Promise((r) => setTimeout(() => {
                  running--;
                  r({ data: { kind: 'customers', answer: '', vehicle: {}, extra: [], tables: [], records: [{ name: b.doc.trim(), phone: '040 1' }] } });
                }, 150));
              }
              return Promise.resolve(next ? { data: { kind: 'other', answer: '', vehicle: {}, extra: [], tables: [], records: [], ...next } } : { data: null, error: { context: { status: 503 } } });
            },
          },
        };
        WP.features.werkstattAI = true;
        WP.Features.aiAllowed = () => true;
        const company = db.companies[0], at = { companyId: company.id };
        Object.assign(db.settings, { uiLang: lang, maxiPractice: false });
        db.customers = [{ id: 'c1', ...at, cloudId: 'k1', name: 'Max Muster', phone: '0160 1112223' }];
        db.vehicles = [{ id: 'v1', ...at, cloudId: 'k2', customerId: 'c1', plate: 'HH-AB 123', make: 'VW', model: '', vin: 'WVWZZZ1KZ6W000001', engine: 'BKC' }];
        session = { authId: 'u1', user: { id: 'u1', name: 'Test', email: 't@example.org', role: 'developer' }, company, page: 'werkstattai' };
        render(true);
        // Pulled in from a folder.
        globalThis.pull = (files) => {
          const d = new DataTransfer();
          for (const [name, text, type] of files) d.items.add(new File([text], name, { type }));
          const go = (type) => { const e = new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true }); document.querySelector('.wai').dispatchEvent(e); return e.defaultPrevented; };
          return [go('dragover'), document.querySelector('.wai').classList.contains('wai-drop'), go('drop')];
        };
      }, lang);
      await page.waitForFunction(() => document.querySelector('.wai')?.textContent.includes('OpenAI'));
      await page.waitForTimeout(400); // the first drawing after the start may come twice
      await page.waitForFunction(() => document.querySelector('.wai'));
      const tray = page.locator('.wai-file'), input = page.locator('.wai textarea'), last = () => page.locator('.wai-log .wai-a').last().innerText();
      const send = () => page.locator('.wai footer button[type=submit]').click();
      const vehicle = (id = 'v1') => page.evaluate((id) => JSON.parse(JSON.stringify(db.vehicles.find((v) => v.id === id))), id);

      // 1. A data sheet: it waits beside the text, nothing is read before "send". Then the vehicle with this VIN is filled.
      assert.deepEqual(await page.evaluate(() => pull([['datenblatt.txt', 'FIN WVWZZZ1KZ6W000001\nMotor BLS\nOelmenge 4,3 l', 'text/plain']])), [true, true, true]);
      assert.equal(await tray.count(), 1);
      assert.ok(await tray.first().isVisible());
      await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => asked.length), 0);
      await tray.first().click();
      assert.equal(await tray.count(), 0, 'a tap takes it out again');
      await page.evaluate(() => { pull([['datenblatt.txt', 'FIN WVWZZZ1KZ6W000001\nMotor BLS\nOelmenge 4,3 l', 'text/plain']]); script.push({ kind: 'vehicle', answer: 'Datenblatt', vehicle: { vin: 'WVWZZZ1KZ6W000001', make: 'Volkswagen', model: 'Golf V', engine: 'BLS', kw: '77', ccm: '1.896', gearbox: 'JCR' }, extra: [{ label: 'Ölmenge', value: '4,3 l' }] }); });
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-tray.png' });
      await send();
      await page.waitForFunction(() => document.querySelector('#modalRoot .modal #mo')?.value === 'Golf V');
      let v = await vehicle();
      assert.deepEqual([v.make, v.model, v.engine, v.engine_power_kw, v.engine_displacement_cm3, v.gearboxCode, v.customerId], ['VW', 'Golf V', 'BKC', '77', '1896', 'JCR', 'c1']);
      assert.deepEqual([v.factoryData.files.length, v.factoryData.files[0].name, v.factoryData.extra], [1, 'datenblatt.txt', [{ label: 'Ölmenge', value: '4,3 l' }]]);
      const [p, , type] = await page.evaluate(() => uploads[0]);
      assert.match(p, /^[a-z0-9_-]+\/fahrzeuge\/\d+-[a-z0-9]+-datenblatt\.txt$/i);
      assert.equal(type, 'text/plain');
      assert.match(await last(), /BKC ≠ BLS/);
      assert.match(await last(), new RegExp(await page.evaluate((l) => WP.MaxiText[l].fileMissing, lang)), 'what the file does not give is named');
      assert.equal(await page.evaluate(() => asked[0].doc.includes('WVWZZZ1KZ6W000001') && !asked[0].parent), true);
      // The file is a button in the window of the vehicle, saving that window keeps it.
      assert.match(await page.locator('.veh-files button').innerText(), /datenblatt\.txt/);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-car.png' });
      // Opening the file shows it inside the program. The program never leaves its page, also when no new tab is allowed
      // (that is what happens when Maxi presses the button). Maxi is told that it cannot read it there.
      await page.evaluate(() => { globalThis.open = () => null; });
      await page.evaluate(() => document.querySelector('.veh-files button').click());
      await page.locator('.file-view pre').waitFor();
      assert.deepEqual(await page.evaluate(() => [document.querySelector('.file-view pre').textContent, location.pathname, !!document.querySelector('#modalRoot .modal'), document.querySelector('.file-view a').href]), ['FIN WVWZZZ1KZ6W000001', '/', true, (await page.evaluate(() => 'https://app.invalid/' + uploads[0][0]))]);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.file-view').count(), 0);
      await page.locator('#modalRoot #msave').click();
      await page.waitForFunction(() => !document.querySelector('#modalRoot .modal'));
      assert.equal((await vehicle()).factoryData.files.length, 1);

      // 2. The window of the vehicle is open with unsaved words: they stay, the new values come in, saving wipes nothing.
      await page.evaluate(() => { editVehicle('v1'); });
      await page.waitForTimeout(20);
      await page.locator('#modalRoot #vkm').fill('5000');
      await page.evaluate(() => WP.Fenster.fold().then(() => 0));
      await page.evaluate(() => { goPage('werkstattai'); pull([['zwei.csv', 'FIN;WVWZZZ1KZ6W000001\nLackcode;LA7W', 'text/csv']]); script.push({ kind: 'vehicle', vehicle: { vin: 'WVWZZZ1KZ6W000001', paint: 'LA7W', km: '4000' } }); });
      await send();
      await page.waitForFunction(() => document.querySelector('#modalRoot .modal #pa')?.value === 'LA7W');
      assert.equal(await page.locator('#modalRoot #vkm').inputValue(), '5000');
      await page.locator('#modalRoot #msave').click();
      await page.waitForFunction(() => !document.querySelector('#modalRoot .modal'));
      v = await vehicle();
      assert.deepEqual([v.paint, String(v.km), v.factoryData.files.length, v.engine_power_kw], ['LA7W', '5000', 2, '77']);
      // The same file a second time is not stored twice.
      await page.evaluate(() => { goPage('werkstattai'); pull([['zwei.csv', 'FIN;WVWZZZ1KZ6W000001\nLackcode;LA7W', 'text/csv']]); script.push({ kind: 'vehicle', vehicle: { vin: 'WVWZZZ1KZ6W000001' } }); });
      await send();
      await page.waitForFunction(() => document.querySelector('#modalRoot .modal'));
      assert.deepEqual([await page.evaluate(() => uploads.length), (await vehicle()).factoryData.files.length], [2, 2]);
      await page.evaluate(() => { closeModal(); goPage('werkstattai'); });

      // 3. A vehicle that is not there: the usual window opens, filled, with the file.
      await page.evaluate(() => { pull([['neu.txt', 'FIN WVWZZZ1KZ6W000077', 'text/plain']]); script.push({ kind: 'vehicle', vehicle: { vin: 'WVWZZZ1KZ6W000077', plate: 'HH-NEU 1', make: 'Audi' } }); });
      await send();
      await page.locator('.wai-confirm').last().locator('button').click();
      await page.waitForFunction(() => document.querySelector('#modalRoot .modal #vin')?.value === 'WVWZZZ1KZ6W000077');
      await page.locator('#modalRoot #cuNewName').fill('Neu Kunde');
      await page.locator('#modalRoot #msave').click();
      await page.waitForFunction(() => db.vehicles.some((x) => x.plate === 'HH-NEU 1' && x.factoryData?.files?.length === 1));
      await page.waitForFunction(() => document.querySelector('#modalRoot #vphoto')); // the program asks for a photo of a new car
      await page.evaluate(() => { closeModal(); goPage('werkstattai'); });

      // 3b. A page of a maker's catalogue with labels of its own: the service reads every value, the page fills the card by
      // itself. Said to Maxi in a conversation ("fill it in from the file") the same file is read again, nothing is read aloud.
      const maker = ['Opel WVWZZZ1KZ6W000001: G09 - INSIGNIA-A [2009-2017] - partslink24', 'Fahrzeugidentifikation', 'Fahrgestellnummer WVWZZZ1KZ6W000001', 'Modell-Code 0JM68', 'Erstzulassung 17.08.2015', 'Motor-Code LHV', 'Motor-Typ BKC', 'Motor-Seriennummer 17E00001', 'Getriebe-Code MYJ', 'Farb-Code GEK (20Z)'].join('\n');
      await page.evaluate((maker) => { const v = db.vehicles.find((x) => x.id === 'v1'); Object.assign(v, { gearboxCode: '', paint: '', firstRegistration: '' }); asked.length = 0; script.push({ kind: 'vehicle', vehicle: { vin: 'WVWZZZ1KZ6W000001', engine: 'BKC', gearbox: 'MYJ', hu: '03.2027' }, extra: [{ label: 'Motor-Seriennummer', value: '17E00001' }] }); pull([['opel.txt', maker, 'text/plain']]); }, maker);
      await send();
      await page.waitForFunction(() => document.querySelector('#modalRoot .modal #vgear')?.value === 'MYJ');
      v = await vehicle();
      assert.deepEqual([v.gearboxCode, v.paint, v.firstRegistration, v.nextHu, v.model, v.factoryData.extra.at(-1).value, await page.evaluate(() => asked.length)], ['MYJ', 'GEK (20Z)', '17.08.2015', '03.2027', 'Golf V', '17E00001', 1]);
      // The engine number and the codes of the car have fields of their own in its window; typing there and saving keeps the file.
      assert.deepEqual([v.factoryData.ident.engineNumber, v.factoryData.ident.modelCode, await page.locator('#modalRoot #vengno').inputValue(), await page.locator('#modalRoot #vmcode').inputValue()], ['17E00001', '0JM68', '17E00001', '0JM68']);
      await page.locator('#modalRoot #vtrim').fill('TALK');
      await page.locator('#modalRoot #msave').click();
      await page.waitForFunction(() => !document.querySelector('#modalRoot .modal'));
      v = await vehicle();
      assert.deepEqual([v.factoryData.ident, v.factoryData.files.length > 2], [{ engineNumber: '17E00001', modelCode: '0JM68', bodyCode: '', trimCode: 'TALK' }, true]);
      await page.evaluate(() => { closeModal(); goPage('werkstattai'); });
      // 4. Customers with their vehicles. Plain headings need no service. One tap, then everything goes to the account.
      const count = () => page.evaluate(() => [db.customers.length, db.vehicles.length, asked.length]);
      const before = await count();
      const list = 'Kundennummer;Name;Telefon;Kennzeichen;FIN;Marke\n501;Hans Beispiel;040 111111;HH-X 1;WVWZZZ1KZ6W000031;VW\n501;Hans Beispiel;040 111111;HH-X 2;WVWZZZ1KZ6W000032;VW\n502;Erika Test;040 222222;HH-X 3;WVWZZZ1KZ6W000033;Ford\n503;Max Muster;0160 1112223;HH-AB 123;WVWZZZ1KZ6W000001;VW\n';
      await page.evaluate((list) => { inserted.length = 0; pull([['kunden.csv', list, 'text/csv']]); }, list);
      await send();
      const card = page.locator('.wai-confirm').last();
      await card.locator('.wai-list').waitFor();
      assert.ok((await card.innerText()).includes(await page.evaluate(() => session.company.name)), 'the card names the workshop');
      assert.deepEqual(await count(), before, 'nothing before the tap');
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-list.png' });
      await card.locator('button').first().click();
      await page.waitForFunction((n) => db.customers.length === n + 2, before[0]);
      assert.deepEqual(await count(), [before[0] + 2, before[1] + 3, before[2]]);
      assert.deepEqual(await page.evaluate(() => db.vehicles.filter((x) => x.plate.startsWith('HH-X')).map((x) => [x.plate, customerName(x.customerId)])), [['HH-X 1', 'Hans Beispiel'], ['HH-X 2', 'Hans Beispiel'], ['HH-X 3', 'Erika Test']]);
      await page.waitForFunction(() => db.vehicles.every((x) => x.cloudId) && db.customers.every((x) => x.cloudId));
      const sent = await page.evaluate(() => inserted.flatMap(([t, r]) => [].concat(r).map((x) => [t, x])).filter(([t]) => t === 'customers' || t === 'vehicles').map(([t, r]) => [t, r.plate || r.name, r.customer_id || '']));
      assert.deepEqual(sent.map(([t]) => t), ['customers', 'customers', 'vehicles', 'vehicles', 'vehicles']);
      assert.ok(sent.slice(2).every(([, , c]) => c.startsWith('customers')), 'every vehicle knows its owner');
      // The same list again: nothing twice, no card.
      const cards = await page.locator('.wai-confirm').count();
      await page.evaluate((list) => { pull([['kunden.csv', list + ' ', 'text/csv']]); }, list);
      await send();
      await page.waitForFunction((t) => [...document.querySelectorAll('.wai-log .wai-a')].at(-1)?.textContent.includes(t), await page.evaluate((l) => WP.MaxiText[l].fileNone, lang));
      assert.equal(await page.locator('.wai-confirm').count(), cards);

      // 4b. Everything else a workshop keeps, several files at once, one card, one tap. An appointment for a car of the
      // same import finds it. The data of the workshop itself comes from a paper that the service reads.
      const set = [
        ['kunden2.csv', 'Kundennummer;Name;Telefon;Kennzeichen;FIN;Marke\n601;Nora Neu;040 777777;HH-N 1;WVWZZZ1KZ6W000061;VW\n', 'text/csv'],
        ['mitarbeiter.csv', 'Name;Tätigkeit;Eintritt;Monatsgehalt brutto;Stundenlohn\nMax Meistermann;Kfz-Meister;01.03.2021;3850,00;\nHanna Büro;Bürokraft;01.02.2023;;16,50\n', 'text/csv'],
        ['ausgaben.csv', 'Datum,Empfänger,Belegnummer,Beschreibung,Kategorie,Betrag brutto,USt %,Zahlungsart\n2026-11-01,Immobilien Beispiel KG,M-11,Miete Halle,Miete,1785.00,19,Bank\n', 'text/csv'],
        ['einkauf.csv', 'Lieferant;Rechnungsnummer;Rechnungsdatum;Netto;USt;Brutto;Status\nTeile Beispiel GmbH;TB-1;04.11.2026;312,40;59,36;371,76;bezahlt\n', 'text/csv'],
        ['lager.txt', 'Artikelnummer\tBezeichnung\tBestand\tEinkaufspreis\tVerkaufspreis\nOF-1\tÖlfilter\t12\t7,90\t12,40\n', 'text/plain'],
        ['termine.csv', 'Datum;Uhrzeit;Kennzeichen;Mechaniker;Grund\n28.12.2026;08:00;HH-N 1;Selim;Ölwechsel\n29.12.2026;09:00;ZZ-ZZ 9;Max;HU\n', 'text/csv'],
        ['auftraege.csv', 'Kennzeichen;km-Stand;Beschwerde des Kunden;Geplante Arbeit;Status\nHH-AB 123;150000;Motor ruckelt;Injektoren prüfen;Diagnose\n', 'text/csv'],
        ['rechnungen.json', JSON.stringify({ Rechnungen: [{ Rechnungsnummer: 'AR-1', Rechnungsdatum: '2026-10-14', Kundennummer: 601, Kennzeichen: 'HH-N 1', Brutto: 100, Positionen: [{ Bezeichnung: 'x', Menge: 1 }] }, { Rechnungsnummer: 'AR-2', Rechnungsdatum: '2026-10-15', Kundennummer: 601, Kennzeichen: 'HH-N 1', Brutto: 50, Positionen: [] }] }), 'application/json'],
        ['stammdaten.txt', 'Stammdaten der Werkstatt\nStundensatz 95,00 EUR\nAufschlag 30 %\nTelefon 04151 555000', 'text/plain'],
      ];
      await page.evaluate(() => { workshop().workshopPhone = ''; });
      const had = await page.evaluate(() => ({ x: db.expenses.length, j: db.journal.length, p: db.purchases.length, i: db.inventory.length, a: (db.appointments || []).length, r: db.repairs.length, inv: db.invoices.length, seq: workshop().auftragSeq }));
      await page.evaluate((set) => { inserted.length = 0; asked.length = 0; script.push({ kind: 'workshop', workshop: { phone: '04151 555000', hourlyRate: '95', markup: '30' } }); pull(set); }, set);
      const cardsBefore = await page.locator('.wai-confirm').count();
      await send();
      await page.waitForFunction((n) => document.querySelectorAll('.wai-confirm').length > n, cardsBefore);
      const all = page.locator('.wai-confirm').last();
      await all.locator('.wai-list').waitFor();
      const shown = await all.innerText();
      for (const part of lang === 'ar' ? ['2 موظفين', '1 مصروفات', '1 فواتير موردين', '1 قطع بالمخزن', '1 مواعيد', 'ZZ-ZZ 9', '1 طلبات شغل', '2 فاتورة زبون قديمة', '95', '30'] : ['2 Mitarbeiter', '1 Ausgaben', '1 Lieferantenrechnungen', '1 Lagerartikel', '1 Termine', 'ZZ-ZZ 9', '1 Aufträge', '2 alte Kundenrechnungen', '95', '30']) assert.ok(shown.replace(/[\u2066\u2069]/g, '').includes(part), part + ' in ' + shown);
      assert.equal(await page.evaluate(() => asked.length), 1, 'only the paper without a table needs the service');
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-' + lang + '-alles.png' });
      await all.locator('button').first().click();
      await page.waitForFunction((n) => db.repairs.length === n + 1, had.r);
      const got = await page.evaluate(() => { const car = db.vehicles.find((v) => v.plate === 'HH-N 1'), a = db.appointments.at(-1), r = db.repairs.at(-1), x = db.expenses.at(-1), w = workshop();
        return { x: [db.expenses.length, x.note, x.total_amount, x.net_amount, x.category, x.imported], j: [db.journal.length, db.journal.at(-1).debit, db.journal.at(-1).note], p: [db.purchases.length, db.purchases.at(-1).invoice_number, db.purchases.at(-1).payment_status],
          i: [db.inventory.length, db.inventory.at(-1).sku, db.inventory.at(-1).qty], a: [db.appointments.length, a.vehicleId === car.id, a.customerId === car.customerId, a.date, a.time], r: [db.repairs.length, r.vehicleId, r.status, /^AU-/.test(r.number)],
          inv: db.invoices.length, w: [w.hourlyRate, w.partsMarkup, w.workshopPhone], staff: inserted.filter(([t]) => t === 'wp_employees').flatMap(([, rows]) => rows).map((e) => [e.name, e.salary, e.hourly_rate, e.hire_date, e.company_id === session.company.id, e.user_id]) }; });
      assert.deepEqual(got.x, [had.x + 1, 'Miete Halle', 1785, 1500, 'Miete / Pacht', true]);
      assert.deepEqual(got.j, [had.j + 1, 1785, 'Miete Halle']);
      assert.deepEqual([got.p, got.i], [[had.p + 1, 'TB-1', 'paid'], [had.i + 1, 'OF-1', 12]]);
      assert.deepEqual([got.a, got.r, got.inv], [[had.a + 1, true, true, '2026-12-28', '08:00'], [had.r + 1, 'v1', 'diag', true], had.inv], 'no invoice is created from a list');
      assert.deepEqual(got.staff, [['Max Meistermann', 3850, null, '2021-03-01', true, null], ['Hanna Büro', null, 16.5, '2023-02-01', true, null]]);
      // Rate and margin of a workshop that has written invoices are never changed by a file; an empty field is filled.
      assert.deepEqual(got.w.slice(2), ['04151 555000']);
      assert.deepEqual(got.w.slice(0, 2), had.inv ? await page.evaluate(() => [workshop().hourlyRate, workshop().partsMarkup]) : [95, 30]);
      // The same files again: nothing twice.
      await page.evaluate((set) => { script.push({ kind: 'workshop', workshop: { phone: '04151 555000', hourlyRate: '95', markup: '30' } }); pull(set.filter(([n]) => !/kunden2|rechnungen|mitarbeiter/.test(n))); }, set);
      const before2 = await page.locator('.wai-confirm').count();
      await send();
      await page.waitForFunction((t) => [...document.querySelectorAll('.wai-log .wai-a')].at(-1)?.textContent.includes(t), await page.evaluate((l) => WP.MaxiText[l].fileNone, lang));
      assert.equal(await page.locator('.wai-confirm').count(), before2);
      assert.deepEqual(await page.evaluate(() => [db.expenses.length, db.inventory.length, db.repairs.length]), [had.x + 1, had.i + 1, had.r + 1]);

      // 5. Headings that the program does not know: the service names the columns from the beginning, all rows come from the file.
      const long = 'Wer;Womit;Rufen\n' + Array.from({ length: 300 }, (_, i) => `Person ${i};HH-L ${1000 + i};0401${String(10000 + i)}`).join('\n');
      await page.evaluate((long) => { asked.length = 0; script.push({ kind: 'customers', tables: [{ sheet: 0, head: 0, fields: [{ column: 0, field: 'name' }, { column: 1, field: 'plate' }, { column: 2, field: 'phone' }] }] }); pull([['fremd.csv', long, 'text/csv']]); }, long);
      const now = await count(), cards5 = await page.locator('.wai-confirm').count();
      await send();
      await page.waitForFunction((n) => document.querySelectorAll('.wai-confirm').length > n, cards5);
      assert.equal(await page.evaluate(() => asked[0].doc.includes('Person 5') && !asked[0].doc.includes('Person 50')), true, 'only the beginning leaves the device');
      await page.locator('.wai-confirm').last().locator('button').nth(1).click();
      assert.deepEqual((await count()).slice(0, 2), now.slice(0, 2), 'cancelled');

      // 6. A printed list in parts. One part fails for good: nothing is entered, no half list.
      const text = Array.from({ length: 300 }, (_, i) => `Person ${i} Test  Tel 0401${String(10000 + i)}  HH-P ${1000 + i}`).join('\n');
      const rec = (i) => ({ name: 'Person ' + i + ' Test', phone: '0401' + (10000 + i), plate: 'HH-P ' + (1000 + i) });
      await page.evaluate(([text, a]) => { asked.length = 0; script.push({ kind: 'customers', records: [a] }); pull([['liste.txt', text, 'text/plain']]); }, [text, rec(1)]);
      const held = await page.locator('.wai-confirm').count();
      await send();
      await page.waitForFunction((t) => [...document.querySelectorAll('.wai-log .wai-a')].at(-1)?.textContent.includes(t), await page.evaluate((l) => WP.MaxiText[l].fileFail, lang));
      assert.equal(await page.locator('.wai-confirm').count(), held);
      await page.evaluate(([text, rows]) => { asked.length = 0; for (const r of rows) script.push({ kind: 'customers', records: r }); pull([['liste.txt', text, 'text/plain']]); }, [text, [[rec(1), rec(2)], [rec(2), rec(3)], [rec(4)]]]);
      await send();
      await page.waitForFunction((n) => document.querySelectorAll('.wai-confirm').length > n, held);
      const steps = await page.evaluate(() => asked.map((a) => [a.expect || '', a.part || '', a.parent === asked[0].request_id]));
      assert.ok(steps.length > 1 && steps.length <= 3);
      assert.deepEqual(steps[0], ['', '', false]);
      assert.ok(steps.slice(1).every(([e, part, own]) => e === 'customers' && part === '1' && own), JSON.stringify(steps));
      await page.evaluate(() => { script.length = 0; });

      // 6b. As a new workshop does it (test 26.12.2026): a list, and the data sheet of a vehicle of that same list, with an
      // order in words, while practice is still on. The list needs no service, no remark that other files are missing,
      // the sheet goes into the vehicle of the list and never makes a second one, one tap ends practice and enters.
      await page.evaluate(() => { db.settings.maxiPractice = true; globalThis.dispatchEvent(new Event('maxi-mode')); asked.length = 0;
        pull([['liste.csv', 'Name;Kennzeichen;Fahrgestellnummer;Telefon;Marke\nMira Probe;ZZ-QX 77;WVWZZZ1KZ6W000891;040 777;VW\nNils Probe;ZZ-QX 78;WVWZZZ1KZ6W000892;040 778;VW', 'text/csv'], ['blatt.txt', 'FIN WVWZZZ1KZ6W000891 Sitze 5', 'text/plain']]);
        script.push({ kind: 'vehicle', answer: 'Die anderen Dateien fehlen.', vehicle: { vin: 'WVWZZZ1KZ6W000891', seats: '5' } }); });
      const cards6 = await page.locator('.wai-confirm').count(), cars6 = await page.evaluate(() => db.vehicles.length);
      await input.fill(lang === 'ar' ? 'اقرأ كل الملفات وسجّل كل معلومة بمكانها' : 'Lies alle Dateien und trage alles ein');
      await send();
      await page.waitForFunction((n) => document.querySelectorAll('.wai-confirm').length > n, cards6);
      const both = page.locator('.wai-confirm').last();
      await both.locator('.wai-list').waitFor();
      assert.equal(await page.locator('.wai-confirm').count(), cards6 + 1, 'no card for a new vehicle');
      assert.match(await both.innerText(), /blatt\.txt/);
      assert.equal(await page.evaluate(() => asked.length), 1, 'only the sheet needs the service');
      assert.ok(!(await page.locator('.wai-log').innerText()).includes('Die anderen Dateien fehlen.'));
      await both.locator('button').nth(2).click();
      await page.waitForFunction(() => db.vehicles.find((x) => x.plate === 'ZZ-QX 77')?.seats === '5');
      assert.deepEqual(await page.evaluate(() => [db.vehicles.length, db.settings.maxiPractice, db.vehicles.find((x) => x.plate === 'ZZ-QX 77').factoryData.files.length, !!db.customers.find((c) => c.name === 'Mira Probe')]), [cars6 + 2, false, 1, true]);
      await page.evaluate(() => { closeModal(); });

      // 6c. Many files: two at a time, one refused for the moment (ten requests a minute) comes again, none is left out,
      // and the card names them in the order of the files.
      await page.evaluate(() => { WP.maxiWait = 50; asked.length = 0; script.length = 0;
        script.push({ slow: 1 }, { slow: 1 }, { limit: 1 }, { slow: 1 }, { slow: 1 }, { slow: 1 });
        pull(['Erna Eins', 'Zita Zwei', 'Dora Drei', 'Vera Vier', 'Fine Fuenf'].map((x, i) => [i + '.txt', x, 'text/plain'])); });
      const cards7 = await page.locator('.wai-confirm').count();
      await input.fill(lang === 'ar' ? 'سجّل كل شي' : 'Bitte eintragen');
      await send();
      await page.waitForFunction((n) => document.querySelectorAll('.wai-confirm').length > n, cards7);
      const five = page.locator('.wai-confirm').last();
      const names = (await five.innerText()).match(/Erna Eins|Zita Zwei|Dora Drei|Vera Vier|Fine Fuenf/g);
      assert.deepEqual(names, ['Erna Eins', 'Zita Zwei', 'Dora Drei', 'Vera Vier', 'Fine Fuenf']);
      assert.deepEqual(await page.evaluate(() => [most, asked.length]), [2, 6]);
      await five.locator('button').nth(1).click();

      // 6d. A whole workshop from another program (owner 26.12.2026): thousands of rows go to the account in packets, a packet
      // the server refuses goes row by row, old invoices become an archive and nothing else.
      const before8 = await page.evaluate(() => { WP.maxiWait = undefined; asked.length = 0; script.length = 0; inserted.length = 0; db.settings.maxiPractice = false;
        const people = ['Kundennummer;Vorname;Nachname;Telefon;Kennzeichen;FIN;Marke'], stock = ['Artikelnummer;Bezeichnung;Bestand;Mindestbestand;EK;VK;Lagerplatz'], bills = ['Rechnungsnummer;Rechnungsdatum;Kundennummer;Kunde;Kennzeichen;Netto;MwSt;Brutto;Status;Positionen'];
        for (let i = 0; i < 450; i++) {
          people.push(['K-' + (7000 + i), 'Vor' + i, 'Nachname' + i, '040 77' + (1000 + i), 'ZZ-GR ' + (1000 + i), 'WVWZZZ1KZ6W1' + (10000 + i), 'VW'].join(';'));
          bills.push(['RE-' + (100 + i), '15.03.2025', 'K-' + (7000 + i), 'Vor' + i + ' Nachname' + i, 'ZZ-GR ' + (1000 + i), '100,00', '19,00', '119,00', i % 9 ? 'bezahlt' : 'offen', 'Oelwechsel | Filter'].join(';'));
        }
        for (let i = 0; i < 1500; i++) stock.push(['ART' + i, 'Teil ' + i, i % 40, 3, '1.234,50', '2,00', 'R' + i].join(';'));
        stock.push('BAD;Teil schlecht;1;1;1;1;X', 'BAD2;Teil ohne Bestand;;1;1;1;X');
        pull([['kunden.csv', people.join('\n'), 'text/csv'], ['lager.csv', stock.join('\n'), 'text/csv'], ['re.csv', bills.join('\n'), 'text/csv']]);
        script.push({ kind: 'customers', tables: [{ sheet: 0, head: 0, type: 'stock', fields: ['sku', 'name', 'qty', 'minQty', 'buy', 'sell'].map((field, column) => ({ column, field })) }] });
        return [db.customers.length, db.vehicles.length, (db.inventory || []).length, db.journal.length, db.invoices.length, document.querySelectorAll('.wai-confirm').length]; });
      await input.fill(lang === 'ar' ? 'سجّل كل شي' : 'Bitte eintragen');
      await send();
      await page.waitForFunction((k) => document.querySelectorAll('.wai-confirm').length > k, before8[5]);
      const big = page.locator('.wai-confirm').last(), bigText = await big.innerText();
      assert.match(bigText, /Lagerplatz/);
      assert.match(bigText, /BAD2/);
      await big.locator('button').nth(0).click();
      await page.waitForFunction(() => db.oldInvoices?.length > 400 && ['customers', 'vehicles', 'inventory'].every((k) => db[k].every((x) => x.cloudId)), null, { timeout: 60000 });
      assert.deepEqual(await page.evaluate(() => [db.customers.length, db.vehicles.length, db.inventory.length, db.journal.length, db.invoices.length]), [before8[0] + 450, before8[1] + 450, before8[2] + 1501, before8[3], before8[4]]);
      assert.deepEqual(await page.evaluate(() => { const x = db.oldInvoices.find((r) => r.number === 'RE-109'), c = db.customers.find((r) => r.kdNr === 'K-7009'); return [db.oldInvoices.filter((r) => /^RE-/.test(r.number)).length, x.customerId === c.id, !!x.vehicleId, x.net, x.tax, x.gross, x.status, x.lines.length, db.inventory.find((r) => r.sku === 'ART7').buy,
        new Set(db.inventory.map((r) => r.cloudId)).size === db.inventory.length, db.vehicles.every((v) => v.cloudId)]; }), [450, true, true, 100, 19, 119, 'open', 2, 1234.5, true, true]);
      const calls = await page.evaluate(() => inserted.reduce((m, [name, row]) => ((m[name] ||= []).push(Array.isArray(row) ? row.length : 1), m), {}));
      assert.ok(calls.customers.length <= 4 && calls.vehicles.length <= 4, JSON.stringify([calls.customers, calls.vehicles]));
      assert.equal(Math.max(...calls.inventory), 200);
      // The archive is found from the invoices page, can be searched, and a second import adds nothing.
      await page.evaluate(() => { closeModal(); document.querySelector('.maxi-dock .wai-dockbar button:last-child')?.click(); goPage('invoices'); });
      await page.locator('[data-old-invoices]').first().click();
      await page.locator('#oiQ').fill('Nachname449');
      await page.waitForFunction(() => document.querySelectorAll('#oiList [data-oi]').length === 1);
      await page.locator('#oiList [data-oi]').click();
      assert.match(await page.locator('#oiList').innerText(), /RE-549[^]*Oelwechsel/);
      if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + lang + '.png' });
      await page.evaluate(() => { closeModal(); goPage('werkstattai'); });
      await page.waitForFunction(() => document.querySelector('.wai'));
      await page.waitForTimeout(400);

      // A year of orders: 50 on a page, those billed in the earlier program are never offered for an invoice again.
      assert.deepEqual(await page.evaluate(() => { const old = db.repairs, car = db.vehicles[0].id;
        db.repairs = Array.from({ length: 120 }, (_, i) => ({ id: 'alt' + i, companyId: session.company.id, vehicleId: car, complaint: 'x', date: '2026-01-01', status: 'delivered', ...(i < 105 ? { noInvoiceReason: 'earlier' } : {}) }));
        save(); session.repairId = null; goPage('repairs'); const c = document.querySelector('#content'), out = [c.querySelectorAll('.repair-card').length, c.querySelectorAll('details').length, c.innerText.includes('(15)')];
        globalThis._tblPage.repairs = 2; render(); out.push(document.querySelectorAll('#content .repair-card').length); db.repairs = old; save(); goPage('werkstattai'); return out; }), [50, 1, true, 20]);
      await page.waitForFunction(() => document.querySelector('.wai'));
      await page.waitForTimeout(400);

      // 7. Practice mode reads only. A file that cannot be read changes nothing. A question about a file is answered.
      await page.evaluate(() => { db.settings.maxiPractice = true; uploads.length = 0; pull([['d.txt', 'x', 'text/plain']]); script.push({ kind: 'vehicle', vehicle: { vin: 'WVWZZZ1KZ6W000001', seats: '5' } }); });
      await send();
      await page.waitForFunction((t) => document.querySelector('.wai-log').textContent.includes(t), await page.evaluate((l) => WP.MaxiText[l].filePractice, lang));
      assert.deepEqual([(await vehicle()).seats || '', await page.evaluate(() => uploads.length)], ['', 0]);
      await page.evaluate(() => { db.settings.maxiPractice = false; pull([['kaputt.xlsx', 'kein zip', ''], ['alt.xls', 'x', '']]); });
      assert.equal(await tray.count(), 1, 'the old format is explained, not taken');
      await send();
      await page.waitForFunction(() => [...document.querySelectorAll('.wai-log .wai-a')].at(-1)?.textContent.startsWith('kaputt.xlsx'));
      await page.evaluate(() => { asked.length = 0; pull([['brief.txt', 'Der Termin ist am Montag.', 'text/plain']]); script.push({ kind: 'other', answer: 'Am Montag.' }); });
      await input.fill('Wann ist der Termin?');
      await send();
      await page.waitForFunction(() => [...document.querySelectorAll('.wai-log .wai-a')].at(-1)?.textContent === 'Am Montag.');
      assert.equal(await page.evaluate(() => asked[0].message), 'Wann ist der Termin?');
      // The storage refuses the file: the values are saved, and it is said that the file is missing.
      await page.evaluate(() => { globalThis.noStore = true; pull([['e.txt', 'x', 'text/plain']]); script.push({ kind: 'vehicle', vehicle: { vin: 'WVWZZZ1KZ6W000001', seats: '5' } }); });
      await send();
      await page.waitForFunction(() => db.vehicles.find((x) => x.id === 'v1').seats === '5');
      assert.match(await page.evaluate(() => document.querySelector('.wai-log').textContent), new RegExp(await page.evaluate((l) => WP.MaxiText[l].fileNotKept.slice(0, 20), lang)));
      // Dropped beside Maxi the program is never replaced by the file.
      await page.evaluate(() => { closeModal(); document.querySelector('.maxi-dock .wai-dockbar button:last-child')?.click(); goPage('customers'); });
      await page.waitForFunction(() => !document.querySelector('.wai'));
      assert.equal(await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'x.pdf')); const e = new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; }), true);
      assert.deepEqual(errors, []);
      console.log('datei ' + lang + ' ' + width + ': OK');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
