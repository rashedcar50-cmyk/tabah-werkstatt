// Vehicle card (owner 31.12.2026): the ⓘ button of a vehicle shows its details with a picture and can be printed.
// The picture is the workshop's own photo of the car. Without one, a neutral picture of the body shape is shown and
// labelled "Symbolbild": twelve generic vehicles without brand or badge (img/fahrzeug/*.webp, made for this program
// with an image generator on 31.12.2026, owner's request); the line drawing below stays as the fallback. No picture, logo or number of a catalogue provider is used:
// everything on the card comes from the vehicle record of the workshop.
(function (W) {
  'use strict';
  const WP = W.WP = W.WP || {};
  const ar = () => { try { return W.db.settings.uiLang === 'ar'; } catch (e) { return false; } };
  const L = (de, a) => ar() ? a : de;
  const e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const PICTURES = 'img/fahrzeug/', LOOKUP = 'https://teiltool-fahrzeugsuche.onrender.com';
  const SHAPES = {
    limousine: ['Limousine', 'سيدان', 'M10 60L12 46Q14 40 30 38L62 36Q78 20 100 20L128 20Q146 22 160 38L184 42Q192 44 192 52L192 60Z'],
    kombi: ['Kombi', 'ستيشن', 'M10 60L12 46Q14 40 30 38L58 36Q74 20 96 20L170 20Q182 22 186 38L190 44Q192 48 192 60Z'],
    cabrio: ['Cabrio', 'كابريو', 'M10 60L12 46Q14 40 30 40L70 38L84 26L92 26L90 38L150 38L186 42Q192 44 192 52L192 60Z'],
    coupe: ['Coupé', 'كوبيه', 'M10 60L12 48Q14 42 30 40L70 38Q90 22 112 22L130 24Q156 30 176 42L186 44Q192 46 192 54L192 60Z'],
    suv: ['SUV', 'SUV', 'M10 60L10 40Q12 32 28 30L54 28Q68 12 92 12L160 12Q176 14 182 30L190 36Q194 40 194 60Z'],
    van: ['Transporter (Kasten)', 'فان بضاعة', 'M8 60L8 36Q10 26 26 24L44 12L182 12Q192 12 192 22L192 60Z'],
    schraegheck: ['Schrägheck', 'هاتشباك', 'M14 60L16 46Q18 40 34 38L60 36Q76 20 98 20L140 20Q158 22 170 40L176 46Q180 50 180 60Z'],
    minivan: ['Großraumlimousine / Van', 'ميني فان', 'M10 60L12 44Q14 36 30 34L58 30Q72 14 94 14L166 14Q180 16 186 34L190 42Q192 46 192 60Z'],
    pickup: ['Pick-up', 'بيك أب', 'M8 60L10 44Q12 38 28 36L52 34Q64 18 82 18L112 18Q118 18 118 26L118 38L188 38Q192 38 192 44L192 60Z'],
    bus: ['Kleinbus', 'ميني باص', 'M8 60L8 34Q10 24 26 22L44 10L182 10Q192 10 192 20L192 60Z'],
    lkw: ['Lkw / Pritsche', 'شاحنة', 'M8 60L8 38Q10 30 24 28L34 16L56 16L56 44L60 44L60 8L192 8L192 60Z'],
    motorrad: ['Motorrad', 'دراجة نارية', 'M30 62L60 34L96 34L112 26L134 26L126 38L150 40L170 62L150 62L134 46L104 50L84 62Z']
  };
  // Body names as the vehicle lookup of the shop returns them (seen live 31.12.2026: Kombi, Schrägheck, SUV, Coupe,
  // Großraumlimousine, Stufenheck, Kasten/Großraumlimousine, Cabriolet, Pick-up, Bus) and the other usual ones.
  function shapeOfBody(body) {
    const s = String(body || '').toLowerCase();
    if (!s.trim()) return '';
    if (/motorrad|kraftrad|roller/.test(s)) return 'motorrad';
    if (/pick-?up/.test(s)) return 'pickup';
    if (/pritsche|fahrgestell|koffer|sattel|lkw/.test(s)) return 'lkw';
    if (/gro(ß|ss)raum|\bvan\b|\bmpv\b/.test(s)) return 'minivan';
    if (/kasten/.test(s)) return 'van';
    if (/bus/.test(s)) return 'bus';
    if (/suv|gel(ä|ae?)ndewagen/.test(s)) return 'suv';
    if (/cabrio|roadster|targa/.test(s)) return 'cabrio';
    if (/coup(e|é)/.test(s)) return 'coupe';
    if (/kombi/.test(s)) return 'kombi';
    if (/schr(ä|ae?)gheck|flie(ß|ss)heck/.test(s)) return 'schraegheck';
    if (/stufenheck|limousine/.test(s)) return 'limousine';
    return '';
  }
  // The shape is read from what the workshop typed (body, model); unknown means the plain car.
  function shape(v) {
    const known = shapeOfBody(v && v.body_type) || shapeOfBody(v && v.body);
    if (known) return known;
    const s = [v && v.body_type, v && v.body, v && v.model].filter(Boolean).join(' ').toLowerCase();
    if (/cabrio|roadster|spider|spyder|convertible/.test(s)) return 'cabrio';
    if (/kombi|touring|avant|variant|sportswagon|sports tourer|\bsw\b|tourer|estate|caravan|turnier|break/.test(s)) return 'kombi';
    if (/pick-?up/.test(s)) return 'pickup';
    if (/motorrad/.test(s)) return 'motorrad';
    if (/kleinbus|\bbus\b/.test(s)) return 'bus';
    if (/transporter|kasten|\bvan\b|sprinter|ducato|crafter/.test(s)) return 'van';
    if (/\bsuv\b|gel[aä]nde|offroad|crossover/.test(s)) return 'suv';
    if (/coup[eé]/.test(s)) return 'coupe';
    return 'limousine';
  }
  function drawing(kind) {
    const d = SHAPES[kind] || SHAPES.limousine, r = ['suv', 'van', 'pickup', 'bus', 'lkw', 'motorrad'].includes(kind) ? 13 : 11;
    const wheel = x => '<circle cx="' + x + '" cy="62" r="' + r + '" fill="#1f2937"/><circle cx="' + x + '" cy="62" r="' + (r - 6) + '" fill="#e5e7eb"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80" role="img" aria-label="' + e(L(d[0], d[1])) + '" style="width:100%;max-width:260px;height:auto">' +
      '<path d="' + d[2] + '" fill="#94a3b8" stroke="#0B2A4A" stroke-width="2" stroke-linejoin="round"/>' + wheel(50) + wheel(150) + '</svg>';
  }
  function rows(v, owner) {
    const kw = Number(v.engine_power_kw) || 0, ccm = Number(v.engine_displacement_cm3) || 0, td = v.typeData || {};
    const built = td.from || td.to ? [td.from || '?', td.to || L('heute', 'لليوم')].join(' – ') : '';
    return [
      [L('Kennzeichen', 'اللوحة'), v.plate], [L('Hersteller', 'الماركة'), v.make], [L('Modell', 'الموديل'), v.model],
      [L('Baujahr', 'سنة الصنع'), v.year], [L('Erstzulassung', 'أول تسجيل'), v.firstRegistration],
      ['HSN / TSN', [v.hsn, v.tsn].filter(Boolean).join(' / ')], [L('FIN', 'رقم الشاصي'), v.vin],
      [L('Motorcode', 'كود المحرك'), v.engine], [L('Leistung', 'القوة'), kw ? kw + ' kW / ' + Math.round(kw * 1.35962) + ' PS' : ''],
      [L('Hubraum', 'سعة المحرك'), ccm ? ccm + ' ccm' + (td.liters ? ' (' + String(td.liters).replace('.', ',') + ' l)' : '') : ''], [L('Kraftstoff', 'الوقود'), v.fuel_type],
      [L('Motorart', 'نوع المحرك'), td.engineType], [L('Zylinder', 'الأسطوانات'), td.cylinders], [L('Ventile je Zylinder', 'الصمامات لكل أسطوانة'), td.valves],
      [L('Gemischaufbereitung', 'تحضير الخليط'), td.mixture], [L('Antrieb', 'نوع الدفع'), td.drive], [L('Aufbau', 'شكل الهيكل'), v.body_type],
      [L('Bauzeit des Typs', 'سنوات إنتاج النوع'), built],
      [L('Getriebe', 'ناقل الحركة'), v.gearboxCode], [L('Farbe', 'اللون'), v.paint], [L('Sitze', 'المقاعد'), v.seats],
      [L('km-Stand', 'العداد'), v.km], [L('Nächste HU', 'الفحص القادم'), v.nextHu], [L('Halter', 'المالك'), owner]
    ].filter(r => r[1] != null && String(r[1]).trim() !== '' && String(r[1]) !== '0');
  }
  // Only a photo stored with the vehicle is shown as a picture (a data: URL or the app's own storage link).
  const ownPhoto = v => typeof v.photo === 'string' && /^(data:image\/|blob:)/.test(v.photo) ? v.photo : '';
  function html(v, owner) {
    const photo = ownPhoto(v), kind = shape(v), d = SHAPES[kind];
    const pic = photo ? '<img src="' + e(photo) + '" alt="" style="max-width:100%;max-height:220px;border-radius:8px">' : symbol(kind);
    return card(pic, v, owner);
  }
  function symbol(kind) {
    const d = SHAPES[kind] || SHAPES.limousine;
    return '<img class="vc-symbol" src="' + PICTURES + kind + '.webp" alt="' + e(L(d[0], d[1])) + '" width="520" height="300" style="width:100%;max-width:300px;height:auto"' +
        ' onerror="this.outerHTML=window.WP.VehicleCard.drawing(\'' + kind + '\')">' + '<div class="vc-note" style="font-size:12px;color:#64748b">' + L('Symbolbild', 'رسم توضيحي') + ' · ' + e(L(d[0], d[1])) + '</div>';
  }
  function card(pic, v, owner) {
    return '<div class="vc"><div class="vc-pic" style="text-align:center;margin:0 0 10px">' + pic + '</div>' +
      '<div class="vc-title" style="font-weight:800;font-size:1.05rem;margin:0 0 6px">' + e([v.make, v.model].filter(Boolean).join(' ') || '-') + '</div>' +
      '<table class="vc-t" style="width:100%;min-width:0;border-collapse:collapse">' + rows(v, owner).map(r =>
        '<tr><th style="text-align:start;padding:5px 6px;border-bottom:1px solid #e5e7eb;width:42%;font-weight:600">' + e(r[0]) +
        '</th><td style="padding:5px 6px;border-bottom:1px solid #e5e7eb;overflow-wrap:anywhere">' + e(r[1]) + '</td></tr>').join('') + '</table></div>';
  }
  function printPage(v, owner, shop) {
    return '<!doctype html><html lang="de" dir="' + (ar() ? 'rtl' : 'ltr') + '"><head><meta charset="utf-8"><title>' + e(v.plate || v.vin || 'Fahrzeug') + '</title>' +
      '<style>@page{size:A4 portrait;margin:14mm}body{font-family:Arial,Helvetica,sans-serif;color:#111;font-size:13px}h1{font-size:16px;margin:0 0 2mm}.d{color:#555;font-size:11px;margin:0 0 6mm}</style></head><body>' +
      '<h1>' + e(shop || '') + '</h1><div class="d">' + e(L('Fahrzeugdaten', 'بيانات السيارة')) + ' · ' + e(new Date().toLocaleDateString('de-DE')) + '</div>' + html(v, owner) + '</body></html>';
  }
  function open(vid) {
    const v = (typeof companyRows === 'function' ? companyRows('vehicles') : []).find(x => x.id === vid);
    if (!v || typeof modal !== 'function') return false;
    const owner = typeof customerName === 'function' ? customerName(v.customerId) : '';
    // The print button sits above the card: under a long card it was below the fold on a phone.
    modal(L('Fahrzeugdaten', 'بيانات السيارة'), '<div class="toolbar" style="margin:0 0 8px"><button type="button" class="btn" id="vcPrint">🖨️ ' + L('Drucken', 'طباعة') + '</button></div>' + html(v, owner), () => closeModal(), 'OK');
    const cancel = document.getElementById('mcancel'); if (cancel) cancel.style.display = 'none';
    learnBody(v).then(kind => { const box = document.querySelector('#modalRoot .vc, .vc'); if (kind && box) box.outerHTML = html(v, owner); });
    const b = document.getElementById('vcPrint');
    if (b) b.onclick = () => {
      const fr = document.createElement('iframe');
      fr.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0';
      fr.onload = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (err) {} setTimeout(() => fr.remove(), 60000); };
      fr.srcdoc = printPage(v, owner, (typeof workshop === 'function' && workshop().workshopName) || '');
      document.body.appendChild(fr);
    };
    return true;
  }
  // A vehicle with a KBA number and no stored body shape or type data asks the shop's own vehicle lookup once (the same server the
  // program already uses for the KBA search) and keeps the answer on the vehicle. Several hits must agree.
  async function learnBody(v) {
    if (!v || (v.body_type && v.typeData) || !v.hsn || !v.tsn || typeof fetch !== 'function') return '';
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = setTimeout(() => ctl && ctl.abort(), 3500);
    try {
      const r = await fetch(LOOKUP + '/fz/kba?hsn=' + encodeURIComponent(String(v.hsn).trim()) + '&tsn=' + encodeURIComponent(String(v.tsn).trim().toUpperCase().slice(0, 3)), ctl ? {signal: ctl.signal} : {});
      const hits = r.ok ? ((await r.json()).vehicles || []).filter(Boolean) : [];
      const bodies = [...new Set(hits.map(h => String(h.body || '').trim()).filter(Boolean))];
      const kinds = [...new Set(bodies.map(shapeOfBody).filter(Boolean))];
      if (kinds.length !== 1) return '';
      v.body_type = bodies[0];
      // The further type data are kept only when the number names exactly one type.
      if (hits.length === 1) { const h = hits[0]; v.typeData = {from: h.from || '', to: h.to || '', drive: h.drive || '', cylinders: h.cylinders || '', valves: h.valves || '',
        engineType: h.engineType || '', mixture: h.mixture || '', liters: h.liters || ''}; }
      if (typeof save === 'function') save();
      return kinds[0];
    } catch (err) { return ''; } finally { clearTimeout(timer); }
  }
  WP.VehicleCard = {open, html, rows, shape, shapeOfBody, learnBody, drawing, printPage, SHAPES, PICTURES};
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = (typeof window !== 'undefined' ? window : globalThis).WP.VehicleCard;
