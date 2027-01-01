// «ملف المحاسب» / Paket für den Steuerberater (owner 19./20.12.2026).
// One ZIP from the archive (Wichtige Informationen): one folder per month, inside four folders
//   1_Verkauf          own invoices, cash-sale invoices, Teiltool24 shop invoices, credit notes
//   2_Einkauf          supplier invoices and credit notes for goods
//   3_Werkstattbedarf  receipts for workshop needs (fuel, tools, consumables)
//   4_Abonnements      software, server, telephone and alarm system subscriptions
//   5_Krankmeldungen   sick notes and the list of sick days (only months that have some; owner 31.12.2026)
//   6_Kontoauszuege    bank statements (only months that have one; owner 01.01.2027)
// plus LIESMICH.txt and 00_Uebersicht.csv. Built in the browser (also on a phone); the files are only read
// from the archive, nothing is changed there. Works offline from the bucket listing the page already has.
(function(W){
  var WP=W.WP=W.WP||{};
  var BUCKET='workshop-receipts';
  var MONTHS=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
  var DIRS=['1_Verkauf','2_Einkauf','3_Werkstattbedarf','4_Abonnements'];
  var SICK='5_Krankmeldungen', BANK='6_Kontoauszuege';
  // Subscriptions are recognised by the provider in the file name (archive names: date_provider_number).
  var SUBSCRIPTION=/(^|_)(anthropic|github|render|hetzner|supabase|tecalliance|openai|google|microsoft|adobe|shopify|apple|ionos|strato|telekom|vodafone|winsim|o2|1und1|verisure)(_|\.|$)/i;
  var SALES={'henry-rechnungen':1,'henry-gutschriften':1};

  function pad(n){ return String(n).padStart(2,'0'); }
  function ar(){ return typeof db!=='undefined' && db.settings && db.settings.uiLang==='ar'; }
  function L(de, a){ return ar()?a:de; }
  function e(s){ return typeof esc==='function'?esc(s):String(s==null?'':s).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function safe(s){ return String(s||'').normalize('NFKD').replace(/[^\w.\-]+/g,'_').replace(/^_+|_+$/g,'')||'Werkstatt'; }

  // Monday of ISO week kw in year y (UTC).
  function isoMonday(y, kw){
    var d=new Date(Date.UTC(y,0,4)), day=d.getUTCDay()||7;
    d.setUTCDate(d.getUTCDate()-day+1+(kw-1)*7); return d;
  }
  // Month (YYYY-MM) a receipt belongs to. A weekly cash-sale invoice (…_Barverkauf_KW44…) belongs to the
  // month in which its sales week starts, even if it was written later.
  function periodMonth(name){
    var m=/^((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])_/.exec(String(name||'')); if(!m) return '';
    var kw=/Barverkauf_KW(\d{1,2})(?!\d)/i.exec(name);
    if(kw){
      var y=+m[1], k=+kw[1]; if(k<1||k>53) return m[1]+'-'+m[2];
      if(k>=50 && m[2]==='01') y--;           // week of the previous December, invoice written in January
      if(k<=2 && m[2]==='12') y++;            // first week of the next year
      var d=isoMonday(y,k); return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1);
    }
    return m[1]+'-'+m[2];
  }
  function monthFolder(ym){ var p=ym.split('-'); return ym+'_'+(MONTHS[+p[1]-1]||''); }
  function monthsBetween(from, to){
    var out=[], p=from.split('-').map(Number), q=to.split('-').map(Number), y=p[0], m=p[1];
    if(!(y&&m&&q[0]&&q[1])) return out;
    while((y<q[0]||(y===q[0]&&m<=q[1])) && out.length<36){ out.push(y+'-'+pad(m)); m++; if(m>12){ m=1; y++; } }
    return out;
  }
  function supplierOf(name){ var p=String(name).split('_'); return p.length>2?p[1]:''; }
  function kindOf(section, name){
    var kw=/Barverkauf_KW(\d{1,2})/i.exec(name);
    if(section==='henry-gutschriften') return 'Gutschrift / Korrekturbeleg';
    if(kw) return 'Barverkauf (Woche KW'+kw[1]+')';
    if(/Teiltool24/i.test(name)) return /Storno/i.test(name)?'Onlineshop Teiltool24 mit Stornorechnung':'Onlineshop Teiltool24';
    if(section==='einkauf') return 'Wareneinkauf '+supplierOf(name);
    return 'Rechnung';
  }

  // files: {section: [{name, metadata:{size}}]}. Returns what goes where; nothing is read yet.
  function plan(files, from, to){
    var months=monthsBetween(from,to), want={}; months.forEach(function(m){ want[m]=1; });
    var entries=[], mixed={}, inEinkauf={};
    (files.einkauf||[]).forEach(function(x){ inEinkauf[x.name]=1; });
    Object.keys(files).forEach(function(section){
      (files[section]||[]).forEach(function(x){
        var ym=periodMonth(x.name); if(!want[ym]) return;
        var size=x.metadata&&x.metadata.size||x.size||0, dir=null, kind='';
        if(SALES[section]){ dir='1_Verkauf'; kind=kindOf(section,x.name); }
        else if(section==='einkauf'){ dir='2_Einkauf'; kind=kindOf(section,x.name); }
        else if(section==='ausgaben'){
          if(inEinkauf[x.name]){ (mixed[ym]=mixed[ym]||[]).push(x.name); return; }   // same invoice: kept once in 2_Einkauf
          if(SUBSCRIPTION.test(x.name)){ dir='4_Abonnements'; kind='Abonnement '+supplierOf(x.name); }
          else { dir='3_Werkstattbedarf'; kind='Werkstattbedarf '+supplierOf(x.name); }
        }
        else if(section==='kontoauszuege'){ dir=BANK; kind='Kontoauszug'; }
        if(dir) entries.push({section:section, name:x.name, month:ym, dir:dir, kind:kind, size:size});
      });
    });
    // A sick note belongs to every month it covers.
    (files.krankmeldungen||[]).forEach(function(x){
      var m=/^(\d{4}-\d{2})-\d{2}_Krankmeldung_(.+)_bis_(\d{4}-\d{2})-\d{2}_/.exec(x.name); if(!m) return;
      monthsBetween(m[1],m[3]).forEach(function(ym){ if(want[ym]) entries.push({section:'krankmeldungen', name:x.name, month:ym, dir:SICK, kind:'Krankmeldung '+m[2].replace(/_/g,' '), size:x.metadata&&x.metadata.size||0}); });
    });
    entries.sort(function(a,b){ return (a.month+a.dir+a.name).localeCompare(b.month+b.dir+b.name); });
    return {months:months, entries:entries, mixed:mixed};
  }

  // rows: sick days {employee_id, work_date, note}; names: id -> name. One list per month: {month: csv}.
  function sickLists(rows, names, months){
    var out={}, q=function(v){ v=String(v==null?'':v); return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }, de=function(d){ return d.split('-').reverse().join('.'); };
    months.forEach(function(ym){
      var list=WP.LeaveCore?WP.LeaveCore.sickPeriods((rows||[]).filter(function(x){ return String(x.work_date).slice(0,7)===ym; }).map(function(x){ return Object.assign({kind:'sick'},x); }), true):[];
      if(list.length) out[ym]='\ufeff'+['Mitarbeiter;Krank von;Krank bis;Arbeitstage;Nachweis'].concat(list.map(function(p){ return [names[p.employee_id]||p.employee_id, de(p.from), de(p.to), p.days, p.file||'fehlt (eAU bei der Krankenkasse abrufen)'].map(q).join(';'); })).join('\r\n')+'\r\n';
    });
    return out;
  }
  function overview(p){
    return '\ufeff'+['Monat;Ordner;Datei;Art'].concat(p.entries.map(function(x){ return [monthFolder(x.month),x.dir,x.name,x.kind].join(';'); })).join('\r\n')+'\r\n';
  }
  function readme(p, w, stand){
    var from=p.months[0], to=p.months[p.months.length-1], f=function(ym){ var q=ym.split('-'); return MONTHS[+q[1]-1]+' '+q[0]; };
    var shop=p.entries.some(function(x){ return /mit Stornorechnung/.test(x.kind); }), cash=p.entries.some(function(x){ return /^Barverkauf/.test(x.kind); });
    var mixed=Object.keys(p.mixed).length>0;
    return [ 'Belege '+(w.name||w.brand||''), (w.address||''), '',
      'Zeitraum: '+f(from)+(from!==to?' bis '+f(to):''), 'Stand: '+stand, '',
      'Aufbau je Monat:',
      '1_Verkauf          Rechnungen der Werkstatt, Barverkaufsrechnungen, Rechnungen des Onlineshops, Gutschriften',
      '2_Einkauf          Rechnungen und Gutschriften der Lieferanten für Ware',
      '3_Werkstattbedarf  Belege für Werkstattbedarf (Kraftstoff, Werkzeug, Verbrauchsmaterial)',
      '4_Abonnements      Software, Server, Telefon und Alarmanlage',
      '5_Krankmeldungen   Krankmeldungen und Liste der Krankentage (nur in Monaten mit Krankheit)',
      '6_Kontoauszuege    Kontoauszüge der Bank (soweit im Archiv)', '',
      'Hinweise:' ].concat(
      cash?['- Barverkaufsrechnungen fassen die Barverkäufe einer Kalenderwoche zusammen (KW im Dateinamen). Sie liegen im Monat der Verkaufswoche; das Rechnungsdatum kann später liegen.']:[],
      shop?['- Stornierte Onlineshop-Bestellungen: Die Datei enthält die Rechnung und auf Seite 2 die Stornorechnung.']:[],
      mixed?['- Einige Lieferantenrechnungen enthalten Ware und Werkstattbedarf. Sie liegen einmal in 2_Einkauf; die Liste steht im Monat unter 3_Werkstattbedarf/Hinweis_gemischte_Rechnungen.txt.']:[],
      ['- Übersicht aller Dateien: 00_Uebersicht.csv', '']).join('\r\n');
  }

  // Reads the files and returns {name, bytes, count}. read(section, name) -> Promise<Uint8Array>.
  async function build(opts){
    var p=opts.plan, root=opts.rootName, files=[], done=0, sick=opts.sick||{};
    p.months.forEach(function(m){ DIRS.forEach(function(d){ files.push({name:root+'/'+monthFolder(m)+'/'+d+'/', data:new Uint8Array(0)}); }); });
    for(var i=0;i<p.entries.length;i++){
      var x=p.entries[i];
      files.push({name:root+'/'+monthFolder(x.month)+'/'+x.dir+'/'+x.name, data:await opts.read(x.section, x.name)});
      done++; if(opts.progress) opts.progress(done, p.entries.length);
    }
    Object.keys(sick).forEach(function(m){ files.push({name:root+'/'+monthFolder(m)+'/'+SICK+'/Krankentage_'+m+'.csv', data:sick[m]}); });
    Object.keys(p.mixed).forEach(function(m){
      files.push({name:root+'/'+monthFolder(m)+'/3_Werkstattbedarf/Hinweis_gemischte_Rechnungen.txt',
        data:'Diese Lieferantenrechnungen enthalten Werkstattbedarf. Sie liegen einmal im Ordner 2_Einkauf dieses Monats:\r\n\r\n'+p.mixed[m].map(function(n){ return '- '+n; }).join('\r\n')+'\r\n'});
    });
    files.splice(0,0,{name:root+'/LIESMICH.txt', data:opts.readme},{name:root+'/00_Uebersicht.csv', data:overview(p)});
    if(opts.beforeZip) await opts.beforeZip();   // let the page show "creating ZIP" before the busy part
    return {bytes:opts.zip(files), count:done};
  }

  // ---- page part ----
  function workshopInfo(){ try{ return typeof workshop==='function'?workshop()||{}:{}; }catch(x){ return {}; } }
  function today(){ var d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
  function defaultFrom(){ var d=new Date(); d.setDate(1); d.setMonth(d.getMonth()-3); return d.getFullYear()+'-'+pad(d.getMonth()+1); }
  function thisMonth(){ var d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1); }
  async function deliver(name, bytes){
    try{
      var file=new File([bytes], name, {type:'application/zip'});
      if(navigator.canShare && navigator.canShare({files:[file]})){ await navigator.share({files:[file], title:name}); return 'shared'; }
    }catch(x){ if(x&&x.name==='AbortError') return 'aborted'; }
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})); a.download=name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); if(a.parentNode) a.parentNode.removeChild(a); }, 4000);
    return 'downloaded';
  }
  function open(box, ctx){
    if(!box) return;
    if(box.getAttribute('data-open')==='1'){ box.innerHTML=''; box.setAttribute('data-open','0'); return; }
    box.setAttribute('data-open','1');
    box.innerHTML='<div class="card" style="margin-top:8px"><b>'+e(L('Paket für den Steuerberater','ملف المحاسب'))+'</b>'+
      '<p class="muted">'+e(L('Alle Belege des Zeitraums als ZIP: je Monat Verkauf, Einkauf, Werkstattbedarf, Abonnements, Krankmeldungen und Kontoauszüge.','كل فواتير الفترة بملف ZIP: لكل شهر مبيعات ومشتريات ومستلزمات ورشة واشتراكات، ومعها المرضيات.'))+'</p>'+
      '<div class="toolbar"><label>'+e(L('Von','من'))+' <input type="month" id="apFrom" value="'+defaultFrom()+'"></label>'+
      '<label>'+e(L('Bis','إلى'))+' <input type="month" id="apTo" value="'+thisMonth()+'"></label>'+
      '<button type="button" class="btn" id="apGo">'+e(L('ZIP erstellen','إنشاء الملف'))+'</button></div>'+
      '<div id="apState" class="muted"></div></div>';
    var go=box.querySelector('#apGo'), st=box.querySelector('#apState');
    go.onclick=async function(){
      var from=box.querySelector('#apFrom').value, to=box.querySelector('#apTo').value;
      if(!from||!to||from>to){ st.textContent=L('Zeitraum prüfen.','تحقق من الفترة.'); return; }
      var p=plan(ctx.files||{}, from, to);
      var sick={};
      try{
        var sbc=W.supabaseClient, last=p.months[p.months.length-1], lp=last.split('-'), end=last+'-'+pad(new Date(Date.UTC(+lp[0],+lp[1],0)).getUTCDate());
        var em=await sbc.from('wp_employees').select('id,name').eq('company_id',ctx.company); if(em.error) throw em.error;
        var days=[], names={}; (em.data||[]).forEach(function(x){ names[x.id]=x.name; });
        for(var o=0;;o+=1000){ var dr=await sbc.from('wp_time_entries').select('id,employee_id,work_date,note').eq('company_id',ctx.company).eq('kind','sick').gte('work_date',p.months[0]+'-01').lte('work_date',end).order('work_date').order('id').range(o,o+999); if(dr.error) throw dr.error; days=days.concat(dr.data||[]); if((dr.data||[]).length<1000) break; }
        sick=sickLists(days,names,p.months);
      }catch(x){ st.textContent=L('Krankentage nicht lesbar, bitte noch einmal versuchen: ','تعذّر قراءة أيام المرض، حاول مرة أخرى: ')+(x&&x.message||x); return; }
      if(!p.entries.length&&!Object.keys(sick).length){ st.textContent=L('Keine Belege in diesem Zeitraum.','لا توجد فواتير في هذه الفترة.'); return; }
      go.disabled=true;
      try{
        var w=workshopInfo(), stand=today(), root='Belege_'+safe(w.brand||w.name)+'_'+from+'_bis_'+to;
        var res=await build({plan:p, sick:sick, rootName:root, readme:readme(p,w,stand), zip:WP.TaxBook.zip,
          read:async function(section, name){
            var r=await W.supabaseClient.storage.from(BUCKET).download(ctx.company+'/archiv/'+section+'/'+name);
            if(r.error) throw new Error(name+': '+(r.error.message||'nicht lesbar'));
            return new Uint8Array(await r.data.arrayBuffer());
          },
          progress:function(d,n){ st.textContent=L('Lade Belege … ','جارٍ تحميل الفواتير … ')+d+' / '+n; },
          beforeZip:function(){ st.textContent=L('Erstelle die ZIP-Datei … (bitte warten)','جارٍ إنشاء ملف ZIP … (انتظر قليلاً)'); return new Promise(function(r){ setTimeout(r,60); }); }});
        var how=await deliver(root+'_Stand_'+stand+'.zip', res.bytes);
        st.textContent=how==='aborted'?L('Abgebrochen.','أُلغي.'):
          L(res.count+' Belege, '+(res.bytes.length/1048576).toFixed(1).replace('.',',')+' MB – fertig.','تم: '+res.count+' فاتورة، '+(res.bytes.length/1048576).toFixed(1).replace('.',',')+' ميغا.');
        if(typeof audit==='function') audit('archive.advisorpack', from+'..'+to);
      }catch(x){ st.textContent=L('Fehler: ','خطأ: ')+(x&&x.message||x); }
      go.disabled=false;
    };
  }

  WP.AdvisorPack={sickLists:sickLists, plan:plan, periodMonth:periodMonth, monthFolder:monthFolder, monthsBetween:monthsBetween, readme:readme, overview:overview, build:build, open:open, DIRS:DIRS};
  if(typeof module!=='undefined' && module.exports) module.exports=WP.AdvisorPack;
})(typeof window!=='undefined'?window:globalThis);
