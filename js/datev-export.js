/* DATEV-Format (EXTF) posting batch for the outgoing invoices of a period (added 2026-12-31).
 *
 * What the tax adviser imports in DATEV Rechnungswesen under "Stapelverarbeitung": one file EXTF_Buchungsstapel_....csv
 * with the header line (main version 700, format category 21, format version 13), the heading line with the 125 column
 * names and one line per invoice and tax rate: gross amount, the customer account (debit), the revenue account
 * (credit), document date, invoice number, customer, date of service.
 * Sources: DATEV Developer Portal, "DATEV-Format" (header example and structure) and DATEV document 1003221
 * (field descriptions of the posting batch, as of 13.09.2025).
 *
 * The accounts are NOT chosen by the program: every workshop enters the chart of accounts and the account numbers its
 * tax adviser uses. Without complete settings no file is written. Payments, purchases and expenses are not part of
 * this file. Until the first import at a tax adviser is confirmed the export is marked as a trial ("Test").
 *
 * Pure functions, tested in Node (tests/datev-export.js). The page glue is at the end.
 */
(function(W){
  var WP = W.WP = W.WP || {};

  // The 125 columns of the posting batch in their fixed order: positions as in document 1003221 (chapter 3), headings as
  // in DATEV's sample file EXTF_Buchungsstapel.csv. The import reads by position; the heading line is not evaluated.
  var COLUMNS=(function(){
    var c=['Umsatz (ohne Soll/Haben-Kz)','Soll/Haben-Kennzeichen','WKZ Umsatz','Kurs','Basis-Umsatz','WKZ Basis-Umsatz','Konto','Gegenkonto (ohne BU-Schlüssel)','BU-Schlüssel',
      'Belegdatum','Belegfeld 1','Belegfeld 2','Skonto','Buchungstext','Postensperre','Diverse Adressnummer','Geschäftspartnerbank','Sachverhalt','Zinssperre','Beleglink'];
    for(var i=1;i<=8;i++) c.push('Beleginfo - Art '+i,'Beleginfo - Inhalt '+i);
    c.push('KOST1 - Kostenstelle','KOST2 - Kostenstelle','Kost-Menge','EU-Land u. UStID (Bestimmung)','EU-Steuersatz (Bestimmung)','Abw. Versteuerungsart','Sachverhalt L+L',
      'Funktionsergänzung L+L','BU 49 Hauptfunktionstyp','BU 49 Hauptfunktionsnummer','BU 49 Funktionsergänzung');
    for(var j=1;j<=20;j++) c.push('Zusatzinformation - Art '+j,'Zusatzinformation - Inhalt '+j);
    c.push('Stück','Gewicht','Zahlweise','Forderungsart','Veranlagungsjahr','Zugeordnete Fälligkeit','Skontotyp','Auftragsnummer','Buchungstyp','USt-Schlüssel (Anzahlungen)',
      'EU-Land (Anzahlungen)','Sachverhalt L+L (Anzahlungen)','EU-Steuersatz (Anzahlungen)','Erlöskonto (Anzahlungen)','Herkunft-Kz','Buchungs GUID','KOST-Datum',
      'SEPA-Mandatsreferenz','Skontosperre','Gesellschaftername','Beteiligtennummer','Identifikationsnummer','Zeichnernummer','Postensperre bis','Bezeichnung SoBil-Sachverhalt',
      'Kennzeichen SoBil-Buchung','Festschreibung','Leistungsdatum','Datum Zuord. Steuerperiode','Fälligkeit','Generalumkehr (GU)','Steuersatz','Land','Abrechnungsreferenz',
      'BVV-Position','EU-Land u. UStID (Ursprung)','EU-Steuersatz (Ursprung)','Abw. Skontokonto');
    return c;
  })();
  var COL={amount:0, sh:1, account:6, contra:7, bu:8, date:9, doc1:10, text:13, locked:113, service:114};

  // What a workshop usually books on, per chart of accounts: a proposal for the form, never used without being saved.
  var PROPOSAL={
    '03':{revenue19:'8400', revenue7:'8300', revenue0:'', debtor:'10000'},
    '04':{revenue19:'4400', revenue7:'4300', revenue0:'', debtor:'10000'}
  };

  function digits(v){ return String(v==null?'':v).replace(/\s+/g,''); }
  function settings(profile){
    var p=profile||{};
    return {skr:String(p.datevSkr||''), berater:digits(p.datevBerater), mandant:digits(p.datevMandant), length:Number(p.datevKontoLen||4),
      revenue19:digits(p.datevRevenue19), revenue7:digits(p.datevRevenue7), revenue0:digits(p.datevRevenue0), debtor:digits(p.datevDebtor),
      fiscalMonth:Number(p.datevFiscalMonth||1)};
  }
  // German reasons why no file can be written; empty when the settings are complete for these rows.
  function missing(cfg, rows){
    var out=[], len=cfg.length;
    if(cfg.skr!=='03' && cfg.skr!=='04') out.push('Kontenrahmen (SKR03 oder SKR04) fehlt');
    if(!/^[1-9]\d{3,6}$/.test(cfg.berater)) out.push('Beraternummer fehlt oder ist ungültig (4 bis 7 Ziffern)');
    if(!/^[1-9]\d{0,4}$/.test(cfg.mandant)) out.push('Mandantennummer fehlt oder ist ungültig (1 bis 5 Ziffern)');
    if(!(len>=4 && len<=8 && Math.floor(len)===len)) out.push('Sachkontenlänge muss zwischen 4 und 8 liegen');
    if(!(cfg.fiscalMonth>=1 && cfg.fiscalMonth<=12)) out.push('Beginn des Wirtschaftsjahres (Monat) ist ungültig');
    var account=function(v){ return new RegExp('^[1-9]\\d{'+(len-1)+'}$').test(v); };
    // A customer account has one digit more than a general ledger account.
    if(!new RegExp('^[1-9]\\d{'+len+'}$').test(cfg.debtor)) out.push('Debitorenkonto fehlt oder hat nicht '+(len+1)+' Ziffern');
    var need={19:false,7:false,0:false};
    (rows||[]).forEach(function(r){ if(cents(r.net19)||cents(r.vat19)) need[19]=true; if(cents(r.net7)||cents(r.vat7)) need[7]=true; if(cents(r.net0)) need[0]=true; });
    if(need[19] && !account(cfg.revenue19)) out.push('Erlöskonto 19 % fehlt oder hat nicht '+len+' Ziffern');
    if(need[7] && !account(cfg.revenue7)) out.push('Erlöskonto 7 % fehlt oder hat nicht '+len+' Ziffern');
    if(need[0] && !account(cfg.revenue0)) out.push('Erlöskonto ohne Umsatzsteuer (0 %) fehlt oder hat nicht '+len+' Ziffern');
    return out;
  }

  function cents(n){ return Math.round((Number(n)||0)*100); }
  function amount(c){ var a=Math.abs(c); return Math.floor(a/100)+','+String(a%100).padStart(2,'0'); }
  // Belegfeld 1: digits, letters and $ & % * + - / only, at most 36 characters.
  function docNo(v){ return String(v||'').normalize('NFKD').replace(/[^0-9A-Za-z$&%*+\-\/]/g,'').slice(0,36); }
  function text(v,max){ return String(v==null?'':v).replace(/[\r\n\t;]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max); }
  function q(v){ return '"'+String(v==null?'':v).replace(/"/g,'""')+'"'; }
  function ymd(iso){ var m=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m?{y:m[1],m:m[2],d:m[3]}:null; }

  /* rows: the sales rows of the tax book ({date, service, number, customer, net19, vat19, net7, vat7, net0, total, type}),
     period: {from:'YYYY-MM-DD', to:'YYYY-MM-DD'}, cfg: settings(), opts: {now: Date, skip: {number:true}, name: workshop name}.
     Returns {ok:false, errors} or {ok:true, csv, bytes (Windows-1252), name, bookings, numbers, skipped, sum (cents), problems}. */
  function build(rows, period, cfg, opts){
    opts=opts||{}; rows=rows||[];
    var from=ymd(period&&period.from), to=ymd(period&&period.to), errors=[];
    if(!from || !to) errors.push('Zeitraum fehlt');
    var skip=opts.skip||{}, taken=[], skipped=[], problems=[];
    rows.forEach(function(r){
      if(!r || !r.number){ problems.push('Rechnung ohne Nummer wird nicht übergeben ('+((r&&r.date)||'ohne Datum')+')'); return; }
      if(skip[r.number]){ skipped.push(r.number); return; }
      taken.push(r);
    });
    errors=errors.concat(missing(cfg, taken));
    var lines=[], numbers=[], sum=0, fyear=null, first='', last='';
    taken.forEach(function(r){
      var d=ymd(r.date), s=ymd(r.service||r.date), no=docNo(r.number);
      if(!d){ errors.push('Rechnungsdatum fehlt: '+r.number); return; }
      // The document date carries no year in the file (TTMM): one batch covers one fiscal year, and its header names the
      // first and the last document date. An invoice counts in the period of its service, its date may lie outside it.
      var fyOf=Number(d.y)-(Number(d.m)<cfg.fiscalMonth?1:0), key=d.y+d.m+d.d;
      if(fyear===null) fyear=fyOf;
      if(fyOf!==fyear){ errors.push('Rechnungen aus zwei Wirtschaftsjahren in einem Stapel: '+r.number+' ('+r.date+'). Zeitraum teilen.'); return; }
      if(!first || key<first) first=key; if(!last || key>last) last=key;
      if(!no){ errors.push('Rechnungsnummer enthält kein zulässiges Zeichen: '+r.number); return; }
      var parts=[[cents(r.net19)+cents(r.vat19), cfg.revenue19],[cents(r.net7)+cents(r.vat7), cfg.revenue7],[cents(r.net0), cfg.revenue0]].filter(function(p){ return p[0]!==0; });
      if(parts.reduce(function(n,p){ return n+p[0]; },0)!==cents(r.total)){ errors.push('Summe der Steuersätze weicht vom Rechnungsbetrag ab: '+r.number); return; }
      if(!parts.length){ problems.push('Rechnung über 0,00 EUR wird nicht übergeben: '+r.number); return; }
      parts.forEach(function(p){
        var f=new Array(COLUMNS.length).fill('');
        // The amount is always positive. S = debit on the customer account (invoice), H = credit (cancellation, credit note).
        f[COL.amount]=amount(p[0]); f[COL.sh]=q(p[0]<0?'H':'S'); f[COL.account]=cfg.debtor; f[COL.contra]=p[1]; f[COL.bu]=q('');
        f[COL.date]=d.d+d.m; f[COL.doc1]=q(no); f[COL.text]=q(text(r.customer||r.type||'Rechnung',60)); f[COL.locked]='0';
        f[COL.service]=s?s.d+s.m+s.y:'';
        lines.push(f.join(';')); sum+=p[0];
      });
      numbers.push(r.number);
    });
    if(errors.length) return {ok:false, errors:errors, problems:problems};
    if(!lines.length) return {ok:false, errors:['Keine Rechnung zu übergeben'+(skipped.length?' ('+skipped.length+' bereits übergeben)':'')], problems:problems, skipped:skipped};
    var now=opts.now||new Date(), pad=function(n,l){ return String(n).padStart(l||2,'0'); };
    var stamp=now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate())+pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds())+pad(now.getMilliseconds(),3);
    // Start of the fiscal year the batch belongs to.
    var fiscal=fyear+pad(cfg.fiscalMonth)+'01';
    var label=text('Rechnungen '+from.m+'/'+from.y+(from.m===to.m&&from.y===to.y?'':' - '+to.m+'/'+to.y),30);
    var header=[q('EXTF'),700,21,q('Buchungsstapel'),13,stamp,'',q('RE'),q(''),q(''),cfg.berater,cfg.mandant,fiscal,cfg.length,first,last,
      q(label),q(''),1,0,0,q('EUR'),'',q(''),'','',q(cfg.skr),'','',q(''),q('')].join(';');
    var csv=[header, COLUMNS.join(';')].concat(lines).join('\r\n')+'\r\n';
    var name='EXTF_Buchungsstapel_'+first+'_'+last+'.csv';
    return {ok:true, csv:csv, bytes:ansi(csv), name:name, bookings:lines.length, numbers:numbers, skipped:skipped, sum:sum, problems:problems};
  }

  // DATEV reads ANSI (Windows-1252). A character outside it would be lost on import, so it is replaced by '?'.
  var CP1252={0x20AC:0x80,0x201A:0x82,0x0192:0x83,0x201E:0x84,0x2026:0x85,0x2020:0x86,0x2021:0x87,0x02C6:0x88,0x2030:0x89,0x0160:0x8A,0x2039:0x8B,0x0152:0x8C,0x017D:0x8E,
    0x2018:0x91,0x2019:0x92,0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2013:0x96,0x2014:0x97,0x02DC:0x98,0x2122:0x99,0x0161:0x9A,0x203A:0x9B,0x0153:0x9C,0x017E:0x9E,0x0178:0x9F};
  function ansi(s){
    var out=new Uint8Array(s.length), n=0;
    for(var i=0;i<s.length;i++){
      var c=s.charCodeAt(i);
      if(c>=0xD800 && c<=0xDBFF){ i++; out[n++]=63; continue; }
      out[n++]= c<0x80 || (c>=0xA0 && c<=0xFF) ? c : (CP1252[c]||63);
    }
    return out.subarray(0,n);
  }

  /* The list of batches a workshop has written: [{id, at, by, from, to, name, sha256, bookings, sum, numbers:[...]}].
     exported(log) -> {number: batch id}: an invoice that was handed over once is left out of the next file unless the
     user asks for it again. */
  function exported(log){ var out={}; (log||[]).forEach(function(b){ (b.numbers||[]).forEach(function(n){ if(!out[n]) out[n]=b.id; }); }); return out; }
  function entry(result, period, meta){
    meta=meta||{};
    return {id:meta.id||('dx'+Date.now().toString(36)), at:meta.at||new Date().toISOString(), by:meta.by||'', from:period.from, to:period.to, name:result.name,
      sha256:meta.sha256||'', bookings:result.bookings, sum:result.sum, numbers:result.numbers.slice(), again:!!meta.again};
  }

  WP.DatevExport={COLUMNS:COLUMNS, PROPOSAL:PROPOSAL, settings:settings, missing:missing, build:build, ansi:ansi, exported:exported, entry:entry, docNo:docNo};
  if(typeof module!=='undefined' && module.exports) module.exports=WP.DatevExport;
  if(typeof document==='undefined') return;

  // ---- Page glue: a card on the tax book page (js/tax-book.js calls card() and bind()) ----
  var ar=function(){ try{ return db.settings.uiLang==='ar'; }catch(e){ return false; } };
  var T=function(de,a){ return ar()?a:de; };
  var e=function(v){ return String(v==null?'':v).replace(/[&<>"']/g,function(m){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]; }); };
  var FIELDS=[['datevBerater','Beraternummer','رقم المحاسب (Beraternummer)','berater'],['datevMandant','Mandantennummer','رقم العميل (Mandantennummer)','mandant'],
    ['datevDebtor','Debitorenkonto (Sammelkonto Kunden)','حساب الزبائن الجامع (Debitorenkonto)','debtor'],['datevRevenue19','Erlöskonto 19 %','حساب مبيعات 19 %','revenue19'],
    ['datevRevenue7','Erlöskonto 7 %','حساب مبيعات 7 %','revenue7'],['datevRevenue0','Erlöskonto ohne Umsatzsteuer (0 %)','حساب مبيعات بلا ضريبة (0 %)','revenue0']];
  function card(){
    var p=workshop(), c=settings(p), prop=PROPOSAL[c.skr]||{}, log=p.datevExports||[];
    var opt=function(v,l,cur){ return '<option value="'+v+'" '+(String(cur)===String(v)?'selected':'')+'>'+l+'</option>'; };
    return '<div class="card" id="dxCard"><b>DATEV-Export <span class="badge warn">Test</span></b>'+
      '<div class="hint" style="margin-top:6px">'+T('Buchungsstapel im DATEV-Format (EXTF) mit den Ausgangsrechnungen des gewählten Zeitraums, für den Import in DATEV Rechnungswesen. Kontenrahmen und Konten nennt die Steuerberatung. Zahlungen, Einkäufe und Ausgaben sind nicht enthalten. Als Test gekennzeichnet, bis der erste Import bei einer Steuerberatung bestätigt ist.',
        'ملف قيود بصيغة DATEV (EXTF) فيه الفواتير الصادرة للفترة المختارة، يستورده المحاسب في DATEV. دليل الحسابات وأرقام الحسابات يعطيها المحاسب. الدفعات والمشتريات والمصاريف غير مشمولة. الميزة تجريبية حتى يتأكد أول استيراد عند محاسب.')+'</div>'+
      '<div class="form-grid" style="margin-top:8px">'+
        '<div class="field"><label>'+T('Kontenrahmen','دليل الحسابات')+'</label><select id="dx_datevSkr">'+opt('','—',c.skr)+opt('03','SKR03',c.skr)+opt('04','SKR04',c.skr)+'</select></div>'+
        '<div class="field"><label>'+T('Sachkontenlänge','طول رقم الحساب')+'</label><select id="dx_datevKontoLen">'+[4,5,6,7,8].map(function(n){ return opt(n,n,c.length); }).join('')+'</select></div>'+
        '<div class="field"><label>'+T('Wirtschaftsjahr beginnt im Monat','بداية السنة المالية (شهر)')+'</label><select id="dx_datevFiscalMonth">'+[1,2,3,4,5,6,7,8,9,10,11,12].map(function(n){ return opt(n,n,c.fiscalMonth); }).join('')+'</select></div>'+
        FIELDS.map(function(f){ return '<div class="field"><label>'+T(f[1],f[2])+'</label><input id="dx_'+f[0]+'" class="latnum" inputmode="numeric" lang="de" value="'+e(c[f[3]])+'" placeholder="'+e(prop[f[3]]?T('z. B. ','مثلاً ')+prop[f[3]]:'')+'"></div>'; }).join('')+
      '</div>'+
      '<div class="toolbar" style="margin-top:8px"><button class="btn" id="dxSave">'+T('Einstellungen speichern','حفظ الإعدادات')+'</button>'+
        '<button class="btn primary" id="dxGo">⬇ '+T('DATEV-Datei herunterladen','تنزيل ملف DATEV')+'</button>'+
        '<label class="c" style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="dxAgain">'+T('bereits übergebene Rechnungen erneut aufnehmen','أضف الفواتير التي سُلّمت سابقاً من جديد')+'</label></div>'+
      '<div class="hint" id="dxInfo" style="margin-top:6px"></div>'+
      (log.length?'<div class="hint" style="margin-top:6px"><b>'+T('Bisher übergeben','سُلّم سابقاً')+'</b><br>'+log.slice(-5).reverse().map(function(b){
        return e(String(b.at||'').slice(0,10))+' · '+e(b.name)+' · '+(b.numbers||[]).length+' '+T('Rechnungen','فاتورة')+(b.again?' · '+T('erneut','مكرر'):''); }).join('<br>')+'</div>':'')+
    '</div>';
  }
  function read(){
    var out={datevSkr:document.getElementById('dx_datevSkr').value, datevKontoLen:Number(document.getElementById('dx_datevKontoLen').value), datevFiscalMonth:Number(document.getElementById('dx_datevFiscalMonth').value)};
    FIELDS.forEach(function(f){ out[f[0]]=digits(document.getElementById('dx_'+f[0]).value); });
    return out;
  }
  // getData(): the collected tax book data of the shown period ({period:{from,to}, sales:[...]}); redraw(): draws the page again.
  function bind(getData, redraw){
    var $=function(id){ return document.getElementById(id); };
    if(!$('dxCard')) return;
    var info=function(){
      var d=getData(), done=exported(workshop().datevExports), rows=(d.sales||[]).filter(function(r){ return r.number; }), old=rows.filter(function(r){ return done[r.number]; }).length;
      $('dxInfo').textContent=T(rows.length+' Rechnungen im Zeitraum, davon '+old+' bereits übergeben.', rows.length+' فاتورة في الفترة، منها '+old+' سُلّمت سابقاً.');
    };
    info();
    $('dxSave').onclick=function(){ patchWorkshop(read()); if(typeof audit==='function') audit('datev.settings',read().datevSkr); toast(T('Gespeichert','تم الحفظ')); redraw(); };
    $('dx_datevSkr').onchange=function(){ var prop=PROPOSAL[$('dx_datevSkr').value]||{}; FIELDS.forEach(function(f){ $('dx_'+f[0]).placeholder=prop[f[3]]?T('z. B. ','مثلاً ')+prop[f[3]]:''; }); };
    $('dxGo').onclick=async function(){
      var btn=$('dxGo'); btn.disabled=true;
      try{
        var typed=read(), saved=settings(workshop());
        if(JSON.stringify(settings(typed))!==JSON.stringify(saved)){ W.alert(T('Die Einstellungen wurden geändert. Bitte zuerst speichern.','تغيّرت الإعدادات. احفظها أولاً.')); return; }
        var d=getData(), again=$('dxAgain').checked, r=build(d.sales, d.period, saved, {skip:again?{}:exported(workshop().datevExports)});
        if(!r.ok){ W.alert(T('Keine DATEV-Datei erstellt:','لم يُنشأ ملف DATEV:')+'\n\n'+r.errors.concat(r.problems||[]).join('\n')); return; }
        if(r.problems.length && !W.confirm(r.problems.join('\n')+'\n\n'+T('Trotzdem erstellen?','إنشاء الملف مع ذلك؟'))) return;
        var sha=(WP.Backup&&WP.Backup.sha256)?await WP.Backup.sha256(r.bytes):'';
        var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([r.bytes],{type:'text/csv'})); a.download=r.name; document.body.appendChild(a); a.click();
        setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        patchWorkshop({datevExports:(workshop().datevExports||[]).concat([entry(r, d.period, {by:(session.user&&session.user.name)||'', sha256:sha, again:again})])});
        if(typeof audit==='function') audit('datev.export', r.name+' · '+r.numbers.length);
        toast(r.name+' · '+r.numbers.length+' '+T('Rechnungen','فاتورة')); redraw();
      }catch(err){ W.alert(T('DATEV-Export abgebrochen. ','توقف تصدير DATEV. ')+(err&&err.message||'')); }
      finally{ btn.disabled=false; }
    };
  }
  WP.DatevExport.card=card; WP.DatevExport.bind=bind;
})(typeof window!=='undefined'?window:globalThis);
