// Conversations with Maxi for the workshop owner (owner 23.12.2026): who asked what, the answer, the web sources and
// the photos, kept 90 days in public.maxi_log (migration 0035). Everyone may read the own entries.
(function (W) {
  const WP = W.WP = W.WP || {};
  const ICON = { text: '✍️', voice: '💬', photo: '📷', work: '⚙️' }, PAGE = 30;
  const client = () => W.supabaseClient;
  // Never holds up the conversation: a failed entry is only noted in the console.
  async function write(company, row) {
    try {
      const entry = {
        company_id: company,
        channel: row.channel,
        question: String(row.question || '').slice(0, 4000),
        answer: String(row.answer || '').slice(0, 12000),
        sources: (row.sources || []).slice(0, 10).map((s) => ({ url: String(s.url).slice(0, 1000), title: String(s.title || '').slice(0, 160) })),
      };
      if (row.photo) entry.photo = row.photo;
      const { error } = await client().from('maxi_log').insert(entry);
      if (error) W.console?.warn('maxi log', error.code || error.message);
    } catch (e) {
      W.console?.warn('maxi log', e?.message);
    }
  }
  // o: company, T(key), add(parent, tag, text, class), locale, owner, sources(box, list), alive()
  async function show(box, o) {
    let user = '', rows = 0;
    box.replaceChildren();
    o.add(box, 'strong', o.T('logTitle'));
    o.add(box, 'small', o.T(o.owner ? 'logOwner' : 'logNote'));
    const pick = o.owner ? o.add(box, 'select', '') : null, list = o.add(box, 'div', '', 'wai-plans');
    const more = o.add(box, 'button', o.T('logMore'), 'btn ghost');
    more.hidden = true;
    if (pick) {
      o.add(pick, 'option', o.T('logAll')).value = '';
      pick.setAttribute('aria-label', o.T('logAll'));
      const { data } = await Promise.resolve(client().rpc('wp_staff_directory', { p_company: o.company })).catch(() => ({}));
      if (!o.alive()) return;
      for (const m of data || []) o.add(pick, 'option', m.display_name || m.role).value = m.user_id;
      pick.onchange = () => {
        user = pick.value;
        rows = 0;
        list.replaceChildren();
        load();
      };
    }
    more.onclick = () => load();
    function entry(x) {
      const row = o.add(list, 'div', '', 'wai-plan');
      const when = new Date(x.at).toLocaleString(o.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      o.add(row, 'small', ICON[x.channel] + (x.has_photo && x.channel !== 'photo' ? ' 📷' : '') + ' ' + when + ' · ' + x.user_name);
      const open = o.add(row, 'button', x.question.slice(0, 160) || x.answer.slice(0, 160) || '…', 'wai-logrow'), body = o.add(row, 'div', '', 'wai-logbody');
      open.setAttribute('aria-expanded', 'false');
      body.hidden = true;
      open.onclick = async () => {
        body.hidden = !body.hidden;
        open.setAttribute('aria-expanded', String(!body.hidden));
        if (body.hidden || body.childElementCount) return;
        if (x.question.length > 160) o.add(body, 'div', x.question, 'wai-q');
        if (x.answer) o.add(body, 'div', x.answer, 'wai-a');
        const links = o.add(body, 'div', '', 'wai-refs');
        o.sources(links, x.sources);
        if (!x.has_photo) return;
        const { data } = await client().from('maxi_log').select('photo').eq('id', x.id).maybeSingle();
        if (!o.alive() || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data?.photo || '')) return;
        const picture = o.add(body, 'img', '', 'wai-logpic');
        picture.src = data.photo;
        picture.alt = o.T('camera');
      };
    }
    async function load() {
      more.hidden = true;
      let q = client().from('maxi_log').select('id,at,user_id,user_name,channel,question,answer,sources,has_photo').eq('company_id', o.company);
      if (user) q = q.eq('user_id', user);
      const mine = user, { data, error } = await q.order('at', { ascending: false }).range(rows, rows + PAGE - 1);
      if (!o.alive() || mine !== user) return;
      if (error) {
        o.add(list, 'small', o.T('logFail'));
        return;
      }
      for (const x of data || []) entry(x);
      rows += (data || []).length;
      more.hidden = (data || []).length < PAGE;
      if (!rows) o.add(list, 'small', o.T('logEmpty'));
    }
    await load();
  }
  // Memory (owner 23.12.2026): what this person and Maxi talked about before, on any device. Own entries only.
  const line = (x, most) => '[' + String(x.at).slice(0, 16).replace('T', ' ') + (x.has_photo ? ' photo' : '') + '] User: ' + String(x.question).slice(0, 300) + (x.answer ? '\nMaxi: ' + String(x.answer).slice(0, most) : '');
  const own = (company, user) => client().from('maxi_log').select('at,question,answer,has_photo').eq('company_id', company).eq('user_id', user);
  async function recent(company, user) {
    try {
      const { data } = await own(company, user).order('at', { ascending: false }).range(0, 39);
      const rows = (data || []).reverse();
      return { rows, lines: rows.map((x) => line(x, x.has_photo ? 1500 : 500)) };
    } catch {
      return { rows: [], lines: [] };
    }
  }
  async function find(company, user, words) {
    const list = [...new Set(String(words).match(/[\p{L}\p{N}]{3,30}/gu) || [])].slice(0, 4), rows = new Map();
    try {
      for (const w of list) {
        const { data } = await own(company, user).or('question.ilike.*' + w + '*,answer.ilike.*' + w + '*').order('at', { ascending: false }).range(0, 7);
        for (const x of data || []) rows.set(x.at, x);
      }
    } catch { /* what was found so far */ }
    return [...rows.values()].sort((a, b) => a.at < b.at ? -1 : 1).slice(-12).map((x) => line(x, 1500));
  }
  // The last photo of this person, for "look at the photo I sent you".
  async function photo(company, user) {
    try {
      const { data } = await client().from('maxi_log').select('photo').eq('company_id', company).eq('user_id', user).eq('has_photo', true)
        .order('at', { ascending: false }).range(0, 0);
      const url = data?.[0]?.photo || '';
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url)) return null;
      const bytes = Uint8Array.from(W.atob(url.slice(23)), (c) => c.charCodeAt(0));
      return new W.File([bytes], 'foto.jpg', { type: 'image/jpeg' });
    } catch {
      return null;
    }
  }
  WP.MaxiLog = { write, show, recent, find, photo };
})(window);
