// What Maxi can do in the program (owner 22.12.2026). One list of actions with their rights, a plan step that
// only reads, and an apply step that runs after the user has confirmed. Everything here works on the device with
// the workshop's own rows: no customer data goes to an AI provider. Until a real model is connected, parse() reads
// simple commands in German, Arabic and English; later the model names the same actions and the rest stays as it is.
(function (W) {
  const WP = W.WP = W.WP || {};
  // section = the program section whose right is needed (roleCan), write = changes data and needs confirmation.
  const tools = {
    customer_find: { section: 'customers' },
    customer_create: { section: 'customers', write: true },
    vehicle_find: { section: 'vehicles' },
    appointment_list: { section: 'appointments' },
    appointment_create: { section: 'appointments', write: true },
    repair_list: { section: 'repairs' },
    repair_create: { section: 'repairs', write: true },
    repair_status: { section: 'repairs', write: true },
    estimate_create: { section: 'estimates', write: true },
    invoice_unpaid: { section: 'invoices' },
    invoice_prepare: { section: 'invoices', write: true },
    stock_find: { section: 'inventory' },
    stock_low: { section: 'inventory' },
    labor_cost: { section: 'repairs' },
    report: { section: 'reports' },
    parts_search: { section: 'ttKatalog', leave: true },
    // The mechanic's helper (js/maxi-diagnose.js). Saving a diagnosis note is open to everyone who works on orders.
    diagnose: { section: 'repairs' },
    diagnosis_save: { section: 'repairs', write: true, staff: true },
  };
  const text = {
    de: {
      denied: 'Dafür haben Sie in dieser Werkstatt keine Berechtigung.',
      none: 'Nichts gefunden.',
      more: '… und {0} weitere',
      needVehicle: 'Welches Fahrzeug? Bitte das Kennzeichen eines gespeicherten Fahrzeugs nennen.',
      needName: 'Wie heißt der Kunde?',
      needWhen: 'Wann? Bitte Datum und Uhrzeit nennen, zum Beispiel «morgen 10:00».',
      badDate: 'Diesen Tag gibt es nicht. Welches Datum ist gemeint?',
      needRepair: 'Für dieses Fahrzeug gibt es keinen offenen Auftrag.',
      needStatus: 'Welcher Status? Annahme, Diagnose, wartet auf Teile, in Arbeit, fertig oder übergeben.',
      needAmount: 'Bitte Beträge nennen, zum Beispiel «Teile 120, Arbeit 80».',
      needHours: 'Wie viele Stunden?',
      exists: 'Diesen Kunden gibt es schon: {0}',
      clash: 'Zu dieser Zeit gibt es schon einen Termin.',
      billed: 'Dieser Auftrag hat schon die Rechnung {0}.',
      customer: 'Kunde', phone: 'Telefon', address: 'Adresse', vehicle: 'Fahrzeug', date: 'Datum', time: 'Uhrzeit', note: 'Notiz',
      complaint: 'Beanstandung', status: 'Status', parts: 'Teile', labor: 'Arbeit', net: 'Netto', vat: 'MwSt 19 %',
      total: 'Gesamt', order: 'Auftrag',
      t_customer_create: 'Neuen Kunden anlegen?', t_appointment_create: 'Termin eintragen?',
      t_repair_create: 'Auftrag anlegen?', t_repair_status: 'Status des Auftrags ändern?',
      t_estimate_create: 'Kostenvoranschlag anlegen?', t_invoice_prepare: 'Rechnung zum Prüfen vorbereiten?',
      t_parts_search: 'Teilekatalog für dieses Fahrzeug öffnen?', t_diagnosis_save: 'Diagnose im Auftrag speichern?',
      codes: 'Fehlercodes', diagKeep: 'Wird beim Auftrag auf diesem Gerät gespeichert. Für alle Geräte der Werkstatt braucht es eine Erweiterung der Datenbank.',
      leave: 'Dabei wird diese Seite verlassen und das Gespräch endet.',
      review: 'Die Rechnung wird nur vorbereitet. Ausgestellt wird sie erst von Ihnen.',
      done: 'Erledigt: {0}', practice: 'Probe, nichts gespeichert: {0}',
      appts: 'Termine am {0}:', noAppts: 'Keine Termine am {0}.',
      repairs: 'Offene Aufträge ({0}):', unpaid: 'Offene Rechnungen ({0}), zusammen {1}:', low: 'Knapper Bestand ({0}):',
      laborCost: '{0} Std. × {1} = {2} netto, {3} mit 19 % MwSt. Stundensatz der Werkstatt, keine Herstellervorgabe.',
      report: 'Zeitraum {0}: {1} Rechnungen, Umsatz netto {2} (Teile {3}, Arbeit {4}), MwSt {5}, brutto {6}. Ausgaben netto {7}, Wareneinkauf netto {8}. Grobes Ergebnis {9}. Keine Steuerberatung, ohne Löhne und Abschreibungen.',
      st: { intake: 'Annahme', diag: 'Diagnose', wait_parts: 'Wartet auf Teile', working: 'In Arbeit', ready: 'Fertig', delivered: 'Übergeben' },
    },
    ar: {
      denied: 'ما عندك صلاحية لهالشي بهالورشة.',
      none: 'ما لقيت شي.',
      more: '… و{0} غيرهم',
      needVehicle: 'أي سيارة؟ اذكر رقم لوحة سيارة محفوظة.',
      needName: 'شو اسم الزبون؟',
      needWhen: 'إيمتى؟ اذكر التاريخ والساعة، مثلاً «بكرا 10:00».',
      badDate: 'هالتاريخ مو موجود. أي يوم قصدك؟',
      needRepair: 'ما في أمر إصلاح مفتوح لهالسيارة.',
      needStatus: 'أي حالة؟ استلام، تشخيص، انتظار قطع، جاري العمل، جاهز أو تم التسليم.',
      needAmount: 'اذكر المبالغ، مثلاً «قطع 120، أجرة 80».',
      needHours: 'كم ساعة؟',
      exists: 'هالزبون موجود: {0}',
      clash: 'في موعد بنفس الوقت.',
      billed: 'هالأمر إله فاتورة {0}.',
      customer: 'الزبون', phone: 'الهاتف', address: 'العنوان', vehicle: 'السيارة', date: 'التاريخ', time: 'الساعة', note: 'ملاحظة',
      complaint: 'الشكوى', status: 'الحالة', parts: 'قطع', labor: 'أجرة', net: 'الصافي', vat: 'ضريبة 19 %',
      total: 'المجموع', order: 'أمر الإصلاح',
      t_customer_create: 'أضيف زبون جديد؟', t_appointment_create: 'أسجّل الموعد؟',
      t_repair_create: 'أفتح أمر إصلاح؟', t_repair_status: 'أغيّر حالة الأمر؟',
      t_estimate_create: 'أعمل عرض سعر؟', t_invoice_prepare: 'أجهّز الفاتورة للمراجعة؟',
      t_parts_search: 'أفتح كتالوج القطع لهالسيارة؟', t_diagnosis_save: 'أحفظ التشخيص بأمر الإصلاح؟',
      codes: 'الأكواد', diagKeep: 'بينحفظ مع الأمر على هالجهاز. ليظهر على كل أجهزة الورشة لازم توسعة بقاعدة البيانات.',
      leave: 'رح تطلع من هالصفحة وتنتهي المحادثة.',
      review: 'الفاتورة بتتجهّز بس. الإصدار بيضل بإيدك.',
      done: 'تم: {0}', practice: 'تجربة، ما انحفظ شي: {0}',
      appts: 'مواعيد {0}:', noAppts: 'ما في مواعيد بتاريخ {0}.',
      repairs: 'أوامر مفتوحة ({0}):', unpaid: 'فواتير غير مدفوعة ({0})، مجموعها {1}:', low: 'مخزون ناقص ({0}):',
      laborCost: '{0} ساعة × {1} = {2} صافي، و{3} مع ضريبة 19 %. حسب سعر ساعة الورشة، مو وقت المصنّع.',
      report: 'الفترة {0}: {1} فاتورة، المبيعات صافي {2} (قطع {3}، أجرة {4})، الضريبة {5}، الإجمالي {6}. المصاريف صافي {7}، مشتريات البضاعة صافي {8}. النتيجة التقريبية {9}. مو استشارة ضريبية، وبدون الرواتب والاستهلاك.',
      st: { intake: 'استلام', diag: 'تشخيص', wait_parts: 'انتظار قطع', working: 'جاري العمل', ready: 'جاهز', delivered: 'تم التسليم' },
    },
    en: {
      denied: 'You do not have the right for this in this workshop.',
      none: 'Nothing found.',
      more: '… and {0} more',
      needVehicle: 'Which vehicle? Please give the plate of a saved vehicle.',
      needName: 'What is the customer\'s name?',
      needWhen: 'When? Please give date and time, for example "tomorrow 10:00".',
      badDate: 'This day does not exist. Which date do you mean?',
      needRepair: 'There is no open repair order for this vehicle.',
      needStatus: 'Which status? Intake, diagnosis, waiting for parts, working, ready or delivered.',
      needAmount: 'Please give amounts, for example "parts 120, labour 80".',
      needHours: 'How many hours?',
      exists: 'This customer already exists: {0}',
      clash: 'There is already an appointment at that time.',
      billed: 'This order already has invoice {0}.',
      customer: 'Customer', phone: 'Phone', address: 'Address', vehicle: 'Vehicle', date: 'Date', time: 'Time', note: 'Note',
      complaint: 'Complaint', status: 'Status', parts: 'Parts', labor: 'Labour', net: 'Net', vat: 'VAT 19 %',
      total: 'Total', order: 'Repair order',
      t_customer_create: 'Create the new customer?', t_appointment_create: 'Enter the appointment?',
      t_repair_create: 'Open a repair order?', t_repair_status: 'Change the order status?',
      t_estimate_create: 'Create the estimate?', t_invoice_prepare: 'Prepare the invoice for review?',
      t_parts_search: 'Open the parts catalogue for this vehicle?', t_diagnosis_save: 'Save the diagnosis in the repair order?',
      codes: 'Codes', diagKeep: 'Saved with the order on this device. Showing it on all devices of the workshop needs a database extension.',
      leave: 'This leaves the page and ends the conversation.',
      review: 'The invoice is only prepared. You issue it yourself.',
      done: 'Done: {0}', practice: 'Practice, nothing saved: {0}',
      appts: 'Appointments on {0}:', noAppts: 'No appointments on {0}.',
      repairs: 'Open orders ({0}):', unpaid: 'Unpaid invoices ({0}), together {1}:', low: 'Low stock ({0}):',
      laborCost: '{0} h × {1} = {2} net, {3} with 19 % VAT. The workshop\'s hourly rate, not a manufacturer time.',
      report: 'Period {0}: {1} invoices, net revenue {2} (parts {3}, labour {4}), VAT {5}, gross {6}. Expenses net {7}, goods purchased net {8}. Rough result {9}. No tax advice, without wages and depreciation.',
      st: { intake: 'Intake', diag: 'Diagnosis', wait_parts: 'Waiting for parts', working: 'Working', ready: 'Ready', delivered: 'Delivered' },
    },
  };
  const pack = (lang) => text[lang] || text.en;
  const fill = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => String(a[i]));
  const eur = (n) => (Math.round(Number(n || 0) * 100) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €';
  // Arabic digits, and amounts as written in Germany: 1.200,50 and 1.200 are twelve hundred, 100,50 has cents.
  const latin = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٫/g, ',');
  function num(s) {
    let v = latin(s).replace(/\s/g, '');
    if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(v)) v = v.replace(/\./g, '');
    else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(v)) v = v.replace(/,/g, '');
    return Number(v.replace(',', '.'));
  }
  const AMOUNT = '(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d+)?)';
  // The day of a timestamp in Germany. A plain date stays as it is.
  const dayOf = (v) => {
    const s = String(v || '');
    if (s.length <= 10) return s;
    const t = new Date(s);
    return Number.isNaN(t.getTime()) ? s.slice(0, 10) : t.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  };
  // "nicht fertig", "noch nicht bezahlt", "مو جاهز": the word that follows is denied.
  const NOT = '(?:nicht|noch nicht|kein\\w*|not|isn\'t|مو|مش|ما|غير|لسا مو|لسه مو)\\s+(?:ganz\\s+|quite\\s+)?';
  const plateKey = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9ÄÖÜ]/g, '');
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const round2 = (n) => Math.round(n * 100) / 100;
  function shift(iso, days) {
    const [y, m, d] = iso.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + days));
    return t.toISOString().slice(0, 10);
  }
  // ---- reading a command (simulation of the model's choice) ----
  const words = {
    create: /\bneu|anlegen|erstell|eintragen|buche|create|\badd\b|\bnew\b|\bbook\b|أضف|اضف|ضيف|سجّل|سجل|أنشئ|انشئ|اعمل|افتح|احجز|جهّز|جهز|vorbereit|prepare/,
    customer: /kund|customer|زبون|زباين|عميل/,
    vehicle: /fahrzeug|kennzeichen|vehicle|\bcar\b|\bauto\b|سيار|لوحة/,
    appointment: /termin|appointment|موعد|مواعيد/,
    repair: /auftrag|aufträge|reparatur|repair|أمر|امر|أوامر|اوامر|تصليح|إصلاح|اصلاح/,
    estimate: /angebot|kostenvoranschlag|estimate|quote|عرض سعر|عرض أسعار|تسعيرة/,
    invoice: /rechnung|invoice|فاتور|فواتير/,
    unpaid: /offen|unbezahlt|unpaid|غير مدفوع|مو مدفوع|مش مدفوع|مفتوحة/,
    stock: /lager|bestand|stock|inventory|مخزون|مستودع/,
    low: /niedrig|knapp|mindest|\blow\b|ناقص|نقص|قليل/,
    report: /bericht|umsatz|gewinn|report|revenue|profit|تقرير|أرباح|ارباح|مبيعات|ربح/,
    labor: /arbeitslohn|lohn|arbeitszeit|arbeit|labou?r|أجرة|اجرة|أجور|اجور/,
    parts: /ersatzteil|teile|katalog|\bparts?\b|قطع|قطعة|كتالوج/,
  };
  const statusWords = [
    ['wait_parts', /wartet auf teile|teile fehlen|waiting for parts|انتظار قطع|ناطر قطع/],
    ['delivered', /übergeben|ausgeliefert|abgeholt|delivered|تم التسليم|مسلّم|مسلم|انسلمت/],
    ['ready', /fertig|ready|جاهز|خلص/],
    ['diag', /diagnose|diagnosis|تشخيص/],
    ['working', /in arbeit|working|جاري العمل|عم نشتغل|قيد العمل/],
    ['intake', /annahme|intake|استلام/],
  ];
  // A day that exists: 31.02. is none.
  const real = (iso) => {
    const [y, m, d] = iso.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  };
  // future: the wish creates something, so a day without a year is the next one that comes (02.01. said on 31.12.).
  function when(low, today, future) {
    let date = null, rest = low, bad = false;
    const iso = low.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/), dm = low.match(/\b(\d{1,2})\.(\d{1,2})\.(20\d\d)?/);
    if (iso) {
      date = iso[0];
      rest = low.replace(iso[0], ' ');
    } else if (dm) {
      const day = '-' + dm[2].padStart(2, '0') + '-' + dm[1].padStart(2, '0');
      let year = Number(dm[3] || today.slice(0, 4));
      // Without a year: the nearest such day. Never silently eleven months back or ahead.
      if (!dm[3]) {
        const gap = (Date.parse(year + day + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5;
        if (future ? gap < 0 : gap > 183) year += future ? 1 : -1;
        else if (!future && gap < -183) year += 1;
      }
      date = year + day;
      rest = low.replace(dm[0], ' ');
    } else if (/vorgestern|day before yesterday|[اأ]ول مبارح|[اأ]ول [اأ]مس/.test(low)) date = shift(today, -2);
    else if (/gestern|yesterday|مبارح|امبارح|[اأ]مس|البارح/.test(low)) date = shift(today, -1);
    else if (/übermorgen|after tomorrow|بعد بكر|بعد غد/.test(low)) date = shift(today, 2);
    else if (/morgen|tomorrow|بكرا|بكرة|بكره|غدا|غداً/.test(low)) date = shift(today, 1);
    else if (/heute|today|اليوم/.test(low)) date = today;
    const hm = rest.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/), h = rest.match(/(?:\bum|\bat|الساعة|ساعة)\s*([01]?\d|2[0-3])(?!\d)/) || rest.match(/\b([01]?\d|2[0-3])\s*(?:uhr|o'clock|[ap]m)\b/);
    let hour = hm ? Number(hm[1]) : h ? Number(h[1]) : null;
    // "3 العصر", "8 abends", "3 pm": the afternoon. In a workshop a bare 1 to 6 is the afternoon too, nobody comes at three at night.
    const late = /nachmittag|abend|\bpm\b|p\.m\.|العصر|عصر|بعد الظهر|الظهر|المسا|مساء|المغرب|بالليل/.test(rest), early = /morgens|früh|vormittag|\bam\b|a\.m\.|الصبح|صباح|الفجر/.test(rest);
    if (hour !== null && hour < 12 && !early && (late || (!hm && hour >= 1 && hour <= 6))) hour += 12;
    const time = hour === null ? null : String(hour).padStart(2, '0') + ':' + (hm ? hm[2] : '00');
    if (date && !real(date)) {
      date = null;
      bad = true;
    }
    return { date, time, bad };
  }
  // The free text after a colon ("…: oil change"). The colon of a time (10:30) does not count.
  function after(raw) {
    const at = raw.search(/:(?!\d\d)/);
    return at < 0 ? '' : raw.slice(at + 1).trim();
  }
  // rows = the workshop's own customers, vehicles and repairs, used to recognise names and plates.
  // A long sentence that only happens to contain "car", "customer" or "repair" is a question for the assistant,
  // not a search of the workshop's records (found in the first live test, 23.12.2026).
  function parse(raw, rows, today) {
    const hit = command(raw, rows, today), a = hit?.args;
    if (!hit || String(raw).trim().split(/\s+/).length <= 6) return hit;
    const loose = (hit.tool === 'vehicle_find' && !a.vehicleId) || (hit.tool === 'customer_find' && !(rows.customers || []).some((c) => c.name === a.query)) ||
      (hit.tool === 'diagnose' && !a.codes.length) || (hit.tool === 'parts_search' && !a.vehicleId) ||
      hit.tool === 'stock_find' || hit.tool === 'repair_list';
    return loose ? null : hit;
  }
  function command(raw, rows, today) {
    raw = String(raw || '').trim();
    if (!raw || raw.length > 1000) return null;
    raw = latin(raw);
    const low = raw.toLowerCase(), has = (k) => words[k].test(low), key = plateKey(raw);
    const denied = (re) => new RegExp(NOT + '(?:' + re.source + ')').test(low);
    const vehicle = (rows.vehicles || []).filter((v) => plateKey(v.plate).length >= 4 && key.includes(plateKey(v.plate)))
      .sort((a, b) => plateKey(b.plate).length - plateKey(a.plate).length)[0];
    const customer = (rows.customers || []).filter((c) => String(c.name || '').trim().length >= 3 && low.includes(String(c.name).trim().toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length)[0];
    const vehicleId = vehicle?.id || '', t = when(low, today, has('create'));
    const hours = low.match(/(\d+(?:[.,]\d+)?)\s*(?:stunden|stunde|std\b|h\b|hours?|ساعات|ساعة)/);
    // "Nicht fertig" names no new status: Maxi asks which one instead of marking the order ready.
    const named = statusWords.find(([, re]) => re.test(low)), status = named && denied(named[1]) ? 'unclear' : named?.[0];
    // Trouble codes win over everything else: "P0171 HH-AB 123 STFT +15".
    const D = W.WP.MaxiDiagnose, codes = D ? D.readCodes(raw) : [];
    if (codes.length) return { tool: 'diagnose', args: { codes, vehicleId, text: raw.slice(0, 500) } };
    if (D && !has('repair') && /fehlercode|fehlerspeicher|\bdtc\b|diagnos|fault code|trouble code|تشخيص|كود عطل|أكواد|اكواد/.test(low)) {
      return { tool: 'diagnose', args: { codes: [], vehicleId, text: raw.slice(0, 500) } };
    }
    if (hours && has('labor') && !has('estimate')) return { tool: 'labor_cost', args: { hours: num(hours[1]) } };
    if (has('report')) {
      const before = /letzt|vorig|vergangen|last|previous|الماضي|الماضية|السابق|السابقة|الفايت|الفايتة/.test(low);
      const period = /jahr|year|سنة|السنة|عام/.test(low) ? (before ? 'lastYear' : 'year') : before ? 'last' : 'month';
      return { tool: 'report', args: { period } };
    }
    if (has('estimate') && has('create')) {
      const parts = low.match(new RegExp('(?:teile|parts|قطع)\\D{0,12}?' + AMOUNT)), labor = low.match(new RegExp('(?:arbeit|lohn|labou?r|أجرة|اجرة|أجور|اجور)\\D{0,12}?' + AMOUNT));
      return { tool: 'estimate_create', args: { vehicleId, parts: parts ? num(parts[1]) : 0, labor: labor ? num(labor[1]) : 0 } };
    }
    if (has('invoice')) {
      if (has('unpaid') && !has('create')) return { tool: 'invoice_unpaid', args: {} };
      if (has('create')) return { tool: 'invoice_prepare', args: { vehicleId } };
    }
    if (has('appointment')) {
      if (has('create')) return { tool: 'appointment_create', args: { vehicleId, date: t.date, time: t.time, note: after(raw), ...(t.bad ? { badDate: true } : {}) } };
      return { tool: 'appointment_list', args: { date: t.date || today, ...(t.bad ? { badDate: true } : {}) } };
    }
    if (has('repair')) {
      if (status && !has('create')) return { tool: 'repair_status', args: { vehicleId, status } };
      if (has('create')) return { tool: 'repair_create', args: { vehicleId, complaint: after(raw) } };
      return { tool: 'repair_list', args: {} };
    }
    if (has('customer')) {
      if (has('create')) {
        const m = raw.match(/(?:kunden?|kundin|customer|زبون|عميل)\s*:?\s*(.*)$/i), phone = raw.match(/\+?\d[\d /-]{5,}\d/);
        const name = (m ? m[1] : '').split(/[,;\n]|\s(?:tel\.?|telefon|phone|handy|mobil|هاتف|رقم|موبايل|تلفون)(?=[\s:]|$)/i)[0]
          .replace(/^(?:(?:anlegen|neu|new|add|جديد)\b\s*:?\s*)+/i, '').replace(/\+?\d[\d /-]{5,}\d.*/, '').trim();
        const email = raw.match(/[^\s,;:]+@[^\s,;]+\.[a-z]{2,}/i), address = raw.match(/(?:adresse|anschrift|address|العنوان|عنوان)\s*:?\s*([^;\n]+)/i);
        return {
          tool: 'customer_create',
          args: {
            name: name.replace(/\s*(?:mail|e-mail|adresse|anschrift|address)$/i, ''),
            phone: phone ? phone[0].trim() : '',
            ...(email ? { email: email[0] } : {}),
            ...(address ? { address: address[1].trim().slice(0, 200) } : {}),
          },
        };
      }
      const q = customer ? customer.name : raw.replace(/.*(?:kunden?|kundin|customer|زبون|عميل)\s*:?/i, '').trim();
      return { tool: 'customer_find', args: { query: q } };
    }
    if (has('stock')) {
      if (has('low')) return { tool: 'stock_low', args: {} };
      return { tool: 'stock_find', args: { query: after(raw) || raw.replace(/.*(?:lager|bestand|stock|inventory|مخزون|مستودع)\s*/i, '').trim() } };
    }
    if (has('parts') && (vehicle || has('create') || /such|find|search|ابحث|دور|بدي|brauch/.test(low))) return { tool: 'parts_search', args: { vehicleId } };
    if (vehicle || has('vehicle')) return { tool: 'vehicle_find', args: { vehicleId, query: vehicle ? '' : raw.replace(/.*(?:fahrzeug|kennzeichen|vehicle|car|auto|سيارة|السيارة|لوحة)\s*:?/i, '').trim() } };
    return null;
  }
  // ---- helpers on the workshop's rows ----
  const open = (r) => !['delivered', 'done', 'closed'].includes(r.status);
  const label = (v) => v ? [v.plate || v.vin, v.make, v.model].filter(Boolean).join(' · ') : '';
  function list(p, head, rows, line) {
    const shown = rows.slice(0, 8).map(line);
    if (rows.length > 8) shown.push(fill(p.more, rows.length - 8));
    return [head, ...shown].join('\n');
  }
  function range(period, today) {
    const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
    if (period === 'year' || period === 'lastYear') {
      const year = period === 'year' ? y : y - 1;
      return [year + '-01-01', year + '-12-31', String(year)];
    }
    const d = period === 'last' ? new Date(Date.UTC(y, m - 2, 1)) : new Date(Date.UTC(y, m - 1, 1));
    const from = d.toISOString().slice(0, 10), to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    return [from, to, from.slice(5, 7) + '/' + from.slice(0, 4)];
  }
  const within = (date, from, to) => dayOf(date) >= from && dayOf(date) <= to;
  const allowed = (tool, ctx) =>
    !!tools[tool] && ctx.can(tools[tool].section) === true && (!tools[tool].write || tools[tool].staff === true || ctx.canEdit === true);
  // ---- plan: reads only. Returns an answer, a question back, or a card the user must confirm. ----
  function planRaw(intent, ctx) {
    const p = pack(ctx.lang), a = intent.args || {}, tool = intent.tool, rows = (n) => ctx.store.rows(n);
    const say = (s) => ({ type: 'answer', text: s }), ask = (s) => ({ type: 'ask', text: s });
    if (!allowed(tool, ctx)) return { type: 'denied', text: p.denied };
    const vehicle = a.vehicleId ? rows('vehicles').find((v) => v.id === a.vehicleId) : null;
    const owner = (v) => rows('customers').find((c) => c.id === v?.customerId)?.name || '';
    // fields: what the user can correct on the card before saving, [name of the value, label, kind]
    const card = (lines, extra = '', fields = []) => ({
      type: 'confirm',
      fields: fields.map(([key, name, kind]) => ({ key, name, kind: kind || 'text', value: a[key] || '' })),
      title: p['t_' + tool],
      lines: lines.filter((l) => l[1] !== '' && l[1] != null).map((l) => l[0] + ': ' + l[1]),
      note: extra,
      action: { tool, args: a },
    });
    switch (tool) {
      case 'customer_find': {
        const q = String(a.query || '').toLowerCase(), qd = digits(a.query);
        const hits = rows('customers').filter((c) => q && (String(c.name || '').toLowerCase().includes(q) || (qd.length >= 4 && digits(c.phone).includes(qd))));
        return say(hits.length ? list(p, p.customer + ':', hits, (c) => '• ' + [c.name, c.phone].filter(Boolean).join(' · ')) : p.none);
      }
      case 'customer_create': {
        if (!a.name) return ask(p.needName);
        const twin = rows('customers').find((c) => String(c.name || '').trim().toLowerCase() === a.name.toLowerCase() || (digits(a.phone).length >= 6 && digits(c.phone) === digits(a.phone)));
        if (twin) return say(fill(p.exists, [twin.name, twin.phone].filter(Boolean).join(' · ')));
        return card([], '', [['name', p.customer], ['phone', p.phone, 'tel'], ['email', 'E-Mail', 'email'], ['address', p.address]]);
      }
      case 'vehicle_find': {
        const q = plateKey(a.query), hits = vehicle ? [vehicle] : rows('vehicles').filter((v) => q.length >= 2 && (plateKey(v.plate).includes(q) || plateKey(v.make + v.model).includes(q)));
        return say(hits.length ? list(p, p.vehicle + ':', hits, (v) => '• ' + [label(v), owner(v), v.km ? v.km + ' km' : '', v.vin ? 'FIN ' + v.vin : '', v.hsn && v.tsn ? 'HSN/TSN ' + v.hsn + '/' + v.tsn : '', v.engine, v.engine_displacement_cm3 ? v.engine_displacement_cm3 + ' cm³' : '', v.engine_power_kw ? v.engine_power_kw + ' kW' : '', v.fuel_type].filter(Boolean).join(' · ')) : p.none);
      }
      case 'appointment_list': {
        if (a.badDate) return ask(p.badDate);
        const hits = rows('appointments').filter((x) => x.date === a.date).sort((x, y) => String(x.time).localeCompare(String(y.time)));
        if (!hits.length) return say(fill(p.noAppts, a.date));
        return say(list(p, fill(p.appts, a.date), hits, (x) => '• ' + [x.time, label(rows('vehicles').find((v) => v.id === x.vehicleId)), x.note].filter(Boolean).join(' · ')));
      }
      case 'appointment_create': {
        if (!vehicle) return ask(p.needVehicle);
        if (a.badDate) return ask(p.badDate);
        if (!a.date || !a.time) return ask(p.needWhen);
        if (rows('appointments').some((x) => x.date === a.date && x.time === a.time && x.tech === ctx.mechanic)) return say(p.clash);
        return card([[p.vehicle, label(vehicle)], [p.customer, owner(vehicle)], [p.date, a.date], [p.time, a.time], [p.note, a.note]]);
      }
      case 'repair_list': {
        const hits = rows('repairs').filter(open);
        return say(hits.length ? list(p, fill(p.repairs, hits.length), hits, (r) => '• ' + [label(rows('vehicles').find((v) => v.id === r.vehicleId)), p.st[r.status] || r.status, r.complaint].filter(Boolean).join(' · ')) : p.none);
      }
      case 'repair_create':
        if (!vehicle) return ask(p.needVehicle);
        return card([[p.vehicle, label(vehicle)], [p.customer, owner(vehicle)], [p.complaint, a.complaint]]);
      case 'repair_status':
      case 'invoice_prepare': {
        if (!vehicle) return ask(p.needVehicle);
        const r = rows('repairs').filter((x) => x.vehicleId === vehicle.id && open(x)).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0];
        if (!r) return say(p.needRepair);
        a.repairId = r.id;
        if (tool === 'repair_status') {
          if (!p.st[a.status]) return ask(p.needStatus);
          return card([[p.vehicle, label(vehicle)], [p.order, r.complaint || r.number || ''], [p.status, (p.st[r.status] || r.status) + ' → ' + p.st[a.status]]]);
        }
        const bill = rows('invoices').find((x) => x.repairId === r.id && x.number && x.lifecycle !== 'draft' && x.status !== 'storno' && !x.stornoOf);
        if (bill) return say(fill(p.billed, bill.number));
        return card([[p.vehicle, label(vehicle)], [p.order, r.complaint || r.number || '']], p.review + ' ' + p.leave);
      }
      case 'estimate_create': {
        if (!(a.parts > 0) && !(a.labor > 0)) return ask(p.needAmount);
        const net = round2(a.parts + a.labor);
        return card([[p.vehicle, label(vehicle)], [p.parts, eur(a.parts)], [p.labor, eur(a.labor)], [p.net, eur(net)], [p.vat, eur(net * 0.19)], [p.total, eur(net * 1.19)]]);
      }
      case 'invoice_unpaid': {
        // What is still open after part payments, not the full amount of the invoice.
        const open = (x) => W.WP?.Payments ? W.WP.Payments.balance(x).openAmount : x.paid || x.status === 'storno' ? 0 : Number(x.total || 0);
        const hits = ctx.issued().filter((x) => open(x) > 0);
        return say(hits.length ? list(p, fill(p.unpaid, hits.length, eur(hits.reduce((s, x) => s + Math.round(open(x) * 100), 0) / 100)), hits, (x) => '• ' + [x.number, String(x.date || '').slice(0, 10), eur(open(x))].join(' · ')) : p.none);
      }
      case 'stock_find': {
        const q = String(a.query || '').toLowerCase();
        const hits = rows('inventory').filter((i) => q && (String(i.name || '').toLowerCase().includes(q) || String(i.sku || '').toLowerCase().includes(q) || String(i.ean || '') === q || String(i.maker || '').toLowerCase().includes(q)));
        return say(hits.length ? list(p, p.parts + ':', hits, (i) => '• ' + [i.sku, i.name, '× ' + Number(i.qty || 0), i.loc && '📍 ' + i.loc].filter(Boolean).join(' · ')) : p.none);
      }
      case 'stock_low': {
        // A set minimum of 0 stays 0, only an empty one is 3.
        const least = (i) => i.minQty === undefined || i.minQty === null || i.minQty === '' || !(Number(i.minQty) >= 0) ? 3 : Number(i.minQty);
        const hits = rows('inventory').filter((i) => Number(i.qty || 0) <= least(i));
        return say(hits.length ? list(p, fill(p.low, hits.length), hits, (i) => '• ' + [i.sku, i.name, '× ' + Number(i.qty || 0)].filter(Boolean).join(' · ')) : p.none);
      }
      case 'labor_cost': {
        if (!(a.hours > 0) || a.hours > 200) return ask(p.needHours);
        const net = round2(a.hours * ctx.hourlyRate);
        return say(fill(p.laborCost, String(a.hours).replace('.', ','), eur(ctx.hourlyRate), eur(net), eur(net * 1.19)));
      }
      case 'report': {
        const [from, to, name] = range(a.period, ctx.today), sum = (l, f) => round2(l.reduce((s, x) => s + Number(f(x) || 0), 0));
        const inv = ctx.issued().filter((x) => within(x.date, from, to));
        const net = sum(inv, (x) => x.net), gross = sum(inv, (x) => x.total);
        // Booked only, like the tax book: no discarded or unchecked purchase, no cash expense the till has not signed.
        const booked = (x) => !x.cashPending && !x.original?.review && !x.original?.void;
        const exp = sum(rows('expenses').filter((x) => booked(x) && within(x.date, from, to)), (x) => x.net_amount ?? x.amount);
        const buy = sum(rows('purchases').filter((x) => booked(x) && within(x.date, from, to)), (x) => x.subtotal ?? x.total_amount);
        return say(fill(p.report, name, inv.length, eur(net), eur(sum(inv, (x) => x.parts)), eur(sum(inv, (x) => x.labor)), eur(gross - net), eur(gross), eur(exp), eur(buy), eur(net - exp - buy)));
      }
      case 'parts_search':
        if (!vehicle) return ask(p.needVehicle);
        return card([[p.vehicle, label(vehicle)]], p.leave);
      case 'diagnose': {
        const D = W.WP.MaxiDiagnose;
        if (!a.codes.length) return ask(D.text(ctx.lang).needCodes);
        const d = D.analyse({ codes: a.codes, text: a.text, vehicle, lang: ctx.lang });
        const out = say(D.report(d, ctx.lang, { tecrmi: ctx.tecrmi === true }));
        out.say = [...d.known.map((k) => k.meaning), d.causes[0]?.text || ''].filter(Boolean).join('. ');
        const r = vehicle && rows('repairs').filter((x) => x.vehicleId === vehicle.id && open(x)).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0];
        if (r) out.follow = { tool: 'diagnosis_save', args: { vehicleId: vehicle.id, repairId: r.id, entry: D.summary(d, ctx.lang) } };
        return out;
      }
      case 'diagnosis_save': {
        const r = rows('repairs').find((x) => x.id === a.repairId);
        if (!r || !a.entry || !Array.isArray(a.entry.codes)) return say(p.needRepair);
        return card([[p.vehicle, label(vehicle)], [p.order, r.complaint || r.number || ''], [p.codes, a.entry.codes.join(' ')]], p.diagKeep);
      }
    }
    return null;
  }
  // ---- apply: only after the user's confirmation. Checks the rights again, then writes through the store. ----
  function applyRaw(action, ctx) {
    const p = pack(ctx.lang), a = action.args, tool = action.tool, rows = (n) => ctx.store.rows(n);
    if (!allowed(tool, ctx)) return { ok: false, text: p.denied };
    const vehicle = a.vehicleId ? rows('vehicles').find((v) => v.id === a.vehicleId) : null;
    const done = (what) => ({ ok: true, text: fill(ctx.practice ? p.practice : p.done, what) });
    switch (tool) {
      case 'customer_create': {
        const c = { id: ctx.newId('c'), companyId: ctx.companyId, type: 'person', salutation: '', name: a.name, contact: a.name, companyName: '', country: 'DE', taxId: '', phone: a.phone || '', email: a.email || '', address: a.address || '', kdNr: ctx.kdNr() };
        ctx.store.add('customers', c, a.name);
        return { ...done(p.customer + ' ' + a.name), customerId: c.id };
      }
      case 'appointment_create': {
        if (!vehicle) return { ok: false, text: p.needVehicle };
        if (rows('appointments').some((x) => x.date === a.date && x.time === a.time && x.tech === ctx.mechanic)) return { ok: false, text: p.clash };
        const row = { id: ctx.newId('ap'), companyId: ctx.companyId, vehicleId: vehicle.id, customerId: vehicle.customerId || '', date: a.date, time: a.time, tech: ctx.mechanic, note: a.note || '', status: 'confirmed' };
        ctx.store.add('appointments', row, a.date + ' ' + a.time);
        return done(a.date + ' ' + a.time + ' · ' + label(vehicle));
      }
      case 'repair_create': {
        if (!vehicle) return { ok: false, text: p.needVehicle };
        const complaint = a.complaint || '-';
        const row = { id: ctx.newId('r'), companyId: ctx.companyId, vehicleId: vehicle.id, complaint, description: complaint, jobs: [], parts: [], photos: [], tech: ctx.userName, hours: 1, status: 'intake', km: vehicle.km || '', fuel: 'half', date: ctx.today, number: ctx.orderNumber() };
        ctx.store.add('repairs', row, label(vehicle));
        return done(p.order + ' · ' + label(vehicle));
      }
      case 'repair_status': {
        const r = rows('repairs').find((x) => x.id === a.repairId);
        if (!r || !p.st[a.status]) return { ok: false, text: p.needRepair };
        ctx.store.status(r, a.status);
        return done(p.status + ' ' + p.st[a.status]);
      }
      case 'estimate_create': {
        const net = round2(a.parts + a.labor);
        const row = { id: ctx.newId('e'), companyId: ctx.companyId, vehicleId: vehicle?.id || '', parts: a.parts, labor: a.labor, discount: 0, tax: 19, net, total: round2(net * 1.19), date: ctx.now, fee: 0, number: ctx.estimateNumber?.() || '' };
        ctx.store.add('estimates', row, eur(row.total));
        return done(eur(row.total));
      }
      case 'invoice_prepare':
        if (!rows('repairs').some((x) => x.id === a.repairId)) return { ok: false, text: p.needRepair };
        ctx.store.invoice(a.repairId);
        return done(p.t_invoice_prepare.replace(/\?|؟/, ''));
      case 'parts_search':
        if (!vehicle) return { ok: false, text: p.needVehicle };
        ctx.store.catalogue(vehicle.id);
        return done(label(vehicle));
      case 'diagnosis_save': {
        if (!rows('repairs').some((x) => x.id === a.repairId) || !a.entry) return { ok: false, text: p.needRepair };
        const e = a.entry;
        ctx.store.diagnosis({ id: ctx.newId('dg'), companyId: ctx.companyId, repairId: a.repairId, at: ctx.now, by: ctx.userName, codes: e.codes, meanings: e.meanings, causes: e.causes, confidence: e.confidence, source: e.source });
        return done(p.codes + ' ' + e.codes.join(' '));
      }
    }
    return { ok: false, text: p.denied };
  }
  // In Arabic text amounts, dates and plates keep their left-to-right order (10:30, 2026-12-23, 250,00 €).
  const isolate = (t) => String(t).replace(/\d[\d.]*,\d\d €|\b20\d\d-\d\d-\d\d\b|\b\d\d\/20\d\d\b/g, '\u2066$&\u2069');
  function shown(result, ctx) {
    if (!result || ctx.lang !== 'ar') return result;
    for (const key of ['text', 'title', 'note']) if (result[key]) result[key] = isolate(result[key]);
    if (result.lines) result.lines = result.lines.map(isolate);
    return result;
  }
  const plan = (intent, ctx) => shown(planRaw(intent, ctx), ctx), apply = (action, ctx) => shown(applyRaw(action, ctx), ctx);
  const empty = (result, lang) => result.type === 'answer' && result.text === pack(lang).none;
  WP.MaxiActions = { tools, parse, plan, apply, empty };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiActions;
})(typeof window !== 'undefined' ? window : globalThis);
