// «معلومات مهمة» / Wichtige Informationen (owner 18.12.2026): files the workshop must keep, inside the program.
// First use: the complete data of the former workshop software Henry jr (subscription ends 31.12.2026) --
// the original PDFs of its invoices, credit notes and offers and its data as tables.
// The files lie in the private bucket `workshop-receipts`, folder <workshop>/archiv/<section>/ (migration 0020).
// Only members of the workshop can read them; employees need the "books" area (owner, manager, accountant).
(function(W){
  var WP=W.WP=W.WP||{};
  var BUCKET='workshop-receipts';
  var state={company:null, folders:null, files:{}, loading:false, error:'', q:'', open:{}};

  function ar(){ return typeof db!=='undefined' && db.settings && db.settings.uiLang==='ar'; }
  function L(de, a){ return ar()?a:de; }
  function root(cid){ return String(cid)+'/archiv'; }
  function sb(){ return W.supabaseClient; }
  function e(s){ return typeof esc==='function'?esc(s):String(s==null?'':s); }
  // Names of sections are folder names; known ones get a readable title.
  var TITLES={
    'henry-rechnungen':['Henry: Rechnungen (Original-PDF)','Henry: الفواتير (PDF الأصلية)'],
    'henry-gutschriften':['Henry: Gutschriften und Korrekturen (PDF)','Henry: إشعارات الدائن والتصحيحات (PDF)'],
    'henry-angebote':['Henry: Angebote (PDF)','Henry: العروض (PDF)'],
    'henry-dokumente':['Henry: weitere Dokumente','Henry: مستندات أخرى'],
    'henry-daten':['Henry: alle Daten als Tabellen (CSV/JSON)','Henry: كل البيانات كجداول (CSV/JSON)'],
    'einkauf':['Einkauf (Lieferantenrechnungen)','مشتريات (فواتير الموردين)'],
    'ausgaben':['Ausgaben (Werkstattbedarf)','مصروفات (لوازم الورشة)'],
    'krankmeldungen':['Krankmeldungen','المرضيات'],
    'kontoauszuege':['Kontoauszüge (Bank)','كشوف حساب البنك'],
    'eigene':['Eigene Dateien','ملفات أخرى']
  };
  function title(folder){ var t=TITLES[folder]; return t?L(t[0],t[1]):folder; }
  function size(n){ n=Number(n||0); return n>1048576?(n/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(n/1024))+' KB'; }
  // Year of a document from its file name (Henry names start with the document date: 2023-11-01_Rechnung_28.pdf).
  function yearOf(name){ var m=String(name||'').match(/^((?:19|20)\d{2})[-_.]/); return m?m[1]:''; }
  function byYear(list){
    var g={}; (list||[]).forEach(function(x){ var y=yearOf(x.name); (g[y]=g[y]||[]).push(x); });
    return Object.keys(g).sort(function(a,b){ if(!a) return 1; if(!b) return -1; return b.localeCompare(a); })
      .map(function(y){ return {year:y, files:g[y].slice().sort(function(a,b){ return a.name.localeCompare(b.name); })}; });
  }
  // Owner 19.12.2026: inside a year one folder per month (from the file name, 2026-12-19_...).
  var MONTHS=[['Januar','كانون الثاني (يناير)'],['Februar','شباط (فبراير)'],['März','آذار (مارس)'],['April','نيسان (أبريل)'],['Mai','أيار (مايو)'],['Juni','حزيران (يونيو)'],
    ['Juli','تموز (يوليو)'],['August','آب (أغسطس)'],['September','أيلول (سبتمبر)'],['Oktober','تشرين الأول (أكتوبر)'],['November','تشرين الثاني (نوفمبر)'],['Dezember','كانون الأول (ديسمبر)']];
  function monthOf(name){ var m=String(name||'').match(/^(?:19|20)\d{2}[-_.](0[1-9]|1[0-2])[-_.]/); return m?m[1]:''; }
  function monthTitle(mm){ var x=MONTHS[Number(mm)-1]; return x?mm+' · '+L(x[0],x[1]):L('ohne Monat','بدون شهر'); }
  function byMonth(files){
    var g={}; (files||[]).forEach(function(x){ var m=monthOf(x.name); (g[m]=g[m]||[]).push(x); });
    return Object.keys(g).sort(function(a,b){ if(!a) return 1; if(!b) return -1; return b.localeCompare(a); })
      .map(function(m){ return {month:m, files:g[m].slice().sort(function(a,b){ return a.name.localeCompare(b.name); })}; });
  }
  function safeName(n){ return String(n||'datei').normalize('NFKD').replace(/[^\w.\-]+/g,'_').replace(/^_+/,'').slice(-90)||'datei'; }
  // Owner 01.01.2027: bank statements go to the tax advisor too. A file with «Kontoauszug» in its name gets its own
  // section and is filed under the month it covers, so that js/advisor-pack.js finds it:
  // 100200_2026_Nr.012_Kontoauszug_vom_2026.12.31_….pdf -> 2026-12-31_Kontoauszug_100200_Nr-012.pdf
  // The number of a monthly statement is its month (a statement for November can carry the date 1 December).
  // '' when the name is no statement or has no date; such a file stays an own file.
  function statementName(n){
    n=String(n||''); if(!/kontoauszug/i.test(n)) return '';
    var d=/((?:19|20)\d{2})[-_.](0[1-9]|1[0-2])[-_.](0[1-9]|[12]\d|3[01])(?!\d)/.exec(n); if(!d) return '';
    var ext=(/\.(pdf|jpe?g|png|webp)$/i.exec(n)||[])[1]; if(!ext) return '';
    var acc=(/(?:^|[_-])(\d{5,10})_(?:19|20)\d{2}_Nr/i.exec(n)||[])[1], nr=/((?:19|20)\d{2})_Nr\.?_?(\d{1,3})(?!\d)/i.exec(n);
    var y=+d[1], m=+d[2], day=+d[3];
    if(nr && +nr[2]>=1 && +nr[2]<=12){
      var gap=(y*12+m)-(+nr[1]*12+ +nr[2]);
      if(gap===1 && day<=7){ y=+nr[1]; m=+nr[2]; day=new Date(Date.UTC(y,m,0)).getUTCDate(); }
    }
    var p=function(x){ return String(x).padStart(2,'0'); };
    return y+'-'+p(m)+'-'+p(day)+'_Kontoauszug'+(acc?'_'+acc:'')+(nr?'_Nr-'+nr[2]:'')+'.'+ext.toLowerCase();
  }
  function allowed(){ return typeof roleCan==='function' ? roleCan('important') : false; }

  async function listAll(cid){
    var s=sb(); if(!s) throw new Error(L('Keine Verbindung zur Cloud','لا اتصال بالسحابة'));
    var top=await s.storage.from(BUCKET).list(root(cid),{limit:1000,sortBy:{column:'name',order:'asc'}});
    if(top.error) throw top.error;
    var folders=[], files={};
    (top.data||[]).forEach(function(x){ if(x.id==null) folders.push(x.name); else (files['']=files['']||[]).push(x); });
    for(var i=0;i<folders.length;i++){
      var f=folders[i], all=[], offset=0;
      for(;;){
        var r=await s.storage.from(BUCKET).list(root(cid)+'/'+f,{limit:1000,offset:offset,sortBy:{column:'name',order:'asc'}});
        if(r.error) throw r.error;
        var got=(r.data||[]).filter(function(x){ return x.id!=null; }); all=all.concat(got);
        if((r.data||[]).length<1000) break; offset+=1000;
      }
      files[f]=all;
    }
    return {folders:(files['']?['']:[]).concat(folders), files:files};
  }
  function load(){
    var cid=session&&session.company&&session.company.id; if(!cid) return;
    state.company=cid; state.loading=true; state.error=''; draw();
    listAll(cid).then(function(r){ state.folders=r.folders; state.files=r.files; })
      .catch(function(err){ state.error=String(err&&err.message||err); })
      .then(function(){ state.loading=false; draw(); });
  }
  async function openFile(path){
    var r=await sb().storage.from(BUCKET).createSignedUrl(path, 600);
    if(r.error||!r.data) return toast(L('Datei nicht erreichbar','الملف غير متاح'));
    W.open(r.data.signedUrl,'_blank','noopener');
  }
  async function upload(files){
    var cid=state.company; if(!cid||!files||!files.length) return;
    var ok=0, fail=0, twice=0;
    for(var i=0;i<files.length;i++){
      var f=files[i], st=statementName(f.name), path=root(cid)+(st?'/kontoauszuege/'+st:'/eigene/'+Date.now()+'-'+safeName(f.name));
      var r=await sb().storage.from(BUCKET).upload(path,f,{contentType:f.type||'application/octet-stream',upsert:false});
      if(r.error){ fail++; if(st && /exist|duplicate/i.test(String(r.error.message||''))) twice++; } else ok++;
    }
    toast(L(ok+' Datei(en) gespeichert'+(fail-twice?' · '+(fail-twice)+' fehlgeschlagen':'')+(twice?' · '+twice+' Kontoauszug schon vorhanden':''), 'حُفظ '+ok+(fail-twice?' · فشل '+(fail-twice):'')+(twice?' · '+twice+' كشف موجود من قبل':'')));
    load();
  }
  function draw(){
    var c=document.getElementById('content'); if(!c || session.page!=='important') return;
    var q=state.q.trim().toLowerCase();
    var henry=(state.folders||[]).some(function(f){ return /^henry/.test(f); });   // only a workshop that brought data along
    var intro='<div class="card"><p>'+(henry?L('Hier liegen Dateien, die die Werkstatt aufbewahren muss: die Original-PDFs der Rechnungen, Gutschriften und Angebote aus Henry jr und alle Henry-Daten als Tabellen. Dazu die Einkaufsrechnungen der Lieferanten und die Belege der Werkstattausgaben. Rechnungen sind 8 bis 10 Jahre aufzubewahren.',
      'هنا الملفات التي يجب أن تحتفظ بها الورشة: نسخ PDF الأصلية لفواتير وإشعارات دائن وعروض Henry jr، وكل بيانات Henry كجداول، وفواتير المشتريات من الموردين وإيصالات مصروفات الورشة. الفواتير تُحفظ 8 إلى 10 سنوات.'):
      L('Hier liegen Dateien, die die Werkstatt aufbewahren muss: die Einkaufsrechnungen der Lieferanten, die Belege der Werkstattausgaben und die Kontoauszüge. Rechnungen sind 8 bis 10 Jahre aufzubewahren.',
      'هنا الملفات التي يجب أن تحتفظ بها الورشة: فواتير المشتريات من الموردين، وإيصالات مصروفات الورشة، وكشوف الحساب البنكي. الفواتير تُحفظ 8 إلى 10 سنوات.'))+'</p>'+
      '<div class="toolbar"><input id="impQ" placeholder="'+e(L('Suchen: Nummer, Name, Datum','بحث: رقم، اسم، تاريخ'))+'" value="'+e(state.q)+'">'+
      (isWorkshopOwner()?'<input id="impFile" type="file" multiple class="hidden"><button type="button" class="btn" id="impAdd">'+e(L('Datei hinzufügen','إضافة ملف'))+'</button>':'')+
      '<button type="button" class="btn ghost" id="impReload">'+e(L('Neu laden','تحديث'))+'</button>'+
      (WP.AdvisorPack&&state.folders&&state.folders.length?'<button type="button" class="btn" id="impPack">'+e(L('Paket für den Steuerberater','ملف المحاسب'))+'</button>':'')+
      '</div><div id="impPackBox"></div></div>';
    var body='';
    if(state.loading) body='<div class="card muted">'+e(L('Lade Dateien …','جارٍ تحميل الملفات …'))+'</div>';
    else if(state.error) body='<div class="card alert">'+e(state.error)+'</div>';
    else if(!state.folders||!state.folders.length) body='<div class="card muted">'+e(L('Noch keine Dateien.','لا توجد ملفات بعد.'))+'</div>';
    else body=state.folders.map(function(f){
      var list=(state.files[f]||[]).filter(function(x){ return !q || x.name.toLowerCase().indexOf(q)>=0; });
      if(q && !list.length) return '';
      var open=q || state.open[f];
      var fileRow=function(x){ var p=root(state.company)+'/'+(f?f+'/':'')+x.name;
        return '<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:4px 0;border-top:1px solid #eee"><span>'+e(x.name)+' <span class="muted">· '+size(x.metadata&&x.metadata.size)+'</span></span>'+
          '<button type="button" class="btn small" data-imp-open="'+e(p)+'">'+e(L('Öffnen','فتح'))+'</button></div>'; };
      // Owner 18.12.2026: documents sorted into one folder per year (2023, 2024, ...), newest year first.
      var rows='';
      if(open){
        var groups=byYear(list);
        rows=groups.length<2 && !groups.some(function(g){ return g.year; }) ? list.map(fileRow).join('') : groups.map(function(g){
          var key=f+'/'+(g.year||'-'), yo=q || state.open[key];
          var inner='';
          if(yo){
            var months=g.year?byMonth(g.files):[];
            inner=!months.some(function(m){ return m.month; }) ? g.files.map(fileRow).join('') : months.map(function(m){
              var mk=key+'/'+(m.month||'-'), mo=q || state.open[mk];
              return '<div style="margin:4px 0 0 10px;border-left:2px solid #e5e2dc;padding:2px 0 2px 10px">'+
                '<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;cursor:pointer;padding:3px 0" data-imp-year="'+e(mk)+'"><span>📂 '+e(monthTitle(m.month))+'</span><span class="muted">'+m.files.length+' '+e(L('Dateien','ملفات'))+' '+(mo?'▲':'▼')+'</span></div>'+
                (mo?m.files.map(fileRow).join(''):'')+'</div>';
            }).join('');
          }
          return '<div style="margin:6px 0 0;border:1px solid #e5e2dc;border-radius:8px;padding:4px 10px">'+
            '<div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;cursor:pointer;padding:4px 0" data-imp-year="'+e(key)+'"><b>📁 '+e(g.year||L('ohne Datum','بدون تاريخ'))+'</b><span class="muted">'+g.files.length+' '+e(L('Dateien','ملفات'))+' '+(yo?'▲':'▼')+'</span></div>'+
            inner+'</div>';
        }).join('');
      }
      return '<div class="card"><div class="row" style="display:flex;justify-content:space-between;gap:8px;align-items:center;cursor:pointer" data-imp-folder="'+e(f)+'"><b>'+e(f?title(f):L('Übersicht','نظرة عامة'))+'</b><span class="muted">'+list.length+' '+e(L('Dateien','ملفات'))+' '+(open?'▲':'▼')+'</span></div>'+rows+'</div>';
    }).join('');
    c.innerHTML=head(L('Wichtige Informationen','معلومات مهمة'))+intro+body;
    var qi=document.getElementById('impQ'); if(qi){ qi.oninput=function(){ state.q=qi.value; var pos=qi.selectionStart; draw(); var n=document.getElementById('impQ'); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(x){} } }; }
    var rl=document.getElementById('impReload'); if(rl) rl.onclick=load;
    // Owner 19./20.12.2026: one ZIP for the tax advisor, also from the phone (js/advisor-pack.js).
    var pk=document.getElementById('impPack'); if(pk) pk.onclick=function(){ WP.AdvisorPack.open(document.getElementById('impPackBox'), {files:state.files, company:state.company}); };
    var add=document.getElementById('impAdd'), fi=document.getElementById('impFile');
    if(add&&fi){ add.onclick=function(){ fi.click(); }; fi.onchange=function(){ upload(fi.files); }; }
    c.querySelectorAll('[data-imp-open]').forEach(function(b){ b.onclick=function(){ openFile(b.getAttribute('data-imp-open')); }; });
    c.querySelectorAll('[data-imp-folder]').forEach(function(d){ d.onclick=function(){ var f=d.getAttribute('data-imp-folder'); state.open[f]=!state.open[f]; draw(); }; });
    c.querySelectorAll('[data-imp-year]').forEach(function(d){ d.onclick=function(){ var k=d.getAttribute('data-imp-year'); state.open[k]=!state.open[k]; draw(); }; });
  }
  function page(){
    if(!allowed()){ toast(typeof t==='function'?t('ownerOnly'):'Nur für Inhaber'); session.page='dashboard'; return render(); }
    var cid=session&&session.company&&session.company.id;
    if(state.company!==cid || state.folders===null){ state.folders=null; state.files={}; load(); } else draw();
  }
  WP.ImportantInfo={refresh:function(){ state.folders=null; state.files={}; }, root:root, safeName:safeName, statementName:statementName, title:title, yearOf:yearOf, byYear:byYear, monthOf:monthOf, byMonth:byMonth, BUCKET:BUCKET};
  WP.pages=WP.pages||{}; WP.pages.important=page;
  if(typeof module!=='undefined' && module.exports) module.exports=WP.ImportantInfo;
})(typeof window!=='undefined'?window:globalThis);
