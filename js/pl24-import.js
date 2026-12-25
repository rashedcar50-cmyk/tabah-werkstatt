// partslink24 vehicle data into the vehicle form (owner 10.12.2026: "the car data from partslink24 after the VIN
// should come into the program"). The workshop prints or saves the partslink24 "Fahrzeugidentifikation" page as PDF
// (or copies its text); this reads it in the browser -- nothing is sent anywhere, no login data, no automation of
// partslink24. It fills only EMPTY form fields and shows what it took and where the PDF disagrees with the form.
(function(W){
  const LABELS={
    vin:/^(?:Fahrgestellnummer|Fahrzeug-?Ident(?:ifikations)?nummer|FIN|VIN)\b[:\s]*/i,
    // A label goes on after a hyphen on some makers' pages (Opel: "Modell-Code", "Motor-Code", "Motor-Seriennummer"):
    // the bare word is then another field (owner's Insignia, 25.12.2026: "-Code 0JM68" became the model).
    model:/^(?:Modell|Typ|Fahrzeugmodell)(?![-\w])[:\s]*/i,
    production:/^(?:Produktionsdatum|Baudatum|Herstelldatum|Produktionsmonat)\b[:\s]*/i,
    engine:/^(?:Motor-?Typ|Motorkennbuchstabe|Motorcode|Motor)(?![-\w])[:\s]*/i,
    engineAlt:/^Motor-Code(?![-\w])[:\s]*/i,
    firstReg:/^Erstzulassung(?![-\w])[:\s]*/i,
    engineNumber:/^(?:Motor-?Seriennummer|Motor-?nummer|Motor-?Nr\.?)(?![-\w])[:\s]*/i,
    modelCode:/^(?:Modell-?Code|Typ-?Code|Verkaufstyp)(?![-\w])[:\s]*/i,
    bodyCode:/^Karosserie(?![-\w])[:\s]*/i,
    trimCode:/^(?:Polster-?code|Innenausstattung|Polster)(?![-\w])[:\s]*/i,
    modelYear:/^Modelljahr(?![-\w])[:\s]*/i,
    gearbox:/^(?:Getriebekennbuchstabe|Getriebe-?Typ|Getriebe-?Code|Getriebe)(?![-\w])[:\s]*/i,
    version:/^(?:Version|Ausführung)\b[:\s]*/i,
    fuel:/^(?:Treibstoffart|Kraftstoffart|Kraftstoff)\b[:\s]*/i,
    paint:/^(?:Farbe|Lackcode|Lack|Außenfarbe|Aussenfarbe|Farb-?code)(?![-\w])[:\s]*/i
  };
  const VIN=/\b[A-HJ-NPR-Z0-9]{17}\b/;
  const clean=s=>String(s||'').replace(/\s+/g,' ').trim();

  // Lines of a PDF: text pieces with the same baseline form one line, top to bottom, left to right.
  async function pdfLines(file, max){
    const lib=await W.loadPdfReader();
    const pdf=await lib.getDocument({data: await file.arrayBuffer()}).promise;
    const out=[];
    for(let p=1;p<=Math.min(pdf.numPages,max||12);p++){
      const page=await pdf.getPage(p);
      const tc=await page.getTextContent();
      const rows=[];
      tc.items.forEach(it=>{
        const s=String(it.str||''); if(!s.trim()) return;
        const y=Math.round(it.transform[5]), x=it.transform[4];
        let row=rows.find(r=>Math.abs(r.y-y)<=3); if(!row){ row={y,parts:[]}; rows.push(row); }
        row.parts.push({x,s});
      });
      rows.sort((a,b)=>b.y-a.y).forEach(r=>out.push(clean(r.parts.sort((a,b)=>a.x-b.x).map(q=>q.s).join(' '))));
    }
    try{ pdf.destroy(); }catch(e){}
    return out;
  }

  async function linesFromFile(file){
    if(file.type==='application/pdf' || /\.pdf$/i.test(file.name||'')) return pdfLines(file);
    if(/^image\//.test(file.type||'')){                       // a screenshot of the page: read its text in the browser
      await W.loadOcr();
      const r=await window.Tesseract.recognize(file,'deu+eng');
      return String((r&&r.data&&r.data.text)||'').split(/\r?\n/).map(clean);
    }
    return String(await file.text()).split(/\r?\n/).map(clean);
  }


  function parse(lines){
    if(typeof lines==='string') lines=lines.split(/\r?\n/);
    lines=(lines||[]).map(clean).filter(Boolean);
    const raw={}, equipment=[];
    const table=lines.some(l=>/^Merkmal\b/i.test(l));
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      let hit=false;
      for(const k of Object.keys(LABELS)){
        if(raw[k]) continue;
        const m=line.match(LABELS[k]); if(!m) continue;
        let val=clean(line.slice(m[0].length));
        if(!val && lines[i+1] && !Object.values(LABELS).some(re=>re.test(lines[i+1]))) val=lines[i+1];   // value on the next line
        if(val && !/^Fahrzeugdaten$/i.test(val)){ raw[k]=val; hit=true; }
        break;
      }
      if(hit) continue;
      const e=line.match(/^([A-Z0-9][A-Z0-9_]{1,9})\s+-\s+(.+)$/) || line.match(/^([0-9][A-Z][A-Z0-9])\s+(.{3,})$/);   // "CODE - text" or a VW PR number
      // Volkswagen group: three columns "Merkmal | PR-Nummer | Benennung", e.g. "Bremssysteme 1AS Elektronisches Stabilisierungsprogramm (ESP)"
      // (owner's Crafter, 25.12.2026: five pages of equipment were read and none of it was kept).
      const g=!e && table && line.match(/^(.{3,70}?)\s((?=[A-Z0-9]*\d)[A-Z0-9]{3})\s(.{3,})$/);
      if(g && !/^\d+\s*\/\s*\d+$/.test(line)){ equipment.push({code:g[2], text:clean(g[1])+': '+clean(g[3])}); continue; }
      if(e && !/^(Ausstattung|Merkmal)/i.test(line)) equipment.push({code:e[1], text:clean(e[2])});
    }
    const vin=((raw.vin||lines.join(' ')).match(VIN)||[''])[0];
    const first=s=>clean(String(s||'').split(/\s+-\s+/)[0]);
    let model=first(raw.model).replace(/\s+[A-Z0-9]{3,6}$/,m=>/\)\s*$/.test(first(raw.model).slice(0,-m.length))?'':m);
    const engineCode=(first(raw.engine).match(/^[A-Z0-9]{2,8}\b/)||first(raw.engineAlt).match(/^[A-Z0-9]{2,8}\b/)||[''])[0];
    const engineText=clean((String(raw.engine||'').split(/\s+-\s+/).pop()||'').replace(/^[A-Z0-9]{2,6}\s+-?\s*/,''));
    const gearboxCode=(first(raw.gearbox).match(/^[A-Z0-9]{2,6}/)||[''])[0];
    const fuelRaw=String(raw.fuel||'')+' '+engineText;
    const fuel=/diesel/i.test(fuelRaw)?'Diesel':/elektr/i.test(fuelRaw)?'Elektro':/hybrid/i.test(fuelRaw)?'Hybrid':/(benzin|otto|petrol|gasoline)/i.test(fuelRaw)?'Benzin':/(gas|lpg|cng)/i.test(fuelRaw)?'Gas':'';
    const prod=String(raw.production||'').match(/(\d{4})-(\d{2})(?:-(\d{2}))?|(\d{2})\.(\d{2})\.(\d{4})|(\d{2})\/(\d{4})/)||[];
    const year=(String(raw.modelYear||'').match(/\b(?:19|20)\d{2}\b/)||[])[0]||prod[1]||prod[6]||prod[8]||'';
    const firstReg=(String(raw.firstReg||'').match(/\b\d{2}\.\d{2}\.\d{4}\b/)||[''])[0];
    const productionDate=prod[1]?(prod[3]?prod[3]+'.':'')+prod[2]+'.'+prod[1]:prod[4]?prod[4]+'.'+prod[5]+'.'+prod[6]:prod[7]?prod[7]+'.'+prod[8]:'';
    const paintItem=equipment.find(x=>/(^|\s)(karosserie\s*farbe|farbe|lack|lackierung|colou?r|paint)(\s|$)/i.test(x.text) && /(karosserie|aussen|außen|body|exterior|lack|paint)/i.test(x.text) && !/(sitz|innen|interior|seat|griff)/i.test(x.text));
    // Renault/Dacia list the body colour as option "TE" + paint code (TEGNE = paint code GNE, TEOV369 = OV369).
    const paintCode=paintItem ? (/^TE[A-Z0-9]{3,6}$/.test(paintItem.code) ? paintItem.code.slice(2) : paintItem.code) : '';
    const paint=raw.paint ? clean(raw.paint) : paintItem ? paintCode+' – '+clean(paintItem.text.replace(/.*\b(farbe|lack|lackierung|colou?r|paint)\b\s*/i,'')) : '';
    const brake=side=>{
      const re=side==='front'?/(vorn|vorne|front|va\b)/i:/(hinten|rear|ha\b)/i;
      const it=equipment.find(x=>/brems|brake/i.test(x.text) && re.test(x.text) && !/sattel|caliper|leuchte|light|licht|kraftverst|booster/i.test(x.text));
      return it?it.code:'';
    };
    const disp=(engineText.match(/\b(\d\.\d)\b/)||[])[1]||'';
    return {
      vin, make: vin && typeof vinMakeFromWmi==='function' ? vinMakeFromWmi(vin) : '',
      model: clean(model), year, productionDate, firstReg,
      engineNumber: clean(raw.engineNumber), modelCode: clean(raw.modelCode), bodyCode: clean(raw.bodyCode), trimCode: clean(raw.trimCode),
      engineCode, engineText, displacementL: disp,
      gearboxCode, gearboxText: clean((String(raw.gearbox||'').split(/\s+-\s+/).pop()||'').replace(/^[A-Z0-9]{2,6}\s+/,'').replace(/\?/g,'·')),
      version: clean(raw.version), fuel, paint, paintCode: raw.paint ? ((clean(raw.paint).match(/^[A-Z0-9]{2,8}\b/)||[''])[0]) : paintCode,
      brakeFront: brake('front'), brakeRear: brake('rear'),
      equipment
    };
  }

  // Fills the vehicle form: only empty fields; returns what was taken and what disagrees.
  function apply(info, ids){
    const taken=[], differs=[];
    const put=(id,val,label)=>{
      const el=document.querySelector(id); if(!el || !val) return;
      const cur=String(el.value||'').trim();
      if(!cur){ el.value=val; el.dispatchEvent(new Event('input',{bubbles:true})); taken.push(label+': '+val); }
      else if(cur.toUpperCase()!==String(val).toUpperCase()) differs.push(label+': '+cur+' ≠ '+val);
    };
    put(ids.vin, info.vin, 'FIN');
    put(ids.make, info.make, ids.L('make'));
    put(ids.model, info.model, ids.L('model'));
    put(ids.year, info.year, ids.L('year'));
    put(ids.fuel, info.fuel, ids.L('fuel'));
    put(ids.engine, info.engineCode, ids.L('engineCode'));
    put(ids.gearbox, info.gearboxCode, ids.L('gearboxCode'));
    put(ids.paint, info.paint, ids.L('paintCode'));
    put(ids.brakeFront, info.brakeFront, ids.L('brakeCodeFront'));
    put(ids.brakeRear, info.brakeRear, ids.L('brakeCodeRear'));
    return {taken, differs};
  }

  // What is kept with the vehicle beyond the form fields (shown on the vehicle, synced as factory_data).
  function factoryData(info){
    return {source:'partslink24', importedAt:new Date().toISOString(), productionDate:info.productionDate||'', version:info.version||'',
      engine:[...new Set([info.engineCode, info.engineText].filter(Boolean))].join(' – '), gearbox:[...new Set([info.gearboxCode, info.gearboxText].filter(Boolean))].join(' – '),
      equipment:(info.equipment||[]).slice(0,400)};
  }

  W.PL24={parse, apply, factoryData, linesFromFile, pdfLines};
})(window.WP=window.WP||{});
