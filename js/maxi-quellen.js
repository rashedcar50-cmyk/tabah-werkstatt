// Where Maxi's technical knowledge comes from. Today: the built-in standard OBD-II codes and a free web search the
// mechanic opens himself. TecRMI (manufacturer times, values, diagrams) is prepared and stays off until the workshop
// has the licence: then WP.TECRMI_OPEN is set and the Teiltool server answers /wp/tecrmi (branch tecrmi-adapter).
(function (W) {
  const WP = W.WP = W.WP || {};
  const API = 'https://teiltool-fahrzeugsuche.onrender.com';
  const modules = ['arbeitswerte', 'wartung', 'einstelldaten', 'reparaturanleitungen', 'grafik', 'schaltplaene'];
  const open = () => WP.TECRMI_OPEN === true;
  const status = () => [{ id: 'obd', on: true }, { id: 'web', on: true }, { id: 'tecrmi', on: open() }];
  // Asks the Teiltool server with the user's own session. Off: no request at all.
  async function tecrmi(module, typeId, lang, token, send = W.fetch) {
    if (!open()) return { configured: false };
    if (!modules.includes(module) || !/^\d{1,9}$/.test(String(typeId)) || !token) return { error: 'input' };
    try {
      const r = await send(API + '/wp/tecrmi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ modul: module, typ: String(typeId), sprache: lang || 'de' }),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data) return { error: (data && data.error) || 'server' };
      return data;
    } catch {
      return { error: 'network' };
    }
  }
  WP.MaxiSources = { modules, status, tecrmi, open };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiSources;
})(typeof window !== 'undefined' ? window : globalThis);
