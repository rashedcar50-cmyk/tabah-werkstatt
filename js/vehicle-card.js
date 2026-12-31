// Vehicle card (owner 31.12.2026): the ⓘ button of a vehicle shows its details with a picture and can be printed.
// The picture is the workshop's own photo of the car. Without one, a neutral picture of the body shape is shown and
// labelled "Symbolbild": six generic vehicles without brand or badge (img/fahrzeug/*.webp, made for this program
// with an image generator on 31.12.2026, owner's request); the line drawing below stays as the fallback. No picture, logo or number of a catalogue provider is used:
// everything on the card comes from the vehicle record of the workshop.
(function (W) {
  'use strict';
  const WP = W.WP = W.WP || {};
  const ar = () => { try { return W.db.settings.uiLang === 'ar'; } catch (e) { return false; } };
  const L = (de, a) => ar() ? a : de;
  const e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const PICTURES = 'img/fahrzeug/';
  const SHAPES = {
    limousine: ['Limousine', 'سيدان', 'M10 60L12 46Q14 40 30 38L62 36Q78 20 100 20L128 20Q146 22 160 38L184 42Q192 44 192 52L192 60Z'],
    kombi: ['Kombi', 'ستيشن', 'M10 60L12 46Q14 40 30 38L58 36Q74 20 96 20L170 20Q182 22 186 38L190 44Q192 48 192 60Z'],
    cabrio: ['Cabrio', 'كابريو', 'M10 60L12 46Q14 40 30 40L70 38L84 26L92 26L90 38L150 38L186 42Q192 44 192 52L192 60Z'],
    coupe: ['Coupé', 'كوبيه', 'M10 60L12 48Q14 42 30 40L70 38Q90 22 112 22L130 24Q156 30 176 42L186 44Q192 46 192 54L192 60Z'],
    suv: ['SUV', 'SUV', 'M10 60L10 40Q12 32 28 30L54 28Q68 12 92 12L160 12Q176 14 182 30L190 36Q194 40 194 60Z'],
    van: ['Transporter / Van', 'فان', 'M8 60L8 36Q10 26 26 24L44 12L182 12Q192 12 192 22L192 60Z']
  };
  // The shape is read from what the workshop typed (body, model); unknown means the plain car.
  function shape(v) {
    const s = [v && v.body_type, v && v.body, v && v.model].filter(Boolean).join(' ').toLowerCase();
    if (/cabrio|roadster|spider|spyder|convertible/.test(s)) return 'cabrio';
    if (/kombi|touring|avant|variant|sportswagon|sports tourer|\bsw\b|tourer|estate|caravan|turnier|break/.test(s)) return 'kombi';
    if (/transporter|kasten|kleinbus|\bbus\b|\bvan\b|sprinter|ducato|crafter/.test(s)) return 'van';
    if (/\bsuv\b|gel[aä]nde|offroad|crossover/.test(s)) return 'suv';
    if (/coup[eé]/.test(s)) return 'coupe';
    return 'limousine';
  }
  function drawing(kind) {
    const d = SHAPES[kind] || SHAPES.limousine, r = kind === 'suv' || kind === 'van' ? 13 : 11;
    const wheel = x => '<circle cx="' + x + '" cy="62" r="' + r + '" fill="#1f2937"/><circle cx="' + x + '" cy="62" r="' + (r - 6) + '" fill="#e5e7eb"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80" role="img" aria-label="' + e(L(d[0], d[1])) + '" style="width:100%;max-width:260px;height:auto">' +
      '<path d="' + d[2] + '" fill="#94a3b8" stroke="#0B2A4A" stroke-width="2" stroke-linejoin="round"/>' + wheel(50) + wheel(150) + '</svg>';
  }
  function rows(v, owner) {
    const kw = Number(v.engine_power_kw) || 0, ccm = Number(v.engine_displacement_cm3) || 0;
    return [
      [L('Kennzeichen', 'اللوحة'), v.plate], [L('Hersteller', 'الماركة'), v.make], [L('Modell', 'الموديل'), v.model],
      [L('Baujahr', 'سنة الصنع'), v.year], [L('Erstzulassung', 'أول تسجيل'), v.firstRegistration],
      ['HSN / TSN', [v.hsn, v.tsn].filter(Boolean).join(' / ')], [L('FIN', 'رقم الشاصي'), v.vin],
      [L('Motorcode', 'كود المحرك'), v.engine], [L('Leistung', 'القوة'), kw ? kw + ' kW / ' + Math.round(kw * 1.35962) + ' PS' : ''],
      [L('Hubraum', 'سعة المحرك'), ccm ? ccm + ' ccm' : ''], [L('Kraftstoff', 'الوقود'), v.fuel_type],
      [L('Getriebe', 'ناقل الحركة'), v.gearboxCode], [L('Farbe', 'اللون'), v.paint], [L('Sitze', 'المقاعد'), v.seats],
      [L('km-Stand', 'العداد'), v.km], [L('Nächste HU', 'الفحص القادم'), v.nextHu], [L('Halter', 'المالك'), owner]
    ].filter(r => r[1] != null && String(r[1]).trim() !== '' && String(r[1]) !== '0');
  }
  // Only a photo stored with the vehicle is shown as a picture (a data: URL or the app's own storage link).
  const ownPhoto = v => typeof v.photo === 'string' && /^(data:image\/|blob:)/.test(v.photo) ? v.photo : '';
  function html(v, owner) {
    const photo = ownPhoto(v), kind = shape(v), d = SHAPES[kind];
    const pic = photo ? '<img src="' + e(photo) + '" alt="" style="max-width:100%;max-height:220px;border-radius:8px">'
      : '<img class="vc-symbol" src="' + PICTURES + kind + '.webp" alt="' + e(L(d[0], d[1])) + '" width="520" height="300" style="width:100%;max-width:300px;height:auto"' +
        ' onerror="this.outerHTML=window.WP.VehicleCard.drawing(\'' + kind + '\')">' + '<div class="vc-note" style="font-size:12px;color:#64748b">' + L('Symbolbild', 'رسم توضيحي') + ' · ' + e(L(d[0], d[1])) + '</div>';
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
  WP.VehicleCard = {open, html, rows, shape, drawing, printPage, SHAPES, PICTURES};
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined') module.exports = (typeof window !== 'undefined' ? window : globalThis).WP.VehicleCard;
