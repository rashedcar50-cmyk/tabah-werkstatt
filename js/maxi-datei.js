// Files for Maxi (owner 25.12.2026 20:51): "I pull a file into the conversation, press send, Maxi reads it and writes
// everything to its right place." A vehicle data sheet fills the empty fields of the vehicle with the same VIN and stays
// with it; a list of customers from another program becomes customers with their vehicles. This file only reads and plans,
// it touches neither page nor data: js/werkstatt-ai.js shows the result and saves. Excel and Word files are opened here in
// the browser, no library and no service sees them.
(function (W) {
  const WP = W.WP = W.WP || {};
  const s = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const plain = (v) => s(v).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]/gu, '');
  const tight = (v) => s(v).toUpperCase().replace(/[^0-9A-ZÄÖÜ]/g, '');
  const digits = (v) => s(v).replace(/\D/g, '');

  // ---- opening ----
  const kind = (f) => {
    const end = (String(f.name || '').match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
    if (/^image\//.test(f.type)) return 'image';
    if (f.type === 'application/pdf' || end === 'pdf') return 'pdf';
    if (['xlsx', 'xlsm', 'docx', 'xls', 'csv', 'tsv', 'txt', 'json', 'xml', 'vcf'].includes(end)) return end;
    return /^text\/(?:plain|csv)$/.test(f.type) ? 'txt' : '';
  };
  // Zip with the tools of the browser: the list at the end names every part, each one is packed for itself.
  async function unzip(file, wanted) {
    const buf = await file.arrayBuffer(), v = new DataView(buf), out = {};
    let end = buf.byteLength - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw Error('zip');
    let at = v.getUint32(end + 16, true), total = 0;
    for (let n = v.getUint16(end + 10, true); n > 0 && v.getUint32(at, true) === 0x02014b50; n--) {
      const packed = v.getUint32(at + 20, true), long = v.getUint16(at + 28, true), how = v.getUint16(at + 10, true), from = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, long));
      total += wanted.test(name) ? v.getUint32(at + 24, true) : 0;
      if (total > 2e8) throw Error('size');
      if (wanted.test(name)) {
        const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), part = new Blob([new Uint8Array(buf, start, packed)]);
        out[name] = await (how === 0 ? part.text() : new Response(part.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
      }
      at += 46 + long + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return out;
  }
  const xml = (t) => String(t).replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, h, d, n) => (n ? { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[n.toLowerCase()] : String.fromCodePoint(h ? parseInt(h, 16) : +d)));
  const runs = (t) => xml([...t.replace(/<(?:\w+:)?rPh\b[^]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^]*?)<\/(?:\w+:)?t>/g)].map((m) => m[1]).join(''));
  const attr = (t, n) => xml(t.match(new RegExp('(?:^|\\s)' + n + '="([^"]*)"'))?.[1] || '');
  const day = (n) => {
    const d = new Date(Math.round((n - 25569) * 864e5));
    return [d.getUTCDate(), d.getUTCMonth() + 1].map((x) => String(x).padStart(2, '0')).join('.') + '.' + d.getUTCFullYear();
  };
  async function workbook(file) {
    const z = await unzip(file, /^xl\/(?:workbook\.xml|styles\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/);
    const shared = [...(z['xl/sharedStrings.xml'] || '').matchAll(/<(?:\w+:)?si>([^]*?)<\/(?:\w+:)?si>/g)].map((m) => runs(m[1]));
    // Which cell formats are dates: Excel stores a day as a number.
    const style = z['xl/styles.xml'] || '', own = Object.fromEntries([...style.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)].map((m) => [attr(m[0], 'numFmtId'), attr(m[0], 'formatCode')]));
    const dates = [...(style.match(/<(?:\w+:)?cellXfs[^]*?<\/(?:\w+:)?cellXfs>/)?.[0] || '').matchAll(/<(?:\w+:)?xf\s[^>]*>/g)].map((m) => {
      const n = +attr(m[0], 'numFmtId');
      return n >= 14 && n <= 17 || n === 22 || /[dy]/i.test(String(own[n] || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''));
    });
    const rel = Object.fromEntries([...(z['xl/_rels/workbook.xml.rels'] || '').matchAll(/<Relationship\s[^>]*>/g)].map((m) => [attr(m[0], 'Id'), attr(m[0], 'Target').replace(/^\/?(?:xl\/)?/, 'xl/')]));
    return [...(z['xl/workbook.xml'] || '').matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map((m) => {
      const rows = [];
      for (const r of (z[rel[attr(m[0], 'r:id')]] || '').matchAll(/<(?:\w+:)?row\b[^>]*>([^]*?)<\/(?:\w+:)?row>/g)) {
        const row = [];
        let col = -1;
        for (const c of r[1].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([^]*?)<\/(?:\w+:)?c>)/g)) {
          const ref = attr(c[1], 'r').match(/^[A-Z]+/)?.[0], type = attr(c[1], 't');
          col = ref ? [...ref].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : col + 1;
          if (col > 300) continue;
          const raw = xml(c[2]?.match(/<(?:\w+:)?v(?:\s[^>]*)?>([^]*?)<\/(?:\w+:)?v>/)?.[1] || '');
          row[col] = type === 's' ? shared[+raw] ?? '' : type === 'inlineStr' ? runs(c[2] || '') : type === 'b' ? (raw === '1' ? 'ja' : 'nein')
            : raw && dates[+attr(c[1], 's')] && +raw > 1000 && +raw < 80000 ? day(+raw) : !type && /^-?\d+\.\d{9,}|e/i.test(raw) ? String(+(+raw).toPrecision(15)) : raw;
        }
        rows.push(Array.from(row, s));
      }
      return { name: attr(m[0], 'name'), rows: rows.filter((r) => r.some(Boolean)) };
    }).filter((x) => x.rows.length);
  }
  function decode(buf) {
    const a = new Uint8Array(buf);
    if (a[0] === 0xff && a[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
    if (a[0] === 0xfe && a[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\ufeff/, '');
    } catch {
      return new TextDecoder('windows-1252').decode(buf); // what older German programs write
    }
  }
  function csv(text) {
    const head = text.split(/\r?\n/, 5).join('\n'), sep = [';', '\t', '|', ','].map((c) => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0];
    if (sep[1] < 3) return null;
    const rows = [];
    let row = [], cell = '', open = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (open) {
        if (c === '"' && text[i + 1] === '"') cell += text[++i];
        else if (c === '"') open = false;
        else cell += c;
      } else if (c === '"' && !cell.trim()) {
        open = true;
        cell = '';
      } else if (c === sep[0]) {
        row.push(s(cell));
        cell = '';
      } else if (c === '\n') {
        rows.push([...row, s(cell)]);
        row = [];
        cell = '';
      } else cell += c;
    }
    rows.push([...row, s(cell)]);
    return rows.filter((r) => r.some(Boolean));
  }
  function records(json) {
    const lists = Array.isArray(json) ? [['', json]] : Object.entries(json || {}).filter(([, v]) => Array.isArray(v));
    return lists.filter(([, l]) => l.length > 1 && l.every((x) => x && typeof x === 'object' && !Array.isArray(x))).map(([name, l]) => {
      const keys = [...new Set(l.flatMap(Object.keys))].slice(0, 300);
      return { name, rows: [keys, ...l.map((x) => keys.map((k) => (Array.isArray(x[k]) ? JSON.stringify(x[k]) : x[k] && typeof x[k] === 'object' ? '' : x[k] === true ? 'ja' : x[k] === false ? 'nein' : s(x[k]))))] };
    });
  }
  async function scanned(pdf, max) {
    const out = [];
    for (let i = 1; i <= Math.min(pdf.numPages, max); i++) {
      const p = await pdf.getPage(i), one = p.getViewport({ scale: 1 }), view = p.getViewport({ scale: 2000 / Math.max(one.width, one.height) }), c = W.document.createElement('canvas');
      c.width = view.width;
      c.height = view.height;
      await p.render({ canvasContext: c.getContext('2d'), viewport: view }).promise;
      out.push(await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85)));
    }
    return out;
  }
  // { sheets } for tables, { text } for everything written, { pages } for pictures. pages of a scan: at most 10.
  async function open(file) {
    const k = kind(file);
    if (k === 'image') return { pages: [file] };
    if (k === 'xlsx' || k === 'xlsm') return { sheets: await workbook(file) };
    if (k === 'docx') {
      const doc = (await unzip(file, /^word\/document\.xml$/))['word/document.xml'] || '';
      const line = (t) => xml(t.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*>/g, '\n').replace(/<[^>]+>/g, ''));
      // Tables of the document are tables for the program too; the text between them stays text.
      const cells = (r) => [...r.matchAll(/<w:tc[ >][^]*?<\/w:tc>/g)].map((c) => s(xml(c[0].replace(/<\/w:p>/g, ' ').replace(/<[^>]+>/g, ''))));
      const sheets = [...doc.matchAll(/<w:tbl[ >][^]*?<\/w:tbl>/g)].map((t) => ({ name: '', rows: [...t[0].matchAll(/<w:tr[ >][^]*?<\/w:tr>/g)].map((r) => cells(r[0])).filter((r) => r.some(Boolean)) })).filter((x) => x.rows.length > 1);
      if (sheets.length) return { sheets, text: doc.replace(/<w:tbl[ >][^]*?<\/w:tbl>/g, '').split('</w:p>').map(line).filter((l) => l.trim()).join('\n') };
      return { text: doc.replace(/<w:tr[ >][^]*?<\/w:tr>/g, (r) => '<w:p>' + [...r.matchAll(/<w:tc[ >][^]*?<\/w:tc>/g)].map((c) => c[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).join(' | ') + '</w:p>').split('</w:p>').map(line).filter((l) => l.trim()).join('\n') };
    }
    if (k === 'pdf') {
      const lib = await WP.loadPdfReader(), pdf = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
      try {
        const lines = await WP.PL24.pdfLines(file, 200), text = lines.join('\n');
        return text.replace(/\s/g, '').length > 60 ? { text, lines } : { pages: await scanned(pdf, 10), more: pdf.numPages > 10 };
      } finally {
        pdf.destroy();
      }
    }
    const text = decode(await file.arrayBuffer());
    if (k === 'json') {
      try {
        const sheets = records(JSON.parse(text));
        if (sheets.length) return { sheets };
      } catch { /* read as text */ }
    }
    const rows = k === 'xml' || k === 'vcf' || k === 'json' ? null : csv(text);
    // Text with a comma here and there is no table: most lines must have the same number of cells.
    const wide = rows && rows[0].length, even = rows && rows.length > 1 && rows.filter((r) => r.length === wide).length > rows.length * 0.7;
    // Many programs leave out the empty cells at the end of a line, or the headings have one column more than the lines.
    const count = new Map(), usual = rows && [...rows.reduce((m, r) => m.set(r.length, (m.get(r.length) || 0) + 1), count)].sort((x, y) => y[1] - x[1])[0];
    const table = even || usual && rows.length > 2 && usual[0] >= 4 && Math.abs(usual[0] - wide) < 3 && rows.filter((r) => Math.abs(r.length - usual[0]) < 3).length > rows.length * 0.7;
    return table ? { sheets: [{ name: '', rows }] } : { text, lines: text.split(/\r?\n/) };
  }

  // ---- which column is what ----
  const HEADS = {
    number: 'kundennummer kundennr kdnr halternr halternummer besitzernr kundenid kunde nr knr customerid customernumber customerno debitor debitornr debitorennummer', salutation: 'anrede salutation',
    first: 'vorname firstname', last: 'nachname familienname lastname surname namefirma firmaname nachnamefirma firmanachname', name: 'name kunde kundenname halter besitzer fullname customername customer ansprechpartner الاسم اسم الزبون العميل', company: 'firma firmenname company name1 companyname الشركة',
    street: 'strasse str strassehausnummer strassehausnr strasseundhausnummer strassenr street الشارع', zip: 'plz postleitzahl zip zipcode postcode', city: 'ort stadt wohnort city town المدينة', address: 'adresse anschrift address العنوان',
    phone: 'telefon tel telefonnummer telefon1 telefonprivat telprivat telgeschaftlich festnetz phone rufnummer الهاتف', mobile: 'mobil handy mobiltelefon mobilnummer mobile telefon2 handynummer الجوال', email: 'email emailadresse mail الايميل', taxId: 'ustid ustidnr umsatzsteuerid steuernummer vatid taxid', country: 'land country staat',
    plate: 'kennzeichen amtlkennzeichen amtlicheskennzeichen kfzkennzeichen plate licenseplate licenceplate registration رقماللوحة اللوحة', vin: 'fin vin fahrgestellnummer fahrgestellnr fahrzeugidentnummer fahrzeugidentifizierungsnummer fahrzeugidentifikationsnummer fgstnr fahrgestnr fgnr chassis chassisnumber رقمالشاسيه',
    make: 'marke hersteller fabrikat make brand manufacturer الماركة', model: 'modell typ fahrzeugtyp fahrzeugmodell model الموديل', year: 'baujahr bj year modelljahr سنةالصنع', firstReg: 'erstzulassung ez erstzul datumerstzulassung firstregistration', hsn: 'hsn herstellerschluessel herstellerschlussel zu21 schluesselzu2 schlusselnrzu2', tsn: 'tsn typschluessel typschlussel zu22 schluesselzu3 schlusselnrzu3',
    engine: 'motorcode motorkennbuchstabe mkb motor enginecode', kw: 'kw leistungkw leistung', hp: 'ps hp leistungps', ccm: 'hubraum ccm hubraumccm displacement', fuel: 'kraftstoff kraftstoffart treibstoff fuel fueltype', km: 'km kmstand kilometerstand laufleistung kilometer mileage', hu: 'hu tuv tuev hubis nachstehu naechstehu hautermin tuvbis tuevbis', paint: 'farbe farbcode lack lackcode color colour اللون', gearbox: 'getriebe getriebecode gkb gearbox',
    seats: 'sitze sitzplatze anzahlsitze seats', maxWeight: 'zulgesamtgewicht zulassigesgesamtgewicht gesamtgewicht zgg', unladenWeight: 'leergewicht leermasse', vehicleClass: 'fahrzeugklasse', emissionClass: 'schadstoffklasse abgasnorm euronorm', emissionCode: 'emissionsschlussel emissionsschluessel', ratedRpm: 'nenndrehzahl',
    tireAxle1: 'reifenvorne bereifungvorne reifenva reifengrosse bereifung reifen', tireAxle2: 'reifenhinten bereifunghinten reifenha', nextServiceKm: 'nachsterservicekm nachsterservice servicebeikm naechsterservicekm', brakeFront: 'bremsevorne bremscodevorne', brakeRear: 'bremsehinten bremscodehinten', notes: 'bemerkungfahrzeug fahrzeugbemerkung fahrzeugnotiz',
  };
  const WORDS = new Map();
  for (const [field, words] of Object.entries(HEADS)) for (const w of words.split(' ')) if (!WORDS.has(plain(w))) WORDS.set(plain(w), field);
  const NONE = new Set(['nr', 'id', 'lfdnr', 'lfd', 'pos', 'position', 'bemerkung', 'bemerkungen', 'notiz', 'notizen', 'angelegt', 'angelegtam', 'erstelltam', 'geandertam', 'fax', 'telefax', 'geburtsdatum']);
  const who = (f) => ['first', 'last', 'name', 'company'].some((k) => f.includes(k)), what = (f) => f.includes('plate') || f.includes('vin');
  // Without any service, when the headings are plain. sure: every column is known.
  function columns(rows) {
    for (let head = 0; head < Math.min(rows.length, 8); head++) {
      const fields = [], left = [], seen = new Set();
      rows[head].forEach((cell, column) => {
        const key = plain(cell), field = WORDS.get(key);
        if (field && !seen.has(field)) {
          seen.add(field);
          fields.push({ column, field });
        } else if (key && !NONE.has(key) && !SPARE.has(key)) left.push(cell);
      });
      const names = fields.map((f) => f.field);
      if (fields.length >= 2 && (who(names) || what(names))) return { head, fields, left, sure: !left.length };
    }
    return null;
  }
  // What the service says about a table and what the headings say themselves: a plain heading counts (the service named
  // one column differently on every reading), the service decides the others. No field and no column twice.
  const agree = (told, own) => {
    if (!own || own.type !== (told.type || 'customers') || own.head !== told.head) return told;
    const fields = [...own.fields];
    for (const f of told.fields) if (!fields.some((x) => x.column === f.column || x.field === f.field)) fields.push(f);
    return { ...told, fields };
  };
  // Headings without a field in the program: they are told, not left out in silence.
  const spare = (rows, map) => (map.head < 0 ? [] : (rows[map.head] || []).filter((cell, i) => plain(cell) && !map.fields.some((f) => f.column === i) && !/^(?:nr|id|lfdnr|lfd|pos|position|zeile)$/.test(plain(cell))));
  const take = (rows, map) =>
    rows.slice(map.head + 1).map((r) => Object.fromEntries(map.fields.map(({ column, field }) => [field, s(r[column])]).filter(([, v]) => v && !/^(?:-+|n\/?a|null|undefined)$/i.test(v)))).filter((r) => Object.keys(r).length && !(Object.keys(r).length < 5 && Object.values(r).some((v) => SUM.test(v))));
  // The line under a table that adds it up is no entry.
  const SUM = /^(?:zwischen|gesamt|end)?summe:?$|^(?:insgesamt|gesamt|total|übertrag):?$/i;
  // What the server sees of a table: all of a small one, the beginning of a large one.
  function sample(sheets, max = 24000) {
    const small = sheets.reduce((n, x) => n + x.rows.length, 0) <= 40, out = [];
    sheets.slice(0, 12).forEach((x, i) => {
      out.push('SHEET ' + i + ': ' + x.name + ' (' + x.rows.length + ' rows)');
      x.rows.slice(0, small ? 40 : 12).forEach((r, n) => out.push(n + ': ' + r.slice(0, 60).map((c) => c.slice(0, small ? 200 : 60)).join(' | ')));
    });
    return out.join('\n').slice(0, max);
  }
  // A long list goes in parts, cut between lines, two lines twice so that no entry is torn. Anything else goes whole.
  const isList = (t) => new Set(t.match(/\b[A-HJ-NPR-Z0-9]{17}\b/g) || []).size > 2 || new Set(t.match(/\b[A-ZÄÖÜ]{1,3}[ -][A-Z]{1,2} ?\d{1,4}[EH]?\b/g) || []).size > 3 || new Set(t.match(/(?:\+49|\b0)[\d /-]{7,}/g) || []).size > 4;
  function parts(text) {
    if (!isList(text) || text.length < 7000) return [text.slice(0, 24000)];
    const out = [], lines = text.split('\n');
    for (let i = 0, from = 0, size = 0; i < lines.length; i++) {
      size += lines[i].length + 1;
      if (size > 6500 || i === lines.length - 1) {
        out.push(lines.slice(Math.max(0, from - 2), i + 1).join('\n').slice(0, 24000));
        from = i + 1;
        size = 0;
      }
    }
    return out;
  }

  // ---- everything else a workshop keeps (owner 25.12.2026 21:31 and 26.12.2026 00:15): staff and pay, expenses, invoices of
  // suppliers, stock, appointments, repair orders. Each kind of table is known by its headings. ----
  const KINDS = {
    employees: { need: (f) => f.includes('name') || f.includes('last'), any: ['salary', 'hourly', 'job', 'hireDate'], heads: {
      empNo: 'personalnummer personalnr persnr pnr mitarbeiternummer mitarbeiternr', name: 'name mitarbeiter mitarbeiterin mitarbeitername', first: 'vorname', last: 'nachname', job: 'tatigkeit position beruf funktion stelle', phone: 'telefon mobil handy tel', email: 'email mail',
      hireDate: 'eintritt eintrittsdatum eingestelltam eingestellt beginn', salary: 'monatsgehalt gehalt bruttogehalt monatsgehaltbrutto monatslohn lohn bruttolohn', hourly: 'stundenlohn stdlohn stundensatz', weekHours: 'wochenstunden stundenprowoche stdwoche stundenwoche', active: 'aktiv' } },
    purchases: { need: (f) => f.includes('supplier') && f.includes('invoiceNo'), any: ['gross', 'net'], heads: {
      supplier: 'lieferant lieferantenname kreditor', invoiceNo: 'rechnungsnummer rechnungsnr renr belegnummer', date: 'rechnungsdatum datum belegdatum', net: 'netto nettobetrag betragnetto', tax: 'ust mwst steuer ustbetrag', gross: 'brutto bruttobetrag betragbrutto betrag gesamt summe',
      rate: 'mwstsatz ustsatz steuersatz', status: 'status bezahlt zahlungsstatus', items: 'positionen artikel beschreibung bemerkung notiz text' } },
    expenses: { need: (f) => f.includes('date') && (f.includes('note') || f.includes('payee') || f.includes('category')), any: ['gross', 'net'], heads: {
      date: 'datum belegdatum buchungsdatum', payee: 'empfanger zahlungsempfanger lieferant an firma', receiptNo: 'belegnummer belegnr beleg rechnungsnummer', note: 'beschreibung text verwendungszweck buchungstext bezeichnung', category: 'kategorie kostenart konto',
      gross: 'betragbrutto brutto bruttobetrag betrag summe gesamt', net: 'netto nettobetrag betragnetto', tax: 'ust mwst steuer ustbetrag', rate: 'ustsatz mwstsatz steuersatz', method: 'zahlungsart zahlart bezahltmit' } },
    stock: { need: (f) => f.includes('name') && f.includes('qty'), any: ['sku', 'buy', 'sell', 'minQty'], heads: {
      sku: 'artikelnummer artnr artikelnr sku teilenummer teilenr', name: 'bezeichnung artikelbezeichnung artikel artikelname name beschreibung', qty: 'bestand lagerbestand menge stuck anzahl', minQty: 'mindestbestand minbestand meldebestand', buy: 'einkaufspreis ek eknetto einkaufspreisnetto ekpreis einkauf', sell: 'verkaufspreis vk vknetto verkaufspreisnetto vkpreis verkauf preis',
      maker: 'hersteller marke fabrikat', ean: 'ean gtin barcode strichcode', hall: 'lager halle lagerhalle', loc: 'lagerplatz lagerort regal fach platz' } },
    tyres: { need: (f) => f.includes('size') && (f.includes('shelf') || f.includes('hall') || f.includes('season')), any: ['depth', 'depthVL', 'season', 'shelf', 'hall'], heads: {
      plate: 'kennzeichen', custNo: 'kundennummer kundennr kdnr', customer: 'kunde kundenname name', season: 'reifenart saison art typ', brand: 'marke reifenmarke hersteller fabrikat', profile: 'profilname reifenmodell modell', size: 'reifengrosse grosse dimension reifendimension', depth: 'profiltiefe profil profilmm restprofil', depthVL: 'vl profilvl vornelinks', depthVR: 'vr profilvr vornerechts', depthHL: 'hl profilhl hintenlinks', depthHR: 'hr profilhr hintenrechts',
      dot: 'dot dotnummer herstellungsjahr baujahr', rim: 'felge felgen felgenart', hall: 'lager halle lagerhalle', shelf: 'regal regalnr fach platz lagerplatz', date: 'datum eingelagertam einlagerungsdatum einlagerung seit', note: 'bemerkung notiz zustand' } },
    appointments: { need: (f) => f.includes('date') && f.includes('time') && f.includes('plate'), any: ['date'], heads: {
      date: 'datum tag termin', time: 'uhrzeit zeit beginn', plate: 'kennzeichen fahrzeug', tech: 'mechaniker techniker mitarbeiter monteur zustandig', reason: 'grund was anlass bemerkung arbeit notiz beschreibung' } },
    repairs: { need: (f) => f.includes('plate') && !f.includes('time'), any: ['complaint', 'work'], heads: {
      plate: 'kennzeichen', km: 'kmstand km kilometerstand', complaint: 'beschwerde beschwerdedeskunden beanstandung kundenangabe fehler problem', work: 'geplantearbeit arbeit arbeiten durchgefuhrtearbeiten auftrag tatigkeit beschreibung', status: 'status auftragsstatus', date: 'datum auftragsdatum annahme annahmedatum', orderNo: 'auftragsnummer auftragsnr auftragnr', tech: 'mechaniker techniker monteur bearbeiter', hours: 'stunden arbeitsstunden arbeitszeit std awstd' } },
    invoices: { need: (f) => f.includes('invNo') && f.includes('date') && (f.includes('custNo') || f.includes('plate') || f.includes('customer')), any: ['gross', 'net', 'lines'], heads: {
      invNo: 'rechnungsnummer rechnungsnr renr rgnr belegnummer', date: 'rechnungsdatum datum belegdatum', custNo: 'kundennummer kundennr kdnr debitor debitornr', customer: 'kunde kundenname name rechnungsempfanger', plate: 'kennzeichen', gross: 'brutto bruttobetrag gesamt gesamtbetrag endbetrag summe betrag', net: 'netto nettobetrag nettosumme',
      tax: 'mwst ust steuer mwstbetrag ustbetrag mwsteur usteur', rate: 'mwstsatz ustsatz steuersatz', status: 'status zahlungsstatus bezahlt', km: 'kmstand km kilometerstand', note: 'bemerkung notiz', lines: 'positionen leistungen leistung artikel text beschreibung' } },
  };
  // Common headings for which the program has no field: known, so no service has to look at them. They are told (spare).
  const SPARE = new Set('matchcode suchbegriff sachbearbeiter dauer erstelltvon mandant filiale'.split(' '));
  const DICT = Object.fromEntries(Object.entries(KINDS).map(([type, k]) => {
    const words = new Map();
    for (const [field, list] of Object.entries(k.heads)) for (const w of list.split(' ')) if (!words.has(w)) words.set(w, field);
    return [type, words];
  }));
  // "USt %" and "USt" are two columns: a rate is marked.
  const headKey = (cell) => plain(cell) + (/%|satz/i.test(cell) && !/satz/i.test(plain(cell)) ? 'satz' : '');
  // Which kind of table this is and which column is what. Without any service when the headings are plain.
  function tableOf(rows) {
    let best = null;
    const people = columns(rows);
    if (people) best = { type: 'customers', ...people };
    for (let head = 0; head < Math.min(rows.length, 8); head++) {
      for (const [type, k] of Object.entries(KINDS)) {
        const fields = [], left = [], seen = new Set();
        rows[head].forEach((cell, column) => {
          const key = headKey(cell), field = DICT[type].get(key);
          if (field && !seen.has(field)) {
            seen.add(field);
            fields.push({ column, field });
          } else if (key && !NONE.has(key) && !SPARE.has(key) && !(type === 'stock' && key === 'lieferant')) left.push(cell);
        });
        const names = fields.map((f) => f.field);
        if (fields.length < 3 || !k.need(names) || !k.any.some((a) => names.includes(a))) continue;
        if (!best || fields.length - left.length > best.fields.length - best.left.length) best = { type, head, fields, left, sure: !left.length };
      }
    }
    return best;
  }
  const amount = (v) => {
    // 45,00- and (45,00) are how accounting programs write a minus.
    const minus = /^\s*\(.*\d.*\)\s*$|\d\s*-\s*(?:€|eur)?\s*$|^\s*[-−–]/i.test(String(v ?? ''));
    let t = s(v).replace(/[^0-9.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
    if (!t) return null;
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = t.replace(',', '.');
    else if (/^\d{1,3}(?:\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const n = Number(t) * (minus ? -1 : 1);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  };
  const MONTHS = [/^jan/, /^feb/, /^m(?:a|ae)r/, /^apr/, /^ma[iy]/, /^jun/, /^jul/, /^aug/, /^sep/, /^o[kc]t/, /^nov/, /^de[zc]/];
  const iso = (v) => {
    const t = s(v).replace(/^(?:mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun)\p{L}*\.?,?\s+/iu, ''), a = t.match(/^(\d{4})-(\d{2})-(\d{2})/), b = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
    const c = t.match(/^(\d{1,2})\.?\s*(\p{L}{3,9})\.?\s*(\d{4})/u), e = t.match(/^(20\d{2})(\d{2})(\d{2})$/), month = c && MONTHS.findIndex((m) => m.test(plain(c[2]))) + 1;
    const out = a ? a[0] : b ? (b[3].length === 2 ? '20' + b[3] : b[3]) + '-' + b[2].padStart(2, '0') + '-' + b[1].padStart(2, '0') : month ? c[3] + '-' + String(month).padStart(2, '0') + '-' + c[1].padStart(2, '0') : e ? e.slice(1).join('-') : /^[2-6]\d{4}$/.test(t) ? day(+t).split('.').reverse().join('-') : '';
    // The 31st of February is a typing error: such a line is shown to the user, the server would refuse it.
    const d = new Date(out + 'T00:00:00Z');
    return out && !Number.isNaN(+d) && d.toISOString().slice(0, 10) === out && +out.slice(0, 4) > 1900 ? out : '';
  };
  const yes = (v) => !/^(?:nein|no|false|0|offen|inaktiv|ausgeschieden|unbezahlt|open)$/i.test(s(v));
  const CATS = [[/miete|pacht/i, 'Miete / Pacht'], [/strom|wasser|heiz|energie|gas/i, 'Strom, Wasser, Heizung'], [/versicher/i, 'Versicherungen'], [/werkzeug|gerat|gerät/i, 'Werkzeug & Geräte'], [/werkstattbedarf|verbrauch|reinigung/i, 'Werkstattbedarf'],
    [/fahrzeug|kfz|tank|kraftstoff/i, 'Fahrzeugkosten'], [/telefon|internet|mobilfunk/i, 'Telefon / Internet'], [/buro|büro|software|lizenz/i, 'Büro & Software'], [/werbung|marketing/i, 'Werbung'], [/gebuhr|gebühr|beitrag|prufung|prüfung/i, 'Gebühren & Beiträge'],
    [/steuerberat/i, 'Steuerberatung'], [/bewirtung/i, 'Bewirtung'], [/entsorg/i, 'Entsorgung'], [/lohn|löhne|gehalt|fremdleistung/i, 'Löhne / Fremdleistung']];
  const STATUS = [[/diagnos/i, 'diag'], [/wart|teile/i, 'wait_parts'], [/arbeit|working/i, 'working'], [/fertig|ready|abhol/i, 'ready'], [/ausgeliefert|abgeholt|delivered/i, 'delivered']];
  const cents = (n) => Math.round(Number(n || 0) * 100);
  // Lines of an old invoice: a list from another program (JSON) or written text.
  function positions(v) {
    let list = null;
    if (/^\s*\[/.test(String(v || ''))) {
      try {
        list = JSON.parse(v);
      } catch { /* written text */ }
    }
    if (!Array.isArray(list)) return s(v) ? s(v).split(/\s*(?:\||;)\s*/).filter(Boolean).slice(0, 200).map((text) => ({ text: text.slice(0, 300) })) : [];
    return list.slice(0, 200).map((x) => {
      if (!x || typeof x !== 'object') return { text: s(x).slice(0, 300) };
      const get = (re) => Object.entries(x).find(([k, y]) => re.test(plain(k)) && typeof y !== 'object')?.[1], qty = amount(get(/^(?:menge|anzahl|qty|quantity|stuck|stk)$/)), price = amount(get(/preis|price|netto|betrag|amount|summe/));
      return { text: s([get(/^(?:artikelnummer|artikelnr|artnr|sku|teilenummer|teilenr)$/), get(/^(?:text|bezeichnung|beschreibung|name|artikel|position|leistung|description)$/)].filter(Boolean).join(' ')).slice(0, 300), ...(qty !== null ? { qty } : {}), ...(price !== null ? { price } : {}) };
    }).filter((x) => x.text || x.price !== undefined);
  }
  // Flat rows of one kind -> records of the program. have: what is there already (nothing twice). cars: vehicles by plate,
  // the new ones of the same import included. people: { customers, numbers } for old invoices, numbers as plan() gives them.
  // Nothing is written here. out.skip: already there, out.bad: not usable (why: the first of them in words), out.lost: no
  // vehicle with this plate, out.differ: the same number with another amount, only the first was taken.
  // Everything is looked up by key: a workshop brings thousands of rows (owner 26.12.2026).
  function book(type, rows, have, cars, make, today, people) {
    const out = { add: [], skip: 0, bad: 0, lost: [], why: [], differ: [] }, key = (...p) => p.map(plain).join('|'), added = new Map();
    const byPlate = new Map(), known = new Set();
    for (const v of cars) if (tight(v.plate) && !byPlate.has(tight(v.plate))) byPlate.set(tight(v.plate), v);
    const car = (plate) => tight(plate) && byPlate.get(tight(plate));
    const bad = (r, ...values) => {
      out.bad++;
      if (out.why.length < 5) out.why.push([...new Set(values.concat(Object.values(r)).map(s))].filter(Boolean).slice(0, 3).join(' · ').slice(0, 90));
    };
    const once = (k, ...others) => {
      if ([k, ...others].some((x) => known.has(x) || added.has(x))) return !++out.skip;
      return true;
    };
    const put = (row, ...keys) => {
      out.add.push(row);
      for (const k of keys) added.set(k, row);
    };
    // One paper on several lines of the list (a line for every article): the words are put together, the sum counts once.
    const again = (k, total, more, no) => {
      const first = added.get(k);
      if (!first) return false;
      if (total === null || cents(first.total_amount ?? first.gross) === cents(total)) more?.(first);
      else out.differ.push(no);
      out.skip++;
      return true;
    };
    const day10 = (x) => s(x).slice(0, 10), bare = (x) => s(x).replace(/ \(bar bezahlt\)$/, '');
    const KEYS = {
      employees: (e) => [key(e.name)],
      expenses: (e) => ['n' + key(day10(e.date), cents(e.total_amount ?? e.amount), bare(e.note)), ...(s(e.receipt_number) ? ['b' + key(day10(e.date), cents(e.total_amount ?? e.amount), e.receipt_number)] : [])],
      purchases: (p) => [...(s(p.invoice_number) ? ['b' + key(p.supplier, p.invoice_number)] : []), 'n' + key(p.supplier, cents(p.total_amount), day10(p.date))],
      stock: (i) => [...(s(i.sku) ? ['b' + key(i.sku)] : []), 'n' + key(i.name)],
      appointments: (a) => [key(a.date, a.time, a.vehicleId)],
      repairs: (x) => [...(x.status !== 'delivered' ? ['o' + key(x.vehicleId, x.complaint)] : []), 'd' + key(x.vehicleId, x.complaint, day10(x.date))],
      invoices: (x) => [key(x.number, x.date)],
      tyres: (x) => (x.type === 'lager' ? [] : [key(tight(x.plate) || x.customerName, x.season, x.size || x.wheels?.[0]?.size, x.warehouse, x.shelf)]),
    };
    const whose = new Map();
    for (const x of have) for (const k of KEYS[type](x)) {
      known.add(k);
      if (!whose.has(k)) whose.set(k, x);
    }
    const byNo = new Map(), byName = new Map();
    if (type === 'invoices' || type === 'tyres') {
      for (const c of people?.customers || []) {
        if (s(c.kdNr)) byNo.set(s(c.kdNr), c);
        for (const n of new Set([c.name, c.companyName, c.contact].map(plain))) if (n) byName.set(n, byName.has(n) && byName.get(n) !== c ? null : c); // two of one name: none is guessed
      }
      for (const [no, at] of people?.numbers || []) byNo.set(no, at.c);
    }
    // Two customers of one name: the car that is named with it says which one is meant.
    const byId = new Map((people?.customers || []).map((c) => [c.id, c])), holder = (v, name) => { const c = v && byId.get(v.customerId); return c && (!name || [c.name, c.companyName, c.contact].some((n) => plain(n) === plain(name))) ? c : null; };
    for (const r of rows) {
      if (type === 'employees') {
        const name = caps(s([r.first, r.last].filter(Boolean).join(' ') || r.name));
        if (!name) bad(r);
        else if (once(key(name))) {
          put({ name, job: s(r.job), phone: s(r.phone), email: EMAIL.test(s(r.email)) ? s(r.email) : '', salary: amount(r.salary), hourly_rate: amount(r.hourly), hire_date: iso(r.hireDate) || null, active: r.active === undefined || yes(r.active),
            note: [r.empNo && 'Personalnummer ' + s(r.empNo), r.weekHours && 'Wochenstunden ' + s(r.weekHours)].filter(Boolean).join(', ') }, key(name));
        }
      } else if (type === 'expenses') {
        const date = iso(r.date), rate = r.rate !== undefined && amount(r.rate) !== null ? percent(r.rate) : null;
        let total = amount(r.gross), net = amount(r.net), tax = amount(r.tax);
        if (total === null && net !== null) total = Math.round((net + (tax ?? (rate !== null ? net * rate / 100 : 0))) * 100) / 100;
        const note = s(r.note) || s(r.payee);
        if (!date || !(total > 0) || !note) {
          bad(r, r.date, note);
          continue;
        }
        if (net === null) net = tax !== null ? Math.round((total - tax) * 100) / 100 : rate !== null ? Math.round(total / (1 + rate / 100) * 100) / 100 : total;
        tax = Math.round((total - net) * 100) / 100;
        const cash = /^bar|cash|نقد/i.test(s(r.method)), no = s(r.receiptNo), k = no ? 'b' + key(date, cents(total), no) : 'n' + key(date, cents(total), note);
        if (once(k)) {
          // Cash paid long ago is not booked into the signed cash book of today: the way of payment stays open and is named.
          put(make('x', { date, note: note + (cash ? ' (bar bezahlt)' : ''), category: (CATS.find(([re]) => re.test(s(r.category))) || (s(r.category) ? [0, s(r.category)] : CATS.find(([re]) => re.test(note)) || [0, 'Sonstiges']))[1], supplier_name: s(r.payee), receipt_number: no,
            taxRate: [0, 7, 19].find((x) => Math.abs(net * x / 100 - tax) < 0.02) ?? (rate ?? 19), amount: total, total_amount: total, net_amount: net, tax_amount: tax, payment_method: cash ? '' : /kart|card/i.test(s(r.method)) ? 'card' : 'bank', imported: true }), k);
        }
      } else if (type === 'purchases') {
        const supplier = s(r.supplier), no = s(r.invoiceNo), date = iso(r.date), rate = r.rate !== undefined && amount(r.rate) !== null ? percent(r.rate) : null;
        let total = amount(r.gross), net = amount(r.net), tax = amount(r.tax);
        if (total === null && net !== null) total = Math.round((net + (tax ?? (rate !== null ? net * rate / 100 : 0))) * 100) / 100;
        // A credit note of a supplier has a minus: it counts like the ones that the program books itself.
        if (!supplier || !total || r.date !== undefined && !date) {
          bad(r, supplier, no);
          continue;
        }
        if (net === null) net = tax !== null ? Math.round((total - tax) * 100) / 100 : rate !== null ? Math.round(total / (1 + rate / 100) * 100) / 100 : total;
        tax = Math.round((total - net) * 100) / 100;
        const items = positions(r.items).map((x) => (x.qty !== undefined ? x.qty + ' × ' : '') + x.text).join(', ').slice(0, 2000), k = no ? 'b' + key(supplier, no) : 'n' + key(supplier, cents(total), date);
        if (no && again(k, total, (first) => { if (items && !first.notes.includes(items)) first.notes = s(first.notes + (first.notes ? ', ' : '') + items).slice(0, 2000); }, no)) continue;
        if (once(k)) put(make('p', { supplier, invoice_number: no, date: date || today, total_amount: total, subtotal: net, tax_amount: tax, taxRate: [0, 7, 19].find((x) => Math.abs(net * x / 100 - tax) < 0.02), payment_status: total < 0 || PAID.test(s(r.status)) ? 'paid' : 'pending', notes: items, receipt_url: '', imported: true }), k);
      } else if (type === 'stock') {
        const name = s(r.name), sku = s(r.sku), qty = amount(r.qty), k = sku ? 'b' + key(sku) : 'n' + key(name), more = Object.fromEntries([['maker', s(r.maker)], ['ean', s(r.ean).replace(/\s/g, '')], ['loc', [s(r.hall), s(r.loc)].filter(Boolean).join(' / ')]].filter(([, v]) => v));
        if (!name || qty === null || qty < 0) bad(r, sku, name);
        else if (added.has(k)) {
          // The same article on two shelves of one list: the pieces are added, unlike an article that is there already.
          const first = added.get(k);
          first.qty = Math.round((first.qty + qty) * 100) / 100;
          if (more.loc && !s(first.loc).split(', ').includes(more.loc)) first.loc = [first.loc, more.loc].filter(Boolean).join(', ');
          for (const f of ['maker', 'ean']) if (!first[f] && more[f]) first[f] = more[f];
          out.merged = (out.merged || 0) + 1;
        } else if (known.has(k)) {
          // Already here: the stock on the shelf counts, but a place, maker or barcode that is still empty is filled.
          out.skip++;
          const at = whose.get(k), put = Object.fromEntries(Object.entries(more).filter(([f]) => !s(at[f])));
          if (Object.keys(put).length) {
            const was = (out.fill ||= new Map()).get(at) || {};
            out.fill.set(at, { ...put, ...was, ...(put.loc && was.loc && !was.loc.split(', ').includes(put.loc) ? { loc: was.loc + ', ' + put.loc } : {}) });
          }
        } else if (once(k)) put(make('i', { sku, name, qty, ...(amount(r.minQty) !== null ? { minQty: Math.max(0, amount(r.minQty)) } : {}), buy: amount(r.buy) || 0, sell: amount(r.sell) || 0, ...more }), k); // an article that is there keeps its stock
      } else if (type === 'appointments') {
        const v = car(r.plate), date = iso(r.date), time = (s(r.time).match(/^(\d{1,2})[:.](\d{2})/) || []).slice(1).map((x) => x.padStart(2, '0')).join(':');
        if (!date || !time || time > '23:59') bad(r, r.date, r.time);
        else if (!v) out.lost.push(s(r.plate));
        else if (once(key(date, time, v.id))) put(make('ap', { vehicleId: v.id, customerId: v.customerId || '', date, time, tech: s(r.tech), note: s(r.reason), status: 'confirmed' }), key(date, time, v.id));
      } else if (type === 'repairs') {
        const v = car(r.plate), complaint = s(r.complaint), work = s(r.work), date = iso(r.date), said = complaint || work;
        if (!said || r.date !== undefined && !date) bad(r, r.plate, said);
        else if (!v) out.lost.push(s(r.plate));
        else {
          const status = (STATUS.find(([re]) => re.test(s(r.status))) || [0, 'intake'])[1], k = date ? 'd' + key(v.id, said, date) : 'o' + key(v.id, said), hours = amount(r.hours);
          if (once(k)) put(make('r', { vehicleId: v.id, complaint: said, description: [work, r.orderNo && 'Alte Auftragsnr. ' + s(r.orderNo)].filter(Boolean).join(' · '), jobs: [], parts: [], tech: s(r.tech), hours: hours > 0 ? hours : 1, status, ...(status === 'delivered' ? { noInvoiceReason: 'earlier' } : {}), km: number(r.km), fuel: 'half', photos: [], date: date || today }), k);
        }
      } else if (type === 'tyres') {
        // A set that lies in the workshop. The car and the customer are linked when they are known, else their names stay.
        const v = car(r.plate), named = turned(s(r.customer)), numbered = byNo.get(s(r.custNo)), size = s(r.size).toUpperCase(), kind = plain(r.season);
        const c = (numbered && akin([numbered.name, numbered.contact].join(' '), named) && numbered) || holder(v, named) || (named && byName.get(plain(named))) || null;
        const season = /winter|^w$|شتو/.test(kind) ? 'w' : /ganz|allwetter|all|^g$|^a$|كل/.test(kind) ? 'a' : /sommer|summer|^s$|صيف/.test(kind) ? 's' : '', plate = s(r.plate).toUpperCase(), customerName = c?.companyName || c?.name || named;
        // One cell may hold all four depths: "6/6/5,5/5".
        const list = s(r.depth).split(/\s*[/|;]\s*/).map(amount), depths = ['VL', 'VR', 'HL', 'HR'].map((p, i) => (r['depth' + p] !== undefined ? amount(r['depth' + p]) : list.length === 4 ? list[i] : amount(r.depth)));
        if (!size || !plate && !customerName || r.date !== undefined && !iso(r.date)) {
          bad(r, plate, customerName);
          continue;
        }
        const k = key(tight(plate) || customerName, season || 'w', size, r.hall, r.shelf);
        if (!once(k)) continue;
        put(make('ty', { type: 'set', number: '', status: 'in', vehicleId: v?.id || '', customerId: c?.id || '', customerName, plate: v?.plate || plate, season: season || 'w', rim: /alu/i.test(s(r.rim)) ? 'alu' : /stahl/i.test(s(r.rim)) ? 'stahl' : /ohne|nein/i.test(s(r.rim)) ? 'ohne' : '', brand: s(r.brand), profile: s(r.profile), size, dot: s(r.dot),
          wheels: ['VL', 'VR', 'HL', 'HR'].map((pos, i) => ({ pos, ...(depths[i] !== null && depths[i] >= 0 && depths[i] < 30 ? { depth: depths[i] } : {}) })), warehouse: s(r.hall), shelf: s(r.shelf), date: iso(r.date) || today, note: s(r.note).slice(0, 500), imported: true }), k);
      } else if (type === 'invoices') {
        const no = s(r.invNo), date = iso(r.date), rate = r.rate !== undefined && amount(r.rate) !== null ? percent(r.rate) : null, lines = positions(r.lines);
        let gross = amount(r.gross), net = amount(r.net), tax = amount(r.tax);
        if (gross === null && net !== null) gross = Math.round((net + (tax ?? (rate !== null ? net * rate / 100 : 0))) * 100) / 100;
        const k = key(no, date);
        if (no && date && again(k, gross, (first) => first.lines.push(...lines.filter((l) => !first.lines.some((x) => stableLine(x) === stableLine(l))).slice(0, 200 - first.lines.length)), no)) continue;
        if (!no || !date || gross === null) {
          bad(r, no, r.date);
          continue;
        }
        if (!once(k)) continue;
        if (net === null) net = tax !== null ? Math.round((gross - tax) * 100) / 100 : rate !== null ? Math.round(gross / (1 + rate / 100) * 100) / 100 : null;
        const v = car(r.plate), named = turned(s(r.customer)), numbered = byNo.get(s(r.custNo)), c = (numbered && akin([numbered.name, numbered.contact].join(' '), named) && numbered) || holder(v, named) || (named && byName.get(plain(named))) || null, state = s(r.status);
        // As the earlier program had it, with its own number. Never a number, claim or booking of this program.
        put(make('oi', { id: 'oi_' + plain(no).slice(0, 80) + '_' + date, number: no, date, customerId: c?.id || '', customerName: named || c?.companyName || c?.name || '', custNo: s(r.custNo), vehicleId: v?.id || '', plate: s(r.plate).toUpperCase(), net, tax: net === null ? null : Math.round((gross - net) * 100) / 100, gross,
          status: /stor|cancel|gutschr/i.test(state) ? 'storno' : PAID.test(state) ? 'paid' : /offen|unbezahlt|nicht bezahlt|open|unpaid|mahn|teil|nein|no/i.test(state) ? 'open' : '', statusText: state, km: number(r.km), note: s(r.note).slice(0, 1000), lines }), k);
      }
    }
    return out;
  }
  const PAID = /^(?:bezahlt|beglichen|paid|ja|yes|bezahlt am .*|مدفوع.*)$/i, stableLine = (x) => plain(x.text) + '|' + (x.qty ?? '') + '|' + (x.price ?? '');
  const percent = (v) => { const n = amount(v); return n > 0 && n < 1 ? Math.round(n * 100) : n; }; // Excel stores 19 % as 0.19
  // ---- from read values to records of the program ----
  const VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
  const number = (v) => {
    const t = s(v).match(/\d[\d.,\s]*/)?.[0].replace(/\s/g, '') || '';
    return t && String(Math.round(+t.replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.')) || '');
  };
  const date = (v, month) => {
    const iso = s(v).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/), d = iso ? [iso[3], iso[2], iso[1]].filter(Boolean).join('.') : +v > 20000 && +v < 60000 ? day(+v) : s(v).split(' ')[0].replace(/[/-]/g, '.');
    const p = d.split('.');
    return month && p.length === 3 ? p[1].padStart(2, '0') + '.' + p[2] : p.map((x, i) => (i < p.length - 1 ? x.padStart(2, '0') : x)).join('.');
  };
  const caps = (v) => (v === v.toUpperCase() && /[A-ZÄÖÜ]{4}/.test(v) ? v.toLowerCase().replace(/(^|[\s\-/(.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : v);
  // Flat values (column names of supabase/functions/maxi-voice/datei.mjs) -> fields of a vehicle.
  function vehicle(f) {
    const vin = tight(f.vin), kw = number(f.kw) || (number(f.hp) && String(Math.round(+number(f.hp) * 0.73549875))), hsn = tight(f.hsn).slice(0, 4), tsn = tight(f.tsn).slice(0, 3);
    const out = {
      plate: s(f.plate).toUpperCase(), vin: vin.length >= 5 ? vin : '', make: s(f.make), model: s(f.model), year: s(f.year).match(/\b(?:19|20)\d{2}\b/)?.[0] || s(f.firstReg || f.productionDate).match(/\b(?:19|20)\d{2}\b/)?.[0] || '',
      firstRegistration: f.firstReg ? date(f.firstReg) : '', hsn, tsn, engine: s(f.engine), engine_power_kw: kw, engine_displacement_cm3: /^\d[.,]\d$/.test(s(f.ccm).split(' ')[0]) ? String(Math.round(+s(f.ccm).split(' ')[0].replace(',', '.') * 1000)) : number(f.ccm), fuel_type: s(f.fuel), km: number(f.km), nextHu: f.hu ? date(f.hu, true) : '',
      paint: s(f.paint), gearboxCode: s(f.gearbox).toUpperCase(), brakeCodeFront: s(f.brakeFront).toUpperCase(), brakeCodeRear: s(f.brakeRear).toUpperCase(), seats: number(f.seats), maxWeight: number(f.maxWeight), unladenWeight: number(f.unladenWeight),
      vehicleClass: s(f.vehicleClass), emissionClass: s(f.emissionClass), emissionCode: s(f.emissionCode), ratedRpm: number(f.ratedRpm), tireAxle1: s(f.tireAxle1), tireAxle2: s(f.tireAxle2), nextServiceKm: number(f.nextServiceKm), specialNotes: s(f.notes),
    };
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
  }
  // "-Code …" is what version 1.81 read from a page it did not know: not a value.
  const blank = (v) => v === undefined || v === null || !s(v) || v === 0 || s(v) === '0' || /^-Code\b/.test(s(v));
  const word = (v) => plain(v).replace(/^volkswagen/, 'vw');
  // Only empty fields are filled. What disagrees is told, not changed. The plate and the VIN are never exchanged.
  function fill(v, info) {
    const put = {}, differs = [];
    for (const [k, value] of Object.entries(info)) {
      if (blank(v[k])) put[k] = value;
      else if (tight(v[k]) !== tight(value) && !(/^(?:model|make|paint|fuel_type)$/.test(k) && (word(v[k]).includes(word(value)) || word(value).includes(word(v[k])))) && k !== 'year' && k !== 'km') differs.push([k, s(v[k]), value]);
    }
    if ((put.hsn || put.tsn) && blank(v.kba)) put.kba = [v.hsn || put.hsn, v.tsn || put.tsn].filter(Boolean).join(' ');
    return { put, differs };
  }
  // The vehicle of a data sheet: by VIN; by plate only when the program has no other VIN for it.
  function find(info, vehicles, message) {
    if (info.vin) {
      const same = vehicles.filter((v) => tight(v.vin) === info.vin);
      if (same.length) return same;
    }
    const said = ' ' + tight(message) + ' ', named = vehicles.filter((v) => tight(v.plate).length > 3 && (tight(v.plate) === tight(info.plate) || said.includes(tight(v.plate))));
    return named.filter((v) => !info.vin || blank(v.vin));
  }
  const FIRM = /\b(?:gmbh|ug|ag|kg|ohg|e\.?k\.?|gbr|mbh|ltd|e\.?v\.?)(?![\p{L}])/iu, EMAIL = /^\S+@\S+\.\S+$/, LAND = { d: 'DE', deutschland: 'DE', germany: 'DE', osterreich: 'AT', austria: 'AT', schweiz: 'CH', polen: 'PL', niederlande: 'NL', danemark: 'DK', frankreich: 'FR', belgien: 'BE' };
  // "Müller, Hans" is Hans Müller.
  const turned = (v) => { const m = s(v).match(/^(\p{L}[\p{L}' -]*), (\p{L}[\p{L}'. -]*)$/u); return m && !FIRM.test(v) ? m[2] + ' ' + m[1] : v; };
  function person(row) {
    const f = { ...row };
    // One column for "name or company": whatever it was taken for, beside a first name it holds the last name (test of
    // 26.12.2026: 549 customers came with their first name only).
    if (s(f.first) && !s(f.last)) {
      const n = s(f.name), c = s(f.company);
      if (n && !FIRM.test(n)) f.last = plain(n).includes(plain(f.first)) ? (delete f.first, n) : n;
      else if (n && !c) f.company = n;
      else if (!n && c && !FIRM.test(c)) [f.last, f.company] = [c, ''];
    }
    const human = caps(s([f.first, f.last].map((x) => caps(s(x))).filter(Boolean).join(' ') || turned(f.name))), firm = s(f.company), call = plain(f.salutation);
    const firmOnly = !firm && FIRM.test(human), company = firm || (firmOnly || call === 'firma' ? human : '');
    const address = s(f.address) || [s(f.street), [s(f.zip), s(f.city)].filter(Boolean).join(' ')].filter(Boolean).join(', '), land = s(f.country);
    return {
      type: company ? 'company' : 'person', salutation: /^herrn?$|^mr$/.test(call) ? 'herr' : /^frau$|^mrs$|^ms$/.test(call) ? 'frau' : '', name: company || human, contact: company === human ? '' : human, companyName: company,
      phone: [...new Set([f.phone, f.mobile].map(s).filter((x) => digits(x).length > 4))].join(' / '), email: EMAIL.test(s(f.email)) ? s(f.email) : '', address,
      taxId: s(f.taxId), country: /^[a-z]{2}$/i.test(land) ? land.toUpperCase() : LAND[plain(land)] || '',
    };
  }
  const phones = (c) => s(c.phone).split('/').length ? String(c.phone || '').split(' / ').map((p) => digits(p).replace(/^(?:0049|49|0)/, '')).filter((p) => p.length > 4) : [];
  // The same person: same name and nothing that contradicts it. A father and a son with one name stay two.
  function same(a, b) {
    if (plain(a.name) !== plain(b.name)) return false;
    const pa = phones(a), pb = phones(b), ph = pa.length && pb.length, em = a.email && b.email, ad = a.address && b.address;
    if (ph && pa.some((x) => pb.includes(x)) || em && plain(a.email) === plain(b.email) || ad && plain(a.address) === plain(b.address)) return true;
    return !ph && !em && !ad;
  }
  // One word of the name in common: "Müller, Hans" and "H. Müller" may be one, "Autohaus Nord" and "Eva Klein" are not.
  const akin = (a, b) => {
    const words = (v) => new Set(s(v).split(/[\s,./-]+/).map(plain).filter((x) => x.length > 2)), x = words(a), y = words(b);
    return !x.size || !y.size || [...x].some((w) => y.has(w));
  };
  // What a list would add. rows: flat values. have: { customers, vehicles } of this workshop. Nothing is written here.
  function plan(rows, have, make) {
    const customers = [], vehicles = [], links = [], known = new Set(), fills = new Map(), numbers = new Map(), bad = [], clash = [];
    const byName = new Map(), byVin = new Map(), byPlate = new Map();
    const index = (map, key, value) => key && (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
    for (const c of have.customers) index(byName, plain(c.companyName || c.name), { c, old: true });
    for (const v of have.vehicles) {
      index(byVin, tight(v.vin), { v, old: true });
      index(byPlate, tight(v.plate), { v, old: true });
    }
    const taken = new Set(have.customers.map((c) => s(c.kdNr)).filter(Boolean));
    const enrich = (at, info) => {
      if (at.old && !fills.has(at.c || at.v)) fills.set(at.c || at.v, {});
      const into = at.old ? fills.get(at.c || at.v) : at.c || at.v, now = { ...(at.c || at.v), ...into };
      for (const [k, v] of Object.entries(info)) if (v && blank(now[k]) && !['type', 'name', 'companyName'].includes(k)) into[k] = v;
    };
    function owner(row) {
      const p = person(row), no = s(row.number);
      if (!p.name) return no ? numbers.get(no) || null : null;
      const mine = no && numbers.get(no), other = mine && !akin([mine.c.name, mine.c.contact].join(' '), [p.name, p.contact].join(' '));
      if (other) clash.push(no);
      const hit = mine && !other ? mine : (byName.get(plain(p.name)) || []).find((x) => !(no && x.no && x.no !== no || other && x === mine) && same(x.c, p));
      if (hit) {
        enrich(hit, p);
        if (hit.old) known.add(hit.c);
        if (no && !other) numbers.set(no, hit);
        return hit;
      }
      // Their own number stays when it is free here.
      const kdNr = /^[\p{L}\d][\p{L}\d./-]{0,19}$/u.test(no) && /\d/.test(no) && !taken.has(no) ? no : '', at = { c: make('c', { ...p, kdNr }), no };
      if (kdNr) taken.add(kdNr);
      customers.push(at.c);
      index(byName, plain(p.name), at);
      if (no && !other) numbers.set(no, at);
      return at;
    }
    // A list of vehicles alone names its owners by the numbers that an earlier import kept here.
    if (!rows.some((r) => who(Object.keys(r)))) for (const c of have.customers) if (s(c.kdNr) && !numbers.has(s(c.kdNr))) numbers.set(s(c.kdNr), { c, old: true });
    const hasOwner = (r) => who(Object.keys(r)), hasCar = (r) => tight(r.plate) || tight(r.vin);
    // Customers first: a list of vehicles may name its owner by number only, also in another file.
    const owners = rows.map((r) => (hasOwner(r) ? owner(r) : null));
    rows.forEach((r, i) => {
      if (!hasCar(r)) {
        if (!owners[i]) bad.push(r);
        return;
      }
      const info = vehicle(r), at = owners[i] || owner(r);
      let hit = info.vin && byVin.get(info.vin)?.[0];
      if (!hit && info.plate) hit = byPlate.get(tight(info.plate))?.find((x) => !info.vin || blank(x.v.vin));
      if (hit) {
        enrich(hit, info);
        if (hit.old) known.add(hit.v);
        if (at && blank(hit.v.customerId) && !links.some((l) => l.vehicle === hit.v)) links.push({ vehicle: hit.v, customer: at.c });
        return;
      }
      const v = make('v', { customerId: at?.c.id || '', plate: '', vin: '', hsn: '', tsn: '', make: '', model: '', year: '', nextServiceKm: 0, photo: '', ...info, kba: [info.hsn, info.tsn].filter(Boolean).join(' '), km: +(info.km || 0) });
      vehicles.push(v);
      const now = { v };
      index(byVin, tight(v.vin), now);
      index(byPlate, tight(v.plate), now);
    });
    const changes = [...fills].filter(([, x]) => Object.keys(x).length);
    return { numbers, clash, customers, vehicles, links, fills: changes, known: known.size, bad: bad.length, loose: vehicles.filter((v) => !v.customerId).length, odd: vehicles.filter((v) => v.vin && !VIN.test(v.vin)).length, oddOnes: vehicles.filter((v) => v.vin && !VIN.test(v.vin)).map((v) => (v.plate || '?') + ' ' + v.vin) };
  }
  // A page of partslink24 is known without any service (js/pl24-import.js).
  function pl24(c) {
    if (!c.lines || !WP.PL24) return null;
    const i = WP.PL24.parse(c.lines);
    if (!i.vin || !(i.engineCode || i.model) || !(/partslink/i.test(c.text) || i.equipment.length > 4) || isList(c.text)) return null;
    return {
      vehicle: { vin: i.vin, make: i.make, model: i.model, year: i.year, firstReg: i.firstReg, engineNumber: i.engineNumber, modelCode: i.modelCode, bodyCode: i.bodyCode, trimCode: i.trimCode, engine: i.engineCode, gearbox: i.gearboxCode, fuel: i.fuel, paint: i.paint, brakeFront: i.brakeFront, brakeRear: i.brakeRear }, data: WP.PL24.factoryData(i), extra: [],
    };
  }
  // Kept with the vehicle beside its fields: who built it when, further facts, and the files themselves.
  function data(old, got, file) {
    const v = got.vehicle || {}, now = got.data || { source: 'datei', importedAt: new Date().toISOString(), productionDate: s(v.productionDate), version: s(v.version), engine: s(v.engineText), gearbox: s(v.gearboxText), equipment: [] };
    const out = { ...now, ...Object.fromEntries(Object.entries(old || {}).filter(([k, x]) => k !== 'files' && k !== 'extra' && (Array.isArray(x) ? x.length : x && !blank(x)))) };
    if (got.data) Object.assign(out, now); // the maker's own page counts more than an earlier reading
    // Identity of the car beyond the usual fields (owner 25.12.2026 22:13): only what is still empty is taken.
    const ident = { ...Object.fromEntries(IDENT.map((k) => [k, s(v[k])]).filter(([, x]) => x)), ...Object.fromEntries(Object.entries(old?.ident || {}).filter(([, x]) => s(x))) };
    if (Object.keys(ident).length) out.ident = ident;
    for (const [k, from] of [['productionDate', 'productionDate'], ['engine', 'engineText'], ['gearbox', 'gearboxText'], ['version', 'version']]) if (!s(out[k]) && s(v[from])) out[k] = s(v[from]);
    const extra = [...(old?.extra || [])];
    for (const x of got.extra || []) if (!extra.some((y) => plain(y.label) === plain(x.label) && plain(y.value) === plain(x.value))) extra.push({ label: x.label, value: x.value });
    if (extra.length) out.extra = extra.slice(0, 120);
    const files = [...(old?.files || []), ...(file ? [file] : [])];
    if (files.length) out.files = files;
    return out;
  }
  const IDENT = ['engineNumber', 'modelCode', 'bodyCode', 'trimCode'];
  // Two versions of the same vehicle (an open window and a file that came meanwhile): no file and no fact is lost.
  function join(a, b) {
    if (!a || !b) return a || b || null;
    const files = [...(a.files || [])], extra = [...(a.extra || [])];
    for (const f of b.files || []) if (!files.some((x) => x.ref === f.ref)) files.push(f);
    for (const e of b.extra || []) if (!extra.some((x) => x.label === e.label && x.value === e.value)) extra.push(e);
    const ident = { ...(b.ident || {}), ...Object.fromEntries(Object.entries(a.ident || {}).filter(([, x]) => s(x))) };
    return { ...b, ...a, ...(Object.keys(ident).length ? { ident } : {}), ...(files.length ? { files } : {}), ...(extra.length ? { extra } : {}) };
  }
  WP.MaxiDatei = { KINDS, tableOf, book, amount, IDENT, kind, open, columns, take, spare, agree, sample, parts, isList, vehicle, fill, find, plan, pl24, data, join, HEADS };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiDatei;
})(typeof window !== 'undefined' ? window : globalThis);
