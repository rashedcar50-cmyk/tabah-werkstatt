// Parts by chat (owner 23.12.2026): "I need front brakes" -> the fitting parts of the workshop's vehicle from the
// Teiltool catalogue only, one offer per brand with the workshop price -> the user picks -> a card to confirm ->
// order on account. Uses the same server routes as the catalogue page (js/teile-katalog.js); nothing is ordered
// without the user's tap on the card. Not found: Maxi says so and asks where else to look.
(function (W) {
  const WP = W.WP = W.WP || {};
  // What the user asks for -> the (German) part names of the catalogue. First hit wins per entry. The server finds a
  // name in its tree and among its part types: "Radlagersatz" stands in no category (owner's test, 23.12.2026).
  // The exact part comes before the general word: brake fluid and the brake light switch are no brake discs, and a
  // clutch disc is no brake disc (review 23.12.2026). What an entry matched is taken out of the sentence, so the
  // next entry reads the rest: "Ölfilter und Luftfilter" are two parts.
  const BRAKES = ['bremsscheibe', 'bremsbelagsatz'];
  const PARTS = [
    [/brems\w*fl[üu]ssigkeit|brake\s*fluid|زيت\s*(?:ال)?(?:فرامل|بريك|مكابح)/gi, ['bremsflüssigkeit']],
    [/brems\w*licht\w*schalter|brake\s*light\s*switch|(?:مفتاح|سويتش|حساس)\s*(?:ضو|ضوء|لمب[ةه])\s*(?:ال)?(?:فرامل|بريك|ستوب)/gi, ['bremslichtschalter']],
    [/brems\w*sattel|brake\s*caliper|كليبر|كاليبر/gi, ['bremssattel']],
    [/brems\w*schlauch|brake\s*hose|خرطوم\s*(?:ال)?(?:فرامل|بريك)/gi, ['bremsschlauch']],
    [/kupplungsscheibe|clutch\s*dis[ck]|(?:ديس?ك|قرص)\s*(?:ال)?(?:دبرياج|دبرياش|كلتش)/gi, ['kupplungsscheibe']],
    [/kupplung\w*|clutch|دبرياج|دبرياش|كلتش/gi, ['kupplungssatz']],
    [/brems\w*scheiben?|brake\s*dis[ck]s?|ديس?كات|ديس?ك|[اأ]قراص|قرص/gi, ['bremsscheibe']],
    [/brems\w*bel[aä]g\w*|brems\w*kl[oö]tz\w*|brake\s*pads?|فحمات|كولي[هة]|بليت/gi, ['bremsbelagsatz']],
    [/(?<![\p{L}])bremsen?(?![\p{L}])|(?<![\p{L}])brakes?(?![\p{L}])|فرامل|بريك|مكابح/giu, BRAKES],
    [/[öo]lfilter|oil\s*filter|فلتر\s*(?:ال)?زيت/gi, ['ölfilter']],
    [/innenraum\w*|pollen\w*|cabin\s*filter|فلتر\s*(?:ال)?مكيف/gi, ['innenraumluftfilter']],
    [/luftfilter|air\s*filter|فلتر\s*(?:ال)?هوا/gi, ['luftfilter']],
    [/kraftstofffilter|fuel\s*filter|فلتر\s*(?:ال)?(?:مازوت|بنزين|ديزل|وقود)/gi, ['kraftstofffilter']],
    [/z[üu]ndkerze|spark\s*plug|بواجي|بوجي/gi, ['zündkerze']],
    [/gl[üu]hkerze|glow\s*plug|شمعات\s*(?:ال)?تسخين/gi, ['glühkerze']],
    [/wischer|wiper|مساحات/gi, ['wischblatt']],
    [/sto(?:ß|ss)d[äa]mpfer|shock\s*absorber|مساعد/gi, ['stoßdämpfer']],
    [/batterie|battery|بطاري/gi, ['starterbatterie']],
    [/zahnriemen|timing\s*belt|قشاط\s*(?:ال)?(?:تايمن|توقيت|كاتينا)/gi, ['zahnriemensatz']],
    [/wasserpumpe|water\s*pump|طرمب[ةه]\s*(?:ال)?مي|مضخ[ةه]\s*(?:ال)?م[اي]/gi, ['wasserpumpe']],
    [/radlager|wheel\s*bearing|رولمان|رومان|راد\s*لا[غج]|بيل[ةه]/gi, ['radlagersatz']],
    [/querlenker|control\s*arm|مقص/gi, ['lenker, radaufhängung']],
    [/spurstange|tie\s*rod|ذراع\s*(?:ال)?توجيه/gi, ['spurstangenkopf']],
  ];
  const FRONT = /vorn|vorder|front|[اأ]مامي|قدام|[اأ]مام/i, REAR = /hinten|hinter|rear|خلفي|ورا|خلف/i;
  const LEFT = /links|left|يسار|شمال/i, RIGHT = /rechts|right|يمين/i, BOTH = /beid|both|جهتين|طرفين/i;
  const WANT = /brauch|bestell|such|find|order|need|want|search|بدي|اطلب|أطلب|دور|ابحث|أريد|اريد|لازمني/i;
  // "OE A 651 090 08 52": the number of the vehicle maker, read by the user from the maker's own catalogue.
  const OE = /(?<![\p{L}\p{N}])(?:oem?|original(?:teil)?)(?:[\s-]*(?:nummer|nr\.?|number|no\.?))?\s*:?\s*([a-z]{0,2}[\s.-]?\d[\d\s.-]{5,22}\d)/iu;
  const oeKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^[a-z]+(?=\d)/, '');
  function wish(raw) {
    const all = String(raw || ''), oe = all.match(OE), text = oe ? all.replace(oe[0], ' ') : all;
    if (!WANT.test(text)) return null;
    let rest = text, found = [];
    for (const [re, names] of PARTS) {
      const left = rest.replace(re, ' ');
      // "Brakes" after a named brake part is the same wish, not discs and pads on top.
      if (left !== rest && !(names === BRAKES && found.some((n) => /^brems/.test(n)))) found.push(...names);
      rest = left;
    }
    // The number of the maker alone is enough: its name for the part often differs from the one of the catalogue (owner 25.12.2026).
    const words = found.length ? [...new Set(found)] : other(text) || (oe ? [] : null);
    if (!words) return null;
    const left = LEFT.test(text), right = RIGHT.test(text), side = BOTH.test(text) || (left && right) ? 'both' : left ? 'left' : right ? 'right' : '';
    return { words, axle: FRONT.test(text) ? 'front' : REAR.test(text) ? 'rear' : '', ...(side ? { side } : {}), ...(oe ? { oe: oeKey(oe[1]) } : {}) };
  }
  // Any other part in the fixed form of the assistant: "Ich brauche Lichtmaschine für HH-AB 123".
  function other(text) {
    const name = text.match(/^\s*ich brauche\s+(.+?)\s+für\s+\S/i)?.[1]
      ?.replace(/\b(?:vorne|hinten|vorder\w*|hinter\w*|links|rechts|und|beidseitig|beide|ein(?:en?)?|\d+)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    return name && /^[\p{L}][\p{L} ,/-]{2,50}$/u.test(name) && !/termin|rechnung|angebot|hilfe/i.test(name) ? [name.toLowerCase()] : null;
  }
  // The workshop's vehicle named in the message by its plate (spaces and dashes do not matter).
  const flat = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9ÄÖÜ]/g, '');
  function vehicleIn(raw, vehicles) {
    const text = flat(raw);
    return (vehicles || []).filter((v) => flat(v.plate).length >= 4 && text.includes(flat(v.plate)))
      .sort((a, b) => flat(b.plate).length - flat(a.plate).length)[0] || null;
  }
  // Cars whose plate is nearly the one in the message: one or two signs different, as after mishearing.
  function similar(raw, vehicles) {
    const said = (String(raw || '').toUpperCase().match(/[A-ZÄÖÜ]{1,3}[\s-]*[A-ZÄÖÜ]{1,2}[\s-]*\d{1,4}[EH]?(?![A-Z0-9])/g) || []).map(flat).filter((x) => x.length >= 4);
    const far = (a, b) => {
      let row = [...Array(b.length + 1).keys()];
      for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        row = next;
      }
      return row[b.length];
    };
    const out = [];
    for (const v of vehicles || []) {
      const p = flat(v.plate);
      if (p.length < 4) continue;
      const d = Math.min(...said.map((x) => far(x, p)), 9);
      if (d >= 1 && d <= 2) out.push([d, v]);
    }
    return out.sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x[1]);
  }
  // A car that is not in the program yet: "HSN 8252 TSN 472 Hyundai Getz 49 kW", as read from its paper.
  function carIn(raw) {
    const key = String(raw || '').match(/HSN\W*(\d{4})\W+TSN\W*([A-Z0-9]{3})[A-Z0-9 ]*?(?=\s|$)(.*)/i);
    if (!key) return null;
    const kw = key[3].match(/(\d{2,3})\s*kW/i);
    return { hsn: key[1], tsn: key[2].toUpperCase(), make: key[3].replace(/\d{2,3}\s*kW.*/i, '').trim(), engine_power_kw: kw ? kw[1] : '' };
  }
  // The number of the paper often stands for several cars. The car of the workshop decides, never a guess: the type in
  // the identification number of a Mercedes ("WDB906633..." is 906.633), else the full catalogue name saved with the car.
  const nameOf = (hit) => [hit.make, hit.model, hit.engine].filter(Boolean).join(' ');
  function sameCar(vehicle, hits) {
    const type = String(vehicle.vin || '').toUpperCase().match(/^(?:WD[BCDF]|W1[KNTVX]|VSA|WMX)(\d{3})(\d{3})/);
    let fit = type ? hits.filter((h) => nameOf(h).includes(type[1] + '.' + type[2])) : [];
    if (!fit.length) {
      const saved = plain(vehicle.model);
      fit = hits.filter((h) => h.model && h.engine && saved.includes(plain(h.model + h.engine)));
    }
    return fit.length === 1 ? fit[0] : null;
  }
  // The engine codes of a car as the catalogue knows them (owner 25.12.2026: Maxi must be able to check the engine for a
  // filter). Several codes can stand there: then the plate on the engine or the paper decides, not the program.
  async function engine(vehicle, call) {
    const hsn = String(vehicle?.hsn || '').trim(), tsn = String(vehicle?.tsn || '').trim().toUpperCase().slice(0, 3);
    if (!/^\d{4}$/.test(hsn) || !/^[A-Z0-9]{3}$/.test(tsn)) return '';
    const r = await call('/fz/kba?hsn=' + hsn + '&tsn=' + tsn);
    const hits = ((r.ok && r.data && r.data.vehicles) || []).filter((v) => v && v.engineCodes);
    const own = hits.find((v) => String(v.vehicleId) === String(vehicle.catalogVehicleId || '')) || (hits.length === 1 ? hits[0] : sameCar(vehicle, hits));
    const list = own ? [own] : hits.slice(0, 6);
    return list.map((v) => [v.engineCodes, !own && nameOf(v), v.ccm && Math.round(v.ccm) + ' cm³', v.kw && Math.round(v.kw) + ' kW', v.fuel].filter(Boolean).join(' · ')).join('\n');
  }
  // Which car of the list "take the B906" means. The words that tell the cars apart decide, a tie is no choice.
  function pickCar(raw, hits) {
    // "B906" is also understood as "906".
    const words = (t) => new Set((String(t || '').toLowerCase().match(/[\p{L}\p{N}]+(?:[.,][\p{L}\p{N}]+)*/gu) || [])
      .flatMap((w) => /^[a-z]{1,2}\d{3}$/.test(w) ? [w, w.replace(/^[a-z]+/, '')] : /\d/.test(w) || w.length > 3 ? [w] : []));
    const own = hits.map((h) => words(nameOf(h))), said = words(raw);
    const points = own.map((set) => [...set].filter((w) => said.has(w) && !own.every((o) => o.has(w))).length);
    const most = Math.max(0, ...points);
    return most && points.filter((n) => n === most).length === 1 ? hits[points.indexOf(most)] : null;
  }
  // A wish for a part of a car of the workshop, and nothing to write: an invoice or an order with that part is another matter.
  const WRITE = /rechnung|auftrag|(?<!\p{L})angebot(?!\p{L})|kostenvoranschlag|lager|einkauf|ausgabe|termin|beleg|druck|lösch|speichern|eintrag|notiz/iu;
  const forCar = (text, vehicles) => !!(!WRITE.test(text) && wish(text) && vehicleIn(text, vehicles));
  const handOk = (side, want) => {
    const s = String(side || '').toLowerCase(), left = /links/.test(s), right = /rechts/.test(s);
    return !want || want === 'both' || left === right || (want === 'left' ? left : right);
  };
  const plain = (s) => String(s || '').toLowerCase().replace(/[^a-zäöüß0-9]/g, '');
  // The sizes that tell two articles of one brand apart.
  const sizeOf = (m) => (m.criteria || []).filter((c) => c && !c.side && /durchmesser|breite|höhe|dicke|stärke|länge|lochzahl|bremsenart|ø/i.test(String(c.name)) && !/verpackung/i.test(String(c.name)))
    .slice(0, 4).map((c) => c.name + ' ' + c.value);
  // What the catalogue demands of the car for this article ("mit Wasserabscheider", "Motornummer bis ..30365560"): several
  // articles of one brand fit the same car and only this tells them apart (owner 25.12.2026, three Bosch fuel filters).
  const fitOf = (m) => [...new Set((m.fit || []).filter((c) => c && !c.side && c.name && c.value).map((c) => c.name + ' ' + c.value))].slice(0, 5);
  const sideOk = (side, axle) => {
    const s = String(side || '').toLowerCase(), front = /vorderachse|vorne/.test(s), rear = /hinterachse|hinten/.test(s);
    return !axle || (!front && !rear) || (axle === 'front' ? front : rear);
  };
  // One offer per brand, part, side and size: the cheapest that can be delivered. Deliverable first, then by price.
  function choose(rows) {
    const best = new Map();
    for (const r of rows) {
      const key = [r.category, String(r.brand).toLowerCase(), r.side, (r.size || []).slice().sort().join(), (r.fit || []).slice().sort().join()].join('|'), old = best.get(key);
      if (!old || (r.available && !old.available) || (r.available === old.available && r.net < old.net)) best.set(key, r);
    }
    return [...best.values()].sort((a, b) => a.category.localeCompare(b.category) || b.available - a.available || a.net - b.net);
  }
  // io: call(path, options) -> {ok, status, data}; token; status(avail, qty) and helpers of the catalogue page.
  async function offer(vehicle, want, io) {
    if (!vehicle) return { state: 'noVehicle' };
    let id = /^\d{1,9}$/.test(String(vehicle.catalogVehicleId || '')) ? String(vehicle.catalogVehicleId) : '';
    const byNo = !(want.words || []).length && !!want.oe;
    if (!id && !byNo) {
      const hsn = String(vehicle.hsn || '').trim(), tsn = String(vehicle.tsn || '').trim().toUpperCase().slice(0, 3);
      if (!/^\d{4}$/.test(hsn) || !/^[A-Z0-9]{3}$/.test(tsn)) return { state: 'noKey' };
      const r = await io.call('/fz/kba?hsn=' + hsn + '&tsn=' + tsn);
      if (!r.ok) return { state: 'error', status: r.status };
      let hits = ((r.data && r.data.vehicles) || []).filter((v) => v && v.vehicleId);
      const kw = Math.round(Number(vehicle.engine_power_kw)), same = kw ? hits.filter((v) => Math.round(Number(v.kw)) === kw) : [];
      if (same.length) hits = same;
      if (!hits.length) return { state: 'noKey' };
      const own = hits.length > 1 ? sameCar(vehicle, hits) : hits[0];
      if (!own) return { state: 'pick', hits: hits.slice(0, 15) };
      id = String(own.vehicleId);
    }
    const rows = [];
    for (const word of byNo ? [''] : want.words) {
      let found = [];
      if (byNo) {
        const r = await io.call('/fz/oe?no=' + encodeURIComponent(want.oe)), seen = new Set();
        if (!r.ok || !r.data) return { state: 'error', status: r.status };
        found = (r.data.matches || []).filter((m) => m && !m.original && /^\d{6,20}$/.test(String(m.productId)) && !seen.has(String(m.productId)) && seen.add(String(m.productId))).slice(0, 30);
      } else {
        for (let page = 1, last = 1; page <= last && page <= 4 && found.length < 30; page++) {
          const parts = await io.call('/fz/search?vehicle=' + id + '&q=' + encodeURIComponent(word) + '&page=' + page);
          if (!parts.ok || !parts.data) return { state: 'error', status: parts.status };
          last = Number(parts.data.totalPages) || 1;
          found = found.concat((parts.data.matches || []).filter((m) => m && /^\d{6,20}$/.test(String(m.productId))));
        }
        // A category can hold more than the part itself: the exact name wins when there is one.
        // "Ölfilter" is the filter, not the lid of its housing.
        const same = found.filter((m) => plain(m.name) === plain(word)), exact = same.length ? same : found.filter((m) => plain(m.name).includes(plain(word)));
        found = (exact.length ? exact : found).filter((m) => sideOk((m.side || []).join(' '), want.axle) && handOk((m.side || []).join(' '), want.side))
          .filter((m) => !want.oe || (m.oe || []).some((x) => x && oeKey(x.no) === want.oe)).slice(0, 30);
      }
      if (!found.length) continue;
      const av = await io.call('/wp/katalog/verfuegbarkeit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + io.token },
        body: JSON.stringify({ produkte: found.map((m) => String(m.productId)) }),
      });
      if (!av.ok || !av.data || !Array.isArray(av.data.artikel)) return { state: 'error', status: av.status };
      const by = new Map(av.data.artikel.map((a) => [String(a.produkt), a]));
      for (const m of found) {
        const a = by.get(String(m.productId)), price = a && (a.werkstattpreis || a.preis);
        if (!a || !price || !/^\d{6,20}$/.test(String(a.variante))) continue;
        const pair = !!a.paar && !io.oneSide(m), twice = want.side === 'both' && !io.oneSide(m) && !/belag|backen|filter/i.test(word), qty = pair || twice ? 2 : 1, st = io.status(a.verfuegbar, qty);
        rows.push({
          category: String(m.name || a.titel || word), size: sizeOf(m), fit: fitOf(m), variant: String(a.variante), brand: String(m.brand || a.marke || ''), no: String(m.articleNo || ''),
          name: String(m.name || a.titel || ''), side: (m.side || []).join(', '), net: Number(price.netto), gross: Number(price.brutto),
          deposit: a.pfand ? Number(a.pfand) : 0, qty, pair, status: st, available: st.code === 'morgen' || st.code === 'spaeter' ? 1 : 0,
        });
      }
    }
    const list = choose(rows.filter((r) => Number.isFinite(r.net) && r.available));
    return list.length ? { state: 'ok', vehicleId: id, items: list.slice(0, 16) } : { state: 'none' };
  }
  // "Rechnung für HH XA 425: Bosch Ölfilter; 2x Bremsscheibe ATE; Arbeit Ölwechsel 45" (owner 25.12.2026): the lines of an
  // invoice. A price counts only when it was said.
  function bill(raw) {
    const m = String(raw || '').match(/^\s*(?:neue\s+)?rechnung(?:\s+(?:erstellen|schreiben))?\s+für\s+([^:]{2,60})(?::\s*([^]+))?$/i);
    if (!m) return null;
    // "9 Liter Motoröl, 15 Euro je Liter": the price after a comma belongs to the line before it.
    const parts = [];
    for (const x of (m[2] || '').split(/;|,(?!\d)|\n/).map((y) => y.trim()).filter(Boolean)) {
      if (parts.length && /^(?:(?:à|je|zu|pro|preis|einzelpreis|stundensatz|menge)(?!\p{L})|\d+(?:[.,]\d+)?\s*(?:€|euro))/iu.test(x)) parts[parts.length - 1] += ' ' + x;
      else parts.push(x);
    }
    return { car: m[1].trim(), lines: parts.slice(0, 20).map(billLine).filter((l) => l.text) };
  }
  // Quantity, price and description of one line, each where it belongs (owner 25.12.2026: "9 Liter Motoröl à 15" is
  // quantity 9 and price 15, not a long description). A price is always the price of one.
  const num = (n) => Number(String(n).replace(',', '.')), N = '(\\d{1,5}(?:[.,]\\d{1,3})?)';
  function billLine(raw) {
    let text = ' ' + raw + ' ', qty = 0, price = null, unit = '';
    const take = (re, fn) => {
      const m = text.match(re);
      if (m) {
        fn(m);
        text = text.replace(re, ' ');
      }
      return !!m;
    };
    const each = '(?:\\s*(?:netto|je|pro|/)\\s*(?:liter|l|stück|stunde|std|h|meter|m|kg)?(?!\\p{L}))*';
    take(new RegExp('\\s(?:à|je|zu|preis|einzelpreis|stundensatz)\\s*:?\\s*' + N + '\\s*(?:€|euro)?' + each, 'iu'), (m) => (price = num(m[1]))) ||
      take(new RegExp('\\s' + N + '\\s*(?:€|euro)' + each, 'iu'), (m) => (price = num(m[1])));
    const time = take(new RegExp('\\s' + N + '\\s*(minuten?|min\\.?|stunden?|std\\.?|h)(?!\\p{L})', 'iu'), (m) => {
      qty = /^m/i.test(m[2]) ? Math.round(num(m[1]) / 60 * 100) / 100 : num(m[1]);
    });
    if (!time) {
      take(new RegExp('\\s(?:menge\\s*:?\\s*)' + N, 'iu'), (m) => (qty = num(m[1])));
      take(new RegExp('\\s' + N + '\\s*(liter|l|meter|kg|kilo)(?!\\p{L})', 'iu'), (m) => {
        qty = num(m[1]);
        unit = { l: 'Liter', m: 'Meter', k: 'kg' }[m[2][0].toLowerCase()];
      }) || take(new RegExp('^\\s*' + N + '\\s*(?:x|×|stück|stk\\.?)\\s', 'iu'), (m) => (qty = num(m[1])));
    }
    text = text.replace(/\s+/g, ' ').replace(/[\s,]+$/, '').trim();
    const labor = time || WORK.test(text);
    // "Arbeit Ölwechsel 45": a plain number at the end of work is its price, at the end of a part it is its number.
    if (labor) text = text.replace(new RegExp('\\s+' + N + '$', 'u'), (_, n) => ((price ??= num(n)), '')).trim();
    if (time && !text) text = 'Arbeit';
    return { text: text.slice(0, 200) + (unit && text ? ' (' + unit + ')' : ''), qty, price, labor, time };
  }
  // "Rechnung Positionen löschen: 3, 4", "Rechnung Position 3: Menge 9, Preis 15, Text Motoröl", "Rechnung zeigen".
  function billEdit(raw) {
    const text = String(raw || '').trim();
    // "Marge: 25", "خلي الربح 25", "margin 25 %": for the open invoice. With "dauerhaft / دايماً / always" the workshop's own.
    const western = text.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const margin = western.length < 70 && western.match(/^(?:(?:bitte|setze?|ändere?|mach|set|change|خلي|خلّي|حط|حطّ|غير|غيّر|اعمل)\s+)?(?:die\s+|the\s+)?(?:marge|aufschlag|margin|markup|(?:نسبة\s*)?(?:ال)?ربح|(?:ال)?هامش)(?![\p{L}])([^\d]{0,30}?)(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|٪|prozent|percent|بالمية|بالمئة)?\s*(dauerhaft|immer|always|permanent|دايما|دايماً|دائما|دائماً)?$/iu);
    if (margin && num(margin[2]) <= 500) return { do: /dauerhaft|immer|always|permanent|دايم|دائم/i.test(margin[1] + ' ' + (margin[3] || '')) ? 'marginAll' : 'margin', value: num(margin[2]) };
    if (/^rechnung\s+(?:zeigen|anzeigen|positionen(?:\s+(?:zeigen|anzeigen))?)$/i.test(text)) return { do: 'show' };
    const gone = text.match(/^rechnung\s+position(?:en)?\s+(?:löschen|entfernen)\s*:?\s*(.+)$/i) || text.match(/^rechnung\s+position(?:en)?\s+([\d\s,;]+(?:und\s+\d+\s*)?)\s*(?:löschen|entfernen)$/i);
    if (gone) return { do: 'delete', which: gone[1].split(/[,;]|\sund\s/).map((x) => x.trim()).filter(Boolean) };
    const set = text.match(/^rechnung\s+position\s+(\d{1,2})\s*:\s*(.+)$/i);
    if (!set) return null;
    const out = { do: 'set', row: Number(set[1]) };
    for (const x of set[2].split(/;|,(?!\d)/)) {
      const f = x.trim().match(/^(menge|preis|einzelpreis|text|bezeichnung|nummer|art)\s*:?\s*(.+)$/i);
      if (!f) continue;
      const k = f[1].toLowerCase(), n = f[2].match(/\d+(?:[.,]\d+)?/)?.[0];
      if (k === 'menge' && n) out.qty = num(n);
      else if (/preis/.test(k) && n) out.price = num(n);
      else if (k === 'text' || k === 'bezeichnung') out.name = f[2].slice(0, 200);
      else if (k === 'nummer') out.sku = f[2].slice(0, 60);
      else if (k === 'art') out.kind = /arbeit|lohn/i.test(f[2]) ? 'labor' : 'parts';
    }
    return Object.keys(out).length > 2 ? out : null;
  }
  const WORK = /^(?:arbeit|einbau|ausbau|montage|lohn|stunde)/i;
  // The offer that a line of the invoice means: its article number, else the part with the brand that was said. Without a
  // brand the cheapest. A brand that is not among the offers is no match, never another brand in its place.
  function lineOffer(text, offers) {
    const exact = named(text, offers);
    if (exact) return exact;
    const want = wish('brauche ' + text);
    if (!want || want.words.length !== 1) return null;
    const word = plain(want.words[0]), name = (o) => plain(o.item.name);
    let hits = offers.filter((o) => name(o) === word);
    if (!hits.length) hits = offers.filter((o) => name(o).includes(word));
    hits = hits.filter((o) => sideOk(o.item.side, want.axle) && handOk(o.item.side, want.side));
    let rest = text;
    for (const [re] of PARTS) rest = rest.replace(re, ' ');
    const said = rest.replace(/(?<!\p{L})(?:vorne?|hinten|links|rechts|von|marke|der|die|das|für|und)(?!\p{L})/giu, ' ').split(/\s+/).map(plain).filter((w) => w.length > 1);
    if (said.length) hits = hits.filter((o) => said.some((w) => plain(o.item.brand).includes(w)));
    return hits.sort((a, b) => a.item.net - b.item.net)[0] || null;
  }
  // Which offer "order the Meyle 37-14 650 0002" means: the whole number, never a part of a longer one. Two that fit
  // equally well are none, the user chooses.
  // The other versions of the same part and brand for this car. With them a brand alone names no article.
  const kind = (o) => [...(o.item.size || []), ...(o.item.fit || [])].sort().join();
  function versions(hit, offers) {
    const twins = offers.filter((o) => o.item.category === hit.item.category && plain(o.item.brand) === plain(hit.item.brand) && o.item.side === hit.item.side);
    return new Set(twins.map(kind)).size > 1 ? twins.sort((a, b) => a.item.net - b.item.net) : [];
  }
  // Catalogues of the vehicle makers that the user opens himself. Their terms allow no program to read or operate them.
  const SITES = [['Partslink24', /parts?[\s-]*link/i, 'https://www.partslink24.com/']];
  const site = (text) => SITES.find((s) => s[1].test(String(text || ''))) || null;
  function named(text, offers) {
    const hits = offers.filter((o) => {
      const no = [...String(o.item.no).replace(/[^\p{L}\p{N}]/gu, '')].join('[^\\p{L}\\p{N}]*');
      return no && new RegExp('(?<![\\p{L}\\p{N}])' + no + '(?![\\p{L}\\p{N}])', 'iu').test(text);
    });
    const size = (o) => String(o.item.no).replace(/[^\p{L}\p{N}]/gu, '').length, most = Math.max(...hits.map(size));
    const best = hits.filter((o) => size(o) === most), brand = best.filter((o) => o.item.brand && text.toLowerCase().includes(o.item.brand.toLowerCase()));
    return best.length === 1 ? best[0] : brand.length === 1 ? brand[0] : null;
  }
  // withDeposit: what is really charged for the parts, the deposit for old parts included (review A2, B23).
  const sum = (item) => ({ net: Math.round(item.net * item.qty * 100) / 100, gross: Math.round(item.gross * item.qty * 100) / 100,
    withDeposit: Math.round((item.gross + (Number(item.deposit) || 0)) * item.qty * 100) / 100 });
  const orderBody = (item, delivery, note) => ({
    lines: [{ variant: Number(item.variant), qty: item.qty }], lieferung: delivery === 'versand' ? 'versand' : 'abholung',
    notiz: String(note || '').slice(0, 300),
  });
  // Where else to look when our supplier has nothing: searches the user opens himself. Vehicle and part only.
  function elsewhere(vehicle, want) {
    const q = encodeURIComponent([vehicle && vehicle.make, vehicle && vehicle.model, want.words[0], want.axle === 'front' ? 'vorne' : want.axle === 'rear' ? 'hinten' : ''].filter(Boolean).join(' '));
    return [['Google', 'https://www.google.com/search?q=' + q], ['eBay', 'https://www.ebay.de/sch/i.html?_nkw=' + q]];
  }
  WP.MaxiParts = { similar, bill, billEdit, lineOffer, versions, site, sameCar, engine, pickCar, forCar, wish, vehicleIn, carIn, handOk, sideOk, choose, offer, named, sum, orderBody, elsewhere };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiParts;
})(typeof window !== 'undefined' ? window : globalThis);
