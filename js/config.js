/* BayMeister kernel — flags, hooks, safe errors */
window.WP = window.WP || {};
// Captcha of the registration screen (Cloudflare Turnstile). Public site key only; empty = no captcha.
WP.TURNSTILE_SITE_KEY = WP.TURNSTILE_SITE_KEY || '';
WP.version = '1.13.2';
WP.build = '2026-09-01';
WP.features = {
  werkstattAI: false,
  cloud: true,
  vin: true,
  kba: true,
  ocr: true,
  multiWorkshop: true,
  mergeSync: true
};
WP.pages = WP.pages || {};
// Teiltool catalogue for workshops (js/teile-katalog.js): false = only the platform owner sees it. The owner decides
// when it opens for all workshops (20.12.2026).
WP.KATALOG_OPEN = false;
WP.hooks = WP.hooks || {
  beforeRender: [], afterRender: [], afterLogin: [], afterSave: [], onError: []
};
WP.registerPage = function(id, fn){ WP.pages[id] = fn; };
WP.hook = function(name, fn){ (WP.hooks[name] = WP.hooks[name] || []).push(fn); };
WP.run = function(name, ctx){
  (WP.hooks[name] || []).forEach(function(fn){
    try{ fn(ctx); }catch(e){ console.warn('WP hook', name, e); }
  });
};
WP.has = function(flag){ return !!WP.features[flag]; };
// Session token of the signed-in user for the document-reading functions (review 14.12.2026, H24).
// It travels in the request body; the functions accept a request only with a valid one.
WP.userToken = async function(){
  try{ const s=await window.supabaseClient.auth.getSession(); return (s&&s.data&&s.data.session&&s.data.session.access_token)||''; }
  catch(e){ return ''; }
};
WP.emit = WP.run;
WP._loading = {};
WP.loadScript = function(src){
  if(WP._loading[src]) return WP._loading[src];
  WP._loading[src] = new Promise(function(resolve, reject){
    const s=document.createElement('script');
    s.src=src; s.async=true;
    s.onload=function(){ resolve(true); };
    s.onerror=function(){ delete WP._loading[src]; s.remove(); reject(new Error('load '+src)); };   // a failed load is not remembered (review 14.12.2026, M01)
    document.head.appendChild(s);
  });
  return WP._loading[src];
};
WP.loadPdf = function(){
  return Promise.all([
    WP.loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'),
    WP.loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js')
  ]);
};
// PDF reader (owner 10.12.2026: a Fahrzeugschein saved as PDF must be selectable and readable).
WP.loadPdfReader = function(){
  return WP.loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js').then(function(){
    if(window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc)
      window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    return window.pdfjsLib;
  });
};
// A PDF becomes a JPEG picture of its first page (about 2200 px on the long side); every other file is returned
// unchanged. The OCR reads pictures only.
WP.pdfToImage = async function(file){
  if(!file || !(file.type==='application/pdf' || /\.pdf$/i.test(file.name||''))) return file;
  const lib=await WP.loadPdfReader();
  const pdf=await lib.getDocument({data: await file.arrayBuffer()}).promise;
  const page=await pdf.getPage(1);
  const base=page.getViewport({scale:1});
  const scale=Math.max(1, Math.min(4, 2200/Math.max(base.width, base.height)));
  const vp=page.getViewport({scale});
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(vp.width); canvas.height=Math.round(vp.height);
  const ctx=canvas.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
  await page.render({canvasContext:ctx, viewport:vp}).promise;
  const blob=await new Promise(function(res){ canvas.toBlob(res,'image/jpeg',0.92); });
  try{ pdf.destroy(); }catch(e){}
  if(!blob) throw new Error('pdf-render');
  return new File([blob], String(file.name||'schein').replace(/\.pdf$/i,'')+'.jpg', {type:'image/jpeg'});
};
WP.loadOcr = function(){
  return WP.loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
};
window.t = window.t || function(k){ return k; };
window.applyUiLang = window.applyUiLang || function(){
  try{
    const lang=(window.db&&db.settings&&db.settings.uiLang)||'de';
    document.documentElement.lang=lang;
    document.documentElement.dir=(window.WP_RTL&&WP_RTL.includes(lang))?'rtl':'ltr';
  }catch(e){}
};
window.langOptions = window.langOptions || function(sel){
  const langs=(window.WP_LANGS&&WP_LANGS.length)?WP_LANGS:[['de','Deutsch'],['ar','العربية'],['en','English']];
  return langs.map(function(pair){
    const c=pair[0], label=pair[1]||c;
    return `<option value="${c}" ${c===(sel||'de')?'selected':''}>${label}</option>`;
  }).join('');
};
// The flag on a language picker follows the chosen language at once.
document.addEventListener('change', function(e){ var el=e.target; if(el && el.classList && el.classList.contains('lang-sel')) el.setAttribute('data-lang', el.value); });
window.docLang = window.docLang || function(){ return 'de'; };
window.WP_RTL = window.WP_RTL || ['ar','fa','ur','he'];
window.addEventListener('error', function(ev){
  WP.run('onError', ev.error || ev.message);
});
window.addEventListener('unhandledrejection', function(ev){
  WP.run('onError', ev.reason);
});
