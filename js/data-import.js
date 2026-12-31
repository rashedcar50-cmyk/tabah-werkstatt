// Local file import. Only MaxiDatei interprets cells and decides identity.
(function (WP) {
  'use strict';
  const reader = WP.MaxiDatei;
  const tables = { customers:'customers', vehicles:'vehicles', stock:'inventory', purchases:'purchases',
    expenses:'expenses', invoices:'oldInvoices', employees:'employees', appointments:'appointments',
    repairs:'repairs', tyres:'tyreSets', journal:'journal' };
  const blank = v => v == null || typeof v === 'string' && !v.trim();
  const allowed = () => session?.company?.id && ['manager','developer'].includes(session.user.role);
  const scope = () => {
    if (!allowed()) throw Error('denied');
    return { companyId:session.company.id, user:session.authId || session.user.id || session.user.name };
  };
  const live = kind => (db[tables[kind]] || []).filter(r => r.companyId === session.company.id);
  const signature = () => JSON.stringify([scope(), ...Object.keys(tables).map(live)]);
  const fields = kind => Object.keys(kind === 'customers' ? reader.HEADS : reader.KINDS[kind].heads);
  const label = key => window.WP_IMPORT_TEXT[key]?.[db.settings.uiLang === 'ar' ? 1 : 0] || key;
  async function read(file) {
    const owner = scope();
    // config.js would load the PDF engine and worker from a CDN.
    if (reader.kind(file) === 'pdf') throw Error('pdf');
    if (file.size > 15e6) throw Error('sizeLimit');
    const {sheets} = await reader.open(file);
    if (!sheets?.length) throw Error('unreadable');
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return { ...owner, file:file.name, sha256:Array.from(new Uint8Array(hash), x=>x.toString(16).padStart(2,'0')).join(''),
      sheets:sheets.map(({name,rows})=>{
        const map = reader.tableOf(rows);
        const head = map?.head ?? 0;
        const width = rows.reduce((n,r)=>Math.max(n,r.length),0);
        const columns = Array.from({length:width},(_,i)=>rows[head]?.[i] || '#'+(i+1));
        return {name,rows,head,columns,kind:map?.type || '',targets:columns.map((_,i)=>map?.fields.find(f=>f.column===i)?.field || '')};
      }) };
  }

  // The planners report duplicate totals, but only return identities for fills.
  // Narrow the candidate list with the same planner, including exact repeats.
  function locate(list, matches) {
    if (!list.length || !matches(list)) return;
    while (list.length > 1) {
      const mid = Math.floor(list.length/2), left = list.slice(0,mid);
      list = matches(left) ? left : list.slice(mid);
    }
    return list[0];
  }

  function preview(input) {
    const owner = scope();
    if (input.companyId !== owner.companyId || input.user !== owner.user) throw Error('stale');
    const add = [], duplicates = [], bad = [], groups = new Map();
    const make = (prefix,data) => ({id:id(prefix),...data,companyId:owner.companyId});
    for (const sheet of input.sheets) {
      const {kind,targets,rows,head,name} = sheet;
      const valid = kind && fields(kind);
      const mapped = targets.flatMap((field,column)=>field && valid && valid.includes(field) ? [{column,field}] : []);
      if (new Set(mapped.map(x=>x.field)).size !== mapped.length) throw Error('repeated');
      for (let i=head+1;i<rows.length;i++) {
        const [row] = reader.take([rows[i]],{head:-1,fields:mapped});
        const source = (name || input.file)+' #'+(i+1);
        if (!row) bad.push({source,reason:'unmapped'});
        else {
          if (!groups.has(kind)) groups.set(kind,[]);
          groups.get(kind).push({source,row});
        }
      }
    }
    const customers = live('customers'), vehicles = live('vehicles');
    const people = groups.get('customers') || [];
    const plan = reader.plan(people.map(x=>x.row),{customers,vehicles},make);
    const links = new Map();
    for (const {vehicle,customer} of plan.links) {
      if (plan.vehicles.includes(vehicle)) vehicle.customerId = customer.id;
      else links.set(vehicle,customer.id);
    }
    function duplicate(kind,old,incoming,patch) {
      const changes = Object.fromEntries(Object.entries(patch).filter(([k,v])=>blank(old[k]) && !blank(v)));
      duplicates.push({kind,old,incoming,changes,fill:false});
    }
    for (const kind of ['customers','vehicles']) {
      for (const row of plan[kind]) add.push({kind,row});
    }
    if (plan.bad || plan.known) for (const {row,source} of people) {
      const single = reader.plan([row],{customers:[],vehicles:[]},make);
      if (single.bad && !plan.numbers.has(row.number)) bad.push({source,reason:'missingPerson'});
      if (!plan.known) continue;
      for (const kind of ['customers','vehicles']) {
        const incoming = single[kind][0];
        if (!incoming) continue;
        const old = locate(kind==='customers'?customers:vehicles, list =>
          reader.plan([row],{customers:[],vehicles:[],[kind]:list},make).known);
        if (old) {
          const match = reader.plan([row],{customers:[],vehicles:[],[kind]:[old]},make);
          const patch = new Map(match.fills).get(old) || {};
          if (links.has(old) && match.links.length) patch.customerId = links.get(old);
          duplicate(kind,old,incoming,patch);
        }
      }
    }
    const cars = vehicles.concat(plan.vehicles);
    const owners = {customers:customers.concat(plan.customers),numbers:plan.numbers};
    const today = new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
    for (const [kind,entries] of groups) {
      if (kind==='customers') continue;
      // Staff is kept on the server and belongs to a login (Team page). A local list would show
      // people on this device only, so this page does not create them.
      if (kind==='employees') { for (const {source} of entries) bad.push({source,reason:'employeesTeam'}); continue; }
      const have = live(kind);
      const book = (rows,list) => reader.book(kind,rows,list,cars,make,today,owners);
      const batch = book(entries.map(x=>x.row),have);
      for (const row of batch.add) {
        add.push({kind,row:kind==='employees'?make('e',{...row,role:row.job}):row});
      }
      if (!batch.skip && !batch.bad && !batch.lost.length) continue;
      for (const {source,row} of entries) {
        const single = book([row],[]);
        if (single.bad || single.lost.length) {
          bad.push({source,reason:single.lost.length?'missingCar':'invalid_'+kind});
          continue;
        }
        const old = locate(have,list=>book([row],list).skip);
        if (old) {
          const incoming = single.add[0];
          // Restrict enrichment to supplied cells. Generated defaults and IDs are never patches.
          const aliases = {hourly_rate:'hourly',hire_date:'hireDate',invoice_number:'invoiceNo',receipt_number:'receiptNo',
            warehouse:'hall',customerName:'customer',total_amount:'gross',tax_amount:'tax',net_amount:'net',taxRate:'rate'};
          const patch = Object.fromEntries(Object.entries(incoming).filter(([k])=>Object.hasOwn(row,aliases[k]||k)));
          duplicate(kind,old,incoming,kind==='stock'?book([row],[old]).fill?.get(old)||{}:patch);
        }
      }
      for (const no of batch.differ) bad.push({source:no,reason:'conflict'});
    }
    return {...owner,file:input.file,sha256:input.sha256,add,duplicates,bad,signature:signature()};
  }

  // The sync writes its own marks on a record (cloud id, server time, error state). They are not an
  // edit by a person: without this, nothing could be undone after the first sync round.
  const MARKS = new Set(['cloudId','updatedAt','syncError','syncPending','deleteRejected','importId']);
  function plain(v) {
    if (Array.isArray(v)) return v.map(plain);
    if (!v || typeof v!=='object') return v;
    return Object.fromEntries(Object.keys(v).filter(k=>!MARKS.has(k) && !blank(v[k])).sort().map(k=>[k,plain(v[k])]));
  }
  const same = (a,b) => JSON.stringify(plain(a))===JSON.stringify(plain(b));
  // Records of these kinds have a row of their own in the cloud (js/cloud.js). Old invoices, tyres and
  // the journal are documents of the account: js/doc-sync.js sends them and passes removals on.
  const senders = () => ({
    customers: typeof upsertCustomerCloud==='function' && upsertCustomerCloud,
    vehicles: typeof upsertVehicleCloud==='function' && upsertVehicleCloud,
    stock: typeof upsertInventoryCloud==='function' && upsertInventoryCloud,
    purchases: typeof upsertPurchaseCloud==='function' && upsertPurchaseCloud,
    expenses: typeof upsertExpenseCloud==='function' && upsertExpenseCloud,
    appointments: typeof upsertAppointmentCloud==='function' && upsertAppointmentCloud,
    repairs: typeof upsertRepairCloud==='function' && upsertRepairCloud });
  const ORDER = ['customers','vehicles','stock','purchases','expenses','appointments','repairs'];
  const online = () => typeof window!=='undefined' && !!window.supabaseClient;
  // New rows go in packets, owners before their vehicles, vehicles before what belongs to them; filled
  // rows are sent one by one. What does not arrive now is sent by the usual sync later.
  async function toCloud(run) {
    if (!online() || typeof upsertManyCloud!=='function') return false;
    const send = senders(), cid = run.companyId;
    for (const kind of ORDER) {
      if (session?.company?.id!==cid) return false;
      const ids = new Set(run.records.filter(r=>r.kind===kind).map(r=>r.after.id));
      const rows = ids.size && send[kind] ? live(kind).filter(r=>ids.has(r.id)) : [];
      if (rows.length) await Promise.resolve(upsertManyCloud(tables[kind],rows,send[kind])).catch(()=>{});
    }
    await Promise.resolve(WP.DocSync?.run?.()).catch(()=>{});
    return true;
  }
  // An undone record must leave the cloud too, or the next sync round brings it back.
  async function fromCloud(log) {
    const send = senders();
    for (const {kind,row} of log.gone||[]) {
      if (!ORDER.includes(kind)) continue;
      if (row.cloudId) { if (typeof queueCloudDelete==='function') queueCloudDelete(tables[kind],row); }
      else if (typeof deletedDuringInsert!=='undefined') deletedDuringInsert.set(row,tables[kind]);
    }
    if (online()) for (const {kind,row} of log.back||[]) {
      if (send[kind] && row.cloudId) await Promise.resolve(send[kind](row)).catch(()=>{});
    }
    if (online()) await Promise.resolve(WP.DocSync?.run?.()).catch(()=>{});
  }
  const waiting = run => run.undo || !online() ? 0 : run.records.filter(r=>ORDER.includes(r.kind)).filter(r=>{
    const row = live(r.kind).find(x=>x.id===r.after.id); return row && (!row.cloudId || row.syncError); }).length;
  let busy = false;
  async function persist(change) {
    if (busy) throw Error('stale');
    busy = true;
    const restore = [];
    try {
      const result = change(restore);
      if (!await save(true)) throw Error('failed');
      return result;
    } catch (e) {
      for (const revert of restore.reverse()) revert();
      flushRows();
      throw e;
    } finally { busy = false; }
  }
  function commit(p,confirmed) {
    if (confirmed !== true) return;
    return persist(restore=>{
      if (signature() !== p.signature) throw Error('stale');
      const run = {...scope(),id:id('import'),date:new Date().toISOString(),file:p.file,sha256:p.sha256,
        counts:{},records:[],skipped:0,invalid:p.bad.length};
      function write(kind,row,changes) {
        const list = db[tables[kind]] ||= [];
        const before = changes ? structuredClone(row) : null;
        if (changes) {
          if (!list.includes(row) || row.companyId!==run.companyId) throw Error('stale');
          const patch = Object.entries(changes).filter(([key])=>blank(row[key]));
          if (!patch.length) { run.skipped++; return; }
          restore.push(()=>replace(row,before));
          Object.assign(row,Object.fromEntries(patch));
        } else {
          if (kind==='repairs') {
            if (typeof workshop==='function') {
              const profile = workshop(), seq = profile.auftragSeq;
              restore.push(()=>{ profile.auftragSeq = seq; });
            }
            row.number = nextAuftragNumber();
          }
          if (kind==='tyres') { row.number = WP.Tyres.nextNo(); row.createdAt = run.date; }
          list.push(row);
          restore.push(()=>list.splice(list.indexOf(row),1));
          flushRows();
        }
        row.companyId = run.companyId;
        row.importId = run.id;
        row.updatedAt = run.date;
        const count = run.counts[kind] ||= {created:0,filled:0};
        count[changes?'filled':'created']++;
        run.records.push({kind,before,after:structuredClone(row)});
      }
      for (const {kind,row} of p.add) {
        write(kind,row);
        if (kind==='expenses') write('journal',{id:id('j'),date:row.date,account:t('expenses'),debit:row.total_amount,credit:0,note:row.note,expenseId:row.id});
      }
      // Multiple rows may target one record. Keep the first selected value per field
      // and one original snapshot so undo cannot stop halfway through that record.
      const selected = new Map();
      for (const d of p.duplicates) {
        if (!d.fill) { run.skipped++; continue; }
        selected.set(d.old,{kind:d.kind,patch:{...d.changes,...selected.get(d.old)?.patch}});
      }
      for (const [old,{kind,patch}] of selected) write(kind,old,patch);
      (db.importRuns ||= []).push(run);
      restore.push(()=>db.importRuns.pop());
      return run;
    });
  }
  function replace(row,value) {
    for (const key of Object.keys(row)) delete row[key];
    Object.assign(row,structuredClone(value));
  }

  function undo(run,confirmed) {
    if (confirmed !== true) return;
    return persist(restore=>{
      if (run.companyId!==scope().companyId || !db.importRuns?.includes(run) || run.undo) throw Error('stale');
      const log = {...scope(),date:new Date().toISOString(),kept:[],removed:0,restored:0};
      const pending = new Map(), index = new Map();
      for (const {kind,before,after} of run.records) {
        if (!index.has(kind)) index.set(kind,new Map(live(kind).map(x=>[x.id,x])));
        const row = index.get(kind).get(after.id);
        const reason = !row?'missing':!same(row,after)?'edited':'';
        if (reason) log.kept.push({kind,id:after.id,reason});
        else pending.set(row,{kind,before});
      }
      // A retained vehicle can protect its owner even if the invoice names just the car.
      const refs = ['invoices','repairs','appointments','vehicles','oldInvoices','tyreSets','estimates','journal'];
      const used = new Map();
      function collect(value,key) {
        if (!value || typeof value!=='object') return;
        for (const [field,v] of Object.entries(value)) {
          if (/(Id|_id)$/.test(field) && field!=='companyId' && field!=='importId' && v && !used.has(v)) used.set(v,key);
          else collect(v,key);
        }
      }
      for (const key of refs) for (const row of db[key]||[]) {
        if (row.companyId===run.companyId) collect(pending.has(row)?pending.get(row).before:row,key);
      }
      let changed;
      do {
        changed = false;
        for (const [row,{kind}] of pending) {
          if (!used.has(row.id)) continue;
          log.kept.push({kind,id:row.id,reason:'used_'+used.get(row.id)});
          pending.delete(row);
          collect(row,tables[kind]);
          changed = true;
        }
      } while (changed);
      const gone = [], back = [];
      for (const [row,{kind,before}] of pending) {
        if (kind==='journal' && !before) {
          // The journal is never rewritten (js/expenses.js): the line of an undone expense stays and
          // gets a reversing line, like an expense deleted by hand. With its expense kept, it stays as it is.
          const expense = row.expenseId && [...pending.keys()].find(x=>x.id===row.expenseId);
          if (!expense) continue;
          const line = {id:id('j'),companyId:run.companyId,date:log.date.slice(0,10),account:row.account,debit:0,
            credit:Number(row.debit)||0,note:'Import rückgängig: '+(row.note||''),importId:run.id,expenseId:row.expenseId};
          db.journal.push(line);
          restore.push(()=>db.journal.splice(db.journal.indexOf(line),1));
          log.reversed = (log.reversed||0)+1;
          continue;
        }
        if (before) {
          const copy = structuredClone(row);
          restore.push(()=>replace(row,copy));
          const marks = Object.fromEntries(Object.entries(row).filter(([k])=>MARKS.has(k) && k!=='importId' && k!=='updatedAt'));
          replace(row,before);
          Object.assign(row,marks);   // the record keeps its place in the cloud
          if (row.cloudId) row.updatedAt = log.date;   // the restored state must win over the filled one there
          back.push({kind,row});
          log.restored++;
        } else {
          const list = db[tables[kind]], at = list.indexOf(row);
          list.splice(at,1);
          restore.push(()=>list.splice(at,0,row));
          gone.push({kind,row});
          log.removed++;
        }
      }
      flushRows();
      run.undo = log;
      restore.push(()=>delete run.undo);
      return {log,gone,back};
    }).then(({log,gone,back})=>{ fromCloud({gone,back}); return log; });
  }

  function settings() {
    if (!allowed()) return;
    const button = document.createElement('button');
    button.className = 'btn primary';
    button.textContent = label('title');
    button.onclick = ()=>goPage('dataimport');
    document.querySelector('#content .page-title')?.append(button);
  }
  function page() {
    if (!allowed()) return;
    const root = document.querySelector('#content');
    root.replaceChildren();
    function node(parent,tag,text='',cls='') {
      const el = document.createElement(tag);
      el.textContent = text;
      el.className = cls;
      parent.append(el);
      return el;
    }
    function select(parent,title,choices,value,change) {
      const field = node(parent,'label',title,'field');
      const el = node(field,'select');
      for (const [k,v] of choices) node(el,'option',label(v)).value = k;
      el.value = value;
      el.onchange = ()=>change(el.value);
    }
    function action(parent,key,confirmKey,fn) {
      const button = node(parent,'button',label(key),'btn primary');
      button.onclick = async ()=>{
        if (!window.confirm(label(confirmKey))) return;
        button.disabled = true;
        try { await fn(); if (session?.page==='dataimport') page(); }
        catch (e) { button.disabled = false; window.alert(label(e.message==='stale'?'stale':'failed')); }
      };
    }
    const header = node(root,'div','','page-title');
    node(header,'h1',label('title'));
    node(header,'button',label('back'),'btn').onclick = ()=>goPage('settings');
    const card = node(root,'div','','card');
    node(card,'p',label('local'));
    // A real button: the bare label was plain text with an invisible input and did not look tappable.
    const picker = node(node(card,'label',label('choose'),'btn primary'),'input');
    picker.type = 'file';
    picker.className = 'hidden';
    picker.accept = '.csv,.tsv,.txt,.xlsx,.xlsm,.json,.pdf';
    const mapping = node(root,'div'), results = node(root,'div');
    picker.onchange = async ()=>{
      mapping.replaceChildren();
      results.replaceChildren();
      const file = picker.files[0];
      if (!file) return;
      picker.disabled = true;
      try { draw(await read(file)); }
      catch (e) { node(results,'p',label(['pdf','sizeLimit','stale'].includes(e.message)?e.message:'unreadable'),'alert'); }
      finally { picker.disabled = false; }
    };
    function draw(input) {
      mapping.replaceChildren();
      results.replaceChildren();
      for (const sheet of input.sheets) {
        const box = node(mapping,'div','','card');
        const {targets,kind} = sheet;
        node(box,'h2',(sheet.name || input.file)+' · '+(sheet.rows.length-sheet.head-1)+' '+label('rows'));
        select(box,label('kind'),[['','unknown'],...['customers',...Object.keys(reader.KINDS)].map(k=>[k,k])],kind,k=>{
          sheet.kind=k; targets.fill(''); draw(input);
        });
        if (!kind) continue;
        const choices = [['','ignore'],...fields(kind).map(k=>[k,k])];
        for (const mapped of [true,false]) {
          const indices = sheet.columns.map((_,i)=>i).filter(i=>!!targets[i]===mapped);
          if (!indices.length) continue;
          node(box,'h3',label(mapped?'mapped':'left'));
          const grid = node(box,'div','','grid');
          for (const i of indices) select(grid,sheet.columns[i],choices,targets[i],v=>{targets[i]=v;draw(input);});
        }
      }
      let p;
      try { p = preview(input); } catch (e) { node(results,'p',label(e.message),'alert'); return; }
      function describe(parent,row) {
        const box = node(parent,'div','','card');
        box.style.overflowWrap='anywhere';
        for (const [k,v] of Object.entries(row)) {
          if (blank(v) || !Object.hasOwn(window.WP_IMPORT_TEXT,k)) continue;
          node(box,'div',label(k)+' · '+(typeof v==='object'?JSON.stringify(v):v));
        }
      }
      const fresh = node(results,'details','','card');
      fresh.open = p.add.length<=5;
      node(fresh,'summary',label('created')+' · '+p.add.length);
      for (const {kind,row} of p.add) { node(fresh,'b',label(kind)); describe(fresh,row); }
      node(results,'h2',label('matches')+' · '+p.duplicates.length);
      for (const d of p.duplicates) {
        const box = node(results,'div','','card');
        node(box,'b',label(d.kind)+' · '+label('match_'+d.kind));
        const grid = node(box,'div','','grid');
        for (const [title,row] of [['existing',d.old],['incoming',d.incoming]]) {
          const side = node(grid,'div');
          node(side,'h3',label(title));
          describe(side,row);
        }
        if (Object.keys(d.changes).length) {
          node(box,'b',label('filled'));
          describe(box,d.changes);
          select(box,label('decision'),[['','skip'],['fill','fill']],'',v=>{d.fill=!!v;});
        } else node(box,'p',label('nothing'));
      }
      node(results,'h2',label('invalid')+' · '+p.bad.length);
      for (const x of p.bad) node(results,'p',x.source+' · '+label(x.reason),'alert');
      if (p.add.length || p.duplicates.some(d=>Object.keys(d.changes).length))
        action(results,'save','confirmSave',()=>commit(p,true).then(run=>{ toCloud(run).then(()=>{ if (session?.page==='dataimport') page(); }); return run; }));
    }
    node(root,'h2',label('history'));
    for (const r of [...(db.importRuns||[])].reverse()) {
      if (r.companyId!==session.company.id) continue;
      const box = node(root,'div','','card');
      box.style.overflowWrap='anywhere';
      node(box,'b',[r.date,r.file,r.user].join(' · '));
      node(box,'div','SHA-256 · '+r.sha256,'muted');
      for (const [k,c] of Object.entries(r.counts))
        node(box,'p',[label(k),label('created'),c.created,label('filled'),c.filled].join(' · '));
      node(box,'p',[label('skip'),r.skipped,label('invalid'),r.invalid].join(' · '));
      const left = waiting(r);
      if (left) node(box,'p','☁️ '+label('cloudLeft')+' · '+left,'muted');
      if (!r.undo && r.records.length) action(box,'undo','confirmUndo',()=>undo(r,true));
      if (r.undo) {
        const u=r.undo;
        node(box,'p',[label('undo'),u.date,u.user,label('removed'),u.removed,label('restored'),u.restored].join(' · '));
        for (const x of u.kept) node(box,'p',[label(x.kind),x.id,label(x.reason)].join(' · '),'alert');
      }
    }
  }
  WP.DataImport = {settings};
  WP.registerPage('dataimport',page);
  if (typeof module!=='undefined') module.exports = {read,preview,commit,undo,allowed,toCloud,waiting,same};
})(window.WP);
