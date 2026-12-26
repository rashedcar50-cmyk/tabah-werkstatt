// Regression tests for the quality review of 23.12.2026 (Codex, version 1.78.56). Synthetic rows only.
// Each block names the finding it guards. Called from run.js with its assert().
const fs=require('fs'), vm=require('vm'), path=require('path');
module.exports=async function(assert, root){
  const read=f=>fs.readFileSync(path.join(root,f),'utf8');
  const fn=(src,name)=>{ const m=src.match(new RegExp('(?:async )?function '+name+'\\([^)]*\\)\\{[\\s\\S]*?\\n\\}')); return m?m[0]:''; };
  const line=(src,name)=>{ const m=src.match(new RegExp('^function '+name+'\\(.*$','m')); return m?m[0]:''; };
  const print=read('js/invoice-print.js');
  const money={console};
  vm.createContext(money);
  vm.runInContext([fn(print,'kmNum'),fn(print,'latNum'),fn(print,'computeInvoiceTotals'),fn(print,'taxRate'),line(print,'lineSum'),line(print,'isLaborLine'),line(print,'invoiceCalcExact')].join('\n').replace(/^window\..*$/gm,''),money);

  // 3, 6: amounts as typed in Germany.
  {
    const cases=[['1.200,50',1200.5],['100,50',100.5],['1,200.50',1200.5],['12.5',12.5],['1.125',1.125],['١٠٠٫٥',100.5],['2.345.678,90',2345678.9],['50',50],['',0],['x',0],[' 1.200,50 € ',1200.5]];
    assert(typeof money.latNum==='function' && cases.every(([t,n])=>money.latNum(t)===n), 'Q3: 1.200,50 is twelve hundred euro fifty, 100,50 keeps its cents, a single mark stays the decimal mark');
    assert(typeof money.kmNum==='function' && money.kmNum('120.000')===120000 && money.kmNum('86500')===86500 && money.kmNum('86 500 km')===86500 && money.kmNum('')===0, 'Q3: 120.000 km is a hundred and twenty thousand');
    // No field that takes a comma is read with the plain number conversion any more.
    const files=fs.readdirSync(path.join(root,'js')).filter(f=>f.endsWith('.js')).map(f=>[f,read('js/'+f)]);
    const ids=new Set(files.flatMap(([,s])=>[...s.matchAll(/id="([A-Za-z_]+)" class="latnum" inputmode="decimal"/g)].map(m=>m[1])));
    const raw=files.flatMap(([f,s])=>[...ids].filter(id=>new RegExp("(?:\\+|Number\\(|parseFloat\\()\\$\\('#"+id+"'\\)\\??\\.value").test(s)).map(id=>f+' #'+id));
    assert(ids.size>=8 && !raw.length, 'Q3: every amount field is read with the German comma: '+raw.join(', '));
    const app=read('js/app.js');
    assert(/const parts=latNum\(\$\('#fp'\)\.value\),labor=latNum\(\$\('#fl'\)\.value\),discount=latNum\(\$\('#fd'\)\.value\),tax=latNum\(\$\('#ft'\)\.value\)/.test(app), 'Q3: the estimate form reads parts 100,50');
    const parts=money.latNum('100,50'),labor=money.latNum('50'),discount=money.latNum('10'),tax=money.latNum('19'),net=Math.max(0,Math.round((parts+labor-discount)*100)/100);
    assert(Math.round(net*(100+tax))/100===167.2, 'Q3: parts 100,50 + labour 50 - 10 at 19 % = 167,20');
    assert(/typ==='number'&&String\(v\)\.trim\(\)!==''\?latNum\(v\):v/.test(app) && /value="\$\{todayISO\(\)\}" placeholder="2026-09-01"/.test(app), 'Q3/Q11: small forms store numbers and start with the local day');
  }
  // 1, 2: the tax book shows the invoice as it was issued and pays it at the same cent.
  {
    const P={console}; P.window=P; vm.createContext(P); vm.runInContext(read('js/payments.js')+'\n'+read('js/tax-book.js'),P);
    const T=P.WP.TaxBook;
    const lines=[{qty:1,price:42.5,kind:'parts'}], p=T.period('2026-12');
    const now={id:'a',number:'R-2',calc:2,date:'2026-12-10',tax:19,lines,total:50.58,payment:'transfer',payments:[{id:'p',amount:50.57}]};
    const old={id:'b',number:'R-1',date:'2026-12-09',tax:19,lines,total:50.57,payment:'transfer',payments:[{id:'p',amount:50.57}]};
    const rows=T.salesRows([now,old],p,money.computeInvoiceTotals,()=>'');
    const a=rows.find(r=>r.id==='a'), b=rows.find(r=>r.id==='b');
    assert(a.total===50.58 && a.vat19===8.08 && a.paid===false && P.WP.Payments.balance(now).openAmount===0.01, 'Q1/Q2: 42,50 at 19 % is 50,58 in invoice and tax book, one cent stays open in both');
    assert(b.total===50.57 && b.vat19===8.07 && b.paid===true, 'Q1: an invoice issued under the earlier rule keeps its 50,57');
    assert(/ctx\.totals\(x\.lines,x\.discount,x\.tax,Number\(x\.calc\)>=2/.test(read('js/tax-export.js')), 'Q1: the export for the tax advisor uses the same rule');
  }
  // 5, 9: one rule for booked expenses.
  {
    const ex=read('js/expenses.js'), app=read('js/app.js');
    const s={window:{}}; vm.createContext(s); vm.runInContext(line(ex,'expenseBooked')||'function expenseBooked(){ return true; }',s);
    assert(s.expenseBooked({amount:1}) && !s.expenseBooked({cashPending:{}}) && !s.expenseBooked({original:{void:true}}) && !s.expenseBooked({original:{review:true}}), 'Q5: pending, discarded and unchecked expenses are not booked');
    assert((app.match(/exp\.filter\(expenseBooked\)\.reduce/g)||[]).length===2 && /pendingExp\.length\?/.test(app), 'Q5: dashboard and reports count booked expenses only and name the pending ones');
  }
  // 12, 13: the stock minimum.
  {
    const lk=read('js/lookup.js'), cl=read('js/cloud.js');
    const s={window:{}}; vm.createContext(s); vm.runInContext([line(lk,'minStock'),line(lk,'isLowStock')].join('\n')||'0',s);
    assert(typeof s.minStock==='function' && s.minStock({minQty:0})===0 && s.minStock({})===3 && s.minStock({minQty:''})===3 && s.minStock({minQty:7})===7 && !s.isLowStock({qty:1,minQty:0}) && s.isLowStock({qty:0,minQty:0}) && s.isLowStock({qty:3}), 'Q13: a minimum of 0 stays 0');
    assert(/\.\.\.\(r\.min_qty==null\?\{\}:\{minQty:Number\(r\.min_qty\)\}\)/.test(cl) && /row\.min_qty=Number\(item\.minQty\)/.test(cl), 'Q12: the minimum is sent to and read from the cloud');
  }
  // 4: two devices add to the same repair order.
  try{
    const s={ console, window:{addEventListener:()=>{}}, localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}, document:{createElement:()=>({}), querySelectorAll:()=>[]} };
    vm.createContext(s); vm.runInContext(read('js/core.js'),s);
    const set=(code)=>vm.runInContext(code,s);
    const A={sku:'A',name:'Teil A',qty:1,price:10}, B={sku:'B',name:'Teil B',qty:1,price:20}, C={sku:'C',name:'Teil C',qty:2,price:5,consumed:true};
    set('session={company:{id:"w"}}; db.settings={}; db.repairs=[]; db.conflicts=[];');
    s.one={id:'r1',cloudId:5,companyId:'w',updatedAt:'2026-12-01T10:00:00Z',status:'working',parts:[C],jobs:[],photos:[{kind:'before',url:'u1',name:'x.jpg'}]};
    set('upsertRow("repairs", one)');
    const local=()=>set('db.repairs[0]');
    // This device adds A and a photo, the other one added B and another photo.
    local().parts=[C,A]; local().photos.push({kind:'after',url:'u2',name:'y.jpg'}); local().updatedAt='2026-12-01T11:00:00Z';
    s.two={id:'r_cloud_5',cloudId:5,companyId:'w',updatedAt:'2026-12-01T12:00:00Z',status:'ready',parts:[C,B],jobs:[],photos:[{kind:'before',url:'u1'},{kind:'after',url:'u3'}]};
    const won=set('upsertRow("repairs", two)');
    const keys=local().parts.map(p=>p.sku).join(), photos=local().photos.map(p=>p.url).join();
    assert(keys==='C,B,A' && photos==='u1,u3,u2' && local().photos[0].name==='x.jpg' && local().status==='ready' && won===local(), 'Q4: parts and photos of both devices stay, the merged order is sent back: '+keys+' '+photos);
    // The other device removed B, this one did not touch the list: B goes.
    set('rememberSyncBase("repairs", db.repairs[0], syncFingerprints(db.repairs[0],"repairs"))');
    s.three={...s.two,updatedAt:'2026-12-01T13:00:00Z',parts:[C,A],photos:local().photos.map(({kind,url})=>({kind,url}))};
    set('upsertRow("repairs", three)');
    assert(local().parts.map(p=>p.sku).join()==='C,A' && local().photos.length===3, 'Q4: a line removed on the other device stays removed');
    // A part booked from stock there and still unbooked here is one part, booked: never a second booking.
    const m=s.mergeSyncList('parts',[C,A],[C,{...A,consumed:true}],s.syncListKeys('parts',[C]));
    assert(JSON.stringify(m)===JSON.stringify([C,{...A,consumed:true}]), 'Q4: a booked part replaces its unbooked copy');
    assert(s.mergeSyncList('parts',[A],[C,A],s.syncListKeys('parts',[C,A])).map(p=>p.sku).join()==='C,A', 'Q4: a booked part is never dropped by a stale device');
    assert(s.mergeSyncList('jobs',[{t:1},{t:3}],[{t:1},{t:2}],undefined).length===3 && s.mergeSyncList('jobs',[],[],'').length===0, 'Q4: without a known common state nothing is dropped');
    // Sending: the order is read first, merged, and written only if nobody wrote in between.
    const cl=read('js/cloud.js');
    const net={row:{parts:JSON.stringify([C,B]),jobs:'[]',photos:'[]',maxi_diagnosen:[{codes:['P0171']}],updated_at:'t1'},writes:[]};
    const from=()=>{ const q={_w:null,_f:{},
      select(){ return q; }, update(row){ q._w=row; return q; }, eq(k,v){ q._f[k]=v; return q; },
      maybeSingle:async()=>({data:{...net.row},error:null}),
      then(ok){ if(!q._w) return ok({data:null,error:null});
        if(q._f.updated_at!==undefined && q._f.updated_at!==net.row.updated_at) return ok({data:[],error:null});
        Object.assign(net.row,q._w,{updated_at:'t'+(net.writes.length+2)}); net.writes.push(q._w); return ok({data:[{id:5}],error:null}); } };
      return q; };
    const d={ console, db:{settings:{},repairs:[]}, session:{company:{id:'w'}}, saved:0, errors:[], window:{supabaseClient:{from}} };
    d.save=()=>{ d.saved++; }; d.heldByImport=()=>false; d.resolveCloudId=async()=>1; d.upsertVehicleCloud=()=>{};
    d.markSyncError=(r,m)=>d.errors.push(m); d.markSyncOk=(r,t,sent)=>d.rememberSyncBase(t,r,sent);
    vm.createContext(d);
    vm.runInContext(['syncBaseKey','syncBase','syncFingerprint','syncMetadata','syncUntracked','syncFingerprints','syncLists','syncListKey','syncListKeys','mergeSyncList','rememberSyncBase','invoiceMergeMark'].map(k=>fn(read('js/core.js'),k)).join('\n')+'\n'+fn(cl,'captureSyncBase')+'\n'+fn(cl,'upsertRepairCloud'),d);
    const r={id:'r1',cloudId:5,companyId:'w',vehicleId:'v',status:'working',parts:[C],jobs:[],photos:[],maxiDiagnosen:[]};
    d.rememberSyncBase('repairs',r,d.syncFingerprints(r,'repairs'));
    r.parts=[C,A]; r.maxiDiagnosen=[{codes:['P0300']}];
    await d.upsertRepairCloud(r);
    const sentParts=JSON.parse(net.writes.at(-1).parts).map(p=>p.sku).join();
    assert(sentParts==='C,B,A' && r.parts.length===3 && net.writes.at(-1).maxi_diagnosen.length===2 && !d.errors.length && d.saved>0, 'Q4: a stale device sends its part in addition, not instead: '+sentParts);
    // Somebody writes between reading and writing: nothing is overwritten, the order is read again.
    r.parts=[...r.parts,{sku:'D',name:'Teil D',qty:1,price:1}];
    const E={sku:'E',name:'Teil E',qty:1,price:1}, before=net.writes.length;
    let first=true;
    const keepFrom=d.window.supabaseClient.from;
    d.window.supabaseClient.from=()=>{ const q=keepFrom(), single=q.maybeSingle; q.maybeSingle=async()=>{ const out=await single(); if(first){ first=false; net.row.parts=JSON.stringify([...JSON.parse(net.row.parts),E]); net.row.updated_at='other'; } return out; }; return q; };
    await d.upsertRepairCloud(r);
    const end=JSON.parse(net.row.parts).map(p=>p.sku).join();
    assert(net.writes.length===before+1 && end==='C,B,A,E,D' && !d.errors.length, 'Q4: a write in between is seen, both additions survive: '+end);
  }catch(e){ assert(false,'Q4: two devices on one repair order: '+e.message); }
  // 6-10, 14-23: what Maxi understands.
  {
    globalThis.window=globalThis; globalThis.WP=globalThis.WP||{};
    require(path.join(root,'js/maxi-diagnose.js'));
    const P={console}; P.window=P; vm.createContext(P); vm.runInContext(read('js/payments.js'),P);
    const keep=globalThis.WP.Payments; globalThis.WP.Payments=P.WP.Payments;
    const A=require(path.join(root,'js/maxi-actions.js')), T=require(path.join(root,'js/maxi-teile.js'));
    const rows={vehicles:[{id:'v1',plate:'B-XY 123'}],customers:[]};
    const got=(t,day='2026-12-23')=>{ const r=A.parse(t,rows,day)||{}; return [r.tool,r.args||{}]; };
    const is=(t,tool,args,day)=>{ const [name,a]=got(t,day); return name===tool && Object.entries(args).every(([k,v])=>a[k]===v); };
    const bad=[
      ['Erstelle Angebot B-XY 123 Teile 1.200,50 Arbeit 80','estimate_create',{vehicleId:'v1',parts:1200.5,labor:80}],
      ['Angebot erstellen für B-XY 123 Teile 100,50 Arbeit 1.200','estimate_create',{parts:100.5,labor:1200}],
      ['اعمل عرض سعر B-XY 123 قطع ١٠٠ أجرة ٥٠','estimate_create',{vehicleId:'v1',parts:100,labor:50}],
      ['Auftrag B-XY 123 nicht fertig','repair_status',{status:'unclear'}],
      ['أمر تصليح B-XY 123 مو جاهز','repair_status',{status:'unclear'}],
      ['Auftrag B-XY 123 ist fertig','repair_status',{status:'ready'}],
      ['Offene Rechnungen','invoice_unpaid',{}],
      ['شو الفواتير المو مدفوعة','invoice_unpaid',{}],
      ['Umsatz letztes Jahr','report',{period:'lastYear'}],
      ['تقرير السنة الماضية','report',{period:'lastYear'}],
      ['Bericht Monat','report',{period:'month'}],
      ['Termine gestern','appointment_list',{date:'2026-12-22'}],
      ['شو مواعيد مبارح','appointment_list',{date:'2026-12-22'}],
      ['Termine heute','appointment_list',{date:'2026-12-23'}],
      ['Termine am 02.01.','appointment_list',{date:'2027-01-02'},'2026-12-31'],
      ['Neuer Termin 02.01. 10:30 für B-XY 123: Öl','appointment_create',{date:'2027-01-02',time:'10:30'},'2026-12-31'],
      ['Termin für B-XY 123 am 31.02.2027 um 10 Uhr anlegen','appointment_create',{date:null,badDate:true}],
      ['احجز موعد B-XY 123 بكرا الساعة ٣','appointment_create',{date:'2026-12-24',time:'15:00'}],
      ['احجز موعد B-XY 123 بكرا الساعة 3 العصر','appointment_create',{date:'2026-12-24',time:'15:00'}],
      ['Neuer Termin 2026-12-28 03:00 für B-XY 123: x','appointment_create',{time:'03:00'}],
      ['Neuer Termin 2026-12-28 10:30 für B-XY 123: x','appointment_create',{time:'10:30'}],
      ['Kunde neu: Testmann','customer_create',{name:'Testmann'}],
      ['Neuer Kunde: Neumann, Tel. 0160 1112223','customer_create',{name:'Neumann'}],
    ].filter(([t,tool,args,day])=>!is(t,tool,args,day)).map(([t,,,day])=>t+' -> '+JSON.stringify(got(t,day)));
    assert(!bad.length, 'Q6-Q23: sentences of the review are understood: '+bad.join(' | '));
    const want=(t)=>(T.wish(t)?.words||[]).join('+');
    const parts=[['Ich brauche Bremsflüssigkeit für B-XY 123','bremsflüssigkeit'],['Ich brauche einen Bremslichtschalter für B-XY 123','bremslichtschalter'],['Ich brauche Ölfilter und Luftfilter für B-XY 123','ölfilter+luftfilter'],
      ['بدي زيت فرامل للسيارة B-XY 123','bremsflüssigkeit'],['بدي ديسك دبرياج للسيارة B-XY 123','kupplungsscheibe'],['بدي فلتر زيت وفلتر هوا للسيارة B-XY 123','ölfilter+luftfilter'],
      ['Ich brauche Bremsen vorne für B-XY 123','bremsscheibe+bremsbelagsatz'],['بدي ديسكات فرامل قدام','bremsscheibe'],['Ich brauche Innenraumluftfilter für B-XY 123','innenraumluftfilter'],['بدي فرامل','bremsscheibe+bremsbelagsatz'],
      ['Ich brauche Kupplung für B-XY 123','kupplungssatz'],['Ich brauche Radlagersatz vorne rechts und links für HSN 8252 TSN 472','radlagersatz']].filter(([t,w])=>want(t)!==w).map(([t])=>t+' -> '+want(t));
    assert(!parts.length, 'Q14-Q16: the named part and both parts of a sentence: '+parts.join(' | '));
    // Owner 25.12.2026: four cars for one number of the paper, but the workshop's car is known exactly.
    const vans=[['1','SPRINTER 3,5-t Kasten (B906)','314 CDI (906.631, 906.633, 906.635, 906.637)'],['2','SPRINTER 3-t Kasten (B910)','214 CDI (910.621, 910.623)'],['3','SPRINTER 3,5-t Kasten (B907, B910)','314 CDI (910.631, 910.633)'],['4','SPRINTER 3,5-t Kasten (B907, B910)','314 CDI RWD (907.631, 907.633, 907.635, 907.637)']].map(([vehicleId,model,engine])=>({vehicleId,make:'MERCEDES-BENZ',model,engine,kw:105}));
    const same=(v)=>T.sameCar(v,vans)?.vehicleId, picked=(t)=>T.pickCar(t,vans)?.vehicleId;
    assert(same({vin:'WDB9066331P000000'})==='1' && same({vin:'WDB9106331P000000'})==='3' && same({model:'Sprinter 3,5t Kasten (B906) 314 CDI (906.631, 906.633, 906.635, 906.637)'})==='1', 'the identification number or the saved catalogue name decides the car');
    assert(!same({}) && !same({model:'Sprinter'}) && !same({vin:'WVWZZZ1KZAW000000',model:'Sprinter 314 CDI'}) && !same({vin:'WDB9999991P000000'}), 'no guess when the car is not known exactly');
    assert(picked('Für HH XA 425 die Variante SPRINTER 3,5-t Kasten B906 314 CDI 906.633 105 kW auswählen')==='1' && picked('اختار 906')==='1' && picked('nimm den 214 CDI')==='2', 'a car of the list can be chosen by words');
    assert(!picked('Sprinter') && !picked('Ich brauche Ölfilter für HH XA 425') && !picked('B907'), 'words that fit several cars choose none');
    const own=[{id:'v1',plate:'HH XA425'}];
    assert(T.forCar('Beim geöffneten Mercedes Sprinter der Firma Beispiel, HH XA 425, die gespeicherten HSN und TSN prüfen und damit die Teiltool-Ölfiltersuche fortsetzen; nichts bestellen.',own) && T.forCar('Die aktuelle Ölfiltersuche für HH XA 425 fortsetzen und Bosch-Ölfilterangebote anzeigen',own), 'a part of a named car goes to the offers, however it is worded');
    assert(!T.forCar('Rechnung für HH XA 425 mit Ölfilter suchen',own) && !T.forCar('Fahrzeug HH XA 425 suchen und öffnen',own) && !T.forCar('Ölfilter suchen',own), 'everything else stays an order to the program');
    // The shop button opens on the exact car, else on the list as before.
    {
      const app=read('js/app.js'), code=app.slice(app.indexOf('const TT_EXACT'),app.indexOf('function openPartsShop'));
      const go=async(v,answer,standalone)=>{
        const went=[], tab={location:{replace:(u)=>went.push(u)}};
        const box={console,URLSearchParams,AbortController,setTimeout,clearTimeout,encodeURIComponent,WP:{MaxiParts:T},teiltoolOpenUrl:(x)=>x.catalogVehicleId?'exact:'+x.catalogVehicleId+':'+x.model:'plain?hsn=1&tsn=2',fetch:answer};
        box.window={navigator:{standalone},open:(u)=>{ if(u) went.push('direct:'+u); return u?null:tab; }};
        vm.createContext(box); vm.runInContext(code+';this.f=openTeiltool;',box); box.f(v,'');
        await new Promise((r)=>setTimeout(r,20));
        return went.join();
      };
      const list=async()=>({ok:true,json:async()=>({vehicles:vans})}), car={hsn:'1313',tsn:'GMQ',vin:'WDB9066331P000000',model:'Sprinter'};
      assert(/^exact:1:SPRINTER 3,5-t Kasten \(B906\) 314 CDI/.test(await go(car,list)), 'the shop opens on the exact car');
      assert(await go({...car,vin:''},list)==='plain?hsn=1&tsn=2' && await go(car,async()=>{ throw Error('offline'); })==='plain?hsn=1&tsn=2' && await go(car,list,true)==='direct:plain?hsn=1&tsn=2', 'not sure, offline or the installed iPhone app: the list as before');
    }
    // A photo becomes a scan (js/scan-clean.js): the sheet is found, a bright table is not mistaken for one, shadows go.
    {
      const S=require(path.join(root,'js/scan-clean.js')), w=120, h=90, pic=(fn)=>Uint8Array.from({length:w*h},(_,i)=>fn(i%w,(i-i%w)/w));
      const inQuad=(x,y)=>x>=30+y*0.1 && x<=95-y*0.05 && y>=15+x*0.05 && y<=70;
      const q=S.corners(pic((x,y)=>inQuad(x,y)?200-x*0.4:60+(x+y)%9),w,h);
      assert(q && Math.abs(q[0][0]-32)<4 && Math.abs(q[0][1]-17)<4 && Math.abs(q[2][0]-92)<5 && Math.abs(q[2][1]-70)<3, 'the sheet on a dark table is found: '+JSON.stringify(q));
      assert(S.corners(pic(()=>210),w,h)===null && S.corners(pic((x)=>x<70?210:50),w,h)===null, 'a sheet that fills the photo or a bright half is not cut');
      const px=new Uint8ClampedArray(w*h*4); for(let i=0;i<w*h;i++){ const x=i%w, ink=(x%10===5), v=ink?40:230-x; px.set([v,v,v,255],i*4); }
      S.whiten(px,w,h);
      const at=(x)=>px[(45*w+x)*4];
      assert(at(2)===255 && at(98)>=235 && at(105)<120 && at(5)<60, 'shadows go, the paper turns white, the print stays dark: '+[at(2),at(98),at(105),at(5)]);
      const flat=S.warp(Uint8ClampedArray.from({length:w*h*4},(_,i)=>i%4===3?255:(i>>2)%w),w,h,[[20,10],[100,10],[100,80],[20,80]],80,70);
      assert(flat && flat[0]===20 && flat[(79)*4]>=98 && flat.length===80*70*4, 'the sheet is cut out as a rectangle');
    }
    // Lines of an invoice in words.
    const bill=T.bill('Rechnung für HH XA 425: Bosch Ölfilter; 2x Bremsscheibe ATE 24.0125; Dichtring à 1,50 €; Arbeit Ölwechsel 45,50');
    assert(JSON.stringify(bill.lines.map(l=>[l.text,l.qty,l.price,l.labor]))==='[["Bosch Ölfilter",0,null,false],["Bremsscheibe ATE 24.0125",2,null,false],["Dichtring",0,1.5,false],["Arbeit Ölwechsel",0,45.5,true]]' && bill.car==='HH XA 425', 'the lines of an invoice: '+JSON.stringify(bill));
    assert(T.bill('Rechnung erstellen für HH XA 425').lines.length===0 && !T.bill('Offene Rechnungen') && !T.bill('Rechnung bezahlt für HH XA 425: ja'), 'only a new invoice is one');
    const oil=T.bill('Rechnung für HH XA 425: 9 Liter Motoröl 5W-30, 15 Euro je Liter; Arbeit 30 Minuten, Stundensatz 100 Euro').lines;
    assert(oil.length===2 && oil[0].text==='Motoröl 5W-30 (Liter)' && oil[0].qty===9 && oil[0].price===15 && oil[1].qty===0.5 && oil[1].price===100 && oil[1].labor, 'quantity and price of one are no part of the description: '+JSON.stringify(oil));
    const cars=[{plate:'HH XA425'},{plate:'HH VL 108'},{plate:'HH-AB 123'}];
    assert(T.similar('Ich brauche Ölfilter für HH XR 425',cars)[0]?.plate==='HH XA425' && T.similar('Fahrzeug HH VL 180',cars)[0]?.plate==='HH VL 108' && !T.similar('Fahrzeug HH XA 425',cars).length && !T.similar('Fahrzeug B XY 999',cars).length, 'a misheard plate names the similar car, an exact or a far one names none');
    assert(T.billEdit('خلي الربح 25').value===25 && T.billEdit('Marge: 25').do==='margin' && T.billEdit('Marge dauerhaft: 30').do==='marginAll' && !T.billEdit('تقرير الربح') && !T.billEdit('Gewinn Monat') && !T.billEdit('الربح 2026'), 'the margin by words, a report is no margin');
    assert(T.billEdit('Rechnung Positionen löschen: 3, 4 und 5').which.join()==='3,4,5' && T.billEdit('Rechnung Position 3: Menge 9, Preis 15,50').price===15.5 && !T.billEdit('Rechnung für HH XA 425: x') && !T.billEdit('Rechnung löschen'), 'lines of the open invoice are changed and removed by number');
    const of=(brand,no,name,net)=>({item:{brand,no,name,net,side:''}}), offers=[of('PURRO','PO1','Ölfilter',2.93),of('BOSCH','F 026','Ölfilter',6.29),of('MAXGEAR','27','Deckel, Ölfiltergehäuse',1),of('FEBI BILSTEIN','34870','Luftfilter',8.39)];
    const line=(t)=>T.lineOffer(t,offers)?.item.no;
    assert(line('Bosch Ölfilter')==='F 026' && line('Ölfilter')==='PO1' && line('Febi Luftfilter')==='34870' && line('34870')==='34870' && !line('Mann Ölfilter') && !line('Bosch Luftfilter'), 'the offer of the named brand, never another brand in its place');
    // Answers on the workshop's rows.
    const store=(data)=>({rows:(n)=>data[n]||[]});
    const ctx=(data,today='2027-01-15')=>({lang:'de',can:()=>true,canEdit:true,today,store:store(data),mechanic:'M',issued:()=>data.invoices||[]});
    const flat=(s)=>String(s||'').replace(/\n/g,' / ');
    const unpaid=flat(A.plan({tool:'invoice_unpaid',args:{}},ctx({invoices:[{number:'R1',date:'2026-12-01',total:119,payment:'transfer',payments:[{id:'p',amount:50}]}]})).text);
    assert(/69,00 €/.test(unpaid) && !/119,00/.test(unpaid), 'Q8: 119 with 50 paid is 69 open: '+unpaid);
    const data={invoices:[{number:'R1',date:'2026-12-31T23:30:00.000Z',net:100,total:119,parts:60,labor:40},{number:'R0',date:'2026-12-31T22:30:00.000Z',net:1000,total:1190}],
      expenses:[{date:'2027-01-05',amount:10,net_amount:10},{date:'2027-01-06',amount:500,net_amount:500,cashPending:{}},{date:'2027-01-07',amount:300,net_amount:300,original:{void:true}}],
      purchases:[{date:'2027-01-08',subtotal:20,total_amount:23.8},{date:'2027-01-09',subtotal:700,total_amount:833,original:{void:true}},{date:'2027-01-10',subtotal:900,total_amount:1071,original:{review:true}}]};
    const report=A.plan({tool:'report',args:{period:'month'}},ctx(data)).text;
    assert(/01\/2027: 1 Rechnungen, Umsatz netto 100,00 €/.test(report) && /Ausgaben netto 10,00 €, Wareneinkauf netto 20,00 €\. Grobes Ergebnis 70,00 €/.test(report), 'Q9/Q10: the month in German time, without discarded purchases and unsigned cash expenses: '+report);
    assert(/Zeitraum 2026:/.test(A.plan({tool:'report',args:{period:'lastYear'}},ctx(data)).text), 'Q19: last year is last year');
    const v={vehicles:[{id:'v1',plate:'B-XY 123'}],repairs:[{id:'r',vehicleId:'v1',status:'working',date:'2027-01-01'}],inventory:[{name:'a',qty:1,minQty:0},{name:'b',qty:0,minQty:0},{name:'c',qty:3}]};
    const t1=A.plan(A.parse('Termin für B-XY 123 am 31.02.2027 um 10 Uhr anlegen',v,'2027-01-15'),ctx(v));
    const t2=A.plan(A.parse('Auftrag B-XY 123 nicht fertig',v,'2027-01-15'),ctx(v));
    const low=flat(A.plan({tool:'stock_low',args:{}},ctx(v)).text);
    assert(t1.type==='ask' && /gibt es nicht/.test(t1.text) && t2.type==='ask' && /Welcher Status/.test(t2.text), 'Q7/Q17: 31.02. and "nicht fertig" are asked back, nothing is prepared');
    assert(/• b/.test(low) && /• c/.test(low) && !/• a/.test(low), 'Q13: Maxi warns at 0 of 0, not at 1 of 0: '+low);
    globalThis.WP.Payments=keep;
  }
  // 24, 25: words on the screen.
  {
    const rp=read('js/repairs.js'), app=read('js/app.js');
    assert(/'إعادة تسجيل المخزون':'Lagerbuchung wiederholen'/.test(rp) && (rp.match(/لم يتأكد تسجيل المخزون/g)||[]).length===2 && !/toast\('Lagerbuchung/.test(rp), 'Q24: stock booking messages in Arabic');
    assert(/table\(\[t\('skuCol'\),t\('colDesc'\)\|\|'Bezeichnung',[^\n]*?t\('qty'\),t\('minQty'\)/.test(app), 'Q25: the stock list names the part, not "Name / Firma"');
  }
};

// A12 (review 23.12.2026): scans have a monthly fair-use limit for every workshop, and the page says so.
{
  const fs = require('fs');
  const m = fs.readFileSync('supabase/migrations/0041_ocr_fair_use.sql', 'utf8');
  const c = fs.readFileSync('js/company-check.js', 'utf8');
  const ok = /n >= 300 then full_one := true/.test(m) && /return 'month_limit'/.test(m) && /Europe\/Berlin/.test(m) && /n >= 5 then return 'trial_limit'/.test(m)
    && /j\.error==='month_limit'/.test(c);
  if (!ok) { console.error('FAIL A12 scan limit'); process.exit(1); }
  for (const f of ['schein-ocr', 'vehicle-ocr', 'expense-ocr', 'purchase-ocr', 'autosiastik-scan']) {
    const s = fs.readFileSync('supabase/functions/' + f + '/index.ts', 'utf8') + fs.readFileSync('supabase/functions/_shared/ocr-gate.ts', 'utf8');
    if (!/verdict === "denied" \? 401 : 403/.test(s)) { console.error('FAIL A12 ' + f + ' passes the verdict on'); process.exit(1); }
  }
  console.log('OK   A12 scans: 300 pictures per month and workshop, message on the page');
}

// Review A2 (24.12.2026): B32 quick estimate gets a number, B01 documents are sent with their version.
{
  const fs = require('fs');
  const a = fs.readFileSync('js/maxi-actions.js', 'utf8'), w = fs.readFileSync('js/werkstatt-ai.js', 'utf8'), d = fs.readFileSync('js/doc-sync.js', 'utf8');
  const ok = /number: ctx\.estimateNumber\?\.\(\) \|\| ''/.test(a) && /estimateNumber: \(\) => test \? '' : call\('nextEstimateNumber'\)/.test(w)
    && /rpc\('workshop_docs_put'/.test(d) && !/\.upsert\(/.test(d) && /rev: b\?\.r \|\| 0/.test(d);
  if (!ok) { console.error('FAIL A2 B32/B01 static'); process.exit(1); }
  console.log('OK   A2: quick estimate numbered, documents sent with their version');
}

// Review A2 (24.12.2026), page side: B09 B23 B24 B25 B27 B30 B31.
{
  const fs = require('fs'), vm = require('vm');
  const bad = (m) => { console.error('FAIL A2 ' + m); process.exit(1); };
  const box = { console }; box.window = box; box.globalThis = box; vm.createContext(box);
  vm.runInContext(fs.readFileSync('js/maxi-plans.js', 'utf8'), box);
  const usage = box.WP.MaxiPlans.usage;
  const live = usage({ plan: 'live', from: '2026-12-31T23:00:00Z', to: '2027-01-31T23:00:00Z', open: true, requests: 12, request_limit: 600, seconds: 18000, second_limit: 18000, full: false });
  if (!(live.level === 'ok' && live.liveFull === true && live.meters.live.level === 'full')) bad('B24: used-up minutes do not close the package: ' + JSON.stringify(live));
  if (!(live.from === '2027-01-01' && live.to === '2027-01-31')) bad('B25: package days as in Germany: ' + live.from + ' ' + live.to);
  if (usage({ plan: 'text', from: '2026-12-01', to: '2027-01-01', open: true, requests: 300, request_limit: 300, seconds: 0, second_limit: 0 }).level !== 'full') bad('B24: used-up requests still close');
  const w = fs.readFileSync('js/werkstatt-ai.js', 'utf8'), t = fs.readFileSync('js/maxi-teile.js', 'utf8'), l = fs.readFileSync('js/lookup.js', 'utf8'), f = fs.readFileSync('js/workshop-features.js', 'utf8'), v = fs.readFileSync('js/maxi-live.js', 'utf8');
  if (!/if \(muted && recorder\) \{\s*dropRecording = true;\s*recorder\.stop\(\);/.test(w) || !/if \(dropRecording\) \{\s*dropRecording = false;\s*chunks\.length = 0;\s*return;/.test(w)) bad('B09: mute throws a running dictation away');
  const sumSrc = /const sum = \(item\) => \(\{[^]*?\}\);/.exec(t)?.[0];
  const sum = sumSrc && vm.runInNewContext(sumSrc + ' sum', {});
  const two = sum && sum({ net: 10, gross: 11.9, qty: 2, deposit: 5 });
  if (!two || two.gross !== 23.8 || two.withDeposit !== 33.8 || !/T\('withDeposit'\) \+ ': ' \+ money\(total\.withDeposit\)/.test(w)) bad('B23: 2 x 11,90 with 5,00 deposit each is 33,80 on the card');
  if (!/timeZone:'Europe\/Berlin'/.test(l) || !/timeZone: 'Europe\/Berlin'/.test(fs.readFileSync('js/maxi-control.js', 'utf8'))) bad('B25: today is the day in Germany');
  if (!/state\.maxi===true && \(session\.user\.role==='manager' \|\| state\.staff===true\)/.test(f) || /r==='manager' && WP\.Features\?\.maxiOpen/.test(l.split("section==='ttKatalog'")[0])) bad('B27: staff only when the package includes them, then the page opens too');
  if (!/>= limit - 10 \? 'callTime' : 'callLost'/.test(v)) bad('B31: a lost connection is not called ten minutes');
  const T = (() => { const b = { }; b.window = b; b.WP = {}; vm.createContext(b); vm.runInContext(fs.readFileSync('js/maxi-text.js', 'utf8'), b); return b.WP.MaxiText; })();
  for (const lang of Object.keys(T)) if (/nichts wird gespeichert|nothing is saved|ما بينحفظ شي/.test(T[lang].practiceOn) || !T[lang].withDeposit) bad('B30/B23 text ' + lang);
  console.log('OK   A2 page: mute and dictation, deposit total, minutes, German days, staff gate, call end reason, practice text');
}

// Review A2/A3: B06 the open workshop pays for a read picture, B19 the same picture five times at most, C02 hangup is retried.
{
  const fs = require('fs'), vm = require('vm');
  const bad = (m) => { console.error('FAIL A3 ' + m); process.exit(1); };
  const g = fs.readFileSync('supabase/functions/_shared/ocr-gate.ts', 'utf8'), m = fs.readFileSync('supabase/migrations/0047_ocr_workshop.sql', 'utf8'), v = fs.readFileSync('supabase/functions/maxi-voice/voice.mjs', 'utf8');
  if (!/p_company: typeof body\?\.companyId === "string"/.test(g) || !/one is null or m\.company_id = one/.test(m) || !/reads < 5/.test(m) || !/return 'repeat_limit'/.test(m)) bad('B06/B19 server');
  if (!/i < 3 && !await hangup\(deps, name\)/.test(v)) bad('C02 hangup retry');
  // The page adds the open workshop to every scan request and leaves other requests alone.
  const sent = [], box = { console, session: { company: { id: 'ws1' } }, toast() {}, tx: (a) => a };
  box.window = box; box.fetch = (u, init) => (sent.push([u, init]), Promise.resolve({ status: 200 }));
  vm.createContext(box);
  const src = fs.readFileSync('js/company-check.js', 'utf8'), a = src.indexOf("if(window.__wpOcrWrap"), b = src.indexOf('})();', a);
  vm.runInContext('(function(){' + src.slice(a, b) + '})();', box);
  box.fetch('https://x.supabase.co/functions/v1/schein-ocr', { method: 'POST', body: JSON.stringify({ image: 'i' }) });
  box.fetch('https://x.supabase.co/functions/v1/other', { method: 'POST', body: JSON.stringify({ image: 'i' }) });
  if (JSON.parse(sent[0][1].body).companyId !== 'ws1' || JSON.parse(sent[0][1].body).image !== 'i' || 'companyId' in JSON.parse(sent[1][1].body) || !/repeat_limit/.test(src)) bad('B06 page: ' + JSON.stringify(sent));
  console.log('OK   A3: scans counted for the open workshop, repeated reads bounded, hangup retried');
}

// Review A4 (24.12.2026): D01 an estimate changed elsewhere while open here is merged at the save, D02 sums follow the
// lines, D06 no dictation while muted.
{
  const fs = require('fs'), vm = require('vm');
  const bad = (m) => { console.error('FAIL A4 ' + m); process.exit(1); };
  const e = fs.readFileSync('js/invoice-edit.js', 'utf8'), w = fs.readFileSync('js/werkstatt-ai.js', 'utf8');
  if (!/window\.__estOpen=\{id:x\.id, doc:JSON\.parse\(JSON\.stringify\(x\)\)\}/.test(e) || !/WP\.DocSync\.merge\(opened, doc, now,/.test(e) || !/final=estimateRecalc\(three\.out\)/.test(e) || !/copyOf:doc\.number\|\|doc\.id/.test(e)) bad('D01: the editor compares with what it opened');
  if (!/if \(muted\) \{\s*note\(T\('mutedNow'\)\);\s*return;\s*\}\s*waiting = true;/.test(w)) bad('D06: muted blocks dictation');
  // The merge the editor uses, with the real sum function: quantity from the other device, discount from this one.
  const box = { console }; box.window = box; box.globalThis = box; box.db = { settings: {} }; vm.createContext(box);
  vm.runInContext(fs.readFileSync('js/invoice-print.js', 'utf8').split('\n').filter((l) => !/^\s*window\./.test(l)).join('\n'), box);
  vm.runInContext(fs.readFileSync('js/doc-sync.js', 'utf8'), box);
  const recalc = /function estimateRecalc\(x\)\{[^]*?\n\}/.exec(e)[0];
  vm.runInContext(recalc, box);
  const opened = { id: 'e', number: 'KV-1', lines: [{ sku: 'A', name: 'A', qty: 1, price: 50, tax: 19 }], discount: 0, net: 50, total: 59.5 };
  const now = { ...opened, lines: [{ sku: 'A', name: 'A', qty: 3, price: 50, tax: 19 }], net: 150, total: 178.5 };
  const doc = { ...opened, discount: 10, net: 40, total: 47.6 };
  const out = vm.runInContext('(o,d,n)=>{ const t=WP.DocSync.merge(o,d,n,WP.DocSync.SUMS.concat(["calc"])); return {clash:t.clash, doc:estimateRecalc(t.out)}; }', box)(opened, doc, now);
  if (out.clash.length || out.doc.lines[0].qty !== 3 || out.doc.discount !== 10 || out.doc.total !== 166.6) bad('D01/D02: 3 x 50 less 10 is 166,60: ' + JSON.stringify(out));
  console.log('OK   A4: estimate merged at the save with sums from its lines, muted blocks dictation');
}

// Owner 24.12.2026: Maxi reads the open page like the user. Never passwords or keys, never the pages kept to the user.
{
  const fs = require('fs');
  const c = fs.readFileSync('js/maxi-control.js', 'utf8'), a = fs.readFileSync('supabase/functions/maxi-voice/act.mjs', 'utf8'), p = fs.readFileSync('privacy.html', 'utf8');
  const ok = /CLOSED = new Set\(\['studio', 'integrations', 'workshops', 'shopAdmin', 'supplierOrders', 'werkstattai'\]\), LOOK = new Set\(\)/.test(c) && /const SECRET = \/api\|token\|passwor\|kennwort\|zugang\|schlüssel/.test(c) && /wiederherstell\|restore\|konto löschen\|werkstatt löschen/.test(c)
    && /querySelectorAll\('\.wai, \.maxi-dock, script, style, input, select, textarea, \[type=password\], \.pw-wrap, \[hidden\]'\)/.test(c)
    && /const secret = \/key\|schl\[üu\]ssel\|token\|passwor\|secret\|kennwort/.test(c) && /\^\(\?:hidden\|file\|password\)\$/.test(c)
    && /under "Inhalt der Seite" everything the user reads/.test(a) && /Passwörter und Schlüssel werden nie gesendet/.test(p) && !/lässt das Programm weg/.test(p);
  if (!ok) { console.error('FAIL Maxi reads the page: guards or privacy text'); process.exit(1); }
  console.log('OK   Maxi reads and operates every page a workshop reaches; passwords, keys, connections and platform tools stay out; privacy text says so');
}
