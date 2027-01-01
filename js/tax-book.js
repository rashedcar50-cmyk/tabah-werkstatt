// Page "Steuerbuchhaltung": everything the tax advisor needs for a period, in one place.
// Outgoing invoices, incoming invoices (purchases), expenses and the cash book are listed with net,
// VAT and gross, checked for gaps, and packed into one file (ZIP) to send to the tax advisor.
// The figures are a preparation for the advisor ("vorbereitende Buchhaltung"), not a tax return.
// The pure part (periods, rows, sums, checks, CSV, ZIP) has no DOM and no globals; it is tested.
(function(W){
  var WP = W.WP = W.WP || {};
  function r2(n){ return Math.round((Number(n)||0)*100+Number.EPSILON)/100; }
  function pad(n){ return String(n).padStart(2,'0'); }

  // ---- Periods: '2026-12' (month), '2026-Q4' (quarter), '2026' (year) ----
  function period(key){
    key=String(key||''); var m;
    if((m=key.match(/^(\d{4})-(\d{2})$/))){ var y=+m[1], mo=+m[2]; var last=new Date(Date.UTC(y,mo,0)).getUTCDate();
      return {key:key, kind:'month', from:m[1]+'-'+m[2]+'-01', to:m[1]+'-'+m[2]+'-'+pad(last), label:pad(mo)+'/'+y}; }
    if((m=key.match(/^(\d{4})-Q([1-4])$/))){ var q=+m[2], a=(q-1)*3+1, b=a+2; var l2=new Date(Date.UTC(+m[1],b,0)).getUTCDate();
      return {key:key, kind:'quarter', from:m[1]+'-'+pad(a)+'-01', to:m[1]+'-'+pad(b)+'-'+pad(l2), label:q+'. Quartal '+m[1]}; }
    if((m=key.match(/^(\d{4})$/))) return {key:key, kind:'year', from:key+'-01-01', to:key+'-12-31', label:'Jahr '+key};
    return null;
  }
  const berlin=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function localStamp(value){
    // SQL dates and older offset-free local times are already calendar values.
    if(/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(value)) return value;
    const instant=new Date(value||'');
    return Number.isFinite(+instant)?berlin.format(instant):'';
  }
  function businessDay(value){ return localStamp(value).slice(0,10); }
  function inPeriod(date, p){ var d=businessDay(date); return !!p && d>=p.from && d<=p.to; }
  function recentPeriods(todayIso){
    var y=+todayIso.slice(0,4), mo=+todayIso.slice(5,7), out={month:[],quarter:[],year:[]};
    for(var i=0;i<18;i++){ var d=new Date(Date.UTC(y,mo-1-i,1)); out.month.push(d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)); }
    var q=Math.ceil(mo/3), qy=y; for(var j=0;j<8;j++){ out.quarter.push(qy+'-Q'+q); q--; if(q<1){ q=4; qy--; } }
    for(var k=0;k<5;k++) out.year.push(String(y-k));
    return out;
  }

  // ---- Rows ----
  // totalsOf(lines, discount, defaultRate) -> {net, vat, taxRows, total}: the invoice calculation of the app.
  function salesRows(invoices, p, totalsOf, customerName){
    // Drafts and discarded drafts are not issued; an invoice counts in the period of its Leistungsdatum.
    return (invoices||[]).filter(function(x){ return x.lifecycle!=='draft' && x.lifecycle!=='void' && inPeriod(x.serviceDate||x.date, p); }).map(function(x){
      var net, vat19=0, vat7=0, vat, total, net19=0, net7=0, net0=0;
      if(x.lines && x.lines.length && typeof totalsOf==='function'){
        // The rule the invoice was issued with (calc 2: 42,50 at 19 % = 8,08). Without it the book showed 50,57 for an
        // invoice of 50,58 and called it paid one cent early (review 23.12.2026).
        var c=totalsOf(x.lines,x.discount,x.tax,Number(x.calc)>=2 || x.lifecycle==='draft' || !x.number);
        net=c.net; vat=c.vat; total=c.total;
        c.taxRows.forEach(function(t){
          if(t.rate===19){ net19=t.basis; vat19=t.tax; }
          if(t.rate===7){ net7=t.basis; vat7=t.tax; }
          if(t.rate===0) net0=t.basis;
        });
      } else {
        total=Number(x.total||0); var rate=Number(x.tax==null?19:x.tax);
        net=r2(total/(1+rate/100)); vat=r2(total-net); if(rate===19){ vat19=vat; net19=net; } else if(rate===7){ vat7=vat; net7=net; } else if(rate===0) net0=net;
      }
      return {id:x.id, date:businessDay(x.date), service:businessDay(x.serviceDate||x.date), number:x.number||'', type:x.type||'', customer:customerName?customerName(x):'',
        net:r2(net), net0:net0, vat0:0, net19:r2(net19), net7:r2(net7), vat19:r2(vat19), vat7:r2(vat7), vat:r2(vat), total:r2(total), payment:x.payment||'', paid:WP.Payments?WP.Payments.balance(x,total).paid:!!x.paid||['cash','card'].indexOf(x.payment)>=0,
        storno:x.status==='storno'||!!x.stornoOf, stornoOf:x.stornoOfNumber||''};
    }).sort(function(a,b){ return (a.date+a.number).localeCompare(b.date+b.number); });
  }
  function purchaseRows(purchases, p){
    return (purchases||[]).filter(function(x){ return !x.original?.review && !x.original?.void && inPeriod(x.date, p); }).map(function(x){
      var total=Number(x.total_amount || (Number(x.qty||0)*Number(x.price||0)) || 0), vat=Number(x.tax_amount||0);
      var net=vat?r2(total-vat):Number(x.subtotal||total);
      return {id:x.id, date:businessDay(x.date), supplier:x.supplier||'', number:x.invoice_number||'', net:r2(net), vat:r2(vat), total:r2(total),
        vatKnown:vat!==0||x.taxRate===0, status:x.payment_status||'', receipt:x.receipt_url||x.original?.ref||''};
    }).sort(function(a,b){ return (a.date+a.number).localeCompare(b.date+b.number); });
  }
  function expenseRows(expenses, p){
    return (expenses||[]).filter(function(x){ return !x.cashPending && !x.original?.review && !x.original?.void && inPeriod(x.date, p); }).map(function(x){
      var total=Number(x.total_amount||x.amount||0), vat=Number(x.tax_amount||0), net=x.net_amount!==undefined&&x.net_amount!==''?Number(x.net_amount):r2(total-vat);
      return {id:x.id, date:businessDay(x.date), supplier:x.supplier_name||'', number:x.receipt_number||'', text:x.note||'', category:x.category||'',
        net:r2(net), vat:r2(vat), total:r2(total), vatKnown:vat>0||x.taxRate===0, payment:x.payment_method||'', receipt:x.receipt_url||x.original?.ref||''};
    }).sort(function(a,b){ return a.date.localeCompare(b.date); });
  }
  function cashRows(book, p){
    return ((book&&book.entries)||[]).filter(function(e){ return inPeriod(e.business_date||e.businessDate||e.at, p); }).map(function(e){
      return {seq:e.registerId?e.registerId+" / "+e.seq:e.seq, date:businessDay(e.business_date||e.businessDate||e.at), time:localStamp(e.at).slice(11,16), type:e.type, amount:r2(e.amount), invoice:e.invoiceNumber||'', text:e.note||'', reverses:e.reverses||0};
    });
  }
  function sum(rows, k){ return r2((rows||[]).reduce(function(a,x){ return a+Number(x[k]||0); },0)); }
  function summary(sales, purchases, expenses, cash){
    var s={ salesNet19:sum(sales,'net19'), salesNet7:sum(sales,'net7'), salesNet:sum(sales,'net'), salesVat19:sum(sales,'vat19'), salesVat7:sum(sales,'vat7'), salesVat:sum(sales,'vat'), salesTotal:sum(sales,'total'), salesCount:sales.length,
      purNet:sum(purchases,'net'), purVat:sum(purchases,'vat'), purTotal:sum(purchases,'total'), purCount:purchases.length,
      expNet:sum(expenses,'net'), expVat:sum(expenses,'vat'), expTotal:sum(expenses,'total'), expCount:expenses.length,
      cashIn:r2((cash||[]).filter(function(e){return e.amount>0;}).reduce(function(a,e){return a+e.amount;},0)),
      cashOut:r2((cash||[]).filter(function(e){return e.amount<0;}).reduce(function(a,e){return a+e.amount;},0)), cashCount:(cash||[]).length };
    s.inputVat=r2(s.purVat+s.expVat);
    s.vatDue=r2(s.salesVat-s.inputVat);            // preview only: output VAT minus input VAT
    s.result=r2(s.salesNet-s.purNet-s.expNet);     // rough surplus of the period, net
    return s;
  }

  // ---- Values for the Umsatzsteuer-Voranmeldung in ELSTER (form USt 1 A) ----
  // Kz 81 / 86: net sales at 19 % / 7 % in full euros (cents dropped); Kz 66: input VAT in euro and cent;
  // Kz 83: what ELSTER will calculate (tax on Kz 81 and 86 minus Kz 66). Invoices count in the period of
  // their date (Sollversteuerung, the normal case); with Istversteuerung the date of payment would count.
  function elster(s){
    var kz81=Math.trunc(s.salesNet19||0), kz86=Math.trunc(s.salesNet7||0), kz66=r2(s.inputVat||0);
    var ust=r2(kz81*0.19+kz86*0.07);
    var other=r2((s.salesNet||0)-(s.salesNet19||0)-(s.salesNet7||0));
    return {kz81:kz81, kz86:kz86, kz66:kz66, ust:ust, kz83:r2(ust-kz66), other:other};
  }
  // ---- Each workshop's own tax set-up (owner 03.12.2026: every workshop decides for itself) ----
  // legalForm: 'einzel' (Einzelunternehmen), 'person' (GbR/OHG/KG), 'kapital' (UG/GmbH), '' = not chosen.
  // vaPeriod: 'month' | 'quarter' | 'year' (how often the Voranmeldung is filed). method: 'soll' | 'ist'.
  var FORMS={einzel:'Einzelunternehmen', person:'Personengesellschaft (GbR, OHG, KG)', kapital:'Kapitalgesellschaft (UG, GmbH)'};
  function taxSetup(w){
    w=w||{};
    var f=FORMS[w.taxLegalForm]?w.taxLegalForm:'', v=['month','quarter','year'].indexOf(w.taxVaPeriod)>=0?w.taxVaPeriod:'month', m=w.taxMethod==='ist'?'ist':'soll';
    // Yearly profit statement: a company (UG/GmbH) always draws up annual accounts; others may use the EÜR
    // (unless they are obliged to keep double-entry books -- the workshop knows that, the program does not).
    return {legalForm:f, legalLabel:FORMS[f]||'', vaPeriod:v, method:m, yearly:f==='kapital'?'bilanz':(f?'euer':'')};
  }
  // ---- Checks: what is missing or would raise a question at the tax office ----
  // Returns [{level:'bad'|'warn'|'info', code, text}] (German; the page translates the fixed ones).
  function numberGaps(invoices){
    var groups={};
    (invoices||[]).forEach(function(x){ var m=String(x.number||'').match(/^(.*?)(\d+)$/); if(!m) return; (groups[m[1]]=groups[m[1]]||[]).push(+m[2]); });
    var gaps=[];
    Object.keys(groups).forEach(function(pre){ var a=groups[pre].sort(function(x,y){return x-y;});
      for(var i=1;i<a.length;i++) for(var n=a[i-1]+1;n<a[i]&&gaps.length<20;n++) gaps.push(pre+String(n).padStart(4,'0')); });
    return gaps;
  }
  function checks(d){
    var out=[], w=d.workshop||{};
    if(!String(w.taxId||'').trim() && !String(w.steuerNr||'').trim()) out.push({level:'bad', code:'taxno', text:'In den Einstellungen fehlt die Steuernummer oder USt-IdNr. (Pflichtangabe auf jeder Rechnung, § 14 UStG).'});
    if(!String(w.address||'').trim()) out.push({level:'bad', code:'addr', text:'In den Einstellungen fehlt die Anschrift der Werkstatt (Pflichtangabe auf jeder Rechnung).'});
    var gaps=numberGaps(d.allInvoices||[]);
    if(gaps.length) out.push({level:'bad', code:'gaps', text:'Lücke in den Rechnungsnummern: '+gaps.slice(0,8).join(', ')+(gaps.length>8?' …':'')+'. Rechnungsnummern müssen fortlaufend und einmalig sein.'});
    var dup={}, dups=[]; (d.allInvoices||[]).forEach(function(x){ var n=String(x.number||''); if(!n) return; if(dup[n]&&dups.indexOf(n)<0) dups.push(n); dup[n]=1; });
    if(dups.length) out.push({level:'bad', code:'dups', text:'Rechnungsnummer doppelt vergeben: '+dups.slice(0,8).join(', ')+'.'});
    var drafts=(d.allInvoices||[]).filter(function(x){ return x.lifecycle==='draft'; }).length;
    if(drafts) out.push({level:'warn', code:'drafts', text:drafts+' Rechnung(en) noch als Entwurf (nicht ausgestellt) – vor der Voranmeldung ausstellen oder verwerfen.'});
    var noNum=(d.sales||[]).filter(function(x){ return !x.number; }).length;
    if(noNum) out.push({level:'bad', code:'nonum', text:noNum+' Ausgangsrechnung(en) ohne Rechnungsnummer.'});
    var pNoNum=(d.purchases||[]).filter(function(x){ return !x.number; }).length;
    if(pNoNum) out.push({level:'warn', code:'pnonum', text:pNoNum+' Eingangsrechnung(en) ohne Rechnungsnummer des Lieferanten.'});
    var pNoDoc=(d.purchases||[]).filter(function(x){ return !x.receipt; }).length;
    if(pNoDoc) out.push({level:'warn', code:'pnodoc', text:pNoDoc+' Eingangsrechnung(en) ohne hinterlegten Beleg (Foto/Scan). Ohne Beleg kein Vorsteuerabzug.'});
    var pNoVat=(d.purchases||[]).filter(function(x){ return !x.vatKnown; }).length;
    if(pNoVat) out.push({level:'warn', code:'pnovat', text:pNoVat+' Eingangsrechnung(en) ohne erfasste Umsatzsteuer – die Vorsteuer ist dort mit 0 gerechnet.'});
    var eNoVat=(d.expenses||[]).filter(function(x){ return !x.vatKnown; }).length;
    if(eNoVat) out.push({level:'warn', code:'enovat', text:eNoVat+' Ausgabe(n) ohne erfasste Umsatzsteuer – die Vorsteuer ist dort mit 0 gerechnet.'});
    var eNoDoc=(d.expenses||[]).filter(function(x){ return !x.receipt; }).length;
    if(eNoDoc) out.push({level:'warn', code:'enodoc', text:eNoDoc+' Ausgabe(n) ohne hinterlegten Beleg (Foto/Scan).'});
    var eNoNum=(d.expenses||[]).filter(function(x){ return !x.number; }).length;
    if(eNoNum) out.push({level:'info', code:'enonum', text:eNoNum+' Ausgabe(n) ohne Belegnummer.'});
    if(!d.cashEnabled){
      var cashSales=(d.sales||[]).filter(function(x){ return x.payment==='cash'; }).length;
      out.push({level:cashSales?'bad':'info', code:'cash', text:'Das Kassenbuch ist nicht aktiv (keine zertifizierte TSE verbunden)'+(cashSales?': '+cashSales+' Rechnung(en) sind als Barzahlung markiert, aber nicht im Kassenbuch aufgezeichnet.':'. Bareinnahmen werden derzeit nicht aufgezeichnet.')});
    }
    var ts=taxSetup(w);
    if(!ts.legalForm) out.push({level:'warn', code:'form', text:'Rechtsform der Werkstatt ist nicht gewählt (oben auf dieser Seite).'});
    if(ts.method==='ist') out.push({level:'warn', code:'ist', text:'Istversteuerung gewählt: das Programm ordnet Rechnungen nach Rechnungsdatum, nicht nach Zahlungseingang. Unbezahlte Rechnungen vor der Voranmeldung abziehen.'});
    if(ts.yearly==='bilanz') out.push({level:'info', code:'bilanz', text:'UG/GmbH: Jahresabschluss (Bilanz und GuV) mit E-Bilanz und Offenlegung ist Pflicht; eine EÜR ist nicht zulässig. Diese Seite liefert nur die Vorbereitung.'});
    out.push({level:'info', code:'bank', text:'Kontoauszüge bitte unter «Wichtige Informationen» hinzufügen: dann liegen sie im Paket für den Steuerberater.'});
    out.push({level:'info', code:'keep', text:'Rechnungen und Buchungsbelege 8 Jahre aufbewahren (§ 147 AO, § 14b UStG).'});
    return out;
  }

  // ---- CSV (semicolon, German decimal comma, UTF-8 with BOM: opens directly in Excel and DATEV import) ----
  function de(n){ return (Math.round((Number(n)||0)*100)/100).toFixed(2).replace('.',','); }
  function csv(headers, rows){
    var q=function(v){ v=v==null?'':String(v); return /[";\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; };
    return '﻿'+[headers].concat(rows).map(function(r){ return r.map(q).join(';'); }).join('\r\n')+'\r\n';
  }
  function deDate(iso){ var m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m?m[3]+'.'+m[2]+'.'+m[1]:String(iso||''); }

  // ---- ZIP (stored, no compression): enough for text files, opens everywhere ----
  var CRC=null;
  function crc32(u8){ if(!CRC){ CRC=[]; for(var n=0;n<256;n++){ var c=n; for(var k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; CRC[n]=c>>>0; } }
    var crc=0xFFFFFFFF; for(var i=0;i<u8.length;i++) crc=CRC[(crc^u8[i])&0xFF]^(crc>>>8); return (crc^0xFFFFFFFF)>>>0; }
  function utf8(s){ return new TextEncoder().encode(String(s)); }
  function zip(files, when){
    if(files.length>=65535) throw Error('ZIP32: Zu viele Dateien. Kürzeren Zeitraum wählen.');
    var d=when||new Date(), time=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1), date=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
    var parts=[], central=[], offset=0;
    var u16=function(n){ return [n&255,(n>>>8)&255]; }, u32=function(n){ return [n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]; };
    files.forEach(function(f){
      var name=utf8(f.name), data=f.data instanceof Uint8Array?f.data:utf8(f.data), crc=crc32(data);
      var head=[].concat(u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(time),u16(date),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0));
      parts.push(new Uint8Array(head), name, data);
      central.push({name:name, crc:crc, size:data.length, offset:offset});
      offset+=head.length+name.length+data.length;
    });
    var cdStart=offset, cdSize=0;
    central.forEach(function(c){
      var h=[].concat(u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(time),u16(date),u32(c.crc),u32(c.size),u32(c.size),u16(c.name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(c.offset));
      parts.push(new Uint8Array(h), c.name); cdSize+=h.length+c.name.length;
    });
    if(cdStart+cdSize+22>=0xffffffff) throw Error('ZIP32: Paket zu groß. Kürzeren Zeitraum wählen.');
    parts.push(new Uint8Array([].concat(u32(0x06054b50),u16(0),u16(0),u16(central.length),u16(central.length),u32(cdSize),u32(cdStart),u16(0))));
    var total=parts.reduce(function(a,p){ return a+p.length; },0), out=new Uint8Array(total), pos=0;
    parts.forEach(function(p){ out.set(p,pos); pos+=p.length; });
    return out;
  }
  // File name of a receipt in the package: date_who_number.ext, unique within the package.
  function receiptName(r, type, used){
    var ext=/pdf/.test(type||'')?'pdf':/html/.test(type||'')?'html':/png/.test(type||'')?'png':/webp/.test(type||'')?'webp':'jpg';
    var base=[r.date, r.supplier||r.text, r.number].filter(Boolean).join('_'), n=safeName(base).slice(0,80), name=n+'.'+ext, i=2;
    while(used[name]){ name=n+'_'+(i++)+'.'+ext; } used[name]=1; return name;
  }
  function safeName(s){ return String(s||'').replace(/[^\w.\-]+/g,'_').replace(/^_+|_+$/g,'')||'Beleg'; }

  // The text files of the package (documents of the invoices are added by the page).
  function packageFiles(d){
    var s=d.summary, p=d.period, w=d.workshop||{}, typ={opening:'Anfangsbestand',sale:'Bareinnahme',deposit:'Einlage',refund:'Erstattung',withdrawal:'Entnahme/Ausgabe'};
    var lines=['Unterlagen für die Steuerberatung', 'Werkstatt: '+(w.name||w.brand||''), (w.address||''), 'Steuernummer: '+(w.steuerNr||'-')+'   USt-IdNr.: '+(w.taxId||'-'),
      'Rechtsform: '+(taxSetup(w).legalLabel||'nicht angegeben')+'   Voranmeldung: '+({month:'monatlich',quarter:'vierteljährlich',year:'jährlich'})[taxSetup(w).vaPeriod]+'   Versteuerung: '+(taxSetup(w).method==='ist'?'Ist':'Soll'),
      'Zeitraum: '+p.label+' ('+deDate(p.from)+' – '+deDate(p.to)+')', 'Erstellt: '+deDate(businessDay(d.createdAt))+' mit Tabah Werkstatt', '',
      'AUSGANGSRECHNUNGEN ('+s.salesCount+')', '  Netto:            '+de(s.salesNet)+' EUR', '  Umsatzsteuer 19 %: '+de(s.salesVat19)+' EUR', '  Umsatzsteuer 7 %:  '+de(s.salesVat7)+' EUR', '  Brutto:           '+de(s.salesTotal)+' EUR', '',
      'EINGANGSRECHNUNGEN / WARENEINKAUF ('+s.purCount+')', '  Netto:    '+de(s.purNet)+' EUR', '  Vorsteuer: '+de(s.purVat)+' EUR', '  Brutto:   '+de(s.purTotal)+' EUR', '',
      'AUSGABEN / SONSTIGES ('+s.expCount+')', '  Netto:    '+de(s.expNet)+' EUR', '  Vorsteuer: '+de(s.expVat)+' EUR', '  Brutto:   '+de(s.expTotal)+' EUR', '',
      'KASSENBUCH ('+s.cashCount+' Buchungen)', '  Einnahmen: '+de(s.cashIn)+' EUR', '  Ausgaben:  '+de(s.cashOut)+' EUR', '',
      'WERTE FÜR ELSTER – Umsatzsteuer-Voranmeldung (USt 1 A)', '  Kz 81 Umsätze 19 % (volle Euro): '+d.elster.kz81, '  Kz 86 Umsätze 7 % (volle Euro):  '+d.elster.kz86,
      '  Kz 66 Vorsteuer:                 '+de(d.elster.kz66), '  Kz 83 Vorauszahlung/Überschuss:  '+de(d.elster.kz83)+'  (berechnet ELSTER selbst – zum Abgleich)', '',
      'VORSCHAU (keine Steuererklärung)', '  Umsatzsteuer:            '+de(s.salesVat)+' EUR', '  abziehbare Vorsteuer:    '+de(s.inputVat)+' EUR', '  Zahllast / Erstattung:   '+de(s.vatDue)+' EUR', '  Überschuss netto (grob): '+de(s.result)+' EUR', '',
      'HINWEISE UND PRÜFUNG'].concat((d.checks||[]).map(function(c){ return '  ['+(c.level==='bad'?'FEHLT':c.level==='warn'?'PRÜFEN':'INFO')+'] '+c.text; }));
    return [
      {name:'00_Uebersicht.txt', data:'﻿'+lines.join('\r\n')+'\r\n'},
      {name:'01_Ausgangsrechnungen.csv', data:csv(['Rechnungsdatum','Leistungsdatum','Rechnungsnummer','Art','Kunde','Netto','USt 19 %','USt 7 %','USt gesamt','Brutto','Zahlungsart','Bezahlt','Storno','Storno zu'],
        d.sales.map(function(x){ return [deDate(x.date),deDate(x.service),x.number,x.type,x.customer,de(x.net),de(x.vat19),de(x.vat7),de(x.vat),de(x.total),x.payment,x.paid?'ja':'nein',x.storno?'ja':'',x.stornoOf]; }))},
      {name:'02_Eingangsrechnungen.csv', data:csv(['Datum','Lieferant','Rechnungsnummer','Netto','Vorsteuer','Brutto','USt erfasst','Status','Beleg'],
        d.purchases.map(function(x){ return [deDate(x.date),x.supplier,x.number,de(x.net),de(x.vat),de(x.total),x.vatKnown?'ja':'nein',x.status,x.receipt]; }))},
      {name:'03_Ausgaben.csv', data:csv(['Datum','Empfänger','Belegnummer','Text','Kategorie','Netto','Vorsteuer','Brutto','USt erfasst','Zahlungsart'],
        d.expenses.map(function(x){ return [deDate(x.date),x.supplier,x.number,x.text,x.category,de(x.net),de(x.vat),de(x.total),x.vatKnown?'ja':'nein',x.payment]; }))},
      {name:'04_Kassenbuch.csv', data:csv(['Nr.','Datum','Uhrzeit','Art','Betrag','Rechnung','Text','Storno von Nr.'],
        d.cash.map(function(x){ return [x.seq,deDate(x.date),x.time,typ[x.type]||x.type,de(x.amount),x.invoice,x.text,x.reverses||'']; }))}
    ];
  }

  WP.TaxBook={businessDay, period:period, inPeriod:inPeriod, recentPeriods:recentPeriods, salesRows:salesRows, purchaseRows:purchaseRows, expenseRows:expenseRows, cashRows:cashRows,
    summary:summary, receiptName:receiptName, elster:elster, taxSetup:taxSetup, FORMS:FORMS, numberGaps:numberGaps, checks:checks, csv:csv, de:de, deDate:deDate, zip:zip, crc32:crc32, packageFiles:packageFiles, safeName:safeName, r2:r2};
  if(typeof module!=='undefined' && module.exports) module.exports=WP.TaxBook;
  if(typeof document==='undefined') return;

  // ================= Page =================
  var T=WP.TaxBook, state={kind:'month', key:''};
  var AR={taxbook:'المحاسبة الضريبية',tbPeriod:'الفترة',tbMonth:'شهر',tbQuarter:'ربع سنة',tbYear:'سنة',tbSales:'فواتير المبيعات',tbPurch:'فواتير المشتريات',tbExp:'المصروفات والمتفرقات',
    tbCash:'حركة الصندوق',tbNet:'الصافي',tbVat:'ضريبة المبيعات',tbInVat:'ضريبة المشتريات (Vorsteuer)',tbGross:'الإجمالي',tbDue:'المستحق للمالية (تقديري)',tbResult:'الفائض الصافي (تقريبي)',
    tbCheck:'الفحص: ما ينقص أو يحتاج مراجعة',tbOk:'لا توجد نواقص في هذه الفترة.',tbPack:'ملف المحاسب (ZIP)',tbDownload:'تنزيل الملف',tbSend:'إرسال بالإيميل',tbAdvisor:'بريد المحاسب / Steuerberater',
    tbHint:'تحضير للمحاسب وليس إقراراً ضريبياً. الأرقام تُحسب تلقائياً من كل ما سُجّل في البرنامج.',tbNone:'لا شيء في هذه الفترة.',tbOpenExp:'افتح المصروفات',tbOpenPur:'افتح المشتريات',
    tbCount:'العدد',tbBuilding:'جارٍ تجهيز الملف …',tbPackHint:'المعاينة من الجهاز. يعتمد التصدير على الخادم عند توفر سجل الدفعات، ويشمل ملفات XML المحفوظة فقط. راجع MANIFEST/problems.txt. التصدير غير معتمد وفق DSFinV-K.',tbSetup:'البيانات الضريبية لهذه الورشة',tbForm:'الشكل القانوني',tbChoose:'اختر',tbEinzel:'مؤسسة فردية (Einzelunternehmen)',tbPerson:'شركة أشخاص (GbR, OHG, KG)',tbKapital:'شركة أموال (UG, GmbH)',
    tbVa:'الإقرار الضريبي الدوري',tbMonthly:'شهرياً',tbQuarterly:'كل ربع سنة',tbYearly:'سنوياً فقط',tbMethod:'طريقة احتساب الضريبة',tbSmall:'ضريبة القيمة المضافة',tbSmallNo:'نظام عادي (مع ضريبة)',tbSmallYes:'Kleinunternehmer (§ 19 UStG، بلا ضريبة)',tbSmallAskOn:'من الآن تُكتب كل الفواتير الجديدة بلا ضريبة مع الإشارة إلى § 19 UStG. اختر هذا فقط إذا أكّده مكتب الضرائب أو المحاسب. متابعة؟',tbSmallAskOff:'من الآن تُكتب الفواتير الجديدة مع الضريبة من جديد. متابعة؟',tbSoll:'Soll (حسب تاريخ الفاتورة)',tbIst:'Ist (حسب تاريخ الدفع)',
    tbSetupHint:'كل ورشة تختار بياناتها بنفسها، وتسري على كل أجهزتها.',tbEuer:'السنة: كشف الإيرادات والمصروفات (Anlage EÜR) – تقديري',tbEuerIn:'الإيرادات الصافية',tbEuerOut:'المصروفات الصافية (مشتريات + مصروفات)',tbEuerRes:'الفائض',
    tbEuerHint:'تقدير حسب تاريخ الفاتورة؛ الـ EÜR تحسب الدفعات الفعلية، والإهلاك غير محسوب هنا.',tbBilanz:'السنة: الميزانية الختامية (UG/GmbH)',tbBilanzHint:'شركات UG/GmbH ملزمة بميزانية وحساب أرباح وخسائر مع E-Bilanz ونشر؛ الـ EÜR غير مسموح بها. الأرقام هنا تحضير فقط.',tbElster:'قيم ELSTER – الإقرار الضريبي الشهري (Umsatzsteuer-Voranmeldung)',tbKz81:'المبيعات بنسبة 19 % (صافي، يورو كامل)',tbKz86:'المبيعات بنسبة 7 % (صافي، يورو كامل)',
    tbKz66:'ضريبة المشتريات القابلة للخصم (يورو وسنت)',tbKz83:'المبلغ المستحق (+) أو الفائض (−) – يحسبه ELSTER، للمقارنة فقط',tbCopy:'نسخ',tbCopied:'نُسخ',
    tbElsterHint:'الفواتير تُحسب في شهر تاريخها (Sollversteuerung). اكتب في ELSTER الخانات 81 و86 و66 فقط؛ الضريبة والخانة 83 يحسبها ELSTER.',tbIn:'وارد',tbOut:'صادر',tbMailNote:'الملف نُزّل على جهازك؛ أرفقه بالرسالة.',tbDate:'التاريخ',tbNo:'الرقم',tbWho:'الطرف',tbText:'البيان',tbBuilt:'الملف جاهز',tbPreview:'تقديري – يراجعه المحاسب'};
  var L=function(k,deTxt){ try{ var v=t(k); if(v&&v!==k) return v; if(((db.settings||{}).uiLang)==='ar'&&AR[k]) return AR[k]; }catch(e){} return deTxt; };
  function custName(x){ var s=x.snapshot&&x.snapshot.customer; if(s&&(s.companyName||s.name)) return s.companyName||s.name;
    var c=(db.customers||[]).find(function(c){ return c.id===x.customerId; }); if(!c&&typeof customerOfVehicle==='function') c=customerOfVehicle(x.vehicleId); return c?(c.companyName||c.name||''):''; }
  function collect(key){
    var p=T.period(key), cid=session.company.id;
    var book=(typeof cashBook==='function')?cashBook():null;
    const root=db.cashBooks?.[cid];
    if(root?.server) book={entries:[...root.entries,...Object.values(root.registers).flatMap(b=>b.entries)]};
    var prof=(typeof workshop==='function')?workshop():{};
    var wi=Object.assign({}, (typeof workshopInfo==='function')?workshopInfo():{}, {taxLegalForm:prof.taxLegalForm||'', taxVaPeriod:prof.taxVaPeriod||'', taxMethod:prof.taxMethod||''});
    var d={period:p, createdAt:new Date().toISOString(), workshop:wi,
      sales:T.salesRows(companyRows('invoices'), p, typeof computeInvoiceTotals==='function'?computeInvoiceTotals:null, custName),
      purchases:T.purchaseRows(companyRows('purchases'), p), expenses:T.expenseRows(companyRows('expenses'), p), cash:T.cashRows(book, p),
      allInvoices:companyRows('invoices'), cashEnabled:(typeof cashStatus==='function')?!!cashStatus().enabled:false, companyId:cid};
    d.documents={purchases:companyRows('purchases'),expenses:companyRows('expenses')};
    d.summary=T.summary(d.sales,d.purchases,d.expenses,d.cash); d.elster=T.elster(d.summary); d.checks=T.checks(d);
    return d;
  }
  // The screen is a device preview. Download and share use the same checked export.
  function approve(messages){
    const text=messages.join('\n')+'\n\nUnvollständiges Paket ausdrücklich exportieren?';
    if(typeof HTMLDialogElement==='undefined') return W.confirm(text);
    return new Promise(resolve=>{
      const dialog=document.createElement('dialog'), list=document.createElement('pre');
      list.style.cssText='max-height:55vh;white-space:pre-wrap;overflow:auto';
      list.textContent=text;
      dialog.appendChild(list);
      for(const label of ['Abbrechen','Unvollständig exportieren']){
        const btn=document.createElement('button');
        btn.textContent=label;
        btn.onclick=()=>dialog.close(label);
        dialog.appendChild(btn);
      }
      dialog.onclose=()=>{ dialog.remove(); resolve(dialog.returnValue==='Unvollständig exportieren'); };
      document.body.appendChild(dialog);
      dialog.showModal();
    });
  }
  async function buildPackage(key){
    const cid=session.company.id;
    const guard=()=>{
      if(session?.company?.id!==cid || !roleCan('taxbook')) throw Error('Werkstatt oder Berechtigung geändert.');
    };
    guard();
    const result=await WP.TaxExport.prepare({
      sb:W.supabaseClient,cid,period:T.period(key),guard,local:()=>collect(key),
      // Device references are discrepancy checks only, never a source of server amounts/files.
      knownInvoices:()=>companyRows('invoices').map(x=>({number:x.number,date:x.date,lifecycle:x.lifecycle,sha256:x.issuedXml?.sha256})),
      totals:computeInvoiceTotals,hash:WP.Backup.sha256,receipt:receiptFile,approve,
      localPrint:id=>printDocMarkup('invoices',id),
      category:(label,kind)=>W.prompt(label+' – '+kind+' oder Geldtransit. Leer = '+(kind==='Einzahlung'?kind:'offen')+'.')
    });
    guard();
    if(!result) return null;
    const {d,files}=result;
    const name='Steuerberatung_'+T.safeName(d.workshop.brand||d.workshop.name||'Werkstatt')+'_'+d.period.key+'.zip';
    return {name,bytes:T.zip(files),files:files.map(f=>f.name),data:d};
  }
  WP.TaxBook.collect=collect; WP.TaxBook.buildPackage=buildPackage;
  function download(pkg){
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([pkg.bytes],{type:'application/zip'})); a.download=pkg.name; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    if(typeof audit==='function') audit('taxbook.export', pkg.name);
  }
  async function send(pkg){
    var w=workshop(), to=String(w.taxAdvisorEmail||'').trim(), subject='Buchhaltungsunterlagen '+pkg.data.period.label+' – '+(pkg.data.workshop.brand||pkg.data.workshop.name||'');
    var body='Guten Tag,\n\nanbei die Buchhaltungsunterlagen für '+pkg.data.period.label+' (Ausgangsrechnungen, Eingangsrechnungen, Ausgaben, Kassenbuch) als ZIP-Datei.\n\nMit freundlichen Grüßen\n'+(pkg.data.workshop.name||pkg.data.workshop.brand||'');
    try{
      var file=new File([pkg.bytes], pkg.name, {type:'application/zip'});
      if(navigator.canShare && navigator.canShare({files:[file]})){ await navigator.share({files:[file], title:subject, text:body}); if(typeof audit==='function') audit('taxbook.share', pkg.name); return; }
    }catch(e){ if(e&&e.name==='AbortError') return; }
    download(pkg);
    toast(L('tbMailNote','Die Datei wurde heruntergeladen – bitte an die E-Mail anhängen.'));
    setTimeout(function(){ W.location.href='mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body); }, 600);
  }
  function tbl(headers, rows){
    if(!rows.length) return '<div class="muted tb-none">'+L('tbNone','Nichts in diesem Zeitraum.')+'</div>';
    return '<div class="tb-scroll"><table class="tb-t"><thead><tr>'+headers.map(function(h){ return '<th>'+h+'</th>'; }).join('')+'</tr></thead><tbody>'+
      rows.map(function(r){ return '<tr>'+r.map(function(c){ return '<td>'+c+'</td>'; }).join('')+'</tr>'; }).join('')+'</tbody></table></div>';
  }
  function draw(){
    var c=$('#content'); if(!c||session.page!=='taxbook') return;
    var ts=T.taxSetup(workshop());
    if(!state.kindSet){ state.kind=ts.vaPeriod; state.kindSet=true; }
    var rec=T.recentPeriods(businessDay(new Date())); if(!state.key||rec[state.kind].indexOf(state.key)<0) state.key=rec[state.kind][state.kind==='month'?0:0];
    var d=collect(state.key), s=d.summary, m=function(n){ return money(n); };
    var kindOpt=[['month',L('tbMonth','Monat')],['quarter',L('tbQuarter','Quartal')],['year',L('tbYear','Jahr')]].map(function(o){ return '<option value="'+o[0]+'" '+(state.kind===o[0]?'selected':'')+'>'+o[1]+'</option>'; }).join('');
    var keyOpt=rec[state.kind].map(function(k){ return '<option value="'+k+'" '+(k===state.key?'selected':'')+'>'+esc(T.period(k).label)+'</option>'; }).join('');
    var lv={bad:'bad',warn:'warn',info:''};
    var real=d.checks.filter(function(x){ return x.level!=='info'; });
    var sel=function(id, cur, opts){ return '<select id="'+id+'">'+opts.map(function(o){ return '<option value="'+o[0]+'" '+(cur===o[0]?'selected':'')+'>'+o[1]+'</option>'; }).join('')+'</select>'; };
    var setupCard='<div class="card"><b>'+L('tbSetup','Steuerliche Angaben dieser Werkstatt')+'</b><div class="form-grid" style="margin-top:8px">'+
      '<div class="field"><label>'+L('tbForm','Rechtsform')+'</label>'+sel('tbForm',ts.legalForm,[['','— '+L('tbChoose','bitte wählen')+' —'],['einzel',L('tbEinzel','Einzelunternehmen')],['person',L('tbPerson','GbR, OHG, KG')],['kapital',L('tbKapital','UG, GmbH')]])+'</div>'+
      '<div class="field"><label>'+L('tbVa','Umsatzsteuer-Voranmeldung')+'</label>'+sel('tbVa',ts.vaPeriod,[['month',L('tbMonthly','monatlich')],['quarter',L('tbQuarterly','vierteljährlich')],['year',L('tbYearly','nur jährlich')]])+'</div>'+
      '<div class="field"><label>'+L('tbMethod','Versteuerung')+'</label>'+sel('tbMethod',ts.method,[['soll',L('tbSoll','Soll (nach Rechnungsdatum)')],['ist',L('tbIst','Ist (nach Zahlungseingang)')]])+'</div>'+
      '<div class="field"><label>'+L('tbSmall','Umsatzsteuer')+'</label>'+sel('tbSmall',workshop().taxSmallBusiness===true?'yes':'no',[['no',L('tbSmallNo','Regelbesteuerung (mit Umsatzsteuer)')],['yes',L('tbSmallYes','Kleinunternehmer (§ 19 UStG, ohne Umsatzsteuer)')]])+'</div>'+
      '</div><div class="hint">'+L('tbSetupHint','Jede Werkstatt wählt ihre eigenen Angaben; sie gelten auf allen Geräten dieser Werkstatt.')+'</div></div>';
    var yearCard='';
    if(state.kind==='year' && ts.yearly==='euer') yearCard='<div class="card"><b>'+L('tbEuer','Jahr: Einnahmenüberschussrechnung (Anlage EÜR) – Vorschau')+'</b><table class="tb-t" style="margin-top:6px"><tbody>'+
      '<tr><td>'+L('tbEuerIn','Betriebseinnahmen netto')+'</td><td class="tb-kz">'+m(s.salesNet)+'</td></tr><tr><td>'+L('tbEuerOut','Betriebsausgaben netto (Einkauf + Ausgaben)')+'</td><td class="tb-kz">'+m(r2(s.purNet+s.expNet))+'</td></tr>'+
      '<tr><td><b>'+L('tbEuerRes','Überschuss')+'</b></td><td class="tb-kz"><b>'+m(s.result)+'</b></td></tr></tbody></table><div class="hint">'+L('tbEuerHint','Grobe Vorschau nach Rechnungsdatum; die EÜR zählt Zahlungen (Zufluss/Abfluss), Abschreibungen fehlen hier.')+'</div></div>';
    if(state.kind==='year' && ts.yearly==='bilanz') yearCard='<div class="card"><b>'+L('tbBilanz','Jahr: Jahresabschluss (UG/GmbH)')+'</b><div class="hint" style="margin-top:6px">'+L('tbBilanzHint','Für UG/GmbH sind Bilanz und GuV mit E-Bilanz und Offenlegung Pflicht; eine EÜR ist nicht zulässig. Die Zahlen hier sind die Vorbereitung dafür, nicht der Abschluss.')+'</div></div>';
    c.innerHTML=head(L('taxbook','Steuerbuchhaltung'),'<div class="toolbar"><select id="tbKind">'+kindOpt+'</select><select id="tbKey">'+keyOpt+'</select></div>')+
      setupCard+'<p class="okbox">'+L('tbHint','Vorbereitung für die Steuerberatung, keine Steuererklärung. Die Zahlen entstehen automatisch aus allem, was im Programm erfasst ist.')+'</p>'+
      '<div class="grid tb-cards">'+
        '<div class="card"><div class="muted">'+L('tbSales','Ausgangsrechnungen')+' · '+s.salesCount+'</div><div class="metric">'+m(s.salesNet)+'</div><div class="hint">'+L('tbVat','Umsatzsteuer')+' '+m(s.salesVat)+' · '+L('tbGross','Brutto')+' '+m(s.salesTotal)+'</div></div>'+
        '<div class="card"><div class="muted">'+L('tbPurch','Eingangsrechnungen')+' · '+s.purCount+'</div><div class="metric">'+m(s.purNet)+'</div><div class="hint">'+L('tbInVat','Vorsteuer')+' '+m(s.purVat)+' · '+L('tbGross','Brutto')+' '+m(s.purTotal)+'</div></div>'+
        '<div class="card"><div class="muted">'+L('tbExp','Ausgaben & Sonstiges')+' · '+s.expCount+'</div><div class="metric">'+m(s.expNet)+'</div><div class="hint">'+L('tbInVat','Vorsteuer')+' '+m(s.expVat)+' · '+L('tbGross','Brutto')+' '+m(s.expTotal)+'</div></div>'+
        '<div class="card"><div class="muted">'+L('tbCash','Kassenbuch')+' · '+s.cashCount+'</div><div class="metric">'+m(s.cashIn+s.cashOut)+'</div><div class="hint">'+L('tbIn','Einnahmen')+' '+m(s.cashIn)+' · '+L('tbOut','Ausgaben')+' '+m(s.cashOut)+'</div></div>'+
        '<div class="card"><div class="muted">'+L('tbDue','Zahllast Umsatzsteuer (Vorschau)')+'</div><div class="metric">'+m(s.vatDue)+'</div><div class="hint">'+m(s.salesVat)+' − '+m(s.inputVat)+' · '+L('tbPreview','Vorschau – prüft die Steuerberatung')+'</div></div>'+
        '<div class="card"><div class="muted">'+L('tbResult','Überschuss netto (grob)')+'</div><div class="metric">'+m(s.result)+'</div><div class="hint">'+L('tbPreview','Vorschau – prüft die Steuerberatung')+'</div></div>'+
      '</div>'+
      yearCard+'<div class="card tb-elster"><div class="tb-h"><b>'+L('tbElster','Werte für ELSTER – Umsatzsteuer-Voranmeldung')+' · '+esc(d.period.label)+'</b><a class="btn small" href="https://www.elster.de/eportal/formulare-leistungen/alleformulare/ustvaeru" target="_blank" rel="noopener">ELSTER ↗</a></div>'+
        '<table class="tb-t"><tbody>'+
        [['81',L('tbKz81','Steuerpflichtige Umsätze 19 % (netto, volle Euro)'),String(d.elster.kz81)],['86',L('tbKz86','Steuerpflichtige Umsätze 7 % (netto, volle Euro)'),String(d.elster.kz86)],
         ['66',L('tbKz66','Abziehbare Vorsteuer aus Rechnungen (Euro, Cent)'),T.de(d.elster.kz66)],['83',L('tbKz83','Verbleibende Vorauszahlung (+) / Überschuss (−) – rechnet ELSTER, zum Abgleich'),T.de(d.elster.kz83)]]
          .map(function(r){ return '<tr><td><b>Kz '+r[0]+'</b></td><td>'+r[1]+'</td><td class="tb-kz" dir="ltr"><span>'+r[2]+'</span> <button type="button" class="btn small" data-copy="'+r[2]+'">'+L('tbCopy','Kopieren')+'</button></td></tr>'; }).join('')+
        '</tbody></table><div class="hint" style="margin-top:6px">'+L('tbElsterHint','Rechnungen zählen im Monat ihres Datums (Sollversteuerung). Nur Kz 81, 86 und 66 eintragen; die Steuer und Kz 83 rechnet ELSTER.')+(d.elster.other?' '+esc('Umsätze zu anderen Sätzen: '+T.de(d.elster.other)+' € – nicht in Kz 81/86 enthalten.'):'')+'</div></div>'+
      '<div class="card"><b>'+L('tbPack','Paket für die Steuerberatung (ZIP)')+'</b><div class="form-grid" style="margin-top:8px"><div class="field span2"><label>'+L('tbAdvisor','E-Mail der Steuerberatung')+'</label><input id="tbMail" type="email" dir="ltr" autocomplete="off" value="'+esc(workshop().taxAdvisorEmail||'')+'" placeholder="kanzlei@example.de"></div></div>'+
        '<div class="hint" style="margin-top:6px">'+L('tbPackHint','Lokale Vorschau. Export mit Server-Zahlungsjournal aus Serverdaten, nur archivierte XML. MANIFEST/problems.txt prüfen. Kein zertifizierter DSFinV-K-Export.')+'</div>'+
        '<div class="toolbar" style="margin-top:8px"><button class="btn primary" id="tbDl">⬇ '+L('tbDownload','Paket herunterladen')+'</button><button class="btn" id="tbSend">✉ '+L('tbSend','Per E-Mail senden')+'</button></div></div>'+
      ((WP.DatevExport&&WP.DatevExport.card)?WP.DatevExport.card():'')+
      '<div class="card"><b>'+L('tbCheck','Prüfung: was fehlt oder geprüft werden sollte')+'</b>'+(real.length?'':'<div class="okbox" style="margin-top:8px">'+L('tbOk','Keine Lücken in diesem Zeitraum.')+'</div>')+
        '<ul class="tb-checks">'+d.checks.map(function(x){ return '<li><span class="badge '+lv[x.level]+'">'+(x.level==='bad'?'FEHLT':x.level==='warn'?'PRÜFEN':'INFO')+'</span> '+esc(x.text)+'</li>'; }).join('')+'</ul></div>'+
      '<div class="card"><div class="tb-h"><b>'+L('tbSales','Ausgangsrechnungen')+'</b><button class="btn small" onclick="goPage(\'invoices\')">'+t('openBtn')+'</button></div>'+
        tbl([L('tbDate','Datum'),L('tbNo','Nummer'),L('tbWho','Kunde'),L('tbNet','Netto'),'USt 19 %','USt 7 %',L('tbGross','Brutto')], d.sales.map(function(x){ return [esc(T.deDate(x.date)),esc(x.number)+(x.storno?' · STORNO':''),esc(x.customer),m(x.net),m(x.vat19),m(x.vat7),m(x.total)]; }))+'</div>'+
      '<div class="card"><div class="tb-h"><b>'+L('tbPurch','Eingangsrechnungen')+'</b><button class="btn small" onclick="goPage(\'purchases\')">'+L('tbOpenPur','Einkäufe öffnen')+'</button></div>'+
        tbl([L('tbDate','Datum'),L('tbWho','Lieferant'),L('tbNo','Nummer'),L('tbNet','Netto'),L('tbInVat','Vorsteuer'),L('tbGross','Brutto')], d.purchases.map(function(x){ return [esc(T.deDate(x.date)),esc(x.supplier),esc(x.number),m(x.net),x.vatKnown?m(x.vat):'<span class="badge warn">?</span>',m(x.total)]; }))+'</div>'+
      '<div class="card"><div class="tb-h"><b>'+L('tbExp','Ausgaben & Sonstiges')+'</b><button class="btn small" onclick="goPage(\'expenses\')">'+L('tbOpenExp','Ausgaben öffnen')+'</button></div>'+
        tbl([L('tbDate','Datum'),L('tbText','Text'),t('category'),L('tbNet','Netto'),L('tbInVat','Vorsteuer'),L('tbGross','Brutto')], d.expenses.map(function(x){ return [esc(T.deDate(x.date)),esc([x.supplier,x.text].filter(Boolean).join(' · ')),esc(x.category),m(x.net),x.vatKnown?m(x.vat):'<span class="badge warn">?</span>',m(x.total)]; }))+'</div>'+
      '<div class="card"><div class="tb-h"><b>'+L('tbCash','Kassenbuch')+'</b><button class="btn small" onclick="goPage(\'cashbook\')">'+t('openBtn')+'</button></div>'+
        tbl(['Nr.',L('tbDate','Datum'),L('tbText','Text'),t('amount')], d.cash.map(function(x){ return [x.seq,esc(T.deDate(x.date)+' '+x.time),esc([x.invoice,x.text].filter(Boolean).join(' · ')),m(x.amount)]; }))+'</div>';
    c.querySelectorAll('[data-copy]').forEach(function(b){ b.onclick=function(){ var v=b.getAttribute('data-copy'); try{ navigator.clipboard.writeText(v).then(function(){ toast(L('tbCopied','Kopiert')+': '+v); }); }catch(e){ toast(v); } }; });
    var saveSetup=function(){ patchWorkshop({taxLegalForm:$('#tbForm').value, taxVaPeriod:$('#tbVa').value, taxMethod:$('#tbMethod').value}); if(typeof audit==='function') audit('taxbook.setup',$('#tbForm').value+'/'+$('#tbVa').value+'/'+$('#tbMethod').value); };
    $('#tbForm').onchange=function(){ saveSetup(); draw(); };
    $('#tbVa').onchange=function(){ saveSetup(); state.kind=$('#tbVa').value; state.key=''; draw(); };
    $('#tbMethod').onchange=function(){ saveSetup(); draw(); };
    // Small business: asked twice, because from then on every new invoice is written without VAT.
    if($('#tbSmall')) $('#tbSmall').onchange=function(){
      var on=$('#tbSmall').value==='yes';
      var ask=on?L('tbSmallAskOn','Ab jetzt werden alle neuen Rechnungen OHNE Umsatzsteuer geschrieben, mit dem Hinweis auf § 19 UStG. Nur wählen, wenn das Finanzamt bzw. die Steuerberatung dies bestätigt hat. Fortfahren?')
                :L('tbSmallAskOff','Ab jetzt werden neue Rechnungen wieder MIT Umsatzsteuer geschrieben. Fortfahren?');
      if(!window.confirm(ask)){ $('#tbSmall').value=on?'no':'yes'; return; }
      patchWorkshop({taxSmallBusiness:on}); if(typeof audit==='function') audit('taxbook.smallbusiness',on?'on':'off'); draw();
    };
    $('#tbKind').onchange=function(){ state.kind=$('#tbKind').value; state.key=''; draw(); };
    $('#tbKey').onchange=function(){ state.key=$('#tbKey').value; draw(); };
    var saveMail=function(){ var v=$('#tbMail').value.trim(); if(v!==(workshop().taxAdvisorEmail||'')) patchWorkshop({taxAdvisorEmail:v}); };
    $('#tbMail').onchange=saveMail;
    var busy=function(on){ ['#tbDl','#tbSend'].forEach(function(q){ var b=$(q); if(b) b.disabled=on; }); if(on) toast(L('tbBuilding','Paket wird erstellt …')); };
    async function run(share){
      saveMail(); busy(true);
      try{
        const pkg=await buildPackage(state.key);
        if(!pkg) return;
        if(share) await send(pkg);
        else { download(pkg); toast(L('tbBuilt','Paket erstellt')+' · '+pkg.name); }
      }catch(e){ W.alert('Export abgebrochen. '+(e.message||t('errorGeneric'))); }
      finally{ busy(false); }
    }
    $('#tbDl').onclick=()=>run(false);
    $('#tbSend').onclick=()=>run(true);
    if(WP.DatevExport&&WP.DatevExport.bind) WP.DatevExport.bind(function(){ return d; }, draw);
  }
  // Teiltool invoices of this workshop are booked as purchases before the figures are shown (once per session).
  var ttDone=false;
  WP.pages=WP.pages||{}; WP.pages.taxbook=function(){ draw();
    if(!ttDone && WP.TeiltoolBelege && WP.TeiltoolBelege.sync){ ttDone=true; WP.TeiltoolBelege.sync(false).then(function(n){ if(n) draw(); }).catch(function(){}); } };
})(typeof window!=='undefined' ? window : this);
