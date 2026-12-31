const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const path = require('node:path');
const check = require('node:assert/strict');

module.exports = async function(assert,root) {
  const src = file=>fs.readFileSync(path.join(root,file),'utf8');
  const disk = require('./fakeindexeddb')();
  const WP = {Tyres:{nextNo:()=> 'TEST'},MaxiDatei:require('../js/maxi-datei'),registerPage(){}};
  async function open() {
    const s = {t:k=>k,nextAuftragNumber:()=> 'TEST',WP,window:{WP,indexedDB:disk,addEventListener(){},alert(){}},module:{},crypto:crypto.webcrypto,
      console:{warn(){},error(){}},localStorage:{getItem(){},setItem(){},removeItem(){}},
      document:{},setTimeout,clearTimeout,structuredClone};
    vm.createContext(s);
    vm.runInContext(src('js/core.js'),s);
    check.ok(await s.window.storageReady);
    vm.runInContext("session={company:{id:'A'},user:{role:'manager',id:'test'}}",s);
    vm.runInContext(src('js/data-import.js'),s);
    return {api:s.module.exports,db:s.window.db,session:vm.runInContext('session',s),box:s};
  }
  let {api,db,session,box} = await open();
  const table = [['Name','Telefon','Ort','Zusatz','companyId'],
    ...Array.from({length:50},(_,i)=>['Müller '+i,'03012345'+i,'Köln','Testweg '+i,'B'])];
  const csv = (sep,encoding)=>new File([Buffer.from(table.map(row=>row.join(sep)).join('\n'),encoding)],'customers.csv');
  const file = csv(';','utf8');
  const input = await api.read(file);
  check.equal(input.sha256,crypto.createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex'));
  const projection = p=>JSON.stringify(p.add.map(({row:{id,...fields}})=>fields));
  const baseline = projection(api.preview(input));
  check.match(baseline,/Müller/);
  for (const sep of [';',',','\t']) for (const enc of ['utf8','latin1']) {
    // All non-ASCII characters in this fixture have the same byte in CP1252 and latin1.
    check.equal(projection(api.preview(await api.read(csv(sep,enc)))),baseline);
  }
  // Reuse the repository's synthetic workbook builder without registering its node:test suite.
  const helpers = src('tests/wai/datei.test.mjs');
  const xlsx = vm.runInNewContext(helpers.slice(helpers.indexOf('export function zip'),helpers.indexOf('const file ='))
    .replaceAll('export ','')+'\nxlsx',{Buffer,TextEncoder,deflateRawSync:require('node:zlib').deflateRawSync});
  check.equal(projection(api.preview(await api.read(new File([xlsx([['Kunden',table]])],'customers.xlsx')))),baseline);
  const sheet = input.sheets[0];
  check.equal(sheet.targets[3],'');
  check.equal(api.preview(input).add[0].row.address,'Köln');
  sheet.targets[2]='';
  sheet.targets[3]='address';
  check.equal(api.preview(input).add[0].row.address,'Testweg 0');
  sheet.targets[2]='city';
  sheet.targets[3]='';
  db.customers.push(...table.slice(1,6).map(([name,phone],i)=>({id:'existing'+i,companyId:'A',name,phone,address:null})));
  const before = JSON.stringify(db.customers);
  const p = api.preview(input);
  check.equal(p.add.length,45);
  check.equal(p.duplicates.length,5);
  check.equal(p.bad.length,0);
  await api.commit(p,false);
  check.equal(JSON.stringify(db.customers),before);
  session.company.id='B';
  await check.rejects(api.commit(p,true),/stale/);
  session.company.id='A';
  session.user.role='office';
  check.throws(()=>api.preview(input),/denied/);
  session.user.role='developer';
  const run = await api.commit(p,true);
  check.equal(db.customers.length,50);
  check.equal(JSON.stringify(db.customers.slice(0,5)),before);
  check.ok(db.customers.slice(5).every(c=>c.importId===run.id && c.companyId==='A'));
  check.equal(run.counts.customers.created,45);
  check.equal(run.user,'test');
  check.equal(run.file,'customers.csv');
  check.ok(Date.parse(run.date));
  check.equal(api.preview(input).duplicates.length,50);
  await api.commit(api.preview(input),true);
  check.equal(db.customers.length,50);
  await api.undo(run,false);
  check.equal(db.customers.length,50);
  check.equal((await api.undo(run,true)).removed,45);
  check.equal(JSON.stringify(db.customers),before);
  const fill = api.preview(input);
  fill.duplicates[0].fill=true;
  const filled = await api.commit(fill,true);
  check.equal(db.customers[0].address,'Köln');
  check.equal(db.customers[0].phone,table[1][1]);
  check.equal(db.customers[0].importId,filled.id);
  ({api,db,session,box}=await open());
  const restored = await api.undo(db.importRuns.find(r=>r.id===filled.id),true);
  check.equal(restored.restored,1);
  check.equal(JSON.stringify(db.customers),before);
  const second = await api.commit(api.preview(input),true);
  db.invoices.push({id:'test-invoice',companyId:'A',customerId:db.customers[5].id});
  const kept = await api.undo(second,true);
  check.equal(kept.removed,44);
  check.equal(kept.kept[0].reason,'used_invoices');
  check.equal(db.customers[5].id,db.invoices[0].customerId);
  const docs = ()=>JSON.stringify([db.invoices,db.settings.invoiceSeq,db.journal]);
  const initial = docs();
  const old = await api.read(new File(['Rechnungsnummer;Datum;Kunde;Brutto\nALT-007;2024-01-02;Probe;120\n0012;2024-01-03;Test;95\nBAD;kein Datum;Test;5'],'archive.csv'));
  const archive = api.preview(old);
  check.equal(archive.bad.length,1);
  await api.commit(archive,true);
  check.equal(db.oldInvoices.map(x=>x.number).join(','),'ALT-007,0012');
  check.equal(docs(),initial);
  check.equal(api.preview(old).duplicates.length,2);
  const cars = await api.read(new File(['Name;Kennzeichen;Marke\nTest Eins;XX-1;Probe\nTest Zwei;XX-2;Probe\nTest Drei;XX-3;Probe'],'cars.csv'));
  const linked = await api.commit(api.preview(cars),true);
  db.repairs.push({companyId:'A',vehicleId:db.vehicles[0].id});
  db.appointments.push({companyId:'A',vehicleId:db.vehicles[1].id});
  db.vehicles[2].model='Geändert';
  const log = await api.undo(linked,true);
  for (const reason of ['used_repairs','used_appointments','edited','used_vehicles']) check.ok(log.kept.some(x=>x.reason===reason));
  check.equal(log.kept.length,6);
  check.equal(linked.undo,log);
  // All remaining book planners, including independent company stamping.
  for (const [kind,text] of Object.entries({
    stock:'Artikelnummer;Bezeichnung;Bestand;EK;VK\nP1;Probe;4;1;2',
    expenses:'Datum;Empfänger;Beschreibung;Betrag\n01.10.2026;Halle;Miete;100',
    purchases:'Lieferant;Rechnungsnummer;Rechnungsdatum;Brutto\nProbe;AB1;04.11.2026;100',
    appointments:'Datum;Uhrzeit;Kennzeichen;Grund\n28.12.2026;08:00;XX-1;Test',
    repairs:'Kennzeichen;km-Stand;Beschwerde des Kunden;Geplante Arbeit\nXX-1;120;Motor;Test',
    tyres:'Kennzeichen;Kunde;Reifenart;Marke;Größe;Halle;Regal\nXX-1;Test Eins;Winter;Test;205/55 R16;A;1'
  })) {
    const data = await api.read(new File([text],kind+'.csv'));
    check.equal(data.sheets[0].kind,kind);
    const plan = api.preview(data);
    check.equal(plan.add.length,1,kind);
    const entry = await api.commit(plan,true);
    check.ok(entry.records.every(x=>x.after.companyId==='A' && x.after.importId===entry.id));
    check.equal(api.preview(data).duplicates.length,1,kind);
    check.equal((await api.undo(entry,true)).kept.length,0);
  }
  const malicious = await api.read(new File([JSON.stringify([1,2].map(n=>({
    Name:'Probe '+n,Telefon:'0300000'+n,companyId:'B',id:'foreign',importId:'forged'
  })))],'data.json'));
  check.ok(api.preview(malicious).add.every(x=>x.row.companyId==='A' && x.row.id!=='foreign'));
  const cross = await api.commit(api.preview(malicious),true);
  check.equal(cross.records.length,2);
  check.ok(cross.records.every(x=>x.after.companyId==='A' && x.after.importId===cross.id));
  await api.undo(cross,true);
  // Two rows matching the same existing customer must not borrow a skipped value.
  const source = {id:'sample',name:'Beispiel',companyId:'A',phone:'03088888',email:'probe@example.invalid',address:''};
  db.customers.push(source);
  const oldBytes = JSON.stringify(source);
  const repeated = await api.read(new File(['Name;Telefon;E-Mail;Adresse\nBeispiel;03088888;other@example.invalid;Testweg 1\nBeispiel;03088888;other@example.invalid;Testweg 2'],'repeat.csv'));
  const two = api.preview(repeated);
  check.equal(two.duplicates.length,2);
  two.duplicates[1].fill=true;
  const changed = await api.commit(two,true);
  check.equal(source.email,'probe@example.invalid');
  check.equal(source.address,'Testweg 2');
  await api.undo(changed,true);
  check.equal(JSON.stringify(source),oldBytes);
  const stale = api.preview(repeated);
  source.address='Testweg 3';
  await check.rejects(api.commit(stale,true),/stale/);
  const invalidMapping = await api.read(file);
  invalidMapping.sheets[0].targets[1]='name';
  check.throws(()=>api.preview(invalidMapping),/repeated/);
  const translations = {};
  vm.runInNewContext(src('i18n.js').slice(src('i18n.js').indexOf('window.WP_IMPORT_TEXT =')), {window:translations});
  for (const heads of [WP.MaxiDatei.HEADS,...Object.values(WP.MaxiDatei.KINDS).map(x=>x.heads)]) {
    for (const key of Object.keys(heads)) check.ok(translations.WP_IMPORT_TEXT[key]?.every(Boolean),key);
  }
  await check.rejects(api.undo(linked,true),/stale/);
  await check.rejects(api.read(new File([''],'file.pdf')),/pdf/);
  const n = db.customers.length;
  disk.abortNext=true;
  await check.rejects(api.commit(api.preview(input),true),/failed/);
  check.equal(db.customers.length,n);
  // ---- Review 31.12.2026 (Claude): the import must end in the workshop's cloud data ----
  { // staff is kept on the server: this page never creates a local-only employee
    const staff = api.preview(await api.read(new File(['Personalnummer;Name;Tätigkeit;Stundenlohn\n001;Probe;Test;10'],'employees.csv')));
    assert(staff.add.length===0 && staff.bad.length===1 && staff.bad[0].reason==='employeesTeam' && !(db.employees||[]).some(e=>e.name==='Probe'),
      'B4a: an employee list is not written to the device; the page points to the Team page');
    assert(translations.WP_IMPORT_TEXT.employeesTeam.every(Boolean) && translations.WP_IMPORT_TEXT.cloudLeft.every(Boolean),'B4b: both new texts exist in German and Arabic');
  }
  { // upload: new rows in packets, owners before vehicles; the sync marks are not an edit; undo leaves the cloud too
    const sent = [], deleted = [], raced = new Map(), docs = [];
    box.window.supabaseClient = {};
    for (const name of ['upsertCustomerCloud','upsertVehicleCloud','upsertInventoryCloud','upsertPurchaseCloud','upsertExpenseCloud','upsertAppointmentCloud','upsertRepairCloud'])
      box[name] = row=>{ sent.push([name,row.id]); };
    box.upsertManyCloud = async (table,rows,send)=>{ sent.push(['many',table,rows.length,send===box.upsertCustomerCloud?'c':send===box.upsertVehicleCloud?'v':'x']);
      rows.forEach((r,i)=>{ if(!r.cloudId){ r.cloudId='cloud-'+table+'-'+i; r.updatedAt='2027-01-01T00:00:00.000Z'; r.syncError=''; r.syncPending=false; } }); };
    box.queueCloudDelete = (table,row)=>deleted.push([table,row.cloudId]);
    box.deletedDuringInsert = raced;
    WP.DocSync = {run:async()=>{ docs.push(1); }};
    const data = await api.read(new File(['Name;Telefon;Kennzeichen\nWolke Eins;0301;WO-LK 1\nWolke Zwei;0302;WO-LK 2'],'wolke.csv'));
    const first = await api.commit(api.preview(data),true);
    assert(api.waiting(first)===4,'B4c: before the upload the page shows four records waiting for the cloud');
    assert(await api.toCloud(first)===true && JSON.stringify(sent)===JSON.stringify([['many','customers',2,'c'],['many','vehicles',2,'v']]) && docs.length===1,
      'B4d: after saving, customers go up before their vehicles, in packets, and the account documents are synced');
    assert(api.waiting(first)===0 && db.customers.filter(c=>c.importId===first.id).every(c=>c.cloudId),'B4e: nothing is left waiting once the rows carry their cloud id');
    const log = await api.undo(first,true);
    assert(log.removed===4 && log.kept.length===0,'B4f: records that were only synced (cloud id, server time) can still be undone');
    assert(deleted.length===4 && deleted.filter(d=>d[0]==='customers').length===2 && deleted.filter(d=>d[0]==='vehicles').length===2 && deleted.every(d=>/^cloud-/.test(d[1])),
      'B4g: undo removes the four rows from the cloud as well, so the next sync cannot bring them back');
    const again = await api.commit(api.preview(data),true);
    const edited = db.customers.find(c=>c.importId===again.id); edited.phone='0999';
    const log2 = await api.undo(again,true);
    assert(log2.kept.some(k=>k.id===edited.id && k.reason==='edited') && db.customers.includes(edited) && log2.removed===3 && raced.size===3,
      'B4h: a record changed by a person is kept; rows that never reached the cloud are marked so that a late insert is removed again');
    // expense: the journal is never rewritten
    const j0 = db.journal.length;
    const exp = await api.commit(api.preview(await api.read(new File(['Datum;Empfänger;Beschreibung;Betrag\n02.10.2026;Halle;Strom;50'],'expenses.csv'))),true);
    const made = db.journal.slice(j0);
    const log3 = await api.undo(exp,true);
    const lines = db.journal.slice(j0);
    assert(made.length===1 && lines.length===2 && lines[0]===made[0] && lines[1].credit===made[0].debit && lines[1].debit===0 && log3.reversed===1 && log3.removed===1 &&
      !db.expenses.some(x=>x.importId===exp.id),'B4i: undoing an imported expense removes the expense and reverses its journal line; the first line stays');
    // filled field: restored on undo and sent again, with its cloud id kept
    const base = {id:'c-fill',companyId:'A',name:'Fuell Kunde',phone:'0777',cloudId:'cloud-keep'}; db.customers.push(base);
    const plan = api.preview(await api.read(new File(['Name;Telefon;E-Mail\nFuell Kunde;0777;f@example.test'],'fill.csv')));
    plan.duplicates.forEach(d=>{ d.fill=true; });
    sent.length=0;
    const fill = await api.commit(plan,true); await api.toCloud(fill);
    assert(base.email==='f@example.test' && sent.some(x=>x[0]==='many' && x[1]==='customers' && x[2]===1),'B4j: a filled field of an existing customer is sent to the cloud');
    sent.length=0;
    await api.undo(fill,true); await new Promise(r=>setTimeout(r,5));
    assert(!base.email && base.cloudId==='cloud-keep' && sent.some(x=>x[0]==='upsertCustomerCloud' && x[1]==='c-fill'),'B4k: undo restores the customer, keeps its place in the cloud and sends the restored state');
    delete box.window.supabaseClient; delete WP.DocSync;
  }
  { const idx=src('index.html'), sw=src('sw.js'), v=(idx.match(/CUR='([0-9.]+)'/)||[])[1];
    assert(idx.includes('js/data-import.js?v='+v) && sw.includes("'./js/data-import.js?v="+v+"'"),'B4l: the import page is loaded with the version and is in the offline cache'); }
  assert(true,'B4: local mapping, encodings, XLSX, isolation, duplicates, archive, persistence and guarded undo');
};
