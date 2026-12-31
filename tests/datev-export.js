// DATEV-Format posting batch (js/datev-export.js): structure as in DATEV's sample file and document 1003221.
module.exports=function(assert, root){
  const path=require('path'), D=require(path.join(root,'js/datev-export.js'));
  const cfg=D.settings({datevSkr:'03',datevBerater:'29098',datevMandant:'55003',datevKontoLen:4,datevRevenue19:'8400',datevRevenue7:'8300',datevRevenue0:'8195',datevDebtor:'10000'});
  const period={from:'2027-01-01',to:'2027-01-31'}, now=new Date(2027,1,2,9,5,7,45);
  const rows=[
    {date:'2027-01-04',service:'2027-01-03',number:'270001',customer:'Müller; "Auto" GmbH & Söhne',net19:100,vat19:19,net7:0,vat7:0,net0:0,total:119},
    {date:'2027-01-10',service:'2027-01-10',number:'270002',customer:'Kunde Zwei',net19:200,vat19:38,net7:20,vat7:1.4,net0:0,total:259.4},
    {date:'2027-01-12',service:'2027-01-12',number:'270003',customer:'Kunde Zwei',type:'Stornorechnung',net19:-200,vat19:-38,net7:-20,vat7:-1.4,net0:0,total:-259.4},
    {date:'2027-01-20',service:'2027-01-20',number:'RE 27/0004',customer:'Kunde ohne USt',net19:0,vat19:0,net7:0,vat7:0,net0:72.5,total:72.5}];
  assert(D.COLUMNS.length===125 && D.COLUMNS[0]==='Umsatz (ohne Soll/Haben-Kz)' && D.COLUMNS[6]==='Konto' && D.COLUMNS[7]==='Gegenkonto (ohne BU-Schlüssel)' && D.COLUMNS[9]==='Belegdatum' &&
    D.COLUMNS[10]==='Belegfeld 1' && D.COLUMNS[13]==='Buchungstext' && D.COLUMNS[113]==='Festschreibung' && D.COLUMNS[114]==='Leistungsdatum' && D.COLUMNS[115]==='Datum Zuord. Steuerperiode' &&
    D.COLUMNS[124]==='Abw. Skontokonto' && new Set(D.COLUMNS).size===125, 'DATEV: 125 columns, the fixed ones at their positions (7, 8, 10, 11, 14, 114, 115, 116, 125)');
  const r=D.build(rows,period,cfg,{now});
  assert(r.ok, 'DATEV: a complete setting writes a file: '+(r.errors||[]).join());
  const L=r.csv.split('\r\n');
  // DATEV's own sample header: "EXTF";700;21;"Buchungsstapel";13;20240130140440439;;"RE";"";"";29098;55003;20240101;4;20240101;20240831;"Buchungsstapel";"WD";1;0;0;"EUR";;"";;;"03";;;"";""
  assert(L[0]==='"EXTF";700;21;"Buchungsstapel";13;20270202090507045;;"RE";"";"";29098;55003;20270101;4;20270104;20270120;"Rechnungen 01/2027";"";1;0;0;"EUR";;"";;;"03";;;"";""',
    'DATEV: header line with 31 fields in the form of the official sample: '+L[0]);
  assert(L[0].split(';').length===31 && L[1]===D.COLUMNS.join(';') && L[L.length-1]==='' && L.length===2+6+1, 'DATEV: heading line, one line per invoice and tax rate (6), CR/LF at the end');
  const f=i=>L[2+i].split(';');
  assert(L.slice(2,8).every(l=>l.split(';').length===125), 'DATEV: every booking has 125 fields');
  assert(f(0)[0]==='119,00' && f(0)[1]==='"S"' && f(0)[6]==='10000' && f(0)[7]==='8400' && f(0)[8]==='""' && f(0)[9]==='0401' && f(0)[10]==='"270001"' &&
    f(0)[113]==='0' && f(0)[114]==='03012027', 'DATEV: invoice 19 %: gross, debit on the customer account, revenue account, date TTMM, service date TTMMJJJJ');
  assert(f(1)[0]==='238,00' && f(1)[7]==='8400' && f(2)[0]==='21,40' && f(2)[7]==='8300' && f(1)[10]===f(2)[10], 'DATEV: two tax rates give two bookings with the same document number');
  assert(f(3)[0]==='238,00' && f(3)[1]==='"H"' && f(4)[0]==='21,40' && f(4)[1]==='"H"', 'DATEV: a cancellation is a positive amount with H');
  assert(f(5)[0]==='72,50' && f(5)[7]==='8195' && f(5)[10]==='"RE27/0004"', 'DATEV: 0 % goes to its own account; the document number keeps allowed characters only');
  assert(r.sum===11900+25940-25940+7250 && r.bookings===6 && r.numbers.join()==='270001,270002,270003,RE 27/0004' && r.name==='EXTF_Buchungsstapel_20270104_20270120.csv', 'DATEV: totals, numbers and file name');
  // Text: no separator inside, quotes doubled, at most 60 characters; ANSI bytes.
  assert(L[2].includes('"Müller ""Auto"" GmbH & Söhne"') && r.csv.split('\r\n').slice(2).filter(Boolean).every(l=>(l.match(/;/g)||[]).length===124), 'DATEV: a semicolon in a name does not break the line, quotes are doubled');
  const bytes=D.ansi('Müller € – 日本');
  assert(Array.from(bytes).join()===[77,252,108,108,101,114,32,128,32,150,32,63,63].join() && r.bytes.length===r.csv.length, 'DATEV: Windows-1252 bytes; a character outside it becomes ?');
  // Nothing is written with incomplete settings.
  for(const [key,value,word] of [['datevSkr','','Kontenrahmen'],['datevBerater','','Beraternummer'],['datevMandant','0','Mandantennummer'],['datevDebtor','1000','Debitorenkonto'],['datevRevenue19','','19 %'],['datevRevenue7','83000','7 %'],['datevRevenue0','','0 %']]){
    const bad=D.build(rows,period,D.settings({datevSkr:'03',datevBerater:'29098',datevMandant:'55003',datevKontoLen:4,datevRevenue19:'8400',datevRevenue7:'8300',datevRevenue0:'8195',datevDebtor:'10000',[key]:value}),{now});
    assert(!bad.ok && bad.errors.join().includes(word) && !bad.csv, 'DATEV: no file without '+key);
  }
  const only19=D.build(rows.slice(0,1),period,D.settings({datevSkr:'04',datevBerater:'1001',datevMandant:'1',datevKontoLen:4,datevRevenue19:'4400',datevDebtor:'10000'}),{now});
  assert(only19.ok && only19.csv.includes('"04"') && only19.csv.includes(';10000;4400;'), 'DATEV: an account that no invoice needs may stay empty (SKR04)');
  // An invoice handed over once is left out the next time.
  const log=[D.entry(r,period,{id:'dx1',at:'2027-02-02T08:05:07.000Z',by:'u'})];
  const again=D.build(rows.concat([{date:'2027-01-25',service:'2027-01-25',number:'270005',customer:'Neu',net19:10,vat19:1.9,net7:0,vat7:0,net0:0,total:11.9}]),period,cfg,{now,skip:D.exported(log)});
  assert(again.ok && again.numbers.join()==='270005' && again.skipped.length===4 && again.bookings===1, 'DATEV: the second file holds only invoices that were not handed over yet');
  const none=D.build(rows,period,cfg,{now,skip:D.exported(log)});
  assert(!none.ok && /bereits übergeben/.test(none.errors.join()), 'DATEV: nothing new gives no file');
  assert(log[0].numbers.length===4 && log[0].bookings===6 && log[0].sum===r.sum && log[0].name===r.name, 'DATEV: the batch list keeps numbers, count, sum and file name');
  // Wrong data never reaches the file.
  const off=D.build([{...rows[0],total:120}],period,cfg,{now});
  assert(!off.ok && /weicht vom Rechnungsbetrag ab/.test(off.errors.join()), 'DATEV: an invoice whose tax rates do not add up to its total stops the export');
  const two=D.build([rows[0],{...rows[1],date:'2026-12-30',number:'260999'}],period,cfg,{now});
  assert(!two.ok && /zwei Wirtschaftsjahren/.test(two.errors.join()), 'DATEV: invoices of two fiscal years are not mixed in one batch');
  const noNo=D.build([{...rows[0],number:''},rows[1]],period,cfg,{now});
  assert(noNo.ok && noNo.problems.length===1 && noNo.numbers.join()==='270002', 'DATEV: an invoice without a number is left out and reported');
};
