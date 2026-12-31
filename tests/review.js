// Regression tests for the findings of the independent review of 12.12.2026 (commit 04880fd).
// Each block names the finding it guards. Called from run.js with its assert().
const fs=require('fs'), vm=require('vm'), path=require('path');
module.exports=async function(assert, root){
  await require('./server-cash')(assert,root);
  await require('./tax-export')(assert,root);
  await require('./fiscal')(assert,root);
  await require('./shop-cash')(assert,root);
  // Keep the older VM fixtures runnable against the pre-ledger application too.
  const read=f=>f==='js/payments.js' && !fs.existsSync(path.join(root,f))?'':fs.readFileSync(path.join(root,f),'utf8');
  function core(){
    const sb={ console, window:{addEventListener:()=>{}}, localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}, document:{createElement:()=>({}), querySelectorAll:()=>[]} };
    vm.createContext(sb); vm.runInContext(read('js/core.js'), sb); return sb;
  }
  const fn=(src,name)=>{ const m=src.match(new RegExp('function '+name+'\\([^)]*\\)\\{[\\s\\S]*?\\n\\}')); return m?m[0]:''; };

  // Residuals after 1.77.15. Only synthetic workshop data and simulated services.
  {
    const inv={id:'i',companyId:'a',number:'RE-A',cloudId:1,total:100,lines:[]};
    const s={db:{invoices:[inv]},workshop:()=>({}),save(){},audit(){},todayISO:()=>'',t:x=>x,id:x=>x,
      supabaseClient:{},WP:{Numbers:{uuid:()=>1,cancelOnServer:async()=>({code:'UNAVAILABLE'})}}};
    s.window=s; vm.createContext(s); vm.runInContext(read('js/invoice-lifecycle.js'),s);
    const result=await s.stornoInvoice('i');
    assert(result.error==='OFFLINE' && s.db.invoices.length===1 && !inv.status && !s.db.journal,
      'P1-05: missing cancellation RPC never books a local ST');
    vm.runInContext(read('js/payments.js')+ ';\n'+read('js/backup.js'),s);
    const snap={...inv,status:'storno',payments:[{id:'one',amount:20}],updatedAt:'2026-01-01'};
    const links={replacedBy:'RE-B',replacedById:'b',replaces:'old',replacesNumber:'RE-OLD'};
    Object.assign(inv,snap,links,{updatedAt:'2026-02-01',payments:[...snap.payments,{id:'two',amount:40},{id:'refund',amount:-10}]});
    s.db.purchases=[{id:'same',companyId:'b'}];
    s.WP.Backup.apply(s.db,'a',{invoices:[snap],purchases:[{id:'same',companyId:'a'}]});
    const restored=s.db.invoices[0];
    assert(restored.payments.length===3 && restored.paidAmount===50 && restored.openAmount===0 &&
      Object.keys(links).every(k=>restored[k]===links[k]),'P0-07: cancelled snapshot retains later payments, refunds and both link directions');
    assert(s.db.purchases.length===2 && s.db.purchases.some(p=>p.companyId==='b'),'P0-02: equal purchase IDs in two workshops survive restore');
  }
  {
    const s={session:{company:{id:'a'}},db:{purchases:[],settings:{}},document:{},save(){},AbortController,setTimeout,clearTimeout,
      supabaseClient:{auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}}};
    let order=0;
    s.fetch=async()=>({ok:true,json:async()=>({orders:[{id:String(++order),invoice:{nr:'N'+order}}]})});
    s.window=s; vm.createContext(s); vm.runInContext(read('js/teiltool-belege.js'),s);
    await s.WP.TeiltoolBelege.sync(true); s.session.company={id:'b'}; await s.WP.TeiltoolBelege.sync(true);
    assert(order===2 && s.db.purchases[1]?.invoice_number==='N2','P1-16: workshop B never books A’s cached orders');
    let release;
    s.session.company={id:'c'}; s.fetch=()=>new Promise(resolve=>{ release=resolve; });
    const slow=s.WP.TeiltoolBelege.sync(true); await new Promise(resolve=>setImmediate(resolve));
    s.session.company={id:'d'}; release?.({ok:true,json:async()=>({orders:[{id:'3',invoice:{nr:'N3'}}]})});
    await slow;
    assert(s.db.purchases.length===2,'P1-16: discard late results after a workshop switch');
    vm.runInContext(read('js/shop-docs.js'),s);
    const vat=s.WP.ShopDocs.vatTable;
    const mixed=vat({lines:[{total:100,vat:19},{total:200,vat:7}],total:290});
    assert(mixed.rates[0].gross===96.67 && mixed.rates[1].gross===193.33 && mixed.total===290 &&
      vat({lines:[{total:107,vat:7}],total:100}).rates.length===1,'P1-17: proportional gross discount, final cent on last rate, no invented 19%');
  }
  {
    const item={id:'i',companyId:'a',cloudId:9,qty:5,sku:'F'};
    const repair={companyId:'a',cloudId:8,parts:[{sku:'F',qty:2}]};
    let fail=true, calls=0, split=0;
    const s={db:{inventory:[item],repairs:[repair]},session:{company:{id:'a'}},save:()=>true,
      upsertInventoryCloud(){split++;},upsertRepairCloud(){split++;},supabaseClient:{rpc:async(name,args)=>{
        calls++;
        if(fail || name!=='consume_repair_stock' || args.p_company!=='a') return {error:{message:'refused'}};
        return {data:{stock:{9:3},parts:[{sku:'F',qty:2,consumed:true}]}};
      }}};
    s.window=s; vm.createContext(s);
    const lk=read('js/lookup.js');
    vm.runInContext(lk.slice(lk.indexOf('function consumePartsFromRepair('),lk.indexOf('async function uploadWorkshopFile')),s);
    await s.consumePartsFromRepair(repair);
    assert(item.qty===5 && !repair.parts[0].consumed && !split,'P2-03: refused transaction changes neither side');
    fail=false; await Promise.all([s.consumePartsFromRepair(repair),s.consumePartsFromRepair(repair)]);
    await s.consumePartsFromRepair(repair);
    assert(!split && calls===2 && item.qty===3 && repair.parts[0].consumed,'P2-03: retry and double tap deduct once using a single RPC');
    let remote=5, booked=false;
    item.qty=5; repair.parts=[{sku:'F',qty:2}];
    s.supabaseClient.rpc=async(name,args)=>{
      if(args.p_repair!==8 || args.p_changes[0].stock!==9 || args.p_before[0].consumed) throw Error('wrong row');
      if(!booked){ booked=true; remote-=2; throw Error('lost response'); }
      return {data:{stock:{9:remote},parts:[{sku:'F',qty:2,consumed:true}]}};
    };
    const lost=await s.consumePartsFromRepair(repair);
    const unchanged=item.qty===5 && !repair.parts[0].consumed;
    await s.consumePartsFromRepair(repair);
    assert(lost===false && unchanged && booked && item.qty===remote && remote===3 && repair.parts[0].consumed,
      'P2-03: replay after a lost response accepts the committed balance without a second deduction');
    s.supabaseClient=null;
    const local={companyId:'a',parts:[{sku:'F',qty:1},{sku:'F',qty:9}]};
    const qty=item.qty;
    await s.consumePartsFromRepair(local);
    assert(item.qty===qty && local.parts.every(p=>!p.consumed),'P2-03: insufficient second line leaves the complete standalone booking untouched');
    const file='supabase/migrations/0013_consume_repair_stock.sql';
    const sql=fs.existsSync(path.join(root,file))?read(file):'';
    assert(/security invoker/i.test(sql) && /for update/i.test(sql) && /update public.inventory/i.test(sql) &&
      /update public.repairs/i.test(sql) && /except all/i.test(sql) && /current_parts<>booked/.test(sql) && /consumePartsFromRepair\(r,/.test(read('js/repairs.js')),
      'P2-03: both entry points use a locked compare-and-set transaction under RLS');
  }

  // P3-01. Public browser functions captured from main 158a2ab before extracting the three areas.
  {
    const expected=(
      'D26 L addInvoiceRow addRepairPhoto addSearchSite addVehiclePhoto afterCustomerVehicle appLogo applyCloudMemberships '+
      'applyMarkup applyPurchaseToInventory applySharedFileTo applyUiLang applyWorkshopPack appointmentToRepair '+
      'appointments archiveBeleg askConfirm askKmAndStartJob assignKdNr attachPurchaseOriginal audit auditPage '+
      'backupAllowed backupCounts backupCountsTotal backupWorkshopToCloud bindKbaEnter bindOriginal bindPl24Import '+
      'bindReceiptField bindShellEvents bindVinEnter boot buildDocHTML buildWorkshopRechnung canEdit canEditBooks capWords '+
      'captureSyncBase carThumb cashAutoClose cashBook cashPullCloud cashPushCloud cashStatus classifySyncError cleanVin '+
      'clone closeMobileMenus closeModal cloudBackupsModal cloudCompanyFilter cloudDeletes cloudDiagModal cloudDiagnostics '+
      'cloudForceRelogin cloudOwnerRole cloudSyncBannerHtml cloudSyncNowBtn cloudSyncTables cloudTableAllowed '+
      'collectInvoiceRows companyLabel companyRows completeLogin compressImageForOCR compressVehiclePhoto '+
      'computeInvoiceTotals confirmRowDelete consumePartsFromRepair consumeSharedWhatsApp convertRepairToInvoice '+
      'createInvoiceAuto createInvoiceDraft customerBlock customerFromRow customerModal customerName customerOf '+
      'customerOfVehicle customerToRow customers dLabel dashboard dateTidy dateTyping deDate deMoney dePrintName '+
      'defaultWorkshopProfile deleteCloudRow deleteExpense deleteExpenseCloud deleteInvoice deletePurchase discardDraft '+
      'docLang downloadEInvoice downloadInvoiceFile downloadOriginal downloadWorkshopFile draftsModal eInvoiceFor '+
      'editCustomer editExpense editInvoice editVehicle employees ensureCompanyProfiles ensureKd esc estimates '+
      'expenseAmounts expenseModal expenses exportEmail exportInvoicePDF exportPDF exportPrint exportWhatsApp fetchText '+
      'fillInvoicePartySelects fillVinFields financeModal finishCloudDelete flushRows fmtWhen footBlock forgotPasswordModal '+
      'freezeInvoiceParties fuelLabel getPrintFrame globalSearch goBack goPage grokOut grokPosLoad grokPosSave '+
      'guardUnsavedInvoice head helpPage id importHenryArticles ingestScheinFile initializeStorage integrations '+
      'invOriginalSku invUpper inventory invoiceDesigner invoiceForCustomer invoiceMergeMark invoiceModel invoicePrefix '+
      'invoiceState invoices invoicesForCustomer isAccountant isDev isLaborLine isOpenStatus isStorageReceipt '+
      'isWorkshopOwner isoDateToGerman issuedInvoices joinAddress journal laborText langOptions latNum lineSum lineVat '+
      'listShareBar listWorkshopBackups load loadAppointmentsFromCloud loadCompanyPages loadCustomersFromCloud '+
      'loadExpensesFromCloud loadInventoryFromCloud loadInvoicesFromCloud loadPurchasesFromCloud loadRaw '+
      'loadRepairsFromCloud loadVehiclesFromCloud localIdForCloudId login logoFit lookupEasyWerkstatt lookupKatyArticle '+
      'lookupKbaFree lookupKbaLocal lookupVin lookupVinEdge lookupVinNhtsa lookupVinVincario lowStock maintenanceDue '+
      'mapKbaFuel markActivePage markSyncError markSyncOk mergeByCompany mergeDbInto mergeSchein mergeWorkshopProfile '+
      'metaTbl migrateLegalName modal money mountDevDock nav navIcon newWorkshopModal nextAuftragNumber nextInvoiceNumber '+
      'nextKdNr nextStornoNumber normStatus noteWorkshopProfileChange numberInvoiceRows openCamera openCameraForPurchase '+
      'openDraft openKatySearch openPartsLink openPartsShop openProCamera openRepair openRepairDesk openRepairs '+
      'openScheinWizard openStorage openTeiltool openWebSearch openWhatsAppApp originalButton originalField page '+
      'parseAmount parseFahrzeugdaten parseHsnTsnHtml parseInvoiceLine parseVehicleOCR partsMarkup passwordResetScreen '+
      'patchWorkshop payCode payLabel paymentModal pendingDrafts pendingSyncCount performCloudDelete persistNow pickVinVal '+
      'pickWhatsApp pl24PanelHtml plT placeGrokFab plainTextDoc posTable preprocessSchein previewInvoice printDocMarkup '+
      'printLineName publishDatabase purchaseManualModal purchases pushWorkshopProfile pwEyeEnhance queueCloudDelete '+
      'readOpenAI receiptField receiptFile receiptLink receiptPath refreshInvoiceSums refreshInvoiceVat relatedDocsBar '+
      'rememberKatyArticle rememberSyncBase removeSearchSite render renderWebSearch repairDesk repairEditModal '+
      'repairLaborTotal repairModal repairPartsTotal repairStatusClass repairs reports repushLocalWinners '+
      'reserveInvoiceNumber resolveCloudId resolveCloudProfile restoreOpenAI restoreWorkshopBackup retryPendingCloud '+
      'roleCan roleForCompany rowById rowDeleteButton runGrokCommand salutationOptions salutationText save sbReady '+
      'scanExpenseDocument scanPurchaseDocument scanScheinStartRepair scheduleSyncRerender scheinFileToCustomerVehicle '+
      'scrubUiLang searchSiteUrl searchSites sendCloudDelete setPartsMarkup setRepairStatus settings settleMemberships '+
      'sha1hex shareBar shopUrl showMergedIfIdle showSearchResults showSyncDetail shrinkLogo shrinkPhoto shrinkReceipt '+
      'simpleModal slimForStorage splitGross stLabel stepQty storageError storageTransaction stornoError stornoInvoice '+
      'stripTstBranding stripTstToken studio syncAllCloud syncBadge syncBase syncBaseKey syncFingerprint syncFingerprints '+
      'syncMetadata syncTimestamp syncUntracked syncWorkshopProfile t table taxRate teiltoolOpenUrl teiltoolUrl '+
      'toIsoDateOrNull toast todayISO toggleDevPanel totBlock touch uiLocale unpaidInvoices uploadReceipt '+
      'uploadWorkshopFile upsertAppointmentCloud upsertCustomerCloud upsertExpenseCloud upsertInventoryCloud '+
      'upsertInvoiceCloud upsertPurchaseCloud upsertRepairCloud upsertRow upsertVehicleCloud vagModelFromVin vehicleModal '+
      'vehicleName vehicleOf vehicles viewReceipt viewReceiptPDF vinMakeFromWmi vinModelYear visibleCompanies waBtn '+
      'waFileInput whatsappReady wireInvoiceUppercase workshop workshopInfo workshopLegalGaps workshopPack wpProfileSnap '+
      'writeOpenAI'
    ).trim().split(/\s+/);
    // Keep the storage open pending so the scripts register globals without logging in.
    const listeners={}, memory=new Map(), warnings=[];
    const sandbox={
      console:{warn:(...args)=>warnings.push(args),error:(...args)=>warnings.push(args),log(){}},
      indexedDB:{open:()=>({})},localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
      addEventListener:(name,fn)=>(listeners[name]??=[]).push(fn),setInterval(){},setTimeout(){},clearTimeout(){},
      location:{hostname:'localhost',search:'',hash:'',protocol:'https:',href:'https://localhost/'},navigator:{},
      document:{addEventListener(){},getElementById(){},querySelector(){},querySelectorAll(){return [];},documentElement:{},body:{}},
      URL,URLSearchParams,TextEncoder,TextDecoder,Blob
    };
    sandbox.window=sandbox.self=sandbox;
    vm.createContext(sandbox);
    const scripts=[...read('index.html').matchAll(/<script src="([^"]+)" defer>/g)].map(m=>m[1]);
    for(const src of scripts){
      const file=src.split('?')[0];
      if(file==='supabase-config.js') continue; // per-deployment credentials
      sandbox.document.currentScript={src:'https://localhost/'+src};
      vm.runInContext(read(file),sandbox,{filename:file});
    }
    const missing=expected.filter(name=>typeof sandbox[name]!=='function');
    assert(expected.length===397 && !missing.length,'P3-01: all 397 original globals survive ordered loading '+missing.join(', '));
    const appFiles=['purchases','expenses','workshop-settings'];
    const cache=read('sw.js');
    assert(appFiles.every(name=>{
      const i=scripts.findIndex(src=>src.startsWith('js/'+name+'.js?'));
      return i>=0 && i<scripts.findIndex(src=>src.startsWith('js/app.js?')) && cache.includes('./'+scripts[i]);
    }),'P3-01: extracted scripts loaded before app and precached');
    const D=sandbox.WP.Diagnostics;
    const pos=scripts.findIndex(f=>f.startsWith('js/diagnostics.js?'));
    assert(D && pos>=0 && pos<scripts.findIndex(f=>f.startsWith('js/core.js?')) && cache.includes('./'+scripts[pos]),
      'P3-03: diagnostics loaded before storage and precached');
    if(D){
      const login=(id,role)=>vm.runInContext('session='+JSON.stringify({company:{id},user:{role}}),sandbox);
      login('ws_a','manager');
      const secrets=['private@example.org','DE89370400440532013000','eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.fakeSignature',
        'aB7/'.repeat(350),'Customer Name','<Invoice>confidential</Invoice>','Bearer test-key'];
      const hostile=secrets.join(' ');
      const version=read('index.html').match(/CUR='([\d.]+)'/)[1];
      for(let i=0;i<205;i++) D.record('sync',i<5?'vehicles':'customers',new Error('network '+hostile));
      const saved=memory.get('wp.diagnostics.v1');
      const rows=D.report().split('\n');
      assert(rows.length===200 && JSON.parse(saved).length===200 && rows.every(r=>r.includes('customers') && r.includes('network') &&
        r.includes('ws_a') && r.includes(version) && /^\d{4}-\d\d-\d\dT/.test(r)),'P3-03: last 200 only, ISO time, workshop, release, classified table');
      for(const type of ['error','unhandledrejection']) for(const listener of listeners[type]) listener({error:hostile,reason:hostile,message:hostile});
      D.record(hostile,hostile,hostile);
      D.record('sync',hostile,hostile);
      sandbox.alert=sandbox.render=sandbox.toast=()=>{};
      sandbox.eInvoiceFor=()=>({ok:false,errors:[hostile],rules:['BR-01',hostile,'BR-01 '+hostile]});
      sandbox.db.invoices.push({id:'i',companyId:'ws_a',number:'RE-1'});
      sandbox.flushRows();
      sandbox.supabaseClient=null;
      await sandbox.downloadEInvoice('i');
      sandbox.storageError(hostile);
      sandbox.db.settings.cloudDeletes={ws_a:{repairs:['1']}};
      sandbox.finishCloudDelete('ws_a','repairs','1',true);
      await sandbox.WP.Numbers.allocate({rpc:async()=>({error:{code:'42501',message:hostile}})},{company:'ws_a'});
      sandbox.supabaseClient={from:()=>({select(){return this;},eq(){return this;},order(){return this;},
        range:async()=>({error:{message:'row-level security '+hostile}})})};
      await sandbox.loadCustomersFromCloud();
      sandbox.supabaseClient.from=()=>({select(){return this;},eq(){return this;},gt(){return this;},order(){return this;},range:async()=>({error:{message:'network '+hostile}})});
      const cash=sandbox.WP.Cash;
      await cash.pullCloud(sandbox.supabaseClient,cash.newBook('ws_a'));
      const report=D.report();
      assert(['Uncaught error','Unhandled rejection','Storage failure','Delete refused','Number reservation','DENIED','BR-01','customers company','cash_entries network'].every(v=>report.includes(v)),
        'P3-03: exceptions, storage, delete, numbering, rule and classified sync failures');
      let copied='';
      sandbox.navigator.clipboard={writeText:async text=>{copied=text;}};
      await D.copy();
      assert(copied===report && copied.length>0 && warnings.length && !secrets.some(x=>(copied+memory.get('wp.diagnostics.v1')+JSON.stringify(warnings)).includes(x)),
        'P3-03: clipboard, console and persisted entries omit hostile values');
      login('ws_b','developer');
      assert(!D.report().includes('ws_a'),'P3-03: another workshop cannot read these entries');
      for(const role of ['mechanic','accountant','office','warehouse']){
        login('ws_a',role); copied='';
        await D.copy();
        assert(!D.report() && !copied && !D.open(),'P3-03: no read or copy for '+role);
      }
      login('ws_a','developer');
      assert(D.report()===report,'P3-03: developer can read the workshop report');
      const stored=JSON.parse(memory.get('wp.diagnostics.v1'));
      stored[0].message=hostile;
      memory.set('wp.diagnostics.v1',JSON.stringify(stored));
      const reload={console:sandbox.console,session:vm.runInContext('session',sandbox),document:{currentScript:{src:scripts[pos]}},
        localStorage:{...sandbox.localStorage,setItem(){throw Error('quota');}},addEventListener(){}};
      reload.window=reload;
      vm.runInNewContext(read('js/diagnostics.js'),reload);
      assert(reload.WP.Diagnostics.report()===report,'P3-03: reload rebuilds safe messages from codes');
      reload.WP.Diagnostics.record('storage');
      assert(reload.WP.Diagnostics.report().endsWith('Storage failure'),'P3-03: quota failure leaves diagnostics in memory');
    }
  }

  // P1-10b: use the same cloud row across a restore, payment and cancellation.
  {
    const fake=require('./fakesupabase'), server=fake.withNumbering(fake({invoices:['id']}));
    const s=core(); s.console={warn(){}}; s.WP=s.window.WP={}; s.setInterval=s.setTimeout=()=>{}; s.clearTimeout=()=>{};
    for(const n of ['payments','numbering','invoice-lifecycle','cloud']) vm.runInContext(read('js/'+n+'.js'),s);
    vm.runInContext("session={company:{id:'w'},user:{role:'manager'}}; db={settings:{},customers:[{id:'restored',companyId:'w',cloudId:42}],vehicles:[],invoices:[]}; save=()=>true",s);
    const sb=s.window.supabaseClient=server.client();
    const row={company_id:'w',id:7,customer_id:1,invoice_number:'R',total_amount:100,metadata:{lines:[{name:'fixed'}],futureKey:'keep',snapshot:{name:'frozen'}}};
    server.tables.invoices=[row];
    const inv={id:'i',companyId:'w',cloudId:7,number:'R',total:100,customerId:'restored',snapshot:{dueDate:'2026-03-01'},numberSource:'server',lines:[],
      payments:[{id:'p',amount:23,date:'2026-01-01',method:'bank',note:''}],status:'storno',stornoBy:'ST-1',stornoById:'8'};
    await s.upsertInvoiceCloud(inv);
    assert(!inv.syncError && row.customer_id===1 && row.metadata.futureKey==='keep' && row.metadata.lines[0]?.name==='fixed' &&
      !row.metadata.snapshot.dueDate && !server.log.some(x=>x[0]==='update'),'P1-10b: protected invoice fields never dispatched on restore');
    assert(row.status==='partial' && row.paid_amount===23 && row.metadata.payments?.length===1 && row.metadata.stornoBy==='ST-1' &&
      row.metadata.lifecycleStatus==='storno','P1-10b: payments and cancellation marks arrive');
    const sql=partsFor('0011');
    function partsFor(prefix){
      const f=fs.readdirSync(path.join(root,'supabase/migrations')).find(f=>f.startsWith(prefix));
      return f?read('supabase/migrations/'+f):'';
    }
    assert(/security definer/i.test(sql) && sql.includes("wp_staff_can(p_company, 'billing')") && /company_id\s*=\s*p_company/.test(sql) &&
      /jsonb_object_keys/.test(sql) && /revoke all/i.test(sql),'P1-10b: billing-scoped security definer RPC filters mark names');
    if(sql){
      const allowed=sql.match(/allowed constant text\[\] := array\[([^\]]+)\]/)?.[1];
      const guard=partsFor('0010').match(/marks constant text\[\] := array\[([^\]]+)\]/)?.[1];
      assert(allowed && allowed===guard && /coalesce\(metadata, '\{\}'::jsonb\) \|\| p_marks/.test(sql),'P1-10b: merge allowed keys over stored metadata using the exact guard list');
      const cross=await sb.rpc('mark_issued_invoice',{p_company:'other',p_id:7,p_marks:{paid:true}});
      assert(cross.error && row.paid_amount===23,'P1-10b: the invoice must belong to the requested workshop');
      const bad=await sb.rpc('mark_issued_invoice',{p_company:'w',p_id:7,p_marks:{lines:[]}});
      assert(bad.error && row.metadata.lines.length===1,'P1-10b: reject protected keys');
      server.members=false; await s.upsertInvoiceCloud(inv);
      assert(inv.syncError && !server.log.some(x=>x[0]==='update'),'P1-10b: no full update on denial');
      server.members=true; server.offline=true; await s.upsertInvoiceCloud(inv);
      assert(inv.syncError && !server.log.some(x=>x[0]==='update'),'P1-10b: no full update on network failure');
      server.offline=false;
      const draft={...inv,cloudId:null,id:'d',number:'D',lifecycle:'draft',lines:[{name:'first'}]};
      await s.upsertInvoiceCloud(draft);
      draft.lines=[{name:'edited'}]; await s.upsertInvoiceCloud(draft);
      const remote=server.tables.invoices.find(x=>x.id===draft.cloudId);
      assert(remote?.metadata.lines[0].name==='edited','P1-10b: cloud draft remains editable');
      draft.lifecycle='issued'; draft.lines=[{name:'final'}]; await s.upsertInvoiceCloud(draft);
      assert(remote.metadata.lines[0].name==='final' && remote.metadata.lifecycle==='issued','P1-10b: issue an existing draft with all fields');
      draft.lifecycle='draft'; draft.lines=[]; await s.upsertInvoiceCloud(draft);
      assert(remote.metadata.lines.length===1 && draft.syncError,'P1-10b: stale draft cannot overwrite an issued invoice');
      server.unavailable=true; await s.upsertInvoiceCloud(inv);
      assert(!inv.syncError && row.customer_id===42,'P1-10b: missing RPC alone enables the legacy write');
    }
  }

  // P1-07: independent failures in the semantic model must identify their rule.
  {
    const s={console,document:{},db:{invoices:[]}}; s.window=s; vm.createContext(s);
    for(const n of ['payments','invoice-print','e-invoice']) vm.runInContext(read('js/'+n+'.js'),s);
    const E=s.WP.EInvoice, party={country:'DE',name:'A & B',address:'Weg 1, 12345 Berlin',taxId:'DE123456789',owner:'Test',phone:'123456789',email:'a@example.org',iban:'DE89370400440532013000'};
    const inv={number:'XR1',date:'2026-01-01',lines:[{name:'a',price:100,qty:1,tax:19},{name:'b',price:20,qty:1,tax:0,vatCategory:'Z'}],discount:6};
    const opts={profile:'xrechnung',buyerReference:'REF & 123'};
    const r=E.build(inv,party,party,opts);
    assert(r.ok && r.xml.includes('urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0') &&
      r.xml.includes('<ram:BuyerReference>REF &amp; 123') && r.xml.includes('DefinedTradeContact') && r.xml.includes('IBANID') &&
      r.xml.includes('SpecifiedTradePaymentTerms'),'P1-07: XRechnung context, buyer, contact, bank and terms');
    assert(typeof E.validate==='function','P1-07: pure local rule validator');
    if(E.validate){
      assert(!E.validate(r.model).length,'P1-07: mixed rates with discount validate');
      const fields=['guideline','number','date','type','currency','seller.name','buyer.name','seller.street','seller.country','buyer.street','buyer.country','lineTotal','taxBasis','grand','due','lines'];
      function failure(key,value,rule){
        const m=structuredClone(r.model), keys=key.split('.'), field=keys.pop();
        keys.reduce((o,k)=>o[k],m)[field]=value;
        assert(E.validate(m).includes(rule),'P1-07: '+rule+' on '+key);
      }
      fields.forEach((f,i)=>failure(f,f==='lines'?[]:null,'BR-'+String(i+1).padStart(2,'0')));
      for(const [k,id] of [['lineTotal','CO-10'],['taxBasis','CO-13'],['grand','CO-15']]) failure(k,99,'BR-'+id);
      for(const [i,t] of r.model.taxRows.entries()) failure('taxRows.'+i+'.basis',88,'BR-'+t.cat+'-08');
      failure('iban','DE00370400440532013000','BR-61');
      failure('terms','','BR-CO-25');
      failure('means','','BR-DE-1'); failure('contact',null,'BR-DE-2'); failure('buyerReference',' ','BR-DE-15');
      const paid=E.build({...inv,payment:'cash',paid:true},party,party,opts);
      assert(paid.ok && paid.model.means==='10' && paid.model.due===0 && paid.model.terms,'P1-07: no fictitious transfer on cash settlement');
      const bad=E.build(inv,{...party,owner:'',iban:''},party,{profile:'xrechnung'});
      assert(!bad.xml && !bad.ok && bad.errors.join().includes('BR-DE-15') && bad.errors.join().includes('BR-DE-2'),'P1-07: incomplete XRechnung blocked');
      // A6. First export wins across profiles, devices and changes to payment or prompts.
      const sent=[], notices=[];
      Object.assign(s,{Blob,TextEncoder,crypto:require('crypto').webcrypto,save:async()=>true,toast:m=>notices.push(m),
        document:{body:{appendChild(){}},createElement:()=>({click(){},remove(){}})},
        URL:{createObjectURL:b=>{sent.push(b);return 'blob:test';}},setTimeout(){},
        session:{company:{id:'w'}},rowById:()=>s.db.invoices[0],invoiceModel:()=>({w:party,cust:party,total:r.totals.grand})});
      vm.runInContext(read('js/backup.js'),s);
      const original=s.eInvoiceFor;
      let archived,missing=false;
      s.supabaseClient={from:table=>({
        select(){return this;},eq(){return this;},maybeSingle:async()=>missing?{error:{code:'PGRST205'}}:{data:archived},
        insert:async row=>{archived=structuredClone(row);return {};},single:async()=>({data:archived})
      })};
      const issued={...inv,id:'i',companyId:'w',total:r.totals.grand};
      s.db.invoices=[issued];
      await s.downloadEInvoice('i',opts);
      const bytes=await sent[0].text();
      issued.payments=[{amount:10}];
      s.eInvoiceFor=()=>{throw Error('must never rebuild');};
      await s.downloadEInvoice('i',{...opts,buyerReference:'different',buyerEmail:'changed@example.invalid'});
      s.db.invoices=[{...issued,issuedXml:undefined}];
      await s.downloadEInvoice('i');
      assert(sent.length===3 && await sent[1].text()===bytes && await sent[2].text()===bytes &&
        bytes.includes('REF &amp; 123') && archived.sha256===await s.WP.Backup.sha256(bytes),
        'A6: identical signed-off XML served locally and remotely after edits and payments');
      s.db.invoices[0].issuedXml.xml+='x';
      assert(!await s.downloadEInvoice('i') && sent.length===3,'A6: reject archive corruption without regeneration');
      missing=true; s.eInvoiceFor=original;
      s.db.invoices=[{...inv,id:'i',companyId:'w'}];
      assert(await s.downloadEInvoice('i',opts) && s.db.invoices[0].issuedXml.sha256 && notices.some(x=>x.includes('0014')),
        'A6: before migration a saved local copy is clearly identified');
      s.supabaseClient=null; s.save=()=>false;
      assert(!await s.downloadEInvoice('i') && sent.length===4,'A6: no download on failed local persistence');
      s.save=()=>true;
      const winner={xml:bytes,profile:'xrechnung',sha256:await s.WP.Backup.sha256(bytes)};
      s.supabaseClient={from:()=>({
        select(){return this;},eq(){return this;},maybeSingle:async()=>({data:null}),
        insert:async()=>({error:{code:'23505'}}),single:async()=>({data:winner})
      })};
      s.db.invoices=[{...inv,id:'i',companyId:'w'}];
      await s.downloadEInvoice('i',{...opts,buyerReference:'losing reference'});
      assert(sent.length===5 && await sent[4].text()===bytes,'A6: concurrent first downloads return the first committed XML');
      s.WP.Backup.apply(s.db,'w',{invoices:[{...inv,id:'i',companyId:'w'}]});
      assert(s.db.invoices[0].issuedXml?.sha256===winner.sha256,'A6: an earlier snapshot cannot clear the archived XML');
      s.supabaseClient=null;
      for(const [seller,buyer,rule] of [[{...party,country:''},party,'BR-09'],[party,{...party,country:''},'BR-11']]){
        const badCountry=E.build(inv,seller,buyer);
        assert(!badCountry.ok && badCountry.rules.includes(rule) && badCountry.errors.join().includes('Ländercode'),'A7: explicit country required '+rule);
      }
      for(const vatCategory of [undefined,'K','G','O']){
        const zero=E.build({...inv,lines:[{...inv.lines[1],vatCategory}]},party,party);
        assert(!zero.ok && zero.errors.join().includes('Steuerkategorie'),'A7: no assumed category Z for '+vatCategory);
      }
      // Exempt (E, e.g. § 19 UStG) and reverse charge (AE, § 13b UStG): only with the stated reason, never assumed (31.12.2026).
      { const vat={...party,taxId:'DE123456789'}, line=c=>({...inv.lines[1],tax:0,vatCategory:c}), why='Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.';
        for(const c of ['E','AE']){
          const none=E.build({...inv,lines:[line(c)]},vat,vat);
          assert(!none.ok && none.errors.join().includes('Befreiungsgrund'),'A7: category '+c+' is refused without its reason');
          const ok=E.build({...inv,lines:[line(c)],vatReason:why},vat,vat);
          assert(ok.ok && ok.xml.includes('<ram:CategoryCode>'+c+'</ram:CategoryCode>') && !ok.xml.includes('<ram:CategoryCode>Z<') &&
            ok.xml.includes('<ram:ExemptionReason>'+why+'</ram:ExemptionReason><ram:BasisAmount>') && ok.xml.includes('<ram:CalculatedAmount>0.00<'),
            'A7: category '+c+' with its reason is written to the lines and the tax summary, tax 0.00: '+(ok.errors||[]).join());
        }
        const mixed=E.build({...inv,lines:[line('E'),line('Z')],vatReason:why},vat,vat);
        assert(!mixed.ok && mixed.errors.join().includes('verschiedene Steuerkategorien'),'A7: two kinds of 0 % in one invoice are refused');
        const noBuyerVat=E.build({...inv,lines:[line('AE')],vatReason:'§ 13b UStG'},vat,{...vat,taxId:''});
        assert(!noBuyerVat.ok && noBuyerVat.errors.join().includes('13b'),'A7: reverse charge needs the VAT number of both sides');
        const small=E.build({...inv,lines:[line('E')],vatReason:why},{...vat,taxId:'',steuerNr:'22/123/45678'},vat);
        assert(small.ok && small.xml.includes('<ram:SellerTradeParty><ram:ID>22/123/45678</ram:ID><ram:Name>') && small.xml.includes('schemeID="FC">22/123/45678<'),
          'A7: a seller with a tax number only carries it as seller identifier too (BR-CO-26): '+(small.errors||[]).join());
        const withVat=E.build({...inv,lines:[line('E')],vatReason:why},vat,vat);
        assert(withVat.ok && !withVat.xml.includes('<ram:SellerTradeParty><ram:ID>'),'A7: a seller with a VAT number gets no extra identifier'); }
      for(const line of [null,{}, {name:'x',qty:1,tax:19},{name:'x',price:1,tax:19},{name:'x',price:1,qty:1}]){
        const incomplete=E.build({...inv,lines:inv.lines.concat(line)},party,party);
        assert(!incomplete.ok && !incomplete.xml && incomplete.errors.join().includes('Position 3'),'A7: refuse incomplete line '+JSON.stringify(line));
      }
      const tie={number:'RE-TIE',date:inv.date,net:42.50,total:50.57,lines:[{name:'Service',qty:1,price:42.5,tax:19}]};
      const before=JSON.stringify(tie);
      const compatibility=E.build(tie,party,party,{printedTotal:tie.total});
      assert(compatibility.ok && compatibility.totals.taxTotal===8.07 && compatibility.totals.grand===50.57 &&
        JSON.stringify(tie)===before,'A8: issued 42.50 at 19% retains historical 8.07 VAT, no amount mutation');
      let msg=''; s.toast=t=>msg=t; s.eInvoiceFor=()=>bad;
      s.session={company:{id:'w'}}; s.db.invoices=[{...inv,id:'i',companyId:'w'}]; s.rowById=()=>s.db.invoices[0];
      assert(!await s.downloadEInvoice('i') && msg.includes('BR-DE-15'),'P1-07: failed download names the rule');
    }
  }

  // P1-08: XML and PDF bytes are independent from the scan, including in backups.
  {
    const file='js/invoice-receive.js';
    assert(fs.existsSync(path.join(root,file)),'P1-08: original invoice import is available');
    if(fs.existsSync(path.join(root,file))){
      const s={crypto:require('crypto').webcrypto,TextEncoder,TextDecoder,Blob,console,DOMParser:require('./fakexml')};
      s.window=s; vm.createContext(s);
      for(const n of ['backup','invoice-receive','cloud']) vm.runInContext(read('js/'+n+'.js'),s);
      const R=s.WP.InvoiceReceive,B=s.WP.Backup;
      const ubl='<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:a="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:b="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><b:ID>U1</b:ID><b:DocumentCurrencyCode>EUR</b:DocumentCurrencyCode><b:IssueDate>2026-01-02</b:IssueDate><a:AccountingSupplierParty><a:Party><a:PartyLegalEntity><b:RegistrationName>A &amp; B</b:RegistrationName></a:PartyLegalEntity></a:Party></a:AccountingSupplierParty><a:TaxTotal><b:TaxAmount>19</b:TaxAmount></a:TaxTotal><a:LegalMonetaryTotal><b:TaxExclusiveAmount>100</b:TaxExclusiveAmount><b:TaxInclusiveAmount>119</b:TaxInclusiveAmount><b:PayableAmount>99</b:PayableAmount></a:LegalMonetaryTotal></Invoice>';
      const cii='<r:CrossIndustryInvoice xmlns:r="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:a="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"><r:ExchangedDocument><a:ID>C1</a:ID><a:IssueDateTime><a:DateTimeString>20260102</a:DateTimeString></a:IssueDateTime></r:ExchangedDocument><r:SupplyChainTradeTransaction><a:ApplicableHeaderTradeAgreement><a:SellerTradeParty><a:Name>A &amp; B</a:Name></a:SellerTradeParty></a:ApplicableHeaderTradeAgreement><a:ApplicableHeaderTradeSettlement><a:InvoiceCurrencyCode>EUR</a:InvoiceCurrencyCode><a:SpecifiedTradeSettlementHeaderMonetarySummation><a:TaxBasisTotalAmount>100</a:TaxBasisTotalAmount><a:TaxTotalAmount>19</a:TaxTotalAmount><a:GrandTotalAmount>119</a:GrandTotalAmount></a:SpecifiedTradeSettlementHeaderMonetarySummation></a:ApplicableHeaderTradeSettlement></r:SupplyChainTradeTransaction></r:CrossIndustryInvoice>';
      for(const [xml,no] of [[ubl,'U1'],[cii,'C1']]){
        const v=R.parse(xml);
        assert(v.number===no && v.date==='2026-01-02' && v.supplier==='A & B' && v.net===100 && v.tax===19 && v.total===119,'P1-08: exact header fields '+no);
      }
      for(const text of ['<!DOCTYPE Invoice>'+ubl,ubl.replace('119','120'),'<Invoice/>']){
        let failed=false; try{R.parse(text);}catch(e){failed=true;}
        assert(failed,'P1-08: incomplete, unsafe or inconsistent XML refused');
      }
      const blobs={},sb={storage:{from:b=>({
        async upload(p,bytes,opt){if(opt.upsert!==false && blobs[b+p]) throw Error('overwrite');blobs[b+p]=new Blob([bytes],{type:opt.contentType});return {};},
        async download(p){return {data:blobs[b+p]};}
      })}};
      // A1–A5. Exercise the same selection handler as the purchase form.
      vm.runInContext(read('js/purchases.js'),s);
      const reviewStore={settings:{},purchases:[],expenses:[],invoices:[],inventory:[],journal:[]};
      const reviewServer=require('./fakesupabase')({purchases:['id']});
      const audit=[];
      let seq=0, fields, reads=0, archivedHash;
      const Parser=s.DOMParser;
      s.DOMParser=class extends Parser {
        parseFromString(...args){
          assert(reads>0 && archivedHash?.length===64,'A1: SHA-256 metadata and verified storage read precede XML parsing');
          return super.parseFromString(...args);
        }
      };
      const fake=reviewServer.client();
      fake.storage={from:b=>{
        const bucket=sb.storage.from(b);
        return {...bucket,upload:async(key,bytes,opts)=>{
          archivedHash=opts.metadata?.sha256;
          return bucket.upload(key,bytes,opts);
        },download:async key=>{ reads++; return bucket.download(key); }};
      }};
      Object.assign(s,{session:{company:{id:'w',currency:'EUR'}},db:reviewStore,supabaseClient:fake,
        id:()=>String(++seq),todayISO:()=>'2026-01-03',touch:x=>x,save:()=>true,audit:(...args)=>audit.push(args),
        canEditBooks:()=>true,companyRows:k=>reviewStore[k],closeModal(){},render(){},toast(){},money:String,
        $:key=>fields[key]||=( {isConnected:true,closest:()=>({})} ),splitGross:()=>({tax:19}),cloudCompanyFilter:q=>q.eq('company_id','w')});
      const select=async text=>{
        fields={}; reads=0;
        const commit=s.bindOriginal('purchase');
        fields['#originalFile'].files=[new Blob([text])];
        await fields['#originalFile'].onchange();
        return commit;
      };
      const badFiles=[cii.replace('<a:ID>C1','<a:TypeCode>381</a:TypeCode><a:ID>C1'),'<CreditNote/>',
        ubl.replace('EUR','USD'),ubl.replace('119','0'),ubl.replace('119','121')];
      for(const xml of badFiles){
        const commit=await select(xml), row=reviewStore.purchases.at(-1);
        let refused=false; try{await commit({companyId:'w'});}catch(e){refused=true;}
        assert(refused && row.original.review && !s.purchaseBooked(row) && row.original.sha256===await B.sha256(xml) &&
          await (await R.verifiedBlob(fake,'w',row.original)).text()===xml && !row.total_amount &&
          reviewServer.tables.purchases.at(-1).original_invoice.review===row.original.review,
          'A1: retain unbookable source and sync the manual review reason '+reviewStore.purchases.length);
      }
      assert(!reviewStore.inventory.length && !reviewStore.journal.length,'A1: no posting or inventory change for review');
      const v=R.parse(ubl.replace('<a:PartyLegalEntity>', '<a:PartyTaxScheme><b:CompanyID>DE123</b:CompanyID><a:TaxScheme><b:ID>VAT</b:ID></a:TaxScheme></a:PartyTaxScheme><a:PartyLegalEntity>'));
      const match={supplier:v.supplier,date:v.date,invoice_number:v.number,total_amount:119,currency:'EUR',vatId:'de 123'};
      assert(v.vatId==='DE123' && !R.mismatch(match,v) &&
        Object.keys(match).every(k=>R.mismatch({...match,[k]:'different'},v)),
        'A2: require matching supplier, number, date, total, currency and VAT ID');
      const commit=await select(ubl);
      const edited={companyId:'w',id:'edited',supplier:'Edited',invoice_number:'New',date:'2026-01-03'};
      await commit(edited);
      assert(edited.original.parsed.supplier==='A & B' && edited.original.parsed.number==='U1' &&
        edited.original.parsed.date==='2026-01-02' && edited.original.edits.number==='New' &&
        edited.original.edits.supplier==='Edited' && edited.original.edits.date===edited.date && edited.total_amount===119,
        'A3: prefill edits coexist with untouched parsed fields and amounts');
      reviewStore.purchases.push(edited);
      s.prompt=()=>''; s.deletePurchase(edited.id);
      assert(!edited.original.void && s.deleteCloudRow('purchases',edited)===false,'A4: empty reason and direct delete are refused');
      s.prompt=()=>'Duplicate'; s.deletePurchase(edited.id);
      const taxBook=require(path.join(root,'js/tax-book.js'));
      assert(edited.original.void.reason==='Duplicate' && reviewStore.purchases.includes(edited) &&
        audit.some(([action])=>action==='purchase.void') && !taxBook.purchaseRows(reviewStore.purchases,taxBook.period('2026')).length,
        'A4: documented void keeps original, audits and excludes void and review rows from tax book');
      const migrationA=read('supabase/migrations/0014_invoice_originals.sql');
      assert(/before update or delete on public.purchases/i.test(migrationA) && /old.original_invoice is not null/i.test(migrationA) &&
        /is distinct from \(old.original_invoice/.test(migrationA),'A4: SQL guard protects deletes and replacement of originals');
      B.apply(reviewStore,'w',{purchases:[{companyId:'w',id:'edited'}]});
      assert(reviewStore.purchases.includes(edited) && edited.original.void,'A4: restore cannot undo an attachment or void');
      s.DOMParser=Parser;
      const pdf=new Blob(['%PDF-1.7\n',new Uint8Array([0,255,1])],{type:'application/pdf'});
      s.WP.loadPdfReader=async()=>({getDocument:()=>({promise:Promise.resolve({getAttachments:async()=>({
        'credit.xml':{filename:'credit.xml',content:new TextEncoder().encode('<CreditNote/>')}}),destroy(){}})})});
      const hybrid=await R.receive(fake,'w','purchase',pdf);
      assert(hybrid.review.includes('CreditNote') && hybrid.sha256===await B.sha256(await pdf.arrayBuffer()) &&
        (await R.verifiedBlob(fake,'w',hybrid)).size===pdf.size,'A1: a hybrid credit note retains the complete PDF');
      s.WP.loadPdfReader=async()=>({getDocument:()=>({promise:Promise.resolve({getAttachments:async()=>({'doc.xml':{filename:'doc.xml',content:new TextEncoder().encode(cii)}}),destroy(){}})})});
      const store={purchases:[],expenses:[],settings:{}};
      for(const [blob,kind,no] of [[new Blob([ubl],{type:'application/xml'}),'purchase','U1'],[pdf,'expense','C1']]){
        const original=await R.receive(sb,'w',kind,blob);
        const bytes=new Uint8Array(await blob.arrayBuffer());
        assert(original.parsed.number===no && original.sha256===await B.sha256(bytes) &&
          Buffer.from(await blobs['workshop-receipts'+original.ref.slice(8)].arrayBuffer()).equals(Buffer.from(bytes)),'P1-08: unchanged bytes and hash '+kind);
        store[kind+'s'].push({id:no,companyId:'w',original});
      }
      const server=require('./fakesupabase')({purchases:['id'],expenses:['id']});
      s.supabaseClient=server.client(); s.db=store; s.session={company:{id:'w'},user:{role:'manager'}};
      s.save=()=>{}; s.setTimeout=()=>{}; s.clearTimeout=()=>{};
      s.cloudCompanyFilter=q=>q.eq('company_id','w');
      s.mergeByCompany=(table,rows)=>{store[table]=rows;return [];};
      const refs=store.purchases.concat(store.expenses).map(x=>x.original);
      for(const row of store.purchases.concat(store.expenses)) row.receipt_url='scan';
      await s.upsertPurchaseCloud(store.purchases[0]); await s.upsertExpenseCloud(store.expenses[0]);
      store.purchases=[]; store.expenses=[];
      await s.loadPurchasesFromCloud(); await s.loadExpensesFromCloud();
      const pulled=store.purchases.concat(store.expenses);
      assert(pulled.length===2 && pulled.every((row,i)=>row.receipt_url==='scan' && row.original?.ref===refs[i].ref &&
        row.original?.sha256===refs[i].sha256),'P1-08: cloud round trip retains scans and original hashes independently');
      const migration=read('supabase/migrations/0012_original_invoices.sql');
      assert(migration.includes('application/xml') && migration.includes('workshop-receipts') &&
        ['purchases','expenses'].every(table=>migration.includes('alter table public.'+table+' add column original_invoice jsonb')),
        'P1-08: schema stores references and the receipt bucket accepts XML');
      assert(['sw.js','index.html'].every(f=>read(f).includes('js/invoice-receive.js')) &&
        ['purchase','expense'].every(kind=>read('js/'+kind+'s.js').includes("bindOriginal('"+kind+"'")),'P1-08: import is wired into both forms and cached');
      const built=B.build(store,'w',new Date().toISOString());
      await B.backupFiles(sb,'w',built); await B.seal(built.pack);
      const files=built.pack.manifest.files;
      assert(files.length===2 && built.pack.manifest.complete && files.every(f=>f.sha256),'P1-08: both originals copied into manifest');
      delete blobs['workshop-receipts'+store.purchases[0].original.ref.slice(8)];
      const restored=await B.restoreFiles(sb,built.pack);
      assert(restored.ok && await R.verifiedBlob(sb,'w',store.purchases[0].original),'P1-08: verified XML original survives restore');
      const key='workshop-receipts'+store.expenses[0].original.ref.slice(8);
      blobs[key]=new Blob(['different']);
      const conflict=await B.restoreFiles(sb,built.pack);
      assert(!conflict.ok && conflict.problems.some(x=>x.includes('fingerprint conflict')) && await blobs[key].text()==='different',
        'A5: an existing original with a different hash remains untouched');
      delete blobs[B.BUCKET_BACKUP+store.expenses[0].original.ref.slice(8)];
      blobs['workshop-receipts'+store.expenses[0].original.ref.slice(8)]=new Blob(['changed']);
      await B.backupFiles(sb,'w',built);
      assert(built.pack.manifest.failed.length===1,'P1-08: verify original hash before copying');
    }
  }

  // P0-04. The chain deliberately qualifies all application objects and expands DDL loops.
  // Read SQL as text only, including references inside the PL/pgSQL function bodies.
  {
    const dir='supabase/migrations';
    const files=fs.existsSync(path.join(root,dir))?fs.readdirSync(path.join(root,dir)).filter(x=>x.endsWith('.sql')).sort():[];
    assert(files.length>0 && files.every((f,i)=>f.startsWith(String(i+1).padStart(4,'0')+'_')),
      'P0-04: contiguous ordered migrations from 0001');
    const strip=s=>s.replace(/\/\*[\s\S]*?\*\/|--[^\n]*/g,' ').replace(/\s+/g,' ').trim();
    const parts=files.map(f=>strip(read(dir+'/'+f)));
    const sql=parts.join(' ');
    const tables=new Set(), rls=new Set(), functions=new Set(), required=new Set(), calls=new Set();
    for(const name of ['cloud','cash','backup','numbering','auth','e-invoice']){
      const js=read('js/'+name+'.js');
      for(const m of js.matchAll(/(?<!\.storage)\.from\(\s*['"](\w+)['"]/g)) required.add(m[1]);
      if(name==='cloud'){
        const targets=js.match(/function cloudSyncTables\(\)\s*\{([\s\S]*?)\n\}/)?.[1]||'';
        for(const m of targets.matchAll(/\[\s*['"](\w+)['"]\s*,/g)) required.add(m[1]);
      }
      for(const m of js.matchAll(/(?:\.rpc\(|\bcall\(sb,)\s*['"](\w+)['"]/g)) calls.add(m[1]);
    }
    function checkOrder(source){
      const seen=new Set(), errors=[];
      // A reference without its schema could otherwise evade the public.* scan.
      const objects=new Set([...source.matchAll(/create (?:or replace )?(?:table|function|sequence|view|type)(?: if not exists)? public\.(\w+)/gi)].map(m=>m[1]));
      for(const m of source.matchAll(/\b(?:from|join|references|update|insert into|alter table|on|execute function) (\w+)\b(?!\.)/gi)){
        if(objects.has(m[1])) errors.push('unqualified '+m[1]);
      }
      for(const m of source.matchAll(/\bpublic\.(\w+)/gi)){
        const key=m[1].toLowerCase(), before=source.slice(Math.max(0,m.index-70),m.index);
        const create=/\bcreate (?:or replace )?(table|function|sequence|view|type)(?: if not exists)? $/i.exec(before);
        if(create){
          seen.add(key);
          if(create[1]==='table' && /^\s*\(\s*id (?:bigserial|bigint generated always as identity)/i.test(source.slice(m.index+m[0].length))) seen.add(key+'_id_seq');
        }else if(!seen.has(key)) errors.push(key);
      }
      return errors;
    }
    if(files.length){
      assert(!/\bexecute (?:format|replace)\b|\bdo \$\$/i.test(sql) && parts.every(p=>/^begin; .*commit;$/i.test(p)),
        'P0-04: transactional files with explicit DDL');
      for(const m of sql.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)) tables.add(m[1]);
      for(const m of sql.matchAll(/alter table public\.(\w+) enable row level security/gi)) rls.add(m[1]);
      for(const m of sql.matchAll(/create (?:or replace )?function public\.(\w+)/gi)) functions.add(m[1]);
      for(const bucket of ['workshop-receipts','workshop-backup-files']){
        assert(sql.includes("values ('"+bucket+"', '"+bucket+"', false,"),'P0-04: private storage bucket '+bucket);
      }
      assert(required.size>=13 && calls.size>=2,'P0-04: discover client relations and numbering RPCs');
      for(const name of required){
        const policies=new RegExp('create policy [^;]*? on public\\.'+name+'\\b','i');
        assert(tables.has(name) && policies.test(sql),'P0-04: client table and policy '+name);
      }
      for(const name of calls) assert(functions.has(name),'P0-04: client RPC '+name);
      for(const name of tables) assert(rls.has(name),'P0-04: RLS on '+name);
      assert(!/disable row level security|(?:using|with check)\s*\(+\s*true\s*\)/i.test(sql),'P0-04: no unconditional policies or disabled RLS');
      const errors=checkOrder(sql);
      assert(!errors.length,'P0-04: objects defined before use '+errors.join(', '));
      assert(checkOrder('alter table public.later enable row level security; create table public.later(id int);').length===1 &&
        checkOrder('select public.later(); create function public.later()').length===1 &&
        checkOrder('select * from later; create table public.later(id int);').length===1,'P0-04: reject forward table and function references');
      function columns(table){
        const body=sql.split(new RegExp('create table (?:if not exists )?public\\.'+table+' \\(','i'))[1]?.split(');')[0]||'';
        return body.split(',').map(col=>col.trim().split(' ')[0]).sort().join(' ');
      }
      const common='id company_id metadata created_at updated_at created_by updated_by ';
      for(const [name,extra] of Object.entries({
        customers:'customer_number first_name last_name company_name phone mobile email street postal_code city country tax_id notes name address',
        invoices:'customer_id vehicle_id work_order_id invoice_number status issue_date due_date subtotal tax_amount total_amount paid_amount notes'
      })){
        assert(columns(name)===(common+extra).split(' ').sort().join(' ') && new RegExp('public\\.'+name+' \\([^;]*metadata jsonb').test(sql),
          'P0-04: reported '+name+' columns');
      }
      assert(!/\b(metadata|updated_at)\b/.test(columns('repairs')) && /\bphotos\b/.test(columns('repairs')),'P0-04: repair photos without metadata or updated_at');
    }
    // P1-10. Compare the entire row except the explicit marks, including future columns.
    const guard=parts.find(p=>p.includes('wp_guard_issued_invoice'))||'';
    assert(/before update or delete on public\.invoices for each row execute function public\.wp_guard_issued_invoice\(\)/i.test(guard),
      'P1-10: issued invoice guard runs on updates and deletes');
    if(guard){
      assert(guard.includes("if coalesce(old.invoice_number, '') = '' or old.metadata ->> 'lifecycle' = 'draft' then if tg_op = 'DELETE' then return old; end if; return new; end if;") &&
        /if tg_op = 'DELETE' then raise exception/.test(guard) && !/current_user|session_user|pg_trigger_depth|auth\.uid/.test(guard),
        'P1-10: old row controls issue state and no privileged bypass');
      const keys='payments paid paidAmount openAmount paymentStatus payment lifecycleStatus stornoAt stornoBy stornoById stornoRequest replacedBy replacedById'.split(' ');
      const values=name=>[...(guard.match(new RegExp(name+' constant text\\[\\] := array\\[([^\\]]+)\\]'))?.[1]||'').matchAll(/'(\w+)'/g)].map(m=>m[1]).sort().join(' ');
      assert(values('marks')===keys.sort().join(' ') && values('fields')==='metadata paid_amount status updated_at updated_by',
        'P1-10: exact row and metadata allowlists');
      assert(guard.includes('to_jsonb(new) - fields is distinct from to_jsonb(old) - fields') &&
        guard.includes("coalesce(new.metadata, '{}'::jsonb) - marks is distinct from coalesce(old.metadata, '{}'::jsonb) - marks then raise exception"),
        'P1-10: reject changes outside both allowlists');
      const cancellation=sql.match(/function public\.cancel_invoice\([^$]+security definer[^$]+\$\$(.*?)end \$\$;/i)?.[1]||'';
      const update=cancellation.match(/update public\.invoices set (.*?) where id = o.id;/)?.[1]||'';
      assert(/^metadata = md \|\| jsonb_build_object\(.*\), updated_at = at_ts$/.test(update) &&
        [...update.matchAll(/'(\w+)',/g)].every(m=>keys.includes(m[1]) || m[1]==='storno') && update.includes("'stornoRequest'"),
        'P1-10: security definer cancellation uses permitted marks');
      const rollback=strip(read('supabase/rollback/issued-invoices.sql'));
      assert(rollback.includes('drop trigger if exists wp_guard_issued_invoice on public.invoices; drop function if exists public.wp_guard_issued_invoice();'),
        'P1-10: separate rollback removes trigger before function');
    }
  }
  {
    const tool=path.join(root,'tools/bump-version.js');
    assert(fs.existsSync(tool),'P3-02: release tool exists');
    if(fs.existsSync(tool)){
      const bump=require(tool);
      const sources=['index.html','sw.js','tests/run.js'].map(read);
      const version=sources[0].match(/CUR='([\d.]+)'/)[1];
      assert(bump(sources[2],version,'8.90.123').includes("run('?v=1.70.0&th="),'P3-02: stale invitation fixture remains historical');
      for(const source of sources){
        const versions=s=>[...s.replace("run('?v=1.70.0&th=","run('?th=").replaceAll('\\.','.').matchAll(/(?:CUR='|baymeister-v|[?]v=|version )(\d+\.\d+\.\d+)/g)].map(m=>m[1]);
        const current=versions(source), next=versions(bump(source,version,'8.90.123'));
        assert(current.length>1 && current.every(v=>v===version) && next.length===current.length && next.every(v=>v==='8.90.123'),
          'P3-02: release references agree and bump together in memory');
      }
    }
  }

  /* P0-08: restart against the same fake disk, including a failure AFTER put succeeds. */
  {
    const disk=require('./fakeindexeddb')(), key='baymeister_v1', photo='p'.repeat(30000);
    const old={settings:{},archive:Array.from({length:270},(_,id)=>({id,locked:true,html:'doc'+id})),
      purchases:[{id:'p',receipt:photo}],vehicles:[{id:'v',photo}],
      repairs:[{id:'r',photos:Array.from({length:6},(_,n)=>({url:photo+n}))}]};
    const keys={[key]:'bad json',[key+'_bak']:JSON.stringify(old)};
    async function open(indexedDB,items=keys){
      const alerts=[];
      const s={window:{indexedDB,addEventListener(){},alert:m=>alerts.push(m)},localStorage:{
        getItem:k=>items[k]||null,setItem:(k,v)=>{items[k]=v;},removeItem:k=>{delete items[k];}
      },console:{warn(){},error(){}},document:{},setTimeout,clearTimeout,alerts};
      vm.runInNewContext(read('js/core.js'),s);
      await s.window.storageReady;
      return s;
    }
    const a=await open(disk);
    assert(a.window.storageReady && a.window.db.archive?.length===270,'P0-08: ready after atomic migration from the valid backup key');
    if(a.window.storageReady){
      const complete=d=>d.archive.length===270 && d.vehicles[0].photo===photo && d.repairs[0].photos[5]?.url===photo+'5' && d.purchases[0].receipt===photo;
      assert(complete(a.window.db) && !keys[key] && !keys[key+'_bak'],'P0-08: migration keeps documents and releases old keys after commit');
      a.window.db.archive[0].html='saved';
      assert(await a.save(true)===true,'P0-08: immediate save resolves only after commit');
      keys[key]=JSON.stringify({archive:[]});
      const b=await open(disk);
      assert(complete(b.window.db) && b.window.db.archive[0].html==='saved','P0-08: IndexedDB wins on restart over stale legacy data');
      const original=b.window.db;
      original.archive[0].html='pending'; original.purchases[0].receipt='changed';
      disk.abortNext=true;
      assert(await b.save(true)===false && b.alerts.length && b.window.db===original && original.archive[0].html==='pending' &&
        original.repairs[0].photos.length===6,'P0-08: an aborted transaction alerts and preserves unsaved memory');
      const c=await open(disk);
      assert(complete(c.window.db) && c.window.db.archive[0].html==='saved','P0-08: failed write leaves entire previous snapshot intact');
      const blocked=await open(undefined);
      assert(!await blocked.window.storageReady && blocked.alerts.length,'P0-08: cannot start on stale fallback after migration');
      c.window.db.archive[0].html='newer';
      assert(await c.save(true) && !await a.save(true) && a.alerts.length && (await open(disk)).window.db.archive[0].html==='newer',
        'P0-08: stale tab cannot overwrite a committed snapshot');
      const fresh=require('./fakeindexeddb')(), source={[key]:JSON.stringify(old)};
      fresh.abortNext=true;
      const failed=await open(fresh,source);
      assert(failed.alerts.length && source[key] && complete(failed.window.db),'P0-08: failed migration never deletes the source');
      const small={}, fallback=await open(undefined,small);
      fallback.window.db.archive=[{id:'only'}];
      assert(await fallback.save(true) && JSON.parse(small[key]).archive[0].id==='only','P0-08: no IndexedDB still supports small local saves');
      fallback.localStorage.setItem=()=>{throw Error('quota');};
      fallback.window.db.archive.push({id:'extra'});
      assert(await fallback.save(true)===false && fallback.alerts.length && fallback.window.db.archive.length===2,
        'P0-08: fallback quota errors are visible without trimming memory');
    }
    assert(/storageReady/.test(read('js/app.js')) && !/archive\.length>250/.test(read('js/app.js')),
      'P0-08: login waits for storage and archiving has no second cap');
  }

  /* P1-06: use the same ledger in issue, cash, cloud, print and XML. */
  {
    const s=core(), inv={id:'i',companyId:'w',number:'RE-1',total:119,net:100,date:'2026-12-01',
      payment:'bank',lines:[{name:'Test',price:100,qty:1,tax:19}]};
    s.window.WP=s.WP={}; s.setInterval=s.setTimeout=()=>{}; s.clearTimeout=()=>{};
    vm.runInContext(read('js/payments.js'),s);
    const P=s.WP.Payments;
    assert(!!P,'P1-06: invoice payment ledger exists');
    if(P){
      s.inv=inv;
      vm.runInContext("db={settings:{},invoices:[inv],vehicles:[],customers:[],companies:[]};session={company:{id:'w'},user:{role:'manager'}};this.store=db;save=()=>true;",s);
      for(const module of ['invoice-print','e-invoice','cash','cloud']) vm.runInContext(read('js/'+module+'.js'),s);
      s.canEdit=()=>true; s.roleCan=()=>true; s.todayISO=()=>inv.date;
      const entry=(amount,method='bank')=>({amount,method,date:inv.date,note:'Test'});
      assert(P.balance({...inv,paid:true}).openAmount===0 && P.balance({...inv,paid:false}).openAmount===119,
        'P1-06: legacy invoices still respect the paid flag');
      const legacy={...inv,id:'legacy',paid:true};
      s.store.invoices.push(legacy);
      await P.record(legacy,entry(-19));
      assert(legacy.paidAmount===100 && legacy.openAmount===19 && legacy.payments.length===2,'P1-06: refund preserves the legacy opening balance');
      assert(!P.initialize({...inv,payment:'cash',paid:true}).paid,'P1-06: cash selection alone cannot settle an invoice');
      await P.record(inv,entry(40.10)); await P.record(inv,entry(78.90,'card'));
      assert(inv.paid && inv.paidAmount===119 && inv.openAmount===0,'P1-06: two payments close an invoice exactly');
      await P.record(inv,entry(-20));
      assert(!inv.paid && inv.paidAmount===99 && inv.openAmount===20 && inv.payments.length===3,'P1-06: refund reopens only the refunded amount');
      for(const n of [0,20.01,-100,1.005]){
        let refused=false; try{ await P.record(inv,entry(n)); }catch(e){ refused=true; }
        assert(refused && inv.payments.length===3,'P1-06: reject invalid or out-of-range amount '+n);
      }
      const party={country:'DE',name:'Test',street:'Test 1',zip:'12345',city:'Test',taxId:'DE123456789'};
      const xml=s.WP.EInvoice.build(inv,party,party);
      assert(xml.ok && xml.totals.due===20 && xml.xml.includes('<ram:TotalPrepaidAmount>99.00</ram:TotalPrepaidAmount>'),
        'P1-06: CII prepaid and due reflect the net payments');
      let row;
      s.window.supabaseClient={from:()=>({
        insert:r=>{row=r;return {select:()=>({single:async()=>({data:{id:5}})})};},
        select(){return this;},eq(){return this;},order(){return this;},range:async()=>({data:[{...row,id:5}],count:1})
      })};
      await s.upsertInvoiceCloud({...inv,payments:[]});
      assert(row.status==='open' && row.paid_amount===0,'P1-06: empty ledger sends open status');
      await s.upsertInvoiceCloud({...inv,payments:inv.payments.slice(0,2)});
      assert(row.status==='paid' && row.paid_amount===119,'P1-06: settled ledger sends paid status');
      await s.upsertInvoiceCloud(inv);
      assert(row.status==='partial' && row.paid_amount===99 && row.metadata.payments.length===3,'P1-06: partial status, amount and ledger sent to cloud');
      s.store.invoices=[{...inv,paid:false,paidAmount:0,openAmount:119,payments:[],updatedAt:'2026-01-01',lines:[{name:'immutable'}]}];
      row.updated_at='2026-12-10';
      await s.loadInvoicesFromCloud();
      const peer=s.store.invoices[0];
      assert(peer.payments.length===3 && peer.openAmount===20 && peer.lines[0].name==='immutable','P1-06: issued invoices accept payment marks only');
      const union=P.combine(peer.payments,[...peer.payments,{id:'other',amount:3,date:inv.date,method:'card',note:''}]);
      assert(union.length===4 && P.balance({...peer,payments:union}).openAmount===17,'P1-06: concurrent append preserves each payment exactly once');
      s.store.invoices=[];
      delete row.metadata.payments;
      await s.loadInvoicesFromCloud();
      assert(s.store.invoices[0]?.openAmount===20 && s.store.invoices[0].paymentStatus==='partial','P1-06: read partial cloud amount without metadata history');
      s.store.invoices=[peer];
      s.window.supabaseClient=null;
      let refused=false; try{ await P.record(peer,entry(10,'cash')); }catch(e){refused=true;}
      assert(refused && peer.payments.length===3,'P1-06: no cash without an enabled cash book and TSE');
      s.window.cashStatus=()=>({enabled:true}); s.WP.CashTse={sign:async()=>({serial:'T',counter:1,signature:'test',start:1,finish:2,txNumber:1})};
      await P.record(peer,entry(10,'cash')); await P.record(peer,entry(-5,'cash'));
      const book=s.window.cashBook();
      assert(book.entries.length===2 && book.entries[0].invoiceId===peer.id && book.entries[1].amount===-5 && peer.openAmount===15,
        'P1-06: signed cash sale and refund match the invoice');
      refused=false;
      try{ await P.record(peer,entry(1,'cash')); }catch(e){ refused=true; }
      assert(refused && book.entries.length===2 && peer.openAmount===15,'P1-06: duplicate cash sales add neither payment nor cash entry');
      assert(read('js/app.js').includes('openAmount') && read('js/invoice-print.js').includes('openAmount'),'P1-06: balance is shown in list and reprint');
    }
  }

  /* ---- P0-01: a login without a confirmed membership opens nothing ---- */
  {
    const sb=core();
    vm.runInContext(`db={companies:[{id:'de',name:'A'},{id:'ws_2',name:'B'}], cloudUsers:{}, settings:{}}; session=null; this.db=db;`, sb);
    const has=vm.runInContext(`typeof settleMemberships==='function'`, sb);
    assert(has, 'P0-01: settleMemberships() decides what a login may open');
    const run=(code)=>{ try{ return vm.runInContext(code, sb); }catch(e){ return 'ERR '+e.message; } };
    assert(run(`resolveCloudProfile('new@x.de').role`)!=='developer', 'P0-01: an e-mail never seen on this device is not made developer');
    assert(run(`var p1=resolveCloudProfile('new@x.de'); settleMemberships(p1, {ok:true, rows:[]}, {})`)==='none', 'P0-01: the server says "no active membership" -> no access');
    assert(run(`session={user:p1}; visibleCompanies().length`)===0, 'P0-01: without membership no workshop of this device is visible');
    assert(run(`var p2=resolveCloudProfile('off@x.de'); settleMemberships(p2, null, {})`)==='unknown', 'P0-01: memberships not loaded (timeout) and never seen before -> no access, not "all workshops"');
    assert(run(`settleMemberships(p2, {ok:false, rows:[]}, {})`)==='unknown', 'P0-01: a failed request is not read as "no memberships"');
    assert(run(`session={user:p2}; visibleCompanies().length`)===0, 'P0-01: an unconfirmed login sees no workshop');
    assert(run(`var p3=resolveCloudProfile('m@x.de'); settleMemberships(p3, {ok:true, rows:[{company_id:'ws_2',role:'mechanic',active:true}]}, {})`)==='ok', 'P0-01: a confirmed membership opens its workshop');
    assert(run(`session={user:p3}; visibleCompanies().map(c=>c.id).join()`)==='ws_2' && run(`roleForCompany(p3,'ws_2')`)==='mechanic', 'P0-01: role and workshop come from the membership only');
    assert(run(`var p4=resolveCloudProfile('m@x.de'); settleMemberships(p4, null, {})`)==='cached' && run(`session={user:p4}; visibleCompanies().map(c=>c.id).join()`)==='ws_2' && run(`roleForCompany(p4,'ws_2')`)==='mechanic',
      'P0-01: without network the membership confirmed at the last login is used, nothing wider');
    assert(run(`var p5=resolveCloudProfile('m@x.de'); settleMemberships(p5, {ok:true, rows:[{company_id:'ws_2',role:'mechanic',active:false}]}, {})`)==='none' && run(`settleMemberships(resolveCloudProfile('m@x.de'), null, {})`)==='unknown',
      'P0-01: a membership switched off on the server also clears the copy on the device');
    assert(run(`roleForCompany({role:'developer', roles:{de:'boss'}}, 'de')`)!=='developer', 'P0-01: an unknown role never falls back to developer');
    const ap=read('js/app.js'), au=read('js/auth.js');
    const body=ap.slice(ap.indexOf('async function completeLogin'), ap.indexOf('\n}', ap.indexOf('async function completeLogin')));
    assert(/settleMemberships\(profile, m, user\.user_metadata\)/.test(body) && !/\|\|db\.companies\[0\]/.test(body), 'P0-01: completeLogin uses the decision and has no fallback to the first workshop of the device');
    assert(/access==='none'\|\|access==='unknown'|access!=='ok'&&access!=='cached'/.test(body) && /signOutCloud/.test(body), 'P0-01: no access -> no session, the cloud login is closed again');
    assert(/m\.error \|\| !Array\.isArray\(m\.data\)\) return \{ok:false/.test(au), 'P0-01: loadMemberships reports a failed request as failed');
  }

  /* ---- P0-02: purchases of two workshops are never merged ---- */
  {
    const sb=core();
    vm.runInContext(`db={purchases:[{id:'p1', companyId:'ws_a', supplier:'Lieferant', invoice_number:'R-100', total_amount:10, updatedAt:'2026-01-01T00:00:00.000Z'}]}; session={company:{id:'ws_b'}}; this.db=db;`, sb);
    vm.runInContext(`upsertRow('purchases', {id:'p2', companyId:'ws_b', supplier:'Lieferant', invoice_number:'R-100', total_amount:99, updatedAt:'2026-01-02T00:00:00.000Z'})`, sb);
    const rows=vm.runInContext(`JSON.stringify(db.purchases.map(p=>[p.id,p.companyId,p.total_amount]))`, sb);
    assert(rows==='[["p1","ws_a",10],["p2","ws_b",99]]', 'P0-02: same supplier and invoice number in two workshops stay two purchases ('+rows+')');
    vm.runInContext(`upsertRow('purchases', {id:'p9', companyId:'ws_a', supplier:'Lieferant', invoice_number:'R-100', total_amount:11, updatedAt:'2026-01-03T00:00:00.000Z'})`, sb);
    assert(vm.runInContext(`db.purchases.length===2 && db.purchases[0].total_amount===11 && db.purchases[0].companyId==='ws_a'`, sb), 'P0-02: inside one workshop the purchase is still found by supplier and number');
    vm.runInContext(`db.invoices=[{id:'i1', cloudId:'77', companyId:'ws_a', number:'RE-1'}]; upsertRow('invoices', {id:'ix', cloudId:'77', companyId:'ws_b', number:'RE-1', updatedAt:'2026-02-01T00:00:00.000Z'})`, sb);
    assert(vm.runInContext(`db.invoices[0].companyId`, sb)==='ws_a', 'P0-02: a merge never changes the workshop a row belongs to');
  }

  /* ---- P0-03: stock, prices and article memory are per workshop ---- */
  {
    const src=read('js/invoice-edit.js');
    const mk=()=>{ const db={inventory:[{id:'n1',companyId:'ws_a',sku:'OX1',name:'Filter',sell:20,buy:10}], katyCache:[], invoices:[{companyId:'ws_a', lines:[{sku:'ZZ9',name:'Alt',price:5}]}]}, session={company:{id:'ws_b'}};
      const f=new Function('db','session','save','id', fn(src,'lookupKatyArticle')+fn(src,'rememberKatyArticle')+fn(src,'importHenryArticles')+'; return {look:lookupKatyArticle, remember:rememberKatyArticle, imp:importHenryArticles};');
      return Object.assign(f(db,session,()=>{},()=>'n_new'), {db, session}); };
    const A=mk();
    assert(A.look('OX1')===null && A.look('ZZ9')===null, 'P0-03: workshop B does not find stock or invoice lines of workshop A');
    A.session.company.id='ws_a';
    assert(A.look('OX1') && A.look('OX1').price===20, 'P0-03: workshop A finds its own article');
    A.remember({sku:'K1',name:'Kerze',price:80}); A.session.company.id='ws_b';
    assert(A.look('K1')===null, 'P0-03: the article memory of workshop A is not offered in workshop B');
    A.remember({sku:'K1',name:'Kerze',price:30});
    assert(A.look('K1').price===30 && (A.session.company.id='ws_a') && A.look('K1').price===80, 'P0-03: the same article number keeps its own price in each workshop');
    const B=mk();
    B.imp('OX1;Filter neu;80,00');
    const a=B.db.inventory.find(x=>x.companyId==='ws_a'), b=B.db.inventory.find(x=>x.companyId==='ws_b');
    assert(a.sell===20 && a.name==='Filter' && b && b.sell===80, 'P0-03: an article import in workshop B does not change the stock row of workshop A');
  }

  /* ---- P1-02: compare actual CII header tax rows and the signed ledger, in cents ---- */
  {
    const s={window:{}};
    vm.runInNewContext(read('js/payments.js')+'\n'+read('js/invoice-print.js')+'\n'+read('js/e-invoice.js'),s);
    const T=require(path.join(root,'js/tax-book.js'));
    const party={country:'DE',name:'Test',street:'Test 1',zip:'12345',city:'Test',taxId:'DE123456789'};
    // prices at 19/7/0, discount, expected [basis, VAT] per rate, in cents
    const cases=[
      [[100],0,[[10000,1900]]],
      [[42.50],0,[[4250,807]]], // v1.77.9 print compatibility at a floating-point tie
      [[1,1,0],0.01,[[99,19],[100,7],[0,0]]],
      [[0.50],0,[[50,10]]],
      [[0.335],0,[[101,19]],3],
      [[0.03,0.07],0,[[3,1],[7,0]]],
      [[0.02,0.04],0,[[2,0],[4,0]]],
      [[100,50,25],3,[[9829,1868],[4914,344],[2457,0]]],
      [[1,1,1],0.01,[[100,19],[100,7],[99,0]]],
      [[1,1,1],0.02,[[99,19],[99,7],[100,0]]],
      [[0.04,0.04,0.04],0.04,[[3,1],[3,0],[2,0]]],
      [[100.99],10,[[9099,1729]]],
      [[1,1,1],3,[[0,0],[0,0],[0,0]]],
      [[0.335,0.335,0.335],0.05,[[99,19],[99,7],[100,0]],3],
      [[10],0,[[1000,0]],1,0],
      [[10],0,[[1000,70]],1,7]
    ];
    for(const [i,[prices,disc,expected,qty=1,defaultRate]] of cases.entries()) for(const sign of [1,-1]){
      const rates=defaultRate===undefined?[19,7,0]:[defaultRate];
      const lines=prices.map((price,j)=>({name:'Test',qty:sign*qty,price,vatCategory:rates[j]===0?'Z':undefined,tax:defaultRate===undefined?rates[j]:undefined}));
      const inv={date:'2026-12-01',number:'T'+i,type:sign<0?'Stornorechnung':'Rechnung',lines,discount:sign*disc,tax:defaultRate};
      const print=s.computeInvoiceTotals(lines,inv.discount,inv.tax);
      const xml=s.window.WP.EInvoice.build(inv,party,party,{printedTotal:print.total});
      const book=T.salesRows([inv],T.period('2026'),s.computeInvoiceTotals)[0];
      const money=n=>(n/100).toFixed(2);
      const total=expected.reduce((sum,[net,vat])=>sum+net+vat,0);
      const rows=Array.from((xml.xml||'').matchAll(/<ram:ApplicableTradeTax><ram:CalculatedAmount>(.*?)<\/ram:CalculatedAmount>.*?<ram:BasisAmount>(.*?)<\/ram:BasisAmount>.*?<ram:RateApplicablePercent>(.*?)<\/ram:RateApplicablePercent>/g));
      assert(xml.ok && xml.xml.includes('<ram:GrandTotalAmount>'+money(total)+'</ram:GrandTotalAmount>') &&
        print.total===sign*total/100 && book.total===print.total && rows.length===expected.length &&
        expected.every(([net,vat],j)=>{
          const rate=rates[j], p=print.taxRows?.find(t=>t.rate===rate);
          return rows[j][1]===money(vat) && rows[j][2]===money(net) && Number(rows[j][3])===rate &&
            p?.basis===sign*net/100 && p.tax===sign*vat/100 && book['net'+rate]===p.basis && book['vat'+rate]===p.tax;
        }),'P1-02: print, CII and tax book agree by rate, case '+i+' sign '+sign);
    }
  }

  /* ---- P1-11: the base survives reload, is independent of nested edits and stays local ---- */
  {
    const s=core(), at=n=>'2026-12-0'+n+'T00:00:00Z';
    vm.runInContext("db={settings:{},customers:[],invoices:[],conflicts:[]};session={company:{id:'w'}};this.store=db;",s);
    const base={id:'a',companyId:'w',cloudId:5,name:'A',phone:'1',jobs:[{hours:1}],updatedAt:at(1)};
    const pull=r=>s.upsertRow('customers',JSON.parse(JSON.stringify(r)));
    pull(base);
    const local=()=>s.store.customers[0];
    local().jobs[0].hours=2; local().phone='2'; local().updatedAt=at(2);
    vm.runInContext('db=JSON.parse(JSON.stringify(db));this.store=db;',s);
    const push=pull({...base,name:'B',updatedAt:at(3)});
    assert(push?.phone==='2' && local().jobs[0].hours===2 && local().name==='B' && !s.store.conflicts.length,
      'P1-11: independent changes survive reload and the merged row is returned for repush');
    assert(Object.keys(local()).every(k=>k in base),'P1-11: no base is attached to a cloud-bound record');
    local().phone='3'; local().updatedAt=at(5);
    pull({...base,name:'B',phone:'4',updatedAt:at(4)});
    assert(local().phone==='3' && s.store.conflicts.length===1 && s.store.conflicts[0].field==='phone' && s.store.conflicts[0].winner==='local',
      'P1-11: only the overlapping field conflicts and the newer local edit wins');
    pull({...base,name:'B',phone:'5',updatedAt:at(6)});
    assert(local().phone==='5' && s.store.conflicts[0]?.field==='phone' && s.store.conflicts[0].winner==='cloud',
      'P1-11: the newer remote edit wins on the same field');
    pull({...base,companyId:'other',name:'other',updatedAt:at(7)});
    assert(local().companyId==='w' && local().name==='B' && s.store.customers.length===2,'P1-11: even equal IDs cannot merge workshops');
    const issued={id:'i',companyId:'w',number:'RE-1',total:119,lines:[{price:100}],snapshot:{name:'A'},paid:false,updatedAt:at(1)};
    s.upsertRow('invoices',issued);
    s.upsertRow('invoices',{...issued,total:1,lines:[],snapshot:{name:'B'},paid:true,status:'storno',stornoBy:'ST-1',updatedAt:at(2)});
    const inv=s.store.invoices[0];
    assert(inv.total===119 && inv.lines[0]?.price===100 && inv.snapshot.name==='A' && inv.paid && inv.stornoBy==='ST-1',
      'P1-11: issued invoice contents are immutable while payment and cancellation marks sync');
  }

  {
    const s=core();
    vm.runInContext("db={settings:{},vehicles:[]};session={company:{id:'w'}};this.store=db;",s);
    s.upsertRow('vehicles',{id:'v',companyId:'w',cloudId:1,photo:'x'.repeat(25000)});
    const saved=s.slimForStorage(s.store);
    assert(saved.vehicles[0].photo.length===25000 && !JSON.stringify(saved.settings).includes('x'.repeat(25000)),
      'P1-11: the row retains its photo while the sync base omits it');
    s.store.vehicles=[];
    assert(!Object.keys(s.slimForStorage(s.store).settings.syncBases||{}).length,
      'P1-11: deleted rows leave no base on disk');
  }

  // P1-11: measure serialized device storage, including base keys, on synthetic data only.
  {
    const s=core();
    vm.runInContext("db={settings:{},customers:[],vehicles:[],repairs:[]};session={company:{id:'w'}};this.store=db;",s);
    const photo='x'.repeat(20000);
    for(let i=1;i<=500;i++){
      const row={companyId:'w',cloudId:i,updatedAt:'2026-12-01'};
      s.upsertRow('customers',{...row,id:'c'+i,name:'Test '+i,phone:String(i),address:'Test',logo:'logo'});
      s.upsertRow('vehicles',{...row,id:'v'+i,customerId:'c'+i,vin:'TEST'+i,km:i,photo});
      s.upsertRow('repairs',{...row,id:'r'+i,vehicleId:'v'+i,jobs:[{hours:i}],photos:['test'],snapshot:{name:'Test'}});
    }
    const {customers,vehicles,repairs,settings}=s.slimForStorage(s.store);
    const bases=Object.values(settings.syncBases);
    const bytes=value=>Buffer.byteLength(JSON.stringify(value));
    const baseBytes=bytes(settings.syncBases), rowBytes=bytes({customers,vehicles,repairs});
    assert(bases.length===1500 && baseBytes<0.15*rowBytes,
      'P1-11: 1500 stored bases below 15% of row size ('+baseBytes+' / '+rowBytes+' bytes)');
    assert(bases.every(b=>Object.keys(b).length && Object.values(b).every(v=>typeof v==='string' && /^[a-f0-9]{8}$/.test(v))),
      'P1-11: bases contain short per-field fingerprints only');
    assert(bases.every(b=>!['photo','photos','snapshot','logo','id','companyId','cloudId','updatedAt'].some(k=>k in b)),
      'P1-11: bases exclude all media, snapshots and identity fields');
    const v=vehicles[0];
    s.upsertRow('vehicles',{...v,photo:'new',updatedAt:'2026-12-02'});
    assert(s.store.vehicles[0].photo==='new' && !s.store.conflicts?.length,
      'P1-11: untracked media follows timestamps without reporting a false conflict');
  }

  {
    const s=core(), key=JSON.stringify(['w','vehicles','v']);
    const old={id:'v',companyId:'w',km:10,photo:'original'};
    let state={settings:{syncBases:{[key]:old}},vehicles:[old]};
    s.localStorage.getItem=keyName=>keyName===vm.runInContext('storeKey',s)?JSON.stringify(state):null;
    state=s.load();
    const base=state.settings.syncBases?.[key];
    assert(base && !('photo' in base) && /^[a-f0-9]{8}$/.test(base.km) && s.load().settings.syncBases[key].km===base.km,
      'P1-11: legacy full bases are compacted once, without rehashing on reload');
  }

  // Successful writes advance the common base to what was sent, not to edits made while waiting.
  {
    const s=core(), writes=[];
    vm.runInContext("db={settings:{},customers:[],conflicts:[]};session={company:{id:'w'}};this.store=db;save=()=>{};",s);
    s.setInterval=()=>{};
    vm.runInContext(read('js/cloud.js'),s);
    let finish, delay=true;
    s.window.supabaseClient={from:()=>({
      update(row){ writes.push(row); const done=delay?new Promise(resolve=>{finish=resolve;}):Promise.resolve({error:null}); done.eq=()=>done; return {eq:()=>done}; },
      select(){return this;}, eq(){return this;}, order(){return this;},
      range:async()=>({data:[{id:7,company_id:'w',name:'New',phone:'3',updated_at:'2026-03-01'}],count:1})
    })};
    const c={id:'a',companyId:'w',cloudId:7,name:'Old',phone:'1',updatedAt:'2026-01-01'};
    s.upsertRow('customers',c);
    c.phone='2';
    const sending=s.upsertCustomerCloud(c);
    c.phone='3'; finish({error:null}); await sending;
    s.upsertRow('customers',{...c,phone:'2',updatedAt:'2026-02-01'});
    const edited=s.store.customers[0];
    assert(edited.phone==='3' && !s.store.conflicts.length,'P1-11: an edit made during a push survives its echo without a false conflict');
    s.upsertRow('customers',{...edited,phone:'3'});
    s.store.customers[0].phone='4'; s.store.customers[0].syncError='Failed to fetch';
    // Complete mocked updates immediately during the offline retry.
    delay=false;
    await s.retryPendingCloud();
    await s.loadCustomersFromCloud();
    assert(writes.length===2 && writes[1].name==='New' && writes[1].phone==='4' && !JSON.stringify(writes).includes('syncBases'),
      'P1-11: a failed update is merged on pull before retrying and never sends the local base');
  }

  /* ---- P1-01: a VAT rate of 0 % stays 0 % ---- */
  {
    const ip=read('js/invoice-print.js');
    const f=new Function(fn(ip,'taxRate')+fn(ip,'lineSum')+fn(ip,'isLaborLine')+fn(ip,'computeInvoiceTotals')+'; return {tot:computeInvoiceTotals, rate:typeof taxRate==="function"?taxRate:null};')();
    const tt=f.tot([{name:'Export', qty:1, price:100, tax:0, kind:'parts'}], 0);
    assert(tt.total===100 && tt.vat===0, 'P1-01: a line with 0 % VAT is not charged 19 % (total '+tt.total+')');
    assert(f.tot([{name:'x', qty:1, price:100, kind:'parts'}], 0).total===119 && f.tot([{name:'x', qty:1, price:100, tax:'', kind:'parts'}], 0).total===119, 'P1-01: a line without a rate still gets the standard rate');
    assert(f.rate && f.rate(0)===0 && f.rate('0')===0 && f.rate(undefined)===19 && f.rate('',7)===7 && f.rate(null,undefined)===19, 'P1-01: taxRate() reads 0 as 0 and only a missing value as the default');
    const all=['js/invoice-print.js','js/invoice-edit.js','js/cloud.js','js/lookup.js','js/tax-book.js','js/invoice-lifecycle.js'].map(read).join('\n');
    assert(!/tax\|\|19|taxPercent\|\|19|tax\|\|x\.tax\|\|19|tax\|\|payload\.tax\|\|19/.test(all), 'P1-01: no "rate || 19" is left in the invoice code');
  }

  /* ---- P1-15: a restore whose files could not be put back does not report plain success ---- */
  {
    const cl=read('js/cloud.js'), ap=read('js/workshop-settings.js');
    const body=fn(cl,'restoreWorkshopBackup');
    assert(/return files\.ok \? true : \{partial:true, problems:files\.problems\};/.test(body), 'P1-15: restoreWorkshopBackup returns the missing files instead of plain "true"');
    assert(/ok&&ok\.partial/.test(ap), 'P1-15: the screen says that documents or pictures are missing');
  }

  /* ---- P1-16: Teiltool documents are matched against the purchases of the open workshop only ---- */
  {
    const TT=require(path.join(root,'js/teiltool-belege.js'));
    const row={id:'gid://shopify/Order/555', name:'#1005', total:'119.00', tax:'19.00', paid:'PAID', outstanding:'0', invoice:{nr:'RE-1005', date:'2026-12-04'}, corrections:[]};
    const other=[{companyId:'ws_a', invoice_number:'RE-1005', payment_status:'pending', source:'teiltool'}];
    const p=TT.plan(other, [row], 'ws_b');
    assert(p.add.length===1 && p.paid.length===0, 'P1-16: a purchase of another workshop with the same number neither blocks the booking nor is marked paid');
    assert(TT.plan(other, [row], 'ws_a').add.length===0 && TT.plan(other, [row]).add.length===0, 'P1-16: in the own workshop (and without a workshop given) the document is booked once, as before');
    assert(/plan\(db\.purchases, rows, session\.company\.id\)/.test(read('js/teiltool-belege.js')), 'P1-16: sync passes the open workshop');
  }

  /* ---- P2-08: cancellation numbers above 9999 are not cut ---- */
  {
    const sql=read('supabase/integrity/migration-numbering.sql');
    assert(!/lpad\(n::text, 4, '0'\)/.test(sql) && /lpad\(n::text, greatest\(4, length\(n::text\)\), '0'\)/.test(sql), 'P2-08: the cancellation number is padded to at least 4 digits and never shortened');
  }

  /* ---- P2-05: a failed correction booking is counted and shown, not swallowed ---- */
  {
    const tb=read('js/teiltool-belege.js');
    assert(!/\}catch\(e\)\{\}\s*\n\s*\}\s*\n\s*if\(n\)\{ save\(\)/.test(tb) && /failed\+\+/.test(tb), 'P2-05: errors while booking corrections are counted');
  }
  /* ---- P0-07: a restore never takes back an issue or a cancellation ---- */
  {
    const sbx={}; sbx.window=sbx; vm.createContext(sbx); vm.runInContext(read('js/backup.js'), sbx);
    const BK=sbx.WP.Backup;
    const store={invoices:[
      {id:'i1',companyId:'ws_1',number:'RE-WS-2026-0001',total:119,status:'storno',stornoAt:'2026-12-10T10:00:00.000Z',stornoBy:'ST-WS-2026-0001',stornoById:'i2'},
      {id:'i2',companyId:'ws_1',number:'ST-WS-2026-0001',total:-119,stornoOf:'i1'},
      {id:'i3',companyId:'ws_1',number:'RE-WS-2026-0002',total:50,lifecycle:'issued'}], customers:[]};
    const pack={invoices:[
      {id:'i1',companyId:'ws_1',number:'RE-WS-2026-0001',total:119},                       // snapshot from before the cancellation
      {id:'i3',companyId:'ws_1',number:'',total:50,lifecycle:'draft'}], customers:[]};      // snapshot from before the issue
    const res=BK.apply(store,'ws_1',pack,'2026-12-12T00:00:00.000Z');
    const a=store.invoices.find(x=>x.id==='i1'), c=store.invoices.find(x=>x.id==='i3');
    assert(a.status==='storno' && a.stornoBy==='ST-WS-2026-0001' && a.stornoById==='i2', 'P0-07: an invoice cancelled after the snapshot stays cancelled after the restore');
    assert(store.invoices.some(x=>x.id==='i2'), 'P0-07: the cancellation document stays');
    assert(c.number==='RE-WS-2026-0002' && c.lifecycle==='issued', 'P0-07: an invoice issued after the snapshot does not become a draft again');
    assert(res.kept.invoices>=2, 'P0-07: the restore reports the invoices it kept');
  }

  /* ---- P1-05: the VAT of a cancellation keeps its sign in the cloud row ---- */
  {
    const cl=read('js/cloud.js');
    assert(!/tax_amount:Math\.max\(total-net,0\)/.test(cl) && /tax_amount:Math\.round\(\(total-net\)\*100\)\/100/.test(cl), 'P1-05: tax_amount is total minus net (negative for a cancellation), not cut to 0');
  }

  /* ---- P2-03: stock is booked out by article number first ---- */
  {
    const lk=read('js/lookup.js');
    const db={inventory:[{id:'a',companyId:'w',sku:'F-1',name:'Filter',qty:5},{id:'b',companyId:'w',sku:'F-2',name:'Filter',qty:5}]};
    const f=new Function('db','save','upsertInventoryCloud','upsertRepairCloud', fn(lk,'consumePartsFromRepair')+'; return consumePartsFromRepair;')(db,()=>{},()=>{},()=>{});
    f({companyId:'w', parts:[{sku:'F-2',name:'Filter',qty:2}]});
    assert(db.inventory[0].qty===5 && db.inventory[1].qty===3, 'P2-03: two articles with the same name: the one with the article number of the part is booked out');
    f({companyId:'w', parts:[{sku:'',name:'Filter',qty:1}]});
    assert(db.inventory[0].qty===4, 'P2-03: a part without article number is still found by its name');
  }

  /* ---- P2-06: "today" is the local day, not the UTC day ---- */
  {
    const lk=read('js/lookup.js');
    const RealDate=Date;
    class FakeDate extends RealDate{ constructor(...a){ if(a.length) super(...a); else super(2026,11,31,0,30,0); } }   // 31.12.2026 00:30 local time
    const today=new Function('Date', fn(lk,'todayISO')+'; return todayISO();')(FakeDate);
    const d=new RealDate(2026,11,31,0,30,0);
    const utc=d.toISOString().slice(0,10);
    assert(today==='2026-12-31', 'P2-06: half past midnight on 31.12. is 31.12. (was '+utc+' by UTC when the zone is east of Greenwich)');
    const ap=read('js/purchases.js');
    assert(!/\$\('#p_date'\)\.value \|\| new Date\(\)\.toISOString\(\)\.slice\(0,10\)/.test(ap), 'P2-06: purchase dates use the local day');
  }

  /* ---- P1-13: two devices, offline delete, reload and a complete scoped pull ---- */
  {
    const tables=['customers','vehicles','repairs','appointments','inventory','purchases','expenses'];
    const remote={}, deletes=[];
    let updates=0, holdDelete=null;
    let offline=true, failRead=false, shortRead=false, refusal=null, snapshot=null;
    const client={from(table){
      if(table==='workshop_backups') return {
        select(){ return this; }, eq(){ return this; }, maybeSingle:async()=>({data:{company_id:'w',data:clone(snapshot)}})
      };
      const filters={}; let deleting=false;
      return {
        update(){ updates++; return this; },
        insert(row){
          return {select:()=>({single:async()=>{
            const created={...row,id:remote[table].length+100};
            remote[table].push(created);
            return {data:{id:created.id},error:null};
          }})};
        },
        is(k,v){ filters[k]=v; return this; },
        delete(){ deleting=true; return this; }, eq(k,v){ filters[k]=v; return this; },
        select(){ return this; }, order(){ return this; }, range(){ return this; },
        then(ok){
          const rows=remote[table].filter(r=>Object.keys(filters).every(k=>String(filters[k])===String(r[k]??null)));
          if(deleting){
            if(offline) return ok({error:{message:'offline'}});
            if(refusal) return ok(refusal);
            if(holdDelete){ const resume=holdDelete; holdDelete=null; return resume(()=>this.then(ok)); }
            deletes.push([table,filters.company_id,filters.id].join(':'));
            remote[table]=remote[table].filter(r=>!rows.includes(r));
          } else if(failRead) return ok({error:{message:'failed read'},data:[]});
          ok({data:shortRead?[]:rows,count:rows.length,error:null});
        }
      };
    }};
    const initial={settings:{},invoices:[{id:'bill',companyId:'w',number:'RE-1',cloudId:9}],archive:[{id:'locked',companyId:'w',cloudId:9,locked:true}],cashBooks:{w:{entries:[{seq:1}]}}};
    for(const table of tables){
      initial[table]=[{id:'here',companyId:'w',cloudId:1},{id:'other',companyId:'b',cloudId:1}];
      remote[table]=['w','b'].map(company_id=>({company_id,id:1,name:'test'}));
    }
    const clone=x=>JSON.parse(JSON.stringify(x));
    function device(db){
      const s={db,session:{company:{id:'w'}},window:{supabaseClient:client},save:()=>{},console:{warn:()=>{}},
        mergeByCompany:(k,rows)=>{ for(const r of rows) if(!db[k].some(x=>x.companyId===r.companyId && x.cloudId===r.cloudId)) db[k].push(r); }};
      s.window.WP=s.WP={}; s.messages=[]; s.toast=msg=>s.messages.push(msg);
      vm.runInNewContext(fn(read('js/core.js'),'cloudCompanyFilter')+'\n'+read('js/backup.js')+'\n'+read('js/cloud.js'),s);
      return s;
    }
    const a=device(clone(initial)), b=device(clone(initial));
    const app=read('js/app.js');
    assert(tables.slice(0,5).every(k=>[app,read('js/customers.js'),read('js/repairs.js')].some(src=>src.includes("rowDeleteButton('"+k+"'"))) &&
      fn(app,'confirmRowDelete').includes('askConfirm('),'P1-13: all five screens offer a confirmed delete');
    const pull=(s,k)=>s['load'+k[0].toUpperCase()+k.slice(1)+'FromCloud']();
    const gone=s=>tables.every(k=>s.db[k].every(r=>r.companyId!=='w'||!r.cloudId) && s.db[k].some(r=>r.id==='other'));
    assert(typeof a.deleteCloudRow==='function','P1-13: scoped delete operation exists');
    if(a.deleteCloudRow){
      for(const k of ['invoices','archive','cash_entries','cash_closings','cashBooks']){
        await a.deleteCloudRow(k,a.db[k]?.[0] || a.db.cashBooks.w.entries[0]);
      }
      await a.deleteCloudRow('customers',a.db.customers[1]);
      for(const k of tables) await a.deleteCloudRow(k,a.db[k][0]);
      const restarted=device(clone(a.db));
      for(const k of tables) await pull(restarted,k);
      assert(gone(restarted) && restarted.pendingSyncCount()===7,'P1-13: offline deletes survive reload and cannot be re-merged');
      offline=false;
      await restarted.retryPendingCloud(true);
      assert(deletes.length===7 && tables.every(k=>deletes.includes(k+':w:1') && remote[k].length===1 && remote[k][0].company_id==='b'),
        'P1-13: retries target only the deleted workshop and cloud ID');
      for(const k of tables) await pull(restarted,k);
      await restarted.retryPendingCloud();
      assert(deletes.length===7 && restarted.pendingSyncCount()===0,'P1-13: acknowledged deletes stop retrying');
      assert(restarted.db.invoices[0].number==='RE-1' && restarted.db.archive[0].locked && restarted.db.cashBooks.w.entries.length===1,
        'P1-13: financial records are never removed');
      const late={id:'late',companyId:'w'};
      a.db.inventory.push(late);
      await a.deleteCloudRow('inventory',late);
      late.cloudId=84; a.markSyncOk(late);
      await Promise.resolve();
      assert(deletes.includes('inventory:w:84'),'P1-13: deleting during the first insert also removes its late cloud ID');
    }
    remote.customers=[{id:1,company_id:'w',name:'test'}];
    shortRead=true; await pull(b,'customers'); shortRead=false;
    assert(b.db.customers.some(x=>x.id==='here'),'P1-13: a truncated response cannot remove cached rows');
    remote.customers=[];
    const loading=pull(b,'customers');
    b.session.company.id='b'; await loading; b.session.company.id='w';
    assert(b.db.customers.some(x=>x.id==='here'),'P1-13: changing workshop during a pull cannot prune the previous one');
    b.session.user={cloudScoped:true,role:'manager'};
    b.window.WP={CloudAuth:{loadMemberships:async()=>({ok:true,rows:[]})}};
    await pull(b,'customers');
    assert(b.db.customers.some(x=>x.id==='here'),'P1-13: empty results after membership loss do not erase local data');
    b.window.WP.CloudAuth.loadMemberships=async()=>({ok:true,rows:[{company_id:'w',role:'manager',active:true}]});
    b.db.customers.push({id:'local',companyId:'w'});
    failRead=true; await pull(b,'customers'); failRead=false;
    assert(b.db.customers.length===3,'P1-13: failed pulls cannot erase cached rows');
    await pull(b,'customers');
    assert(b.db.customers.some(x=>x.id==='here'),'P1-13: even an authorized empty page cannot remove cached rows');
    for(const k of tables) remote[k]=[{id:2,company_id:'w',name:'remaining'}];
    if(!b.db.customers.some(x=>x.id==='here')) b.db.customers.push(clone(initial.customers[0]));
    b.roleCan=()=>false;
    await pull(b,'customers');
    assert(b.db.customers.some(x=>x.id==='here'),'P1-13: a role that cannot read the table never prunes it');
    b.roleCan=()=>true;
    for(const k of tables) await pull(b,k);
    assert(tables.every(k=>b.db[k].some(r=>r.id==='other') && b.db[k].some(r=>r.cloudId===2) && !b.db[k].some(r=>r.id==='here')) &&
      b.db.customers.some(r=>r.id==='local'),'P1-13: a complete nonempty pull removes remote deletions on device B but keeps unsynced rows');

    // Exercise the real restore entry point and sync pipeline with only the customers table enabled.
    const customer={id:'local-c',companyId:'w',cloudId:7,name:'Snapshot customer'};
    function fresh(db={settings:{},companies:[{id:'w'}],customers:[clone(customer)]}){
      const s=device(db);
      vm.runInNewContext(['syncBaseKey','syncBase','syncFingerprint','syncMetadata','syncUntracked','syncFingerprints','syncLists','syncListKey','syncListKeys','mergeSyncList','rememberSyncBase','invoiceMergeMark','upsertRow','mergeByCompany'].map(k=>fn(read('js/core.js'),k)).join('\n'),s);
      return s;
    }
    const restored=fresh();
    restored.session.user={role:'manager'};
    restored.roleCan=k=>k==='customers';
    restored.syncWorkshopProfile=restored.backupWorkshopToCloud=async()=>true;
    snapshot=restored.WP.Backup.build(restored.db,'w').pack;
    delete snapshot.manifest; // legacy snapshot: no file/crypto work needed here
    remote.customers=[{id:7,company_id:'w',name:customer.name}];
    await restored.deleteCloudRow('customers',restored.db.customers[0]);
    assert(!remote.customers.length && !restored.db.customers.length,'P1-13: customer deletion reached the server before restore');
    const ok=await restored.restoreWorkshopBackup('w',1);
    await restored.syncAllCloud(true);
    const back=restored.db.customers[0];
    assert(ok===true && restored.db.customers.length===1 && back.id===customer.id && back.name===customer.name &&
      back.cloudId!==7 && remote.customers.length===1 && remote.customers[0].id===back.cloudId && remote.customers[0].name===customer.name,
      'P1-13: restore recreates a deleted customer on both the device and the server with a fresh cloud ID');
    await restored.syncAllCloud(true);
    assert(remote.customers.length===1 && restored.pendingSyncCount()===0,'P1-13: subsequent sync neither re-deletes nor duplicates the restored customer');
    const existing=fresh();
    remote.customers=[{id:7,company_id:'w',name:customer.name}];
    offline=true;
    await existing.deleteCloudRow('customers',existing.db.customers[0]);
    existing.WP.Backup.apply(existing.db,'w',snapshot);
    offline=false;
    await existing.retryPendingCloud(true); await pull(existing,'customers');
    assert(existing.db.customers[0]?.cloudId===7 && remote.customers.length===1 && remote.customers[0].id===7 &&
      !existing.cloudDeletes('w','customers').length,'P1-13: restore cancels a queued offline delete and keeps an existing cloud ID');

    const racing=fresh();
    racing.roleCan=k=>k==='customers';
    racing.session.user={role:'manager'};
    racing.syncWorkshopProfile=racing.backupWorkshopToCloud=async()=>true;
    const delayed=new Promise(resolve=>{ holdDelete=resolve; });
    const removing=racing.deleteCloudRow('customers',racing.db.customers[0]);
    const release=await delayed;
    const restoring=racing.restoreWorkshopBackup('w',1);
    await new Promise(resolve=>setImmediate(resolve));
    release(); await removing; await restoring; await racing.syncAllCloud(true);
    assert(remote.customers.length===1 && racing.db.customers[0]?.cloudId===remote.customers[0].id,
      'P1-13: a delete already in flight cannot erase a restored customer');

    for(const result of [{error:{code:'23503',message:'foreign key constraint'}},{error:{code:'42501',message:'row-level security'}},{count:0,error:null}]){
      const d=fresh();
      remote.customers=[{id:7,company_id:'w',name:customer.name}];
      offline=true;
      await d.deleteCloudRow('customers',d.db.customers[0]);
      const retry=fresh(clone(d.db));
      const writes=updates;
      offline=false; refusal=result;
      await retry.retryPendingCloud(true); await pull(retry,'customers');
      refusal=null;
      await retry.retryPendingCloud();
      const row=retry.db.customers[0];
      assert(updates===writes && row?.id===customer.id && row.syncError && retry.messages.includes(row.syncError) && !retry.cloudDeletes('w','customers').length &&
        remote.customers.length===1,'P1-13: refused delete restores the original with a visible error, no further delete or update ('+(result.error?.code||'zero rows')+')');
    }
  }

  /* ---- P1-14: each backup must prove its own copies ---- */
  {
    const sb={crypto:require('crypto').webcrypto,TextEncoder,TextDecoder,Uint8Array};
    sb.window=sb; vm.runInNewContext(read('js/backup.js'),sb);
    const BK=sb.WP.Backup, files=new Map(), receipt='w/einkauf/test.pdf';
    let missing=false;
    const client={storage:{from(bucket){ return {
      async upload(path,bytes){
        if(files.has(path)) return {error:{message:'The resource already exists'}};
        files.set(path,Buffer.from(bytes)); return {error:null};
      },
      async download(path){
        const bytes=bucket===BK.BUCKET_BACKUP ? files.get(path) : missing ? null : Buffer.from('receipt');
        return bytes ? {data:{arrayBuffer:async()=>Uint8Array.from(bytes).buffer}} : {error:{message:'missing'}};
      }
    }; }}};
    const db={vehicles:[{id:'v',companyId:'w',photo:'a'.repeat(25000)}],purchases:[{companyId:'w',receipt:'storage:'+receipt}]};
    const built=BK.build(db,'w'), m=built.pack.manifest;
    async function run(){ await BK.backupFiles(client,'w',built); await BK.seal(built.pack); }
    await run(); await run();
    assert(m.complete && m.files[0].sha256 && m.omitted[0].sha256,'P1-14: identical existing objects verify successfully');
    const first=JSON.parse(JSON.stringify(built.pack));
    const altered=JSON.parse(JSON.stringify(first));
    altered.manifest.files[0].sha256='changed';
    assert(!(await BK.verify(altered)).ok,'P1-14: the sealed manifest protects individual file hashes');
    db.vehicles[0].photo='b'.repeat(25000);
    const second=BK.build(db,'w');
    await BK.backupFiles(client,'w',second); await BK.seal(second.pack);
    const firstResult=await BK.restoreFiles(client,first), secondResult=await BK.restoreFiles(client,second.pack);
    assert(firstResult.ok && secondResult.ok && first.vehicles[0].photo==='a'.repeat(25000) && second.pack.vehicles[0].photo==='b'.repeat(25000),
      'P1-14: snapshots of a changed photo restore their own bytes');
    files.set(receipt,Buffer.from('wrong')); files.set(m.omitted[0].path,Buffer.from('wrong picture'));
    await run();
    assert(!m.complete && !m.filesCopied && !m.files[0].sha256 && !m.omitted[0].sha256,
      'P1-14: an existing object with different bytes cannot reuse an old successful hash');
    assert(m.failed?.length===2 && m.failed.some(x=>x.path===receipt) && m.failed.some(x=>x.path===m.omitted[0].path),
      'P1-14: manifest identifies both failed copies');
    const partial=JSON.parse(JSON.stringify(built.pack));
    assert(!(await BK.restoreFiles(client,partial)).ok && !partial.vehicles[0].photo,
      'P1-14: restore never accepts an unverified picture from an incomplete snapshot');
    files.clear(); await run();
    assert(m.complete && m.failed?.length===0 && (await BK.verify(JSON.parse(JSON.stringify(built.pack)))).ok,
      'P1-14: a clean retry clears failures and seals a verifiable manifest');
    missing=true; await run();
    assert(!m.complete && !m.files[0].sha256 && m.failed?.length===1,'P1-14: a failed source download clears the previous run’s receipt hash');
    missing=false; built.blobs=[]; await run();
    assert(!m.complete && m.failed?.some(x=>x.path===m.omitted[0].path),'P1-14: a missing picture cannot inherit a prior run’s success');
  }

  /* ---- P1-03: issue once, change workshop settings, then print and export on another device ---- */
  {
    const seller={workshopCountry:'DE',workshopName:'Old Seller',workshopBrand:'Old Brand',workshopAddress:'Old Road 1, 12345 Berlin',
      workshopSteuerNr:'TEST',workshopIban:'OLDIBAN',paymentDays:14};
    const inv={id:'i',number:'RE-1',customerId:'c',date:'2026-12-24T23:30:00Z',lines:[{name:'Service',qty:1,price:100,tax:19}]};
    const db={settings:{},customers:[{id:'c',country:'DE',name:'Test Buyer',address:'Test Road 2, 12345 Berlin'}],invoices:[inv]};
    const sb={console,document:{},db,workshop:()=>seller,vehicleOf:()=>null,customerOfVehicle:()=>null,esc:x=>String(x??'')};
    sb.window=sb; vm.createContext(sb);
    for(const f of ['payments','invoice-print','invoice-lifecycle','e-invoice']) vm.runInContext(read('js/'+f+'.js'),sb);
    const L=sb.WP.InvoiceLifecycle;
    sb.freezeInvoiceParties(inv);
    inv.snapshot=L.fromMeta(JSON.parse(JSON.stringify(L.toMeta(inv)))).snapshot;
    Object.assign(seller,{workshopName:'New Seller',workshopBrand:'New Brand',workshopAddress:'New Road 3, 12345 Berlin',workshopIban:'NEWIBAN',paymentDays:30});
    const html=sb.buildWorkshopRechnung(inv), xml=sb.eInvoiceFor('i').xml||'';
    assert(inv.snapshot.company.paymentDays===14 && inv.snapshot.dueDate==='2027-01-07', 'P1-03: freeze terms and calendar due date from invoice date, not the clock');
    assert(html.includes('Old Brand') && html.includes('Old Seller · Old Road') && html.includes('OLDIBAN') &&
      html.includes('7.1.2027') && !/New Seller|New Brand|New Road|NEWIBAN/.test(html), 'P1-03: original letterhead, sender line, footer and due date on reprint');
    assert(xml.includes('Old Seller') && xml.includes('OLDIBAN') && xml.includes('20270107') && !xml.includes('NEWIBAN'),
      'P1-03: XML uses the same frozen seller and due date');
    inv.payments=[{amount:20,date:'2026-12-25',method:'bank',note:''}];
    assert(sb.buildWorkshopRechnung(inv).includes('Offener Betrag EUR<span>99,00'),'P1-06: reprint shows outstanding balance after payment');
    delete inv.payments;
    inv.snapshot.dueDate='2027-01-08';
    assert(sb.invoiceModel(inv).dueDate==='8.1.2027' && sb.eInvoiceFor('i').xml?.includes('20270108'),
      'P1-03: an explicit saved deadline takes precedence over recomputing from terms');
    delete inv.snapshot.dueDate;
    assert(sb.invoiceModel(inv).dueDate==='7.1.2027' && sb.eInvoiceFor('i').xml?.includes('20270107'),
      'P1-03: older snapshots derive the deadline from saved paymentDays');
    inv.snapshot.company.paymentDays=0;
    assert(sb.buildWorkshopRechnung(inv).includes('Zahlbar sofort') && sb.eInvoiceFor('i').xml?.includes('Zahlbar sofort'),
      'P1-03: zero days stays immediate after a change of terms');
    delete inv.snapshot;
    assert(sb.invoiceModel(inv).w.name==='New Seller' && sb.eInvoiceFor('i').xml?.includes('20270123'),
      'P1-03: invoices without snapshots still use current workshop settings');
  }

  /* ---- P1-04: cloud IDs change, invoice numbers stay stable inside a workshop ---- */
  {
    const sb={window:{}}; vm.runInNewContext(read('js/invoice-lifecycle.js'),sb);
    const L=sb.window.WP.InvoiceLifecycle;
    const a={id:'a',companyId:'w',number:'RE-1'}, b=L.buildStornoDoc(a,'ST-1','2026-12-01','b');
    const c={id:'c',companyId:'w',number:'RE-2',...L.replacementLinks(a)};
    Object.assign(a,L.cancelMarks(b,'2026-12-01'),L.replacedMarks(c));
    const cloud=[a,b,c].map(x=>({id:'i_cloud_'+x.id,companyId:'w',number:x.number,...L.fromMeta(JSON.parse(JSON.stringify(L.toMeta(x))))}));
    const other=[a,b,c].map(x=>({...x,companyId:'other'}));
    const family=(rows,x)=>L.relatedDocs([...other,...rows],x).map(d=>d.id).join();
    const expected='i_cloud_a,i_cloud_b,i_cloud_c';
    assert(cloud.every(x=>family(cloud,x)===expected),'P1-04: every document opens the same family without following another workshop’s IDs or numbers');
    const [orig,st,repl]=cloud;
    const forward=[orig,{...st,stornoOf:undefined},{...repl,replaces:undefined}];
    forward[0]={id:orig.id,companyId:'w',number:orig.number};
    assert(forward.every(x=>family(forward,x)===expected),'P1-04: stornoOfNumber and replacesNumber work without reverse links');
    assert(L.docRole(forward[1])==='storno' && L.docRole(forward[2])==='replacement',
      'P1-04: number-only links retain cancellation and replacement roles');
    const reverse=[orig,...[st,repl].map(({id,companyId,number})=>({id,companyId,number}))];
    assert(reverse.every(x=>family(reverse,x)===expected),'P1-04: stornoBy and replacedBy alone also connect the family');
    assert(L.relatedDocs(reverse,orig).map(d=>L.docRole(d)).join()==='invoice,storno,replacement' && !reverse[1].stornoOfNumber,
      'P1-04: infer roles from the original without rewriting stored rows');
    const unrelated={id:'u',companyId:'w',number:'RE-3'};
    const reverseId={...unrelated,replacedById:repl.id};
    assert(family([orig,reverseId,repl],repl)==='u,i_cloud_c',
      'P1-04: a reverse local ID also takes precedence over stale number links');
    const child={...repl,replaces:unrelated.id};
    assert(family([{...orig,replacedBy:undefined},unrelated,child],child)==='u,i_cloud_c',
      'P1-04: a valid local ID takes precedence over a conflicting number');
  }

  /* ---- P2-02 / P2-04 / P2-09: the real login, workshop selector, sync and restore on one device ---- */
  {
    const fake=require('./fakesupabase.js'), tables=['customers','vehicles','repairs','appointments','purchases','inventory','invoices','expenses'];
    const server=fake.withNumbering(fake({workshop_profiles:['company_id'],invoices:['id'],purchases:['id'],customers:['id'],vehicles:['id'],inventory:['id']}));
    const stamp=n=>'2026-12-0'+n+'T00:00:00.000Z';
    const app=read('js/app.js'), lookup=read('js/lookup.js'), edit=read('js/invoice-edit.js');
    function device(){
      const s=core(), select={};
      s.document.querySelector=k=>k==='#company'?select:null;
      s.document.visibilityState='visible';
      s.document.addEventListener=()=>{};
      s.window.supabaseClient=server.client();
      s.window.WP=s.WP={run:()=>{}};
      Object.assign(s,{location:{search:''},setInterval:cb=>{ s.tick=cb; },
        setTimeout:(cb,ms)=>{ if(ms===700) s.profileTimer=cb; },clearTimeout:()=>{},
        consumeSharedWhatsApp:async()=>false,render:()=>{},closeMobileMenus:()=>{}});
      vm.runInContext("db={settings:{},companies:[],cloudUsers:{},katyCache:[],customers:[],vehicles:[],invoices:[],inventory:[],repairs:[],appointments:[],purchases:[],expenses:[]};this.store=db;save=()=>{flushRows();noteWorkshopProfileChange()};this.active=()=>session;",s);
      for(const module of ['payments','auth','backup','numbering','cloud','supplier-orders']) vm.runInContext(read('js/'+module+'.js'),s);
      vm.runInContext([fn(lookup,'roleCan'),lookup.split('\n').find(l=>l.startsWith('function isDev(')),fn(lookup,'invoicePrefix'),'async '+fn(lookup,'reserveInvoiceNumber'),
        fn(edit,'lookupKatyArticle'),fn(edit,'rememberKatyArticle'),'async '+fn(app,'completeLogin'),
        fn(app,'bindShellEvents'),'bindShellEvents();',
        "audit=()=>{};backupWorkshopToCloud=async()=>true;this.waitSync=()=>_cloudSyncInFlight;"].join('\n'),s);
      s.switchTo=async id=>{ select.onchange({target:{value:id}}); await s.waitSync(); };
      s.login=async role=>{
        const signed=await s.WP.CloudAuth.signInCloud(role+'@example.invalid','');
        if(!signed.ok) throw new Error('fake login failed');
        vm.runInContext("session=null;db.settings.lastCompanyId='a';",s);
        await s.completeLogin(signed.user);
        await s.waitSync();
      };
      return s;
    }
    server.tables.company_memberships=['manager','mechanic','accountant','developer'].flatMap(role=>
      ['a','b'].map(company_id=>({company_id,role,user_id:role+'@example.invalid',active:true})));
    server.tables.workshop_profiles=['a','b'].map(company_id=>({company_id,profile:{workshopName:company_id,invoiceSeq:company_id==='a'?100:10,_updatedAt:stamp(1)}}));
    for(const table of tables){
      server.tables[table]=['a','b'].map((company_id,i)=>{
        const id=i+1, marker='only-'+company_id;
        const row={company_id,id,updated_at:stamp(1),name:marker,vin:marker,sku:marker,description:marker,notes:marker,
          supplier:'same',invoice_number:table==='invoices'?'RE-'+company_id.toUpperCase()+'-2026-0001':'same',item:marker,
          total_amount:10,customer_id:id,vehicle_id:id};
        if(table==='repairs') delete row.updated_at;
        return row;
      });
    }
    const s=device();
    function isolated(cid){
      const other=cid==='a'?'b':'a';
      return s.active().company.id===cid && tables.every(k=>{
        const rows=s.companyRows(k);
        return rows.length===1 && rows[0].companyId===cid && rows[0].cloudId===(cid==='a'?1:2) &&
          !JSON.stringify(rows).includes('only-'+other);
      }) && s.companyRows('purchases')[0].item==='only-'+cid && s.companyRows('invoices')[0].number.startsWith('RE-'+cid.toUpperCase()+'-') &&
        !s.lookupKatyArticle('mem-'+other) && !s.lookupKatyArticle('only-'+other);
    }
    await s.login('manager');
    s.rememberKatyArticle({sku:'mem-a',name:'A',price:100});
    const numberA=await s.reserveInvoiceNumber({});
    assert(isolated('a') && /^RE-A-\d{4}-0101$/.test(numberA),'P2-09: manager login syncs A and reserves its own number');
    const pack=s.workshopPack('a'); delete pack.manifest;
    server.tables.workshop_backups=[{id:1,company_id:'a',data:pack}];
    await s.switchTo('b');
    s.rememberKatyArticle({sku:'mem-b',name:'B',price:10});
    const numberB=await s.reserveInvoiceNumber({});
    assert(isolated('b') && /^RE-B-\d{4}-0011$/.test(numberB) && s.lookupKatyArticle('mem-b')?.price===10,
      'P2-09: B has independent counter, purchases, inventory, article memory and rows');
    assert(s.localIdForCloudId('customers',1)==='' && await s.resolveCloudId('customers','c_cloud_1')===null,
      'P2-09: relations never resolve against cached records of the other workshop');
    const before=JSON.stringify(tables.concat('katyCache').map(k=>s.companyRows(k)));
    await s.switchTo('a');
    s.store.katyCache=s.store.katyCache.filter(r=>r.companyId!=='a');
    const ok=await s.restoreWorkshopBackup('a',1); await s.waitSync();
    assert(ok===true && isolated('a') && s.lookupKatyArticle('mem-a')?.price===100,'P2-09: restoring A brings back only A memory and rows');
    await s.switchTo('b');
    assert(isolated('b') && JSON.stringify(tables.concat('katyCache').map(k=>s.companyRows(k)))===before,'P2-09: restore leaves B unchanged');
    for(const role of ['mechanic','accountant']){
      server.reads=[];
      await s.login(role);
      const a=isolated('a');
      await s.switchTo('b');
      const allowed=role==='mechanic'?['customers','vehicles','repairs','appointments']:['invoices','purchases','expenses'];
      const reads=server.reads.filter(r=>tables.includes(r.table));
      assert(a && isolated('b') && s.active().user.role===role && reads.every(r=>allowed.includes(r.table)) &&
        ['a','b'].every(cid=>allowed.every(k=>reads.some(r=>r.company===cid && r.table===k))),
        'P2-09: '+role+' login and switch read only permitted tables, scoped to each workshop');
    }

    await s.login('manager');
    server.tables.customers.push({id:3,company_id:'a',name:'changed',updated_at:stamp(2)});
    // A cached cursor must never make the client filter a column that repairs lacks.
    s.store.settings.cloudPulls.a.repairs.newest=stamp(1);
    server.reads=[]; s.tick(); await s.waitSync();
    const queryFor=k=>server.reads.find(r=>r.table===k);
    const since=n=>new Date(Date.parse(stamp(n))-10*60000).toISOString();
    assert(queryFor('customers')?.gte?.join()==='updated_at,'+since(1) && queryFor('customers').returned===2 &&
      s.companyRows('customers').length===2,'P2-02: periodic sync overlaps the last ten minutes');
    assert(!queryFor('repairs').gt && !queryFor('repairs').gte && queryFor('repairs').returned===1,
      'P2-02: repairs has no updated_at column and always gets a full read, even with a stale cursor');
    assert(tables.filter(k=>k!=='repairs').every(k=>queryFor(k)?.gte?.[1]===since(1)),'P2-02: each timestamped table uses its own cursor');
    server.tables.customers=server.tables.customers.filter(c=>c.company_id!=='a');
    server.reads=[]; await s.syncAllCloud();
    assert(queryFor('customers')?.gte?.[1]===since(2) && queryFor('invoices')?.gte?.[1]===since(1) &&
      s.companyRows('customers').length===2,'P2-02: empty deltas never reconcile deletes or advance unrelated cursors');
    server.reads=[]; await s.switchTo('b');
    assert(queryFor('customers')?.company==='b' && queryFor('customers').gte?.[1]===since(1),'P2-02: switching back uses B’s own cursor');
    server.tables.customers.push({id:3,company_id:'a',name:'changed',updated_at:stamp(2)});
    await s.switchTo('a'); server.reads=[]; await s.syncAllCloud(true);
    assert(!queryFor('customers').gt && !queryFor('customers').gte && s.companyRows('customers').length===1 && s.companyRows('customers')[0].cloudId===3,
      'P2-02: a manual full pull reconciles confirmed remote deletions');
    vm.runInContext('Date.now=()=>new Date().getTime()+6*3600000+1000',s);
    server.reads=[]; await s.syncAllCloud();
    assert(!queryFor('customers').gt && !queryFor('customers').gte,'P2-02: after six hours the periodic pass refreshes all rows');
    server.reads=[]; await s.syncAllCloud();
    assert(queryFor('customers')?.gte?.[1]===since(2),'P2-02: after the scheduled full pass incremental reads resume');

    const failures=[];
    s.WP.Diagnostics={record:(kind,table)=>failures.push(table)};
    for(const table of ['workshop_profiles','vehicles','expenses','customers']){
      if(table==='customers') server.tables.customers.find(r=>r.id===3).updated_at=stamp(3);
      s.store.settings.lastCloudSync='previous';
      server.failRead=table; const success=await s.syncAllCloud(); server.failRead=null;
      assert(success===false && s.store.settings.lastCloudSync==='previous' && s.cloudDiagnostics().status!=='ok' && failures.includes(table),
        'P2-05: incomplete sync is visible and preserves last success for '+table);
    }
    server.reads=[]; await s.syncAllCloud();
    assert(s.store.settings.lastCloudSync!=='previous' && !s.store.settings.failedPulls?.a,'P2-05: a complete retry clears the failure');
    assert(queryFor('customers')?.gte?.[1]===since(2) && queryFor('customers').returned===1,
      'P2-02: failed reads leave the previous cursor intact');
    server.tables.customers.push({id:4,company_id:'a',name:'newer',updated_at:stamp(4)});
    await s.syncAllCloud();
    s.companyRows('customers')[0].syncError='Failed to fetch';
    server.reads=[]; await s.syncAllCloud();
    assert(server.reads.some(q=>q.table==='customers' && q.company==='a' && q.ids?.join()==='3') &&
      !s.companyRows('customers')[0].syncError,'P2-02: unchanged pending updates are checked by ID before retry');
    server.tables.repairs.push({id:9,company_id:'a',description:'fallback'});
    await s.syncAllCloud(true);
    server.tables.repairs=server.tables.repairs.filter(x=>x.id!==9);
    await s.syncAllCloud();
    assert(s.companyRows('repairs').some(x=>x.cloudId===9),'P2-02: periodic fallback reads do not prune missing IDs');
    await s.syncAllCloud(true);
    assert(!s.companyRows('repairs').some(x=>x.cloudId===9),'P2-02: full reads still reconcile tables without timestamps');

    server.tables.workshop_profiles.find(x=>x.company_id==='a').profile._updatedAt=stamp(1);
    const first=device(), second=device();
    await first.login('developer'); await second.login('developer');
    const orders=first.WP.SupplierOrders, peer=second.WP.SupplierOrders;
    assert(typeof orders.saveMarks==='function','P2-04: supplier marks can be saved through the workshop profile');
    for(const [d,id] of [[first,'localA'],[second,'localB']]){
      Object.assign(d.companyRows('invoices').find(x=>x.cloudId===1),{id,source:'teiltool',date:new Date().toISOString(),lines:[{sku:'TEST',qty:1}]});
    }
    const line=orders.workshopItems()[0].line;
    const large={id:'large',companyId:'a',source:'teiltool',date:'2020-01-01',lines:Array.from({length:301},()=>({sku:'TEST',qty:1}))};
    first.store.invoices.push(large); first.flushRows();
    assert(orders.workshopItems().length===302 && orders.mergeMarks({'123':1})['123']===1,'P2-04: old marks and more than 300 workshop items survive');
    first.store.invoices.pop(); first.flushRows();
    assert(line===peer.workshopItems()[0].line,'P2-04: workshop lines share a stable ID on different devices');
    if(orders.saveMarks){
      const remote=server.tables.workshop_profiles.find(x=>x.company_id==='a').profile;
      remote.workshopName='Edited elsewhere';
      remote._updatedAt=new Date(Date.now()-1000).toISOString();
      orders.saveMarks({'123':Date.now(),[line]:Date.now()}); await first.profileTimer(); await second.syncWorkshopProfile();
      assert(peer.marks()['123'] && peer.marks()[line] && second.active().company.profile.workshopName==='Edited elsewhere','P2-04: device B sees A’s order mark without losing profile details');
      await second.switchTo('b'); assert(!peer.marks()['123'],'P2-04: no supplier mark leaks across workshops');
      await second.switchTo('a'); peer.saveMarks({}); await second.profileTimer(); await first.syncWorkshopProfile();
      assert(!orders.marks()['123'],'P2-04: clearing a mark also syncs');
      orders.saveMarks({'456':Date.now()}); peer.saveMarks({'789':Date.now()});
      await first.profileTimer(); await second.profileTimer(); await first.syncWorkshopProfile();
      assert(orders.marks()['456'] && orders.marks()['789'] && !orders.marks()['123'],
        'P2-04: independent offline marks from both devices converge without reviving cleared lines');
    }

    const repair=first.companyRows('repairs')[0];
    repair.id='writer-local-id';
    const linked={id:'new-inv',number:'RE-LINK',companyId:'a',repairId:repair.id,total:1};
    const purchase={id:'tt',companyId:'a',source:'teiltool',invoice_number:'TT-1',receipt_url:'teiltool:123'};
    await first.upsertInvoiceCloud(linked); await first.upsertPurchaseCloud(purchase);
    const other=device(); await other.login('manager');
    const peerRepair=other.companyRows('repairs')[0];
    const peerInvoice=other.companyRows('invoices').find(x=>x.number==='RE-LINK');
    assert(peerInvoice && peerInvoice.repairId===peerRepair.id && peerRepair.invoiceId===peerInvoice.id &&
      server.tables.invoices.find(x=>x.invoice_number==='RE-LINK')?.metadata.repairCloudId===repair.cloudId,
      'P1-12: an invoice and repair link in both directions on another device');
    assert(other.companyRows('purchases').find(x=>x.invoice_number==='TT-1')?.source==='teiltool','P1-16: purchase source survives the cloud round trip');

    other.store.repairs=[]; other.store.invoices=[]; other.flushRows();
    await other.loadInvoicesFromCloud({full:true});
    await other.loadRepairsFromCloud({full:true});
    const lateInvoice=other.store.invoices.find(x=>x.number==='RE-LINK');
    assert(lateInvoice && other.store.repairs.some(x=>x.invoiceId===lateInvoice.id && x.id===lateInvoice.repairId),
      'P1-12: repair arriving after its invoice also resolves the stable link');

    // Two devices with independent clocks. The fake server never stamps an UPDATE.
    const writes=[
      ['customers','upsertCustomerCloud','name','edited',{name:'old'}],
      ['vehicles','upsertVehicleCloud','plate','edited',{plate:'old'}],
      ['inventory','upsertInventoryCloud','qty',7,{name:'part',qty:1}]
    ];
    const writer=device(), reader=device();
    const clock='2026-12-10T12:00:00.000Z';
    for(const [table,,,,fields] of writes){
      server.tables[table]=[{...fields,id:1,company_id:'a',updated_at:stamp(1)},
        {...fields,id:2,company_id:'a',updated_at:clock}];
    }
    await writer.login('manager'); await reader.login('manager');
    // Simulate A five minutes behind the latest row B has seen.
    const behind='2026-12-10T11:55:00.000Z';
    const clockAt=iso=>class extends Date {
      constructor(...args){ super(...(args.length?args:[iso])); }
      static now(){ return Date.parse(iso); }
    };
    writer.Date=clockAt(behind);
    for(const [table,upsert,key,value] of writes){
      const row=writer.companyRows(table).find(x=>x.cloudId===1);
      row[key]=value;
      await writer[upsert](row);
      assert(server.tables[table][0].updated_at===behind && row.updatedAt===behind,
        'P2-02: '+table+' update replaces a stale loaded timestamp on both sides');
    }
    server.reads=[]; reader.tick(); await reader.waitSync();
    for(const [table,,key,value] of writes){
      const q=queryFor(table);
      assert(q?.gte?.[1]==='2026-12-10T11:50:00.000Z' && reader.companyRows(table).find(x=>x.cloudId===1)?.[key]===value,
        'P2-02: B sees A’s '+table+' edit on the next delta even with five minutes of clock skew');
    }
    const previous=writes.map(([table])=>reader.companyRows(table)[0]);
    const beforeWrites=server.log.length;
    server.reads=[]; reader.tick(); await reader.waitSync();
    assert(writes.every(([table],i)=>queryFor(table)?.gte?.[1]==='2026-12-10T11:50:00.000Z' &&
      reader.companyRows(table)[0]===previous[i]) && !reader.store.conflicts?.length && server.log.length===beforeWrites,
      'P2-02: replaying identical overlap rows preserves objects, cursor, conflict log and write count');
    const ahead='2026-12-10T12:15:00.000Z';
    writer.Date=clockAt(ahead);
    for(const [table,upsert,key,value] of writes){
      const row=writer.companyRows(table).find(x=>x.cloudId===1);
      row[key]=typeof value==='number'?value+1:'newer';
      await writer[upsert](row);
    }
    server.reads=[]; reader.tick(); await reader.waitSync();
    assert(writes.every(([table,,key,value])=>queryFor(table)?.gte &&
      reader.companyRows(table).find(x=>x.cloudId===1)?.[key]===(typeof value==='number'?value+1:'newer')),
      'P2-02: all three later edits arrive in the next periodic delta without a full refresh');
    for(const [table,upsert,,,fields] of writes){
      const fresh={...fields,id:'fresh',companyId:'a'};
      await writer[upsert](fresh);
      assert(fresh.cloudId && fresh.updatedAt===ahead && server.tables[table].find(x=>x.id===fresh.cloudId)?.updated_at===ahead,
        'P2-02: '+table+' insert also stores the same write time locally and remotely');
    }
  }

  /* ---- P2-01: every workshop and cash pull reads beyond the first 1000 rows ---- */
  {
    const calls={}, merged={};
    const tse={serial:'test', counter:1, signature:'test', start:1, finish:2, txNumber:1};
    const client={from(table){
      let company, offset=0, end=999, after=0;
      const order=[];
      return {
        select(){ return this; },
        eq(k,v){ if(k==='company_id') company=v; return this; },
        gt(k,v){ after=v; return this; },
        order(k){ order.push(k); return this; },
        range(a,b){ offset=a; end=b; return this; },
        then(ok){
          (calls[table] ||= []).push([company,offset,end,order.join('+')].join(':'));
          const count=table==='cash_closings'?1000:2001;
          const data=Array.from({length:Math.max(0,Math.min(end+1,count)-offset)},(_,i)=>{
            const id=after+offset+i+1;
            return {id,company_id:company,name:'test',seq:id,number:id,report:{number:id},tse,at:'2026-01-01'};
          });
          ok({data,error:null});
        }
      };
    }};
    const sb={console,window:{supabaseClient:client},session:{company:{id:'w'}},db:{vehicles:[]},
      mergeByCompany:(table,rows)=>{ merged[table]=rows; }};
    vm.createContext(sb);
    vm.runInContext(read('js/payments.js')+'\n'+fn(read('js/core.js'),'cloudCompanyFilter')+'\n'+read('js/cloud.js')+'\n'+read('js/cash.js'),sb);
    sb.WP=sb.window.WP;
    const pages=(table,key,n=3)=>calls[table]?.join()===Array.from({length:n},(_,i)=>'w:'+i*1000+':'+(i*1000+999)+':'+key).join();
    for(const name of ['Customers','Vehicles','Inventory','Repairs','Purchases','Appointments','Invoices','Expenses']){
      await sb['load'+name+'FromCloud']();
      const table=name.toLowerCase(), rows=merged[table]||[];
      assert(pages(table,table==='purchases'?'purchase_date+id':'id') && rows.length===2001 &&
        rows.every((r,i)=>r.companyId==='w' && r.cloudId===i+1), 'P2-01: all scoped, ordered pages of '+table);
    }
    const C=sb.window.WP.Cash, book=C.newBook('w');
    book.entries.push({seq:1}); book.sync={entries:1,closings:0};
    const pulled=await C.pullCloud(client,book);
    assert(pulled && pages('cash_entries','seq') && book.sync.entries===2002 &&
      pages('cash_closings','number',2) && book.sync.closings===1000, 'P2-01: cash resumes at its cursor and reads the empty page after an exact multiple');
  }

  /* ---- P2-07: the offline shell includes a working local Supabase UMD before configuration ---- */
  {
    const html=read('index.html'), sw=read('sw.js');
    const src=html.match(/<script src="([^"]*supabase[^"]*\.js)" defer><\/script>/)?.[1];
    const local=src && !src.includes(':') && !src.startsWith('//') && html.indexOf(src)<html.indexOf('supabase-config.js');
    const cache=vm.runInNewContext(sw.slice(0,sw.indexOf('self.addEventListener'))+'\nPRECACHE');
    const browser={URL,Headers,Request,Response,fetch,AbortController,TextEncoder,TextDecoder,setTimeout,clearTimeout,console};
    if(local && fs.existsSync(path.join(root,src))) vm.runInNewContext(read(src),browser);
    assert(local && cache.includes('./'+src) && typeof browser.supabase?.createClient==='function',
      'P2-07: Supabase loads locally from PRECACHE before supabase-config.js');
  }
  /* ---- P0-05: no final invoice number while the server counter does not answer ---- */
  {
    const lk=read('js/lookup.js'), ie=read('js/invoice-edit.js');
    const src=lk.slice(lk.indexOf('function nextInvoiceNumber('), lk.indexOf('function nextAuftragNumber('));
    const mk=(answer, client)=>{ const w={invoiceSeq:4}, window={supabaseClient:client, WP:{Numbers:{uuid:()=>'u-1', seqOf:()=>0, allocate:async()=>answer}}};
      const f=new Function('window','WP','db','session','workshop','invoicePrefix','save', src+'; return {reserve:reserveInvoiceNumber};');
      return Object.assign(f(window,window.WP,{invoices:[]},{company:{id:'de'}},()=>w,()=>'DE',()=>{}), {w}); };
    const off=mk({ok:false, code:'OFFLINE'}, {}), o1={};
    const n1=await off.reserve(o1);
    assert(n1==='' && !o1.numberSource && o1.numberError==='OFFLINE' && off.w.invoiceSeq===4, 'P0-05: the server counter does not answer -> no number, the local counter is not used ('+JSON.stringify(n1)+')');
    const den=mk({ok:false, code:'DENIED'}, {}), o2={};
    assert(await den.reserve(o2)==='' && o2.numberError==='DENIED', 'P0-05: a refusal of the server gives no number either');
    const ok=mk({ok:true, number:'RE-DE-2026-0005'}, {}), o3={};
    assert(await ok.reserve(o3)==='RE-DE-2026-0005' && o3.numberSource==='server', 'P0-05: the server number is used as before');
    const none=mk({ok:false, code:'UNAVAILABLE'}, {}), o4={};
    assert(await none.reserve(o4)==='' && o4.numberError==='OFFLINE' && none.w.invoiceSeq===4,'P0-05: missing RPC leaves the draft unnumbered');
    const local=mk(null, null), o5={};
    assert(/^RE-DE-\d{4}-0005$/.test(await local.reserve(o5)) && o5.numberSource==='local', 'P0-05: without a cloud connection configured the local numbering stays');
    const iss=ie.slice(ie.indexOf('const issue=async ()=>{'));
    assert(/if\(!obj\.number\)\{ obj\.number=await reserveInvoiceNumber\(obj\); \}\s*\n\s*if\(!obj\.number\)\{[^\n]*\n\s*obj\.lifecycle='draft';/.test(iss) && /audit\('invoice\.draft\.nonumber'/.test(iss), 'P0-05: without a number the invoice is kept as a draft, nothing is issued or booked');
  }
  /* ---- P1-12: all fields of a customer reach the other devices ---- */
  {
    const cl=read('js/cloud.js');
    const f=new Function('session', fn(cl,'syncTimestamp')+fn(cl,'customerToRow')+fn(cl,'customerFromRow')+'; return {to:typeof customerToRow==="function"?customerToRow:null, from:typeof customerFromRow==="function"?customerFromRow:null};')({company:{id:'ws_1'}});
    assert(f.to && f.from, 'P1-12: customerToRow()/customerFromRow() exist');
    if(f.to && f.from){
      const c={id:'c1', companyId:'ws_1', type:'company', salutation:'Firma', name:'Müller GmbH', contact:'Hans Müller', companyName:'Müller GmbH', taxId:'DE123456789', phone:'040 1', email:'a@b.de', address:'Weg 1, 21493 Schwarzenbek', kdNr:'K-1007'};
      const row=f.to(c);
      assert(row.company_id==='ws_1' && row.name==='Müller GmbH' && row.tax_id==='DE123456789' && row.customer_number==='K-1007' && row.company_name==='Müller GmbH', 'P1-12: tax number, customer number and company name are written to the cloud row');
      const back=f.from(Object.assign({id:77}, row));
      const same=['type','salutation','name','contact','companyName','taxId','phone','email','address','kdNr'].every(k=>back[k]===c[k]);
      assert(same && back.cloudId===77 && back.companyId==='ws_1', 'P1-12: another device reads the customer back with every field ('+JSON.stringify(back)+')');
      const old=f.from({id:5, company_id:'ws_1', name:'Alt', phone:'1', email:'', address:'x', metadata:null});
      assert(old.name==='Alt' && old.phone==='1' && !('taxId' in old) && !('kdNr' in old), 'P1-12: an old cloud row without the new fields does not wipe what a device already knows');
    }
    assert(/customerFromRow\(r\)/.test(fn(cl,'loadCustomersFromCloud')) && /customerToRow\(c\)/.test(fn(cl,'upsertCustomerCloud')), 'P1-12: load and save use the full mapping');
  }
  /* ---- P1-03 (review of the Codex change): an old snapshot without seller data does not print an empty seller ---- */
  {
    const ip=read('js/invoice-print.js'), ei=read('js/e-invoice.js');
    assert(/const w=\(sc && typeof sc==='object' && sc\.name\) \? \{\.\.\.sc\} : workshopInfo\(\);/.test(ip), 'P1-03: invoiceModel takes the seller from the snapshot only when the snapshot has one');
    assert(/\(snap\.company && snap\.company\.name\) \? snap\.company : workshopInfo\(\)/.test(ei), 'P1-03: the e-invoice does the same');
  }
};
