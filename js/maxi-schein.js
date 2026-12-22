// Registration paper in the conversation (owner 23.12.2026): the user sends the picture and says or writes
// "register customer and vehicle". The program's own reader (js/ocr.js) reads it, Maxi shows what it read, and after
// the user's yes the usual save with the usual matching runs (js/schein-wizard.js, js/schein-engine.js): a vehicle
// is recognised by its VIN, a customer never by the name alone.
(function (W) {
  const WP = W.WP = W.WP || {};
  // The paper itself is named, or a vehicle is to be registered. "New customer: Max Muster" stays an ordinary command.
  const PAPER = /schein|zulassung|registration\s+paper|ورق|استمار/i, VERB = /anlegen|aufnehmen|erfass|registrier|register|add\b|سج[ّ]?ل|تسجيل|جديد/i;
  const CAR = /fahrzeug|auto\b|wagen|vehicle|car\b|سيار/i;
  const wants = (text) => PAPER.test(String(text || '')) || (VERB.test(String(text || '')) && CAR.test(String(text || '')));
  const s = (v) => v == null ? '' : String(v).trim();
  // The reader's answer -> the fields the save expects. Everything else of the reading is passed on unchanged.
  function form(ai) {
    const out = {};
    for (const [key, value] of Object.entries(ai || {})) if (typeof value === 'string' || typeof value === 'number') out[key] = s(value);
    return Object.assign(out, {
      owner_name: s(ai.owner_name || ai.holder), address: s(ai.address), license_plate: s(ai.license_plate || ai.plate),
      vin: s(ai.vin).toUpperCase(), hsn: s(ai.hsn), tsn: s(ai.tsn).toUpperCase(), brand: s(ai.brand || ai.make), model: s(ai.model),
      first_registration: s(ai.first_registration), year: s(ai.year),
    });
  }
  // Enough to save: a vehicle needs its VIN or its plate.
  const usable = (f) => !!(f.vin || f.license_plate);
  // Known vehicle only by VIN; known customer only with a strong match (name plus address or tax number).
  function decide(f, customers, vehicles, engine) {
    const match = engine.findVehicleMatch(f.vin, f.license_plate, vehicles), known = match && match.strong;
    const best = engine.findCustomerCandidates({ name: f.owner_name, address: f.address }, customers)[0];
    const owner = known && customers.find((c) => c.id === known.customerId);
    const customer = owner || (best && best.score >= 70 ? best.customer : null);
    return {
      vehicleDecision: known ? { mode: 'update', id: known.id } : { mode: 'new' },
      customerDecision: customer ? { mode: 'existing', id: customer.id } : { mode: 'new' },
      customer, vehicle: known || null,
    };
  }
  WP.MaxiSchein = { wants, form, usable, decide };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiSchein;
})(typeof window !== 'undefined' ? window : globalThis);
