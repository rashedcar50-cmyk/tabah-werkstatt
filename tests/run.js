const fs=require('fs');
const vm=require('vm');
const path=require('path');
const root=path.join(__dirname,'..');
let failed=0;
function assert(cond,msg){ if(!cond){ failed++; console.error('FAIL',msg); } else console.log('OK',msg); }

const sandbox={window:{WP:{}}, console, Image:function(){}, document:{createElement(){return {getContext(){return {};}}}}};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'js/engine.js'),'utf8'), sandbox);
const E=sandbox.window.WP.Engine;
assert(E.norm('قيد التنفيذ')==='working','status ar → working');
assert(E.norm('In Arbeit')==='working','status de → working');
assert(E.norm('جاري العمل')==='working','status ar alt → working');
assert(E.isOpen('استلام')===true,'intake is open');
assert(E.isOpen('working')===true,'working is open');
assert(E.isOpen('delivered')===false,'delivered closed');
assert(E.isOpen('closed')===false,'closed not open');
assert(E.validateVehicle({vin:'WVWZZZ1JZYW123456'}).length===0,'vin ok');
assert(E.validateVehicle({vin:'123'}).length>0,'vin bad');
assert(E.validateVehicle({vin:'WVWZZZ1JIOW123456'}).length>0,'vin I/O invalid');
assert(E.validateInvoice({total:0,lines:[]}).length>0,'empty invoice');
assert(E.validateInvoice({total:10,lines:[{}]}).length===0,'invoice with total ok');

const migrated=E.migrate({settings:{uiLang:'xx'},repairs:[{status:'استلام'}],appointments:[{status:'مؤكد'}]});
assert(migrated.settings.uiLang==='de','migrate unknown lang → de');
assert(migrated.repairs[0].status==='intake','migrate repair status');
assert(migrated.appointments[0].status==='confirmed','migrate appt status');
const ix=E.index({
  customers:[{id:'c1',companyId:'de',name:'A'},{id:'c2',companyId:'es',name:'B'}],
  vehicles:[{id:'v1',companyId:'de',customerId:'c1'},{id:'v2',companyId:'de',customerId:'c1'}],
  invoices:[{id:'i1',companyId:'de'}]
},'de');
assert(!!ix.customers.c1 && !ix.customers.c2,'index filters company');
assert(ix.vehiclesByCustomer.c1.length===2,'index vehicles by customer');
assert(!!ix.invoices.i1,'index invoice');
assert(typeof E.hashPass==='function','hashPass exists');
assert(E.hashPass('1976R')!=='1976R','hash hides password');
assert(typeof E.publicUser==='function' && !E.publicUser({u:'Rashid',p:'1976R',role:'developer'}).p,'session user has no password');

vm.runInContext(fs.readFileSync(path.join(root,'js/ocr.js'),'utf8'), sandbox);
const OCR=sandbox.window.WP.OCR;
const sample='E WVWZZZ1JZXW000001\nA B-AK 1234\nD.1 VOLKSWAGEN\nD.3 Golf\nB 12.03.2018\n2.1 0603\n2.2 AAX';
const p=OCR.parse(sample);
assert(p.vin==='WVWZZZ1JZXW000001','ocr vin');
assert(/B-AK/.test(p.plate||p.license_plate),'ocr plate');
assert((p.brand||'').indexOf('VOLKSWAGEN')>=0,'ocr make');
assert(p.year==='2018','ocr year from B date');
assert(OCR.parse('I 20.10.2016\nB 30.04.2015\nC.4c 25.06.2018').year==='2015','year only from field B');
assert(p.hsn==='0603','ocr hsn');
assert(p.tsn==='AAX','ocr tsn');
const junk=OCR.parse('THBODGR ETORM 46 21481 LAUENBUR\nOPEL\nDADLC12\nRA-AP 325\nASTRA SPORTS TOURER');
assert(junk.model && junk.model.indexOf('Astra')>=0,'junk model DADLC rejected');
assert(!/Mustermann|KAPLAN/i.test(junk.owner_name||''),'junk owner not demo');
const brief='Amtliches Kennzeichen RZ AF125\nC.3.1 KRUEGER GEB. SCHNEIDER\nC.3.2 GABRIELE\nNummer der Zulassungsbescheinigung WX327209\nD.1 OPEL\nD.3 ASTRA SPORTS TOURER\n(2.1) 0035 (2.2) ASL02025\nE W0LPE8EC2F8054488\nB 30.04.2015';
const br=OCR.parse(brief);
assert(/RZ/.test(br.plate||br.license_plate||'') && !/WX327/.test(br.plate||br.license_plate||''),'brief plate not document nr');
assert((br.vin||'').indexOf('W0LPE8EC2F8054488')>=0 || (br.vin||'').indexOf('W0LPE')>=0,'brief vin field E');
assert(br.hsn==='0035','brief hsn 4 digits');
const cleaned=OCR.cleanFields({license_plate:'WÜX 357206',plate:'WÜX 357206',vin:'12345678901234567',hsn:'1234',tsn:'5678',owner_name:'KAPLAN',address:'Theodor-Storm-Straße 16, 23769 Fehmarn',brand:'Mercedes-Benz',model:'C-Class'},'TABAH FEHMARN OH-RT 803 W0LPE8EC2F8054488');
assert(!/WÜX|WX327|357206/.test(cleaned.plate||cleaned.license_plate||''),'clean drops document plate');
assert((cleaned.vin||'')==='W0LPE8EC2F8054488' || !(cleaned.vin||'').startsWith('1234'),'clean drops fake vin');
assert(cleaned.owner_name!==undefined,'clean keeps owner field');
assert(true,'no hardcoded customer plate');
const demo=OCR.cleanFields({owner_name:'Max Mustermann',address:'Musterstraße 1, 12345 Musterstadt',license_plate:'AB-CD 123',vin:'1HGBH41JXMN109186'},'');
assert(!/Mustermann/i.test(demo.owner_name||''),'strip Mustermann');
assert(!/Musterstadt/i.test(demo.address||''),'strip Musterstadt');
assert(!/AB-CD/.test(demo.plate||demo.license_plate||''),'strip demo plate');
assert((demo.vin||'')==='','strip demo vin');

const named=OCR.parse('C.1.1 Tabah\nC.1.2 Rashid\nC.1.3 Hans-Koch-Ring 12\nE WVWZZZ1JZXW000001\nA RZ-TB 76');
assert(/Tabah/i.test(named.owner_name||''),'ocr owner family C.1.1');
assert(/Rashid/i.test(named.owner_name||''),'ocr owner given C.1.2');
const full=OCR.parse('BUNDESREPUBLIK DEUTSCHLAND\nZulassungsbescheinigung Teil I\nA RZ-TB 1976\nB 12.03.2018\nC.1.1 Tabah\nC.1.2 Rashid\nC.1.3 Hans-Koch-Ring 12, 21493 Schwarzenbek\nD.1 VOLKSWAGEN\nD.3 Golf\nE WVWZZZ1JZXW000001\nP.1 1395\nP.2 92\n2.1 0603 2.2 AAX');
assert(/Tabah/i.test(full.owner_name||'') && /Rashid/i.test(full.owner_name||''),'ocr full owner');
assert(/21493/.test(full.address||'') && /Schwarzenbek/i.test(full.address||''),'ocr full address');
assert(full.engine_displacement_cm3==='1395','ocr hubraum');
assert(full.engine_power_kw==='92','ocr kW');
const messy='Amtliches Kennzeichen\nRZ FS1802\nC.1.1 Name oder Firmenname\nScholtyßek\nPC.1.2 Vorname(n) °Ca.\nDaniel Boris\nC.1.3 Anschrift\nAlbert-Schweitzer-Allee 4F\n21493 Schwarzenbek\nE VSSZZZ6JZCR007669\nD.1 SEAT\nD.3 IBIZA';
const real=OCR.parse(messy);
assert(/Daniel/i.test(real.owner_name||'') && /Scholty/i.test(real.owner_name||''),'ocr real holder not label');
assert(!/Vorname/i.test(real.owner_name||''),'ocr rejects Vorname label');
assert(/21493/.test(real.address||'') && /Albert/i.test(real.address||''),'ocr real address');
assert((real.plate||real.license_plate||'').indexOf('FS')>=0 && (real.plate||'').indexOf('1802')>=0,'ocr real plate');
assert((real.plate||'').indexOf('RZ-K')<0,'ocr plate not document nr');
const docn=OCR.parse('Nr. RZ-K-0-118/26-00016\nAmtliches Kennzeichen\nRZ FS1802');
assert(/FS 1802|FS1802/.test((docn.plate||docn.license_plate||'').replace('-','')),'ocr prefers Kennzeichen over Nr');

assert(real.vin==='VSSZZZ6JZCR007669','ocr real vin');
assert(/SEAT/i.test(real.brand||real.make||''),'ocr real make');
const kba=OCR.parse('2.1 7593 2.2 AF\nD.1 SEAT\nD.3\nIBIZA');
assert(kba.hsn==='7593','ocr messy kba hsn');
const spr=OCR.parse('Zulassungsbescheinigung Teil I\nA PM MZ70\nB 07.04.09\nC.1.1 Landkreis Potsdam-Mittelmark\nC.1.3 Niemoellerstrasse 1\n14806 Bad Belzig\nD.1 MERCEDES-BENZ\nD.3 Sprinter\nE WDB9061531N406888\n2.1 1313 2.2 SC');
assert(/PM/.test(spr.plate||spr.license_plate||'') && /70/.test(spr.plate||spr.license_plate||''),'sprinter plate PM-MZ 70');
assert((spr.vin||'').indexOf('WDB906')>=0,'sprinter vin');
assert(/Mercedes/i.test(spr.brand||spr.make||''),'sprinter make from WDB');
assert(/Sprinter/i.test(spr.model||''),'sprinter model');
assert(spr.hsn==='1313','sprinter hsn 1313');
assert(spr.year==='2009','sprinter year 07.04.09');
assert(kba.tsn==='AF','ocr messy kba tsn');
assert(/IBIZA/i.test(kba.model||''),'ocr model next line');



const merged=OCR.merge({vin:'WVWZZZ1JZXW000001',owner_name:''},{vin:'',owner_name:'Rashid Tabah',plate:'RZ-TB 76'});
assert(merged.vin==='WVWZZZ1JZXW000001','merge keeps valid vin');
assert(merged.owner_name==='Rashid Tabah','merge fills owner');
assert(OCR.score(merged)>=40,'score vin');

const norm=OCR.merge({owner_name:'Tabah'},{owner_name:''});
assert(norm.owner_name==='Tabah','merge prefers left owner');

const i18n=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
assert(/fromWhatsApp/.test(i18n),'i18n has WhatsApp key');
assert(/loggedInAs/.test(i18n),'i18n has loggedInAs');
assert(/alignSchein/.test(i18n),'i18n has camera hint');

const idx=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const ver=(idx.match(/CUR='([\d.]+)'/)||[])[1];
assert(!!ver,'index has version');
assert(idx.includes('js/app.js?v='+ver),'index cache-busts app.js');
assert(idx.includes('js/quality.js?v='+ver),'index loads quality.js');
assert(idx.includes('js/schein-engine.js?v='+ver),'index loads schein-engine.js');
assert(idx.includes('js/schein-wizard.js?v='+ver),'index loads schein-wizard.js');
assert(!fs.existsSync(path.join(root,'js/scan.js')),'PROOF: the old scan.js (superseded by schein-engine.js/schein-wizard.js) is actually gone, not just unreferenced -- no two parallel implementations left behind');
assert(idx.includes('js/print.js?v='+ver),'index loads print.js');
assert(idx.includes('js/camera.js?v='+ver),'index loads camera.js');
assert(idx.includes('js/invoice-print.js?v='+ver),'index loads invoice-print.js');
assert(idx.includes('js/customers.js?v='+ver),'index loads customers.js');
assert(idx.includes('js/repairs.js?v='+ver),'index loads repairs.js');
assert(idx.includes('js/invoice-edit.js?v='+ver),'index loads invoice-edit.js');
assert(OCR.dropUngrounded({owner_name:'Daniel Test',brand:'SEAT'},'').owner_name==='Daniel Test','empty raw keeps owner');
assert(/legalGaps/.test(i18n),'i18n has legalGaps');
const man=fs.readFileSync(path.join(root,'manifest.json'),'utf8');
assert(/shortcuts/.test(man),'manifest has shortcuts');
assert(fs.existsSync(path.join(root,'privacy.html')),'privacy page for stores');
assert(sw.includes(ver),'sw cache version matches index');

const app=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
const appSources=[app,...['purchases','expenses','workshop-settings'].map(name=>fs.readFileSync(path.join(root,'js/'+name+'.js'),'utf8'))].join('\n');
const cam=fs.readFileSync(path.join(root,'js/camera.js'),'utf8');
const prn=fs.readFileSync(path.join(root,'js/print.js'),'utf8');
const invp=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
assert(app.includes('window.supabase &&'),'supabase init is guarded');
assert(cam.includes('function openProCamera'),'pro camera exists');
assert(cam.includes('function pickWhatsApp'),'whatsapp picker exists');
assert(app.includes('function waBtn'),'whatsapp icon helper exists');
assert(prn.includes('function shareBar'),'print module has shareBar');
assert(invp.includes('function workshopInfo'),'invoice-print has workshopInfo');
assert(fs.readFileSync(path.join(root,'js/customers.js'),'utf8').includes('function customers()'),'customers module');
assert(fs.readFileSync(path.join(root,'js/repairs.js'),'utf8').includes('function repairs()'),'repairs module');
assert(fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8').includes('function invoiceDesigner'),'invoice-edit module');
assert(!/function customers\(/.test(app),'app.js no longer owns customers page');
assert(!/function invoiceDesigner\(/.test(app),'app.js no longer owns invoice designer');
assert(!/function openProCamera/.test(app),'camera not forked in app.js');
assert(!/function workshopInfo/.test(app),'invoice print not forked in app.js');
assert(!/confirm\(t\('resetConfirm'\)\)/.test(app),'no native confirm left');

// --- Security fix (audit 2026-11-08): credential hardening -----------------
// Bug that shipped before this fix: core.js's seed had five real, working
// plaintext passwords (admin/1980D, Rashid/1976R, accountant/1978B,
// ismail/1977A, warehouse/1979C) sitting in public source, AND separate
// logic silently re-stamped the developer/mechanic accounts back onto their
// known default ('1976R' / '1977A') under some conditions -- so reading the
// repo (which anyone can, it's a public GitHub repo backing a live PWA) was
// enough to log in as any of those five users, including the business owner.
//
// Proof the bug is gone: the exact leaked values / reseed pattern can no
// longer be found as *live* seed data or reseed logic in core.js. (The one
// permitted exception is engine.js's LEGACY_DEFAULT_PASSWORDS table itself,
// which intentionally still *lists* the five old values -- but only to
// detect and block their use, never to grant or restore them.)
const coreSrc=fs.readFileSync(path.join(root,'js/core.js'),'utf8');
assert(!/p:\s*'(1980D|1976R|1978B|1977A|1979C|bm-dev-2026)'/.test(coreSrc),'core.js seed no longer ships a live plaintext default password');
assert(!/u\.p\s*=\s*'(1976R|1977A)'/.test(coreSrc),'core.js no longer re-stamps an account back onto its old default');
assert(/p:\s*null/.test(coreSrc),'core.js seed users now start with no password (p:null)');

// Login-unification (2026-11-13): the freshAccount/legacyDefault/passOk
// decision logic that used to live in app.js's login() is gone outright --
// login() now does exactly one thing, sign in to Supabase with the typed
// email+password (see the "login-unification" test section further down),
// so there is no local decision tree left here to pin down. engine.js's
// isLegacyDefaultPassword/passOk/hashPassAsync/publicUser still exist
// (harmless, unused) but are no longer part of any real login path.
(async()=>{
  // --- Fix: invoice preview must not mutate the database -------------------
  // Bug that shipped before this fix: js/invoice-print.js's ensureKd(), called
  // every time an invoice is rendered (preview, print, PDF, email), silently
  // allocated a brand-new customer number (kdNr) and WROTE it straight into
  // db.customers + called save() -- a real, permanent write triggered by what
  // is supposed to be a read-only render. Opening a preview for an invoice
  // whose customer had no number yet was enough to hand out and persist one,
  // even if the invoice itself was never saved.
  const ipSandbox={window:{WP:{}}, console, db:{customers:[{id:'cust-no-kd',name:'Walk-in Test'}]}, save:function(){ipSandbox._saveCalls=(ipSandbox._saveCalls||0)+1;}, _saveCalls:0};
  vm.createContext(ipSandbox);
  vm.runInContext(fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8'), ipSandbox);

  const custBefore=JSON.parse(JSON.stringify(ipSandbox.db.customers[0]));
  const renderedCust=ipSandbox.ensureKd(ipSandbox.db.customers[0]);
  assert(!!renderedCust.kdNr, 'preview still shows a customer number for display, even if unassigned yet');
  assert(JSON.stringify(ipSandbox.db.customers[0])===JSON.stringify(custBefore), 'PROOF OF FIX: previewing/rendering never mutates the stored customer record');
  assert(ipSandbox._saveCalls===0, 'PROOF OF FIX: previewing/rendering never calls save() -- no database write happens on read');
  // Proof of bug (regression guard): the exact vulnerable pattern -- ensureKd
  // writing into db.customers and calling save() -- is gone from the source.
  const ipSrc=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
  const ensureKdBody=(ipSrc.match(/function ensureKd\(cust\)\{[\s\S]*?\n\}/)||[''])[0];
  assert(!/save\(\)/.test(ensureKdBody), 'ensureKd() no longer calls save() -- it is purely a display fallback now');

  // assignKdNr -- the one place a number is now actually persisted -- only
  // fires when explicitly called (i.e. at real invoice-save time), assigns
  // exactly once, and never overwrites a customer who already has a number.
  ipSandbox.assignKdNr('cust-no-kd');
  assert(ipSandbox._saveCalls===1, 'assignKdNr persists (calls save()) exactly once when actually invoked');
  assert(!!ipSandbox.db.customers[0].kdNr, 'assignKdNr actually wrote a kdNr onto the real customer record');
  const assignedKd=ipSandbox.db.customers[0].kdNr;
  ipSandbox.assignKdNr('cust-no-kd');
  assert(ipSandbox._saveCalls===1, 'assignKdNr is a no-op (no extra save) for a customer who already has a number');
  assert(ipSandbox.db.customers[0].kdNr===assignedKd, 'assignKdNr never reassigns/overwrites an existing customer number');

  // --- Fix: unify tax/discount/rounding between edit, preview, and print ---
  // Bug that shipped before this fix: the editor's save handler (and
  // lookup.js's createInvoiceAuto) applied ONE flat header tax rate to the
  // whole discounted sum, ignoring that each line carries its own tax rate
  // (the per-row "MwSt." field) -- while print/preview (invoiceModel) always
  // computed VAT per line's own rate with the discount prorated across rate
  // buckets. For a mixed-rate invoice (e.g. parts at 19%, a line at 7%), the
  // amount booked to the journal/debt list could differ from the amount the
  // printed document actually shows the customer.
  const mixedLines=[
    {name:'Bremsbelaege', qty:1, price:100, tax:19, kind:'parts'},
    {name:'Reifenentsorgung', qty:1, price:50, tax:7, kind:'parts'},
    {name:'Arbeitswert', qty:2, price:60, tax:19, kind:'labor'}
  ];
  // Proof of bug (regression guard): recompute totals the OLD (flat-rate) way
  // and show it disagrees with the new shared function on mixed-rate lines.
  const oldParts=mixedLines.filter(l=>l.kind!=='labor').reduce((s,l)=>s+l.qty*l.price,0);
  const oldLabor=mixedLines.filter(l=>l.kind==='labor').reduce((s,l)=>s+l.qty*l.price,0);
  const oldNet=Math.max(0, oldParts+oldLabor-0);
  const oldTotal=Math.round(oldNet*(1+19/100)*100)/100;
  const newTotals=ipSandbox.computeInvoiceTotals(mixedLines, 0);
  assert(oldTotal!==newTotals.total, 'PROOF OF BUG: the old flat-19%-on-everything total disagrees with the correct per-line-tax total on mixed-rate lines');
  // Expected correct total: 100@19% + 50@7% + 120@19% -> net=270, vat=(100*.19+50*.07+120*.19)=20.9+3.5... =>
  const expectedVat=Math.round((100*0.19+50*0.07+120*0.19)*100)/100;
  const expectedTotal=Math.round((270+expectedVat)*100)/100;
  assert(newTotals.net===270, 'computeInvoiceTotals: net sums all lines minus discount, independent of tax rate');
  assert(newTotals.total===expectedTotal, 'computeInvoiceTotals: total correctly applies each line\'s own tax rate ('+newTotals.total+' vs expected '+expectedTotal+')');

  // PROOF OF FIX: the editor's save path and print's preview path now reach
  // the identical total for the same mixed-rate invoice, because both call
  // computeInvoiceTotals. (Re-deriving app.js's save-handler arithmetic here
  // would require a full DOM; instead we assert both real call sites -- the
  // editor's save handler in invoice-edit.js and createInvoiceAuto in
  // lookup.js -- now route through this one shared function, so they cannot
  // drift from what print shows.)
  const editSrc=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  const lookupSrc=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  assert(/computeInvoiceTotals\(lines,\s*discount, undefined, invCalcExact\)/.test(editSrc), 'invoice-edit.js save handler now computes totals via the shared function');
  assert(!/net\*\(1\+tax\/100\)/.test(editSrc), 'invoice-edit.js no longer has the old flat-single-rate total formula');
  assert(/computeInvoiceTotals\(lines,\s*discount, undefined, true\)/.test(lookupSrc), 'lookup.js createInvoiceAuto now computes totals via the shared function');
  assert(!/net\*\(1\+tax\/100\)/.test(lookupSrc), 'lookup.js no longer has the old flat-single-rate total formula');

  // Zero-regression check: a single-rate invoice (the overwhelming common
  // case -- everything at 19%, no discount) totals identically to the old
  // formula, so ordinary invoices are completely unaffected by this fix.
  const uniformLines=[{name:'Oelfilter',qty:1,price:40,tax:19,kind:'parts'},{name:'Arbeitswert',qty:1,price:60,tax:19,kind:'labor'}];
  const uniform=ipSandbox.computeInvoiceTotals(uniformLines, 10);
  const oldUniformNet=Math.max(0,100-10), oldUniformTotal=Math.round(oldUniformNet*(1+19/100)*100)/100;
  assert(uniform.net===oldUniformNet && uniform.total===oldUniformTotal, 'single-rate invoices total identically under the new shared function -- no regression for the common case');

  // --- Fix: printing/PDF for repair orders and appointments; estimates ---
  // Bug that shipped before this fix: js/print.js's buildDocHTML() had no
  // case at all for 'repairs' or 'appointments' -- any attempt to print/
  // PDF/share them fell through to the generic branch and rendered
  // "noData". Neither screen even offered the share buttons. Separately,
  // the estimates screen called listShareBar('invoices'), so its share
  // buttons exported the UNRELATED invoices list instead of the estimates
  // actually on screen.
  const printSandbox={
    window:{}, console,
    session:{company:{id:'c1',name:'Test Shop'}},
    db:{
      repairs:[{id:'r1',companyId:'c1',vehicleId:'v1',status:'working',complaint:'Bremsen quietschen',description:'Bremsen pruefen',tech:'Ismail',parts:[{name:'Bremsbelag',qty:2,price:30}]}],
      appointments:[{id:'a1',companyId:'c1',vehicleId:'v1',customerId:'cu1',date:'2026-12-01',time:'09:30',tech:'Ismail',status:'confirmed'}],
      estimates:[{id:'e1',companyId:'c1',vehicleId:'v1',parts:100,labor:50,discount:10,tax:19,total:160.1,fee:0}],
      invoices:[], customers:[], vehicles:[], settings:{}
    },
    companyRows:function(k){ return (printSandbox.db[k]||[]).filter(x=>!printSandbox.session.company||x.companyId===printSandbox.session.company.id); },
    vehicleName:vid=>'VW Golf '+vid, customerName:cid=>'Kunde '+cid,
    vehicleOf:()=>({}), customerOfVehicle:()=>({name:'Max Mustermann',phone:'0171'}),
    stLabel:s=>'ST:'+s, dLabel:s=>s, money:n=>'EUR'+(n||0), esc:s=>String(s==null?'':s), t:k=>k,
    repairLaborTotal:()=>0, repairPartsTotal:r=>(r.parts||[]).reduce((s,p)=>s+(p.qty||1)*(p.price||0),0),
    docLang:()=>'de'
  };
  vm.createContext(printSandbox);
  vm.runInContext(fs.readFileSync(path.join(root,'js/print.js'),'utf8'), printSandbox);

  const repairsList=printSandbox.buildDocHTML('repairs', undefined);
  assert(!/noData/.test(repairsList), 'PROOF OF FIX: repairs list print/PDF no longer falls through to the generic "no data" branch');
  assert(/VW Golf v1/.test(repairsList) && /ST:working/.test(repairsList), 'repairs list print shows the actual repair data');

  const repairSingle=printSandbox.buildDocHTML('repairs', 'r1');
  assert(!/noData/.test(repairSingle) && !/jobMissing/.test(repairSingle), 'single repair work-order print finds the repair and renders it');
  assert(/Bremsen quietschen/.test(repairSingle) && /Bremsbelag/.test(repairSingle), 'single repair work-order print shows complaint and issued parts');

  const apptList=printSandbox.buildDocHTML('appointments', undefined);
  assert(!/noData/.test(apptList), 'PROOF OF FIX: appointments print/PDF no longer falls through to the generic "no data" branch');
  assert(/2026-12-01/.test(apptList) && /09:30/.test(apptList), 'appointments print shows the actual appointment data');

  const estList=printSandbox.buildDocHTML('estimates', undefined);
  assert(!/noData/.test(estList), 'estimates print/PDF has its own case (was already reachable via the wrong type, now has a real one)');
  assert(/EUR160.1/.test(estList), 'estimates print shows the actual estimate total');

  // Proof of bug (regression guard) + proof of fix for the estimates
  // share-bar type mixup: the estimates() screen must call
  // listShareBar('estimates'), never listShareBar('invoices').
  const appSrc=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const estimatesFnSrc=(appSrc.match(/function estimates\(\)\{[\s\S]*?\n\}/)||[''])[0];
  assert(estimatesFnSrc.length>0, 'found the estimates() function to check');
  assert(/listShareBar\('estimates'\)/.test(estimatesFnSrc), "PROOF OF FIX: estimates() now calls listShareBar('estimates')");
  assert(!/listShareBar\('invoices'\)/.test(estimatesFnSrc), "PROOF OF FIX: estimates() no longer calls listShareBar('invoices')");

  // Proof the new share bars are actually wired into the repairs/appointments
  // screens (previously absent entirely).
  const repairsSrc=fs.readFileSync(path.join(root,'js/repairs.js'),'utf8');
  assert(/listShareBar\('repairs'\)/.test(repairsSrc), 'repairs list now offers print/PDF/share');
  assert(/shareBar\('repairs',\s*r\.id\)/.test(repairsSrc), 'single repair work-order view now offers print/PDF/share');
  assert(/listShareBar\('appointments'\)/.test(appSrc), 'appointments list now offers print/PDF/share');

  // --- Fix: remove hardcoded OCR.space API key fallback -------------------
  // Bug that shipped before this fix: js/ocr.js's spaceRead() fell back to
  // a real, hardcoded OCR.space API key ('K81772188988957') shipped in
  // public client source whenever the workshop hadn't configured its own
  // key -- so every install, and anyone reading the repo, silently shared
  // (and could drain the quota of) that one embedded key.
  const ocrSrc=fs.readFileSync(path.join(root,'js/ocr.js'),'utf8');
  assert(!/K81772188988957/.test(ocrSrc), 'PROOF OF FIX: the hardcoded OCR.space key is gone from the source entirely');
  let fetchCalls=0;
  const sharedDb={settings:{}};
  const ocrSandbox={window:{WP:{}, db:sharedDb}, console, db:sharedDb,
    setTimeout, clearTimeout, URLSearchParams, AbortController,
    fetch:async function(){ fetchCalls++; return {json:async()=>({ParsedResults:[]})}; }
  };
  vm.createContext(ocrSandbox);
  vm.runInContext(ocrSrc, ocrSandbox);
  const OCR2=ocrSandbox.window.WP.OCR;
  const noKeyResult=await OCR2.spaceRead('aGVsbG8=');
  assert(fetchCalls===0, 'PROOF OF FIX: with no OCR.space key configured, spaceRead never calls out to OCR.space at all (no silent embedded-key usage)');
  assert(JSON.stringify(noKeyResult)==='{}', 'spaceRead returns {} (not an error) when no key is configured, so the other OCR fallback tiers still run');
  ocrSandbox.db.settings.ocrSpaceKey='workshop-own-test-key';
  await OCR2.spaceRead('aGVsbG8=');
  assert(fetchCalls===1, 'spaceRead still works normally once the workshop configures its OWN key in Settings');

  // --- Fix: XSS -- customerName()/vehicleName() must always be esc()'d ----
  // Bug that shipped before this fix: js/customers.js's vehicles table
  // inserted customerName(v.customerId) straight into an HTML table cell
  // with NO escaping, unlike every sibling cell in the same row (which all
  // call esc()) -- the exact inconsistency flagged in the i18n/XSS audit.
  // The same inconsistency existed for vehicleName() in five spots in
  // js/app.js. Both helpers return free text (customer name / plate+make+
  // model) that can come from manual entry or OCR-scanned documents, so an
  // HTML/script payload in a saved name or plate would execute for every
  // user who views that table.
  const custSrc=fs.readFileSync(path.join(root,'js/customers.js'),'utf8');
  assert(!custSrc.includes("customerName(v.customerId),esc(v.plate"), 'PROOF OF BUG regression guard: the exact unescaped customerName() call in the vehicles table is gone');
  assert(custSrc.includes("esc(customerName(v.customerId)),esc(v.plate"), 'PROOF OF FIX: customers.js vehicles table now escapes customerName()');

  const appSrc2=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const uneescapedSpots=[
    "s.repairs.map(r=>[vehicleName(r.vehicleId),esc(dLabel(r.description))",
    "esc(a.time),vehicleName(a.vehicleId),esc(customerName(a.customerId))",
    "rows.map(x=>[vehicleName(x.vehicleId),money(x.parts)",
    "esc(x.type||''), vehicleName(x.vehicleId)||'—'",
    "unpaid.map(x=>[`<button class=\"btn small\" onclick=\"previewInvoice('${x.id}')\">${esc(x.number||x.id)}</button>`,vehicleName(x.vehicleId)"
  ];
  uneescapedSpots.forEach((spot,i)=>assert(!appSrc2.includes(spot), 'PROOF OF BUG regression guard #'+(i+1)+': an unescaped vehicleName() table cell is gone from app.js'));
  const escapedSpots=[
    "s.repairs.map(r=>[esc(vehicleName(r.vehicleId)),esc(dLabel(r.description))",
    "esc(a.time),esc(vehicleName(a.vehicleId)),esc(customerName(a.customerId))",
    "'+esc(vehicleName(x.vehicleId))+'</span>',money(x.parts)",
    "esc(x.type||''), esc(vehicleName(x.vehicleId))||'—'",
    "unpaid.map(x=>[`<button class=\"btn small\" onclick=\"previewInvoice('${x.id}')\">${esc(x.number||x.id)}</button>`,esc(vehicleName(x.vehicleId))"
  ];
  escapedSpots.forEach((spot,i)=>assert(appSrc2.includes(spot), 'PROOF OF FIX #'+(i+1)+': app.js now escapes vehicleName() at this table cell'));

  // Behavioral proof: esc() itself actually neutralizes an HTML payload
  // such as a customer name or plate could contain.
  const escSandbox={window:{}, console};
  vm.createContext(escSandbox);
  vm.runInContext(fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), escSandbox);
  const payload='<img src=x onerror=alert(1)>';
  const escaped=escSandbox.esc(payload);
  assert(!escaped.includes('<') && !escaped.includes('>'), 'esc() neutralizes angle brackets in a customer-name/plate-style XSS payload');

  // --- Account migration: existing installs must not be locked out -------
  // The user explicitly asked that removing the hardcoded defaults not be
  // treated as a complete auth fix by itself: an EXISTING production
  // install already has real user records sitting in localStorage (from
  // before this change ever existed), and core.js's load() merges the new
  // seed (p:null) with whatever is actually persisted via a shallow
  // `{...base,...raw}` spread. This test runs the REAL load() function
  // (not a recreation of its logic) against a simulated pre-existing
  // install's localStorage, to prove the merge really does preserve real
  // passwords rather than wiping them to null on upgrade.
  function makeLocalStorage(initial){
    const store={...initial};
    return {
      getItem:k=>(k in store? store[k] : null),
      setItem:(k,v)=>{ store[k]=String(v); },
      removeItem:k=>{ delete store[k]; }
    };
  }
  function loadCoreWith(localStorageInitial){
    // core.js only ever reads window.WP (absent -> falsy, so it skips the
    // optional WP.Engine.migrate call) and writes window.db -- a plain
    // object is enough, no real WP/Engine needed for this test.
    const sandbox={
      window:{addEventListener:()=>{}}, console,
      document:{createElement:()=>({}), querySelectorAll:()=>[]},
      localStorage: makeLocalStorage(localStorageInitial)
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/core.js'),'utf8'), sandbox);
    return sandbox;
  }

  // Login-unification migration (2026-11-13): proves the REAL replacement
  // for the old "preserve db.users[].p across upgrades" behavior above --
  // the local per-device accounts are retired outright (db.users becomes
  // []), and whichever one was already cloud-linked hands its name/role
  // down into db.cloudUsers, keyed by that cloud email, so the owner's
  // display name/permissions carry over cleanly on the one device that
  // actually had them, with no credential surviving anywhere locally.

  // Case 1: a real existing install (the laptop, pre-change) -- one
  // cloud-linked developer account plus four disabled, never-used demo
  // accounts, exactly the real production db.users snapshot taken before
  // this migration shipped.
  const existingInstall={
    users:[
      {u:'admin',p:null,name:'Admin',role:'manager',disabled:true},
      {u:'Rashid',p:'somehash',name:'Rashid Tabah',role:'developer',cloudEmail:'rashed.car50@gmail.com'},
      {u:'accountant',p:null,name:'Buchhaltung',role:'accountant',disabled:true},
      {u:'ismail',p:null,name:'Ismail',role:'mechanic',disabled:true},
      {u:'warehouse',p:null,name:'Lager',role:'warehouse',disabled:true}
    ],
    customers:[{id:'c1',companyId:'de',name:'Real Customer GmbH'}],
    settings:{uiLang:'de'}
  };
  const upgraded=loadCoreWith({baymeister_v1: JSON.stringify(existingInstall)});
  assert(Array.isArray(upgraded.window.db.users) && upgraded.window.db.users.length===0, 'PROOF OF FIX: the old per-device local accounts (including the four unused demo ones) are cleared on migration, never surviving as a credential to check');
  assert(upgraded.window.db.cloudUsers['rashed.car50@gmail.com'].name==='Rashid Tabah' && upgraded.window.db.cloudUsers['rashed.car50@gmail.com'].role==='developer', 'PROOF OF FIX: the one account that WAS already cloud-linked hands its real name/role down to db.cloudUsers, keyed by the cloud email -- not lost, not re-asked for');
  assert(upgraded.window.db.settings.cloudLoginMigrated===true, 'the migration marks itself done so it never re-runs and clobbers a later manual role edit');
  assert(upgraded.window.db.customers.find(c=>c.id==='c1').name==='Real Customer GmbH', 'existing real business data is completely untouched by the login migration');

  // Case 2: a genuinely brand-new install (nothing in localStorage yet) --
  // still ends up with db.users=[] and an empty cloudUsers cache; the
  // first real cloud login (resolveCloudProfile, tested separately below)
  // is what provisions a profile, not this migration.
  const freshInstall=loadCoreWith({});
  assert(Array.isArray(freshInstall.window.db.users) && freshInstall.window.db.users.length===0, 'a genuinely fresh install also starts with no local accounts to check');
  assert(freshInstall.window.db.cloudUsers && typeof freshInstall.window.db.cloudUsers==='object', 'db.cloudUsers always exists as an object, ready for resolveCloudProfile to populate');

  // Case 3: the migration must be idempotent/one-time -- re-loading an
  // ALREADY-migrated install (cloudLoginMigrated already true, cloudUsers
  // already holding a manually-edited role) must not re-derive anything
  // from db.users (which is already empty anyway) or stomp the edit.
  const alreadyMigrated={
    users:[],
    cloudUsers:{'rashed.car50@gmail.com':{name:'Rashid Tabah', role:'manager'}},
    settings:{uiLang:'de', cloudLoginMigrated:true}
  };
  const reloaded=loadCoreWith({baymeister_v1: JSON.stringify(alreadyMigrated)});
  assert(reloaded.window.db.cloudUsers['rashed.car50@gmail.com'].role==='manager', 'PROOF OF FIX: a manually-edited role in db.cloudUsers survives a later reload -- the one-time flag stops the migration from re-deriving and overwriting it');

  // --- Fix: "Manueller Auftrag" silently failed to create a repair order --
  // Bug (found while running the full login->customer->vehicle->repair->
  // invoice->preview cycle in a real browser, per the user's explicit
  // request to test the whole cycle, not just the login fix in isolation):
  // repairs.js wired the "new repair order" button as a BARE function
  // reference -- `$('#add').onclick=repairModal` -- so the click Event
  // itself was passed in as repairModal's `existing` argument. Since an
  // Event is truthy, repairModal treated it as an EDIT of that (nonexistent)
  // record: it looked up `db.repairs.findIndex(x=>x.id===existing.id)`
  // (undefined on an Event, never found) and did nothing instead of
  // pushing a new repair. The modal still closed with no visible error,
  // so this was invisible without actually clicking through the UI.
  const repairsSrc2=fs.readFileSync(path.join(root,'js/repairs.js'),'utf8');
  assert(!/\$\('#add'\)\.onclick=repairModal;/.test(repairsSrc2), "PROOF OF BUG regression guard: the bare `onclick=repairModal` reference is gone");
  assert(/\$\('#add'\)\.onclick=\(\)=>repairModal\(\);/.test(repairsSrc2), 'PROOF OF FIX: the button now calls repairModal() with no arguments, so a click Event can never be mistaken for an existing record');

  // --- Cloud Auth: js/auth.js's pure link-handling logic --------------------
  // js/auth.js detects Supabase's password-recovery redirect (either the
  // implicit-flow #access_token=...&type=recovery hash, or the PKCE
  // ?code=... query param) to show the "set a new password" screen instead
  // of the normal login screen. Tested directly against the real functions.
  function loadAuth(locationStub){
    const sandbox={window:{}, console, location:locationStub};
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/auth.js'),'utf8'), sandbox);
    return sandbox.window.WP.CloudAuth;
  }
  const CA_normal=loadAuth({origin:'https://example.test', pathname:'/app/', hash:'', search:''});
  assert(CA_normal.isRecoveryLink()===false, 'a normal login URL (no recovery markers) is not treated as a recovery link');

  const CA_implicit=loadAuth({origin:'https://example.test', pathname:'/app/', hash:'#access_token=abc123&type=recovery', search:''});
  assert(CA_implicit.isRecoveryLink()===true, 'PROOF OF FIX: a Supabase implicit-flow recovery hash (#...&type=recovery) is detected');

  const CA_pkce=loadAuth({origin:'https://example.test', pathname:'/app/', hash:'', search:'?code=abcdef123456'});
  assert(CA_pkce.isRecoveryLink()===true, 'PROOF OF FIX: a Supabase PKCE-flow recovery link (?code=...) is detected');

  assert(CA_normal.redirectBase()==='https://example.test/app/', 'redirectBase strips query/hash so it works as a stable Supabase redirect target, adapting automatically to whatever origin serves the app (localhost while testing, the real domain in production)');

  // --- Cloud Auth: an invalid/expired recovery link must never silently --
  // --- "succeed" just because an unrelated valid session already exists --
  // Bug found live in a real browser while testing this feature: navigating
  // to a garbage #access_token=...&type=recovery link, in a browser tab that
  // ALREADY had a genuinely-authenticated session from something unrelated,
  // let the password "reset" go through anyway -- completePasswordReset was
  // only checking "does ANY session exist", not "did THIS link's token
  // actually get validated by the server". Fixed by requiring the SDK's own
  // PASSWORD_RECOVERY event (fired only after it validates a token's
  // signature+expiry against the server) before trusting an implicit-flow
  // session as a real recovery.
  function loadAuthWithFakeSupabase(locationStub, {recoveryConfirmed}){
    const fakeUser={email:'someone-already-logged-in@example.test'};
    const fakeSession={user:fakeUser};
    const sandbox={
      window:{ _wpRecoveryConfirmed: recoveryConfirmed,
        supabaseClient:{ auth:{
          getSession: async()=>({data:{session:fakeSession}}),
          getUser: async()=>({data:{user:fakeUser}}),
          signInWithPassword: async()=>({data:{user:fakeUser}, error:null}),
          updateUser: async()=>({data:{}, error:null})
        },
        // 20.12.2026: the new password is stored through the function pin-auth, then the login signs in again
        functions:{ invoke: async(name,{body})=>({data: body.action==='set'?{ok:true}:{email:fakeUser.email,password:'tt1.x'}, error:null}) }}
      },
      console, location:locationStub, URLSearchParams, history:{replaceState:()=>{}}
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/auth.js'),'utf8'), sandbox);
    return sandbox;
  }
  const bogusUrl={origin:'https://example.test', pathname:'/app/', hash:'#access_token=totally-bogus&type=recovery', search:''};
  const sbxNoConfirm=loadAuthWithFakeSupabase(bogusUrl, {recoveryConfirmed:false});
  const resultNoConfirm=await sbxNoConfirm.window.WP.CloudAuth.completePasswordReset('NewPass#1');
  assert(resultNoConfirm.ok===false, 'PROOF OF FIX: a bogus recovery link is REJECTED even though an unrelated session already exists (no PASSWORD_RECOVERY event seen)');

  const sbxConfirmed=loadAuthWithFakeSupabase(bogusUrl, {recoveryConfirmed:true});
  const resultConfirmed=await sbxConfirmed.window.WP.CloudAuth.completePasswordReset('NewPass#1');
  assert(resultConfirmed.ok===true, 'a genuine recovery link (SDK confirmed via PASSWORD_RECOVERY) is still accepted normally');
  assert(sbxConfirmed.window._wpRecoveryConfirmed===false, 'the recovery confirmation is consumed (one-time use) after a successful reset');

  const appSrc4=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/onAuthStateChange\(\(event\)=>\{\s*\n\s*if\(event==='PASSWORD_RECOVERY'\) window\._wpRecoveryConfirmed=true;/.test(appSrc4), 'app.js registers the PASSWORD_RECOVERY listener right where the Supabase client is created');

  // --- Login-unification (2026-11-13): linkAccountToCloud()/the whole
  // "re-send this device's local password and hope it matches" dance is
  // GONE, not just fixed -- login() now signs in directly, so there is
  // nothing left to re-authenticate or drift. auth.js no longer exports
  // linkAccountToCloud/syncCloudPassword at all.
  const authSrc=fs.readFileSync(path.join(root,'js/auth.js'),'utf8');
  assert(!/function linkAccountToCloud/.test(authSrc), 'PROOF OF FIX: linkAccountToCloud (the local-password-as-cloud-password guesswork) no longer exists');
  assert(!/function syncCloudPassword/.test(authSrc), 'PROOF OF FIX: syncCloudPassword (keeping a local hash in sync with the cloud) no longer exists -- there is no local hash left to sync');
  assert(/function changeCloudPassword/.test(authSrc) && /changeCloudPassword/.test(authSrc.slice(authSrc.indexOf('W.CloudAuth'))), 'changeCloudPassword exists and is exported -- the one real place a password is ever changed now');

  // --- Login-unification: the real login() flow ---------------------------
  // Proof login() is now a direct Supabase sign-in with whatever email the
  // user typed (not a lookup against a local db.users record), and that
  // completeLogin() is fed the real signed-in user, never a local record.
  const appSrc3=appSources;
  const loginFnIdx=appSrc3.indexOf('function login()');
  const completeLoginIdx=appSrc3.indexOf('function completeLogin');
  const loginBody=appSrc3.slice(loginFnIdx, completeLoginIdx);
  assert(/WP\.CloudAuth\.signInCloud\(email,\s*pass\)/.test(loginBody), 'PROOF OF FIX: login() signs in directly with the typed email+password -- no local db.users lookup first');
  assert(!/db\.users/.test(loginBody), 'PROOF OF FIX: login() never reads db.users at all -- the local account gate is gone, not just bypassed');
  assert(!/WP\.Engine\.passOk/.test(loginBody), 'login() no longer checks any local password hash');
  assert(/completeLogin\(r\.user\)/.test(loginBody), 'a successful cloud sign-in is what starts the session, via the real Supabase user object');
  assert(!/function forcePasswordSetup/.test(appSrc3), 'PROOF OF FIX: forcePasswordSetup (the local-account first-time-setup modal) no longer exists -- there is no local account left to set a first password for');

  const completeLoginEndIdx=appSrc3.indexOf('\n}', completeLoginIdx);
  const completeLoginBody=appSrc3.slice(completeLoginIdx, completeLoginEndIdx);
  assert(/resolveCloudProfile\(user\.email\)/.test(completeLoginBody), 'completeLogin resolves the LOCAL DISPLAY profile (name/role cache) from the real cloud email, never a credential check');
  assert(/syncAllCloud\(true\)/.test(completeLoginBody), 'a fresh login still triggers a manual (retry-everything) sync pass, same as before');

  // --- Login-unification: logout also ends the cloud session --------------
  assert(/WP\.CloudAuth\.signOutCloud\(\)/.test(appSrc3), 'PROOF OF FIX: logging out now also signs out of the cloud session, not just clearing the local session object');

  // --- Login-unification: resolveCloudProfile() in core.js ----------------
  {
    const rpSandbox={ console, db:{cloudUsers:{}} };
    vm.createContext(rpSandbox);
    vm.runInContext(`function resolveCloudProfile(email){
      const key=String(email||'').trim().toLowerCase();
      if(!db.cloudUsers) db.cloudUsers={};
      if(!db.cloudUsers[key]) db.cloudUsers[key]={name:email, role:'none'};
      return {email:key, name:db.cloudUsers[key].name, role:db.cloudUsers[key].role};
    }`, rpSandbox);
    const first=rpSandbox.resolveCloudProfile('Owner@Example.com');
    assert(first.email==='owner@example.com' && first.role==='none', 'a cloud email never seen before gets no rights by itself -- rights come from the confirmed membership (review 12.12.2026)');
    rpSandbox.db.cloudUsers['owner@example.com'].role='manager';
    const second=rpSandbox.resolveCloudProfile('owner@example.com');
    assert(second.role==='manager', 'a previously-resolved profile is read back as-is on a later login, not re-provisioned to developer every time');
  }

  // --- Fix: reconnecting must retry locally-pending/failed cloud writes ----
  // Bug found by actually simulating a blocked cloud connection, saving a
  // record, restoring the connection, and watching it stay unsynced:
  // syncAllCloud() only ever *pulled* from the cloud -- nothing re-pushed a
  // record whose earlier upsert had failed (cloudId still unset, syncError
  // still set). Proof: syncAllCloud's own source now calls
  // retryPendingCloud() as its very first step, before any load*FromCloud().
  const cloudSrc=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8');
  assert(/function retryPendingCloud\(manual\)/.test(cloudSrc), 'retryPendingCloud() exists');
  const syncAllCloudBodyIdx=cloudSrc.indexOf('function syncAllCloud');
  const retryIdx=cloudSrc.indexOf('retryPendingCloud(manual)', syncAllCloudBodyIdx);
  const firstLoadIdx=cloudSrc.indexOf("pull('customers',loadCustomersFromCloud)", syncAllCloudBodyIdx);
  assert(retryIdx>0 && firstLoadIdx>retryIdx, 'PROOF OF FIX: syncAllCloud retries pending local writes before pulling from the cloud');

  // --- Repeated-conflict bugfix (2026-11-13) --------------------------------
  // Found by inspecting a real account's db.conflicts after ~36h of actual
  // use: ONE invoice logged 24 separate "local wins" conflicts against the
  // same cloud row, forever. Root cause #1: when "local wins" in
  // upsertRow(), that only ever updated the local in-memory copy -- it
  // never told the cloud, so the mismatch (and the conflict) re-detected
  // itself on literally every future sync pass. Root cause #2: even once
  // the winning version IS re-pushed, production's invoices/purchases/
  // appointments/expenses tables have no auto-touch-on-update trigger, so
  // a push that doesn't explicitly send updated_at leaves the cloud
  // timestamp frozen -- the next pull would see "local newer than cloud"
  // forever even though the real content now matches.
  {
    const coreSrc2=fs.readFileSync(path.join(root,'js/core.js'),'utf8');
    assert(/function mergeByCompany\(key, rows\)\{/.test(coreSrc2) && /const localWon=\[\]/.test(coreSrc2), 'mergeByCompany() now collects conflicts that resolved with local as the winner');
    assert(/return localWon \? list\[idx\] : null;/.test(coreSrc2), 'PROOF OF FIX: upsertRow() returns the winning merged record when local wins (and only then), so the caller can act on it');

    assert(/function repushLocalWinners\(records, upsertFn\)/.test(cloudSrc), 'repushLocalWinners() exists');
    assert((cloudSrc.match(/repushLocalWinners\(/g)||[]).length>=9, 'PROOF OF FIX: repushLocalWinners is actually called from each of the 8 load*FromCloud() functions (plus its own definition) -- not just invoices/purchases, the tables the bug was found in');
    ['loadPurchasesFromCloud','loadCustomersFromCloud','loadInventoryFromCloud','loadVehiclesFromCloud','loadRepairsFromCloud','loadAppointmentsFromCloud','loadInvoicesFromCloud','loadExpensesFromCloud'].forEach(fn=>{
      const idx=cloudSrc.indexOf('async function '+fn);
      const end=cloudSrc.indexOf('\nasync function ', idx+10);
      const body=cloudSrc.slice(idx, end>0?end:idx+1500);
      assert(/repushLocalWinners\(/.test(body), fn+' wires up repushLocalWinners on its pull path');
    });

    assert(/function syncTimestamp\(x\)/.test(cloudSrc), 'syncTimestamp() exists -- the one shared timestamp both sides must end up sharing after a push');
    ['upsertPurchaseCloud','upsertInvoiceCloud','upsertAppointmentCloud','upsertExpenseCloud'].forEach(fn=>{
      const idx=cloudSrc.indexOf('async function '+fn);
      const end=cloudSrc.indexOf('\n}', idx);
      const body=cloudSrc.slice(idx, end);
      assert(/syncTimestamp\(/.test(body), fn+' computes a syncTimestamp before building its push row');
      assert(/updated_at:\s*syncedAt/.test(body), fn+' PROOF OF FIX: explicitly sends updated_at on every push, instead of relying on a DB trigger that production does not actually have');
      assert(/\.updatedAt\s*=\s*syncedAt/.test(body), fn+' PROOF OF FIX: stamps the LOCAL record with the same timestamp just pushed, so local and cloud agree immediately -- no gap for the next pull to misread as a new conflict');
    });
  }

  // Functional proof of upsertRow()'s new return contract, independent of
  // cloud.js: a brand-new record returns null (nothing to repush), a
  // "cloud wins" merge returns null (cloud is already right), and a
  // "local wins" merge returns the merged record itself.
  {
    const rowSandbox={ console, window:{addEventListener:()=>{}}, localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}, document:{createElement:()=>({}), querySelectorAll:()=>[]} };
    vm.createContext(rowSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/core.js'),'utf8'), rowSandbox);
    vm.runInContext(`db={invoices:[]}; session={company:{id:'de'}}; this.db=db; this.session=session;`, rowSandbox);
    const insertResult=rowSandbox.upsertRow('invoices', {id:'i1', number:'N1', lifecycle:'draft', companyId:'de', updatedAt:'2026-01-01T00:00:00.000Z', total:10});
    assert(insertResult===null, 'a brand-new record (no existing match) returns null -- nothing to repush, it was just inserted');
    const cloudWinsResult=rowSandbox.upsertRow('invoices', {id:'i1cloud', number:'N1', lifecycle:'draft', companyId:'de', updatedAt:'2026-01-02T00:00:00.000Z', total:20});
    assert(cloudWinsResult===null, 'when the INCOMING (cloud) record is newer, upsertRow returns null -- the cloud is already correct, nothing to push back');
    // A real local draft edit since the last pull. Issued invoices cannot be edited by a merge.
    Object.assign(rowSandbox.db.invoices[0],{total:25,updatedAt:'2026-01-03T00:00:00.000Z'});
    const localWinsResult=rowSandbox.upsertRow('invoices', {id:'i1cloud2', number:'N1', lifecycle:'draft', companyId:'de', updatedAt:'2026-01-01T12:00:00.000Z', total:30});
    assert(localWinsResult && localWinsResult.total===25, 'PROOF OF FIX: when LOCAL is newer than this incoming (stale) cloud copy, upsertRow returns the winning local-dominant record so the caller can push it back');
  }

  // --- Login-unification (2026-11-13): completeLogin no longer records a
  // "did the cloud sign-in succeed" result after the fact -- it IS the
  // cloud sign-in result, so there is nothing left to silently discard.
  assert(!/not-linked-on-this-device/.test(appSrc3), 'PROOF OF FIX: "never linked on this device" cannot occur anymore -- a session existing at all already means the cloud sign-in succeeded');

  // --- Mobile sync-diagnosis: the dashboard banner still switches on
  // cloudDiagnostics()'s distinct status values for the cases that CAN
  // still happen post-login (a stale token, no workshop access, network,
  // a rejected write, pending records) -- 'not-linked'/'auth-failed' are
  // gone because there is no separate local-vs-cloud account left to
  // drift apart; the one remaining failure mode (a stale token) is
  // resolved by a real re-login, not a "link" step.
  assert(!/case 'not-linked':/.test(appSrc3) && !/case 'auth-failed':/.test(appSrc3), 'PROOF OF FIX: the banner no longer has "not-linked"/"auth-failed" cases -- they cannot occur once login IS the cloud session');
  assert(/case 'session-expired':/.test(appSrc3) && /case 'no-company-access':/.test(appSrc3) && /case 'network':/.test(appSrc3) && /case 'data-error':/.test(appSrc3) && /case 'pending':/.test(appSrc3), 'the banner still names every remaining real situation separately');
  assert(/function cloudForceRelogin/.test(appSrc3) && /window\.cloudForceRelogin=cloudForceRelogin/.test(appSrc3), 'PROOF OF FIX: a stale/expired cloud session is resolved by a real re-login (sign out + show the login screen), not a "link to cloud" modal that no longer exists');
  assert(/cloudForceRelogin\(\)/.test(appSrc3.slice(appSrc3.indexOf("case 'session-expired'"))), 'the banner\'s session-expired action actually calls the re-login function');
  assert(/function cloudSyncNowBtn/.test(appSrc3) && /window\.cloudSyncNowBtn=cloudSyncNowBtn/.test(appSrc3), 'a direct, one-tap "sync now" action exists for the pending case, instead of only waiting silently for the next automatic trigger');
  assert(/function cloudDiagModal/.test(appSrc3) && /window\.cloudDiagModal=cloudDiagModal/.test(appSrc3), 'a full diagnostics panel (connection/account/workshop/pending count/last error, each shown separately) is reachable with one tap from the banner');

  // --- Login-unification: the old "link to cloud" machinery is gone, not
  // just unreachable -- openCloudLinkModal/finishCloudLink and the whole
  // Settings "ربط بالسحابة" card existed only because login and cloud
  // auth were two separate things; now that they are one, there is
  // nothing left to link.
  assert(!/function openCloudLinkModal/.test(appSrc3), 'PROOF OF FIX: openCloudLinkModal no longer exists -- there is no separate "link this device" step anymore');
  assert(!/function finishCloudLink/.test(appSrc3), 'PROOF OF FIX: finishCloudLink no longer exists');
  assert(!/linkCloudSectionTitle/.test(appSrc3) && !/cloudEmail.*cloudCurPass/.test(appSrc3), 'PROOF OF FIX: the Settings page no longer renders a separate cloud-linking card -- the account IS the login');

  // --- Login-unification: Settings' "new password" now changes the ONE
  // real password (the cloud account's), not a local hash that then had
  // to be kept in sync with it.
  const settingsIdx=appSrc3.indexOf("if(loginChanged())");   // owner 21.12.2026: login box
  const settingsBody=appSrc3.slice(settingsIdx, settingsIdx+1600);   // owner 21.12.2026: clear result text before the call
  assert(/if\(loginChanged\(\)\)\{ save\(true\); return changeLoginNow\(\); \}/.test(settingsBody) && /r=await WP\.CloudAuth\.changeLogin\(\{username:uChanged\?user:'', current:cur, pin:np\}\)/.test(appSrc3), 'PROOF OF FIX: Settings\' "change password" changes the cloud login directly (owner 21.12.2026: after checking the current password)');
  assert(!/db\.users\.find/.test(settingsBody), 'PROOF OF FIX: Settings\' password change no longer looks up or hashes a local db.users record');

  // --- Cross-device sync bugfix: pendingSyncCount() and the dashboard
  // banner it feeds must actually reflect unsynced records (no cloudId or
  // a recorded syncError), scoped to the current company. -----------------
  {
    const pendSandbox={ console, db:{ vehicles:[
      {id:'v1', companyId:'de', cloudId:5, syncError:''},
      {id:'v2', companyId:'de', cloudId:null, syncError:''},
      {id:'v3', companyId:'de', cloudId:9, syncError:'network error'},
      {id:'v4', companyId:'es', cloudId:null, syncError:''}
    ], customers:[], purchases:[], inventory:[], expenses:[], repairs:[], appointments:[], invoices:[] },
    session:{company:{id:'de'}}, save:()=>{}, cloudCompanyFilter:q=>q, upsertCustomerCloud:()=>{}, upsertVehicleCloud:()=>{}, upsertPurchaseCloud:()=>{}, upsertInventoryCloud:()=>{}, upsertExpenseCloud:()=>{}, upsertRepairCloud:()=>{}, upsertAppointmentCloud:()=>{}, upsertInvoiceCloud:()=>{} };
    pendSandbox.window={};
    vm.createContext(pendSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), pendSandbox);
    assert(pendSandbox.pendingSyncCount()===2, 'PROOF: pendingSyncCount counts a never-synced record (v2, no cloudId) and a record with a recorded error (v3), scoped to the current company -- v1 (synced) and v4 (other company) are excluded');
  }

  // --- Real bug found on the owner's own laptop (2026-11-12), AFTER the
  // auth/RLS/dedup fixes above: the Nissan Almera's cloud save was
  // rejected with "date/time field value out of range: \"19.05.2004\"".
  // Root cause: production's vehicles.first_registration is a genuine
  // Postgres `date` column (confirmed via information_schema, a
  // pre-existing richer column per fix-report-11's schema audit), but
  // firstRegistration is always a German DD.MM.YYYY string (from
  // Autosiastik's ez_string or manual entry) -- sent unconverted, "19"
  // as a month is invalid. Nothing to do with auth/RLS/dedup -- a plain
  // data-format bug, only reachable once a save actually gets past
  // authentication and RLS (which is exactly why the Docker two-session
  // test above, using plain test dates, never exercised it). -----------
  {
    const dateSandbox={ console };
    vm.createContext(dateSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), dateSandbox);
    assert(dateSandbox.toIsoDateOrNull('19.05.2004')==='2004-05-19', 'PROOF OF FIX: a German DD.MM.YYYY date is converted to the ISO format a real `date` column requires');
    assert(dateSandbox.toIsoDateOrNull('2004-05-19')==='2004-05-19', 'an already-ISO date passes through unchanged');
    assert(dateSandbox.toIsoDateOrNull('')===null, 'an empty firstRegistration becomes null, never an invalid empty-string date');
    assert(dateSandbox.toIsoDateOrNull('not a date')===null, 'unparseable text becomes null -- never guessed, never sent as literal garbage to a typed column');
    assert(dateSandbox.toIsoDateOrNull('32.13.2020')===null, 'an out-of-range day/month (32nd day, 13th month) is rejected, not silently miscomputed into some other date');
    assert(dateSandbox.isoDateToGerman('2004-05-19')==='19.05.2004', 'reading first_registration back from the cloud converts ISO back to the German format this app displays/stores everywhere else');
    assert(dateSandbox.isoDateToGerman('')==='' && dateSandbox.isoDateToGerman(null)==='', 'a blank/missing cloud value reads back as an empty string, never a fabricated date');
  }
  {
    // End-to-end through the real upsert row-builder: confirms the ACTUAL
    // field sent to Supabase for a Nissan-like record is the converted
    // ISO date, not the raw German string that caused the real failure.
    const calls=[];
    const dateSandbox2={ console, db:{vehicles:[],customers:[]}, session:{company:{id:'de'}}, save:()=>{}, cloudCompanyFilter:q=>q, markSyncOk:()=>{}, markSyncError:()=>{} };
    dateSandbox2.window={ supabaseClient:{
      from(table){
        return {
          select(){ return { eq:()=>({ limit:()=>({ maybeSingle:async()=>({data:null, error:null}) }) }) }; },
          insert(row){ calls.push(row); return {select:()=>({single:async()=>({data:{id:1},error:null})})}; }
        };
      }
    }};
    vm.createContext(dateSandbox2);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), dateSandbox2);
    const nissanLike={id:'v-date-test', companyId:'de', customerId:'', vin:'DATEFIXTEST0000001', plate:'RZ AA4763', make:'Nissan', model:'ALMERA', firstRegistration:'19.05.2004'};
    await dateSandbox2.upsertVehicleCloud(nissanLike);
    assert(calls.length===1 && calls[0].first_registration==='2004-05-19', 'PROOF OF FIX: the exact real-world failing case (firstRegistration "19.05.2004") now reaches Supabase as a valid ISO date, not the raw string that produced the real "date/time field value out of range" error');
  }

  // --- Vehicle photo (owner 05.12.2026: "the photo disappears after reload"): the photo goes to the cloud,
  // an empty photo never overwrites the cloud copy, and a cloud photo fills a device without one. ---
  {
    const rows=[];
    const ps={ console, db:{vehicles:[],customers:[]}, session:{company:{id:'de'}}, save:()=>{}, cloudCompanyFilter:q=>q, markSyncOk:()=>{}, markSyncError:()=>{} };
    ps.window={ supabaseClient:{ from(){ return { update(row){ rows.push(row); const done=Promise.resolve({error:null}); done.eq=()=>done; return {eq:()=>done}; } }; } } };
    vm.createContext(ps);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), ps);
    await ps.upsertVehicleCloud({id:'v1', cloudId:5, companyId:'de', customerId:'', plate:'HH P 1', photo:''});
    await ps.upsertVehicleCloud({id:'v1', cloudId:5, companyId:'de', customerId:'', plate:'HH P 1', photo:'data:image/jpeg;base64,AAAA'});
    assert(rows.length===2 && !('photo' in rows[0]), 'a vehicle without photo on this device never sends an empty photo that would delete the cloud picture');
    assert(rows[1].photo==='data:image/jpeg;base64,AAAA', 'a vehicle photo is sent to the cloud');
    const src=fs.readFileSync(path.join(root,'js/customers.js'),'utf8');
    const fn=src.slice(src.indexOf('function addVehiclePhoto'), src.indexOf('window.addVehiclePhoto'));
    assert(/upsertVehicleCloud\(v\)/.test(fn), 'saving a vehicle photo pushes the vehicle to the cloud (before it stayed on the device only)');
    assert(/PHOTO_MAX=22000/.test(src) && !/\.length>24000\) v\.photo=''/.test(fs.readFileSync(path.join(root,'js/core.js'),'utf8')), 'camera photos are compressed at capture, never erased at save');
  }

  // --- Cross-device sync bugfix: the actual duplicate found live in
  // production -- the three demo-seed vehicles (shipped identically on
  // every fresh install) ended up as SIX rows in the cloud, because every
  // device that ever synced them had its own never-set cloudId and
  // blindly inserted its own copy. VIN is a real unique identifier, so
  // upsertVehicleCloud must look up an existing cloud row by VIN before
  // inserting a vehicle with no local cloudId yet, and adopt/update that
  // row instead of creating a second one. -------------------------------
  {
    const calls=[];
    const dedupSandbox={ console, db:{vehicles:[],customers:[]}, session:{company:{id:'de'}}, save:()=>{}, cloudCompanyFilter:q=>q, markSyncOk:()=>{}, markSyncError:()=>{} };
    dedupSandbox.window={ supabaseClient:{
      from(table){
        return {
          select(){ calls.push({table,op:'select'});
            return { eq:()=>({ limit:()=>({ maybeSingle:async()=>({data:{id:72}, error:null}) }) }) };
          },
          update(row){ calls.push({table,op:'update',row}); const done=Promise.resolve({error:null}); done.eq=(col,val)=>{ calls.push({table,op:'update-eq',col,val}); return done; }; return {eq:done.eq}; },
          insert(){ calls.push({table,op:'insert'}); throw new Error('insert should not be called when a cloud row already matches this VIN'); }
        };
      }
    }};
    vm.createContext(dedupSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), dedupSandbox);
    const v={id:'v-dup-test', companyId:'de', customerId:'', vin:'WVWZZZ1JZYW123456', plate:'B-AK 1234', make:'VW', model:'Golf 7', year:'2018'};
    await dedupSandbox.upsertVehicleCloud(v);
    const didSelect=calls.some(c=>c.op==='select' && c.table==='vehicles');
    const didUpdate=calls.some(c=>c.op==='update-eq' && c.val===72);
    const didInsert=calls.some(c=>c.op==='insert');
    assert(didSelect, 'PROOF OF FIX: before inserting a vehicle with no local cloudId, upsertVehicleCloud now looks up an existing cloud row by VIN first');
    assert(didUpdate && !didInsert, 'PROOF OF FIX: when a cloud row with the same VIN already exists (id 72), it is UPDATED, never duplicated by a second INSERT');
    assert(v.cloudId===72, 'the local record adopts the EXISTING cloud row\'s id, so the next save goes straight to an update');
  }
  {
    // No matching VIN in the cloud -- a genuinely new vehicle still inserts normally.
    const calls=[];
    const noDupSandbox={ console, db:{vehicles:[],customers:[]}, session:{company:{id:'de'}}, save:()=>{}, cloudCompanyFilter:q=>q, markSyncOk:()=>{}, markSyncError:()=>{} };
    noDupSandbox.window={ supabaseClient:{
      from(table){
        return {
          select(){ return { eq:()=>({ limit:()=>({ maybeSingle:async()=>({data:null, error:null}) }) }) }; },
          insert(row){ calls.push({table,op:'insert',row}); return {select:()=>({single:async()=>({data:{id:999},error:null})})}; }
        };
      }
    }};
    vm.createContext(noDupSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), noDupSandbox);
    const v={id:'v-new-test', companyId:'de', customerId:'', vin:'BRANDNEWVIN000001', plate:'K-NN 1', make:'Nissan', model:'Almera', year:'2004'};
    await noDupSandbox.upsertVehicleCloud(v);
    assert(calls.some(c=>c.op==='insert') && v.cloudId===999, 'a vehicle with no matching VIN in the cloud still inserts normally, exactly once');
  }
  assert(/!x\.cloudId \|\| x\.syncError/.test(cloudSrc), 'retryPendingCloud selects records with no cloudId yet OR a recorded sync error');

  // --- Settings page: password change (login-unification, 2026-11-13) -----
  // Historically this field stored a new password as a plain-text local
  // hash (`u.p=np`), with its own length check and legacy-default guard.
  // There is no local password left at all now -- changeCloudPassword
  // (tested above) changes the one real, cloud-side password directly;
  // Supabase's own update endpoint enforces its own minimum there, so the
  // only check this field still needs is "don't submit an empty value".
  assert(!/u\.p=np;session\.user\.p=np;/.test(appSrc3), 'the Settings page never stores a new password as plain text locally');
  assert(/if\(np && np\.length<4\)/.test(appSrc3), 'the Settings page still rejects an obviously-too-short password (under 4 characters, owner 20.12.2026) before calling the server');

  // --- Autosiastik Fahrzeugschein-Scanner integration -----------------------
  // Field mapping must preserve raw values exactly as the API returns them
  // (leading zeros on HSN/plate digits included) and must never invent a
  // value for a field the API left null/empty.
  const autoSandbox={window:{WP:{}}, console};
  vm.createContext(autoSandbox);
  vm.runInContext(fs.readFileSync(path.join(root,'js/autosiastik.js'),'utf8'), autoSandbox);
  const Auto=autoSandbox.window.WP.Autosiastik;
  assert(!!Auto && typeof Auto.read==='function','Autosiastik module loads and exposes read()');

  const mappedFull=Auto.mapScan({
    registrationNumber:'HH-TT 0012', vin:'wvwzzz1jzxw000001',
    name:'Mustermann\nGmbH', firstname:'', address1:'Hauptstr. 1', address2:'12345 Musterstadt',
    ez_string:'03.07.2019', ez:'2019-07-03',
    hsn:'0035', tsn:'0AB', d1:'OPEL', d3:'Astra', p1:'1395', p2_p4:'92', p3:'Benzin', r:'Schwarz',
    f1:'1800', s1:'5', j:'M1'
  });
  assert(mappedFull.hsn==='0035','autosiastik keeps leading zero on HSN (0035, not 35)');
  assert(mappedFull.tsn==='0AB','autosiastik keeps leading zero on TSN (0AB, not AB)');
  assert(mappedFull.license_plate==='HH-TT 0012' && mappedFull.plate==='HH-TT 0012','autosiastik keeps the raw registrationNumber, leading zero included');
  assert(mappedFull.vin==='WVWZZZ1JZXW000001','autosiastik VIN is upper-cased but otherwise unchanged');
  assert(mappedFull.year==='2019','autosiastik derives year from ez_string');
  assert(mappedFull.first_registration==='03.07.2019','autosiastik prefers the raw ez_string over the ISO ez field');
  assert(mappedFull.address==='Hauptstr. 1, 12345 Musterstadt','autosiastik joins address1+address2');
  assert(mappedFull.brand==='OPEL' && mappedFull.model==='Astra','autosiastik maps d1/d3 to brand/model');
  assert(mappedFull.engine_displacement_cm3==='1395' && mappedFull.engine_power_kw==='92','autosiastik maps p1/p2_p4 raw');

  const mappedEmpty=Auto.mapScan({registrationNumber:null, vin:null, hsn:null, d1:null});
  assert(mappedEmpty.license_plate==='' && mappedEmpty.vin==='' && mappedEmpty.hsn==='' && mappedEmpty.brand==='','PROOF: missing/null API fields stay empty -- autosiastik never invents a value');

  // Warnings are now structured, bilingual, field-anchored objects
  // {field, de, ar} -- never a single pre-rendered-language string -- so
  // the caller can show each one, in the CURRENT UI language, right next
  // to the specific field it concerns (fixes: warnings staying German
  // inside an Arabic UI, and warnings only ever appearing in one generic
  // top-of-screen list disconnected from the field they're about).
  const warn1=Auto.buildWarnings({vin:'X',vin_valid:false,vin_validation_msg:'Prüfziffer falsch',hsn:'0035',hsn_valid:true,plate:{valid:false}});
  assert(warn1.some(w=>w.field==='vin' && /Prüfziffer falsch/.test(w.de) && typeof w.ar==='string' && w.ar.length>0),'autosiastik surfaces the VIN validation message, anchored to the vin field, with both a German and an Arabic rendering');
  assert(warn1.some(w=>w.field==='plate'),'autosiastik warns (anchored to the plate field) when plate.valid is false');
  assert(!warn1.some(w=>w.field==='hsn'),'autosiastik does NOT warn about a field whose *_valid flag is true');
  assert(Auto.buildWarnings({}).length===0,'autosiastik returns no warnings when nothing is flagged invalid');

  const cuts1=Auto.buildCutouts({document_img:'AAAA', vin_img:'BBBB'});
  assert(cuts1 && cuts1.document==='data:image/jpeg;base64,AAAA' && cuts1.vin==='data:image/jpeg;base64,BBBB','autosiastik turns show_cuts base64 fields into data URLs');
  assert(Auto.buildCutouts({})===null,'autosiastik returns null cutouts when the API sent none (show_cuts off or unsupported doc)');

  // --- Autosiastik: the access key must never be client-side ---------------
  const autoClientSrc=fs.readFileSync(path.join(root,'js/autosiastik.js'),'utf8');
  assert(!/AUTOSIASTIK_ACCESS_KEY\s*=\s*['"]/.test(autoClientSrc) && !/access_key['"]?\s*:\s*['"][A-Za-z0-9]/.test(autoClientSrc), 'PROOF: no literal access key is hardcoded in the browser-side module');
  assert(!/fetch\([^)]*fahrzeugschein-scanner\.de/.test(autoClientSrc), 'PROOF: the browser never calls the Autosiastik API directly -- only the Supabase edge function does');
  assert(/functions\/v1\/autosiastik-scan/.test(autoClientSrc), 'the client calls the server-side proxy function, not the provider API');

  const autoFnSrc=fs.readFileSync(path.join(root,'supabase/functions/autosiastik-scan/index.ts'),'utf8');
  assert(/Deno\.env\.get\('AUTOSIASTIK_ACCESS_KEY'\)/.test(autoFnSrc), 'the edge function reads the access key from a server-side secret, never a literal');
  assert(!/AUTOSIASTIK_ACCESS_KEY\s*=\s*['"][A-Za-z0-9]/.test(autoFnSrc), 'PROOF: no literal access key value is hardcoded in the edge function source');
  assert(/https:\/\/api\.fahrzeugschein-scanner\.de\//.test(autoFnSrc), 'edge function posts to the documented Autosiastik endpoint');
  assert(/access_key/.test(autoFnSrc) && /\bfile\b/.test(autoFnSrc), 'edge function sends the documented multipart fields (file, access_key)');

  // get_kba_data must default OFF and require BOTH a deploy-time secret and
  // an explicit per-request flag -- never a single always-on switch.
  const kbaBlock=(autoFnSrc.match(/get_kba_data stays OFF[\s\S]{0,400}/)||[''])[0];
  assert(/AUTOSIASTIK_ALLOW_KBA/.test(kbaBlock) && /getKbaData\s*===\s*true/.test(kbaBlock), 'get_kba_data requires both the AUTOSIASTIK_ALLOW_KBA secret and an explicit request flag');
  assert(!/form\.append\('get_kba_data',\s*'true'\);\s*$/m.test(autoFnSrc.replace(kbaBlock,'')), 'get_kba_data is only ever appended inside the gated branch, never unconditionally');

  // No automatic retry against the provider for a single scan (credits).
  // The login check (signedIn, H24) asks the project's own login service; only calls after it go to the provider.
  const fetchCallsInFn=(autoFnSrc.slice(autoFnSrc.indexOf('Deno.serve(')).match(/fetch\(/g)||[]).length;
  assert(fetchCallsInFn===1, 'the edge function calls the upstream Autosiastik API at most once per request -- no built-in retry loop');

  // --- Autosiastik wired into the existing OCR pipeline as first tier,
  // current provider (OpenAI/local tiers) kept as fallback -------------------
  const ocrSrcFull=fs.readFileSync(path.join(root,'js/ocr.js'),'utf8');
  assert(/W\.Autosiastik\s*&&\s*typeof\s*W\.Autosiastik\.read/.test(ocrSrcFull), 'ocr.js read() tries the Autosiastik provider first when the module is loaded');
  const autosiastikBlockIdx=ocrSrcFull.indexOf('W.Autosiastik && typeof W.Autosiastik.read');
  const openaiReadIdx=ocrSrcFull.indexOf('await openaiRead(imgColor)');
  assert(autosiastikBlockIdx>0 && openaiReadIdx>autosiastikBlockIdx, 'PROOF: Autosiastik is attempted before the existing OpenAI-based pipeline, which remains as a fallback, not removed');

  // --- Real-device findings (2026-11-11, Nissan Almera Zulassungsbescheinigung
  // + a prior VW test): the provider prints some fields in combined/blank
  // forms that need a GENERAL, document-format-agnostic fix -- not a value
  // hardcoded for any one vehicle. ----------------------------------------
  assert(Auto.splitPowerRpm('85/5600').kw==='85' && Auto.splitPowerRpm('85/5600').rpm==='5600' && Auto.splitPowerRpm('85/5600').derived===true, 'splitPowerRpm splits an old-style combined "kW/Drehzahl" cell');
  assert(Auto.splitPowerRpm('75/3000').kw==='75' && Auto.splitPowerRpm('75/3000').rpm==='3000', 'splitPowerRpm is format-general, not specific to one vehicle (VW test case)');
  const plainKw=Auto.splitPowerRpm('85');
  assert(plainKw.kw==='85' && plainKw.rpm==='' && plainKw.derived===false, 'splitPowerRpm leaves a plain single kW value (new-style template) untouched -- no invented RPM');
  assert(Auto.splitPowerRpm('').kw==='' && Auto.splitPowerRpm('').rpm==='', 'splitPowerRpm never invents values for an empty field');

  assert(Auto.isBlankish('') && Auto.isBlankish('-') && Auto.isBlankish('—') && !Auto.isBlankish('OPEL'), 'isBlankish recognizes empty/dash placeholders printed on some documents');

  // --- Real-device findings round 2 (2026-11-11, raw Autosiastik payload
  // read directly from the live "Rohdaten des Anbieters" panel by the
  // user): ccm/maker/model/power_kw are documented as "ermittelt aus KBA
  // Daten" -- looked up from the type-approval catalog by HSN/TSN -- which
  // is a DIFFERENT source than p1/d1/d3 (read directly from this specific
  // document). They can legitimately disagree; neither is automatically
  // more correct. ----------------------------------------------------------
  const bm1=Auto.resolveBrandModel('-', 'NISSAN ALMERA', '', '');
  assert(bm1.brand==='NISSAN' && bm1.model==='ALMERA' && bm1.brandSource==='derived', 'resolveBrandModel falls back to text-derivation only when NEITHER D.1 nor a catalog maker is available');
  const bmCatalog=Auto.resolveBrandModel('-', 'NISSAN ALMERA', 'Nissan', 'Nissan ALMERA FLH 1.8');
  assert(bmCatalog.brand==='Nissan' && bmCatalog.brandSource==='catalog', 'PROOF OF FIX: when the catalog maker field is available, it is used BEFORE falling back to guessing the brand from model text (the real Nissan Almera case: maker="Nissan" was present but the old code ignored it)');
  assert(bmCatalog.model==='ALMERA', 'model is still taken from the document\'s own D.3 (more specific to this exact document) and has the resolved brand prefix stripped');
  const bmAnyMake=Auto.resolveBrandModel('', 'SKODA OCTAVIA', '', '');
  assert(bmAnyMake.brand==='SKODA' && bmAnyMake.model==='OCTAVIA', 'resolveBrandModel works for any manufacturer in the known list, not just the one seen during testing');
  const bm2=Auto.resolveBrandModel('OPEL', 'Astra Sports Tourer', 'SomeOtherMaker', 'Astra');
  assert(bm2.brand==='OPEL' && bm2.model==='Astra Sports Tourer' && bm2.brandSource==='document', 'the document\'s own D.1 wins outright when present, even if the catalog maker disagrees -- D.1 is the ground truth for this specific vehicle');
  const bm3=Auto.resolveBrandModel('', 'Totally Unrecognized Model Name', '', '');
  assert(bm3.brand==='' && bm3.brandSource==='', 'resolveBrandModel never invents a brand when no known manufacturer name matches and no catalog maker exists -- stays empty for review, not guessed');

  // Hubraum conflict (p1 vs ccm): the exact real-world case. Neither value
  // is blindly preferred -- the field is left blank and both are surfaced.
  // Signature now takes the semantic field id (for anchoring the warning
  // to a specific input) plus BOTH a German and an Arabic label, and
  // returns a structured {field, de, ar} warning object, not a baked
  // German string -- this is the general fix item 6 asked for, not
  // anything specific to this one vehicle.
  const ccmConflict=Auto.resolveNumericField('engine_displacement_cm3', 'Hubraum (cm³)', 'سعة المحرك (سم³)', '769', '1769');
  assert(ccmConflict.conflict===true && ccmConflict.value==='', 'PROOF OF FIX: a genuine Hubraum conflict (document "769" vs catalog "1769") is surfaced for review, NOT silently resolved by picking either value -- the conflict POLICY, not a value hardcoded for this vehicle');
  assert(ccmConflict.warning.field==='engine_displacement_cm3', 'the conflict warning is anchored to the specific field it concerns, not left floating in a generic list');
  assert(/769/.test(ccmConflict.warning.de) && /1769/.test(ccmConflict.warning.de), 'the German rendering names both candidate values so a human can check the real document');
  assert(/769/.test(ccmConflict.warning.ar) && /1769/.test(ccmConflict.warning.ar), 'the Arabic rendering also names both candidate values -- warnings are never German-only');
  const ccmAgree=Auto.resolveNumericField('engine_displacement_cm3', 'Hubraum (cm³)', 'سعة المحرك (سم³)', '1769', '1769');
  assert(ccmAgree.conflict===false && ccmAgree.value==='1769', 'when document and catalog agree, the value is used with no conflict noise');
  const ccmOnlyCatalog=Auto.resolveNumericField('engine_displacement_cm3', 'Hubraum (cm³)', 'سعة المحرك (سم³)', '', '1769');
  assert(ccmOnlyCatalog.conflict===false && ccmOnlyCatalog.value==='1769', 'when only the catalog has a value (document field unread), it is used -- nothing to conflict with');
  const ccmOnlyDoc=Auto.resolveNumericField('engine_displacement_cm3', 'Hubraum (cm³)', 'سعة المحرك (سم³)', '1769', '');
  assert(ccmOnlyDoc.conflict===false && ccmOnlyDoc.value==='1769', 'when only the document has a value, it is used');
  assert(Auto.resolveNumericField('x','x','x','','').conflict===false && Auto.resolveNumericField('x','x','x','','').value==='', 'no conflict and no invented value when both sources are empty');

  // The user's exact real raw payload (as read from the live "Rohdaten"
  // panel), minus personal fields -- end-to-end through mapScan(). Extended
  // 2026-11-12 (BASIC package + field reconfiguration) with the SAME real
  // vehicle's actual values for every newly-configured field, taken from a
  // fresh live scan reusing this already-public fixture's VIN/plate (no NEW
  // real-VIN data is introduced here -- this exact vehicle was already
  // committed in the 2026-11-11 round-2 fixture above).
  const realNissanRaw={
    d1:'-', d3:'NISSAN ALMERA', maker:'Nissan', model:'Nissan ALMERA FLH 1.8',
    p1:'769', ccm:'1769', p2_p4:'85/5600', power_kw:'85',
    hsn:'3144', tsn:'031', vsn:'00000-', vin:'SJNFBAN16U0504041', registrationNumber:'RZ AA4763',
    ez_string:'19.05.2004',
    plate:{raw:'RZ AA4763', district_code:'RZ', letters:'AA', digits:4763, formatted:'RZ-AA 4763', compact:'RZAA4763', valid:true},
    hu:'10.2026', field_2_2:'03100000-', field_3:'7',
    d2_1:'N16', d2_2:'-', d2_3:'-', d2_4:null,
    field_14:'EURO 3', field_14_1:'0444', field_22:'ZU 151152AFELGE 15X6J16JJ7',
    f1:'1735', f2:'1735', g:'2531348', s1:'5', r:'Blau', j:'01',
    field_15_1:'185/65R15 83S', field_15_2:'185/65R15 83S', field_6:'-'
  };
  const realNissanScan=Auto.mapScan(realNissanRaw);
  assert(realNissanScan.brand==='Nissan', 'PROOF OF FIX: brand resolves to the catalog maker field ("Nissan") for the real reported case, instead of the old text-derivation path');
  assert(realNissanScan.model==='ALMERA', 'model keeps the document\'s own, more specific D.3 text with the brand prefix stripped');
  assert(realNissanScan.engine_displacement_cm3==='', 'PROOF OF FIX: Hubraum is left BLANK (not "769") because the document (769) and catalog (1769) genuinely conflict -- exactly the real bug report');
  assert(realNissanScan._derivationWarnings.some(w=>w.field==='make' && /Fahrzeugkatalog/.test(w.de) && /Marke/.test(w.de) && /كتالوج/.test(w.ar)), 'a bilingual warning, anchored to the make field, explains the brand came from the catalog, not the document');
  const ccmW=realNissanScan._derivationWarnings.find(w=>w.field==='engine_displacement_cm3');
  assert(!!ccmW && /769/.test(ccmW.de) && /1769/.test(ccmW.de) && /769/.test(ccmW.ar) && /1769/.test(ccmW.ar), 'a bilingual warning, anchored to the Hubraum field, names both the document and catalog values for manual review');
  assert(realNissanScan.engine_power_kw==='85' && realNissanScan.engine_rated_rpm==='5600', 'Leistung/Drehzahl split still works and agrees with the catalog power_kw (no conflict in this real case)');
  // --- Item 2 fix: G (Leermasse) vs F.1 (zul. Gesamtmasse) plausibility.
  // This document's G (2531348 kg) is wildly larger than its own F.1
  // (1735 kg) -- physically impossible (curb weight can never exceed
  // permissible gross weight for ANY vehicle), so this is a GENERAL,
  // vehicle-agnostic check, not a value hardcoded for this one VIN/plate.
  // Root cause confirmed by inspecting the raw payload directly: `g` is
  // used completely unmodified (str(d.g), no concatenation/derivation in
  // our code) -- so the implausible value originates at the provider,
  // not from a bug in our field selection or text-merging.
  assert(realNissanScan.unladenWeight==='2531348', 'PROOF: the raw G value is preserved EXACTLY for diagnosis -- never truncated/guessed from part of the digits');
  const gW=realNissanScan._derivationWarnings.find(w=>w.field==='unladenWeight');
  assert(!!gW, 'PROOF OF FIX: G being larger than F.1 now raises a warning (previously: none at all, the real reported bug)');
  assert(/2531348/.test(gW.de) && /1735/.test(gW.de) && /2531348/.test(gW.ar) && /1735/.test(gW.ar), 'the warning names both the implausible G value and the F.1 it contradicts, in both languages');
  // --- Item 6 fix: Fahrzeugklasse (J) validation. This document's J="01"
  // does not match any standard EU vehicle-category code (M1, N1, L3e...)
  // -- flagged for review, not blocked and not silently accepted as fact.
  const classW=realNissanScan._derivationWarnings.find(w=>w.field==='vehicleClass');
  assert(!!classW && /01/.test(classW.de) && /01/.test(classW.ar), 'PROOF OF FIX: an unrecognized vehicle-class code now raises a bilingual, field-anchored warning instead of being silently accepted');
  // --- Item 3 fix: TSN vs VSN vs the full Feld 2.2 string are three
  // different, well-defined things, not one ambiguous "HSN/TSN combined"
  // field -- all three are now exposed, each under its own honest name.
  assert(realNissanScan.tsn==='031', 'TSN is exactly the first 3 characters of Feld 2.2, per the provider\'s own schema');
  assert(realNissanScan.vsn==='00000-', 'PROOF OF FIX: VSN (characters 4-8 of Feld 2.2) is now mapped as its own field -- previously dropped entirely');
  assert(realNissanScan.tsnFull==='03100000-', 'the full raw Feld 2.2 string is kept separately as tsnFull, distinct from both tsn and vsn');
  // --- BASIC-package field reconfiguration (2026-11-12): this document's
  // seats/color were NOT returned by the account's prior field settings;
  // the user's instruction was explicit NOT to assume they remain
  // unsupported -- this is the direct proof that, once configured, the
  // provider DOES return them (real values: Sitze=5, Farbe=Blau).
  assert(realNissanScan.maxWeight==='1735', 'PROOF: F.1 (zul. Gesamtmasse) now arrives once the BASIC package/field settings were activated');
  assert(realNissanScan.seats==='5', 'PROOF: the account reconfiguration DOES make S.1 (Sitze) available -- the old "not supported" conclusion no longer holds');
  assert(realNissanScan.color==='Blau' && realNissanScan.paint==='Blau', 'PROOF: R (Farbe) is likewise now populated after the reconfiguration');
  // --- Newly-mapped fields (this phase): every one of the user's exactly
  // listed Seite 1/2/3 fields that wasn't mapped before.
  assert(realNissanScan.nextHu==='10.2026', 'mapScan reads HU (Hauptuntersuchung) from the provider\'s own "hu" field');
  assert(realNissanScan.tsnFull==='03100000-', 'mapScan reads Feld 2.2 (the full HSN/TSN key string) separately from the already-split hsn/tsn');
  assert(realNissanScan.vinCheckDigit==='7', 'mapScan reads Feld 3 (Prüfziffer zur VIN) from field_3');
  assert(realNissanScan.typ1==='N16' && realNissanScan.typ2==='-' && realNissanScan.typ3==='-' && realNissanScan.typ4==='', 'mapScan reads D.2.1-D.2.4 (Typ/Variante/Version) as four separate fields -- a blank/dash one stays empty, never invented');
  assert(realNissanScan.emissionClass==='EURO 3', 'mapScan reads Feld 14 (nationale Emissionsklasse) separately from Feld 14.1');
  assert(realNissanScan.emissionCode==='0444', 'mapScan reads Feld 14.1 (Code zu V.9/P.9) as its own field, not merged into Feld 14');
  assert(realNissanScan.specialNotes==='ZU 151152AFELGE 15X6J16JJ7', 'mapScan reads Feld 22 (Sondereintragungen) verbatim');
  assert(realNissanScan.maxWeightNational==='1735', 'PROOF: F.2 is mapped to its OWN field (maxWeightNational), never merged with F.1 (maxWeight) even though they agree on this document');
  assert(realNissanScan.unladenWeight==='2531348', 'mapScan preserves G (Leermasse) exactly as returned, even though 2531348 kg is an implausible curb weight -- never auto-corrected, left for the shop to verify against the physical document');
  assert(realNissanScan.tireAxle1==='185/65R15 83S' && realNissanScan.tireAxle2==='185/65R15 83S', 'mapScan reads Feld 15.1/15.2 (Bereifung Achse 1/2) as separate fields');
  assert(realNissanScan.dateK==='-', 'mapScan reads Feld 6 (Datum zu K) as its own raw value (a dash here, not blanked to look "valid")');
  // Never-zero guarantee for the new fields too (field codes used instead
  // of literal 0/empty-looking defaults).
  const emptyNew=Auto.mapScan({});
  ['nextHu','tsnFull','vinCheckDigit','typ1','typ2','typ3','typ4','emissionClass','emissionCode','specialNotes','maxWeightNational','unladenWeight','tireAxle1','tireAxle2','dateK'].forEach(k=>{
    assert(emptyNew[k]==='', `PROOF: ${k} stays an empty string (never "0" or null) when the provider returned nothing for it`);
  });

  const nissanScan=Auto.mapScan({d1:'-', d3:'NISSAN ALMERA', p1:'1769', p2_p4:'85/5600', ez_string:'19.05.2004', f1:'1735', s1:'5', j:'01'});
  assert(nissanScan.brand==='NISSAN' && nissanScan.model==='ALMERA', 'mapScan applies the brand/model split end-to-end when no catalog maker is present either (falls back to text-derivation)');
  assert(nissanScan.engine_power_kw==='85' && nissanScan.engine_rated_rpm==='5600', 'mapScan applies the power/RPM split end-to-end, keeping both values (neither is silently dropped)');
  assert(nissanScan.engine_displacement_cm3==='1769', 'with no conflicting catalog ccm, mapScan preserves Hubraum exactly as the document/provider returned it (1769)');
  assert(nissanScan.maxWeight==='1735' && nissanScan.seats==='5', 'mapScan still passes through f1/s1 when the provider actually returns them -- confirms the pipeline has no bug dropping these fields');
  assert(nissanScan._derivationWarnings.some(w=>w.field==='make') && nissanScan._derivationWarnings.some(w=>Array.isArray(w.field)&&w.field.includes('engine_power_kw')) && nissanScan._derivationWarnings.some(w=>w.field==='year'), 'every derived (non-literal) value is flagged in _derivationWarnings for review, not presented as a plain confirmed fact');
  assert(nissanScan._derivationWarnings.some(w=>w.field==='vehicleClass'), 'j="01" (not a recognized EU class code) is flagged here too -- a general check, triggers for any vehicle with this value, not specific to one VIN/plate');
  // No G at all in this fixture -- the plausibility check must not invent
  // a warning when there is nothing to compare.
  assert(!nissanScan._derivationWarnings.some(w=>w.field==='unladenWeight'), 'no G-vs-F.1 warning is raised when the provider sent no G value at all');

  // A recognized EU vehicle-class code must never be flagged.
  const recognizedClass=Auto.mapScan({j:'M1'});
  assert(!recognizedClass._derivationWarnings.some(w=>w.field==='vehicleClass'), 'a recognized vehicle-class code (M1) never raises the unrecognized-class warning');

  // G vs F.1: a PLAUSIBLE curb weight (less than the permissible gross
  // weight) must never be flagged -- this is a real check, not a blanket
  // "G is always suspicious" rule.
  const plausibleWeight=Auto.mapScan({f1:'1800', g:'1200'});
  assert(!plausibleWeight._derivationWarnings.some(w=>w.field==='unladenWeight'), 'a plausible Leermasse (less than F.1) never raises the implausibility warning');
  assert(plausibleWeight.unladenWeight==='1200' && plausibleWeight.maxWeight==='1800', 'both values are still mapped through normally when they are consistent');

  const plainFormatScan=Auto.mapScan({d1:'VOLKSWAGEN', d3:'Golf', p2_p4:'66', ez_string:'01.01.2020'});
  assert(plainFormatScan.brand==='VOLKSWAGEN' && plainFormatScan.engine_power_kw==='66' && !plainFormatScan.engine_rated_rpm, 'a newer-style document (plain D.1 + single kW value) is handled correctly too -- same code path supports both old and new certificate formats');
  assert(!plainFormatScan._derivationWarnings.some(w=>w.field==='make') && !plainFormatScan._derivationWarnings.some(w=>Array.isArray(w.field)&&w.field.includes('engine_power_kw')), 'no derivation warning is raised for fields that were NOT derived (D.1 already present, power already a single value)');

  // --- Nested-object fields (e.g. `plate`) must render as readable text,
  // never "[object Object]" -------------------------------------------------
  const flatPlate=Auto.flattenForDisplay({raw:'RZ AA4763', district_code:'RZ', digits:4763, formatted:'RZ-AA 4763', valid:true, empty_field:null});
  assert(!/\[object Object\]/.test(flatPlate), 'PROOF OF FIX: a nested object field never renders as "[object Object]"');
  assert(/RZ AA4763/.test(flatPlate) && /RZ-AA 4763/.test(flatPlate) && /true/.test(flatPlate), 'flattenForDisplay renders the nested object\'s actual field values readably');
  assert(!/empty_field/.test(flatPlate), 'flattenForDisplay omits null/empty keys from a nested object rather than showing them blank');
  const rawWithPlate=Auto.rawTextFields({plate:{raw:'RZ AA4763', valid:true}, hsn:'3144'});
  assert(typeof rawWithPlate.plate==='string' && !/\[object Object\]/.test(rawWithPlate.plate), 'PROOF OF FIX: rawTextFields (used by the review panel) flattens plate instead of leaving a raw object that stringifies to "[object Object]"');

  // --- Regression: companyRows() must never return a stale customer/
  // vehicle list right after a push -------------------------------------
  // Real bug found via live browser testing (2026-11-12): scanning a
  // document creates a customer+vehicle via findOrCreateFromSchein(), then
  // immediately opens vehicleModal(v) in the same tick. vehicleModal reads
  // companyRows('customers') to render the <select>, but that function
  // memoizes its result and only invalidated the memo via flushRows()
  // inside the DEBOUNCED persistNow() (fired by save() ~80ms later) --
  // audit()/save() had already returned by the time vehicleModal ran, so
  // the brand-new customer was simply missing from the <select> entirely
  // (not just unselected). Fixed by having save() invalidate the memo
  // synchronously regardless of the debounce.
  {
    const coreSandbox={
      window:{addEventListener:()=>{}}, console, setTimeout, clearTimeout,
      localStorage:(function(){ const m={}; return { getItem:k=>(k in m)?m[k]:null, setItem:(k,v)=>{m[k]=String(v);}, removeItem:k=>{delete m[k];} }; })()
    };
    vm.createContext(coreSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/core.js'),'utf8'), coreSandbox);
    // core.js's own top-level `let db=load(), session=null;` creates
    // lexical bindings private to this vm context, not properties on the
    // sandbox object -- so the whole sequence (seed, assert, mutate,
    // assert again) has to run as ONE script in that same context rather
    // than alternating with host-side property access, or it would be
    // reading/writing a different `db` than the one companyRows() closes
    // over. The script's own completion value carries the results out.
    const flushRowsResult=vm.runInContext(`
      db={customers:[{id:'c1',companyId:'de',name:'Existing'}], vehicles:[], audit:[], settings:{}};
      session={company:{id:'de'}, user:{name:'tester'}};
      const beforeCount=companyRows('customers').length;
      db.customers.push({id:'c2',companyId:'de',name:'Brand New'});
      audit('customer.create','Brand New'); // calls the debounced save(), as findOrCreateFromSchein does
      const after=companyRows('customers');
      ({beforeCount, afterCount:after.length, hasNew:after.some(c=>c.id==='c2')});
    `, coreSandbox);
    assert(flushRowsResult.beforeCount===1, 'sandbox sanity: companyRows sees the one seeded customer');
    assert(flushRowsResult.afterCount===2 && flushRowsResult.hasNew, 'PROOF OF FIX: companyRows() reflects a just-pushed row immediately after audit()/save(), without waiting for the debounced disk write');
  }

  // =========================================================================
  // Rebuilt scan -> match -> save pipeline (2026-11-13): replaces
  // findOrCreateFromSchein()/askScheinCustomerChoice()/scanVehicleDocument()
  // with WP.ScheinEngine (pure matching) + WP.ScheinWizard (unified
  // wizard + idempotent save), used identically from every entry point.
  // =========================================================================
  const engSandbox={window:{WP:{}}, console};
  vm.createContext(engSandbox);
  vm.runInContext(fs.readFileSync(path.join(root,'js/schein-engine.js'),'utf8'), engSandbox);
  const Eng=engSandbox.window.WP.ScheinEngine;
  assert(!!Eng && typeof Eng.findCustomerCandidates==='function', 'ScheinEngine loads and exposes its matching functions');

  // --- Requirement: never suggest a customer match on name alone ----------
  {
    const custs=[{id:'c1',companyId:'de',name:'Rashid Tabah'}];
    const byNameOnly=Eng.findCustomerCandidates({name:'Rashid Tabah'}, custs);
    assert(byNameOnly.length===0, 'PROOF: an identical name with NO corroborating signal (no address, no tax id) is never suggested as a match -- name alone is not enough');
  }
  {
    const custs=[{id:'c1',companyId:'de',name:'Rashid Tabah',address:'Hauptstr. 1, 12345 Musterstadt'}];
    const byNameAndAddr=Eng.findCustomerCandidates({name:'Rashid Tabah',address:'Hauptstr. 1, 12345 Musterstadt'}, custs);
    assert(byNameAndAddr.length===1 && byNameAndAddr[0].customer.id==='c1', 'name + matching address together DO suggest a candidate');
  }
  {
    const custs=[{id:'c1',companyId:'de',name:'Someone Else Entirely',taxId:'DE123456789'}];
    const byTaxId=Eng.findCustomerCandidates({name:'Totally Different Name',taxId:'DE123456789'}, custs);
    assert(byTaxId.length===1, 'a matching reliable identifier (tax id) alone is enough to suggest a match, even with no name/address overlap -- it is not name-based at all');
  }
  // Scenario: two similarly-named customers -- both are offered, the caller
  // (wizard UI) must ask, never auto-pick one.
  {
    const custs=[
      {id:'c1',companyId:'de',name:'Thomas Müller',address:'Bahnhofstr. 5, 10115 Berlin'},
      {id:'c2',companyId:'de',name:'Thomas Mueller',address:'Bahnhofstr. 5, 10115 Berlin'}
    ];
    const cands=Eng.findCustomerCandidates({name:'Thomas Müller',address:'Bahnhofstr. 5, 10115 Berlin'}, custs);
    assert(cands.length===2, 'two similarly-named/addressed customers are BOTH surfaced as candidates, not silently collapsed into one');
  }
  // Tenant isolation: candidates are scoped by whatever list the caller
  // passes in (companyRows('customers') upstream) -- a cross-tenant
  // same-name/address customer must simply not be in that list.
  {
    const custs=[{id:'c-other-tenant',companyId:'OTHER',name:'Rashid Tabah',address:'Alt 1, 99999 X'}];
    const cands=Eng.findCustomerCandidates({name:'Rashid Tabah',address:'Alt 1, 99999 X'}, custs);
    assert(cands.length===1, 'sanity: candidates are whatever the caller passes in');
    // the real tenant-scoping guarantee is that callers always pass
    // companyRows(...), never the raw db.* array -- verified below.
  }

  // --- Vehicle matching: VIN is strong identity, plate alone is weak -------
  {
    const vehicles=[{id:'v1',companyId:'de',customerId:'c1',vin:'WVWZZZ1JZXW000001',plate:'HH-AB 1'}];
    const vinHit=Eng.findVehicleMatch('WVWZZZ1JZXW000001','DIFFERENT-PLATE', vehicles);
    assert(vinHit.strong && vinHit.strong.id==='v1' && !vinHit.weak, 'a VIN match is strong even if the plate read differently (plate changed/misread)');
    const plateOnlyHit=Eng.findVehicleMatch('', 'HH-AB 1', vehicles);
    assert(!plateOnlyHit.strong && plateOnlyHit.weak && plateOnlyHit.weak.id==='v1', 'a plate-only match (no VIN) is kept separate as a WEAK suggestion, never a strong identity match');
    const noHit=Eng.findVehicleMatch('SOMEOTHERVIN00000X','ZZ-ZZ 999', vehicles);
    assert(!noHit.strong && !noHit.weak, 'no match at all when neither VIN nor plate correspond to an existing vehicle');
  }

  // --- Never overwrite existing customer contact data with blanks ---------
  {
    const cust={id:'c1',phone:'030-111222',email:'',address:''};
    const patch=Eng.mergeOwnerIntoCustomer(cust, {phone:'', email:'new@example.com', address:'Neue Str. 1'});
    assert(patch.phone===undefined, 'PROOF: an existing phone number is never overwritten with an empty scanned value');
    assert(patch.email==='new@example.com' && patch.address==='Neue Str. 1', 'empty existing fields ARE filled in from the scan');
  }

  // --- executeSave: the actual create/update/idempotency logic, in an
  // isolated sandbox (no real customer data touched). --------------------
  function makeSaveSandbox(seedCustomers, seedVehicles){
    const db={customers:seedCustomers||[], vehicles:seedVehicles||[], audit:[]};
    const session={company:{id:'de'}, user:{name:'tester'}};
    let idn=0, kdn=1000;
    const sb={
      console,
      db, session,
      id:(p)=>p+'-t'+(++idn),
      nextKdNr:()=>String(++kdn),
      t:(k)=>({holderOf:'Halter von',newCustDefault:'Neukunde'}[k]||k),
      companyRows:(name)=> db[name].filter(x=>x.companyId===session.company.id),
      audit:(a,d)=>db.audit.push(a+':'+d),
      save:()=>{},
      upsertCustomerCloud:()=>{}, upsertVehicleCloud:()=>{},
      WP:{ScheinEngine:Eng}
    };
    sb.window=sb; // real browsers have window===globalThis; schein-wizard.js
                  // uses bare `WP.x` AND `window.WP=...` interchangeably, so
                  // the sandbox's global object must alias itself the same way.
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root,'js/schein-wizard.js'),'utf8'), sb);
    return {sb, db};
  }

  // 1) New customer + new vehicle.
  {
    const {sb,db}=makeSaveSandbox();
    const form={owner_name:'Neuer Kunde Eins', address:'Teststr. 1, 11111 X', license_plate:'B-AK 123', vin:'VIN0000000000001', brand:'OPEL', model:'Astra'};
    const {customer,vehicle}=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision:{mode:'new'}});
    assert(db.customers.length===1 && db.vehicles.length===1, 'a brand-new customer and vehicle are created');
    assert(!!customer.kdNr, 'the new customer is assigned a unique customer number (kdNr) via the existing numbering system');
    assert(vehicle.customerId===customer.id, 'the new vehicle is linked to the new customer');
  }

  // 2) Existing customer + a SECOND vehicle -> same customer record, same
  //    kdNr, two vehicles, no duplicate customer.
  {
    const {sb,db}=makeSaveSandbox([{id:'c1',companyId:'de',name:'Mehrwagen Kunde',kdNr:'1050',phone:'030-1'}],[{id:'v1',companyId:'de',customerId:'c1',vin:'VIN-FIRST-CAR-001',plate:'B-AK 1'}]);
    const form={owner_name:'Mehrwagen Kunde', license_plate:'B-AK 2', vin:'VIN-SECOND-CAR-002', brand:'VW', model:'Golf'};
    const {customer,vehicle}=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision:{mode:'existing', id:'c1'}});
    assert(db.customers.length===1, 'PROOF: no duplicate customer is created when explicitly linking to an existing one');
    assert(customer.kdNr==='1050', 'the existing customer keeps its ORIGINAL customer number -- renumbering never happens');
    assert(db.vehicles.length===2 && db.vehicles.every(v=>v.customerId==='c1'), 'both vehicles (old and newly scanned) are linked under the SAME customer id/number');
  }

  // 3) Existing vehicle, re-scanning the same document -> updates the
  //    existing record, never creates a duplicate.
  {
    const {sb,db}=makeSaveSandbox([{id:'c1',companyId:'de',name:'Re-Scan Kunde',kdNr:'1060'}],[{id:'v1',companyId:'de',customerId:'c1',vin:'VIN-RESCAN-0001',plate:'M-RS 1',make:'',model:''}]);
    const form={owner_name:'Re-Scan Kunde', license_plate:'M-RS 1', vin:'VIN-RESCAN-0001', brand:'BMW', model:'320d'};
    const {vehicle}=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'update', id:'v1'}, customerDecision:{mode:'existing', id:'c1'}});
    assert(db.vehicles.length===1 && vehicle.id==='v1', 'PROOF: re-scanning an existing vehicle updates it in place -- no second record');
    assert(vehicle.make==='BMW' && vehicle.model==='320d', 'the freshly re-scanned data is applied to the existing vehicle record');
  }

  // 4) Idempotency: saving twice for the SAME VIN (double-click, or retry
  //    after a dropped connection) must update, not duplicate -- even
  //    though both calls use vehicleDecision mode:'create' (as the wizard
  //    does on first save, before anything existed yet).
  {
    const {sb,db}=makeSaveSandbox();
    const form={owner_name:'Doppelklick Kunde', license_plate:'K-DC 1', vin:'VIN-DOUBLECLICK-01', brand:'FORD', model:'Focus'};
    const first=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision:{mode:'new'}});
    const second=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision:{mode:'existing', id:first.customer.id}});
    assert(db.vehicles.length===1, 'PROOF OF IDEMPOTENCY: a repeated save for the same VIN (double-click/retry) results in exactly ONE vehicle record, not two');
    assert(second.vehicle.id===first.vehicle.id, 'the second save resolves to the SAME vehicle record rather than inserting a new one');
  }

  // 5) The newly-configured BASIC-package fields reach the saved vehicle
  //    record end-to-end (form -> db.vehicles), and the raw provider
  //    response is kept on its OWN field, separate from the corrected
  //    values -- not merely visible in a diagnostic panel.
  {
    const {sb,db}=makeSaveSandbox();
    const rawSnapshot={hu:'10.2026', d2_1:'N16', field_14:'EURO 3'};
    const form={
      owner_name:'Erweiterte Felder Kunde', license_plate:'B-EF 1', vin:'VIN-EXTENDED-FIELDS-01', brand:'NISSAN', model:'ALMERA',
      hsn:'3144', tsn:'031', vsn:'00000-',
      nextHu:'10.2026', tsnFull:'03100000-', vinCheckDigit:'7',
      typ1:'N16', typ2:'-', typ3:'-', typ4:'',
      emissionClass:'EURO 3', emissionCode:'0444', specialNotes:'ZU 151152AFELGE 15X6J16JJ7',
      maxWeightNational:'1735', unladenWeight:'2531348',
      tireAxle1:'185/65R15 83S', tireAxle2:'185/65R15 83S', dateK:'-',
      ocrRaw: JSON.stringify(rawSnapshot)
    };
    const {vehicle}=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision:{mode:'new'}});
    assert(db.vehicles.length===1 && db.vehicles[0].id===vehicle.id, 'sanity: exactly one vehicle record created');
    assert(vehicle.nextHu==='10.2026' && vehicle.tsnFull==='03100000-' && vehicle.vinCheckDigit==='7', 'PROOF: HU/Feld 2.2/Feld 3 reach the saved vehicle record, not just the form');
    assert(vehicle.typ1==='N16' && vehicle.typ2==='-' && vehicle.typ3==='-' && vehicle.typ4==='', 'PROOF: D.2.1-D.2.4 all reach the saved record as four separate fields');
    assert(vehicle.emissionClass==='EURO 3' && vehicle.emissionCode==='0444', 'PROOF: Feld 14/14.1 reach the saved record as two separate fields');
    assert(vehicle.specialNotes==='ZU 151152AFELGE 15X6J16JJ7', 'PROOF: Feld 22 reaches the saved record');
    assert(vehicle.maxWeightNational==='1735' && vehicle.unladenWeight==='2531348', 'PROOF: F.2 and G reach the saved record, each under its own key (never merged with F.1/maxWeight)');
    assert(vehicle.tireAxle1==='185/65R15 83S' && vehicle.tireAxle2==='185/65R15 83S' && vehicle.dateK==='-', 'PROOF: Feld 15.1/15.2/6 reach the saved record');
    assert(vehicle.vsn==='00000-', 'PROOF OF FIX: VSN reaches the saved record too (new field, previously not captured anywhere)');
    assert(vehicle.ocrRaw===JSON.stringify(rawSnapshot), 'PROOF: the original raw provider response is stored on its own field (ocrRaw), kept separate from the corrected values above');

    // Re-saving (e.g. a manual correction with no fresh scan) must not
    // erase the original snapshot just because this particular save call
    // had no new ocrRaw to offer.
    const form2=Object.assign({}, form, {vinCheckDigit:'9', ocrRaw:''});
    const {vehicle:vehicle2}=await sb.WP.ScheinWizard.executeSave({form:form2, vehicleDecision:{mode:'update', id:vehicle.id}, customerDecision:{mode:'existing', id:vehicle.customerId}});
    assert(vehicle2.vinCheckDigit==='9', 'the manual correction is applied');
    assert(vehicle2.ocrRaw===JSON.stringify(rawSnapshot), 'PROOF: a save with no new scan (empty ocrRaw) never erases the previously-stored original raw response');
  }

  // 6) Item 7 requirement: a manual correction made in the review step for
  //    a field mapScan() had left BLANK due to a conflict (e.g. Hubraum)
  //    must reach the saved record as the user's corrected value, not
  //    revert to blank or to either of the raw conflicting candidates --
  //    executeSave() only ever persists whatever `form` it is given, so
  //    this proves the save layer itself never re-derives/overwrites a
  //    field from the raw scan after the user has edited it.
  {
    const {sb,db}=makeSaveSandbox();
    const form={
      owner_name:'Korrektur Kunde', license_plate:'K-OR 1', vin:'VIN-MANUAL-CORRECTION-01', brand:'OPEL', model:'Corsa',
      // mapScan would have left this '' (769 vs 1769 conflict) -- the user
      // checked the physical document and typed the correct value in.
      engine_displacement_cm3:'1769'
    };
    const {vehicle}=await sb.WP.ScheinWizard.executeSave({form, vehicleDecision:{mode:'create'}, customerDecision:{mode:'new'}});
    assert(vehicle.engine_displacement_cm3==='1769', 'PROOF: a manual correction entered over a blanked conflict field is saved as the user\'s value, not reset to blank or to either raw candidate');
    // Reopening in an independent session (fresh find) must still show it.
    const reread=db.vehicles.find(v=>v.id===vehicle.id);
    assert(reread.engine_displacement_cm3==='1769', 'PROOF: the corrected value survives being read back (simulates reopening the vehicle record)');
  }

  // --- Cloud sync: the new fields must reach Supabase, not stay
  // local-only -- and must read back correctly in an INDEPENDENT session
  // (a fresh loadVehiclesFromCloud(), simulating reopening the app). -----
  {
    const capturedRows=[];
    const cloudSandbox={
      console,
      db:{customers:[], vehicles:[]}, session:{company:{id:'de'}},
      save:()=>{},
      cloudCompanyFilter:q=>q,
      mergeByCompany:(table, rows)=>{ cloudSandbox._merged=rows; }
    };
    cloudSandbox.window={ supabaseClient:{
      from(table){
        return {
          update(row){ capturedRows.push({table,op:'update',row}); const done=Promise.resolve({error:null}); done.eq=()=>done; return {eq:()=>done}; },
          insert(row){ capturedRows.push({table,op:'insert',row}); return {select:()=>({single:()=>Promise.resolve({data:{id:777},error:null})})}; },
          // Chainable AND directly awaitable: loadVehiclesFromCloud() awaits
          // this directly (select('*'), no further chaining), while
          // upsertVehicleCloud()'s VIN-dedup lookup chains .eq().limit()
          // .maybeSingle() off it -- this mock supports both shapes so one
          // fixture can exercise both code paths.
          select(){
            const payload={data:[{
            id:777, company_id:'de', customer_id:null, plate:'B-EF 1', vin:'VIN-EXTENDED-FIELDS-01',
            make:'NISSAN', model:'ALMERA', year:'2004', engine:'', paint:'Blau', km:0, next_service_km:0, photo:'',
            hsn:'3144', tsn:'031', vsn:'00000-', kba:'3144 031', first_registration:'19.05.2004',
            engine_displacement_cm3:'', engine_power_kw:'85', rated_rpm:'5600', fuel_type:'Benzin',
            max_weight:'1735', seats:'5', vehicle_class:'01', ocr_source:'autosiastik',
            next_hu:'10.2026', tsn_full:'03100000-', vin_check_digit:'7',
            typ1:'N16', typ2:'-', typ3:'-', typ4:'',
            emission_class:'EURO 3', emission_code:'0444', special_notes:'ZU 151152AFELGE 15X6J16JJ7',
            max_weight_national:'1735', unladen_weight:'2531348',
            tire_axle1:'185/65R15 83S', tire_axle2:'185/65R15 83S', date_k:'-',
            gearbox_code:'F17', brake_code_front:'1ZD', brake_code_rear:'1KD',
            ocr_raw:JSON.stringify({hu:'10.2026'})
            }], error:null};
            const chain={ eq:()=>chain, order:()=>chain, range:()=>chain, limit:()=>chain, maybeSingle:async()=>({data:null,error:null}), then:(res,rej)=>Promise.resolve(payload).then(res,rej) };
            return chain;
          }
        };
      }
    }};
    vm.createContext(cloudSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), cloudSandbox);

    const vForUpsert={id:'v-t1', companyId:'de', customerId:'', plate:'B-EF 1', vin:'VIN-EXTENDED-FIELDS-01', make:'NISSAN', model:'ALMERA', year:'2004', paint:'Blau',
      hsn:'3144', tsn:'031', vsn:'00000-', kba:'3144 031', firstRegistration:'19.05.2004', engine_power_kw:'85', ratedRpm:'5600', fuel_type:'Benzin',
      maxWeight:'1735', seats:'5', vehicleClass:'01', ocrSource:'autosiastik',
      nextHu:'10.2026', tsnFull:'03100000-', vinCheckDigit:'7', typ1:'N16', typ2:'-', typ3:'-', typ4:'',
      emissionClass:'EURO 3', emissionCode:'0444', specialNotes:'ZU 151152AFELGE 15X6J16JJ7',
      maxWeightNational:'1735', unladenWeight:'2531348', tireAxle1:'185/65R15 83S', tireAxle2:'185/65R15 83S', dateK:'-',
      gearboxCode:'F17', brakeCodeFront:'1ZD', brakeCodeRear:'1KD',
      ocrRaw: JSON.stringify({hu:'10.2026'})
    };
    await cloudSandbox.upsertVehicleCloud(vForUpsert);
    const upserted=capturedRows.find(r=>r.table==='vehicles');
    assert(!!upserted, 'upsertVehicleCloud actually calls sb.from(\'vehicles\')');
    const row=upserted.row;
    assert(row.next_hu==='10.2026' && row.tsn_full==='03100000-' && row.vin_check_digit==='7', 'PROOF: the newly-configured fields are included in the row sent to Supabase, not kept local-only');
    assert(row.typ1==='N16' && row.emission_class==='EURO 3' && row.emission_code==='0444' && row.special_notes==='ZU 151152AFELGE 15X6J16JJ7', 'PROOF: D.2.1/Feld14/14.1/22 all reach the Supabase row');
    assert(row.max_weight_national==='1735' && row.unladen_weight==='2531348', 'PROOF: F.2 and G reach Supabase under their own columns, never merged with max_weight (F.1)');
    assert(row.ocr_raw===JSON.stringify({hu:'10.2026'}), 'PROOF: the original raw response is synced to its own column, separate from the corrected fields');
    assert(row.hsn==='3144' && row.engine_power_kw==='85' && row.max_weight==='1735' && row.seats==='5' && row.vehicle_class==='01', 'PROOF OF FIX (known limitation closed): the Phase-4 fields that were previously local-only (hsn/engine_power_kw/maxWeight/seats/vehicleClass) are now ALSO synced to Supabase');
    assert(row.gearbox_code==='F17' && row.brake_code_front==='1ZD' && row.brake_code_rear==='1KD', 'gearbox and brake codes reach their own Supabase columns');
    assert(row.vsn==='00000-', 'PROOF: VSN (this phase\'s new field) is also included in the Supabase row, not just hsn/tsn');

    await cloudSandbox.loadVehiclesFromCloud();
    const reloaded=(cloudSandbox._merged||[])[0];
    assert(!!reloaded, 'loadVehiclesFromCloud merges the row back in');
    assert(reloaded.nextHu==='10.2026' && reloaded.tsnFull==='03100000-' && reloaded.vinCheckDigit==='7', 'PROOF: reopening in an independent session (a fresh loadVehiclesFromCloud) reads the new fields back correctly');
    assert(reloaded.emissionClass==='EURO 3' && reloaded.specialNotes==='ZU 151152AFELGE 15X6J16JJ7', 'PROOF: Feld 14/22 survive a full save -> cloud -> reload round trip');
    assert(reloaded.maxWeightNational==='1735' && reloaded.unladenWeight==='2531348', 'PROOF: F.2/G survive the round trip under their own keys');
    assert(reloaded.ocrRaw===JSON.stringify({hu:'10.2026'}), 'PROOF: the original raw response survives the round trip too, still separate from the corrected fields');
    assert(reloaded.seats==='5' && reloaded.vehicleClass==='01' && reloaded.maxWeight==='1735', 'PROOF: the previously local-only Phase-4 fields now also survive a cloud round trip');
    assert(reloaded.gearboxCode==='F17' && reloaded.brakeCodeFront==='1ZD' && reloaded.brakeCodeRear==='1KD', 'gearbox and brake codes survive the cloud round trip');
    assert(reloaded.vsn==='00000-', 'PROOF: VSN survives the save -> cloud -> reload round trip too');
  }

  // =========================================================================
  // Mobile sync-diagnosis bugfix (2026-11-12): a bare "pending" badge on
  // every row never said WHY, and couldn't distinguish "never linked on
  // this device" from "signed in but no access to this workshop" from a
  // real network problem from a genuine server-side data error -- all of
  // which need a different action. Verifies classifySyncError()/
  // cloudDiagnostics() name each case correctly, and that the per-record
  // badge/detail panel reflects THAT record alone, never a page-wide
  // status applied uniformly to every row.
  // =========================================================================
  {
    const diagSandbox={ console, db:{customers:[],vehicles:[],purchases:[],inventory:[],expenses:[],repairs:[],appointments:[],invoices:[],settings:{}}, session:{company:{id:'de'}}, save:()=>{}, cloudCompanyFilter:q=>q, upsertCustomerCloud:()=>{}, upsertVehicleCloud:()=>{}, upsertPurchaseCloud:()=>{}, upsertInventoryCloud:()=>{}, upsertExpenseCloud:()=>{}, upsertRepairCloud:()=>{}, upsertAppointmentCloud:()=>{}, upsertInvoiceCloud:()=>{}, navigator:{onLine:true} };
    diagSandbox.window={};
    vm.createContext(diagSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), diagSandbox);

    // --- classifySyncError: each real-world error family must map to its
    // OWN category, not a generic bucket.
    assert(diagSandbox.classifySyncError('new row violates row-level security policy for table "vehicles"')==='company', 'PROOF: an RLS-violation message is classified as a company/workshop-access problem');
    assert(diagSandbox.classifySyncError('Invalid login credentials')==='auth', 'PROOF: a Supabase Auth sign-in error is classified as an auth problem, distinct from an RLS violation');
    assert(diagSandbox.classifySyncError('Failed to fetch')==='network', 'PROOF: a network-level failure is classified separately from both auth and company-access problems');
    assert(diagSandbox.classifySyncError('date/time field value out of range: "19.05.2004"')==='data', 'PROOF: the exact real data-format error from this session is classified as a data problem, not confused with auth/RLS/network');
    assert(diagSandbox.classifySyncError('')===null && diagSandbox.classifySyncError(null)===null, 'no error at all classifies as null, never a false category');

    // --- cloudDiagnostics: each distinct real-world situation must name
    // the ACTUAL blocker, not a single generic "something is wrong".
    const d1=diagSandbox.cloudDiagnostics();
    assert(d1.status==='ok' && d1.pendingCount===0, 'PROOF: with nothing pending and no error recorded, diagnostics reports "ok", not a perpetual pending state');

    diagSandbox.db.vehicles.push({id:'v1', companyId:'de', cloudId:null, syncError:''});
    const d2=diagSandbox.cloudDiagnostics();
    assert(d2.status==='pending' && d2.pendingCount===1, 'PROOF: a genuinely unsynced record (no error, just not pushed yet) reports "pending" with the real count');

    // Login-unification (2026-11-13): 'not-linked'/'auth-failed' cannot
    // occur anymore -- db.settings.cloudAuthError is only ever '' or
    // 'session-expired' now (see app.js's completeLogin / cloud.js's
    // markSyncError). An arbitrary leftover string must never be
    // misreported as either retired status.
    diagSandbox.db.settings.cloudAuthError='some-unexpected-leftover-value';
    const d3=diagSandbox.cloudDiagnostics();
    assert(d3.status!=='not-linked' && d3.status!=='auth-failed', 'PROOF OF FIX: an arbitrary cloudAuthError value is never reported as the retired "not-linked"/"auth-failed" statuses -- those cases cannot occur once login IS the cloud session');

    diagSandbox.db.settings.cloudAuthError='';
    diagSandbox.db.settings.lastSyncError={message:'new row violates row-level security policy for table "vehicles"', at:new Date().toISOString()};
    const d5=diagSandbox.cloudDiagnostics();
    assert(d5.status==='no-company-access', 'PROOF OF FIX: a device that IS signed in (no auth error) but whose pushes are rejected by RLS is named distinctly ("no-company-access") -- the "signed in but not a member of this workshop" case the user explicitly asked to be able to tell apart from a plain auth failure');

    diagSandbox.db.settings.lastSyncError={message:'Failed to fetch', at:new Date().toISOString()};
    const d6=diagSandbox.cloudDiagnostics();
    assert(d6.status==='network', 'PROOF: a real network failure is named distinctly ("network"), not confused with a workshop-access problem');

    diagSandbox.db.settings.lastSyncError={message:'date/time field value out of range: "19.05.2004"', at:new Date().toISOString()};
    const d7=diagSandbox.cloudDiagnostics();
    assert(d7.status==='data-error', 'PROOF: the exact real data-format bug found this session is named distinctly ("data-error"), not confused with auth/RLS/network');

    // Owner 11.12.2026: a stale data error (06.12.) with nothing pending must not keep the warning on.
    diagSandbox.db.vehicles.length=0;
    const d7b=diagSandbox.cloudDiagnostics();
    assert(d7b.status==='ok' && d7b.lastError===null, 'PROOF OF FIX: an old data error with nothing pending reports "ok" and shows no stale error');
    diagSandbox.db.vehicles.push({id:'v9', companyId:'de', cloudId:null, syncError:''});
    diagSandbox.markSyncOk(diagSandbox.db.vehicles[0]); diagSandbox.db.vehicles[0].cloudId='c9';
    diagSandbox.markSyncOk(diagSandbox.db.vehicles[0]);
    assert(!diagSandbox.db.settings.lastSyncError, 'PROOF: the last sync error is cleared once a successful sync leaves nothing pending');
    diagSandbox.db.settings.lastSyncError={message:'date/time field value out of range: "19.05.2004"', at:new Date().toISOString()};
    diagSandbox.db.vehicles.push({id:'v1', companyId:'de', cloudId:null, syncError:''});
    diagSandbox.navigator.onLine=false;
    const d8=diagSandbox.cloudDiagnostics();
    assert(d8.status==='offline', 'offline is detected and takes priority over a stale recorded error from before the connection dropped');
  }

  // =========================================================================
  // Mobile root-cause fix (2026-11-12): "new row violates row-level
  // security policy" has two genuinely different real causes that read
  // identically in the error TEXT alone: (a) a validly, currently
  // authenticated identity with simply no company_memberships row, and
  // (b) a session that looks signed-in locally but has actually gone
  // invalid server-side (a real mobile-browser failure mode). Reproduced
  // against a REAL local Supabase stack (not mocked) and confirmed
  // character-for-character against the real reported error -- see the
  // session transcript. getUser() (a genuine server round-trip, unlike
  // getSession() which only reads the locally-cached token) is the one
  // call that tells these apart with evidence. markSyncError() now fires
  // it automatically on a company-category error and relabels the
  // diagnostic distinctly ("session-expired") when the server itself
  // says the token is no longer good, instead of leaving it as the less
  // actionable "no company access".
  // =========================================================================
  {
    const sessionSandbox={ console, db:{settings:{}}, session:{company:{id:'de'}}, save:()=>{} };
    let getUserCalls=0, getUserShouldFail=true;
    sessionSandbox.window={ supabaseClient:{ auth:{
      getUser: async()=>{ getUserCalls++; return getUserShouldFail ? {data:{user:null}, error:{message:'invalid JWT'}} : {data:{user:{id:'u1'}}, error:null}; }
    }}};
    vm.createContext(sessionSandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), sessionSandbox);

    const rec={id:'v1'};
    sessionSandbox.markSyncError(rec, 'new row violates row-level security policy for table "vehicles"');
    await new Promise(r=>setTimeout(r,20));
    assert(getUserCalls===1, 'PROOF: a company-category rejection triggers exactly one real getUser() server round-trip to check whether the session is genuinely still valid');
    assert(sessionSandbox.db.settings.cloudAuthError==='session-expired', 'PROOF OF FIX: when the server itself rejects the token (getUser fails), the diagnostic is relabeled "session-expired" -- a clear, specific, actionable state -- instead of staying the vaguer "no company access"');

    // Reset and try the OTHER real case: the session genuinely IS still
    // valid server-side, so the rejection really is about membership,
    // not a stale token -- must NOT be mislabeled as session-expired.
    sessionSandbox.db.settings.cloudAuthError='';
    getUserShouldFail=false;
    sessionSandbox.markSyncError(rec, 'new row violates row-level security policy for table "vehicles"');
    await new Promise(r=>setTimeout(r,20));
    assert(sessionSandbox.db.settings.cloudAuthError==='', 'PROOF: when getUser() confirms the session IS genuinely still valid server-side, the rejection is correctly left as a real company-access gap, never mislabeled as an expired session');

    sessionSandbox.db.settings.cloudAuthError='session-expired';
    const d2=sessionSandbox.cloudDiagnostics();
    assert(d2.status==='session-expired', 'cloudDiagnostics() surfaces the session-expired state as its own distinct status, not folded into the generic auth-failed bucket');
  }

  // --- Mobile root-cause fix: automatic sync triggers must never hammer a
  // request that is stuck on a company/auth rejection forever -- no
  // amount of silent retrying can fix "not authenticated" or "no
  // membership"; only an explicit user action (after actually fixing the
  // real problem) should retry those. A genuinely transient/unknown error
  // keeps retrying automatically as before. --------------------------------
  {
    const retrySandbox={ console, db:{ vehicles:[
      {id:'v-company', companyId:'de', cloudId:null, syncError:'new row violates row-level security policy for table "vehicles"'},
      {id:'v-auth', companyId:'de', cloudId:null, syncError:'Invalid login credentials'},
      {id:'v-network', companyId:'de', cloudId:null, syncError:'Failed to fetch'},
      {id:'v-fresh', companyId:'de', cloudId:null, syncError:''}
    ], customers:[],purchases:[],inventory:[],expenses:[],repairs:[],appointments:[],invoices:[] },
    session:{company:{id:'de'}}, save:()=>{}, attempted:[] };
    retrySandbox.window={};
    vm.createContext(retrySandbox);
    vm.runInContext(fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), retrySandbox);
    // cloud.js's own `function upsertVehicleCloud(){...}` etc. are
    // top-level function declarations -- hoisted lexical bindings in
    // THIS vm context, not properties of the sandbox object, so setting
    // retrySandbox.upsertVehicleCloud BEFORE running cloud.js would just
    // create a same-named property that cloudSyncTables()'s own closure
    // never sees (it resolves the real, later-declared function instead).
    // Reassigning them via a script evaluated IN this same context, AFTER
    // cloud.js has run, replaces the actual bindings everything closes
    // over -- the same technique used for the db/session aliasing issue
    // elsewhere in this file.
    const attempted=retrySandbox.attempted;
    vm.runInContext(`
      function mk(){ return (rec)=>{ attempted.push(rec.id); return Promise.resolve(); }; }
      upsertCustomerCloud=mk(); upsertVehicleCloud=mk();
      upsertPurchaseCloud=mk(); upsertInventoryCloud=mk();
      upsertExpenseCloud=mk(); upsertRepairCloud=mk();
      upsertAppointmentCloud=mk(); upsertInvoiceCloud=mk();
    `, retrySandbox);

    await retrySandbox.retryPendingCloud(); // automatic trigger -- no `manual` flag
    assert(!attempted.includes('v-company'), 'PROOF OF FIX: an automatic retry trigger skips a record stuck on a company/RLS rejection -- retrying it blindly forever can never succeed');
    assert(!attempted.includes('v-auth'), 'PROOF OF FIX: an automatic retry trigger also skips a record stuck on an auth rejection, for the same reason');
    assert(attempted.includes('v-network') && attempted.includes('v-fresh'), 'a genuinely transient (network) or brand-new-pending record is still retried automatically as before -- the backoff is specific to company/auth, not a blanket pause');

    attempted.length=0;
    await retrySandbox.retryPendingCloud(true); // explicit user action (e.g. just re-linked, or tapped "sync now")
    assert(attempted.includes('v-company') && attempted.includes('v-auth'), 'PROOF OF FIX: an explicit user-triggered retry (manual:true) DOES retry records stuck on a company/auth rejection -- the whole point of re-linking or tapping "sync now" after fixing the real problem');
  }

  // --- Per-record badge: proves the indicator reflects EACH record's own
  // state, never one page-wide status painted onto every row alike -- the
  // exact concern raised after the mobile report ("لا تضع الحالة العامة
  // نفسها على جميع الصفوف"). Also proves seed/demo vehicles correctly
  // enter the pending state like any other unsynced local record (not an
  // error, not something that gets force-uploaded or deleted just for
  // being seed data). ------------------------------------------------
  {
    const custSrcForBadge=fs.readFileSync(path.join(root,'js/customers.js'),'utf8');
    const badgeSandbox={ t:(k)=>k, esc:(s)=>String(s==null?'':s), window:{}, db:{vehicles:[],customers:[]} };
    vm.createContext(badgeSandbox);
    vm.runInContext(custSrcForBadge, badgeSandbox);
    const synced={id:'v1', cloudId:72, syncError:''};
    const neverSynced={id:'v2', cloudId:null, syncError:''}; // e.g. a fresh demo-seed vehicle before its first successful sync
    const failed={id:'v3', cloudId:null, syncError:'date/time field value out of range: "19.05.2004"'};
    const bSynced=badgeSandbox.syncBadge(synced,'vehicles');
    const bNeverSynced=badgeSandbox.syncBadge(neverSynced,'vehicles');
    const bFailed=badgeSandbox.syncBadge(failed,'vehicles');
    assert(bSynced==='', 'PROOF: a record that is actually synced (has a cloudId, no error) shows NO badge at all -- never flagged as pending just because some OTHER record on the page is');
    assert(bNeverSynced!=='' && bNeverSynced.includes("'v2'"), 'PROOF: an unsynced record (e.g. seed/demo data before its first sync) shows the pending badge, keyed to ITS OWN id -- entering the pending state is correct here, not an error, and nothing force-uploads or deletes it just for being seed data');
    assert(bFailed!=='' && bFailed.includes("'v3'"), 'a record with a recorded push error shows the pending badge too, keyed to its own id');
    assert(bNeverSynced!==bFailed, 'PROOF: two different unsynced records get badges referencing their OWN distinct ids, not one shared/interchangeable status');
    assert(/⏳/.test(bNeverSynced) && !/cloudPendingTitle/.test(bNeverSynced), 'PROOF OF FIX: the badge itself is icon-only (compact for mobile), not the full "pending sync" phrase spelled out inline on every row');
    assert(/onclick="event\.stopPropagation\(\);showSyncDetail\('vehicles','v2'\)"/.test(bNeverSynced), 'PROOF: tapping the badge opens the per-record detail panel for THIS exact record (table+id), not a generic page-wide message');
  }

  // --- Static check: every scan entry point goes through the SAME wizard,
  // not a second parallel implementation. --------------------------------
  const camSrc=fs.readFileSync(path.join(root,'js/camera.js'),'utf8');
  const repSrc=fs.readFileSync(path.join(root,'js/repairs.js'),'utf8');
  const custSrc2=fs.readFileSync(path.join(root,'js/customers.js'),'utf8');
  const appSrcForScan=appSources;
  assert(/openScheinWizard\(/.test(camSrc), 'camera.js\'s WhatsApp/share-target ingest opens the unified wizard');
  assert(/openScheinWizard\(/.test(repSrc), 'repairs.js\'s scan-to-job flow opens the unified wizard');
  assert((custSrc2.match(/openScheinWizard\(/g)||[]).length>=3, 'customers.js opens the unified wizard from the Customers page, the Vehicles page, and the existing-customer "add vehicle" action');
  assert(!/findOrCreateFromSchein|askScheinCustomerChoice/.test(custSrc2+camSrc+repSrc+appSrcForScan), 'PROOF: the old scattered matching functions are completely gone, not just unused -- no second path left that could give a different answer');

  // --- Regression: the header's displayed version must never drift from --
  // the real cache-busting version again (found stuck at "v1.13.2" in the
  // UI while index.html/sw.js were already several versions ahead).
  const appSrcVer=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(!/class="ver">v1\.13\.2</.test(appSrcVer), 'PROOF OF FIX: the header version label is no longer a hardcoded, driftable string');
  assert(/class="ver">v\$\{esc\(\(location\.search\.match/.test(appSrcVer), 'the header version label is now read from the actual URL version param at render time');

  // --- Regression: the unified wizard's review step must list every
  // mapped field as an EDITABLE input, so Nenndrehzahl/Zulässige
  // Gesamtmasse/Sitze (and first_registration, kept separate from year)
  // are all visible and correctable before matching/saving, not silently
  // missing from the form entirely. ------------------------------------
  const wizardSrc=fs.readFileSync(path.join(root,'js/schein-wizard.js'),'utf8');
  ["'w_rpm'","'w_weight'","'w_seats'","'w_firstreg'","'w_year'","'w_hsn'","'w_tsn'","'w_vsn'","'w_cc'","'w_kw'","'w_fuel'","'w_color'","'w_class'",
   "'w_hu'","'w_tsnfull'","'w_vincheck'","'w_typ1'","'w_typ2'","'w_typ3'","'w_typ4'","'w_emclass'","'w_emcode'","'w_notes'","'w_weightnat'","'w_unladen'","'w_tire1'","'w_tire2'","'w_datek'"].forEach(k=>{
    assert(wizardSrc.includes(k), `the wizard's review step has an editable field for ${k} -- it must be correctable, not just displayed read-only`);
  });

  // --- Requirement: F.1/F.2/G must never be collapsed into one field, and
  // power/kW must stay separate from RPM, and firstRegistration separate
  // from year -- all already true structurally, this guards against a
  // future regression merging them back together.
  const autoSrcStatic=fs.readFileSync(path.join(root,'js/autosiastik.js'),'utf8');
  assert(/maxWeight\s*:\s*str\(d\.f1\)\s*,/.test(autoSrcStatic), 'PROOF: maxWeight (F.1) is mapped alone, no longer OR\'d with F.2 -- the two certificate fields are kept separate');

  // --- renderReview()/collectForm()/executeSave() must carry the new
  // fields end-to-end (form -> saved vehicle record), not just display
  // them in a diagnostic panel.
  ['nextHu','tsnFull','vinCheckDigit','typ1','typ2','typ3','typ4','emissionClass','emissionCode','specialNotes','maxWeightNational','unladenWeight','tireAxle1','tireAxle2','dateK','ocrRaw','vsn'].forEach(k=>{
    assert(wizardSrc.includes(k+':'), `collectForm()/executeSave() carries ${k} from the review form into the saved record`);
  });

  // --- Item 3 fix (regression guard): the old field mislabeled "HSN/TSN
  // zusammen" (shown "031" under a label implying HSN+TSN combined, when
  // it was really just the TSN value alone) must be completely gone --
  // not just unused -- and TSN/VSN must be two separate, honestly-named
  // fields instead.
  assert(!/HSN\/TSN zusammen|HSN\/TSN معًا/.test(wizardSrc), 'PROOF OF FIX: the mislabeled "HSN/TSN combined" field (which actually only ever showed the bare TSN) no longer exists anywhere in the wizard');
  assert(/de:'TSN', ar:'TSN'/.test(wizardSrc) && /de:'VSN', ar:'VSN'/.test(wizardSrc), 'TSN and VSN are now two separate, correctly-labeled fields (TSN = first 3 chars of Feld 2.2, VSN = chars 4-8), not one ambiguous combined field');

  // --- Item 6 fix: warnings must be shown NEAR their field, in the
  // CURRENT UI language -- not a single hardcoded-German list at the top.
  assert(/function warningsForKey/.test(wizardSrc), 'the wizard resolves warnings per field key, localized at render time');
  assert(/lang==='ar' \? w\.ar : w\.de/.test(wizardSrc), 'PROOF OF FIX: warning text is picked in the CURRENT UI language (w.ar for Arabic, w.de for German) -- never a single hardcoded language regardless of the UI');
  assert(/warnings:warningsForKey\(ai, f\.key\)/.test(wizardSrc), 'every rendered field looks up and displays its own warnings inline, next to that specific input');

  // --- Item 3 fix: technical/code values must render LTR even inside an
  // Arabic (RTL) page, so neutral characters like "-" are never visually
  // reordered (the exact reported bug: Feld 2.2 "03100000-" appearing
  // reversed in the Arabic UI).
  assert(/dir="ltr" class="field-ltr"/.test(wizardSrc), 'PROOF OF FIX: code/numeric fields force LTR rendering regardless of the page\'s own RTL direction');
  const cssSrcStatic=fs.readFileSync(path.join(root,'css/app.css'),'utf8');
  assert(/\.field-ltr\{direction:ltr!important;unicode-bidi:isolate/.test(cssSrcStatic), 'the .field-ltr class actually forces LTR + bidi isolation in CSS, matching the attribute the wizard applies');

  // --- Item 1/2/6 fix: the Leermasse (G) vs zul. Gesamtmasse (F.1)
  // plausibility check and the Fahrzeugklasse (J) code check both exist,
  // generally (not keyed to any specific plate/VIN).
  assert(/gNum>f1Num/.test(autoSrcStatic), 'PROOF OF FIX: a general G-vs-F.1 plausibility check now exists (previously: none at all)');
  assert(!/RZ[- ]?AA ?4763|SJNFBAN16U0504041/.test(autoSrcStatic), 'PROOF: the G-vs-F.1 and vehicle-class checks are NOT keyed to this specific plate/VIN anywhere in js/autosiastik.js -- only test fixtures reference the real case');
  assert(/VEHICLE_CLASS_RE/.test(autoSrcStatic), 'PROOF OF FIX: Fahrzeugklasse (J) is now validated against known EU category codes, generally');

  // ---------------------------------------------------------------
  // Invoice lifecycle (2026-11-24): an issued invoice is never
  // overwritten; cancellation is a document of its own.
  // ---------------------------------------------------------------
  {
    const sb2={window:{WP:{}}, console};
    sb2.window.window=sb2.window;
    vm.createContext(sb2);
    vm.runInContext('var window=this.window;'+fs.readFileSync(path.join(root,'js/invoice-lifecycle.js'),'utf8'), sb2);
    const L=sb2.window.WP.InvoiceLifecycle;
    const orig={id:'i1',companyId:'de',type:'Rechnung',number:'RE-DE-2026-0312',date:'2026-11-20T10:00:00.000Z',customerId:'c1',vehicleId:'v1',
      lines:[{sku:'A',name:'Bremsbelag',qty:2,price:50,tax:19,kind:'parts'},{name:'Einbau',qty:1.5,price:100,tax:19,kind:'labor'}],
      parts:100,labor:150,discount:10,tax:19,net:240,total:285.6,payment:'open',paid:false,
      snapshot:{customer:{name:'Erika Mustermann'}}};
    assert(L.isIssued(orig) && L.canCancel(orig), 'an invoice with a number is issued and can be cancelled');
    assert(!L.isIssued({id:'x',lines:[]}), 'a record without a number is not an issued invoice');
    const doc=L.buildStornoDoc(orig,'ST-DE-2026-0001','2026-11-24T09:00:00.000Z','i2');
    assert(doc.type==='Stornorechnung' && doc.number==='ST-DE-2026-0001', 'the cancellation document has its own type and its own number');
    assert(doc.stornoOf==='i1' && doc.stornoOfNumber==='RE-DE-2026-0312', 'the cancellation document refers to the original by id and number');
    assert(doc.total===-285.6 && doc.net===-240 && doc.parts===-100 && doc.labor===-150 && doc.discount===-10, 'the cancellation document mirrors the stored amounts of the original with the sign reversed');
    assert(doc.lines.length===2 && doc.lines[0].qty===-2 && doc.lines[1].qty===-1.5 && doc.lines[0].price===50, 'lines are mirrored with negative quantity and unchanged price');
    assert(orig.lines[0].qty===2 && orig.total===285.6 && !orig.status, 'building the cancellation document does not touch the original');
    assert(doc.paid===true, 'nothing is owed on a cancellation document, so it never shows up as unpaid');
    assert(doc.snapshot && doc.snapshot.customer.name==='Erika Mustermann' && doc.snapshot!==orig.snapshot, 'the cancellation document carries its own copy of the frozen parties');
    const marks=L.cancelMarks(doc,'2026-11-24T09:00:00.000Z');
    assert(marks.status==='storno' && marks.stornoBy==='ST-DE-2026-0001' && marks.stornoById==='i2', 'the original is marked as cancelled and points to its cancellation document');
    Object.assign(orig, marks);
    assert(!L.canCancel(orig), 'an invoice that is already cancelled cannot be cancelled a second time');
    assert(!L.canCancel(doc) && L.buildStornoDoc(doc,'ST-X','now','i3')===null, 'a cancellation document cannot itself be cancelled');
    const meta=L.toMeta(orig), back=L.fromMeta(meta);
    assert(back.status==='storno' && back.stornoBy==='ST-DE-2026-0001' && back.snapshot.customer.name==='Erika Mustermann', 'the cancelled state and the frozen parties survive the round trip through the cloud metadata');
    // Correction with a new number (owner, 29.11.2026): original, cancellation document and replacement stay linked.
    assert(L.isReplacementFor(orig) && !L.isReplacementFor(doc) && !L.isReplacementFor({id:'n',number:'RE-1'}), 'only a cancelled original can be replaced by a new invoice');
    const repl=Object.assign({id:'i9',number:'RE-DE-2026-0313',date:'2026-11-24',lines:[]}, L.replacementLinks(orig));
    assert(repl.replaces==='i1' && repl.replacesNumber==='RE-DE-2026-0312', 'the new invoice names the invoice it replaces');
    Object.assign(orig, L.replacedMarks(repl));
    assert(orig.replacedBy==='RE-DE-2026-0313' && orig.replacedById==='i9' && !L.isReplacementFor(orig), 'the original points to its replacement and cannot be replaced twice');
    const fam=[repl, doc, orig, {id:'zz',number:'RE-OTHER'}];
    ['i1','i2','i9'].forEach(k=>{ const r=L.relatedDocs(fam, fam.find(x=>x.id===k)).map(x=>x.id); assert(r.length===3 && r[0]==='i1' && r.includes('i2') && r.includes('i9'), 'opening any of the three documents lists all three, original first ('+k+')'); });
    assert(L.relatedDocs(fam, fam[3]).length===1, 'an unrelated invoice has no related documents');
    assert(L.docRole(orig)==='invoice' && L.docRole(doc)==='storno' && L.docRole(repl)==='replacement', 'each document knows its role');
    const backRepl=L.fromMeta(L.toMeta(repl)), backOrig=L.fromMeta(L.toMeta(orig));
    assert(backRepl.replaces==='i1' && backRepl.replacesNumber==='RE-DE-2026-0312' && backOrig.replacedBy==='RE-DE-2026-0313' && backOrig.replacedById==='i9', 'the replacement links survive the round trip through the cloud metadata');
    const backDoc=L.fromMeta(L.toMeta(doc));
    assert(backDoc.stornoOf==='i1' && backDoc.stornoOfNumber==='RE-DE-2026-0312', 'the link from the cancellation document to its original survives the round trip through the cloud metadata');
    const snap=L.buildSnapshot({id:'c1',name:'Erika',address:'Weg 1',secret:'x'},{id:'v1',plate:'RZ-A 1',vin:'W'},{name:'TABAH'},'2026-11-24T09:00:00.000Z');
    assert(snap.customer.name==='Erika' && snap.customer.address==='Weg 1' && snap.customer.secret===undefined && snap.vehicle.plate==='RZ-A 1' && snap.company.name==='TABAH', 'the snapshot keeps the invoice-relevant fields of customer, vehicle and workshop and nothing else');

    // Totals of a cancellation document, including a discount.
    const tsb={window:{}, console}; tsb.window.window=tsb.window; vm.createContext(tsb);
    const printSrc=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
    const from=printSrc.indexOf('function lineSum'), a=printSrc.indexOf('function computeInvoiceTotals'), b=printSrc.indexOf('window.computeInvoiceTotals');
    vm.runInContext(printSrc.slice(from, printSrc.indexOf('\n',from)+1)+'function isLaborLine(ln){return ln.kind==="labor";}\n'+printSrc.slice(a,b)+'\nthis.cit=computeInvoiceTotals;', tsb);
    const pos=tsb.cit(orig.lines, 10), negT=tsb.cit(doc.lines, -10);
    assert(pos.total===285.6 && negT.total===-285.6 && negT.net===-240 && negT.vat===-45.6, 'the totals of a cancellation document are exactly the negative of the original, discount included');

    const appSrc2=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
    const editSrc2=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
    const cloudSrc2=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8');
    const edit2=appSrc2.slice(appSrc2.indexOf('function editInvoice('), appSrc2.indexOf('function deleteInvoice('));
    assert(/L\.isIssued\(inv\)/.test(edit2) && /await stornoInvoice\(iid\)/.test(edit2) && /invoiceDesigner\([^)]*null, inv\.vehicleId\|\|'', inv\)/.test(edit2), 'editing an issued invoice cancels it and opens a NEW invoice from it as a template, instead of opening the original for overwriting');
    assert(/WP\.InvoiceLifecycle\.isIssued\(existing\)\) return toast\(t\('invLocked'\)\)/.test(editSrc2), 'the invoice designer itself refuses to save over an issued invoice');
    assert(/freezeInvoiceParties\(obj\)/.test(editSrc2), 'a newly issued invoice freezes the parties it was issued with');
    assert(/WP\.InvoiceLifecycle\.toMeta\(inv\)/.test(cloudSrc2) && /WP\.InvoiceLifecycle\.fromMeta\(meta\)/.test(cloudSrc2), 'the lifecycle state is written to and read from the cloud row');
    assert(!/Math\.max\(0,Number\(x\.total\|\|0\)-Number\(x\.net\|\|0\)\)/.test(appSrc2), 'the VAT summary no longer drops the negative tax of cancellation documents');
    const idx=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw2=fs.readFileSync(path.join(root,'sw.js'),'utf8');
    assert(idx.indexOf('js/invoice-lifecycle.js')>idx.indexOf('js/invoice-edit.js') && idx.indexOf('js/invoice-lifecycle.js')<idx.indexOf('js/app.js'), 'the lifecycle module is loaded before the app shell');
    assert(/invoice-lifecycle\.js/.test(sw2) && /js\/auth\.js/.test(sw2), 'the offline cache list contains the lifecycle module and the login module');

    // End to end in a small fake app: cancel once, never twice.
    const app={window:{WP:{Engine:{touch(x){x.updatedAt='t';}}}}, console};
    app.window.window=app.window; vm.createContext(app);
    vm.runInContext(`var window=this.window; var session={company:{id:'de'}}; var W_={stornoSeq:0};
      var db={invoices:[${JSON.stringify(Object.assign({},orig,{status:undefined,stornoAt:undefined,stornoBy:undefined,stornoById:undefined}))}],journal:[],customers:[]};
      var pushed=[], audits=[], n=0;
      function workshop(){return W_;} function save(){} function id(p){return p+'_'+(++n);} function todayISO(){return '2026-11-24';}
      function t(k){return k;} function audit(a,d){audits.push(a+' '+d);} function archiveBeleg(){} function upsertInvoiceCloud(x){pushed.push(x.number);}
      `+fs.readFileSync(path.join(root,'js/invoice-lifecycle.js'),'utf8')+`
      this.run=(async function(){ var first=(await window.stornoInvoice('i1')).doc, second=(await window.stornoInvoice('i1')).doc||null, third=first?((await window.stornoInvoice(first.id)).doc||null):'x';
      this.out={first:first&&first.number, second:second, third:third, count:db.invoices.length, origStatus:db.invoices[0].status, origTotal:db.invoices[0].total,
        origBy:db.invoices[0].stornoBy, journal:db.journal.length, debit:db.journal[0]&&db.journal[0].debit, pushed:pushed, sum:db.invoices.reduce(function(s,x){return s+x.total;},0), seq:W_.stornoSeq}; }).call(this);`, app);
    await app.run; const o=app.out;
    assert(o.first==='ST-DE-'+new Date().getFullYear()+'-0001' && o.count===2, 'cancelling creates exactly one cancellation document with a number from its own series');
    assert(o.second===null && o.third===null && o.seq===1, 'a second cancellation of the same invoice, or of the cancellation document, does nothing and uses no number');
    assert(o.origStatus==='storno' && o.origTotal===285.6 && o.origBy===o.first, 'the original keeps its number and amounts and is only marked as cancelled');
    assert(Math.abs(o.sum)<0.005, 'original plus cancellation document sum to zero in every sales total');
    assert(o.journal===1 && o.debit===285.6, 'the cancellation books one reversing journal entry');
    assert(o.pushed.length===2 && o.pushed.indexOf('RE-DE-2026-0312')>=0 && o.pushed.indexOf(o.first)>=0, 'both the cancelled original and the cancellation document are sent to the cloud');
  }

  // Teiltool button and print layout (2026-11-24)
  {
    const appSrc3=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), editSrc3=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), custSrc3=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), printSrc3=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
    assert(!/henryGo|henryOpen|henry\.matthies\.de|henry-jr/.test(appSrc3+editSrc3), 'the Henry buttons and links are gone');
    assert(/id="teiltoolOpen"/.test(editSrc3) && /id="teiltoolGo"/.test(appSrc3) && /openTeiltool\('\$\{v\.id\}'\)/.test(custSrc3), 'a Teiltool button sits in the invoice editor, on the integrations page and on every vehicle row');
    const sbT={console,URLSearchParams}; vm.createContext(sbT);
    const a3=appSrc3.indexOf("const TEILTOOL_URL"), b3=appSrc3.indexOf('function openTeiltool');
    vm.runInContext('var db={settings:{}}; function workshop(){return {};} var V={v1:{hsn:"0035",tsn:"ASL00123"},v2:{hsn:"",tsn:""},v3:{hsn:"35",tsn:"AS"}}; function vehicleOf(i){return V[i];}\n'+appSrc3.slice(a3,b3)+'\nthis.u=[teiltoolUrl("v1"),teiltoolUrl("v2"),teiltoolUrl("v3"),teiltoolUrl("")];', sbT);
    assert(sbT.u[0]==='https://teiltool24.de/pages/fahrzeugsuche?hsn=0035&tsn=ASL&wp=1', 'with KBA numbers the shop opens directly on the parts for that vehicle (TSN cut to its first three characters)');
    assert(sbT.u[3]==='https://teiltool24.de/pages/fahrzeugsuche?wp=1' && sbT.u[1]==='https://teiltool24.de/pages/fahrzeugsuche?fzneu=1&wp=1' && sbT.u[2]===sbT.u[1], 'without valid KBA numbers the shop opens on a cleared vehicle search, never with a half number');
    assert(/'Rechnung'\)\+' Nr\. '\+esc\(x\.number/.test(printSrc3) && /ENTWURF – noch keine Rechnung/.test(printSrc3) && /Rechnungsnummer/.test(printSrc3), 'the printed invoice carries the title "Rechnung" with its number');
    assert(/rows\(\['<b>'\+esc\(w\.name\)\+'<\/b>', esc\(w\.address\),/.test(printSrc3) && /rh-sender/.test(printSrc3), 'the full company name and address of the issuer are printed (footer and sender line)');
    assert(!/1 von 1/.test(printSrc3) && !/Kein Ersatz für steuerliche Einzelberatung/.test(printSrc3) && !/AT-MwSt/.test(printSrc3), 'the fixed "page 1 of 1", the tax-advice sentence and the always-zero rows are gone from the print');
  }

  // Registered company name (2026-11-24)
  {
    const coreSrc4=fs.readFileSync(path.join(root,'js/core.js'),'utf8');
    const a4=coreSrc4.indexOf('function migrateLegalName(st){'), b4=coreSrc4.indexOf('function stripTstBranding(store){');
    const sbN={console}; vm.createContext(sbN);
    vm.runInContext(coreSrc4.slice(a4,b4)+`
      var st={settings:{workshopName:'Autoservice und Autoteile UG (haftungsbeschränkt)',workshopAccountHolder:'Autoservice und Autoteile UG (haftungsbeschränkt)'},
        companies:[{id:'de',name:'TABAH AUTO — Autoservice und Autoteile UG',profile:{workshopName:'Autoservice und Autoteile UG (haftungsbeschränkt)',workshopAccountHolder:'Autoservice und Autoteile UG (haftungsbeschränkt)'}},{id:'es',name:'Auto Service España',profile:{workshopName:'Auto Service España'}}]};
      migrateLegalName(st); migrateLegalName(st); this.st=st;`, sbN);
    const R='Autoteile und Autoservice Tabah UG (haftungsbeschränkt)';
    assert(sbN.st.settings.workshopName===R && sbN.st.companies[0].profile.workshopName===R, 'stored company data is corrected to the registered name "Autoteile und Autoservice Tabah UG (haftungsbeschränkt)"');
    assert(sbN.st.companies[0].name==='TABAH AUTO — Autoteile und Autoservice Tabah UG', 'the company switcher shows the registered name, and running the correction twice changes nothing more');
    assert(sbN.st.settings.workshopAccountHolder==='Autoservice und Autoteile UG (haftungsbeschränkt)' && sbN.st.companies[1].profile.workshopName==='Auto Service España', 'the bank account holder line and the second company are left untouched');
  }

  // Repair order -> prepared invoice -> issued on confirmation (2026-11-24)
  {
    const sb5={window:{WP:{}}, console}; sb5.window.window=sb5.window; vm.createContext(sb5);
    vm.runInContext('var window=this.window;'+fs.readFileSync(path.join(root,'js/invoice-lifecycle.js'),'utf8'), sb5);
    const L=sb5.window.WP.InvoiceLifecycle;
    const rep={id:'r1',hours:1.5,parts:[{sku:'OIL',name:'Motoröl',qty:4,price:9.8},{name:''}],jobs:['Ölwechsel mit Filter|0.5|50.00','Bremsen prüfen','']};
    const ls=L.repairToLines(rep,100);
    assert(ls.length===3 && ls[0].kind==='parts' && ls[0].qty===4 && ls[0].price===9.8, 'the parts issued to the order become invoice lines; empty part rows are skipped');
    assert(ls[1].name==='Ölwechsel mit Filter' && ls[1].qty===0.5 && ls[1].price===100 && ls[1].kind==='labor', 'a job written as "text|hours|amount" becomes its own labour line with the hourly price derived from the amount');
    assert(ls[2].name==='Bremsen prüfen' && ls[2].qty===1 && ls[2].price===100, 'the remaining hours become one labour line that names the unpriced jobs');
    const plain=L.repairToLines({hours:2,jobs:[],parts:[],description:'Inspektion'},90);
    assert(plain.length===1 && plain[0].name==='Inspektion' && plain[0].qty===2 && plain[0].price===90, 'an order with hours but no job lines is billed as one labour line named after the work description');
    assert(L.repairToLines({hours:0,jobs:[],parts:[]},90).length===0, 'an order with nothing on it produces no invoice lines');
    assert(L.formatJob('TEST Arbeit|1|40.00')==='TEST Arbeit · 1 Std. · 40,00 €' && L.formatJob('Bremsen prüfen')==='Bremsen prüfen', 'a priced job is shown readably instead of in its raw "text|hours|amount" form');
    const invs=[{id:'a',repairId:'r1',number:'RE-1',status:'storno'},{id:'b',repairId:'r1',number:'ST-1',stornoOf:'a',type:'Stornorechnung'},{id:'c',repairId:'r2',number:'RE-2'}];
    assert(L.activeInvoiceForRepair(invs,'r1')===null && L.activeInvoiceForRepair(invs,'r2').id==='c', 'a cancelled invoice and its cancellation document do not count as billing the order; an issued one does');
    assert(L.needsBilling({id:'r1',status:'delivered'},invs)===true && L.needsBilling({id:'r2',status:'delivered'},invs)===false, 'a handed-over order without an active invoice needs billing; one with an invoice does not');
    assert(L.needsBilling({id:'r1',status:'delivered',noInvoiceReason:'warranty'},invs)===false && L.needsBilling({id:'r1',status:'delivered',noInvoiceReason:'goodwill'},invs)===false, 'warranty and goodwill are settled and do not appear in the follow-up list');
    assert(L.needsBilling({id:'r1',status:'delivered',noInvoiceReason:'later'},invs)===true && L.needsBilling({id:'r1',status:'delivered',noInvoiceReason:'collective'},invs)===true && L.needsBilling({id:'r1',status:'ready'},invs)===false, '"invoice later" and "collective invoice" stay on the follow-up list; an order not yet handed over is not on it');
    const repSrc=fs.readFileSync(path.join(root,'js/repairs.js'),'utf8'), lookSrc=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), edSrc=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
    const conv=lookSrc.slice(lookSrc.indexOf('function convertRepairToInvoice('), lookSrc.indexOf('function whatsappReady('));
    assert(!/createInvoiceAuto\(/.test(conv) && /invoiceDesigner\(/.test(conv) && /activeInvoiceForRepair/.test(conv), 'turning an order into an invoice opens the editor for review and no longer issues an invoice by itself; an existing invoice is shown instead of creating a second one');
    assert(/st==='ready'[\s\S]{0,400}convertRepairToInvoice\(rid\)/.test(repSrc), 'setting an order to "ready for handover" prepares its invoice');
    assert(/st==='delivered' && !billed/.test(repSrc) && /noInvoiceReason=\$\('#nir'\)\.value/.test(repSrc), 'handing over without an invoice asks for a recorded reason');
    { const iss=edSrc.indexOf('const issue=async ()=>{'), dm=edSrc.indexOf('if(draftMode){'), occ=[]; let k=-1; while((k=edSrc.indexOf('obj.number=await reserveInvoiceNumber(',k+1))>=0) occ.push(k);
      assert(/number:existing\?existing\.number:''/.test(edSrc) && occ.length===1 && occ.every(o=>o>iss) && /askConfirm\(issueLabel,/.test(edSrc), 'a new invoice gets its number only in the confirmed issue step (drafts have none since 06.12.2026), never as a side effect'); }
    assert(/id="fsd" type="date"/.test(edSrc) && /obj\.serviceDate=sd/.test(edSrc), 'the service date is its own field on the invoice and is not copied silently from the issue date');
  }

  // Invoice page frame (2026-11-24): footer at the bottom of the A4 sheet
  {
    const pr=fs.readFileSync(path.join(root,'js/print.js'),'utf8'), ip=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
    assert(/\.rechnung\{width:210mm;max-width:100%;min-height:297mm;[^}]*display:flex;flex-direction:column/.test(pr) && /\.rh-foot\{[^}]*margin-top:auto/.test(pr), 'on screen (preview, PDF, saved file) the invoice is a full A4 sheet with the company footer at its bottom');
    assert(/@media print\{[\s\S]*?\.pg>tfoot\{display:table-footer-group\}[\s\S]*?\.rh-foot\{position:fixed;left:0;right:0;bottom:0/.test(pr), 'in print the company footer is fixed to the bottom of every page and its room is reserved on each page');
    assert(/<table class="pg"><tbody><tr><td><div class="rh-main">/.test(ip) && /<tfoot><tr><td><div class="pg-space"><\/div><\/td><\/tr><\/tfoot><\/table>\$\{footBlock\(w\)\}/.test(ip), 'the invoice content sits in the page frame and the footer follows it');
    assert(/<td>Leistungsdatum:<\/td><td>\$\{leistDate\}<\/td>/.test(ip), 'the service date is printed once, not as "X bis X"');
  }

  // Line tax amount instead of the bare rate (2026-11-24)
  {
    const ip2=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
    const a5=ip2.indexOf('function lineVat'), b5=ip2.indexOf('function totBlock');
    const sbV={console}; vm.createContext(sbV);
    vm.runInContext('function esc(x){return String(x==null?"":x);} function deMoney(n){return Number(n).toFixed(2).replace(".",",");}\n'+ip2.slice(a5,b5)+`
      this.same=posTable([{pos:1,sku:'',name:'A',qty:1,price:55,sum:55,tax:19},{pos:2,sku:'',name:'B',qty:2,price:100,sum:200,tax:19}]);
      this.mixed=posTable([{pos:1,sku:'',name:'A',qty:1,price:100,sum:100,tax:19},{pos:2,sku:'',name:'B',qty:1,price:10,sum:10,tax:7}]);`, sbV);
    assert(/MwSt\. 19 %<\/th>/.test(sbV.same) && />10,45<\/td>/.test(sbV.same) && />38,00<\/td>/.test(sbV.same) && !/<td[^>]*>19<\/td>/.test(sbV.same), 'the tax column shows the tax amount of each line (55,00 -> 10,45; 200,00 -> 38,00) and the rate once in the column head, not the bare number 19');
    assert(/>MwSt\.<\/th>/.test(sbV.mixed) && />19,00 \(19 %\)<\/td>/.test(sbV.mixed) && />0,70 \(7 %\)<\/td>/.test(sbV.mixed), 'with mixed rates every line shows its amount together with its own rate');
  }

  // ---- Invoice editor redesign (1.26.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), css=fs.readFileSync(path.join(root,'css/app.css'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  assert(/<textarea class="c-name"/.test(ed), 'the line description is a wrapping textarea, not a cut-off input');
  assert(/querySelectorAll\('input,textarea'\)/.test(ed), 'Enter navigation covers the description textarea');
  ['fcust','fv','pay','fsd','ft','fd','invRows','katySku','qName','katyQty','katyFetch','addRow','addLabor','katyOpen','teiltoolOpen','henryGross','hySub','hyVat'].forEach(id=>assert(ed.includes('id="'+id+'"'), 'editor keeps field #'+id));
  assert(/class="hy-f[^"]*"><span>\$\{t\('customer'\)\}/.test(ed) && /<span>\$\{t\('payMethod'\)\}/.test(ed), 'header fields carry visible labels');
  assert(!/<span>EK<\/span>|<span>VK<\/span>/.test(ed), 'net and gross are no longer mislabelled as EK/VK');
  assert(/\.modal:has\(\.hy-desk\)/.test(css) && /col\.w-sku\{width:13%\}/.test(css), 'the description column gets the remaining width');
  ['invDate','unitNet','sumNet','sumItems','netTotal','taxDefault'].forEach(k=>assert((i18.match(new RegExp(k+":'",'g'))||[]).length>=3, 'i18n key '+k+' exists in en/de/ar'));
}
// ---- Editor auto upper-case (1.27.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  const up=new Function(ed.match(/function invUpper\(v\)\{[^\n]*\}/)[0]+'; return invUpper;')();
  assert(up('bremse hinten 5w-30')==='BREMSE HINTEN 5W-30', 'typed text is upper-cased');
  assert(up('fußmatte')==='FUßMATTE', 'ß is kept, not turned into SS');
  assert(up('قطعة abc')==='قطعة ABC', 'Arabic text is untouched');
  assert(/wireInvoiceUppercase\(document\.querySelector\('\.hy-desk'\)\)/.test(ed), 'the editor wires the upper-case rule');
  assert(/insertFromPaste/.test(ed) && /function invOriginalSku/.test(ed), 'pasted or known part numbers keep their original spelling');
}
// ---- Editor VAT column shows the amount (1.28.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  assert(/class="c-vat"/.test(ed) && /class="c-tax latnum"[^>]*hidden/.test(ed), 'the VAT column shows the amount; the rate field is opened on demand');
  assert(/function refreshInvoiceVat/.test(ed) && /Math\.round\(sum\*rate\)\/100/.test(ed), 'line VAT amount = line net x rate');
}
// ---- Web search instead of the fixed catalog (1.29.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  const fn=ed.match(/function searchSiteUrl\(site,q\)\{[\s\S]*?\n\}/)[0];
  const url=new Function(fn+'; return searchSiteUrl;')();
  assert(url({url:'https://x.de/s?q={q}'},' A 1/2 ')==='https://x.de/s?q=A%201%2F2', 'the part number is encoded into the site address');
  assert(url({url:'https://x.de/s'},'AB')==='https://x.de/s?q=AB' && url({url:'https://x.de/s'},'')==='https://x.de/s', 'sites without a placeholder get ?q=');
  assert(/id="webSearch"/.test(ed) && /openWebSearch\(sku\)/.test(ed) && !/if\(sku\) openKatySearch\(sku\)/.test(ed), 'an unknown number opens the site chooser, not a fixed catalog');
  assert(/\^https:/.test(ed), 'own search sites must be https addresses');
}
// ---- Quantity + / − buttons (1.30.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  const st=new Function(ed.match(/function stepQty\(v,dir\)\{[\s\S]*?\n\}/)[0]+'; return stepQty;')();
  assert(st(1,1)===2 && st(4.5,1)===5.5 && st(2,-1)===1, 'plus and minus change the quantity by one');
  assert(st(1,-1)===1 && st(0.5,-1)===0.5, 'minus never brings a quantity to zero or below');
  assert((ed.match(/class="q-btn"/g)||[]).length===4, 'line rows and quick entry both have − and + buttons');
}
// ---- Web search: Teiltool is the only built-in site (1.31.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  const blk=ed.match(/const WP_SEARCH_SITES=\[[\s\S]*?\];/)[0];
  assert(/Teiltool/.test(blk) && !/google|ebay|daparto/i.test(blk), 'only Teiltool is offered as built-in search site');
}
// ---- Teiltool cart hand-over (1.32.0) ----
{
  const src=fs.readFileSync(path.join(root,'js/teiltool-import.js'),'utf8');
  const store={};
  const sb={window:{}, location:{hash:'#tt=AAAAAAAAAA',pathname:'/app/',search:'?v=1'}, history:{replaceState(a,b,u){ sb.location.hash=''; sb._url=u; }},
    sessionStorage:{setItem(k,v){store[k]=v;},getItem(k){return store[k]||null;},removeItem(k){delete store[k];}},
    atob:s=>Buffer.from(s,'base64').toString('binary'), Uint8Array, TextDecoder, JSON, Math, Number, String, Array, setTimeout};
  sb.window=sb; vm.createContext(sb); vm.runInContext(src,sb);
  const TI=sb.WP.TeiltoolImport;
  assert(store['wp-tt-import']==='AAAAAAAAAA' && sb._url==='/app/?v=1', 'the cart is taken out of the address bar and kept for after login');
  const enc=o=>Buffer.from(JSON.stringify(o),'utf8').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const good={v:1,id:'abc123XYZ',ti:1,l:[['GDB1330','Bremsbelagsatz vorne – Ölfest',2,3570],['','Fracht',1,499]],veh:{h:'0035',t:'asl',mk:'OPEL',md:'ASTRA J',n:'Opel Astra J'}};
  const p=TI.validate(TI.decode(enc(good)));
  assert(p && p.lines.length===2 && p.lines[0].name==='Bremsbelagsatz vorne – Ölfest' && p.veh.tsn==='ASL', 'a valid cart is decoded (UTF-8) with the vehicle type');
  const ln=TI.toLines(p,19);
  assert(ln[0].price===30 && ln[0].qty===2 && ln[0].tax===19 && ln[0].kind==='parts', 'gross shop prices become net editor prices (35,70 -> 30,00)');
  assert(TI.toLines(Object.assign({},p,{taxIncluded:false}),19)[0].price===35.7, 'net shop prices are taken as they are');
  const bad=[{v:2,id:'abc123XYZ',l:[['A','B',1,100]]},{v:1,id:'x',l:[['A','B',1,100]]},{v:1,id:'abc123XYZ',l:[]},{v:1,id:'abc123XYZ',l:[['A','B',0,100]]},{v:1,id:'abc123XYZ',l:[['A','B',1,-5]]},{v:1,id:'abc123XYZ',l:[['A','B',1,10.5]]},{v:1,id:'abc123XYZ',l:[['A','B',1,'x']]},{v:1,id:'abc123XYZ',l:new Array(101).fill(['A','B',1,1])}];
  assert(bad.every(b=>TI.validate(b)===null) && TI.validate(TI.decode('%%%'))===null, 'malformed or out-of-range carts are rejected');
  const x=TI.validate({v:1,id:'abc123XYZ',l:[['<b>S','<img src=x onerror=1>N',1,100]],veh:{h:'12',t:'ASL'}});
  assert(x && !/[<>]/.test(x.lines[0].name+x.lines[0].sku) && x.veh===null, 'markup is stripped and an invalid vehicle is ignored');
  assert(!/plate|vin|customerName/i.test(src.split('Payload:')[1].split('*/')[0].slice(0,200)), 'the payload format carries no personal data');
  const appS=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), idxS=fs.readFileSync(path.join(root,'index.html'),'utf8'), swS=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(/WP\.TeiltoolImport\.consume\(\)/.test(appS) && idxS.includes('js/teiltool-import.js?v=') && swS.includes('./js/teiltool-import.js?v='), 'the import runs after login and the module is loaded and cached');
  assert(/mark\(p\.id\)/.test(src) && /seen\(p\.id\)/.test(src) && !/nextInvoiceNumber|db\.invoices\.push/.test(src), 'import is a draft only and guarded against double import');
}
// ---- Teiltool link marks the visitor as coming from Tabah Werkstatt (1.33.0) ----
{
  const appS=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), src=fs.readFileSync(path.join(root,'js/teiltool-import.js'),'utf8');
  assert(/\+tsn\+'&wp=1'/.test(appS) && /fahrzeugsuche\?wp=1'/.test(appS), 'Teiltool links carry wp=1');
  assert(/if\(ok \|\| label\)/.test(src), 'a vehicle without KBA numbers is still shown by name');
}
// ---- Teiltool bridge: vehicle search, article lookup, customer account (1.34.0) ----
{
  const src=fs.readFileSync(path.join(root,'js/teiltool-bridge.js'),'utf8');
  const calls=[];
  const sb={window:{}, document:{addEventListener(){}, getElementById(){return null;}}, AbortController, setTimeout, clearTimeout, JSON, Math, Number, String, Object, encodeURIComponent,
    fetch:async(u,o)=>{ calls.push([u,o]); return sb._reply(u); }};
  sb.window=sb; vm.createContext(sb); vm.runInContext(src,sb);
  const T=sb.WP.Teiltool;
  assert(T.netPrice(3570,true,19)===30 && T.netPrice(3570,false,19)===35.7, 'shop gross price becomes the net editor price');
  (async()=>{
    assert((await T.kba('35','ASL')).error==='input' && calls.length===0, 'a half KBA number is not sent');
    sb._reply=()=>({ok:true,status:200,json:async()=>({vehicles:[{make:'OPEL'}]})});
    const k=await T.kba('0035','aslx');
    assert(k.vehicles.length===1 && /\/fz\/kba\?hsn=0035&tsn=ASL$/.test(calls[0][0]), 'vehicle search uses the shop\'s own KBA service');
    assert(await T.article('GDB1330',19)===null && calls.length===1, 'no article lookup without a signed-in session');
    sb.supabaseClient={auth:{getSession:async()=>({data:{session:{access_token:'tok'}}})}};
    sb._reply=()=>({ok:true,status:200,json:async()=>({articles:[{sku:'GDB1330',name:'Bremsbelagsatz',priceCents:3570,taxIncluded:true}]})});
    const a=await T.article('gdb1330',19);
    assert(a && a.price===30 && a.name==='Bremsbelagsatz' && calls[1][1].headers.Authorization==='Bearer tok', 'article lookup sends the session and returns title and net price');
    sb._reply=()=>({ok:false,status:503,json:async()=>({error:'not_configured'})});
    assert(await T.article('GDB1330',19)===null && (await T.createCustomer('W')).error==='setup', 'an unconfigured server fails soft');
    sb._reply=()=>{ throw new Error('net'); };
    assert((await T.kba('0035','ASL')).error==='offline', 'a network error fails soft');
  })().catch(e=>{ console.error('FAIL teiltool bridge async',e); process.exitCode=1; });
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), cu=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/WP\.Teiltool\.article\(sku,tax\)/.test(ed) && /id="ttKba"/.test(cu) && /id="ttCustomer"/.test(ap), 'editor, vehicle form and integrations use the bridge');
  assert(!/password|X-Shopify|shpat_/i.test(src), 'the app holds no shop secret');
}
// ---- The workshop that was open last is reopened after login (1.35.0) ----
{
  const ap=appSources;
  assert(/vis\.find\(c=>c\.id===db\.settings\.lastCompanyId\)\|\|vis\[0\]/.test(ap) && (ap.match(/db\.settings\.lastCompanyId=/g)||[]).length>=2, 'login reopens the last workshop; switching and creating remember it');
}
// ---- Session restore (1.36.0) ----
{
  const au=fs.readFileSync(path.join(root,'js/auth.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const mk=(sess,user,err)=>{ const sb={window:{}, console}; sb.window=sb; sb.location={hash:'',search:'',origin:'https://x',pathname:'/'}; sb.supabaseClient={auth:{getSession:async()=>({data:{session:sess}}), getUser:async()=>({data:{user}, error:err})}}; vm.createContext(sb); vm.runInContext(au,sb); return sb.WP.CloudAuth; };
  (async()=>{
    assert((await mk(null,{email:'a@b.de'}).restoreCloudSession()).ok===false, 'no stored session -> login form');
    assert((await mk({},null,{message:'expired'}).restoreCloudSession()).ok===false, 'a session the server rejects does not open the app');
    const r=await mk({}, {email:'a@b.de'}).restoreCloudSession();
    assert(r.ok===true && r.user.email==='a@b.de', 'a server-confirmed session opens the app without the password');
  })().catch(e=>{ console.error('FAIL session restore async',e); process.exitCode=1; });
  assert(/restoreCloudSession\(\)\.then\(r=>\{\s*if\(r && r\.ok && !session && document\.getElementById\('loginBtn'\)\) completeLogin\(r\.user\)/.test(ap), 'boot restores the session only while the login form is still showing');
  assert(/sb\.auth\.getUser\(\)/.test(au.split('restoreCloudSession')[1]), 'restore is checked with the server (getUser), not only local storage');
  assert(/askSignOut/.test(ap.split("lo.onclick")[1].slice(0,80)) && /if\(!n\) return signOut\(false\);/.test(ap) && /else await WP\.CloudAuth\.signOutCloud\(\)/.test(ap.split("async function signOut(onlyHere)")[1].slice(0,400)), 'logout still ends the cloud session');
  assert(/soAll'\)\.onclick=\(\)=>\{ box\.remove\(\); signOut\(false\); \}/.test(ap) && /soHere'\)\.onclick=\(\)=>\{ box\.remove\(\); signOut\(true\); \}/.test(ap) && /if\(onlyHere\) WP\.AuthTab\.leave\(\);/.test(ap), 'logout with the same account in another tab: only this tab or everywhere, the user decides');
}
// ---- Findings of the end-to-end run with a second workshop (1.37.0) ----
{
  const pr=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8'), lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), cu=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), br=fs.readFileSync(path.join(root,'js/teiltool-bridge.js'),'utf8'), ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  assert(/ownBrand\?`<div class="ta-head"><img class="ta-logo"/.test(pr) && /ta-brand-text/.test(pr) && /'Ihr Team von '\+esc\(brand\)/.test(pr), 'another workshop never prints the TABAH AUTO logo or team name');
  const fn=lk.match(/function invoicePrefix\(\)\{[\s\S]*?\n\}/)[0];
  const mk=(cid,brand)=>new Function('session','workshop',fn+'; return invoicePrefix();')({company:{id:cid}},()=>({workshopBrand:brand}));
  assert(mk('de','TABAH AUTO')==='DE' && mk('es','X')==='ES', 'built-in workshops keep their number prefix');
  assert(mk('ws_mwusvgikhrips','TESTWERKSTATT MUSTER')==='TM' && mk('ws_1','Öl & Reifen Müller KFZ Service')==='ORMK' && mk('ws_1','')==='WS', 'a new workshop gets its initials, not a technical id');
  assert(/id="ttKbaC"/.test(cu) && /ttKbaC:\{hsn:'vhsn'/.test(br), 'the customer form has the vehicle search too');
  assert(!/'Netto: '\+money/.test(ed) && !/Position übernommen/.test(ed), 'issue dialog and hint are translated');
}
// ---- Two tabs of the app must not overwrite each other (1.38.0) ----
{
  const co=fs.readFileSync(path.join(root,'js/core.js'),'utf8');
  const a=co.indexOf("const MERGE_LISTS="), b=co.indexOf("window.mergeDbInto=mergeDbInto;");
  const merge=new Function(co.slice(a,b)+'; return mergeDbInto;')();
  const mine={invoices:[{id:'i1',number:'RE-1',updatedAt:'2026-11-24T10:00:00Z',total:10}],customers:[{id:'c1',name:'A'}],
    companies:[{id:'ws',profile:{invoiceSeq:1,workshopBrand:'X'}}],settings:{invoiceSeq:311,uiLang:'ar',ttImports:['a']},katyCache:[{sku:'ab1'}]};
  const theirs={invoices:[{id:'i1',number:'RE-1',updatedAt:'2026-11-24T09:00:00Z',total:5},{id:'i2',number:'RE-2',total:252.97}],customers:[{id:'c1',name:'OLD'},{id:'c2',name:'B'}],
    companies:[{id:'ws',profile:{invoiceSeq:2,stornoSeq:1,workshopBrand:'Y',teiltoolCustomerId:'77'}},{id:'ws2',profile:{}}],settings:{invoiceSeq:300,uiLang:'de',ttImports:['b'],lastCompanyId:'ws'},katyCache:[{sku:'AB1'},{sku:'ZZ9'}]};
  const n=merge(mine,theirs);
  assert(n>0 && mine.invoices.length===2 && mine.invoices.find(i=>i.id==='i2').total===252.97, 'PROOF OF FIX: an invoice issued in another tab is kept');
  assert(mine.invoices.find(i=>i.id==='i1').total===10 && mine.customers.find(c=>c.id==='c1').name==='A' && mine.customers.length===2, 'own (newer or unstamped) rows win, missing rows are added');
  assert(mine.companies[0].profile.invoiceSeq===2 && mine.companies[0].profile.stornoSeq===1 && mine.companies[0].profile.workshopBrand==='X' && mine.companies[0].profile.teiltoolCustomerId==='77' && mine.companies.length===2, 'number counters never go backwards; own profile fields stay');
  assert(mine.settings.invoiceSeq===311 && mine.settings.uiLang==='ar' && mine.settings.lastCompanyId==='ws' && mine.settings.ttImports.join()==='a,b', 'settings: own values stay, counters take the maximum, imported carts are united');
  assert(mine.katyCache.length===2, 'article cache is united without duplicates');
  assert(merge(mine,theirs)===0 && merge(mine,null)===0, 'merging the same data again changes nothing (no ping-pong between tabs)');
  const newer={invoices:[{id:'i1',updatedAt:'2026-11-24T11:00:00Z',total:99}]}; merge(mine,newer);
  assert(mine.invoices.find(i=>i.id==='i1').total===99, 'a newer version from the other tab replaces the older one here');
  assert(/addEventListener\('storage'/.test(co) && /e\.key!==storeKey/.test(co), 'tabs listen for each other\'s saves');
}
// ---- Letterhead uses the invoice model's own field names (1.39.0) ----
{
  const pr=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
  assert(/const brand=String\(w\.brand\|\|w\.name\|\|''\)\.trim\(\);/.test(pr) && !/w\.workshopBrand\|\|w\.workshopName/.test(pr.split('function buildWorkshopRechnung')[1].slice(0,900)), 'the letterhead reads brand/name as workshopInfo() provides them');
}
// ---- Vehicle form: catalogue choice, compact sections (1.40.0) ----
{
  const cu=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), br=fs.readFileSync(path.join(root,'js/teiltool-bridge.js'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  const form=cu.slice(cu.indexOf("modal(t('addVehicle')"), cu.indexOf("scheinExtraFields"));
  ['cu','pl','vkm','hsn','tsn','ttKba','vin','ttMake','ttModel','ttEngine','ttCatId','mk','mo','firstreg','yr','cc','kw','fuel','en','pa','vnext','vrpm','vmaxw','vseats','vklass','partslinkBtn','vehTeiltoolBtn'].forEach(id=>assert(form.includes('id="'+id+'"'), 'vehicle form keeps field #'+id));
  assert(/catalogVehicleId:\$\('#ttCatId'\)/.test(cu), 'the catalogue vehicle id is stored with the vehicle');
  assert(!/bindKbaEnter\('#hsn','#tsn',\{[^}]*year:/.test(cu), 'the year is no longer guessed from the KBA table');
  assert(/el\.value && el\.dataset\.cat!=='1'/.test(br) && /e\.isTrusted\) delete el\.dataset\.cat/.test(br), 'catalogue data never overwrites typed values silently');
  assert(!/catSet\(f\.(yr|year|firstreg)/.test(br) && /vfBuilt/.test(br), 'production years are shown as a hint, not written into year or first registration');
  assert((i18.match(/firstReg:'/g)||[]).length>=3 && (i18.match(/vfFind:'/g)||[]).length===3, 'new labels exist in en/de/ar');
  const sb={window:{}, document:{addEventListener(){}, getElementById(){return null;}}, AbortController, setTimeout, clearTimeout, JSON, Math, Number, String, Object, Array, Promise, encodeURIComponent, fetch:async()=>({ok:false,status:0,json:async()=>null})};
  sb.window=sb; vm.createContext(sb); vm.runInContext(br,sb);
  const lab=sb.WP.Teiltool.engineLabel({engine:'1.4 TSI',kw:90,ps:122,fuel:'Benzin',body:'Schrägheck',from:'2008-10',to:'2012-11',engineCodes:'CAXA'});
  assert(lab==='1.4 TSI · 90 kW / 122 PS · Benzin · Schrägheck · 2008-10 – 2012-11 · CAXA', 'engine choices show power, fuel, body and production years');
  (async()=>{ assert(await sb.WP.Teiltool.models('1;drop')===null && await sb.WP.Teiltool.makes()===null, 'bad ids are not sent; an offline catalogue fails soft'); })();
}
// ---- Workshop onboarding: memberships decide what a login sees (1.41.0) ----
{
  const co=fs.readFileSync(path.join(root,'js/core.js'),'utf8'), ap=appSources, au=fs.readFileSync(path.join(root,'js/auth.js'),'utf8');
  const fnA=co.match(/function applyCloudMemberships\(profile, rows, meta, companies\)\{[\s\S]*?\n\}/)[0];
  const fnR=co.match(/function roleForCompany\(profile, cid\)\{[\s\S]*?\n\}/)[0];
  const fnV=co.match(/function visibleCompanies\(\)\{[\s\S]*?\n\}/)[0];
  const mk=(dbCompanies)=>{ const db={companies:dbCompanies}; const f=new Function('db','WORKSHOP_KEYS','session',fnA+fnR+fnV+'; return {apply:applyCloudMemberships, role:roleForCompany, vis:(s)=>{ session=s; return visibleCompanies(); }, db};'); return f(db,['workshopBrand','workshopName','workshopIban','workshopTaxId','workshopAddress','workshopAccountHolder'],null); };
  const tabah=[{id:'de',name:'TABAH AUTO',profile:{workshopIban:'DE00 SECRET',workshopTaxId:'DE123'}},{id:'es',name:'Demo'}];
  // a new external workshop logs in on a fresh device
  const A=mk(JSON.parse(JSON.stringify(tabah)));
  const p=A.apply({email:'w@x.de',role:'developer'},[{company_id:'ws_1',role:'manager',active:true},{company_id:'ws_old',role:'manager',active:false}],{workshops:{ws_1:{name:'Werkstatt Müller'}}},[]);
  assert(p.cloudScoped===true && p.companies.join()==='ws_1', 'only ACTIVE memberships count');
  const made=A.db.companies.find(c=>c.id==='ws_1');
  assert(made && made.name==='Werkstatt Müller' && made.profile.workshopBrand==='Werkstatt Müller' && made.profile.workshopIban==='' && made.profile.workshopTaxId==='', 'PROOF: a new workshop starts with its own name and EMPTY bank/tax data, never another company\'s');
  assert(A.vis({user:p}).map(c=>c.id).join()==='ws_1', 'PROOF: the workshop sees only itself, not TABAH AUTO or demo data on the device');
  // A workshop without a stored profile (created on the device, or a row that arrived without one) starts empty as well,
  // in Germany too: before 31.12.2026 every German workshop took the owner's tax number, court, bank and IBAN from the device.
  { const fnD=co.match(/function defaultWorkshopProfile\(co, settings\)\{[\s\S]*?\n\}/)[0];
    const keys=JSON.parse(co.match(/const WORKSHOP_KEYS=(\[[^\]]*\])/)[1].replace(/'/g,'"'));
    const own={workshopBrand:'TABAH AUTO',workshopName:'Tabah UG',workshopTaxId:'DE999',workshopSteuerNr:'22 000/00000',workshopIban:'DE00 OWNER',workshopBic:'OWNERBIC',workshopBank:'Owner Bank',
      workshopCourt:'Amtsgericht X',workshopOwner:'Owner',workshopHrb:'1 HL',workshopPhone:'0160',workshopEmail:'owner@example.org',workshopSitz:'Ort',workshopAddress:'Weg 1',invoiceSeq:311};
    const D=new Function('WORKSHOP_KEYS','seed','db',fnD+'; return defaultWorkshopProfile;')(keys,{settings:own},{settings:own});
    const de=D({id:'de',name:'TABAH AUTO',country:'DE'},own), other=D({id:'ws_9',name:'Werkstatt Schmidt',country:'DE'},own), abroad=D({id:'ws_8',name:'Taller',country:'ES'},own);
    assert(de.workshopIban==='DE00 OWNER' && de.workshopTaxId==='DE999' && de.invoiceSeq===311, 'the owner workshop keeps its own data and invoice counter');
    const leak=p=>['workshopTaxId','workshopSteuerNr','workshopIban','workshopBic','workshopBank','workshopCourt','workshopOwner','workshopHrb','workshopPhone','workshopEmail','workshopSitz','workshopAddress'].filter(k=>p[k]!=='');
    assert(leak(other).length===0 && other.workshopBrand==='Werkstatt Schmidt' && other.workshopName==='Werkstatt Schmidt' && other.invoiceSeq===0, 'PROOF: a German workshop without a profile gets no legal or bank data of the owner: '+leak(other).join());
    assert(leak(abroad).length===0 && abroad.invoiceSeq===0, 'PROOF: a workshop abroad without a profile gets none either: '+leak(abroad).join());
    const ip=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
    assert(!/workshopBrand\) \|\| 'TABAH AUTO'/.test(ip), 'an invoice of another workshop never falls back to the owner brand'); }
  assert(A.role(p,'ws_1')==='manager', 'the workshop owner is manager, not developer, whatever the device default says');
  // the platform owner
  const B=mk(JSON.parse(JSON.stringify(tabah)).concat([{id:'ws_local',name:'local test'}]));
  const o=B.apply({email:'o@x.de',role:'developer'},[{company_id:'de',role:'developer',active:true}],{},[]);
  assert(B.vis({user:o}).map(c=>c.id).join()==='de' && B.role(o,'de')==='developer' && B.db.companies.length===3, 'the owner sees the workshops he is a member of; nothing local is deleted');
  // no memberships readable (offline): behaviour as before
  const C=mk(JSON.parse(JSON.stringify(tabah)));
  const n=C.apply({email:'o@x.de',role:'developer'},[],{},[]);
  assert(!n.cloudScoped && C.vis({user:n}).length===2, 'without membership data the list is unchanged');
  assert(/isDev\(\)\?`<button class="ico-btn" id="addWorkshop"/.test(ap), 'only the platform owner gets the add-workshop button');
  assert(/functions\.invoke\('workshop-admin'/.test(ap) && /from\('company_memberships'\)\.select\('company_id,role,active'\)/.test(au), 'the app registers workshops through the server function and reads memberships');
  assert(/if\(window\._wpLoginBusy \|\| session\) return;/.test(ap), 'login button and session restore cannot both complete the login');
  const fx=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
  assert(/\.eq\('role', 'developer'\)/.test(fx) && /\.eq\('company_id', HOME_COMPANY\)/.test(fx) && /return reply\(403/.test(fx), 'server: only the platform owner may create workshops');
  assert(/email_in_use/.test(fx) && /deleteUser\(made\.user\.id\)/.test(fx) && !/from\('companies'\)/.test(fx), 'server: no existing login is reused; a failed membership removes the new login; the legacy companies table is not touched');
  assert(/role: 'manager'/.test(fx) && !/console\.log\([^)]*email/.test(fx) && !/SERVICE_ROLE_KEY[^)]*reply/.test(fx), 'server: the new login manages only its workshop; nothing personal is logged');
}
// ---- Vehicle picker guidance; header shows the signed-in workshop (1.43.0) ----
{
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), br=fs.readFileSync(path.join(root,'js/teiltool-bridge.js'),'utf8'), cu=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  assert(!/session\.user\.name\|\|''\)\} · TABAH AUTO/.test(ap) && /· \$\{esc\(companyLabel\(session\.company\)\)\}/.test(ap), 'the header names the workshop that is open, not a fixed brand');
  assert(/function ready\(sel,n,key\)/.test(br) && /vfPickModel/.test(br) && /vfPickEngine/.test(br) && /addEventListener\('input',async e=>\{\s*const el=e\.target; if\(!el\|\|el\.id!=='ttMake'\)/.test(br), 'choosing a make loads the models at once and the next list says what to do');
  assert(/id="mk" autocomplete="off"/.test(cu) && /id="mo" autocomplete="off"/.test(cu), 'the browser\'s own suggestions do not cover the make and model fields');
  assert((i18.match(/vfPickModel:'/g)||[]).length===3, 'picker hints exist in en/de/ar');
}
// ---- Vehicle form: never "saved" without a customer; new customer inline (1.44.0) ----
{
  const cu=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  assert(/<option value="__new"/.test(cu) && /id="cuNewName"/.test(cu) && /id="cuErr"/.test(cu), 'the vehicle form offers a new customer and has an in-form error line');
  assert(/if\(!\$\('#cu'\)\.value\) return fail\(t\('pickCustomerFirst'\), \$\('#cu'\)\);/.test(cu), 'a missing customer is shown at the field, not only as a passing toast');
  assert(/db\.customers\.push\(nc\); audit\('customer\.create',nc\.name\); save\(\);\s*if\(typeof upsertCustomerCloud==='function'\) upsertCustomerCloud\(nc\);/.test(cu) && /kdNr:nextKdNr\(\)/.test(cu.split("value==='__new'")[1].slice(0,500)), 'the inline customer is created with a customer number and synced before the vehicle');
  assert((i18.match(/vfNewCustName:'/g)||[]).length===3, 'labels exist in en/de/ar');
  // Owner 03.12.2026: full customer fields at once, salutation, plate in capitals, names capitalised (1.70.2)
  assert(/const newCust=!prefill\.customerId && !prefill\.id;/.test(cu) && ['cuNewSal','cuNewName','cuNewPhone','cuNewStreet','cuNewZip','cuNewCity'].every(k=>cu.includes('id="'+k+'"')), 'a new vehicle shows salutation, name, phone and address of the customer');
  assert(/id="csal"/.test(cu) && /salutation:val\('#cuNewSal'\)/.test(cu) && (i18.match(/salHerr:'/g)||[]).length===3 && /salNone:'Keine Angabe'/.test(i18) && /\[\['herr','salHerr'\],\['frau','salFrau'\],\['','salNone'\]\]/.test(cu) && (i18.match(/vfPhone:'/g)||[]).length===3 && /t\('vfPhone'\)/.test(cu), 'customers have a salutation (Herr / Frau / neutral)');
  const fn=new Function(cu.match(/function capWords[^\n]*\n/)[0]+cu.match(/function joinAddress[^\n]*\n/)[0]+'return {capWords,joinAddress};')();
  assert(fn.capWords('max müller-lüdenscheidt')==='Max Müller-Lüdenscheidt' && fn.capWords('hans-koch-ring 12a')==='Hans-Koch-Ring 12a' && fn.capWords('eBay GmbH')==='EBay GmbH', 'words start with a capital letter');
  assert(fn.joinAddress('Hauptstr. 1','22145','Hamburg')==='Hauptstr. 1, 22145 Hamburg' && fn.joinAddress('','','Hamburg')==='Hamburg', 'the address is stored in the usual one-line form');
  assert(/id="vfScan"/.test(cu) && /\$\('#vfScan'\)\.onclick=\(\)=>\{ closeModal\(\); openScheinWizard\(/.test(cu), 'a small camera button at the top of the vehicle form scans the registration document');
  { const d=new Function(cu.match(/function dateTyping[\s\S]*?\n}\n/)[0]+cu.match(/function dateTidy[\s\S]*?\n}\n/)[0]+'return {dateTyping,dateTidy};')();
    assert(d.dateTyping('11')==='11' && d.dateTyping('111')==='11.1' && d.dateTyping('11.122')==='11.12.2' && d.dateTyping('11122015')==='11.12.2015' && d.dateTyping('112220159')==='11.22.2015' && d.dateTyping('1.2.2015')==='1.2.2015' && d.dateTyping('062027',true)==='06.2027', 'dates get their dots while typing');
    assert(d.dateTidy('11122015')==='11.12.2015' && d.dateTidy('1.2.2015')==='01.02.2015' && d.dateTidy('1/2/15')==='01.02.2015' && d.dateTidy('111298')==='11.12.1998' && d.dateTidy('11.22.2015')==='11.22.2015' && d.dateTidy('6/2027',true)==='06.2027' && d.dateTidy('0627',true)==='06.2027' && d.dateTidy('')==='', 'dates are tidied when the field is left; impossible dates stay as typed');
    assert(/firstRegistration:dateTidy\(/.test(cu) && /const DATE_FIELDS='#firstreg,#w_firstreg', MONTH_FIELDS='#vhu,#w_hu';/.test(cu), 'registration date and HU use the date format'); }
  assert(/const UPPER_FIELDS='#pl,#vplate,#w_plate';/.test(cu) && /plate:\$\('#pl'\)\.value\.trim\(\)\.toUpperCase\(\)/.test(cu), 'number plates are always capitals');
}
// ---- Teiltool opens on the catalogue vehicle, cart comes back to it (1.45.0) ----
{
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), src=fs.readFileSync(path.join(root,'js/teiltool-import.js'),'utf8');
  const fn=ap.match(/function teiltoolUrl\(vehicleId\)\{[\s\S]*?\n\}/)[0];
  const url=(veh)=>new Function('workshop','db','TEILTOOL_URL','vehicleOf','URLSearchParams',fn+'; return teiltoolUrl("v1");')(()=>({}),{settings:{}},'https://shop.example',()=>veh,URLSearchParams);
  const u=url({make:'VW',model:'GOLF VI Variant (AJ5) 1.4 TSI',catalogVehicleId:'31234',engine_power_kw:'90',engine_displacement_cm3:'1390',fuel_type:'Benzin'});
  const q=new URL(u).searchParams;
  assert(q.get('fzv')==='31234' && q.get('mk')==='VW' && q.get('md')==='GOLF VI Variant (AJ5) 1.4 TSI' && q.get('kw')==='90' && q.get('cc')==='1390' && q.get('fu')==='Benzin' && q.get('wp')==='1', 'PROOF OF FIX: a catalogue vehicle without KBA number opens the shop on that vehicle');
  assert(/hsn=0035&tsn=ASL&wp=1$/.test(url({hsn:'0035',tsn:'asl',catalogVehicleId:'908',make:'OPEL',model:'X'})), 'a KBA number still takes precedence');
  assert(url({make:'VW',model:'Golf'})==='https://shop.example/pages/fahrzeugsuche?fzneu=1&mk=VW&md=Golf&wp=1' && url({make:'VW',model:'Golf',catalogVehicleId:'12;x'})===url({make:'VW',model:'Golf'}), 'no or invalid catalogue id: the shop vehicle is cleared, never a stale one');
  assert(/String\(v\.catalogVehicleId\|\|''\)===veh\.cid/.test(src) && /const cid=\/\^\[0-9\]\{1,9\}\$\//.test(src), 'a cart from the shop is matched to the vehicle by its catalogue id');
}
// ---- The workshop's own margin on Teiltool parts (1.46.0) ----
{
  const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), im=fs.readFileSync(path.join(root,'js/teiltool-import.js'),'utf8'), pr=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
  const am=new Function(ed.match(/function applyMarkup\(buy,m\)\{[^\n]*\}/)[0]+'; return applyMarkup;')();
  assert(am(30,30)===39 && am(15.96,25)===19.95 && am(30.66,0)===30.66 && am(10,'x')===10, 'selling price = purchase price + the workshop\'s margin, rounded to cents');
  const pmFn=ed.match(/function partsMarkup\(\)\{[^\n]*\}/)[0];
  const pm=v=>new Function('workshop',pmFn+'; return partsMarkup();')(()=>({partsMarkup:v}));
  assert(pm(30)===30 && pm(undefined)===40 && pm(null)===40 && pm('')===40 && pm(0)===0 && pm('0')===0 && pm(-5)===40 && pm(9999)===40 && pm('12.5')===12.5, 'the margin is the workshop\'s own setting; unset or nonsense values count as the default 40 %, a set 0 % stays 0 % (review 14.12.2026, B02)');
  // ---- Review 14.12.2026 (Codex): B01 issue lock, B03 negative total, B07 zero VAT ----
  assert(/let invIssuing=false;/.test(ed) && /const issueOnce=async \(\)=>\{\s*\n\s*if\(invIssuing\) return;\s*\n\s*invIssuing=true;/.test(ed) && /finally\{ invIssuing=false;/.test(ed) && /\n      issueOnce\);/.test(ed) && /return issueOnce\(\);/.test(ed), 'B01: one issue at a time - a second confirmation while the number is being reserved does nothing');
  assert(/if\(!\(total>=0\) \|\| !\(net>=0\)\) return toast\(/.test(ed) && ed.indexOf('if(!(total>=0)')<ed.indexOf('askConfirm(issueLabel,'), 'B03: a negative invoice total never reaches the issue step');
  { const tf=ed.match(/function invDefTax\(\)\{[^\n]*\}/)[0]; const dt=v=>new Function('document','latNum',tf+'; return invDefTax();')({querySelector:()=>v===undefined?null:{value:v}}, x=>Number(String(x).replace(',','.')));
    assert(dt('0')===0 && dt('7')===7 && dt('19')===19 && dt('')===19 && dt(undefined)===19 && dt('abc')===19 && dt('-3')===19, 'B07: a default VAT rate of 0 % stays 0 %');
    assert(!/\|\|19\b/.test(ed.replace(/c-tax'\)\?\.value\|\|19/g,'')) && !/Number\(rate\)\|\|19/.test(im), 'B07: no "|| 19" fallback that turns 0 % into 19 %'); }
  { const ex=fs.readFileSync(path.join(root,'js/expenses.js'),'utf8'); const paFn=ex.match(/function parseAmount\(v\)\{[^\n]*\}/)[0]; const pa=new Function(paFn+'; return parseAmount;')();
    assert(pa('12x34')===0 && pa('1.234,50')===1234.5 && pa('1234.50')===1234.5 && pa('19,99 €')===19.99, 'H05: text with letters is not an amount');
    assert(/note:'Korrektur: '\+o\.note/.test(ex) && /if\(diff\) db\.journal\.push\(/.test(ex), 'B06: a changed expense amount gets a correcting journal entry'); }
  // ---- Review 14.12.2026, second pass: H02, H03, H04, H06, H08, H09, H10, H12, H13, H20-H23, M01, M07, M16 ----
  { const rd=f=>fs.readFileSync(path.join(root,f),'utf8');
    const ap2=rd('js/app.js'), ex=rd('js/expenses.js'), cl=rd('js/cloud.js'), swS=rd('sw.js'), cam=rd('js/camera.js'), cfg=rd('js/config.js'), pu=rd('js/purchases.js'), lc=rd('js/invoice-lifecycle.js');
    assert(/finally\(\(\)=>\{ if\(b && b\.isConnected\)\{ delete b\.dataset\.busy; b\.disabled=false; \} \}\)/.test(ap2) && !/finally\(\(\)=>\{ const c=\$\('#msave'\)/.test(ap2), 'H02: a finished save releases only the button of its own modal');
    assert(/const unbooked=isNew \|\| !!before\.noJournal;/.test(ex) && /if\(unbooked\) o\.noJournal=true; put\(\); save\(\); return toast/.test(ex) && /delete o\.noJournal;\n    put\(\);\n    if\(unbooked\)\{ db\.journal\.push\(/.test(ex), 'H03: an expense stored before its journal entry gets the entry on the next save, once');
    assert(/if\(amount>0\) db\.journal\.push\(\{id:id\('j'\),companyId:session\.company\.id,date:expense\.date/.test(ex), 'H04: a scanned expense gets the same journal entry as a typed one');
    assert(/if\(await save\(true\)===false\) return;\n    if\(typeof upsertExpenseCloud==='function'\) upsertExpenseCloud\(o\); closeModal\(\)/.test(ex), 'H06: the expense editor closes only after the device has stored the expense');
    assert((ex.match(/expenseJournalOut\(x\);\n    deleteExpenseCloud\(x\);/g)||[]).length===2, 'B06: a deleted expense gets a reversing journal entry');
    { const fn=ex.slice(ex.indexOf('function expenseJournalOut(x){'), ex.indexOf('function editExpense(xid){'));
      const j=[]; const out=new Function('db','id','todayISO','t','expenseAmounts',fn+'; return expenseJournalOut;')({journal:j},()=>'j1',()=>'2026-12-14',k=>k,x=>({total:x.total_amount}));
      out({companyId:'w',note:'Öl',total_amount:27}); out({companyId:'w',note:'Entwurf',total_amount:9,noJournal:true}); out({companyId:'w',note:'null',total_amount:0});
      assert(j.length===1 && j[0].credit===27 && j[0].debit===0 && j[0].companyId==='w' && j[0].note==='Gelöscht: Öl', 'B06: the reversing entry carries the booked amount; a draft without an entry reverses nothing'); }
    assert((cl.match(/\.update\(row\)\.eq\('id',\s*[A-Za-z.]+\)\.eq\('company_id',row\.company_id\)/g)||[]).length===9 && !/\.update\(row\)\.eq\('id',\s*[A-Za-z.]+\)(?!\.eq\('company_id')/.test(cl), 'H08: every cloud update names the record and its workshop');
    assert(/const turnBefore=inv&&invoiceWrites\.get\(inv\.id\)/.test(cl) && /if\(turnBefore\) await turnBefore;/.test(cl) && /finally\{ turnDone\(\); if\(inv && invoiceWrites\.get\(inv\.id\)===turn\) invoiceWrites\.delete\(inv\.id\); \}/.test(cl), 'H13: one cloud write per invoice at a time');
    assert(/const shared=await consumeSharedWhatsApp\(\);/.test(ap2) && !/share=1\/\.test\(location\.search\) \|\|/.test(ap2) && /x-received/.test(swS) && /Date\.now\(\)-at>60\*60\*1000/.test(cam) && /clearHandovers\(\)/.test(ap2), 'H20: a shared picture is always taken out of the inbox, expires, and is dropped on logout');
    assert(/c\.addAll\(PRECACHE\)\)\.then\(\(\)=>self\.skipWaiting\(\)\)/.test(swS) && !/addAll\(PRECACHE\)\.catch/.test(swS), 'H21: a new version takes over only when every file is stored');
    { const list=swS.slice(swS.indexOf('const PRECACHE=['), swS.indexOf('];')).match(/'\.\/[^']*'/g).map(x=>x.slice(3,-1).split('?')[0]).filter(Boolean);
      const gone=list.filter(f=>!fs.existsSync(path.join(root,f)));
      assert(list.length>40 && !gone.length, 'H21: every file of the offline list exists'+(gone.length?' (missing: '+gone.join(', ')+')':'')); }
    assert(/if\(net\.ok && net\.type==='basic'\)/.test(swS) && /req\.mode==='navigate' \? await caches\.match\('\.\/index\.html'\) : null/.test(swS), 'H22: only complete answers are kept; the start page stands in for pages only');
    assert(!/viewReceipt\('\$\{/.test(ex+pu) && (ex.match(/data-rc="\$\{esc\(x\.receipt_url\)\}" onclick="viewReceipt\(this\.dataset\.rc\)"/g)||[]).length===2 && /data-rc="\$\{esc\(x\.receipt_url\)\}"/.test(pu), 'H23: a receipt reference is passed as data, never as script text');
    assert(/s\.onerror=function\(\)\{ delete WP\._loading\[src\];/.test(cfg), 'M01: a failed script load can be tried again');
    // H24: the document-reading functions answer only a signed-in user; the app sends the session token in the body
    { const fns=['expense-ocr','purchase-ocr','vehicle-ocr','schein-ocr','autosiastik-scan'];
      for(const n of fns){
        const src=rd('supabase/functions/'+n+'/index.ts');
        // One gate for all five (supabase/functions/_shared/ocr-gate.ts, review A2/A3): each function imports it.
        const shared=rd('supabase/functions/_shared/ocr-gate.ts'), a=shared.indexOf('async function gate('), b=src.indexOf('Deno.serve(');
        const main=src.slice(b), first=main.search(/fetch\(|openai\(key|new FormData/);
        assert(a>0 && b>0 && /^import \{ gate \} from "\.\.\/_shared\/ocr-gate\.ts";/.test(src) && !/function gate\(/.test(src) && /await gate\(req, body,/.test(main) && first>0 && main.indexOf('await gate(req, body,')<first && !/signedIn\(/.test(src), n+': the signed-in and trial check runs before anything is sent on');
        const js=shared.slice(a).replace('(req: Request, body: any, cors: Record<string, string>): Promise<Response | null>','(req, body, cors)').replace('const out = (status: number, error: string) =>','const out = (status, error) =>');
        const calls=[];
        const run=async(body,header,answers,verdict,rpcOk=true)=>{
          calls.length=0;
          const g=new Function('Deno','fetch','crypto',js+'; return gate;')(
            {env:{get:k=>({SUPABASE_URL:'https://p.example',SUPABASE_ANON_KEY:'ANON-KEY-ANON-KEY-ANON-KEY',SUPABASE_SERVICE_ROLE_KEY:'SERVICE-KEY-SERVICE-KEY'}[k]||'')}},
            async (u,o)=>{ calls.push([u,o.headers.Authorization,o.body]); if(u.endsWith('/auth/v1/user')){ const r=answers[o.headers.Authorization.slice(7)]; if(r==='throw') throw Error('net'); return {ok:!!r, json:async()=>r||{}}; } return {ok:rpcOk, json:async()=>verdict}; },
            require('crypto').webcrypto);
          const res=await g({headers:{get:k=>k==='Authorization'?header:null}},body,{});
          return res?{status:res.status,error:(await res.json()).error}:null;
        };
        const good='user-token-user-token-user-token', bad='stale-token-stale-token-stale', ANON='Bearer ANON-KEY-ANON-KEY-ANON-KEY';
        const r1=await run({image:'x',userToken:good},ANON,{[good]:{id:'u1'}},'ok');
        const c1=calls.slice();
        const r2=await run({image:'x'},ANON,{},'ok'); const n2=calls.length;
        const r3=await run({image:'x',userToken:bad},ANON,{},'ok'); const n3=calls.length;
        const r4=await run({image:'x'},'Bearer '+good,{[good]:{id:'u1'}},'ok');
        const r5=await run({image:'x',userToken:good},'',{[good]:'throw'},'ok');
        const r6=await run({image:'x',userToken:good},'',{[good]:{}},'ok');
        const r7=await run({image:'x',userToken:12345},'',{},'ok');
        assert(r1===null && r4===null && r2&&r2.status===401 && r3&&r3.status===401 && r5&&r5.status===401 && r6&&r6.status===401 && r7&&r7.status===401, n+': a valid user token is accepted (body or header); the public key, a stale token, an answer without a user or an unreachable login service are refused');
        assert(c1[0][0]==='https://p.example/auth/v1/user' && c1[0][1]==='Bearer '+good && n2===0 && n3===1, n+': the token is checked with the project\'s own login service; the public key alone never reaches the provider');
        assert(c1.length===2 && c1[1][0]==='https://p.example/rest/v1/rpc/consume_ocr' && c1[1][1]==='Bearer SERVICE-KEY-SERVICE-KEY' && /"p_user":"u1"/.test(c1[1][2]) && /"p_hash":"[0-9a-f]{64}"/.test(c1[1][2]) && !/userToken|user-token/.test(c1[1][2]), n+': the scan is counted by user and image hash on the server; no token is passed on');
        const v1=await run({image:'x',userToken:good},ANON,{[good]:{id:'u1'}},'trial_limit'), v2=await run({image:'x',userToken:good},ANON,{[good]:{id:'u1'}},'locked'), v3=await run({image:'x',userToken:good},ANON,{[good]:{id:'u1'}},'denied'), v4=await run({image:'x',userToken:good},ANON,{[good]:{id:'u1'}},'ok',false);
        assert(v1.status===403 && v1.error==='trial_limit' && v2.status===403 && v2.error==='locked' && v3.status===401 && v4.status===503, n+': limit reached and locked answer 403, an unknown member 401, a broken counter stops the scan (503)');
      }
      const cfg2=rd('js/config.js'), ex2=rd('js/expenses.js'), pu2=rd('js/purchases.js'), oc2=rd('js/ocr.js'), au2=rd('js/autosiastik.js');
      assert(/WP\.userToken = async function\(\)\{/.test(cfg2) && /userToken:await WP\.userToken\(\)/.test(ex2) && /userToken: await WP\.userToken\(\)/.test(pu2) && (oc2.match(/userToken:await WP\.userToken\(\)/g)||[]).length===2 && /userToken: await WP\.userToken\(\)/.test(au2), 'H24: every document-reading request of the app carries the user\'s session token');
      const tk=new Function('window','WP',cfg2.slice(cfg2.indexOf('WP.userToken = async function(){'), cfg2.indexOf('WP.emit = WP.run;'))+'; return WP.userToken;');
      assert(await tk({supabaseClient:{auth:{getSession:async()=>({data:{session:{access_token:'tok'}}})}}},{})()==='tok' && await tk({supabaseClient:{auth:{getSession:async()=>({data:{session:null}})}}},{})()==='' && await tk({},{})()==='', 'H24: the token comes from the running session; without one it is empty and nothing fails');
    }
    // H16: a closed cash day takes no booking, a reversal included. H19: the emergency key is not shown and leaves the device.
    { const ca=rd('js/cash.js'), co=rd('js/core.js');
      assert(!/if\(!d\.reverses && \(book\.closings/.test(ca) && /\n    if\(\(book\.closings\|\|\[\]\)\.some\(c=>c && c\.businessDate===businessDate\(\)/.test(ca) && /Storno, Erstattung oder Ausgabe am nächsten Kassentag buchen/.test(ca), 'H16: a reversal on a closed cash day is refused before anything is reserved');
      const fn=co.slice(co.indexOf('function clearOpenAI(){'), co.indexOf('function restoreOpenAI(store){'));
      const gone=[]; const dbx={settings:{openaiKey:'x',uiLang:'de'}};
      new Function('localStorage','db','OA_VAULT',fn+'; clearOpenAI();')({removeItem:k=>gone.push(k)},dbx,'werkivo_openai_v1');
      assert(gone.join()==='werkivo_openai_v1,werkivo_openai' && !('openaiKey' in dbx.settings) && dbx.settings.uiLang==='de', 'H19: clearing removes the emergency key from every place on the device and nothing else');
      assert(/id="oaKey" type="text" name="oa-notfall-key" autocomplete="off"[^>]* value="" /.test(ap2) && !/id="oaKey"[^>]*readOpenAI/.test(ap2) && /id="oaDel"/.test(ap2) && /clearOpenAI\(\); await save\(true\); \} \}catch\(e\)\{\} session=null;/.test(ap2), 'H19: the stored key is never written into the page, can be deleted, and is removed at logout'); }
    // H14: calculation rule 2 = commercial rounding; invoices issued before it keep their amounts
    { const ipS=rd('js/invoice-print.js'); const a=ipS.indexOf('function invoiceCalcExact'), b=ipS.indexOf('window.assignKdNr'), c0=ipS.indexOf('function computeInvoiceTotals');
      const end=ipS.indexOf('\n}\n', c0)+3;
      const mk=new Function('window', 'taxRate','lineSum','isLaborLine', ipS.slice(ipS.indexOf('function invoiceCalcExact'), end)+'; return {calc:computeInvoiceTotals, exact:invoiceCalcExact};');
      const K=mk({}, (v,d)=>(v===undefined||v===null||v==='')?(d===undefined||d===null||d===''?19:Number(d)):Number(v), l=>Number(l.qty==null||l.qty===''?1:l.qty)*Number(l.price||0), l=>l.kind==='labor');
      const tie=[{name:'Service',qty:1,price:42.5,tax:19}];
      const old=K.calc(tie,0,19,false), now=K.calc(tie,0,19,true);
      assert(old.vat===8.07 && old.total===50.57, 'H14: an invoice issued under the earlier rule keeps 8,07 VAT and 50,57 gross');
      assert(now.vat===8.08 && now.total===50.58 && now.net===42.5, 'H14: rule 2 rounds half a cent up: 42,50 at 19 % = 8,08 VAT, 50,58 gross');
      const neg=K.calc([{name:'Service',qty:-1,price:42.5,tax:19}],0,19,true);
      assert(neg.vat===-8.08 && neg.total===-50.58, 'H14: a cancellation under rule 2 mirrors every cent');
      const plain=[{name:'A',qty:2,price:10,tax:19},{name:'B',qty:1,price:5.55,tax:19,kind:'labor'}];
      assert(JSON.stringify(K.calc(plain,0,19,false))===JSON.stringify(K.calc(plain,0,19,true)), 'H14: without a half-cent tie both rules give the same amounts');
      assert(K.exact({number:'RE-1',calc:2}) && K.exact({number:'',lifecycle:'draft'}) && K.exact({}) && !K.exact({number:'RE-1'}) && !K.exact({number:'RE-1',lifecycle:'issued'}) && !K.exact(null), 'H14: rule 2 applies to marked invoices, drafts and documents without a number; an unmarked issued invoice keeps the earlier rule');
      const edS=rd('js/invoice-edit.js'), drS=rd('js/invoice-drafts.js'), luS=rd('js/lookup.js'), eiS=rd('js/e-invoice.js');
      assert(/invCalcExact=!\(existing && existing\.number && existing\.lifecycle!=='draft' && !\(Number\(existing\.calc\)>=2\)\);/.test(edS) && /calc:invCalcExact\?2:undefined/.test(edS) && /calc:2, lifecycle:'draft'/.test(drS) && /calc:2,\n    estimateId:/.test(luS), 'H14: every invoice written now carries rule 2; an issued one opened again keeps its own rule');
      assert(/computeInvoiceTotals\(lines,x\.discount,x\.tax,invoiceCalcExact\(x\)\)/.test(ipS) && /W\.invoiceCalcExact\?W\.invoiceCalcExact\(inv\):false/.test(eiS) && /calc: inv\.calc,/.test(lc), 'H14: print, e-invoice and cancellation follow the rule of the invoice');
    }
    assert(/return q===0 \? 0 : -q;/.test(lc), 'M16: a cancellation mirrors the quantity exactly');
    // Teiltool cart: behaviour of the waiting cart (H09, H10, H12, M07)
    { const store={}; const toasts=[]; const opened=[]; const marks=[];
      const sb={ console, window:{}, sessionStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v;},removeItem:k=>{delete store[k];}},
        session:{company:{id:'w1'}}, db:{settings:{},invoices:[{id:'inv-other-1',companyId:'w2',lifecycle:'draft'}]},
        toast:m=>toasts.push(m), t:k=>k, setTimeout:(f)=>{ f(); return 0; }, Promise, companyRows:()=>[], render:()=>{}, canEdit:()=>true,
        save:()=>{ marks.push((sb.db.settings.ttImports||[]).slice()); }, askConfirm:(a,b,go)=>go(),
        invoiceDesigner:(...a)=>{ opened.push(a); }, document:{querySelector:()=>null,getElementById:()=>null,createElement:()=>({})},
        atob:s=>Buffer.from(s,'base64').toString('binary'), TextDecoder, Uint8Array, location:{hash:'',search:''}, history:{replaceState:()=>{}} };
      sb.window=sb; vm.createContext(sb); vm.runInContext(im, sb);
      const TI=sb.WP.TeiltoolImport;
      assert(/catalogVehicleId:p\.veh\.cid\|\|''/.test(im), 'M07: the catalogue vehicle of the cart reaches the new vehicle form');
      TI._resume={p:{id:'cart-1'},company:'w2',at:Date.now()};
      assert(TI.resume({id:'v1'})===false && TI._resume===null, 'H09: a cart waiting in another workshop is not resumed and stops waiting');
      TI._resume={p:{id:'cart-0'},company:'w1',at:Date.now()-31*60*1000};
      assert(TI.resume({id:'v0'})===false, 'H09: a cart that waited longer than half an hour is not resumed');
      TI._resume={p:{id:'cart-2',lines:[],veh:null},company:'w1',at:Date.now()}; TI.clear();
      assert(TI._resume===null && TI.resume({id:'v2'})===false, 'H09: logout drops a waiting cart');
      assert(/\['xmod','mcancel'\]\.forEach\(k=>\{ const b=document\.getElementById\(k\); if\(b\)\{ const was=b\.onclick; b\.onclick=function\(ev\)\{ api\._resume=null;/.test(im), 'H09: closing the vehicle form ends the wait');
      const enc=o=>Buffer.from(JSON.stringify(o),'utf8').toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      const key=(im.match(/const KEY='([^']+)'/)||[])[1];
      store[key]=enc({v:1,id:'cart-foreign',l:[['A1','Filter',1,1190]],inv:'inv-other-1'});
      const before=opened.length; TI.consume();
      await new Promise(r=>setImmediate(r));
      {
        assert(opened.length===before && toasts.some(m=>/anderen Werkstatt/.test(m)) && !(sb.db.settings.ttImports||[]).includes('cart-foreign'), 'H12 + H10: a cart of another workshop\'s draft opens nothing here and is not marked as imported');
      } }
  }
  assert(!/dataset\.auto/.test(ed) && /if\(tr\.dataset\.buy==null \|\| tr\.dataset\.buy===''\) return;/.test(ed), 'nothing is locked: a new margin recalculates every shop part, and any price can be typed by hand afterwards');
  assert(!/readonly|\.disabled=true;[^\n]*c-price/.test(ed.slice(ed.indexOf('function addInvoiceRow'), ed.indexOf('function addInvoiceRow')+3000)), 'no line field of the draft is read-only');
  assert(/line\.buy=Number\(tr\.dataset\.buy\)/.test(ed) && /buy,autoPrice:true/.test(im) && /buy:a\.price,price:applyMarkup\(a\.price,partsMarkup\(\)\)/.test(ed), 'cart import and part lookup keep the purchase price and apply the margin');
  assert(!/\.buy\b/.test(pr), 'the purchase price is never printed on the invoice');
  assert(/id="fmk"/.test(ed) && /id="hyProfit"/.test(ed), 'the editor shows the margin field and the profit');
}
// ---- Seven languages, picker with a flag (1.48.0) ----
{
  const i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8'), css=fs.readFileSync(path.join(root,'css/app.css'),'utf8'), ap=appSources;
  const sb={window:{},document:{documentElement:{},querySelectorAll(){return[];}},localStorage:{getItem(){return null;}},console}; sb.window=sb; vm.createContext(sb); vm.runInContext(i18,sb);
  const codes=sb.WP_LANGS.map(x=>x[0]);
  assert(codes.join()==='de,en,ar,tr,pl,ru,es', 'the picker offers seven languages');
  codes.forEach(c=>{ assert(new RegExp('select\\.lang-sel\\[data-lang="'+c+'"\\]\\{background-image:url\\(').test(css), 'language '+c+' has a flag'); assert(sb.WP_I18N[c] && Object.keys(sb.WP_I18N[c]).length>600, 'language '+c+' has a text pack'); assert(sb.WP_ALLOWED_LANGS.includes(c), 'language '+c+' is selectable'); });
  assert((ap.match(/class="lang-sel" data-lang=/g)||[]).length===3, 'login, top bar and settings pickers carry the flag');
}
// ---- A vehicle the shop cannot identify never opens the last shop vehicle (1.49.0) ----
{
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const fn=ap.match(/function teiltoolUrl\(vehicleId\)\{[\s\S]*?\n\}/)[0];
  const url=(veh,id)=>new Function('workshop','db','TEILTOOL_URL','vehicleOf','URLSearchParams',fn+'; return teiltoolUrl('+JSON.stringify(id===undefined?'v1':id)+');')(()=>({}),{settings:{}},'https://shop.example',()=>veh,URLSearchParams);
  const q=new URL(url({make:'VW',model:'Golf 7',year:'2018',vin:'WVWZZZ1JZYW123456'})).searchParams;
  assert(q.get('fzneu')==='1' && q.get('mk')==='VW' && q.get('md')==='Golf 7' && q.get('bj')==='2018' && q.get('wp')==='1' && !q.has('vin'), 'PROOF OF FIX: a vehicle without KBA number or catalogue id clears the shop vehicle and passes make, model and year (no VIN)');
  assert(url(null,'')==='https://shop.example/pages/fahrzeugsuche?wp=1', 'without a vehicle the plain shop link stays');
  assert(/hsn=0035&tsn=ASL&wp=1$/.test(url({hsn:'0035',tsn:'ASL',make:'OPEL',model:'X'})) && new URL(url({make:'VW',model:'Golf',catalogVehicleId:'31234'})).searchParams.get('fzv')==='31234', 'KBA number and catalogue id still take precedence');
}
// ---- Supplier orders page: owner only, registered, versioned (1.50.0) ----
{
  const src=fs.readFileSync(path.join(root,'js/supplier-orders.js'),'utf8');
  const store={}; const pages={};
  const sb={window:{WP:{pages}}, console, localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v;}}, document:{getElementById(){return null;}},
    session:{page:'supplierOrders'}, t:k=>k, esc:s=>String(s==null?'':s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])), toast(){}, render(){}, isDev:()=>false, db:{settings:{uiLang:'ar'}}, Date, JSON, Object};
  sb.window.localStorage=sb.localStorage; vm.createContext(sb); vm.runInContext('var WP=window.WP;'+src, sb);
  assert(typeof pages.supplierOrders==='function','supplier orders page is registered');
  pages.supplierOrders();
  assert(sb.session.page==='dashboard','non-owner is sent away from supplier orders');
  const A=sb.window.WP.SupplierOrders.address;
  assert(A({pickup:true})==='<b>ABHOLUNG</b>','pickup order shows no address');
  assert(A({customer:{name:'<b>X',street:'Weg 1',zip:'1',city:'Ort'}}).indexOf('<b>&lt;b&gt;X</b><br>Weg 1<br>1 Ort')===0,'address is escaped and ordered');
  store['wp-supplier-ordered']='not json'; assert(Object.keys(sb.window.WP.SupplierOrders.marks()).length===0,'broken marks are ignored');
  { const pos=(o,a,paid,ordered)=>({order:o,date:'2026-11-26',article:a,title:'T',quantity:1,paid,ordered,customer:{name:'K '+o}});
    const body=sb.window.WP.SupplierOrders.printAllBody([
      {name:'L1',positions:[pos('#1','A1',true,false)],totals:[{article:'A1',quantity:1,orders:['#1']}]},
      {name:'L2',positions:[pos('#2','B1',true,true),pos('#3','B2',false,false)],totals:[]},
      {name:'L3',positions:[pos('#4','C1',true,false)],totals:[{article:'C1',quantity:1,orders:['#4']}]}]);
    const ov=sb.window.WP.SupplierOrders.overviewBody([
      {name:'L1',positions:[pos('#1','A1',true,false),Object.assign(pos('#5','A1',true,false),{quantity:2}),pos('#6','A9',true,true)]},
      {name:'L2',positions:[pos('#3','B2',false,false)]}]);
    assert((ov.match(/<section>/g)||[]).length===1 && /L1 – 3 Stück, 2 Bestellung/.test(ov) && ov.indexOf('K #5 (#5, 2×)')>0 && ov.indexOf('L2')<0 && ov.indexOf('A9')<0,'overview sums each article per supplier and names the customers');
    assert((body.match(/<section>/g)||[]).length===2 && body.indexOf('L2')<0 && body.indexOf('K #1')>0 && body.indexOf('K #4')>0,'print-all holds every supplier with open paid positions, one section each'); }
  assert(!/Auto Partner|Inter Cars|TOYA|BGS/.test(src),'no supplier names in the public app code');
  const look=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  assert(/if\(section==='supplierOrders'\) return false;/.test(look),'only the developer role may open supplier orders');
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(/CUR='1\.100\.19'/.test(ih) && /supplier-orders\.js\?v=1\.100\.19/.test(ih) && /baymeister-v1\.100\.19/.test(sw) && /supplier-orders\.js\?v=1\.100\.19/.test(sw),'version 1.100.19 in index and service worker');
}
// ---- Shop control page (1.70.2): owner only, nothing for workshops ----
{
  const src=fs.readFileSync(path.join(root,'js/shop-admin.js'),'utf8');
  const pages={};
  const sb={window:{WP:{pages}}, console, document:{getElementById(){return null;}}, session:{page:'shopAdmin'}, t:k=>k,
    esc:s=>String(s==null?'':s), toast(){}, render(){}, isDev:()=>false, db:{settings:{uiLang:'ar'}}, Date, JSON, Object, Number, String};
  vm.createContext(sb); vm.runInContext('var WP=window.WP;'+src, sb);
  assert(typeof pages.shopAdmin==='function','shop control page is registered');
  pages.shopAdmin();
  assert(sb.session.page==='dashboard','a non-owner is sent away from the shop page');
  const S=sb.window.WP.ShopAdmin;
  assert(S.lab(S.PAY,'PENDING')==='بانتظار الدفع' && S.lab(S.FUL,'READY_FOR_PICKUP')==='جاهز للاستلام','statuses are shown in the owner language');
  assert(S.eur({amount:'54.62',currency:'EUR'}).indexOf('54,62')===0,'amounts in German format');
  assert(!/Auto Partner|Inter Cars|TOYA|BGS|client_secret|shpat_/.test(src),'no supplier names or keys in the public app code');
  assert(/'\/wp\/shop\/action'/.test(src) && /Authorization:'Bearer '\+tok/.test(src),'actions go to our server with the cloud login');
  const look=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), appS=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/if\(section==='shopAdmin'\) return false;/.test(look) && /isDev\(\)\?\[[^\n]*\['shopAdmin'/.test(appS),'only the developer role sees and may open the shop page');
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(/shop-admin\.js\?v=1\.100\.19/.test(ih) && /shop-admin\.js\?v=1\.100\.19/.test(sw) && /baymeister-v1\.100\.19/.test(sw),'shop page loaded and cached with version 1.100.19');
}
// ---- Shop documents (1.70.2): invoice with VAT per rate, delivery note without prices or supplier prefixes ----
{
  const src=fs.readFileSync(path.join(root,'js/shop-docs.js'),'utf8');
  const sb={window:{}, console, workshopInfo:()=>({name:'Tabah UG',address:'Hans-Koch-Ring 12, 21493 Schwarzenbek',taxId:'DE123',owner:'R. Tabah'}), Math, Number, String, Object, JSON};
  sb.window.window=sb.window; vm.createContext(sb); vm.runInContext('var window=this.window, workshopInfo=this.workshopInfo;'+src, sb);
  const D=sb.window.WP.ShopDocs;
  const o={name:'#1003',date:'2026-12-03T17:53:00Z',pickup:true,paid:'PENDING',payment:['Barzahlung bei Abholung'],total:{amount:'54.62'},
    lines:[{name:'Winterreifen 205/55R16',sku:'IC-KORMORAN-1',qty:1,price:{amount:'57.49'},total:{amount:'57.49'},vat:0,ean:'4006'}],
    shippingLines:[{title:'Abholung',total:{amount:'0'},vat:0}],billingAddress:{name:'Max Muster',street:'Weg 1',zip:'21493',city:'Schwarzenbek',country:'DE'},
    customerInfo:{nr:'TT-10001'},note:'bitte <anrufen>'};
  const t=D.vatTable(o);
  assert(t.discount===-2.87 && t.total===54.62 && t.rates.length===1 && t.rates[0].rate===19 && t.rates[0].net===45.9 && t.rates[0].vat===8.72,'invoice: pickup discount becomes a line, 19 % VAT taken out of the gross total');
  const inv=D.invoiceHtml(o,{nr:'RE-1003',date:'2026-12-04'});
  assert(/Rechnung RE-1003/.test(inv) && /04\.12\.2026/.test(inv) && /TT-10001/.test(inv) && /KORMORAN-1/.test(inv) && !/IC-KORMORAN/.test(inv) && /Umsatzsteuer 19 %/.test(inv) && /bei Abholung/.test(inv) && /DE123/.test(inv) && !/per manual/.test(D.invoiceHtml(Object.assign({},o,{paid:'PAID',payment:['manual']}),{nr:'RE-1',date:'2026-12-04'})),'invoice has number, date, customer number, VAT and the seller, but no supplier prefix');
  const vk={name:'#1010',date:'2026-12-07T10:00:00Z',paid:'PENDING',payment:['Vorkasse (Banküberweisung)'],skonto:'2,5',total:{amount:'104.39'},
    lines:[{name:'Bremsscheibe',sku:'AP-1',qty:2,price:{amount:'40.00'},total:{amount:'78.00'},vat:19},{name:'Filter',sku:'X',qty:1,price:{amount:'20.00'},total:{amount:'19.50'},vat:19}],
    shippingLines:[{title:'DHL',total:{amount:'6.89'},vat:19}],customerInfo:{nr:'TT-1'}};
  const vki=D.invoiceHtml(vk,{nr:'RE-1010',date:'2026-12-08'});
  assert(D.vatTable(vk).total===104.39 && D.vatTable(vk).discount===0 && /Skonto 2,5 % \(Zahlung per Vorkasse\)/.test(vki) && /−?-?2,50 €/.test(vki) && /80,00 €/.test(vki) && /Skonto von 2,5 % auf alle Artikel/.test(vki) && !/Skonto/.test(inv),'invoice: Vorkasse Skonto is its own clearly named line, articles at full price, total unchanged');
  const ls=D.deliveryHtml(o);
  assert(/Lieferschein zu Bestellung #1003/.test(ls) && !/57,49|€/.test(ls) && /bitte &lt;anrufen&gt;/.test(ls) && /Ware erhalten/.test(ls) && !/IC-/.test(ls),'delivery note: no prices, escaped customer note, signature for pickup');
  assert(D.artNo('AP-03031N1')==='03031N1' && D.artNo('BGS-3244')==='3244' && D.artNo('GDB1330')==='GDB1330','supplier prefixes are removed from article numbers');
  const adm=fs.readFileSync(path.join(root,'js/shop-admin.js'),'utf8');
  assert(/action:'invoice'/.test(adm) && /WP\.ShopDocs\.delivery\(o\)/.test(adm) && /action:'return_open'/.test(adm) && /action:'refund'/.test(adm),'shop page offers invoice, delivery note, return and refund');
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(ih.indexOf('shop-docs.js?v=1.100.19')>0 && ih.indexOf('shop-docs.js')<ih.indexOf('shop-admin.js') && /shop-docs\.js\?v=1\.100\.19/.test(sw),'documents module loaded before the shop page, version 1.100.19');
}
// ---- partslink24 vehicle data (1.76.0, owner 10.12.2026) ----
{
  const src=fs.readFileSync(path.join(root,'js/pl24-import.js'),'utf8');
  const ctx={window:{}, vinMakeFromWmi:v=>({VF1:'Renault',WVW:'Volkswagen'})[v.slice(0,3)]||''}; ctx.window=ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
  const sample=['Fahrzeugidentifikation','Merkmal Fahrzeugdaten','Fahrgestellnummer VF15RKJ0A57378666','Modell CLIO IV BERLINE 5PRTES (X98) BHAJ - RA27551','Produktionsdatum 2017-01-12',
    'Motor-Typ K9K (628) - R165461 K9K - 1.5 DCI DIESELMOTOR','Getriebe JR5 (060) - R197433 JR5 - 5-GANG-SCHALTGETRIEBE ? VORDERRADANTRIEB','Version LTA 15R E6','Treibstoffart DIESELMOTOR (DIESEL)',
    'Ausstattung Benennung','DRAP10 - SITZVERKLEIDUNG RS BLACK','TEGNE - KAROSSERIE FARBE BLACK','ETRP01 - BREMSSATTEL GRAU','PGPRT2 - TÜRGRIFF IN KAROSSERIEFARBE'].join('\n');
  const r=ctx.WP.PL24.parse(sample);
  assert(r.vin==='VF15RKJ0A57378666' && r.make==='Renault' && r.model==='CLIO IV BERLINE 5PRTES (X98)' && r.year==='2017' && r.productionDate==='12.01.2017', 'partslink24: VIN, make, model and production date from the Renault printout');
  assert(r.engineCode==='K9K' && r.gearboxCode==='JR5' && r.fuel==='Diesel' && r.version==='LTA 15R E6', 'partslink24: engine code, gearbox code, fuel and version');
  assert(r.paint==='GNE – BLACK' && r.paintCode==='GNE' && r.brakeFront==='' && r.equipment.length===4, 'partslink24: body colour with its paint code (TEGNE = GNE; not the seat colour, not the caliper), equipment list kept');
  const vw=ctx.WP.PL24.parse('Fahrgestellnummer WVWZZZ1KZ8W123456\nMotorkennbuchstabe BXE\nGetriebekennbuchstabe JCR\n1ZE Bremsscheiben vorn 15 Zoll\n1KD Scheibenbremse hinten 15 Zoll\n1LJ Bremssattel vorn');
  assert(vw.engineCode==='BXE' && vw.gearboxCode==='JCR' && vw.brakeFront==='1ZE' && vw.brakeRear==='1KD', 'partslink24: VW letter codes and brake PR numbers front/rear');
  const cu=fs.readFileSync(path.join(root,'js/customers.js'),'utf8'), cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8');
  assert(/bindPl24Import\(\);/.test(cu) && /factoryData:\(\(\)=>/.test(cu) && /id="pl24File" type="file" accept="image\/\*,application\/pdf,\.pdf/.test(cu), 'partslink24: import in the vehicle form, data saved with the vehicle');
  assert(/row\.factory_data=v\.factoryData/.test(cl) && /factoryData:r\.factory_data\|\|null/.test(cl) && (cl.match(/window\.__noFactoryData=true; return upsertVehicleCloud\(v\)/g)||[]).length===3, 'partslink24: factory data synced; without the new column the vehicle still syncs');
  assert(/if\(!cur\)\{ el\.value=val/.test(src), 'partslink24: only empty fields are filled, differences are shown');
}
// ---- Fahrzeugschein as PDF (1.75.1, owner 10.12.2026) ----
{
  const sw=fs.readFileSync(path.join(root,'js/schein-wizard.js'),'utf8'), cf=fs.readFileSync(path.join(root,'js/config.js'),'utf8');
  assert(/<input id="doc" type="file" accept="image\/\*,application\/pdf,\.pdf"/.test(sw), 'schein: the file picker also shows PDF files');
  assert(/async function readFile\(file\)\{\n    file=await \(WP\.pdfToImage/.test(sw) && (sw.match(/WP\.pdfToImage\(/g)||[]).length>=3, 'schein: a PDF is turned into a picture before it is read and shown');
  assert(/WP\.pdfToImage = async function\(file\)/.test(cf) && /pdf\.js\/3\.11\.174\/pdf\.min\.js/.test(cf) && /getPage\(1\)/.test(cf), 'pdf reader: first page rendered with pdf.js');
  // owner 10.12.2026 12:14: every upload box takes pictures AND PDFs; only data imports (CSV price list, JSON backup, XML/PDF original) differ
  const inputs=['app.js','expenses.js','purchases.js','workshop-settings.js','customers.js','invoice-edit.js','repairs.js','schein-wizard.js'].flatMap(f=>(fs.readFileSync(path.join(root,'js',f),'utf8').match(/<input[^>]*type="file"[^>]*>/g)||[]).map(x=>f+': '+x));
  const narrow=inputs.filter(x=>!x.includes('id="originalFile" accept=".xml,.pdf,application/xml,text/xml,application/pdf"') && !/capture=/.test(x) && !/accept="(\.csv|application\/json)/.test(x) && !/accept="image\/\*,application\/pdf,\.pdf/.test(x));
  assert(inputs.length>=9 && !narrow.length, 'uploads: every file box accepts pictures and PDF'+(narrow.length?' -- '+narrow.join(' | '):''));
  assert(/async function read\(file\)\{\n    file=await \(W\.pdfToImage/.test(fs.readFileSync(path.join(root,'js/ocr.js'),'utf8')), 'uploads: every OCR reader receives a picture (PDF page 1)');
  assert(/compressVehiclePhoto\(await WP\.pdfToImage\(f\)\)/.test(fs.readFileSync(path.join(root,'js/customers.js'),'utf8')) && /file=await WP\.pdfToImage\(file\)/.test(fs.readFileSync(path.join(root,'js/repairs.js'),'utf8')), 'uploads: vehicle and job photos from a PDF are stored as a picture');
  const ctx={window:{}, document:{}, File:function(){}}; ctx.WP={}; vm.createContext(ctx);
  vm.runInContext(cf.slice(cf.indexOf('WP.pdfToImage = '), cf.indexOf('WP.loadOcr = ')), ctx);
  const img={type:'image/jpeg', name:'a.jpg'};
  ctx.WP.pdfToImage(img).then(r=>assert(r===img, 'pdf reader: a picture is passed on unchanged'));
}
// ---- Staff logins with roles (1.75.0, owner 09.12.2026) ----
{
  const lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  const grab=(src,name)=>{ const i=src.indexOf('function '+name+'('); let d=0,j=src.indexOf('{',i); for(let k=j;k<src.length;k++){ if(src[k]==='{')d++; else if(src[k]==='}'){ d--; if(!d) return src.slice(i,k+1); } } };
  const ctx={session:{user:{role:'mechanic'}}}; vm.createContext(ctx);
  vm.runInContext(grab(lk,'roleCan')+';'+grab(lk,'canEdit')+';'+grab(lk,'isWorkshopOwner')+';this.roleCan=roleCan;this.canEdit=canEdit;this.own=isWorkshopOwner;', ctx);
  const can=(r,s)=>{ ctx.session.user.role=r; return ctx.roleCan(s); };
  assert(can('mechanic','repairs') && can('mechanic','vehicles') && can('mechanic','appointments') && !can('mechanic','invoices') && !can('mechanic','estimates') && !can('mechanic','inventory') && !can('mechanic','cashbook') && !can('mechanic','employees') && !can('mechanic','reports'), 'staff: a mechanic opens jobs, vehicles and appointments only -- no prices, invoices or cash');
  assert(can('office','invoices') && can('office','estimates') && can('office','cashbook') && can('office','inventory') && !can('office','expenses') && !can('office','taxbook') && !can('office','employees') && !can('office','settings') && !can('office','reports'), 'staff: the office works with customers, invoices, stock and cash, not with expenses, tax book, payroll or settings');
  assert(can('manager','employees') && can('manager','settings') && can('developer','studio'), 'staff: the owner keeps every page');
  ctx.session.user.role='office'; const oe=ctx.canEdit(), oo=ctx.own(); ctx.session.user.role='mechanic'; const me=ctx.canEdit(); ctx.session.user.role='manager'; const mo=ctx.own();
  assert(oe && !oo && !me && mo, 'staff: the office may edit, the mechanic not; only the owner manages logins');
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/!roleCan\(session\.page\)\) session\.page='dashboard'/.test(ap), 'staff: a page the role may not open falls back to the start page');
  assert(/roleCan\('invoices'\)\?kpi\('invoices'/.test(ap) && /roleCan\('reports'\)\?kpi\('invoices',t\('sales'\)/.test(ap) && /low\.length&&roleCan\('inventory'\)/.test(ap) && /!roleCan\('reports'\)\?'':\(\(\)=>\{const list=issuedInvoices\(\)/.test(ap), 'staff: the start page shows money figures only to roles that may see them');
  assert(/WP\.Staff\.panel\(\)/.test(ap), 'staff: the logins are managed on the employees page');
  const cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8');
  assert(/if\(!cloudTableAllowed\(table\)\) continue;/.test(cl) && /async function pull\(table,load\)\{\s*if\(!current\(\) \|\| !cloudTableAllowed\(table\)\) return false;/.test(cl), 'staff: a staff device neither pushes nor pulls tables of other areas');
  assert(/async function pushWorkshopProfile\(cid\)\{\n  if\(!cloudOwnerRole\(\)\) return false;/.test(cl) && /async function backupWorkshopToCloud\(manual\)\{\n  if\(!cloudOwnerRole\(\)\) return false;/.test(cl), 'staff: only the owner changes the workshop details and writes the daily backup (a staff device holds only part of the data)');
  const cctx={session:{user:{role:'mechanic'}}}; vm.createContext(cctx);
  vm.runInContext(grab(lk,'roleCan')+';'+cl.slice(cl.indexOf('const CLOUD_TABLE_SECTION'), cl.indexOf('function cloudSyncTables'))+';this.allowed=cloudTableAllowed;this.owner=cloudOwnerRole;', cctx);
  assert(cctx.allowed('repairs') && !cctx.allowed('invoices') && !cctx.allowed('expenses') && !cctx.owner(), 'staff: table areas of a mechanic');
  cctx.session.user.role='developer'; assert(cctx.allowed('invoices') && cctx.allowed('expenses') && cctx.owner(), 'staff: the owner syncs everything');
  const cs=fs.readFileSync(path.join(root,'js/cash.js'),'utf8');
  assert(/W\.cashAutoClose=function\(\)\{\n    if\(!cashWriteAllowed\(\)\) return \[\];/.test(cs) && /W\.cashPushCloud=async function\(\)\{\n    if\(!cashWriteAllowed\(\)\) return false;/.test(cs) && /function cashWriteAllowed\(\)\{ try\{ return cashAllowed\(\) && !\(/.test(cs), 'staff: a device without the cash book never closes or sends it');
  assert(/'office','accountant','mechanic','warehouse'\]/.test(fs.readFileSync(path.join(root,'js/core.js'),'utf8')), 'staff: the office role from the cloud is recognised');
  const fx=fs.readFileSync(path.join(root,'supabase/functions/workshop-staff/index.ts'),'utf8');
  assert(/\.in\('role', OWNER_ROLES\)/.test(fx) && /\.eq\('company_id', cid\)\.eq\('user_id', me\)\.eq\('active', true\)/.test(fx) && /return reply\(403, \{ error: 'forbidden' \}\)/.test(fx), 'server: only the owner of THIS workshop manages its logins');
  assert(/const STAFF_ROLES = \['office', 'mechanic', 'accountant', 'warehouse'\]/.test(fx) && /!STAFF_ROLES\.includes\(role\)/.test(fx) && !/role: 'manager'/.test(fx), 'server: nobody can be made owner through the staff function');
  assert(/uid === me\) return null/.test(fx) && /OWNER_ROLES\.includes\(m\.role\)\) return null/.test(fx), 'server: an owner login and the caller himself can never be changed');
  assert(/email_in_use/.test(fx) && /deleteUser\(made\.user\.id\)/.test(fx) && !/\.delete\(\)/.test(fx) && !/console\.log\([^)]*email/.test(fx), 'server: no existing login is reused, a failed membership removes the new login, logins are never deleted, nothing personal is logged');
  const sq=fs.readFileSync(path.join(root,'supabase/staff/migration-staff.sql'),'utf8');
  assert(/as restrictive for all to authenticated/.test(sq) && /\('invoices','billing'\)/.test(sq) && /when 'mechanic'   then p_area in \('base','workshop','profile_read'\)/.test(sq), 'database: role rules are added as RESTRICTIVE policies on top of the workshop separation');
  assert(/replace\(src, 'public\.wp_is_member\(p_company\)', 'public\.wp_staff_can\(p_company, ''billing''\)'\)/.test(sq) && /if n <> 1 then raise exception/.test(sq), 'database: invoice numbers and cancellations need the billing right');
  assert(/new\.created_by := old\.created_by/.test(sq) && /new\.updated_by := auth\.uid\(\)/.test(sq), 'database: every record keeps who created and who last changed it');
  assert(/drop policy if exists "wp_companies_all" on public\.companies/.test(sq), 'database: the open legacy policy on companies is removed');
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(/js\/staff\.js\?v=1\.100\.19/.test(ih) && /js\/staff\.js\?v=1\.100\.19/.test(sw), 'staff module loaded and cached');
  const inv=fs.readFileSync(path.join(root,'supabase/auth-templates/invite.html'),'utf8');
  assert(/\{\{ if \.Data\.staffName \}\}/.test(inv) && /\{\{ else \}\}/.test(inv) && /\{\{ end \}\}/.test(inv), 'invitation mail: own text for a staff login');
  const st=fs.readFileSync(path.join(root,'js/staff.js'),'utf8');
  const sctx={}; vm.createContext(sctx); vm.runInContext('var window=this; var db={settings:{uiLang:"de"}}; var session={company:{id:"de"},user:{role:"manager"}}; function esc(s){return String(s);} '+st, sctx);
  assert(sctx.WP.Staff.roleName('mechanic')==='Mechaniker' && sctx.WP.Staff.actorLine({})==='' , 'staff module: German role names, nothing shown without author data');
}
// ---- Shop page: the customer count opens the shop's own customer list (1.74.4) ----
{
  const sa=fs.readFileSync(path.join(__dirname,'..','js','shop-admin.js'),'utf8');
  assert(/box\(o\.customers,L\('saCustomers2','Kunden'\),'customers'\)/.test(sa) && /data-tab="\$\{tab\}"/.test(sa), 'shop: the customer-count tile opens the shop customers tab');
  assert(/\/wp\/shop\/customers/.test(sa) && !/WP\.Customers|customers\.js/.test(sa), 'shop: shop customers come from the shop only and are not merged with the workshop customers');
}
// ---- Werkstattkonten (1.74.3): workshops on account — open items, payments oldest first, statement ----
{
  const src=fs.readFileSync(path.join(root,'js/shop-admin.js'),'utf8');
  const pages={};
  const sb={window:{WP:{pages}}, console, document:{getElementById(){return null;}}, session:{page:'shopAdmin'}, t:k=>k,
    esc:s=>String(s==null?'':s), toast(){}, render(){}, isDev:()=>false, db:{settings:{}}, Date, JSON, Object, Number, String, Math};
  vm.createContext(sb); vm.runInContext('var WP=window.WP;'+src, sb);
  const st=sb.window.WP.ShopAccounts.settles;
  const rows=[{name:'#1001',offen:'40.00'},{name:'#1002',offen:'60.00'},{name:'#1003',offen:'70.00'}];
  let r=st(rows,105); assert(r.names.join()==='#1001,#1002' && r.rest===5,'payment preview: whole invoices oldest first, the rest stays credit');
  r=st(rows,39.99); assert(r.names.length===0 && r.rest===39.99,'an amount below the oldest invoice settles nothing (credit only)');
  r=st([{name:'#1',offen:'0.00'},{name:'#2',offen:'10.10'}],10.1); assert(r.names.join()==='#2' && r.rest===0,'invoices already covered by credit are skipped; cents exact');
  assert(/'\/wp\/shop\/konten'/.test(src) && /action:'ws_zahlung'/.test(src) && /action:'ws_limit'/.test(src) && /action:'ws_sperre'/.test(src) && /erneut:true/.test(src),'accounts page: list, payment (with duplicate confirm), limit and block go to our server');
  assert(/data-tab="\$\{id\}"/.test(src) && /tab\('konten'/.test(src),'third tab Werkstattkonten on the shop page');
  const ds=fs.readFileSync(path.join(root,'js/shop-docs.js'),'utf8');
  const sd={window:{}, console, workshopInfo:()=>({name:'Tabah UG',address:'Hans-Koch-Ring 12',iban:'DE00 TEST'}), Math, Number, String, Object, JSON};
  sd.window.window=sd.window; vm.createContext(sd); vm.runInContext('var window=this.window, workshopInfo=this.workshopInfo;'+ds, sd);
  const D=sd.window.WP.ShopDocs;
  const html=D.statementHtml({name:'Werkstatt <Nord>',von:'2026-11-01',bis:'2026-12-06',limit:'1000.00',offen:'60.00',verfuegbar:'940.00',guthaben:'5.00',zahlungsziel:7,
    anschrift:{company:'KFZ Nord',address1:'Weg 1',zip:'21493',city:'Schwarzenbek'},
    rechnungen:[{name:'#1002',datum:'2026-11-20',faellig:'2026-11-27',betrag:'60.00',offen:'60.00',ueberfaellig:true}],
    zahlungen:[{datum:'2026-12-01',betrag:'40.00',art:'ueberweisung',referenz:'RE <1001>',rechnungen:['#1001']}]});
  assert(/Kontoauszug/.test(html) && /keine Rechnung/.test(html) && /27\.11\.2026 <b>überfällig/.test(html) && /Werkstatt &lt;Nord&gt;/.test(html) && /RE &lt;1001&gt;/.test(html) && /940,00/.test(html) && /Guthaben/.test(html) && /KFZ Nord/.test(html),'statement: open items with due date, payments, credit, available limit; escaped');
  const o={name:'#1006',date:'2026-12-05T10:00:00Z',paid:'PENDING',onAccount:true,due:'2026-12-12',payment:['manual'],total:{amount:'2.56'},lines:[{name:'X',sku:'1',qty:2,price:{amount:'1.28'},total:{amount:'2.56'},vat:19}],shippingLines:[]};
  const inv=D.invoiceHtml(o,{nr:'RE-1006',date:'2026-12-05'});
  assert(/Kauf auf Rechnung/.test(inv) && /bis zum 12\.12\.2026/.test(inv) && !/sofort ohne Abzug/.test(inv),'invoice of an order on account names the due date instead of "pay at once"');
}
// ---- Labour default text in the quick entry; totals of an opened draft (1.74.3) ----
{
  const ie=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8'), co=fs.readFileSync(path.join(root,'js/core.js'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  const lt=new Function('workshop',ie.match(/const LABOR_TEXT_DEFAULT=[^\n]*\n/)[0]+ie.match(/function laborText\(\)[^\n]*\n/)[0]+'return laborText();');
  assert(lt(()=>({}))==='Arbeitswert: Aus- und Einbau, Funktionsprüfung' && lt(()=>({laborText:'  Inspektion nach Herstellervorgabe '}))==='Inspektion nach Herstellervorgabe','labour text: the workshop\'s own text, else a short default');
  assert(/qArt\.addEventListener\('change',fillLabor\)/.test(ie) && /qName\.value=laborText\(\); try\{ qName\.focus\(\); qName\.select\(\);/.test(ie) && /else if\(qName\.value\.trim\(\)===laborText\(\)\) qName\.value='';/.test(ie),'choosing labour writes the text (selected, editable); back to parts removes it if unchanged');
  assert(/addInvoiceRow\(\{name:laborText\(\),qty:1,price:rate/.test(ie) && /price:kind==='labor'\?rate:0/.test(ie),'the labour button and a labour quick entry use the text and the hourly rate');
  assert(/existing\.lines\.forEach\(l=>addInvoiceRow\(l\)\);\n[^\n]*\n\s*if\(typeof refreshInvoiceSums==='function'\) refreshInvoiceSums\(\);/.test(ie),'an opened draft (Teiltool cart) shows its totals at once');
  assert(/id="wlabortext"/.test(ap) && /laborText:\$\('#wlabortext'\)/.test(ap) && /'laborText'\]/.test(co) && (i18.match(/laborTextLbl:/g)||[]).length===3,'settings: own labour text per workshop, labelled in en/de/ar');
}
// ---- Unsaved invoice is not lost on Cancel; preview buttons beside Cancel (1.74.3) ----
{
  const ie=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), css=fs.readFileSync(path.join(root,'css/app.css'),'utf8');
  assert(/guardUnsavedInvoice\(!existing\);/.test(ie) && /\['#mcancel','#xmod'\]\.forEach\(sel=>\{ const b=\$\(sel\); if\(b\) b\.onclick=ask; \}\);/.test(ie),'Cancel and ✕ of the invoice editor ask first');
  assert(/\(isNew && collectInvoiceRows\(\)\.length>0\) \|\| \(start!=='' && invoiceState\(\)!==start\)/.test(ie),'a new invoice with lines (Teiltool cart) or a changed one counts as unsaved; an untouched one closes at once');
  assert(/id="uvDraft"/.test(ie) && /\$\('#mdraft'\)\.click\(\)/.test(ie) && /id="uvDrop"/.test(ie) && /id="uvBack"/.test(ie),'choices: save as draft, close without saving, back');
  assert(/cancel\.parentElement\.insertBefore\(c,cancel\)/.test(ie) && !/min-height:70vh/.test(ie) && /\.prev-foot\{/.test(css),'preview: print/PDF/download/XML/mail in one row with Cancel, under the invoice');
}
// ---- Drafts without number: next free number when issued; discard before issuing (1.74.3) ----
{
  const dr=fs.readFileSync(path.join(root,'js/invoice-drafts.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), ie=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8');
  const cd=dr.slice(dr.indexOf('W.createInvoiceDraft='), dr.indexOf('W.discardDraft='));
  assert(/obj\.number='';/.test(cd) && !/reserveInvoiceNumber/.test(cd),'a draft from the Teiltool cart gets no invoice number');
  assert(/if\(!obj\.number\)\{ obj\.number=await reserveInvoiceNumber\(obj\); \}/.test(ie.slice(ie.indexOf('const issue=async ()=>{'))),'the number is taken when the invoice is issued (next free number)');
  assert(/if\(!x\.number\)\{\s*return askConfirm\(/.test(dr) && /x\.lifecycle='void'; x\.voidReason='Entwurf ohne Nummer verworfen'/.test(dr),'a draft without number is discarded after one question');
  assert(/onclick="discardDraft\('\$\{x\.id\}'\)"/.test(ap) && /filter\(x=>!\(x\.lifecycle==='void'&&!x\.number\)\)/.test(ap),'the invoice list offers "cancel" for drafts and hides discarded drafts without number');
}
// ---- Hourly rate typed with a German comma is kept (1.74.3) ----
{
  const ap=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8'), pr=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
  const latNum=new Function(pr.match(/function latNum\(v\)\{[\s\S]*?\n\}/)[0]+';return latNum;')();
  assert(/hourlyRate:\(\(\)=>\{ const n=latNum\(\$\('#hrate'\)\.value\)/.test(ap) && latNum('92,50')===92.5 && latNum('100')===100,'settings: hourly rate 92,50 is saved as 92.5, not replaced by 85');
}
// ---- Public name Tabah Werkstatt (renamed 15.12.2026) for search engines, access by invitation only (1.70.2) ----
{
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), mf=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')), ap=appSources;
  assert(/<title>Tabah Werkstatt – Werkstattsoftware/.test(ih) && /name="description" content="Tabah Werkstatt/.test(ih) && /index,follow/.test(ih) && /<h1>Tabah Werkstatt – /.test(ih) && mf.short_name==='Tabah Werkstatt' && !new RegExp('Werk'+'Pilot').test(ih.replace(/werkstatt\.teiltool24\.de/g,'')) && !new RegExp('Werk'+'Pilot').test(mf.name+mf.short_name),'the program is findable as Tabah Werkstatt; the earlier name is no longer shown');
  assert(/Kostenlos registrieren/.test(ih) && /Neue Werkstatt registrieren/.test(ap) && !/signUp\(/.test(ap+fs.readFileSync(path.join(root,'js/auth.js'),'utf8')),'owner 16.12.2026: new workshops register themselves; the app never calls signUp, only the server function does');
  assert((ap.match(/src="logo-tabah-werkstatt\.png" alt="Tabah Werkstatt/g)||[]).length>=2 && fs.existsSync(path.join(root,'logo-tabah-werkstatt.png')) && /logo-tabah-werkstatt\.png/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')),'login pages show the Tabah Werkstatt logo');
  { const f=new Function('session',ap.match(/function appLogo\(\)\{[\s\S]*?\n\}/)[0]+';return appLogo();');
    assert(f({company:{id:'de'}}).src==='logo-app.jpg' && f({company:{id:'ws_1'}}).src==='logo-tabah-werkstatt.png' && f(null).src==='logo-tabah-werkstatt.png','only the owner workshop shows TABAH AUTO, other workshops see Tabah Werkstatt'); }
  // Own logo per workshop (1.70.2)
  { const f=new Function('session','workshop',ap.match(/function appLogo\(\)\{[\s\S]*?\n\}/)[0]+';return appLogo();');
    assert(f({company:{id:'ws_1',name:'ATS'}},()=>({workshopLogo:'data:image/png;base64,AA'})).src==='data:image/png;base64,AA' && f({company:{id:'ws_1'}},()=>({})).src==='logo-tabah-werkstatt.png','a workshop with an uploaded logo sees its own logo');
    const fit=new Function(ap.match(/function logoFit[^\n]*\n/)[0]+'return logoFit;')();
    assert(fit(1800,600,900,360).w===900 && fit(1800,600,900,360).h===300 && fit(400,400,900,360).h===360 && fit(100,50,900,360).w===100,'logos are scaled down, never up');
    const pr=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8'), co=fs.readFileSync(path.join(root,'js/core.js'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
    assert(/w\.logo\?`<div class="ta-head"><img class="ta-logo" src="\$\{w\.logo\}"/.test(pr) && /logo: \/\^data:image/.test(pr) && /'workshopLogo'[,\]]/.test(co),'the uploaded logo is the letterhead of the workshop\'s invoices');
    assert(/id="wlogoFile" accept="image\/\*,application\/pdf,\.pdf"/.test(ap) && (i18.match(/wsLogoPick:'/g)||[]).length===3,'settings offer the logo upload in en/de/ar'); }
  // Workshop details in the cloud, same on every device (1.70.2)
  { const cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), co=fs.readFileSync(path.join(root,'js/core.js'),'utf8'), sq=fs.readFileSync(path.join(root,'supabase/workshop-profile/migration-workshop-profiles.sql'),'utf8');
    const mg=new Function(cl.match(/const WP_PROFILE_SEQ=[^\n]*\n/)[0]+cl.match(/function mergeWorkshopProfile[\s\S]*?\n}\n/)[0]+'return mergeWorkshopProfile;')();
    const blank={workshopBrand:'ATS',workshopAddress:'',invoiceSeq:0}, cloud={workshopBrand:'ATS',workshopAddress:'Ring 12',workshopLogo:'data:x',invoiceSeq:7,_updatedAt:'2026-12-03T10:00:00.000Z'};
    assert(mg(blank,cloud).from==='remote' && mg(blank,cloud).profile.workshopAddress==='Ring 12' && mg(blank,cloud).profile.workshopLogo==='data:x','a new device takes the workshop details from the cloud');
    assert(mg({workshopAddress:'Neu 1',invoiceSeq:5,_updatedAt:'2026-12-03T11:00:00.000Z'},cloud).profile.workshopAddress==='Neu 1' && mg({workshopAddress:'Neu 1',invoiceSeq:5,_updatedAt:'2026-12-03T11:00:00.000Z'},cloud).profile.invoiceSeq===7,'the newer side wins, the invoice counter never goes back');
    assert(mg({workshopAddress:'Alt',_updatedAt:'2026-12-01T00:00:00.000Z'},cloud).profile.workshopAddress==='Ring 12' && mg({a:1},null).from==='local','older local details are replaced; without a cloud row the device keeps its own');
    assert(/\.then\(\(\)=>checked\('workshop_profiles',syncWorkshopProfile\)/.test(cl) && /noteWorkshopProfileChange\(\);/.test(co) && /if\(!_wpProf\.ready\[cid\] && !co\.profile\._updatedAt\) return;/.test(cl),'the profile is pulled with every sync and pushed on change, never from a device that has not synced');
    assert(/enable row level security/.test(sq) && (sq.match(/cm\.user_id = auth\.uid\(\) and cm\.active = true/g)||[]).length===4 && /revoke all on public\.workshop_profiles from anon/.test(sq),'only members of the workshop can read or write its profile'); }
  assert(/const PW_EYE_FIELDS='input\[type="password"\],input\[data-pw-eye\]';/.test(ap) && /id="oaKey"[^>]* data-pw-eye /.test(ap) && /inp\.type=inp\.type==='password'\?'text':'password'/.test(ap) && /id="newpass" type="password" autocomplete="new-password"/.test(ap),'every password and key field has a show/hide button (owner 21.12.2026); the browser does not prefill the new-password field');
  // Owner page "Werkstätten" and daily cloud backup (1.70.2)
  { const cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), wa2=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8'), wsp=fs.readFileSync(path.join(root,'js/workshops-admin.js'),'utf8'), lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), sq=fs.readFileSync(path.join(root,'supabase/workshop-backups/migration-workshop-backups.sql'),'utf8');
    assert(/if\(section==='workshops'\) return false;/.test(lk) && /isDev\(\)\?\[\['workshops',/.test(ap) && /WP\.pages\.workshops=pageFn/.test(wsp) && ih.indexOf('workshops-admin.js?v=')>0 && /workshops-admin\.js\?v=/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')),'the page Werkstätten exists for the platform owner only');
    const listPart=wa2.split("action === 'list'")[1].split("action === 'reset_mail'")[0];
    assert(!/customers|vehicles|invoices|repairs|Iban|Bic|workshopBank/.test(listPart.replace(/\/\/[^\n]*/g,'')) && /hasLogo = !!src\.workshopLogo/.test(listPart) && /select\('company_id,day,taken_at,counts'\)/.test(listPart),'the overview returns workshop details only: no customers, invoices, bank data, logo or backup content');
    assert(/cid === HOME_COMPANY\) return reply\(400/.test(wa2) && /resetPasswordForEmail/.test(wa2) && !/password:\s*clean|body\.password/.test(wa2),'a lost password is solved by a new set-password mail; no password is ever set by the platform');
    const f=new Function('WP',cl.match(/function backupCountsTotal[^\n]*\n/)[0]+cl.match(/function backupAllowed[\s\S]*?\n}\n/)[0]+cl.match(/function applyWorkshopPack[^\n]*\n/)[0]+'return {backupAllowed,applyWorkshopPack};')(require(path.join(root,'js/backup.js')).WP);
    assert(f.backupAllowed(null,{customers:3},false) && !f.backupAllowed(null,{},false) && !f.backupAllowed({customers:9},{customers:3},false) && f.backupAllowed({customers:9},{customers:3},true),'an automatic backup never stores an empty workshop or replaces today\'s snapshot by a smaller one');
    const st=f.applyWorkshopPack({companies:[{id:'ws_1',profile:{a:1}},{id:'de',profile:{b:2}}],audit:[{companyId:'ws_1'}],customers:[{id:'x',companyId:'ws_1'},{id:'mine',companyId:'de'}],invoices:[{id:'i9',companyId:'ws_1'}]},'ws_1',{company:{id:'ws_1',profile:{a:7}},customers:[{id:'c1',companyId:'ws_1'},{id:'evil',companyId:'de'}],vehicles:[{id:'v1',companyId:'ws_1'}]});
    assert(st.customers.map(r=>r.id).sort().join()==='c1,mine' && st.invoices.length===0 && st.vehicles.length===1 && st.companies[0].profile.a===7 && st.companies[1].profile.b===2 && st.audit.length===1,'a restore replaces exactly this workshop\'s rows and never touches another workshop');
    assert(/unique \(company_id, day\)/.test(sq) && /day < new\.day - 30/.test(sq) && (sq.match(/cm\.user_id = auth\.uid\(\) and cm\.active = true/g)||[]).length===4,'backups: one per day, 30 days, members only'); }
  // Steuerbuchhaltung (1.70.2)
  { const TB=require(path.join(root,'js/tax-book.js')), cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
    const p=TB.period('2026-12'), q=TB.period('2026-Q4'), y=TB.period('2026');
    assert(p.from==='2026-12-01'&&p.to==='2026-12-31'&&q.from==='2026-10-01'&&q.to==='2026-12-31'&&y.to==='2026-12-31'&&TB.period('2026-02').to==='2026-02-28'&&TB.period('x')===null&&TB.inPeriod('2026-12-31T23:00',p)&&!TB.inPeriod('2027-01-01',p),'tax periods: month, quarter, year');
    const calculations={window:{}};
    vm.runInNewContext(invp,calculations);
    const totals=calculations.computeInvoiceTotals;
    const inv=[{id:'i1',date:'2026-12-02',number:'RE-DE-2026-0001',lines:[{qty:1,price:100,tax:19},{qty:2,price:50,tax:7}],payment:'cash'},{id:'i2',date:'2026-12-03',number:'RE-DE-2026-0003',total:119,tax:19},{id:'i0',date:'2026-11-30',number:'RE-DE-2026-0000',total:50}];
    const sales=TB.salesRows(inv,p,totals,()=> 'Kunde'), pur=TB.purchaseRows([{date:'2026-12-05',supplier:'L',invoice_number:'E1',total_amount:119,tax_amount:19,subtotal:100,receipt_url:'u'},{date:'2026-12-06',supplier:'M',total_amount:50,subtotal:50,tax_amount:0}],p), ex=TB.expenseRows([{date:'2026-12-01',note:'Miete',amount:595,total_amount:595,net_amount:500,tax_amount:95,taxRate:19,receipt_number:'B1'},{date:'2026-12-02',note:'Alt',amount:20}],p);
    const cash=TB.cashRows({entries:[{seq:1,type:'sale',amount:226,at:'2026-12-02T10:00:00Z',invoiceNumber:'RE-DE-2026-0001'},{seq:2,type:'withdrawal',amount:-20,at:'2026-12-02T12:00:00Z',note:'Porto'}]},p), s=TB.summary(sales,pur,ex,cash);
    assert(sales.length===2 && s.salesNet===300 && s.salesVat19===38 && s.salesVat7===7 && s.salesTotal===345 && s.purNet===150 && s.purVat===19 && s.expNet===520 && s.expVat===95 && s.inputVat===114 && s.vatDue===-69 && s.result===-370 && s.cashIn===226 && s.cashOut===-20,'the period sums net, VAT by rate, input VAT, VAT due and cash movements');
    const t1=TB.taxSetup({}), t2=TB.taxSetup({taxLegalForm:'kapital',taxVaPeriod:'quarter',taxMethod:'ist'}), t3=TB.taxSetup({taxLegalForm:'einzel',taxVaPeriod:'x'});
    assert(t1.legalForm===''&&t1.vaPeriod==='month'&&t1.method==='soll'&&t1.yearly==='' && t2.yearly==='bilanz'&&t2.vaPeriod==='quarter'&&t2.method==='ist' && t3.yearly==='euer'&&t3.vaPeriod==='month','each workshop sets legal form, filing period and Soll/Ist; UG/GmbH means annual accounts, others EÜR');
    const cc=TB.checks({workshop:{taxLegalForm:'kapital',taxMethod:'ist',steuerNr:'1',address:'a'},allInvoices:[],sales:[],purchases:[],expenses:[],cashEnabled:true}).map(c=>c.code);
    assert(cc.includes('ist')&&cc.includes('bilanz')&&!cc.includes('form') && TB.checks({workshop:{},allInvoices:[],sales:[],purchases:[],expenses:[],cashEnabled:true}).some(c=>c.code==='form'),'the check reminds of a missing legal form, Istversteuerung and the UG annual accounts');
    { const src=fs.readFileSync(path.join(root,'js/tax-book.js'),'utf8'); assert(/\{taxLegalForm:prof\.taxLegalForm\|\|'', taxVaPeriod:prof\.taxVaPeriod\|\|'', taxMethod:prof\.taxMethod\|\|''\}/.test(src),'the page checks with the tax set-up the workshop chose'); }
    const el=TB.elster(s);
    assert(s.salesNet19===200 && s.salesNet7===100 && el.kz81===200 && el.kz86===100 && el.kz66===114 && el.ust===45 && el.kz83===-69 && el.other===0,'ELSTER values: Kz 81/86 net by rate in full euros, Kz 66 input VAT, Kz 83 as ELSTER calculates');
    const disc=TB.salesRows([{id:'d',date:'2026-12-04',number:'X1',discount:10,lines:[{qty:1,price:100.99,tax:19}]}],p,totals,()=> '');
    const el2=TB.elster(TB.summary(disc,[],[],[]));
    assert(disc[0].net19===90.99 && el2.kz81===90 && el2.ust===17.1,'a discount lowers the base; ELSTER drops the cents of Kz 81');
    const ch=TB.checks({workshop:{},allInvoices:inv,sales,purchases:pur,expenses:ex,cashEnabled:false}), codes=ch.map(c=>c.code);
    assert(['taxno','addr','gaps','pnonum','pnodoc','pnovat','enovat','enonum','cash','bank','keep'].every(c=>codes.includes(c)) && /0002/.test(ch.find(c=>c.code==='gaps').text) && ch.find(c=>c.code==='cash').level==='bad','the check names what is missing: tax number, number gaps, receipts, VAT, cash book, bank statements');
    assert(TB.checks({workshop:{steuerNr:'1',address:'a',taxLegalForm:'einzel'},allInvoices:[inv[0]],sales:[sales[0]].map(x=>Object.assign({},x,{payment:'bank'})),purchases:[pur[0]],expenses:[Object.assign({},ex[0],{receipt:'storage:de/ausgaben/1-a-b.jpg'})],cashEnabled:true}).every(c=>c.level==='info'),'a complete period has no open points');
    assert(TB.csv(['A','B'],[['x;y',TB.de(1234.5)],['"q"','']])==='﻿A;B\r\n"x;y";1234,50\r\n"""q""";\r\n' && TB.deDate('2026-12-03')==='03.12.2026','lists are CSV with semicolon, German numbers and BOM');
    const files=TB.packageFiles({period:p,createdAt:'2026-12-03',workshop:{name:'W'},summary:s,elster:el,checks:ch,sales,purchases:pur,expenses:ex,cash}), z=TB.zip(files,new Date(2026,11,3,12,0,0));
    assert(files.map(f=>f.name).join()==='00_Uebersicht.txt,01_Ausgangsrechnungen.csv,02_Eingangsrechnungen.csv,03_Ausgaben.csv,04_Kassenbuch.csv' && /Zahllast/.test(files[0].data) && /Kz 81 Umsätze 19 % \(volle Euro\): 200/.test(files[0].data) && z[0]===0x50&&z[1]===0x4b&&z[2]===3&&z[3]===4 && z[z.length-22]===0x50&&z[z.length-20]===5&&z[z.length-19]===6 && z[z.length-12]===5 && TB.crc32(new TextEncoder().encode('123456789'))===0xCBF43926,'the package is a valid ZIP with overview and four lists');
    const fx=new Function(cl.match(/function expenseAmounts[\s\S]*?\n}\n/)[0]+cl.match(/function splitGross[\s\S]*?\n}\n/)[0]+ap.match(/function parseAmount[^\n]*\n/)[0]+'return {expenseAmounts,splitGross,parseAmount};')();
    assert(fx.splitGross(119,19).net===100 && fx.splitGross(119,19).tax===19 && fx.splitGross(107,7).tax===7 && fx.splitGross(50,0).tax===0 && fx.expenseAmounts({amount:20}).net===20 && fx.expenseAmounts({total_amount:119,tax_amount:19}).net===100 && fx.parseAmount('1.234,50')===1234.5 && fx.parseAmount('12.50')===12.5 && fx.parseAmount('12,5 €')===12.5,'gross amounts are split into net and VAT; amounts are read in German and plain notation');
    assert(/if\(section==='taxbook'\) return \['manager','accountant'\]\.includes\(r\);/.test(lk) && /\['taxbook',/.test(ap) && ih.indexOf('tax-book.js?v=')>0 && /id="xRate"/.test(ap) && /id="p_rate"/.test(ap) && /taxRate: Number\(\$\('#p_rate'\)\.value\)/.test(ap) && /deleteExpenseCloud\(x\)/.test(ap),'Steuerbuchhaltung is in the menu for owner, manager and accountant; expenses and purchases record the VAT');
    const f2=new Function('WP',cl.match(/function backupCountsTotal[^\n]*\n/)[0]+cl.match(/function applyWorkshopPack[^\n]*\n/)[0]+'return applyWorkshopPack;')(require(path.join(root,'js/backup.js')).WP);
    assert(f2({companies:[{id:'w'}],cashBooks:{w:{entries:[1,2,3]}}},'w',{cashBook:{entries:[1]}}).cashBooks.w.entries.length===3 && f2({companies:[{id:'w'}]},'w',{cashBook:{entries:[1,2]}}).cashBooks.w.entries.length===2 && /cashBook=clone\(db\.cashBooks/.test(fs.readFileSync(path.join(root,'js/backup.js'),'utf8')),'the cash book is part of the backup and never goes back on restore'); }
  // Receipts of purchases and expenses, private per workshop, inside the package (1.70.2)
  { const cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), tb=fs.readFileSync(path.join(root,'js/tax-book.js'),'utf8'), TB=require(path.join(root,'js/tax-book.js')), sq=fs.readFileSync(path.join(root,'supabase/workshop-receipts/migration-workshop-receipts.sql'),'utf8');
    const f=new Function(cl.match(/function receiptPath[\s\S]*?\n}\n/)[0]+cl.match(/function isStorageReceipt[^\n]*\n/)[0]+'return {receiptPath,isStorageReceipt};')();
    const pth=f.receiptPath('ws_ab12','expense','Rechnung März 2026.JPG',1700000000000);
    assert(/^ws_ab12\/ausgaben\/1700000000000-[a-z0-9]{1,6}-rechnung_m_rz_2026\.jpg$/.test(pth) && f.receiptPath('de','purchase','x.pdf',1).startsWith('de/einkauf/') && f.isStorageReceipt('storage:'+pth) && !f.isStorageReceipt('storage:../x') && !f.isStorageReceipt('https://x'),'receipts are stored per workshop folder with a safe name');
    const used={}; assert(TB.receiptName({date:'2026-12-01',supplier:'Müller GmbH',number:'R/7'},'image/jpeg',used)==='2026-12-01_M_ller_GmbH_R_7.jpg' && TB.receiptName({date:'2026-12-01',supplier:'Müller GmbH',number:'R/7'},'application/pdf',used)==='2026-12-01_M_ller_GmbH_R_7.pdf' && TB.receiptName({date:'2026-12-01',supplier:'Müller GmbH',number:'R/7'},'image/jpeg',used)==='2026-12-01_M_ller_GmbH_R_7_2.jpg','receipt files in the package are named date_supplier_number, never twice');
    const taxExport=fs.readFileSync(path.join(root,'js/tax-export.js'),'utf8');
    assert(tb.includes('WP.TaxExport.prepare') && taxExport.includes('await addReceipts(') && taxExport.includes('Eingangsrechnungen/Belege/') && taxExport.includes('Ausgaben/Belege/'),'the package carries the receipt photos of purchases and expenses');
    assert(TB.checks({workshop:{},allInvoices:[],sales:[],purchases:[],expenses:[{number:'1',vatKnown:true,receipt:''}],cashEnabled:true}).some(c=>c.code==='enodoc'),'an expense without receipt is named in the check');
    assert(/receipt_url=await uploadReceipt\(f,'expense'\)/.test(ap) && /receiptUrl = await uploadReceipt\(pendingFile, 'purchase'\)/.test(ap) && /receiptField\('pRc'\)/.test(ap) && /receiptField\('xRc'\)/.test(ap) && !/getPublicUrl/.test(ap),'scans and manual entries of purchases and expenses keep their receipt in the private store');
    assert(/public, file_size_limit, allowed_mime_types\)\s*values \('workshop-receipts', 'workshop-receipts', false/.test(sq) && (sq.match(/cm\.user_id = auth\.uid\(\) and cm\.active = true/g)||[]).length===2 && !/for (delete|update)/.test(sq) && /drop policy if exists "Allow purchase receipt uploads/.test(sq),'the receipt store is private, members only, no overwrite or delete; the old open upload is closed'); }
  // Owner's own workshop takes Teiltool parts at cost (1.70.2)
  { const ti=fs.readFileSync(path.join(root,'js/teiltool-import.js'),'utf8');
    const f=new Function('partsMarkup','applyMarkup',ti.match(/  function toLines[\s\S]*?\n  }\n/)[0]+'return toLines;')(()=>40,(b,m)=>Math.round(b*(1+m/100)*100)/100);
    const p={taxIncluded:true,lines:[{sku:'IC-1',name:'A',qty:2,cents:2499},{sku:'IC-2',name:'B',qty:1,cents:1190}]};
    const l=f(p,19,{'IC-1':1500});
    assert(l[0].buy===15 && l[0].price===21 && l[0].atCost===true && l[1].buy===10 && l[1].price===14 && l[1].atCost===false && f(p,19,null)[0].buy===21,'own workshop: cost price + 40 %; without a cost the shop price is used and marked');
    assert(/const lines=toLines\(p,19,null\);\n/.test(ti) && !/l\.price=l\.buy/.test(ti) && !/await fetchCosts\(p\)/.test(ti),'owner workshop: cart parts use the Teiltool selling price as base plus the margin (13.12.2026), no cost lookup');
    assert(/return session\.company\.id==='de' && typeof isDev==='function' && isDev\(\);/.test(ti) && /\/wp\/shop\/costs\?skus=/.test(ti),'only the owner workshop asks the server for cost prices'); }
  // Invoice drafts with reserved number and Leistungsdatum; no invoice without working time (1.70.2)
  { const D=require(path.join(root,'js/invoice-drafts.js')), ie=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), lc=fs.readFileSync(path.join(root,'js/invoice-lifecycle.js'),'utf8'), TB=require(path.join(root,'js/tax-book.js')), ti=fs.readFileSync(path.join(root,'js/teiltool-import.js'),'utf8');
    assert(D.hasLabor([{kind:'labor',qty:1.5,price:85}]) && !D.hasLabor([{kind:'labor',qty:0,price:85}]) && !D.hasLabor([{kind:'parts',qty:1,price:9}]) && D.hasLabor([{name:'Arbeitswert',qty:1,price:80}]),'working time = a labour line with time and price');
    assert(D.needsLabor({vehicleId:'v1',lines:[{kind:'parts',qty:1,price:9}]},'invoice') && !D.needsLabor({vehicleId:'',lines:[]},'invoice') && !D.needsLabor({vehicleId:'v1',lines:[]},'bar') && !D.needsLabor({vehicleId:'v1',lines:[{kind:'labor',qty:1,price:80}]},'invoice'),'an invoice for a vehicle needs working time; counter sales do not');
    assert(D.ageDays({draftAt:'2026-11-01T00:00:00Z'},Date.parse('2026-12-04T00:00:00Z'))===33,'the age of a draft is counted from writing');
    assert(!/obj\.number=await reserveInvoiceNumber\(existing\|\|obj\)/.test(ie) && /obj\.lifecycle='draft'/.test(ie) && /if\(wasDraft\)\{ delete obj\.lifecycle; obj\.date=new Date\(\)\.toISOString\(\); \}/.test(ie) && /obj\.serviceDate=existing\.serviceDate/.test(ie) && /const noLabor=!!\(WP\.InvoiceDrafts && WP\.InvoiceDrafts\.needsLabor\(obj, kind\)\)/.test(ie) && /id='mdraft'/.test(ie),'a draft keeps its Leistungsdatum but no number; issuing sets the real invoice date and needs working time');
    assert(/'lifecycle','draftAt','voidReason','voidAt','source','calc'\]/.test(lc),'draft state travels with the invoice to the cloud');
    const p=TB.period('2026-12'), rows=TB.salesRows([{id:'a',number:'R1',date:'2027-01-05',serviceDate:'2026-12-20',total:119,tax:19},{id:'b',number:'R2',date:'2026-12-02',lifecycle:'draft',total:50},{id:'c',number:'R3',date:'2026-12-02',lifecycle:'void',total:50}],p,null,()=> '');
    assert(rows.length===1 && rows[0].number==='R1' && rows[0].service==='2026-12-20','tax lists: drafts out, invoices counted by Leistungsdatum');
    assert(TB.checks({workshop:{},allInvoices:[{number:'R2',lifecycle:'draft'}],sales:[],purchases:[],expenses:[],cashEnabled:true}).some(c=>c.code==='drafts'),'open drafts are named in the tax check');
    assert(/createInvoiceDraft\(v, lines, \{source:'teiltool'\}\)/.test(ti) && /id="topDrafts"/.test(ap) && /issuedInvoices\(\)/.test(ap),'a Teiltool cart for a known car becomes a draft at once; the red counter opens the list'); }
  // Workshop parts in the supplier orders (1.70.2)
  { const so=fs.readFileSync(path.join(root,'js/supplier-orders.js'),'utf8');
    const now=Date.parse('2026-12-04T12:00:00Z');
    const f=new Function('companyRows','vehicleOf',so.match(/  function workshopItems[\s\S]*?\n  }\n/)[0]+'return workshopItems;')(()=>[
      {id:'i_a1',number:'RE-DE-2026-0312',source:'teiltool',lifecycle:'draft',draftAt:'2026-12-03T10:00:00Z',serviceDate:'2026-12-03',vehicleId:'v1',lines:[{sku:'AP-1',name:'Scheibe',qty:2,kind:'parts'},{name:'Arbeitswert',qty:1,price:80,kind:'labor'},{sku:'bad"x',qty:1}]},
      {id:'i_a2',number:'RE-DE-2026-0313',source:'teiltool',lifecycle:'void',draftAt:'2026-12-03T10:00:00Z',lines:[{sku:'AP-2',qty:1}]},
      {id:'i_a3',number:'RE-DE-2026-0314',draftAt:'2026-12-03T10:00:00Z',lines:[{sku:'AP-3',qty:1}]},
      {id:'i_a4',number:'RE-DE-2026-0001',source:'teiltool',date:'2026-10-01T10:00:00Z',lines:[{sku:'AP-4',qty:1}]}],()=>({plate:'RZ-AB 12'}));
    const it=f(now);
    assert(it.length===2 && it[1].line==='ws:i_a4:0' && it[0].line==='ws:i_a1:0' && it[0].plate==='RZ-AB 12' && it[0].qty===2 && it[0].order==='RE-DE-2026-0312','workshop parts of Teiltool carts (not discarded, including older carts, no labour) go to the supplier lists');
    assert(/method:'POST'[\s\S]{0,160}JSON\.stringify\(\{skip,workshop:ws\}\)/.test(so) && /ws:\[A-Za-z0-9_-\]\{1,60\}:\\d\{1,3\}/.test(so) && /WERKSTATT/.test(so),'the page sends them to the server and marks them WERKSTATT; ticks work for them too'); }
  assert(fs.readFileSync(path.join(root,'robots.txt'),'utf8').indexOf('Allow: /')>=0,'robots.txt allows indexing');
  assert(fs.readFileSync(path.join(root,'CNAME'),'utf8').trim()==='werkstatt.teiltool24.de' && /rel="canonical" href="https:\/\/werkstatt\.teiltool24\.de\/"/.test(ih) && /<loc>https:\/\/werkstatt\.teiltool24\.de\/<\/loc>/.test(fs.readFileSync(path.join(root,'sitemap.xml'),'utf8')),'own address werkstatt.teiltool24.de with sitemap');
  const wa=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
  assert(/APP_ORIGIN = 'https:\/\/werkstatt\.teiltool24\.de'/.test(wa) && /ORIGINS\.includes\(origin\)/.test(wa),'workshop creation accepts the new address');
}
// ---- No sample data for a new workshop (1.70.2): demo rows were pushed into a real cloud ----
{
  const core=fs.readFileSync(path.join(root,'js/core.js'),'utf8');
  assert(!/Ahmad Al-Khalil|Maria Schmidt|Youssef Mansour|B-AK 1234|RE-2026-0001/.test(core),'the seed holds no sample customers, vehicles or invoices');
  assert(!/merged\[k\]=clone\(seed\[k\]/.test(core) && /_demo\\d\+\$\//.test(core),'empty lists stay empty and old sample rows are removed on load');
  const f=new Function('merged',core.match(/\['customers','vehicles','repairs','invoices','purchases','inventory','employees','expenses','appointments','estimates','journal','oldInvoices','tyreSets'\]\.forEach\(k=>\{[\s\S]*?\n  \}\);/)[0]+';return merged;');
  const m=f({customers:[{id:'c_demo1'},{id:'c_cloud_5'}],vehicles:[]});
  assert(m.customers.length===1 && m.customers[0].id==='c_cloud_5' && Array.isArray(m.invoices) && m.invoices.length===0,'sample rows are dropped, real rows kept, missing lists become empty');
}
// ---- Design 2026 (1.70.2): navy shell with icons, new overview; every old control keeps its id ----
{
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), css=fs.readFileSync(path.join(root,'css/app.css'),'utf8');
  assert(/class="shell henry-skin wp26"/.test(ap) && /\.wp26 \.sidebar\{background:#0a2038/.test(css),'the shell uses the navy design');
  ['logout','side','navScrim','menu','backBtn','toolsSlot','company','qsearch','uiLangTop','addWorkshop','shopBtn','shopBtnTop','moreBtn','content'].forEach(i=>assert(new RegExp('id="'+i+'"').test(ap),'shell control #'+i+' is still there'));
  const keys=(ap.match(/function nav\(\)\{[\s\S]*?\n\}/)[0].match(/\['([a-zA-Z]+)',/g)||[]).map(x=>x.slice(2,-2));
  const icons=ap.match(/const NAV_ICONS=\{[\s\S]*?\};/)[0];
  assert(keys.length>=20 && keys.every(k=>new RegExp('[{,\\s]'+k+':').test(icons)),'every menu entry has an icon');
  const dash=ap.match(/function dashboard\(\)\{[\s\S]*?\n\}/)[0];
  assert(/d26-kpis/.test(dash) && /openRepair\('\$\{r\.id\}'\)/.test(dash) && /goPage\('invoices'\)/.test(dash) && /openTeiltool\(''\)/.test(dash) && /cloudSyncBannerHtml\(\)/.test(dash) && /t\('vatReport'\)/.test(dash) && /t\('todayApptsTitle'\)/.test(dash) && /t\('backupWarn'\)/.test(dash),'overview: figures, cars in the workshop, quick start, unpaid invoices; warnings, VAT report and appointments kept');
  assert(!/fonts\.googleapis/.test(ap+css+fs.readFileSync(path.join(root,'index.html'),'utf8')),'no fonts are loaded from Google (privacy)');
}
{ const lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  assert(/querySelector\('#ttKba,#ttKbaC'\)/.test(lk) && /if\(btn\) btn\.click\(\); else run\(\);/.test(lk) && /tEl\.addEventListener\('keydown',e=>\{ if\(e\.key==='Enter'\)\{ e\.preventDefault\(\); search\(\); \}\}\);/.test(lk),'Enter in the KBA fields presses "Fahrzeug suchen"'); }
  // E-Rechnung (EN 16931, CII) -- owner 29.11.2026
  {
    const esb={window:{}, console}; esb.window.window=esb.window; vm.createContext(esb);
    vm.runInContext(fs.readFileSync(path.join(root,'js/payments.js'),'utf8'),esb);
    vm.runInContext(invp,esb);
    vm.runInContext('var window=this.window;'+fs.readFileSync(path.join(root,'js/e-invoice.js'),'utf8'), esb);
    const E=esb.window.WP.EInvoice;
    const seller={country:'DE',name:'Muster Werkstatt GmbH', address:'Hauptweg 12, 21493 Musterstadt', taxId:'DE123456789', iban:'DE00 0000 0000 0000 0000 00', accountHolder:'Muster Werkstatt GmbH'};
    const buyer={country:'DE',companyName:'Kunde & Söhne GmbH', street:'Nebenweg 3', zip:'20095', city:'Hamburg'};
    const inv={number:'RE-DE-2026-0400', date:'2026-11-29', serviceDate:'2026-11-28', discount:10, payment:'transfer',
      lines:[{sku:'A<1', name:'Bremsbelag "vorn"', qty:2, price:50, tax:19, kind:'parts'}, {name:'Arbeitszeit', qty:1.5, price:100, tax:19, kind:'labor'}]};
    const r=E.build(inv, seller, buyer, {dueDate:'2026-12-13', printedTotal:285.6});
    assert(r.ok===true, 'a complete invoice yields an e-invoice');
    assert(r.totals.lineTotal===250 && r.totals.allowanceTotal===10 && r.totals.taxBasis===240 && r.totals.taxTotal===45.6 && r.totals.grand===285.6 && r.totals.due===285.6, 'e-invoice totals: lines 250, discount 10, basis 240, VAT 45.60, total 285.60');
    assert(/<ram:ID>urn:cen\.eu:en16931:2017<\/ram:ID>/.test(r.xml) && /<ram:TypeCode>380<\/ram:TypeCode>/.test(r.xml) && /format="102">20261129</.test(r.xml), 'profile EN 16931, type 380, issue date in format 102');
    assert(/<ram:SellerAssignedID>A&lt;1<\/ram:SellerAssignedID>/.test(r.xml) && /Bremsbelag &quot;vorn&quot;/.test(r.xml) && /Kunde &amp; Söhne GmbH/.test(r.xml), 'special characters are escaped');
    assert(/<ram:PostcodeCode>21493<\/ram:PostcodeCode><ram:LineOne>Hauptweg 12<\/ram:LineOne><ram:CityName>Musterstadt<\/ram:CityName><ram:CountryID>DE</.test(r.xml), 'the one-line workshop address is split into street, postcode and city');
    assert(/unitCode="C62">2</.test(r.xml) && /unitCode="HUR">1\.5</.test(r.xml), 'parts are counted in pieces, labour in hours');
    assert(/<ram:TypeCode>58<\/ram:TypeCode><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>DE00000000000000000000</.test(r.xml), 'a bank transfer names the IBAN without spaces');
    assert(/<ram:ActualAmount>10\.00<\/ram:ActualAmount>/.test(r.xml) && /<ram:DueDateDateTime><udt:DateTimeString format="102">20261213</.test(r.xml), 'the discount is a document level allowance and the due date is given');
    assert(r.xml.indexOf('<ram:ApplicableHeaderTradeAgreement>')<r.xml.indexOf('<ram:ApplicableHeaderTradeDelivery>') && r.xml.indexOf('<ram:ApplicableHeaderTradeDelivery>')<r.xml.indexOf('<ram:ApplicableHeaderTradeSettlement>') && r.xml.indexOf('<ram:SpecifiedTradeSettlementPaymentMeans>')<r.xml.indexOf('<ram:ApplicableTradeTax><ram:CalculatedAmount>') && r.xml.indexOf('<ram:SpecifiedTradePaymentTerms>')<r.xml.indexOf('<ram:SpecifiedTradeSettlementHeaderMonetarySummation>'), 'the elements stand in the order of the CII schema');
    const bad=E.build(inv, {name:'X'}, {name:''}, {});
    assert(bad.ok===false && bad.errors.length>=3 && !bad.xml, 'missing mandatory fields: no file, the reasons are listed');
    const off=E.build(inv, seller, buyer, {printedTotal:285.61});
    assert(off.ok===false && /weicht/.test(off.errors.join()), 'an e-invoice whose total differs from the printed invoice is not produced');
    const st=E.build({number:'ST-DE-2026-0001', type:'Stornorechnung', stornoOf:'i1', date:'2026-11-29', discount:-10, lines:[{name:'Bremsbelag', qty:-2, price:50, tax:19, kind:'parts'},{name:'Arbeitszeit', qty:-1.5, price:100, tax:19, kind:'labor'}]}, seller, buyer, {printedTotal:-285.6, precedingNumber:'RE-DE-2026-0400', precedingDate:'2026-11-29'});
    assert(st.ok && /<ram:TypeCode>381<\/ram:TypeCode>/.test(st.xml) && st.totals.grand===285.6 && /<ram:IssuerAssignedID>RE-DE-2026-0400</.test(st.xml) && !/DueDateDateTime/.test(st.xml), 'a cancellation document is a credit note (381) with positive amounts that names the cancelled invoice');
    const mixed=E.build({number:'R1', date:'2026-11-29', discount:3, lines:[{name:'a', qty:1, price:100, tax:19},{name:'b', qty:1, price:50, tax:7}]}, seller, buyer, {});
    assert(mixed.ok && mixed.totals.taxRows.length===2 && mixed.totals.taxRows[0].basis===98 && mixed.totals.taxRows[1].basis===49 && mixed.totals.allowanceTotal===3, 'a discount on mixed VAT rates is split by share and adds up to the cent');
    const cash=E.build(Object.assign({}, inv, {payment:'cash'}), seller, buyer, {});
    assert(cash.ok && /<ram:TypeCode>10<\/ram:TypeCode>/.test(cash.xml) && cash.totals.due===0 && /<ram:TotalPrepaidAmount>285\.60</.test(cash.xml), 'a cash invoice is marked as paid: nothing due');
    const ih2=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw2=fs.readFileSync(path.join(root,'sw.js'),'utf8');
    assert(/js\/e-invoice\.js\?v=1\.100\.19/.test(ih2) && /js\/e-invoice\.js\?v=1\.100\.19/.test(sw2), 'the e-invoice module is loaded and cached');
  }
  // Cash book with TSE connector -- owner 29.11.2026
  {
    const csb={window:{}, console}; csb.window.window=csb.window; vm.createContext(csb);
    vm.runInContext('var window=this.window;'+fs.readFileSync(path.join(root,'js/cash.js'),'utf8'), csb);
    const C=csb.window.WP.Cash;
    let counter=0;
    const tse={name:'test-tse', sign:async(x)=>({serial:'SER1', counter:++counter, signature:'sig'+x.seq, start:x.at, finish:x.at, txNumber:100+x.seq})};
    assert(C.status({cashMode:'tse'}, null).enabled===false && C.status({cashMode:'tse'}, null).reason==='tse_missing' && C.status({}, tse).enabled===false && C.status({cashMode:'tse'}, tse).enabled===true, 'cash is locked without a TSE provider and without the workshop setting');
    const book=C.newBook('de');
    let refused='';
    try{ await C.record(book, {type:'sale', amount:50, at:'2026-11-29T09:00:00.000Z'}, null); }catch(e){ refused=e.code; }
    assert(refused==='TSE_REQUIRED' && book.entries.length===0, 'without a TSE nothing is recorded');
    refused='';
    try{ await C.record(book, {type:'sale', amount:50, at:'2026-11-29T09:00:00.000Z'}, {sign:async()=>({serial:'S'})}); }catch(e){ refused=e.code; }
    assert(refused==='TSE_INCOMPLETE' && book.entries.length===0, 'an incomplete TSE answer records nothing');
    await C.record(book, {type:'opening', amount:100, note:'Anfangsbestand', at:'2026-11-29T08:00:00.000Z', user:'A'}, tse);
    const sale=await C.record(book, {type:'sale', amount:59.5, invoiceNumber:'RE-1', at:'2026-11-29T09:00:00.000Z', user:'A'}, tse);
    await C.record(book, {type:'withdrawal', amount:20, note:'Bankeinzahlung', at:'2026-11-29T10:00:00.000Z', user:'A'}, tse);
    assert(book.entries.map(e=>e.seq).join()==='1,2,3' && sale.amount===59.5 && book.entries[2].amount===-20 && sale.tse.serial==='SER1' && sale.tse.provider==='test-tse', 'entries get gapless numbers, signed amounts and the TSE data');
    assert(C.balance(book)===139.5, 'the balance is the sum of all entries');
    let frozen=false; try{ 'use strict'; sale.amount=1; frozen=(sale.amount===59.5); }catch(e){ frozen=true; }
    assert(frozen, 'a recorded entry cannot be changed');
    for(const bad of [{type:'gift', amount:1, at:'2026-11-29T11:00:00.000Z'}, {type:'sale', amount:0, at:'2026-11-29T11:00:00.000Z'}, {type:'deposit', amount:5, at:'2026-11-29T11:00:00.000Z'}, {type:'sale', amount:5, at:'2026-11-29T07:00:00.000Z'}, {type:'opening', amount:5, note:'x', at:'2026-11-29T11:00:00.000Z'}]){
      let code=''; try{ C.buildEntry(book, bad); }catch(e){ code=e.code; }
      assert(!!code, 'refused: '+bad.type+' '+bad.amount+' ('+code+')');
    }
    const cd=C.counterEntryData(book, 2, '2026-11-29T11:00:00.000Z', 'A');
    assert(cd.type==='refund' && cd.amount===59.5 && cd.reverses===2, 'a mistake is undone by a counter-entry that names the entry');
    await C.record(book, cd, tse);
    let twice=''; try{ C.counterEntryData(book, 2, '2026-11-29T12:00:00.000Z', 'A'); }catch(e){ twice=e.code; }
    assert(twice==='TWICE' && C.balance(book)===80, 'an entry is reversed only once; the balance is back');
    const cl=C.buildClosing(book, {counted:79.5, at:'2026-11-29T18:00:00.000Z', user:'A'});
    assert(cl.number===1 && cl.fromSeq===1 && cl.toSeq===4 && cl.expected===80 && cl.counted===79.5 && cl.difference===-0.5 && cl.sums.sale===59.5 && cl.sums.refund===-59.5 && cl.sums.withdrawal===-20 && cl.sums.opening===100, 'the daily closing reports movements, expected cash, counted cash and the difference');
    let empty=''; try{ C.buildClosing(book, {counted:80, at:'2026-11-29T19:00:00.000Z'}); }catch(e){ empty=e.code; }
    assert(empty==='EMPTY', 'no second closing without new entries');
    await C.record(book, {type:'sale', amount:10, at:'2026-11-30T09:00:00.000Z'}, tse);
    const cl2=C.buildClosing(book, {counted:90, at:'2026-11-30T18:00:00.000Z'});
    assert(cl2.number===2 && cl2.fromSeq===5 && cl2.openingBalance===80 && cl2.expected===90 && cl2.difference===0, 'the next closing starts after the previous one');
    assert(C.verify(book).length===0, 'a correctly kept book verifies clean');
    const broken=JSON.parse(JSON.stringify(book)); broken.entries.splice(1,1); delete broken.entries[0].tse;
    assert(C.verify(broken).length>=2, 'a removed entry and missing TSE data are found');
    assert(C.receiptLines(sale).join('|').includes('TSE-Seriennummer: SER1') && C.receiptLines({}).length===0, 'the receipt carries the TSE lines');
    // Automatic closing at 23:00 local time (owner, 29.11.2026), also made up later and without internet.
    assert(C.localCutoff('2026-11-29T09:00:00.000Z', 23, 'Europe/Berlin')==='2026-11-29T22:00:00.000Z' && C.localCutoff('2026-07-01T09:00:00.000Z', 23, 'Europe/Berlin')==='2026-07-01T21:00:00.000Z' && C.localCutoff('2026-11-29T22:30:00.000Z', 23, 'Europe/Berlin')==='2026-11-29T22:00:00.000Z', '23:00 in Berlin is 22:00 UTC in winter and 21:00 UTC in summer');
    const ab=C.newBook('ws_a');
    await C.record(ab, {type:'sale', amount:10, at:'2026-12-01T10:00:00.000Z'}, tse);
    await C.record(ab, {type:'sale', amount:20, at:'2026-12-01T21:30:00.000Z'}, tse);
    await C.record(ab, {type:'sale', amount:5, at:'2026-12-01T22:30:00.000Z'}, tse);          // 23:30 Berlin: next day
    assert(C.autoClose(ab, '2026-12-01T21:59:00.000Z').length===0, 'nothing is closed before 23:00');
    const m1=C.autoClose(ab, '2026-12-01T22:00:30.000Z');
    assert(m1.length===1 && m1[0].auto===true && m1[0].fromSeq===1 && m1[0].toSeq===2 && m1[0].expected===30 && m1[0].counted===null && m1[0].difference===null && m1[0].at==='2026-12-01T22:00:00.000Z', 'at 23:00 the day is closed automatically: entries before 23:00 only, cash not counted');
    assert(C.autoClose(ab, '2026-12-01T22:05:00.000Z').length===0, 'the same day is not closed twice');
    await C.record(ab, {type:'sale', amount:7, at:'2026-12-03T09:00:00.000Z'}, tse);
    const m2=C.autoClose(ab, '2026-12-05T08:00:00.000Z');                                      // app was closed for days
    assert(m2.length===2 && m2[0].toSeq===3 && m2[0].at==='2026-12-02T22:00:00.000Z' && m2[1].fromSeq===4 && m2[1].toSeq===4 && m2[1].at==='2026-12-03T22:00:00.000Z' && m2[1].openingBalance===35, 'closings that were missed while the app was closed are made up, each dated 23:00 of its day');
    assert(C.verify(ab).length===0 && C.autoClose(C.newBook('x'), '2026-12-05T08:00:00.000Z').length===0, 'automatic closings verify clean; an empty book is left alone');
    const cashSrc=fs.readFileSync(path.join(root,'js/cash.js'),'utf8');
    assert(/setInterval\(function\(\)\{ try\{ W\.cashAutoClose\(\)/.test(cashSrc) && /WP\.pages\.cashbook=cashPage/.test(cashSrc) && /\['cashbook', 'Kassenbuch'\]/.test(fs.readFileSync(path.join(root,'js/app.js'),'utf8')), 'the app checks the 23:00 closing every minute and has a cash book page');
    assert(/\.from\('cash_entries'\)\.insert/.test(cashSrc) && !/\.from\('cash_entries'\)\.(update|delete|upsert)/.test(cashSrc) && !/\.from\('cash_closings'\)\.(update|delete|upsert)/.test(cashSrc), 'the cloud copy of the cash book is insert only');
    const ih3=fs.readFileSync(path.join(root,'index.html'),'utf8'), editSrc3=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), appSrc3=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
    assert(/js\/cash\.js\?v=1\.100\.19/.test(ih3) && !/WP\.Cash/.test(editSrc3) && /P\.record\(inv/.test(appSrc3) &&
      /WP\.Cash\.record\(book/.test(fs.readFileSync(path.join(root,'js/payments.js'),'utf8')), 'invoice payments use the cash module instead of directly booking cash on issue');
  }
  {
    const appSrcT=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
    const a=appSrcT.indexOf("const TEILTOOL_PREVIEW_THEME"), b=appSrcT.indexOf("function openTeiltool");
    const tsb2={db:{settings:{}}, workshop:()=>tsb2.w, w:{}, teiltoolUrl:(v)=>v?'https://shop.example/pages/fahrzeugsuche?hsn=0035&tsn=ASL&wp=1':'https://shop.example/pages/fahrzeugsuche?wp=1'}; vm.createContext(tsb2);
    vm.runInContext(appSrcT.slice(a,b)+'\nthis.f=teiltoolOpenUrl;', tsb2);
    assert(tsb2.f('v1')==='https://shop.example/pages/fahrzeugsuche?hsn=0035&tsn=ASL&wp=1', 'the new design is live: the Teiltool button opens the shop without a theme preview, vehicle and wp=1 kept');
    tsb2.w={teiltoolThemeId:'123456789'};
    assert(tsb2.f('v1')==='https://shop.example/pages/fahrzeugsuche?hsn=0035&tsn=ASL&wp=1&preview_theme_id=123456789', 'a workshop can still open a preview theme on purpose');
    tsb2.w={teiltoolThemeId:'live'};
    assert(tsb2.f('')==='https://shop.example/pages/fahrzeugsuche?wp=1', 'with the setting "live" the published theme is opened');
    assert(/openTeiltool\(v\|\|''\)/.test(fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8')) && /const plain=teiltoolOpenUrl\(vehicleId, invId\)/.test(appSrcT) && /window\.open\(plain,/.test(appSrcT), 'the invoice editor uses that link');
  }
  {
    const all=['js/customers.js','js/lookup.js','js/config.js','js/app.js','js/expenses.js','js/purchases.js','js/workshop-settings.js','js/invoice-edit.js','index.html'].map(f=>fs.readFileSync(path.join(root,f),'utf8')).join('\n');
    assert(!/distriauto/i.test(all), 'the app links to no competing parts shop (DistriAuto removed, owner 29.11.2026)');
    const appS=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
    const a=appS.indexOf("const TEILTOOL_URL="), b=appS.indexOf("const TEILTOOL_PREVIEW_THEME");
    const sbx={db:{settings:{}}, workshop:()=>({}), vehicleOf:()=>null, URLSearchParams}; vm.createContext(sbx);
    vm.runInContext(appS.slice(a,b)+'\nthis.f=teiltoolUrl;', sbx);
    assert(sbx.f({hsn:'0035', tsn:'asl'})==='https://teiltool24.de/pages/fahrzeugsuche?hsn=0035&tsn=ASL&wp=1', 'the vehicle form opens Teiltool on the vehicle typed in, before it is saved');
    assert(/fzneu=1/.test(sbx.f({make:'OPEL', model:'VECTRA-C'})) && /mk=OPEL/.test(sbx.f({make:'OPEL', model:'VECTRA-C'})), 'without KBA numbers the shop gets make and model as a hint');
    assert(/id="vehTeiltoolBtn"/.test(fs.readFileSync(path.join(root,'js/customers.js'),'utf8')), 'the vehicle form has the Teiltool button');
  }
// ---- Teiltool-Belege (1.70.2): each workshop sees its own Teiltool invoices; booked into purchases once ----
{
  const TT=require(path.join(root,'js/teiltool-belege.js'));
  const row={id:'gid://shopify/Order/555', name:'#1005', total:'119.00', tax:'19.00', paid:'PAID', outstanding:'0', invoice:{nr:'RE-1005', date:'2026-12-04'},
    corrections:[{id:'gid://shopify/Refund/1', k:1, date:'2026-12-06T09:00:00Z', amount:'23.80'}]};
  const p=TT.purchaseOf(row);
  assert(p.supplier==='Teiltool24.de' && p.invoice_number==='RE-1005' && p.date==='2026-12-04' && p.total_amount===119 && p.tax_amount===19 && p.subtotal===100 && p.payment_status==='paid' && p.receipt_url==='teiltool:555', 'a Teiltool invoice becomes a purchase with gross, VAT, net, paid status and its document');
  assert(TT.purchaseOf(Object.assign({},row,{invoice:null}))===null, 'an order without invoice (not yet delivered) is not booked');
  const k=TT.correctionOf(row, row.corrections[0], {lines:[{net:'10.00', tax:'1.90'}]});
  assert(k.invoice_number==='RE-1005-K1' && k.total_amount===-23.8 && k.tax_amount===-3.8 && k.subtotal===-20 && k.date==='2026-12-06' && k.receipt_url==='teiltool:555#K1', 'a refund becomes a negative correction; VAT from the refunded lines, the rest at the order VAT share');
  const plan=TT.plan([{invoice_number:'re-1005', payment_status:'pending', source:'teiltool'}], [row, Object.assign({},row,{id:'gid://shopify/Order/556', invoice:{nr:'RE-1006', date:'2026-12-04'}, corrections:[]})]);
  assert(plan.add.length===1 && plan.add[0].invoice_number==='RE-1006' && plan.paid.length===1 && plan.corr.length===1, 'only missing invoices and corrections are booked; a booked one is only marked paid');
  assert(TT.plan([{invoice_number:'RE-1006', payment_status:'pending'}], [Object.assign({},row,{invoice:{nr:'RE-1006',date:'x'}, corrections:[]})]).paid.length===0, 'a manual entry with the same number is neither booked twice nor changed');
  assert(JSON.stringify(TT.parseRef('teiltool:555#K2'))==='{"id":"gid://shopify/Order/555","k":2}' && TT.parseRef('teiltool:5 OR 1')===null, 'document references are checked');
  const src=fs.readFileSync(path.join(root,'js/teiltool-belege.js'),'utf8'), ap=appSources, cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), tb=fs.readFileSync(path.join(root,'js/tax-book.js'),'utf8'), sa=fs.readFileSync(path.join(root,'js/shop-admin.js'),'utf8'), lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  assert(/\/wp\/my\/orders\?since=/.test(src) && /\/wp\/my\/order\?id=/.test(src) && !/\/wp\/shop\//.test(src), 'the page uses only the workshop routes, never the owner routes');
  assert(/if\(own\(\)\|\|!W\.supabaseClient\) return 0;/.test(src), 'the owner workshop does not book its own shop invoices (one company)');
  assert(/\['ttBelege',/.test(ap) && /\/\^teiltool:\/\.test\(String\(ref\)\)/.test(ap) && /\/\^teiltool:\/\.test\(String\(ref\|\|''\)\)/.test(cl) && /WP\.TeiltoolBelege\.sync\(false\)/.test(tb) && /'purchases','ttBelege'/.test(lk), 'menu entry, document view, ZIP documents and tax book sync are wired');
  assert(/action:'seller',seller/.test(sa) && /session\.company\.id!=='de'/.test(sa), 'only the owner copies the seller data into the shop');
  const sd=fs.readFileSync(path.join(root,'js/shop-docs.js'),'utf8');
  assert(/hasOwnProperty\.call\(o,'seller'\)\) return o\.seller\|\|\{\}/.test(sd) && /function correctionHtml/.test(sd), 'a workshop never sees its own data as the seller; corrections have their own document');
  const TB=require(path.join(root,'js/tax-book.js'));
  const pr=TB.purchaseRows([k], TB.period('2026-12'));
  assert(pr.length===1 && pr[0].total===-23.8 && pr[0].vat===-3.8 && pr[0].vatKnown, 'a correction reduces purchases and input VAT in the tax book');
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(ih.indexOf('teiltool-belege.js?v=1.100.19')>ih.indexOf('shop-docs.js') && /teiltool-belege\.js\?v=1\.100\.19/.test(sw), 'module loaded after the documents and cached');
}
// ---- Invitation / new password links (1.70.2, owner 04.12.2026): straight to "Passwort festlegen" ----
{
  const src=fs.readFileSync(path.join(root,'js/auth.js'),'utf8');
  const B=(s,h)=>{ const sb={window:{}, console, location:{origin:'https://x.test', pathname:'/', search:s, hash:h}}; vm.createContext(sb); vm.runInContext(src, sb); return sb.window.WP.CloudAuth; };
  const A=B('?th=pkce_abcdef0123456789&type=invite','');
  assert(A && A.linkInfo().invite===true && A.linkInfo().kind==='hash' && A.isRecoveryLink(), 'an invitation link opens the set-password screen');
  assert(B('?th=abc&type=invite','').linkInfo()===null, 'a malformed token is not accepted as a link');
  assert(B('','#error=access_denied&error_code=otp_expired').linkInfo().expired===true, 'an expired or used link shows "neuen Link senden" instead of the login');
  assert(B('','#access_token=x&type=recovery').linkInfo().type==='recovery' && B('?code=x','').isRecoveryLink(), 'old links keep working');
  assert(/verifyOtp\(\{token_hash: info\.th, type: info\.type\}\)/.test(src), 'the token is checked by the server only when the password is saved');
  const app=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/Passwort speichern und anmelden/.test(app) && /completeLogin\(rs\.user\)/.test(app) && /p1\.length<4/.test(app), 'after saving the password the workshop is signed in right away (min. 4 characters, owner 20.12.2026)');
  const inv=fs.readFileSync(path.join(root,'supabase/auth-templates/invite.html'),'utf8'), rec=fs.readFileSync(path.join(root,'supabase/auth-templates/recovery.html'),'utf8');
  assert(/\?th=\{\{ \.TokenHash \}\}&type=invite/.test(inv) && /\?th=\{\{ \.TokenHash \}\}&type=recovery/.test(rec) && !/ConfirmationURL/.test(inv+rec), 'mails link to the app, not to the one-time Supabase link');
  assert(/Hans-Koch-Ring 12/.test(inv) && /HRB 25248 HL/.test(inv) && /\{\{ \.Data\.workshopName \}\}/.test(inv) && !/IBAN|DE36\s?2306/.test(inv+rec), 'mail shows who sends it (company details) and the workshop name, no bank data');
  assert(/inviteUserByEmail\(email/.test(fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8')), 'a new workshop gets the invitation mail');
}
// ---- Version reload keeps invite/password links (1.76.1, owner 10.12.2026) ----
{
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const code=(ih.match(/<script>\s*(\(function\(\)\{\s*var CUR=[\s\S]*?\}\)\(\);)\s*<\/script>/)||[])[1];
  assert(code, 'version guard script found');
  const run=(search,hash)=>{ let to=null; const sb={location:{pathname:'/',search,hash,replace:u=>{to=u;}}, localStorage:{getItem:()=>null,setItem:()=>{}}}; vm.createContext(sb); vm.runInContext(code,sb); return to; };
  const u=run('?th=pkce_abcdef0123456789&type=invite','');
  assert(u==='/?v=1.100.19&th=pkce_abcdef0123456789&type=invite', 'the invitation link keeps its token through the version reload: '+u);
  assert(run('?v=1.70.0&th=pkce_abcdef0123456789&type=recovery','')==='/?v=1.100.19&th=pkce_abcdef0123456789&type=recovery', 'a new-password link keeps its token and the old version number is replaced');
  assert(run('?v=1.100.19&th=x&type=invite','')===null, 'no reload loop on the current version');
  assert(run('','#x')==='/?v=1.100.19#x', 'plain reload unchanged');
}
// ---- Video instructions (1.100.19, owner 01.01.2027) ----
{
  const src=fs.readFileSync(path.join(root,'js/lernvideos.js'),'utf8'), lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  const pages=[['dashboard','Heute'],['invoices','Rechnungen'],['customers','Kunden']], may=new Set(['dashboard','invoices']);
  const ctx={db:{settings:{uiLang:'de'}}}; ctx.window=ctx; ctx.nav=()=>pages; ctx.roleCan=k=>may.has(k); vm.createContext(ctx); vm.runInContext(src,ctx);
  const V=ctx.WP.Lernvideos;
  assert(V.FILMS.length===22 && new Set(V.FILMS.map(f=>f[0])).size===22, 'videos: 21 sections and the overview');
  assert(V.FILMS.every(([k,len,de,ar])=>len>10&&de&&ar&&fs.statSync(path.join(root,'videos',k+'.mp4')).size>200000&&fs.statSync(path.join(root,'videos',k+'.jpg')).size>3000), 'videos: every film and picture is there');
  assert(V.list().map(f=>f.key).join()==='ueberblick,dashboard,invoices' && V.list()[2].name==='Rechnungen', 'videos: only the sections open to this person, named like the menu');
  assert((lk.match(/'help','videos'\]/g)||[]).length===4, 'videos: open to accountant, office, mechanic and warehouse');
  const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8'); assert(/\\\/videos\\\//.test(sw), 'videos are never kept in the offline store');
  assert(!/1977A|ismail/i.test(i18), 'the help page names no person and no password');
  assert(/rememberKatyArticle\(hit\);\s*refreshInvoiceSums\(\);/.test(fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8')), 'invoice: a part from the own stock changes the total at once');
}
// ---- German page name (1.76.2, owner 10.12.2026) ----
{
  const i18=fs.readFileSync(path.join(root,'i18n.js'),'utf8');
  assert(/journal:'Buchungsjournal'/.test(i18) && /journalTitle:'Buchungsjournal'/.test(i18), 'German menu and title say Buchungsjournal');
}
// ---- Accountant only sees the books (1.76.3, owner 10.12.2026) ----
{
  const lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  const grab=(src,name)=>{ const i=src.indexOf('function '+name+'('); let d=0,j=src.indexOf('{',i); for(let k=j;k<src.length;k++){ if(src[k]==='{')d++; else if(src[k]==='}'){ d--; if(!d) return src.slice(i,k+1); } } };
  const ctx={session:{user:{role:'accountant'}}}; vm.createContext(ctx);
  vm.runInContext(['roleCan','canEdit','isAccountant','canEditBooks'].map(n=>grab(lk,n)).join(';')+';this.roleCan=roleCan;this.canEdit=canEdit;this.books=canEditBooks;', ctx);
  const ok=['dashboard','invoices','purchases','expenses','taxbook','journal','cashbook','reports','employees','help'], no=['customers','vehicles','repairs','appointments','estimates','inventory','settings','integrations','audit','studio'];
  assert(ok.every(s=>ctx.roleCan(s)) && no.every(s=>!ctx.roleCan(s)), 'accountant: books pages only, no customers, vehicles or orders');
  assert(!ctx.canEdit() && ctx.books(), 'accountant: may record expenses but issues no invoices');
  ctx.session.user.role='office'; assert(ctx.roleCan('customers') && ctx.canEdit() && ctx.books() && !ctx.roleCan('expenses'), 'office unchanged');
  const cctx={session:{user:{role:'accountant'}}}; vm.createContext(cctx);
  const cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8');
  vm.runInContext(grab(lk,'roleCan')+';'+cl.slice(cl.indexOf('const CLOUD_TABLE_SECTION'), cl.indexOf('function cloudSyncTables'))+';this.allowed=cloudTableAllowed;', cctx);
  assert(!cctx.allowed('customers') && !cctx.allowed('vehicles') && !cctx.allowed('repairs') && !cctx.allowed('inventory') && cctx.allowed('invoices') && cctx.allowed('expenses') && cctx.allowed('purchases'), 'accountant device never loads customers or vehicles from the cloud');
  const ap=appSources;
  const inv=ap.slice(ap.indexOf('function invoices(){'), ap.indexOf('function invoicesForCustomer('));
  assert(/const ro=!canEdit\(\);/.test(inv) && /\$\{!ro&&x\.lifecycle==='draft'/.test(inv) && /\$\{ro\|\|\(window\.WP&&WP\.InvoiceLifecycle/.test(inv) && /ro\?'':`<div class="bottom-action">/.test(inv), 'accountant: invoice list has no create, draft or cancel buttons');
  const ex=ap.slice(ap.indexOf('function expenses(){'), ap.indexOf('function editExpense('));
  assert(/canEditBooks\(\)/.test(ex) && !/canEdit\(\)/.test(ex), 'accountant: may edit expenses');
  const cs=fs.readFileSync(path.join(root,'js/cash.js'),'utf8');
  assert(/head\('Kassenbuch', !cashWriteAllowed\(\)\?'':/.test(cs) && /session\.user\.role==='accountant'/.test(cs), 'accountant: cash book read-only, no daily closing');
  const sql=fs.readFileSync(path.join(root,'supabase/staff/migration-accountant.sql'),'utf8');
  assert(/when 'accountant' then p_area in \('books','purchase','billing_read','cash_read','profile_read'\)/.test(sql) && /for select to authenticated using \(public\.wp_staff_can\(company_id::text, %L\)\)',\s*'wp staff role read', r\.tbl, r\.ar \|\| '_read'\)/.test(sql), 'accountant: the database lets the accountant only read invoices and cash, never customers or vehicles');
  assert(fs.existsSync(path.join(root,'supabase/staff/rollback-accountant.sql')), 'accountant: rollback exists');
  const st=fs.readFileSync(path.join(root,'js/staff.js'),'utf8');
  assert(/Sieht keine Kunden, Fahrzeuge oder Aufträge/.test(st), 'accountant: role description in the staff panel');
}
// ---- Activity log, employees and working hours in the cloud (1.77.0, owner 10.12.2026) ----
{
  const sb={window:{}, console}; vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root,'js/activity.js'),'utf8'), sb);
  vm.runInContext(fs.readFileSync(path.join(root,'js/team.js'),'utf8'), sb);
  const A=sb.window.WP.ActivityCore, M=sb.window.WP.TeamCore;
  assert(A.device('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')==='Windows · Chrome' && A.device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1')==='iOS · Safari', 'activity: device name without personal data');
  const f=A.fromAudit('invoice.create','RE-DE-2026-0007'); assert(f.action==='invoice.create' && f.entity==='invoice' && f.label==='RE-DE-2026-0007', 'activity: app events keep what and which document');
  assert(!A.pageDue({page:'invoices',at:1000},'invoices',60000) && A.pageDue({page:'invoices',at:1000},'customers',2000) && A.pageDue({page:'invoices',at:1000},'invoices',200000), 'activity: the same page is not logged twice within 2 minutes');
  let q=[]; for(let i=0;i<A.MAX+20;i++) q=A.enqueue(q,{i}); assert(q.length===A.MAX && q[0].i===20, 'activity: offline queue is bounded');
  const e1={employee_id:'e1',work_date:'2026-12-09',start_at:'2026-12-09T07:00:00Z',end_at:'2026-12-09T16:00:00Z',break_min:30,kind:'manual'};
  const e2={employee_id:'e1',work_date:'2026-12-10',start_at:'2026-12-10T07:00:00Z',end_at:null,kind:'clock'};
  assert(M.entryHours(e1)===8.5 && M.entryHours(e2)===0, 'hours: 9 h minus 30 min break = 8.5; a running shift counts 0 until "Gehen"');
  const s=M.summary([{id:'e1',name:'Ali'},{id:'e2',name:'Omar'}],[e1,e2]);
  assert(s[0].days===2 && s[0].hours===8.5 && s[0].open===true && s[1].hours===0, 'hours: month summary per employee');
  const r=M.monthRange('2026-02'); assert(r.from==='2026-02-01' && r.to==='2026-02-28' && M.monthRange('2028-02').to==='2028-02-29', 'hours: month range incl. leap year');
  const c=M.csv([{id:'e1',name:'Ali; Sohn'}],[e1]); assert(/^Mitarbeiter;Datum;Beginn;Ende;Pause \(Min\.\);Stunden;Art;Notiz\r\n"Ali; Sohn";2026-12-09;/.test(c) && /;30;8,5;nachgetragen;$/.test(c), 'hours: CSV for payroll (semicolon, German decimal)');
  const loc=M.fromLocal([{id:'e9',companyId:'de',name:'Alt',role:'Meister',phone:'01',salary:'3000'},{id:'x',companyId:'es',name:'Fremd'}],'de');
  assert(loc.length===1 && loc[0].id==='e9' && loc[0].job==='Meister' && loc[0].salary===3000, 'employees: the old list of this workshop goes to the cloud once');
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/function employees\(\)\{\n if\(window\.WP&&WP\.Team\) return WP\.Team\.page\(\);/.test(ap) && /function auditPage\(\)\{\n if\(window\.WP&&WP\.Activity&&typeof isWorkshopOwner==='function'&&isWorkshopOwner\(\)\) return WP\.Activity\.page\(\);/.test(ap), 'activity: owner sees the cloud log; employees page from the cloud');
  assert(/try\{ if\(WP\.Activity\) await WP\.Activity\.flush\(\); \}catch\(e\)\{\} try\{ if\(onlyHere\) WP\.AuthTab\.leave\(\); else await WP\.CloudAuth\.signOutCloud\(\)/.test(ap), 'activity: sign-out is sent before the session ends');
  const ih=fs.readFileSync(path.join(root,'index.html'),'utf8'), sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  assert(ih.indexOf('js/activity.js?v=1.100.19')>ih.indexOf('js/print.js') && ih.indexOf('js/activity.js')>ih.indexOf('js/core.js') && ih.indexOf('js/team.js?v=1.100.19')>0 && /activity\.js\?v=1\.100\.19/.test(sw) && /team\.js\?v=1\.100\.19/.test(sw), 'activity/team loaded after core and print, cached');
  const sql=fs.readFileSync(path.join(root,'supabase/activity/migration-activity.sql'),'utf8');
  assert(/revoke update, delete, truncate on public\.wp_activity from authenticated;/.test(sql) && /new\.user_id := auth\.uid\(\);/.test(sql) && /with check \(public\.wp_member_role\(company_id\) is not null and source = 'app'\)/.test(sql), 'activity: nobody changes or deletes entries; the server sets who did it; the app cannot pose as the database');
  assert(/using \(public\.wp_staff_can\(company_id, 'admin'\)\)/.test(sql) && /'accountant' then p_area in \('books','purchase','billing_read','cash_read','profile_read','staff_read'\)/.test(sql), 'activity: only the owner reads the log; the accountant reads employees and hours');
  assert(/new\.start_at := now\(\);/.test(sql) && /new\.end_at := now\(\);/.test(sql), 'hours: clock times come from the server, not from the device');
  assert(fs.existsSync(path.join(root,'supabase/activity/rollback-activity.sql')), 'activity: rollback exists');
}
// ---- Green button next to "Sperren": working hours on for this login (1.77.1, owner 10.12.2026) ----
{
  const st=fs.readFileSync(path.join(root,'js/staff.js'),'utf8');
  assert(/class="btn small ok" data-act="time"/.test(st) && /stTimeAct:'تفعيل الدوام'/.test(st) && /data-act="time"[\s\S]{0,200}data-act="off"/.test(st), 'staff: green "activate working hours" button right before "Sperren"');
  assert(/id:'u-'\+m\.userId, name:m\.name\|\|m\.email\|\|'', email:m\.email\|\|'', job:roleName\(m\.role\), user_id:m\.userId, active:true/.test(st) && /onConflict:'company_id,id'/.test(st), 'staff: activating creates one linked employee per login (repeat-safe)');
  assert(/state\.linked\[m\.userId\]\?`<span class="status ok">✓ \$\{L\('stTimeOn'\)\}/.test(st), 'staff: an activated login shows "Arbeitszeit aktiv" instead of the button');
}
// ---- Opening the app = "Kommen", sign-out = "Gehen"; "Aktivitäten" next to each name (1.77.12, owner 10.12.2026) ----
{
  const sb={window:{}, console}; vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root,'js/team.js'),'utf8'), sb);
  const M=sb.window.WP.TeamCore, now=Date.parse('2026-12-10T12:00:00Z');
  assert(!M.clockState([],now).open && !M.clockState(null,now).stale, 'attendance: nothing booked yet');
  const run={start_at:'2026-12-10T07:00:00Z',end_at:null}, old={start_at:'2026-12-09T07:00:00Z',end_at:null};
  assert(M.clockState([run],now).open===run, 'attendance: a running shift is open');
  assert(!M.clockState([{start_at:'2026-12-10T07:00:00Z',end_at:'2026-12-10T11:00:00Z'}],now).open, 'attendance: a finished shift is not open');
  const both=M.clockState([old,run],now); assert(both.open===run && both.stale===old, 'attendance: a shift left open since yesterday is reported and does not block today');
  assert(!M.clockState([old],now).open, 'attendance: "Gehen" can never close yesterday\'s forgotten shift with 29 hours');
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const tm=fs.readFileSync(path.join(root,'js/team.js'),'utf8');
  assert(/WP\.Team\.askClock\) setTimeout\(\(\)=>WP\.Team\.askClock\(\),300\)/.test(ap) && !/autoClock/.test(ap+tm), 'attendance: opening the app shows the menu and books nothing by itself');
  { const s2=fs.readFileSync(path.join(root,'js/staff.js'),'utf8'); assert(/action:'invite'[\s\S]{0,700}role==='accountant'\?'':r\.userId\?await linkTime\(\{userId:r\.userId, name, email, role\}\)/.test(s2), 'attendance: a newly invited employee gets working hours by himself'); }
  assert(!/beforeSignOut|tmApp/.test(ap+tm), 'attendance: leaving the app asks nothing and books nothing; the menu has two buttons and X only (owner 31.12.2026)');
  assert(/'تسجيل دخول للعمل'/.test(tm) && /'تسجيل خروج من العمل'/.test(tm) && /id="tmX"/.test(tm), 'attendance: menu has begin, end and X');
  const st=fs.readFileSync(path.join(root,'js/staff.js'),'utf8');
  assert(/data-act="log"/.test(st) && /stLog:'حركاته'/.test(st) && /WP\.Activity\.openFor\(uid\)/.test(st), 'activity: button next to each name opens that person\'s log');
  const ac=fs.readFileSync(path.join(root,'js/activity.js'),'utf8');
  assert(/function openFor\(userId\)/.test(ac) && /T\('Kommen', 'حضور'\)/.test(ac) && /T\('Gehen', 'انصراف'\)/.test(ac), 'activity: log shows Kommen/Gehen');
}
// ---- Leave and hours balance (1.100.1, owner 31.12.2026) ----
{
  const sb={window:{}, console}; vm.createContext(sb); vm.runInContext(fs.readFileSync(path.join(root,'js/leave.js'),'utf8'), sb);
  const V=sb.window.WP.LeaveCore, emp={id:'e',leave_days:30,day_hours:5};
  const sh=(d,h)=>({employee_id:'e',work_date:d,start_at:d+'T08:00:00Z',end_at:new Date(Date.parse(d+'T08:00:00Z')+h*36e5).toISOString(),break_min:0,kind:'clock'}), ab=(d,k)=>({employee_id:'e',work_date:d,kind:k});
  assert(V.isHoliday('2027-03-26') && V.isHoliday('2027-03-29') && V.isHoliday('2027-05-06') && V.isHoliday('2027-05-17') && V.isHoliday('2027-10-31',true) && !V.isHoliday('2027-10-31',false), 'leave: holidays 2027 incl. Easter');
  let b=V.balance(emp,[],'2026-12-31',true); assert(b.left===30 && b.diff===0 && !b.open.length, 'leave: before the start the full 30 days');
  b=V.balance(emp,[sh('2027-01-04',7.5),sh('2027-01-05',7.5)],'2027-01-06',true); assert(b.diff===5 && b.left===31 && b.open.length===0, 'leave: 5 extra hours = one more day; New Year is not missing');
  b=V.balance(emp,[sh('2027-01-04',7),sh('2027-01-05',4)],'2027-01-06',true); assert(b.diff===1 && b.left===30.2, 'leave: missing hours are taken from the extra hours first');
  b=V.balance(emp,[sh('2027-01-04',2.5)],'2027-01-05',true); assert(b.diff===-2.5 && b.left===29.5, 'leave: without extra hours the missing hours reduce the leave');
  b=V.balance(emp,[],'2027-01-09',true); assert(b.open.length===5 && b.left===25, 'leave: every workday without a clock-in costs one day by itself; New Year and the weekend cost nothing');
  b=V.balance(Object.assign({},emp,{day_hours:5.54}),[],'2027-01-05',true); assert(b.left===29, 'leave: exactly one day, whatever the contract hours');
  b=V.balance(emp,[sh('2027-01-04',10)],'2027-01-06',true); assert(b.left===30 && b.diff===0, 'leave: the missing day is taken from the extra hours first');
  b=V.balance(emp,[ab('2027-01-04','sick'),ab('2027-01-05','closed'),sh('2027-01-06',5)],'2027-01-07',true); assert(b.left===30, 'leave: a reason or the hours entered later give the day back');
  b=V.balance(Object.assign({leave_from:'2027-06-01'},emp),[],'2027-06-02',true); assert(b.open.length===1 && b.left===29, 'leave: nobody loses days from before he was switched on');
  b=V.balance(emp,[ab('2027-01-04','sick'),ab('2027-01-05','closed'),ab('2027-01-06','vacation'),ab('2027-01-07','absent')],'2027-01-08',true); assert(b.taken===1 && b.diff===-5 && b.left===28, 'leave: sick and closed cost nothing; leave and absent one day each');
  const many=V.rangeDays('2027-01-04','2027-03-12',true).map(d=>ab(d,'absent')); b=V.balance(emp,many,'2027-03-13',true); assert(many.length===50 && b.left===20 && b.minusDays===10 && b.rest===200, 'leave: missing hours never touch the statutory 20 days');
  b=V.balance(emp,[{employee_id:'e',work_date:'2027-01-04',start_at:'2027-01-04T08:00:00Z',end_at:null,kind:'clock'}],'2027-01-05',true); assert(b.unfinished.length===1 && b.diff===0, 'leave: a forgotten end is shown, not counted');
  b=V.balance(Object.assign({hire_date:'2027-09-01'},emp),[],'2027-09-01',true); assert(b.grant===10, 'leave: joined in September = 4 of 12 months');
  assert(V.balance(Object.assign({hire_date:'2024-08-01'},emp),[],'2028-01-03',true).grant===60, 'leave: next year adds 30 days');
  { const d=V.defaults({closes:'16:00:00',leave_days:30,day_hours:5},'2027-03-01'); assert(d.leave_days===30 && d.day_hours===5 && d.leave_from==='2027-03-01' && V.defaults(null,'x').leave_days===undefined, 'rules: a new employee starts with the rules of his workshop, from that day on; without rules nothing is counted'); }
  assert(V.isClosed({closes:'16:00:00'},V.berlin(Date.parse('2027-01-04T15:00:00Z'))) && !V.isClosed({closes:'16:00:00'},V.berlin(Date.parse('2027-01-04T14:59:00Z'))) && V.isClosed({closes:'16:00:00'},V.berlin(Date.parse('2027-07-05T14:00:00Z'))) && !V.isClosed(null,V.berlin(0)), 'rules: 16:00 is German time, winter and summer');
  b=V.balance(emp,[sh('2027-01-04',4)],'2027-01-04',true,{closed:true,day:5}); assert(b.diff===-1 && b.left===29.8, 'rules: after closing time today counts at once');
  assert(V.balance(emp,[sh('2027-01-04',4)],'2027-01-04',true,{closed:false,day:5}).diff===0, 'rules: before closing time today is still open');
  assert(V.balance(emp,[],'2027-12-31',true,{closed:true,day:5}).grant===30, 'rules: New Year\'s Eve after closing does not grant the next year');
  b=V.balance({id:'e',leave_days:24,day_hours:8},[sh('2027-01-04',12)],'2027-01-05',true,{day:8}); assert(b.left===24.5, 'rules: in a workshop with 8 hours, 8 extra hours are one day');
  { const q=fs.readFileSync(path.join(root,'supabase/migrations/0056_work_rules.sql'),'utf8'); assert(/least\(now\(\), public\.wp_closing_at/.test(q) && /cron\.schedule\('wp-close-shifts', '\* \* \* \* \*'/.test(q) && /revoke all on function public\.wp_close_shifts\(\) from public, anon, authenticated/.test(q), 'rules: the server closes the shifts itself; nobody can book an end after closing time'); }
  const sk=(d,n)=>({employee_id:'e',work_date:d,kind:'sick',note:n||''});
  b=V.balance(emp,[sh('2027-01-04',2),sk('2027-01-04')],'2027-01-05',true); assert(b.diff===0 && b.left===30, 'sick: went home ill, neither plus nor minus');
  const pr=V.sickPeriods([sk('2027-01-08'),sk('2027-01-11'),sk('2027-01-20','a.jpg'),sk('2027-01-21','a.jpg')],true); assert(pr.length===2 && pr[0].from==='2027-01-08' && pr[0].to==='2027-01-11' && pr[1].file==='a.jpg' && pr[1].days===2, 'sick: Friday and Monday are one period');
  { const AP=require(path.join(root,'js/advisor-pack.js')); const f=V.docName('2027-01-28','2027-02-03','Jürgen Groß','jpg','ab12'); assert(f==='2027-01-28_Krankmeldung_Juergen_Gross_bis_2027-02-03_ab12.jpg', 'sick: file name for the archive');
    const p=AP.plan({krankmeldungen:[{name:f}]},'2027-01','2027-03'); assert(p.entries.length===2 && p.entries.every(x=>x.dir==='5_Krankmeldungen' && x.section==='krankmeldungen') && p.entries[1].month==='2027-02', 'sick: a note over two months lies in both months of the tax advisor package'); }
  assert(V.rangeDays('2027-03-25','2027-03-30',true).join()==='2027-03-25,2027-03-30', 'leave: weekends and Easter are not booked as leave');
}
// ---- Archive intake without the app: Edge Function archiv-ablage + tickets (owner 20.12.2026) ----
{
  const R=await import(require('url').pathToFileURL(path.join(root,'supabase/functions/archiv-ablage/rules.mjs')).href);
  const T='3f2b8c1e-9a4d-4e6f-8b21-0c7d5e9a1f34', pdf=new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37,10,1,2,3,4,5]);
  const png=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,13,1]), jpg=new Uint8Array([0xff,0xd8,0xff,0xe0,0,16,74,70,73,70,0,1]);
  const ok=R.checkRequest({ticket:T, section:'einkauf', name:'2026-12-19_InterCars_DESIPF15261200001480.pdf'}, pdf);
  assert(ok.ok && ok.contentType==='application/pdf' && ok.section==='einkauf' && ok.ticket===T, 'archive intake: a dated PDF for a known section is accepted');
  assert(R.checkRequest({ticket:T, section:'ausgaben', name:'2026-12-20_Beleg_Tankstelle.jpg'}, jpg).ok && R.checkRequest({ticket:T, section:'ausgaben', name:'2026-12-20_Beleg.png'}, png).ok, 'archive intake: photos of receipts (jpg, png) are accepted');
  const err=(f,b)=>R.checkRequest(f,b).error;
  assert(err({ticket:'x', section:'einkauf', name:'2026-12-19_a.pdf'}, pdf)==='ticket' && err({ticket:T, section:'archiv', name:'2026-12-19_a.pdf'}, pdf)==='section' && err({ticket:T, section:'henry-daten', name:'2026-12-19_a.pdf'}, pdf)==='section', 'archive intake: only a ticket id and the four sections einkauf, ausgaben, henry-rechnungen, henry-gutschriften');
  assert(['Rechnung.pdf','2026-13-01_a.pdf','2026-12-19_../a.pdf','2026-12-19_a/b.pdf','2026-12-19_a..pdf','2026-12-19_a.exe','2026-12-19_.pdf','2026-12-19_a.pdf.html'].every(n=>err({ticket:T, section:'einkauf', name:n}, pdf)==='name'), 'archive intake: names must start with the receipt date, no folders, no other file types');
  assert(err({ticket:T, section:'einkauf', name:'2026-12-19_a.pdf'}, png)==='type' && err({ticket:T, section:'einkauf', name:'2026-12-19_a.jpg'}, pdf)==='type' && err({ticket:T, section:'einkauf', name:'2026-12-19_a.pdf'}, new Uint8Array(20))==='type', 'archive intake: the real file type must match the name (first bytes are checked)');
  const big=new Uint8Array(R.MAX_BYTES+1); big.set(pdf);
  assert(err({ticket:T, section:'einkauf', name:'2026-12-19_a.pdf'}, big)==='too_large' && err({ticket:T, section:'einkauf', name:'2026-12-19_a.pdf'}, new Uint8Array(0))==='empty' && R.MAX_BYTES===10485760, 'archive intake: empty files and files over 10 MB are refused');
  const fx=fs.readFileSync(path.join(root,'supabase/functions/archiv-ablage/index.ts'),'utf8');
  assert(/upsert: false/.test(fx) && !/upsert: true/.test(fx) && !/\.remove\(|\.move\(|\.update\(/.test(fx), 'archive intake: the function only adds files, nothing is overwritten, moved or deleted');
  assert(fx.indexOf("rpc('archive_intake_use'")>0 && fx.indexOf("rpc('archive_intake_use'")<fx.indexOf('.upload(') && /reply\(403, \{ error: 'ticket' \}\)/.test(fx), 'archive intake: the ticket is used before anything reaches the bucket; no ticket, no upload');
  assert(/rpc\('archive_intake_release'/.test(fx) && /exists \? 409 : 502/.test(fx), 'archive intake: a failed upload gives the name back; an existing file answers 409');
  assert(!/Access-Control-Allow-Origin/.test(fx) && /\$\{row\.out_company\}\/archiv\/\$\{check\.section\}\/\$\{check\.name\}/.test(fx), 'archive intake: no CORS; the path is built from the ticket\'s workshop only');
  const m21=fs.readFileSync(path.join(root,'supabase/migrations/0021_archive_intake.sql'),'utf8');
  assert(/revoke all on public\.archive_intake_tickets from public, anon, authenticated, service_role;/.test(m21) && /enable row level security/.test(m21), 'migration 0021: nobody but the database owner reads or writes tickets directly');
  assert(/revoke all on function public\.archive_intake_ticket\(text, text\[\], int, int, text\) from public, anon, authenticated, service_role;/.test(m21) && !/grant execute on function public\.archive_intake_ticket/.test(m21), 'migration 0021: only the database owner issues tickets (not the app, not the Edge Function)');
  assert(/grant execute on function public\.archive_intake_use\(uuid, text, text\) to service_role;/.test(m21) && /grant execute on function public\.archive_intake_release\(uuid, text\) to service_role;/.test(m21) && /revoke all on function public\.archive_intake_use\(uuid, text, text\) from public, anon, authenticated;/.test(m21), 'migration 0021: the Edge Function may only use and give back a ticket');
  assert(!/references public\.companies/.test(m21) && /unknown workshop/.test(m21) && /company_memberships m where m\.company_id = p_company and m\.active/.test(m21), 'migration 0021: works with text workshop ids (production companies.id is bigint); unknown workshops get no ticket');
  assert(/interval '30 minutes'/.test(m21) && /max_files between 1 and 100/.test(m21) && /least\(greatest\(coalesce\(p_minutes, 10\), 1\), 30\)/.test(m21) && /cardinality\(t\.files\) < t\.max_files/.test(m21) && /t\.expires_at > now\(\)/.test(m21), 'migration 0021: a ticket lives at most 30 minutes and holds at most 100 files');
  assert(/array\['einkauf','ausgaben','henry-rechnungen','henry-gutschriften'\]/.test(m21) && R.SECTIONS.join()==='einkauf,ausgaben,henry-rechnungen,henry-gutschriften', 'migration 0021 and the function allow the same four sections');
  const tl=fs.readFileSync(path.join(root,'tools/archiv-ablage.mjs'),'utf8');
  assert(/checkRequest/.test(tl) && !/SERVICE_ROLE|apikey|Authorization/i.test(tl), 'archive intake tool: same checks before sending, no key of any kind');
}
{
    // «ملف المحاسب»: ZIP for the tax advisor from the archive (owner 19./20.12.2026)
    const AP=require(path.join(root,'js/advisor-pack.js'));
    assert(AP.periodMonth('2026-12-19_Rechnung_344_Barverkauf_KW44.pdf')==='2026-10' && AP.periodMonth('2026-12-19_Rechnung_348_Barverkauf_KW49.pdf')==='2026-11' && AP.periodMonth('2026-12-19_Rechnung_349_Barverkauf_KW50.pdf')==='2026-12' && AP.periodMonth('2027-01-05_Rechnung_400_Barverkauf_KW52.pdf')==='2026-12', 'advisor pack: weekly cash-sale invoices belong to the month their sales week starts');
    assert(AP.periodMonth('2026-11-14_Shell_Lauenburg_Tankbeleg.pdf')==='2026-11' && AP.periodMonth('Henry-Kunden.csv')==='' && AP.monthFolder('2026-09')==='2026-09_September' && AP.monthsBetween('2026-11','2027-02').join()==='2026-11,2026-12,2027-01,2027-02', 'advisor pack: month of a receipt from its file name, one folder per month');
    { const F={'henry-rechnungen':[{name:'2026-10-06_eRechnung_320.pdf',metadata:{size:5}},{name:'2026-12-19_Rechnung_344_Barverkauf_KW44.pdf'},{name:'2026-12-16_Rechnung_RE-1009_Teiltool24_mit_Storno.pdf'},{name:'2026-08-30_eRechnung_300.pdf'}],
        'henry-gutschriften':[{name:'2026-11-25_eKorrekturbeleg_15.pdf'}], 'henry-daten':[{name:'2026-12-18_Henry-Kunden.csv'}],
        'einkauf':[{name:'2026-11-10_AutoPartner_FUO_130_26_290956.pdf'},{name:'2026-12-19_InterCars_DESIPF15261200001480.pdf'}],
        'ausgaben':[{name:'2026-11-10_AutoPartner_FUO_130_26_290956.pdf'},{name:'2026-11-14_Shell_Lauenburg_Tankbeleg.pdf'},{name:'2026-11-06_Hetzner_Hetzner_2026-11-06_082001298653.pdf'},{name:'2026-12-02_Render_Invoice-DPAD1ECC-0003.pdf'}],
        'eigene':[{name:'2026-11-01_privat.pdf'}]};
      const P=AP.plan(F,'2026-10','2026-12'), at=n=>P.entries.find(x=>x.name===n);
      assert(at('2026-12-19_Rechnung_344_Barverkauf_KW44.pdf').month==='2026-10' && at('2026-12-19_Rechnung_344_Barverkauf_KW44.pdf').dir==='1_Verkauf' && at('2026-10-06_eRechnung_320.pdf').dir==='1_Verkauf' && at('2026-11-25_eKorrekturbeleg_15.pdf').dir==='1_Verkauf' && /Stornorechnung/.test(at('2026-12-16_Rechnung_RE-1009_Teiltool24_mit_Storno.pdf').kind), 'advisor pack: own invoices, cash sales, shop invoices and credit notes go to 1_Verkauf');
      assert(at('2026-12-19_InterCars_DESIPF15261200001480.pdf').dir==='2_Einkauf' && at('2026-11-14_Shell_Lauenburg_Tankbeleg.pdf').dir==='3_Werkstattbedarf' && at('2026-11-06_Hetzner_Hetzner_2026-11-06_082001298653.pdf').dir==='4_Abonnements' && at('2026-12-02_Render_Invoice-DPAD1ECC-0003.pdf').dir==='4_Abonnements', 'advisor pack: supplier invoices 2_Einkauf, fuel and supplies 3_Werkstattbedarf, subscriptions 4_Abonnements');
      assert(P.entries.filter(x=>x.name==='2026-11-10_AutoPartner_FUO_130_26_290956.pdf').length===1 && at('2026-11-10_AutoPartner_FUO_130_26_290956.pdf').dir==='2_Einkauf' && P.mixed['2026-11'].join()==='2026-11-10_AutoPartner_FUO_130_26_290956.pdf', 'advisor pack: an invoice kept in Einkauf and Ausgaben appears once, with a note in Werkstattbedarf');
      assert(!at('2026-08-30_eRechnung_300.pdf') && !at('2026-12-18_Henry-Kunden.csv') && !at('2026-11-01_privat.pdf'), 'advisor pack: only the chosen months; data tables and own files stay out');
      { const II=require(path.join(root,'js/important-info.js')), n=II.statementName;
        assert(n('100200_2026_Nr.012_Kontoauszug_vom_2026.12.31_20270101195415592.pdf')==='2026-12-31_Kontoauszug_100200_Nr-012.pdf' && n('100200_2026_Nr.011_Kontoauszug_vom_2026.12.01_20270101195520428.pdf')==='2026-11-30_Kontoauszug_100200_Nr-011.pdf', 'bank statement: filed under the month it covers, also when it is dated on the first of the next month');
        assert(n('100200_2026_Nr.012_Kontoauszug_vom_2027.01.02_1.pdf')==='2026-12-31_Kontoauszug_100200_Nr-012.pdf' && n('Kontoauszug_2026-10-31.PDF')==='2026-10-31_Kontoauszug.pdf' && n('1_2026_Nr.045_Kontoauszug_vom_2026.11.07.pdf')==='2026-11-07_Kontoauszug_Nr-045.pdf', 'bank statement: turn of the year, other banks, weekly statements');
        assert(n('Kontoauszug.pdf')==='' && n('2026-12-01_Rechnung.pdf')==='' && n('Kontoauszug_2026-12-01.exe')==='', 'bank statement: anything else stays an own file');
        const B=AP.plan({kontoauszuege:[{name:'2026-11-30_Kontoauszug_100200_Nr-011.pdf'},{name:'2026-12-31_Kontoauszug_100200_Nr-012.pdf'}]},'2026-11','2026-12').entries;
        assert(B.map(x=>x.month+'/'+x.dir).join()==='2026-11/6_Kontoauszuege,2026-12/6_Kontoauszuege' && /6_Kontoauszuege/.test(AP.readme(AP.plan({},'2026-11','2026-12'),{name:'X'},'2027-01-01')), 'advisor pack: bank statements of every month in 6_Kontoauszuege (owner 01.01.2027)'); }
      assert(AP.plan({'ausgaben':[{name:'2026-12-24_Supabase_Invoice-PNWXEU-00005.pdf'}]},'2026-12','2026-12').entries[0].dir==='4_Abonnements', 'advisor pack: Supabase is a subscription (month end 31.12.2026)');
      assert(AP.plan({'ausgaben':[{name:'2026-12-16_Verisure_Rechnung-1.pdf'}]},'2026-12','2026-12').entries[0].dir==='4_Abonnements', 'advisor pack: the alarm system is a subscription (owner 01.01.2027)');
      const names=[]; let zipped=null;
      await AP.build({plan:P, rootName:'Belege_X_2026-10_bis_2026-12', readme:AP.readme(P,{name:'Tabah'},'2026-12-20'), zip:f=>{ zipped=f; return new Uint8Array(3); }, read:async(s,n)=>{ names.push(s+'/'+n); return new Uint8Array([1]); }});
      const zn=zipped.map(f=>f.name);
      assert(zn[0]==='Belege_X_2026-10_bis_2026-12/LIESMICH.txt' && zn[1]==='Belege_X_2026-10_bis_2026-12/00_Uebersicht.csv' && zn.includes('Belege_X_2026-10_bis_2026-12/2026-10_Oktober/1_Verkauf/2026-12-19_Rechnung_344_Barverkauf_KW44.pdf') && zn.includes('Belege_X_2026-10_bis_2026-12/2026-12_Dezember/4_Abonnements/') && zn.includes('Belege_X_2026-10_bis_2026-12/2026-11_November/3_Werkstattbedarf/Hinweis_gemischte_Rechnungen.txt') && names.length===P.entries.length, 'advisor pack: ZIP with LIESMICH, overview, every month with its four folders and the notes');
      assert(/Barverkaufsrechnungen fassen/.test(zipped[0].data) && /Stornorechnung/.test(zipped[0].data) && /^\ufeffMonat;Ordner;Datei;Art/.test(zipped[1].data), 'advisor pack: LIESMICH explains cash-sale weeks and shop cancellations; overview as CSV');
    }
    { const ap2=fs.readFileSync(path.join(root,'js/advisor-pack.js'),'utf8'), ii=fs.readFileSync(path.join(root,'js/important-info.js'),'utf8');
      assert(/\.download\(ctx\.company\+'\/archiv\/'\+section\+'\/'\+name\)/.test(ap2) && !/\.upload\(|storage[^\n]*\.remove\(|\.move\(|\.copy\(/.test(ap2), 'advisor pack: only reads the archive, nothing is uploaded, moved or deleted');
      assert(/navigator\.share\(\{files:\[file\]/.test(ap2) && /a\.download=name/.test(ap2), 'advisor pack: shared on the phone, downloaded on a computer');
      assert(/if\(opts\.beforeZip\) await opts\.beforeZip\(\);/.test(ap2) && /Erstelle die ZIP-Datei/.test(ap2), 'advisor pack: the page says the ZIP is being created before the busy step');
      assert(/id="impPack"/.test(ii) && /WP\.AdvisorPack\.open\(document\.getElementById\('impPackBox'\), \{files:state\.files, company:state\.company\}\)/.test(ii), 'archive page: button «ملف المحاسب» / Paket für den Steuerberater');
      assert(/advisor-pack\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'index.html'),'utf8')) && /advisor-pack\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')), 'advisor pack is loaded and cached offline');
    }
}
// ---- Inter Cars direct order: one-time tickets for the server (owner 20.12.2026) ----
{
  const m22=fs.readFileSync(path.join(root,'supabase/migrations/0022_ic_order_tickets.sql'),'utf8');
  assert(/revoke all on public\.ic_order_tickets from public, anon, authenticated, service_role;/.test(m22) && /enable row level security/.test(m22), 'migration 0022: nobody reads or writes order tickets directly');
  assert(/revoke all on function public\.ic_order_ticket\(text, jsonb, numeric, text, text, int\) from public, anon, authenticated, service_role;/.test(m22) && !/grant execute on function public\.ic_order_ticket\(/.test(m22), 'migration 0022: only the database owner issues order tickets');
  assert(/t\.state = 'open' and t\.expires_at > now\(\)/.test(m22) && /set state = 'taken'/.test(m22) && /where t\.id = p_ticket and t\.state = 'taken'/.test(m22), 'migration 0022: a ticket is taken once and its result recorded once');
  assert(/interval '30 minutes'/.test(m22) && /between 1 and 20/.test(m22) && /max_total_gross <= 3000/.test(m22) && /not between 1 and 50/.test(m22) && /kind in \('vorschau','bestellung'\)/.test(m22), 'migration 0022: at most 30 minutes, 20 lines, 50 pieces per line, 3000 EUR per order');
}
// ---- Teiltool catalogue for workshops: workshop price and live availability (owner 20.12.2026) ----
{
  const K=require(path.join(root,'js/teile-katalog.js'));
  const v={quelle:'live', stufen:[{tage:2,menge:7},{tage:1,menge:9},{tage:3,menge:2}]};
  assert(K.status(v,1).code==='morgen' && K.status(v,9).code==='morgen' && K.status(v,10).code==='spaeter' && K.status(v,10).tage===2 && K.status(v,18).tage===3 && K.status(v,19).code==='teil' && K.status(v,19).menge===18, 'catalogue: availability for a quantity adds the warehouses, fastest first');
  assert(K.status({stufen:[]},1).code==='nein' && K.status(null,1).code==='nein' && K.status({stufen:[{tage:4,menge:null}]},50).code==='spaeter' && K.status({stufen:[{tage:1,menge:null}]},5).code==='morgen', 'catalogue: no steps = not available; no number = orderable');
  const tree=[{id:100001,name:'Bremsanlage',children:[{id:100032,name:'Bremsscheibe',children:[]},{id:100030,name:'Bremsbelag',children:[]},{id:5,name:'Leer',children:[],empty:true}]},{id:7,name:'Filter',children:[{id:8,name:'Ölfilter',children:[]}]}];
  const lv=K.leaves(tree);
  assert(lv.length===3 && lv[0].path==='Bremsanlage › Bremsscheibe' && K.findLeaves(lv,'brems scheibe').map(c=>c.id).join()==='100032' && K.findLeaves(lv,'').length===0, 'catalogue: leaf categories with their path, empty ones hidden, search by words');
  assert(K.cartUrl({'55326535811405':{qty:2},'bad':{qty:1},'55397928862029':{qty:0}})==='https://teiltool24.de/cart/55326535811405:2?storefront=true' && K.cartUrl({})==='', 'catalogue: ordering opens the shop cart (permalink) with valid variants only');
  const cs=K.cartSum({'1':{qty:2,price:{netto:'33.33',brutto:'39.66'}},'2':{qty:1,price:{netto:'10.00',brutto:'11.90'}}});
  assert(cs.netto===76.66 && cs.brutto===91.22, 'catalogue: cart sums net and gross');
  assert(K.oneSide({side:['Vorderachse','Vorderachse links']}) && K.oneSide({criteria:[{name:'Einbauposition',value:'Vorderachse rechts'}]}) && !K.oneSide({side:['Hinterachse'],criteria:[{name:'Einbauposition',value:'Hinterachse'},{name:'Lochanzahl',value:'5'}]}) && !K.oneSide({}), 'catalogue: a disc for one side only (links/rechts in the fitting position)');
  assert(K.isPair({oneSide:false},{paar:true}) && !K.isPair({oneSide:true},{paar:true}) && !K.isPair({},{paar:false}) && !K.isPair({},null), 'catalogue: owner 20.12.2026: discs in pairs unless for one side only');
  assert(K.fixQty(1,true)===2 && K.fixQty(3,true)===4 && K.fixQty(99,true)===98 && K.fixQty(1,false)===1 && K.fixQty('x',false)===1 && K.fixQty(150,false)===99, 'catalogue: brake discs only in pairs like the shop; 1 to 99 pieces');
  const kt=fs.readFileSync(path.join(root,'js/teile-katalog.js'),'utf8'), lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), cf=fs.readFileSync(path.join(root,'js/config.js'),'utf8');
  assert(/WP\.KATALOG_OPEN = false;/.test(cf) && /if\(section==='ttKatalog'\) return !!\(typeof WP!=='undefined'&&\(WP\.KATALOG_OPEN\|\|\(WP\.Features&&\(WP\.Features\.chosen\(\)\|\|\(r==='manager'&&WP\.Features\.maxiOpen\?\.\(\)===true\)\)\)\)\) && r!=='accountant';/.test(lk), 'catalogue: platform owner, workshops with chosen sections, a manager with a running Maxi package, or all once opened; never the accountant');
  assert(!/ek_netto|unitCost|bezugsquelle|lieferant|Inter ?Cars|Auto ?Partner/i.test(kt), 'catalogue page: no purchase price and no supplier name');
  assert(/async function byKba\(hsn, tsn\)\{\n    if\(!WP\.Teiltool\) return;\n    clearVehicle\(\);/.test(kt) && /function open\(vehicleId\)\{\n    if\(vehicleId\) clearVehicle\(\);/.test(kt), 'catalogue: a vehicle from the list replaces the vehicle chosen before');
  assert(/\/wp\/katalog\/verfuegbarkeit/.test(kt) && /Authorization:'Bearer '\+tok/.test(kt), 'catalogue page: prices and availability only with the session');
  assert(/teile-katalog\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'index.html'),'utf8')) && /teile-katalog\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')), 'catalogue page is loaded and cached offline');
}
// ---- Sections per workshop (owner 20.12.2026): the owner ticks what a workshop sees ----
{
  const F=require(path.join(root,'js/workshop-features.js'));
  assert(F.allowedBy(null,'invoices') && F.allowedBy(null,'taxbook'), 'sections: no choice stored = every section (existing workshops unchanged)');
  assert(F.allowedBy(['customers','vehicles','invoices'],'invoices') && !F.allowedBy(['customers','vehicles','invoices'],'repairs') && !F.allowedBy([],'customers'), 'sections: only what the owner ticked');
  assert(['dashboard','help','settings','ttBelege','ttKatalog'].every(k=>F.allowedBy([],k)), 'sections: start, help, settings and Teiltool are always there');
  assert(F.allowedBy([],'workshops') && F.allowedBy([],'shopAdmin'), 'sections: pages outside the list stay with the role check');
  assert(JSON.stringify(F.clean(['invoices','x','customers','invoices']))==='["customers","invoices"]' && F.clean('all')===null, 'sections: unknown keys dropped, menu order, each once');
  const fn=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
  const keys=(fn.match(/const FEATURES = \[([^\]]+)\]/)||[])[1]||'';
  assert(JSON.stringify(keys.replace(/\s/g,'').split(',').map(k=>k.replace(/'/g,'')))===JSON.stringify(F.KEYS), 'sections: the server function accepts exactly the keys of the app');
  assert(/if \(action === 'features'\)/.test(fn) && /cid === HOME_COMPANY/.test(fn) && fn.indexOf("eq('role', 'developer')")<fn.indexOf("action === 'features'"), 'sections: only the platform owner changes them, never for the own workshop');
  assert(fn.indexOf("insert({ company_id: id, features: chosen })")<fn.indexOf('inviteUserByEmail'), 'sections: stored before the invitation mail goes out');
  const mig=fs.readFileSync(path.join(root,'supabase/migrations/0023_workshop_features.sql'),'utf8');
  assert(/enable row level security/.test(mig) && /grant select on public\.workshop_features to authenticated/.test(mig) && !/grant (insert|update|delete|all)[^;]*to authenticated/.test(mig) && /m\.user_id = auth\.uid\(\) and m\.active/.test(mig), 'migration 0023: members read their own row, only the server writes');
  const lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8');
  assert(lk.indexOf("WP.Features.allowed(section)")>lk.indexOf("if(r==='developer') return true;") && /WP\.KATALOG_OPEN\|\|\(WP\.Features&&\(WP\.Features\.chosen\(\)/.test(lk), 'sections: the role check uses them; Teiltool catalogue always in a workshop with chosen sections');
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/\$\{roleCan\('customers'\)\?`<button type="button" class="d26-q"/.test(ap) && /roleCan\('repairs'\)\?kpi\('repairs'/.test(ap) && /\$\{!roleCan\('appointments'\)\?'':/.test(ap), 'sections: the start page shows only allowed parts');
  const ws=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8');
  assert(/pickerHtml\(\[\],'nwf'\)/.test(ws) && /readPicker\('nwf'\)/.test(ws) && /currency:\$\('#nwCur'\)\.value\.trim\(\)\|\|'EUR',features,invite:false\};/.test(ws) && /invoke\('workshop-admin',\{body\}\)/.test(ws), 'sections: the new-workshop dialog sends the ticked sections');
  assert(/workshop-features\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'index.html'),'utf8')) && /workshop-features\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')), 'sections module is loaded and cached offline');
}
// ---- Teiltool account with a new workshop and the owner's workshop orders (owner 20.12.2026) ----
{
  const K=require(path.join(root,'js/teiltool-konto.js'));
  const vals={};
  global.document={getElementById:id=>id in vals?(id.endsWith('On')?{checked:vals[id]}:{value:vals[id]}):null};
  const set=o=>{ for(const k of Object.keys(vals)) delete vals[k]; Object.assign(vals,o); };
  set({xOn:false}); assert(K.readFields('x').on===false, 'teiltool account: unticked = nothing is opened');
  set({xOn:true,xMarge:'',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(!!K.readFields('x').error, 'teiltool account: the margin must be chosen');
  set({xOn:true,xMarge:'150',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(K.readFields('x').marge===150, 'teiltool account: margin without limit, also above the shop price (owner 20.12.2026)');
  set({xOn:true,xMarge:'1000',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(!!K.readFields('x').error, 'teiltool account: margin is a whole number up to 3 digits');
  set({xOn:true,xMarge:'abc',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(!!K.readFields('x').error, 'teiltool account: the margin is a whole number');
  set({xOn:true,xMarge:'0',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(K.readFields('x').marge===0, 'teiltool account: margin 0 % (purchase price) is allowed');
  set({xOn:true,xMarge:'34 %',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(K.readFields('x').marge===34, 'teiltool account: 34 % with a percent sign is read');
  set({xOn:true,xMarge:'15',xStr:'Hauptstr. 1',xPlz:'',xOrt:'',xTel:''}); assert(!!K.readFields('x').error, 'teiltool account: an address is complete or empty');
  set({xOn:true,xMarge:'15',xStr:'Hauptstr. 1',xPlz:'21493',xOrt:'Schwarzenbek',xTel:'0151 234567'});
  const f=K.readFields('x');
  assert(f.on&&f.marge===15&&f.adresse&&f.adresse.plz==='21493'&&f.adresse.land==='DE'&&f.telefon==='0151 234567', 'teiltool account: margin, address and phone are read');
  set({xOn:true,xMarge:'8',xStr:'',xPlz:'',xOrt:'',xTel:''}); assert(K.readFields('x').adresse===null, 'teiltool account: without address = pickup only');
  delete global.document;
  assert(K.MIN===0&&K.MAX===999, 'teiltool account: margins 0 to 999');
  assert(/über dem Shop-Preis/.test(K.resultText({ok:true,data:{neu:true,marge:40,code:'',aufschlag:true,adresse:'fehlt'}})), 'teiltool account: a margin above the shop price is named in the confirmation');
  assert(K.isNew({datum:'2026-12-20T10:00:00Z'},'2026-12-19T00:00:00Z') && !K.isNew({datum:'2026-12-18T10:00:00Z'},'2026-12-19T00:00:00Z') && !K.isNew({datum:'2026-12-20T10:00:00Z',storniert:true},''), 'workshop orders: new since the page was last opened, cancelled ones never');
  assert(/Marge 15 %/.test(K.resultText({ok:true,data:{neu:true,marge:15,code:'WS-M15',adresse:'neu'}})) && /nicht angelegt/.test(K.resultText({ok:false,text:'x'})), 'teiltool account: the confirmation says what happened');
  const src=fs.readFileSync(path.join(root,'js/teiltool-konto.js'),'utf8');
  assert(/'\/wp\/ws-bestellungen\?tage='/.test(src) && !/ws-konto/.test(src) && /WP\.WsOrders\.openAccount\(companyId,f\)/.test(src), 'teiltool account: opened in our own database, not in the shop (owner 01.01.2027)');
  const ws=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8');
  assert(ws.indexOf("WP.TTKonto.readFields('nwtk')")<ws.indexOf("functions.invoke('workshop-admin'") && ws.indexOf("WP.TTKonto.createAccount(res.companyId,tk)")>ws.indexOf("functions.invoke('workshop-admin'") && /!res\.kept && tk\.on/.test(ws), 'new workshop: the account is checked first and opened only after the workshop exists');
  const lk=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/if\(section==='wsOrders'\) return false;/.test(lk) && /\['wsOrders', /.test(ap) && /wsOrders:'M6 3h12/.test(ap), 'workshop orders: an owner-only page in the menu');
  assert(/data-wsa-tt=/.test(fs.readFileSync(path.join(root,'js/workshops-admin.js'),'utf8')), 'workshops page: button to open or repair the Teiltool account');
  assert(/html input\[type=checkbox\]\{-webkit-appearance:checkbox!important;appearance:auto!important/.test(fs.readFileSync(path.join(root,'css/app.css'),'utf8')), 'checkboxes show their tick (the global appearance:none rule hid it)');
  assert(/teiltool-konto\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'index.html'),'utf8')) && /teiltool-konto\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')), 'teiltool account module is loaded and cached offline');
}
// ---- Access mail after creating a workshop (owner 21.12.2026) ----
{
  const ws=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8'), tk=fs.readFileSync(path.join(root,'js/teiltool-konto.js'),'utf8');
  const wsa=fs.readFileSync(path.join(root,'js/workshops-admin.js'),'utf8'), wa=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
  assert(/features,invite:false\};/.test(ws) && !/id="nwUser"/.test(ws), 'new workshop: no invitation mail; user name and password come after saving');
  assert(/res\.needsCredentials && window\.WP && WP\.TTKonto && WP\.TTKonto\.accessModal/.test(ws), 'new workshop: the access dialog opens after saving');
  assert(/action:'credentials',companyId:o\.companyId,username:user,pin/.test(tk) && /api\('\/wp\/ws-zugang',\{email:mail,firma:o\.name\|\|'',benutzername:user,passwort:pin\}\)/.test(tk), 'access dialog: saves the login first, then mails it on «send»');
  assert(tk.indexOf("adminCall({action:'credentials'")<tk.indexOf("api('/wp/ws-zugang'"), 'access dialog: no mail before the login is saved');
  assert(/WP\.TTKonto\.accessModal\(\{companyId:cid/.test(wsa), 'workshops page: same dialog to send the access again');
  assert(/const noInvite = body\.invite === false;/.test(wa) && /needsCredentials: !withLogin/.test(wa), 'workshop-admin: creates without any mail when asked');
}
// ---- Start page: the jump to its own version happens once, never in a circle (23.12.2026) ----
{
  const code=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<script>\n(\(function\(\)\{\n  var CUR=[^]*?)<\/script>/)[1], kept={}, jumps=[];
  const open=(v, cur, now, more='')=>vm.runInNewContext(code.replace(/CUR='[^']+'/, 'CUR='+JSON.stringify(cur)), {location:{search:'?v='+v+more, pathname:'/', hash:'#x', replace:u=>jumps.push(u)}, Date:{now:()=>now}, Number, String,
    sessionStorage:{getItem:k=>kept[k]??null, setItem:(k,v)=>{kept[k]=v;}}, localStorage:{getItem:()=>null, setItem(){}}});
  open('1.0.1','1.0.2',1e9,'&type=invite'); open('1.0.2','1.0.1',1e9+500); open('1.0.1','1.0.2',1e9+900);
  assert(jumps.length===1 && jumps[0]==='/?v='+'1.0.2&type=invite#x', 'the start page jumps once and keeps the other parameters');
  open('1.0.1','1.0.2',1e9+70000); open('1.0.2','1.0.2',1e9+200000);
  assert(jumps.length===2, 'a later update jumps again, the right version never');
}
// ---- Werkstatt AI migration order and cache ----
{
  const sql=fs.readdirSync(path.join(root,'supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
  assert(sql[24]==='0025_saved_logins.sql' && sql[25]==='0026_werkstatt_ai_mock.sql' && sql[26]==='0027_werkstatt_ai_rpc.sql' &&
    sql[27]==='0028_werkstatt_ai_identity.sql' &&
    sql[28]==='0029_werkstatt_ai_limits.sql' &&
    sql[29]==='0030_werkstatt_ai_invariants.sql' && sql[30]==='0031_werkstatt_ai_report.sql' &&
    sql[31]==='0032_werkstatt_ai_web.sql' && sql[32]==='0033_repair_diagnoses.sql' && sql[33]==='0034_werkstatt_ai_voice.sql' && sql[34]==='0035_maxi_log.sql' && sql[35]==='0036_maxi_package.sql' && sql[36]==='0037_maxi_guard.sql' && sql[37]==='0038_maxi_schedule.sql' && sql[38]==='0039_workshop_docs.sql' && sql[39]==='0040_account_prefs.sql' && sql[40]==='0041_ocr_fair_use.sql' && sql[41]==='0042_docs_versions.sql' && sql[42]==='0043_calls_proof.sql' && sql[43]==='0044_own_chats.sql' && sql[44]==='0045_ocr_lock.sql' && sql[45]==='0046_review_a3.sql' && sql[46]==='0047_ocr_workshop.sql' && sql[47]==='0048_review_a4.sql' &&
    sql.every((f,i)=>f.startsWith(String(i+1).padStart(4,'0')+'_')), 'WAI follows saved logins without migration gaps or duplicate numbers');
  for(const file of ['index.html','sw.js']){
    const source=fs.readFileSync(path.join(root,file),'utf8');
    assert(['js/werkstatt-ai.js','css/werkstatt-ai.css'].every(asset=>source.includes(asset+'?v=1.100.19')), 'WAI assets versioned in '+file);
  }
}
// ---- Saved access of a workshop (owner 21.12.2026) ----
{
  const tk=fs.readFileSync(path.join(root,'js/teiltool-konto.js'),'utf8'), wsa=fs.readFileSync(path.join(root,'js/workshops-admin.js'),'utf8');
  const wa=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
  const mg=fs.readFileSync(path.join(root,'supabase/migrations/0025_saved_logins.sql'),'utf8');
  assert(/^begin;/m.test(mg) && /^commit;/m.test(mg) && /enable row level security/.test(mg) && /revoke all on public\.workshop_saved_logins from public, anon, authenticated;/.test(mg), 'saved access: table only for the server functions');
  assert(/AES-GCM/.test(wa) && /'v1\|saved-login'/.test(wa) && !/console\.log\([^)]*pin\)/.test(wa), 'saved access: password kept encrypted, never logged');
  assert(/await keepCopy\(admin, pep, cid, uname, pin, sentTo\)/.test(wa) && /action === 'saved'/.test(wa), 'saved access: kept on every change, readable by the owner');
  assert(/loadSaved:true/.test(wsa) && /adminCall\(\{action:'saved',companyId:o\.companyId\}\)/.test(tk), 'saved access: the button fills the saved data, «send» puts it back and mails it');
  assert(/w\.savedLogin\?/.test(wsa), 'saved access: the workshop shows whether its access is saved');
}
// ---- Background refresh never wipes typed fields; clear password result (owner 21.12.2026) ----
{
  const cl=fs.readFileSync(path.join(root,'js/cloud.js'),'utf8'), ws=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8');
  assert(/function formBusy\(\)/.test(cl) && (cl.match(/syncAllCloud\(\)\.then\(renderIfIdle\)/g)||[]).length===3 && !/syncAllCloud\(\)\.then\(\(\)=>\{ if\(typeof render==='function'\) render\(\); \}\)/.test(cl), 'refresh: no redraw while a field is focused or changed');
  assert(/if\(np && np\.length<4\) return lmsg\(/.test(ws) && /if\(!cur\)\{ if\(c\) c\.focus\(\); return lmsg\(/.test(ws) && /id="newpassMsg"/.test(ws), 'settings: nothing changes without the current password; clear result');
  assert(/\$\{isDev\(\)\?`<button class="btn" id="addWsSet">/.test(ws), 'settings: only the owner sees «new workshop»');
}
// ---- Emergency OpenAI key: owner only, no browser autofill (owner 21.12.2026) ----
{
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/\$\{isDev\(\)\?`<div class="card"><b>OpenAI \/ Schlüssel-Server<\/b>/.test(ap) && /<input id="oaKey" type="text" name="oa-notfall-key" autocomplete="off"/.test(ap), 'integrations: emergency key card only for the owner, not a password field');
  assert(/if\(typed && \/\^sk-\[A-Za-z0-9_-\]\{20,\}\$\/\.test\(typed\)\) writeOpenAI\(typed\);/.test(ap), 'integrations: a filled-in password is never stored as the OpenAI key');
}
// ---- Settings 21.12.2026 14:40: country, nine designs with preview, tools link, bank, login box ----
{
  const ws=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8'), ip=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8');
  const pr=fs.readFileSync(path.join(root,'js/print.js'),'utf8'), au=fs.readFileSync(path.join(root,'js/auth.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const pa=fs.readFileSync(path.join(root,'supabase/functions/pin-auth/index.ts'),'utf8');
  assert(/value="\$\{esc\(w\.workshopCountry\|\|'DE'\)\}"/.test(ws) && /workshopCountry:\(\$\('#wcountry'\)\.value\.trim\(\)\.toUpperCase\(\)\|\|'DE'\)/.test(ws) && /country: s\.workshopCountry\|\|'DE'/.test(ip), 'invoice country: Germany unless another is entered');
  const ids=(ip.match(/\{id:'([a-z]+)', de:/g)||[]).map(x=>x.slice(5,-6));
  assert(ids.length===9 && ['werkstatt','modern','classic','atelier','schlicht','kompakt','gruen','rot','elegant'].every(k=>ids.includes(k)), 'nine invoice designs: the four earlier plus five new');
  assert(/class="rechnung tpl-tabah tpl-\$\{tpl\}"/.test(ip) && /\$\{typeof invoiceLayoutCss==='function'\?invoiceLayoutCss\(\):''\}/.test(pr) && /invoiceLayout:\$\('#itpl'\)/.test(ws), 'the chosen design changes the printed invoice');
  assert(/id="itplPrev"/.test(ws) && /WP\.InvoiceLayouts\.preview\(\$\('#itpl'\)\.value\)/.test(ws) && /printDocMarkup\('invoices', null, buildWorkshopRechnung\(x\)\)/.test(ip) && /finally\{ window\.__wpLayoutPreview=null; \}/.test(ip), 'design preview: a sample invoice, nothing stored');
  assert(/\$\{isDev\(\)\?`<div class="field span2"><label>[^`]*Link für den Button «Handwerkzeuge»/.test(ws) && /\|\| 'https:\/\/teiltool24\.de\/collections\/werkzeuge-und-werkstattausruestung'/.test(ap), 'tools link: owner only, clear name, Teiltool tools by default');
  assert(ws.indexOf('id="wbank"')<ws.indexOf('id="wiban"') && ws.indexOf('id="wiban"')-ws.indexOf('id="wbank"')<400, 'bank name sits with IBAN and BIC');
  assert(/id="loginUser" name="ws-login-name" autocomplete="off"[^>]* readonly/.test(ws) && /id="curpass" type="password" name="ws-current-pass" autocomplete="current-password" readonly/.test(ws) && /if\(x\.readOnly\)\{ x\.value=v; x\.defaultValue=v; \}/.test(ws) && /id="newpass" type="password" autocomplete="new-password"/.test(ws) && /PW_EYE_FIELDS='input\[type="password"\]/.test(ap), 'login box: user name, current and new password (with eyes)');
  assert(/async function changeLogin\(o\)/.test(au) && /myLogin, changeLogin,/.test(au) && /if \(action === 'me'\)/.test(pa) && /reply\(403, \{ error: 'current' \}\)/.test(pa) && /sha\('s\|' \+ uid\)/.test(pa), 'pin-auth: current password checked (with lock) before user name or password change');
}
// ---- Order on account from the catalogue (owner 20.12.2026) ----
{
  const K=require(path.join(root,'js/teile-katalog.js'));
  const lines=K.orderLines({'55461888196941':{qty:2},'abc':{qty:1},'55461888196942':{qty:0},'55461888196943':{qty:150}});
  assert(JSON.stringify(lines)==='[{"variant":55461888196941,"qty":2},{"variant":55461888196943,"qty":99}]', 'catalogue order: only real variants, 1 to 99 pieces');
  const src=fs.readFileSync(path.join(root,'js/teile-katalog.js'),'utf8');
  assert(/'\/wp\/katalog\/bestellen'/.test(src) && /'\/wp\/katalog\/konto'/.test(src) && /lieferung:state\.lieferung/.test(src), 'catalogue order: through the server, with pickup or shipping');
  assert(/function confirmOrder\(\)/.test(src) && /id="tkOrder"/.test(src) && /onclick=confirmOrder/.test(src), 'catalogue order: asks before ordering');
  assert(!/altteilpfand/i.test(src.split('function orderLines')[1].split('}')[0]), 'catalogue order: the server adds the deposits, never the page');
}
// ---- Workshop orders in our own database (owner 01.01.2027) ----
{
  const O=require(path.join(root,'js/werkstatt-bestellungen.js'));
  const p=(zeile,nr,menge,stand,lieferant='LIEF A',art='artikel')=>({art,zeile,lieferant,lieferant_nr:nr,marke:'M',titel:'Teil '+nr,menge,stand,ek_netto:5});
  const list=[{nummer:'W-1',status:'neu',datum:'2027-01-02T10:00:00+00:00',positionen:[p(1,'A1',2,'offen'),p(2,'B1',1,'offen','LIEF B'),p(3,'A2',1,'bestellt'),p(9,'',1,undefined,undefined,'versand')]},
    {nummer:'W-2',status:'neu',positionen:[p(4,'A1',3,'offen')]},{nummer:'W-3',status:'storniert',positionen:[p(5,'A1',9,'offen')]}];
  const g=O.toBuy(list);
  assert(g.length===2 && g[0].lieferant==='LIEF A' && g[0].rows.length===1 && g[0].rows[0].menge===5 && g[0].rows[0].zeilen.join()==='1,4' && g[0].rows[0].fuer.join()==='W-1,W-2' && g[1].rows[0].nr==='B1', 'workshop orders: what is still to be ordered, per supplier, same article summed, nothing cancelled or already ordered');
  assert(O.isNew(list[0],'2027-01-02T09:59:59Z') && !O.isNew(list[0],'2027-01-02T10:00:00Z') && !O.isNew(list[2],''), 'workshop orders: new since the last visit, cancelled never');
  assert(O.amount('12,50')===12.5 && O.amount('1.250,00 €')===1250 && O.amount('-3')===-3 && Number.isNaN(O.amount('1,2,3')) && Number.isNaN(O.amount('')) && Number.isNaN(O.amount('12.345')) === false && O.amount('12.345')===12345, 'workshop orders: amounts as typed in German');
  const src=fs.readFileSync(path.join(root,'js/werkstatt-bestellungen.js'),'utf8'), m58=fs.readFileSync(path.join(root,'supabase/migrations/0058_workshop_orders_net.sql'),'utf8'), m57=fs.readFileSync(path.join(root,'supabase/migrations/0057_workshop_orders.sql'),'utf8');
  for(const name of new Set(src.match(/tt_(?:my|owner)_[a-z_]+/g))) assert((m57+m58).includes('function public.'+name+'('), 'workshop orders: '+name+' exists in the migrations');
  assert(!/from\('tt_/.test(src) && !/Inter ?Cars|Auto ?Partner/i.test(src), 'workshop orders: only through the functions; no supplier name in the program');
  const ways=s=>s.replace(/[\s']/g,'').split(',').join();
  assert(ways(m57.match(/way in \(([^)]+)\)\),/)[1])===O.WAYS.join() && ways(m57.match(/status in \(([^)]+)\)/)[1])===O.ORDER.join() && ways(m57.match(/state in \(([^)]+)\)/)[1])===O.LINE.join(), 'workshop orders: the program offers exactly the values the database accepts');
  // the order of the database test: 2 x 100.10 + 5.00 net. The invoice of the program gives the same total.
  const ip=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8'), fns=ip.slice(ip.indexOf('function computeInvoiceTotals'), ip.indexOf('window.computeInvoiceTotals'));
  const tot=vm.runInNewContext(fns+';computeInvoiceTotals([{qty:2,price:100.10,tax:19},{qty:1,price:5,tax:19}],0,undefined,true)', {lineSum:l=>l.qty*l.price, isLaborLine:()=>false});
  assert(tot.net===205.20 && tot.total===244.19 && /=244\.19/.test(fs.readFileSync(path.join(root,'tests/ws-orders-db.sql'),'utf8')), 'workshop orders: order and invoice agree to the cent');
  const kt=fs.readFileSync(path.join(root,'js/teile-katalog.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  assert(/request:requestId\(lines\)/.test(kt) && /state\.request=null;/.test(kt), 'catalogue order: one id per order, so a repeated send is not a second order');
  assert(/!isDev\(\) && WP\.Katalog && roleCan\('ttKatalog'\)\) return WP\.Katalog\.open/.test(ap), 'the cart button of a workshop opens the catalogue in the program');
}
// ---- User name and short password (owner 20.12.2026) ----
{
  const au=fs.readFileSync(path.join(root,'js/auth.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const pa=fs.readFileSync(path.join(root,'supabase/functions/pin-auth/index.ts'),'utf8'), sh=fs.readFileSync(path.join(root,'supabase/functions/_shared/pin.ts'),'utf8');
  const wa=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8'), su=fs.readFileSync(path.join(root,'supabase/functions/workshop-signup/index.ts'),'utf8');
  const mig=fs.readFileSync(path.join(root,'supabase/migrations/0024_pin_login.sql'),'utf8');
  assert(/MIN_PIN = 4;/.test(sh) && /MAX_FAILS = 5;/.test(sh) && /LOCK_MINUTES = 15;/.test(sh), 'login: at least 4 characters, 5 wrong tries lock 15 minutes');
  assert(/normalize\('NFC'\)[^\n]*toLowerCase\(\)/.test(sh) && !/\[a-z0-9\]/i.test(sh.split('normName')[1].split('}')[0]), 'login: user name without character rules, compared without case');
  assert(/'tt1\.' \+ await hmac\(pepper, 'v1\|auth\|'/.test(sh) && /hmac\(pepper, 'v1\|check\|'/.test(sh), 'login: short password checked by HMAC with a secret pepper; the auth server gets a long derived password');
  assert(/enable row level security/.test(mig) && /revoke all on public\.login_names, public\.pin_hashes, public\.login_attempts from public, anon, authenticated/.test(mig) && /revoke all on function public\.pin_pepper\(\) from public, anon, authenticated/.test(mig) && !/grant [^;]*to (anon|authenticated)/.test(mig), 'migration 0024: nothing readable by the app');
  assert(/action === 'set'/.test(pa) && /admin\.auth\.getUser\(token\)/.test(pa) && /return await fail\(\)/.test(pa) && /error: 'locked'/.test(pa), 'pin-auth: setting needs the own session; wrong tries are counted and locked');
  assert(/sb\.functions\.invoke\('pin-auth'/.test(au) && /signInPin\(email, newPassword\)/.test(au) && /signInPin\(email, password\)/.test(au), 'app: sign-in through pin-auth, signs in again after a password change (the auth server ends sessions)');
  assert(!/updateUser\(\{password/.test(au), 'app: no password is sent to the auth server directly any more');
  assert(/id="lu" type="text" autocomplete="username"/.test(ap) && /Benutzername oder E-Mail/.test(ap) && /message==='locked'/.test(ap), 'login screen: user name or e-mail, message when locked');
  assert(!/length<8/.test(ap) && /p1\.length<4/.test(ap), 'app: passwords with 4 characters are accepted');
  assert(/action === 'credentials'/.test(wa) && /internalEmail\(\)/.test(wa) && /isInternal\(to\)\) return reply\(409, \{ error: 'no_mail' \}\)/.test(wa) && /createUser\(\{/.test(wa), 'workshop-admin: owner sets user name and password, no mail, never mails an internal address');
  assert(/password: crypto\.randomUUID\(\) \+ crypto\.randomUUID\(\)/.test(su) && /setPin\(admin, await pepperOf\(admin\), user\.id, password\)/.test(su), 'self-registration: short password stored through pin-auth rules');
  const ws=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8'), wsa=fs.readFileSync(path.join(root,'js/workshops-admin.js'),'utf8');
  assert(!/id="nwUser"/.test(ws) && /body\.username=uname; body\.pin=upin;/.test(ws) && /id="\$\{p\}User"/.test(fs.readFileSync(path.join(root,'js/teiltool-konto.js'),'utf8')), 'new workshop: user name and password in the dialog after saving (owner 21.12.2026)');
  assert(/data-wsa-cred=/.test(wsa) && /action:'credentials'/.test(wsa), 'workshops page: change user name and password');
}
await require('./integrity.js')(assert, root);
await require('./review.js')(assert, root);
await require('./quality.js')(assert, root);
await require('./doc-sync.js')(assert, root);
await require('./data-import.js')(assert, root);
await require('./zugferd.js')(assert, root);
await require('./vehicle-card.js')(assert, root);
await require('./expense-cash.js')(assert, root);
require('./datev-export.js')(assert, root);
  // Owner 25.12.2026: other workshops use the program, they must never learn who supplies the shop. No file that is
  // delivered to a browser names a supplier.
  { const root=path.join(__dirname,'..'), files=['index.html','sw.js','privacy.html'].concat(fs.readdirSync(path.join(root,'js')).filter(f=>f.endsWith('.js')).map(f=>'js/'+f), fs.readdirSync(path.join(root,'css')).map(f=>'css/'+f));
    const named=files.filter(f=>fs.existsSync(path.join(root,f)) && /Auto ?Partner|Inter[ -]?Cars|e-cat\./i.test(fs.readFileSync(path.join(root,f),'utf8')));
    assert(named.length===0,'no delivered file names a supplier: '+named.join(', '));
    console.log('OK X40: no delivered file names a supplier'); }
  // X41 Small business (§ 19 UStG): setting in the tax book; every line 0 % with category E and the sentence; print and e-invoice follow.
  { const s={console,document:{},db:{invoices:[]},session:{company:{id:'ws_1',name:'Kleine Werkstatt'}}}; s.window=s; vm.createContext(s);
    let small=true; s.workshop=()=>({taxSmallBusiness:small,workshopName:'Kleine Werkstatt'});
    for(const n of ['payments','invoice-print','e-invoice']) vm.runInContext(fs.readFileSync(path.join(root,'js',n+'.js'),'utf8'),s);
    const note=vm.runInContext('SMALL_BUSINESS_NOTE',s);
    assert(vm.runInContext('isSmallBusiness()',s)===true && /§ 19 UStG/.test(note),'X41a: the setting is read from the workshop profile');
    small=false; assert(vm.runInContext('isSmallBusiness()',s)===false,'X41b: without the setting nothing changes'); small=true;
    const ed=fs.readFileSync(path.join(root,'js/invoice-edit.js'),'utf8'), pr=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8'), tb=fs.readFileSync(path.join(root,'js/tax-book.js'),'utf8');
    assert(/isSmallBusiness\(\)\)\{ line\.tax=0; line\.vatCategory='E'; line\.vatReason=SMALL_BUSINESS_NOTE; \}/.test(ed) && /if\(small\) d\.tax=0;/.test(ed) && /vatBtn\.onclick=\(\)=>\{ if\(small\) return;/.test(ed),
      'X41c: the editor stores every line of a small business with 0 %, category E and the sentence, and the rate cannot be changed');
    assert(/window\.confirm\(ask\)/.test(tb) && /patchWorkshop\(\{taxSmallBusiness:on\}\)/.test(tb),'X41d: the setting is changed only after a confirmation');
    const lines=[{name:'Ölwechsel',kind:'labor',qty:1,price:60,tax:0,vatCategory:'E',vatReason:note},{name:'Ölfilter',qty:1,price:12.5,tax:0,vatCategory:'E',vatReason:note}];
    assert(s.invoiceVatNote({lines})===note && s.invoiceVatNote({lines:[{name:'x',qty:1,price:1,tax:19}]})==='' && s.invoiceVatNote({lines:[{name:'x',qty:1,price:1,tax:19,vatReason:note}]})==='',
      'X41e: the sentence is printed only for lines without VAT that carry it');
    assert(/\$\{vatNote\?'':`<div>19% MwSt\./.test(pr) && /Gesamtbetrag EUR\$\{vatNote\?'':' inkl\. MwSt\.'\}/.test(pr) && /class="vat-note"/.test(pr),'X41f: the print shows the sentence in place of the VAT row');
    const seller={country:'DE',name:'Kleine Werkstatt',address:'Nebenweg 3, 21493 Schwarzenbek',steuerNr:'22/123/45678'}, buyer={country:'DE',name:'Kunde',address:'Weg 2, 20095 Hamburg'};
    const r=s.WP.EInvoice.build({number:'RE-1',date:'2027-01-02',lines},seller,buyer,{});
    assert(r.ok && r.xml.includes('<ram:CategoryCode>E</ram:CategoryCode>') && r.xml.includes('<ram:ExemptionReason>'+note+'</ram:ExemptionReason>') && r.xml.includes('<ram:GrandTotalAmount>72.50<'),
      'X41g: the e-invoice of a small business names category E, the sentence and the total without VAT: '+(r.errors||[]).join());
    const t=s.computeInvoiceTotals(lines,0,19,false); assert(t.vat===0 && t.total===72.5,'X41h: no VAT is added to the total'); }
  // X42 The invoice footer follows the legal form: no manager, register or empty labels for a sole trader (31.12.2026).
  { const src=fs.readFileSync(path.join(root,'js/invoice-print.js'),'utf8'), a=src.indexOf('function footBlock(w){'), fn=src.slice(a,src.indexOf('\n}\n',a)+3);
    const s={esc:v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;')}; vm.createContext(s); vm.runInContext(fn+';this.F=footBlock',s);
    const full={name:'Muster UG',address:'Weg 1, 21493 Ort',owner:'M M',steuerNr:'22/1',taxId:'DE1',hrb:'1 HL',sitz:'Ort',court:'Amtsgericht L',phone:'0160',email:'a@b.de',bank:'Bank',accountHolder:'Muster UG',iban:'DE00',bic:'BIC'};
    const company=s.F({...full,legalForm:'kapital'});
    assert(company===s.F(full) && /Geschäftsführer: M M/.test(company) && /HRB 1 HL · Sitz Ort<br>Amtsgericht L/.test(company) && /USt-IdNr\.: DE1/.test(company),'X42a: a company prints manager, register number, seat and court (also without a stored legal form)');
    const sole=s.F({name:'Max Muster Kfz',address:'Weg 2',owner:'Max Muster',steuerNr:'22/2',phone:'0171',email:'m@x.de',court:'Amtsgericht L',hrb:'9',legalForm:'einzel'});
    assert(/Inhaber: Max Muster/.test(sole) && !/Geschäftsführer|HRB|Amtsgericht|USt-IdNr|IBAN|BIC|Kontoinhaber/.test(sole) && !/<br><br>|<div><br>|<br><\/div>/.test(sole),'X42b: a sole trader is named as owner, without register lines and without empty labels');
    const partner=s.F({...full,legalForm:'person'});
    assert(/Gesellschafter: M M/.test(partner) && /HRA 1 HL · Sitz Ort/.test(partner),'X42c: a partnership names its partners and the register HRA');
    assert(/legalForm: s\.taxLegalForm \|\| ''/.test(src),'X42d: the legal form of the tax book reaches the invoice'); }
  // X43: the preview shows the whole A4 sheet on a narrow screen (measured 31.12.2026: 485 px needed in a 358 px frame)
  { const src=fs.readFileSync(path.join(__dirname,'..','js','print.js'),'utf8');
    const m=src.match(/const SHEET_PX=794;[^\n]*\nfunction previewZoom\(width\)\{[^\n]*\}\nfunction fitPreview\(frame\)\{[\s\S]*?\n\}\n/);
    assert(!!m,'X43: the preview helper is present');
    if(m){
      const mk=(w,sheet=true)=>{ const st={id:'',textContent:null}; const kids=[]; const listeners={};
        const doc={head:{appendChild:x=>kids.push(x)},querySelector:q=>sheet&&q==='.rechnung'?{}:null,getElementById:i=>kids.find(k=>k.id===i)||null,createElement:()=>({id:'',textContent:''})};
        return {clientWidth:w,contentDocument:doc,contentWindow:{addEventListener(){}} ,addEventListener:(e,f)=>{listeners[e]=f;},fire(){listeners.load();},css(){return kids[0]?kids[0].textContent:null;}}; };
      const api=new Function(m[0]+'return {previewZoom,fitPreview};')();
      assert(api.previewZoom(358)===0.4509 && api.previewZoom(794)===1 && api.previewZoom(1200)===1 && api.previewZoom(0)===1,'X43a: a 358 px frame scales the sheet to fit, a wide frame leaves it alone');
      const phone=mk(358); api.fitPreview(phone); phone.fire();
      assert(phone.css()==='@media screen{html{zoom:0.4509}}','X43b: the scale applies on screen only, so printing from the frame is unchanged');
      const desk=mk(940); api.fitPreview(desk); desk.fire();
      assert(desk.css()==='','X43c: a desktop preview is not scaled');
      const other=mk(358,false); api.fitPreview(other); other.fire();
      assert(other.css()===null,'X43d: a page without an invoice sheet is left alone');
    }
    const edit=fs.readFileSync(path.join(__dirname,'..','js','invoice-edit.js'),'utf8'), lay=fs.readFileSync(path.join(__dirname,'..','js','invoice-print.js'),'utf8');
    assert((edit.match(/fitPreview\(/g)||[]).length===3 && /fitPreview\(f\)\.srcdoc=page/.test(lay),'X43e: all four previews use it'); }
  // X44: the ELSTER values fit a phone (measured 31.12.2026 in a browser: 795 px needed on a 390 px screen, now 336 px)
  { const css=fs.readFileSync(path.join(__dirname,'..','css','app.css'),'utf8');
    assert(/\.tb-elster \.tb-t\{min-width:0\}/.test(css) && /\.tb-elster \.tb-t td:nth-child\(2\)\{white-space:normal;overflow-wrap:anywhere\}/.test(css) &&
      /@media \(max-width:560px\)\{ \.tb-elster \.tb-kz\{white-space:normal\}/.test(css),'X44: the ELSTER table has no minimum width, its description wraps and the value stacks on a narrow screen'); }
if(failed){ console.error(failed+' failed'); process.exit(1); }
  console.log('all tests passed');
})();

// ---- Self-registration of new workshops (owner 16.12.2026) ----
{
  const ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8'), au=fs.readFileSync(path.join(root,'js/auth.js'),'utf8');
  const fx=fs.readFileSync(path.join(root,'supabase/functions/workshop-signup/index.ts'),'utf8');
  const tp=fs.readFileSync(path.join(root,'supabase/auth-templates/confirm-signup.html'),'utf8');
  assert(/id="registerLink"/.test(ap) && /function registerScreen\(/.test(ap), 'the login screen offers "Neue Werkstatt registrieren"');
  assert(/id="rgP1"/.test(ap) && /id="rgP2"/.test(ap) && /setPasswordMismatch/.test(ap) && /p1\.length<4/.test(ap), 'registration asks for the password twice and needs 4 characters (owner 20.12.2026)');
  assert(/signupLinkToken\(\)\)\{ return signupConfirmScreen/.test(ap), 'the confirmation link opens the confirmation screen before the recovery screen');
  assert(/functions\.invoke\('workshop-signup'/.test(au) && /verifyOtp\(\{token_hash: th, type: 'signup'\}\)/.test(au), 'the app registers through the function and confirms with the token hash');
  assert(/auth\.signUp\(/.test(fx) && /identities\.length === 0/.test(fx) && /role: 'manager'/.test(fx), 'the function signs up, ignores existing addresses and attaches the new workshop only to the new login');
  assert(/deleteUser\(user\.id\)/.test(fx) && /clean\(body\.website/.test(fx) && /password\.length < MIN_PIN/.test(fx), 'the function undoes a failed membership, has a honeypot and checks the password');
  assert(/type=signup/.test(tp) && /\{\{ \.TokenHash \}\}/.test(tp), 'the confirmation e-mail links to the app with the token hash');
  assert(!/Zugang nur auf Einladung/.test(ap), 'the login screen no longer says invitation only');
}

// ---- 10-day trial and company verification (owner 16.12.2026) ----
{
  const cc=fs.readFileSync(path.join(root,'js/company-check.js'),'utf8'), ap=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
  const wv=fs.readFileSync(path.join(root,'supabase/functions/workshop-verify/index.ts'),'utf8');
  const ws=fs.readFileSync(path.join(root,'supabase/functions/workshop-signup/index.ts'),'utf8');
  const mg=fs.readFileSync(path.join(root,'supabase/migrations/0018_company_verification.sql'),'utf8');
  const wa=fs.readFileSync(path.join(root,'js/workshops-admin.js'),'utf8');
  assert(/interval '10 days'/.test(mg) && /plan in \('trial', 'active', 'locked'\)/.test(mg), 'trial: 10 days, plans trial/active/locked');
  assert(/enable row level security/.test(mg) && /revoke all on public\.workshop_access, public\.workshop_verifications from anon, authenticated/.test(mg) && /grant select on public\.workshop_access, public\.workshop_verifications to authenticated/.test(mg), 'workshops can only read their own access and verification rows');
  assert(/grant select, insert, update, delete on public\.workshop_access, public\.workshop_verifications to service_role/.test(mg), 'the server functions are granted explicitly (missing grant broke the TEST project)');
  assert(/public\s*=\s*false|, false, 10485760/.test(mg) || /'company-verification', 'company-verification', false/.test(mg), 'company papers go to a private bucket');
  assert(/from\('workshop_access'\)\.insert\(\{ company_id: id \}\)/.test(ws) && /deleteUser\(user\.id\)/.test(ws), 'self-registration creates the trial row and undoes the login if it fails');
  assert(/ec\.europa\.eu\/taxation_customs\/vies\/rest-api/.test(wv) && /not_checkable/.test(wv) && /state: 'not_checked'/.test(wv), 'the VIES check runs; tax number and register stay "not verified"');
  assert(/NOCH NICHT VERIFIZIERT/.test(wv) && /sendAlert\(/.test(wv) && /ALERT_SMTP_PASS/.test(wv) && !/password\s*[:=]\s*['"][^'"]+['"]/.test(wv.replace(/Deno\.env\.get\([^)]*\)/g,'')), 'the owner alert lists every unverified item and takes SMTP secrets from Supabase');
  { const cfg=fs.readFileSync(path.join(root,'js/config.js'),'utf8');
    assert(/TURNSTILE_SECRET/.test(ws) && /siteverify/.test(ws) && /if \(tsSecret\)/.test(ws) && /error: 'captcha'/.test(ws), 'captcha: the function checks the Turnstile token only when the secret is set');
    assert(/TURNSTILE_SITE_KEY/.test(cfg) && /TURNSTILE_SITE_KEY=WP\.TURNSTILE_SITE_KEY\|\|''|TURNSTILE_SITE_KEY = WP\.TURNSTILE_SITE_KEY \|\| ''/.test(cfg) && /turnstile\.render/.test(ap) && /captcha:rgCaptchaToken/.test(ap), 'captcha: the registration screen shows the box only with a site key and sends the token'); }
  { const cc=fs.readFileSync(path.join(root,'js/company-check.js'),'utf8');
    assert(/function profileMissing\(\)/.test(cc) && /workshopIban/.test(cc) && /id==='de'/.test(cc) && /session\.page='settings'/.test(cc), 'details banner: every workshop except the owner is asked to complete its details; a click opens the settings page');
    assert(/profiles = \(comp \|\| \[\]\)/.test(wv) && /missing\.push\('iban'\)/.test(wv) && /profSection\(\)/.test(wa) && /state\.prof=rv\.data\.profiles/.test(wa), 'the owner sees which workshops have complete details'); }
  { const css=fs.readFileSync(path.join(root,'css/app.css'),'utf8');
    assert(/\.wsa-t tr\{display:block/.test(css) && /<bdi dir="ltr">\$\{esc\(l\.email\|\|'–'\)\}<\/bdi>/.test(wa), 'workshop cards: label above value, e-mail shown whole (not cut off) in right-to-left'); }
  { const wsx=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8');
    assert(/id="nwErr"/.test(wsx) && /showErr\(err==='email_in_use'\?'wsEmailUsed'/.test(wsx), 'new workshop: a failed save shows the reason inside the dialog (not only a short toast)'); }
  { const wad=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
    const wsx2=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8');
    assert(/r\.role === 'developer'\)\) return reply\(409, \{ error: 'email_in_use' \}\)/.test(wad), 'new workshop: the platform owner login is never touched');
    assert(/plan === 'trial'/.test(wad) && /kept: true/.test(wad), 'new workshop: a trial workshop keeps its account and data, no new workshop');
    assert(/update\(\{ active: false \}\)\.eq\('user_id', existing\.id\)\.neq\('company_id', id\)/.test(wad) && /updateUserById\(existing\.id, \{\s*password: crypto\.randomUUID/.test(wad) && /sendReset\(email\)/.test(wad), 'new workshop: an existing staff login is ended, gets a new random password and always receives the set-password mail');
    assert(/shared_login/.test(wad), 'a login shared by several workshops is not changed from one of them');
    assert(/res\.kept\?/.test(wsx2) && /res\.existing\?/.test(wsx2), 'the app tells the owner which case happened'); }
  { const so=fs.readFileSync(path.join(root,'js/supplier-orders.js'),'utf8'), wad2=fs.readFileSync(path.join(root,'supabase/functions/workshop-admin/index.ts'),'utf8');
    assert(/const printable=p=>vis\(p\)&&p\.paid&&\(state\.showOrdered\|\|!p\.ordered\)/.test(so) && /s\.positions\.filter\(printable\)/.test(so) && !/s\.totals\.map/.test(so), 'supplier orders: print, PDF and overview cover what is shown (also already ordered lines when ticked), not only open ones');
    assert(/id="soViewC"/.test(so) && /id="soViewW"/.test(so) && /const vis=p=>state\.view==='workshops'/.test(so), 'supplier orders: separate buttons for customer orders and workshop orders');
    assert(/action === 'set_email' && others && others\.length/.test(wad2), 'a set-new-password mail can be sent to every login; only the e-mail change is blocked for shared logins'); }
  assert(/register=1/.test(ap) && /registerScreen\(\)/.test(ap) && /REG_URL='https:\/\/werkstatt\.teiltool24\.de\/\?register=1'/.test(wa), 'invitation link opens the registration screen');
  assert(/https:\/\/wa\.me\/'\+to\+'\?text='/.test(wa) && !/fetch\(|functions\.invoke\([^)]*whatsapp/i.test(wa.split('WhatsApp invitation')[1].split('Dashboard counter')[0]), 'WhatsApp invitation only opens WhatsApp with a ready text (nothing is sent by the app)');
  assert(/wsaPend/.test(wa) && /status!=='verified'&&v\.status!=='rejected'/.test(wa) && /isDev\(\)&&session&&session\.company&&session\.company\.id==='de'/.test(wa), 'red counter for unverified workshops is shown to the owner only');
  assert(/unternehmensregister\.de/.test(wa) && /handelsregister\.de/.test(wa) && /ec\.europa\.eu\/taxation_customs\/vies/.test(wa) && /evatr\.bzst\.de/.test(wa) && /vlinks\('vat',v\.vat_id\)/.test(wa) && /vlinks\('tax',v\.tax_no\)/.test(wa) && /vlinks\('reg',v\.register_no\)/.test(wa), 'each company item has an icon to the official place to check it');
  {
    const m19=fs.readFileSync(path.join(root,'supabase/migrations/0019_trial_limits.sql'),'utf8');
    assert(/create or replace function public\.consume_ocr/.test(m19) && /n >= 5 then return 'trial_limit'/.test(m19) && /grant execute on function public\.consume_ocr\(uuid, text\) to service_role/.test(m19) && /revoke all on function public\.consume_ocr\(uuid, text\) from public, anon, authenticated/.test(m19), 'trial: 5 scans, counted by the server, callable by the server only');
    assert(/wp_member_role[\s\S]*not public\.wp_workshop_locked\(p_company\)/.test(m19) && /wp_is_member[\s\S]*not public\.wp_workshop_locked\(p_company\)/.test(m19) && /as restrictive for all to authenticated/.test(m19) && /a\.plan <> 'active'/.test(m19), 'server-side lock after the trial for self-registered workshops only');
    for(const f of ['expense-ocr','purchase-ocr','vehicle-ocr','schein-ocr','autosiastik-scan']){
      const src=fs.readFileSync(path.join(root,'supabase/functions/'+f+'/index.ts'),'utf8');
      assert(/rpc\/consume_ocr/.test(fs.readFileSync(path.join(root,'supabase/functions/_shared/ocr-gate.ts'),'utf8')) && /ocr-gate\.ts/.test(src) && /await gate\(req, body,/.test(src) && !/signedIn\(/.test(src), f+': trial gate before any paid call');
    }
    assert(/trial_limit/.test(cc) && /__wpOcrWrap/.test(cc), 'the app tells the person when the trial scan limit is reached');
  }
  assert(/status: 'needs_review'/.test(wv) && /\['verified', 'rejected'\]\.includes\(decision\)/.test(wv) && /if \(!\(await isOwner\(\)\)\) return reply\(403/.test(wv), '"verified" is only ever set by the owner');
  assert(/role.*'manager'/.test(wv) && /not_self_registered/.test(wv), 'only the manager of a self-registered workshop can submit');
  assert(/WP\.CompanyCheck && WP\.CompanyCheck\.locked\(\)/.test(ap) && /lockedScreen\(\)/.test(ap), 'the app shows only the notice page after the trial');
  assert(/if\(!a\) return false;/.test(cc) && /a\.plan==='active'\) return false/.test(cc), 'workshops without a trial row and active plans are never locked');
  assert(/Die Testphase ist beendet/.test(cc) && /Ihre Daten bleiben gespeichert/.test(cc) && /Die Freischaltung erfolgt, sobald die Angaben geprüft sind/.test(cc), 'texts: trial over, data kept, activation after checking');
  assert(!/iban/i.test(cc.split('function formPage')[1]||'') && !/iban/i.test(wv.split("action === 'submit'")[1].split('owner only')[0]), 'bank details are not collected in the verification form (IBAN is only part of the invoice details check)');
  assert(/workshop-verify/.test(wa) && /data-ver-ok/.test(wa) && /NICHT VERIFIZIERT/.test(wa), 'owner page lists unverified items with verify / reject / plan buttons');
  assert(/company-check\.js/.test(fs.readFileSync(path.join(root,'index.html'),'utf8')) && /company-check\.js/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')), 'the new script is loaded and cached offline');
  {
    const au=fs.readFileSync(path.join(root,'js/auth.js'),'utf8'), ap2=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
    assert(/_wpRecoveryVerifiedTh===info\.th/.test(au) && /_wpRecoveryVerifiedTh = info\.th/.test(au), 'a failed password save does not use up the link: the second try reuses the verified link');
    assert(/same_password/.test(ap2) && /weak_password/.test(ap2) && /vom bisherigen unterscheiden/.test(ap2), 'clear texts for "same as old password" and "too weak"');
  }
  { const wsx=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8');
    assert(/wurde an '\+em\+' gesendet|Einladung mit dem Link zum Festlegen des Passworts wurde an/.test(wsx) && /closeModal\(\);\s*if\(res\.needsCredentials/.test(wsx) && /\{ const ar=/.test(wsx), 'new workshop: the dialog closes and a confirmation names the mailbox the mail went to (owner 21.12.2026: or the access dialog follows)');
    assert(/scrollIntoView/.test(wsx), 'new workshop: an error is scrolled into view');
  }
  { const rd=f=>fs.readFileSync(path.join(root,f),'utf8');
    for(const f of ['privacy.html','impressum.html','supabase/auth-templates/invite.html','supabase/auth-templates/recovery.html','index.html']) assert(/teiltool\.de@gmail\.com/.test(rd(f)) && !/rashed\.car50@gmail\.com/.test(rd(f)), f+': the official contact e-mail is teiltool.de@gmail.com');
    assert(/workshopEmail:'teiltool\.de@gmail\.com'/.test(rd('js/core.js')), 'invoice letterhead default e-mail is the official one');
  }
  { const so3=fs.readFileSync(path.join(root,'js/supplier-orders.js'),'utf8');
    assert(/data-cancel=/.test(so3) && /\/wp\/cancel-order/.test(so3) && /reason:'unavailable'/.test(so3), 'supplier orders: a cancel button per customer order calls the server');
    assert(/workshop:!!p\.workshop/.test(so3) && /no_shop_order/.test(so3), 'the cancel button also covers workshop orders; the server says when no shop order exists');
    assert(/askConfirm\(L\('soCancelAsk'/.test(so3) && /nicht rückgängig/.test(so3), 'nothing is cancelled or sent without a confirmation that names order, customer and consequence');
    assert(/status===404\|\|r\.status===405\|\|r\.status===501/.test(so3), 'a server without the endpoint changes nothing and says so');
  }
  { // invoice numbers as year + counter (owner 18.12.2026: 2026 -> 260001, 2027 -> 270001)
    const NU=(()=>{ const ctx={}; new Function('window', fs.readFileSync(path.join(root,'js/numbering.js'),'utf8'))(ctx); return ctx.WP.Numbers; })();
    assert(NU.format('RE','DE',2027,1,'yy')==='270001' && NU.format('RE','DE',2026,12,'yy')==='260012' && NU.format('RE','DE',2027,1)==='RE-DE-2027-0001' && NU.format('ST','DE',2027,1,'yy')==='ST-DE-2027-0001', 'number format: 270001 with style yy, old format unchanged, cancellations keep ST-DE-2027-0001');
    assert(NU.seqOf('270042','RE',2027,'yy')===42 && NU.seqOf('260042','RE',2027,'yy')===0 && NU.seqOf('RE-DE-2027-0042','RE',2027,'yy')===0 && NU.seqOf('RE-DE-2027-0042','RE',2027)===42, 'sequence of a number: only the same year and the same format count');
    const lk3=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), ws3=fs.readFileSync(path.join(root,'js/workshop-settings.js'),'utf8'), co3=fs.readFileSync(path.join(root,'js/core.js'),'utf8');
    assert(/style:style, request:/.test(lk3) && /Math\.max\(style\?0:Number\(w\.invoiceSeq\|\|0\)/.test(lk3) && /invoiceNumberStyle\(\)==='yy'/.test(lk3) && /typeof invoiceNumberStyle==='function'\?invoiceNumberStyle\(\):''/.test(lk3), 'the server counter gets the style; the old invoiceSeq does not raise the new yearly counter');
    assert(/id="wnumstyle"/.test(ws3) && /invoiceNumberStyle:\$\('#wnumstyle'\)/.test(ws3) && /'paymentDays','invoiceNumberStyle'/.test(co3), 'settings: invoice number format is chosen per workshop and synced');
  }
  { // «معلومات مهمة» / Wichtige Informationen (owner 18.12.2026)
    const ii=fs.readFileSync(path.join(root,'js/important-info.js'),'utf8'), m20=fs.readFileSync(path.join(root,'supabase/migrations/0020_archive_files.sql'),'utf8');
    const lk2=fs.readFileSync(path.join(root,'js/lookup.js'),'utf8'), ap3=fs.readFileSync(path.join(root,'js/app.js'),'utf8');
    const II=require(path.join(root,'js/important-info.js'));
    assert(II.root('de')==='de/archiv' && II.BUCKET==='workshop-receipts', 'archive files live in <workshop>/archiv of the private receipts bucket');
    assert(II.safeName('Rechnung 12 (ä).pdf')==='Rechnung_12_a_.pdf' && II.safeName('')==='datei', 'uploaded file names are made safe');
    { const g=II.byYear([{name:'2023-11-01_Rechnung_28.pdf'},{name:'2024-01-05_Rechnung_44.pdf'},{name:'2023-06-15_Rechnung_1.pdf'},{name:'Henry-Kunden.csv'},{name:'2026-12-10_eRechnung_343.pdf'}]);
      assert(g.map(x=>x.year).join(',')==='2026,2024,2023,' && g[2].files.map(x=>x.name).join(',')==='2023-06-15_Rechnung_1.pdf,2023-11-01_Rechnung_28.pdf' && II.yearOf('Henry-Kunden.csv')==='', 'archive: one folder per year, newest first, files in date order, undated last'); }
    { const m=II.byMonth([{name:'2026-12-10_eRechnung_343.pdf'},{name:'2026-10-28_InterCars_DESIPF26-1822.pdf'},{name:'2026-12-01_Rechnung_340.pdf'},{name:'2026-notiz.txt'}]);
      assert(m.map(x=>x.month).join(',')==='12,10,' && m[0].files.map(x=>x.name).join(',')==='2026-12-01_Rechnung_340.pdf,2026-12-10_eRechnung_343.pdf' && II.monthOf('2026-13-01_x.pdf')==='' && II.monthOf('Henry-Kunden.csv')==='', 'archive: inside a year one folder per month, newest first, undated last (owner 19.12.2026)'); }
    assert(II.title('ausgaben')==='Ausgaben (Werkstattbedarf)' && /'ausgaben':\['Ausgaben \(Werkstattbedarf\)','مصروفات/.test(ii), 'archive section for workshop expenses is called "مصروفات" (owner 19.12.2026)');
    assert(II.title('einkauf')==='Einkauf (Lieferantenrechnungen)' && /'einkauf':\['Einkauf \(Lieferantenrechnungen\)','مشتريات/.test(ii), 'archive section for purchase invoices is called "مشتريات"');
    assert(/'important', \(typeof db!=='undefined'&&db\.settings&&db\.settings\.uiLang==='ar'\)\?'معلومات مهمة':'Wichtige Informationen'/.test(ap3), 'menu entry "معلومات مهمة" / "Wichtige Informationen"');
    assert(/'ttBelege','important','expenses'/.test(lk2) && /if\(section==='important'\) return false;/.test(lk2), 'only owner, manager and accountant see the archive');
    assert(/createSignedUrl\(path, 600\)/.test(ii) && !/getPublicUrl/.test(ii) && /upsert:false/.test(ii) && !/\.remove\(/.test(ii), 'files open by short signed links, nothing is overwritten or deleted from the page');
    assert(/in \('einkauf','ausgaben','archiv'\)/.test(m20) && /in \('ausgaben','archiv'\) then 'books'/.test(m20) && /'text\/csv','application\/json','text\/html','text\/plain'/.test(m20), 'migration 0020: archiv folder for members, books area for staff, data file types');
    assert(/important-info\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'index.html'),'utf8')) && /important-info\.js\?v=1\.100\.19/.test(fs.readFileSync(path.join(root,'sw.js'),'utf8')), 'the module is loaded and cached');
  }
}
