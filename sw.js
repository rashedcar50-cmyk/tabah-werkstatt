const CACHE='baymeister-v1.78.70';
const PRECACHE=[
  './js/update.js?v=1.78.70','./js/maxi-text.js?v=1.78.70','./js/maxi-voice.js?v=1.78.70','./js/maxi-live.js?v=1.78.70','./js/maxi-control.js?v=1.78.70','./js/maxi-log.js?v=1.78.70','./js/maxi-plans.js?v=1.78.70','./js/maxi-teile.js?v=1.78.70','./js/maxi-schein.js?v=1.78.70','./js/maxi-quellen.js?v=1.78.70','./js/maxi-diagnose.js?v=1.78.70','./js/maxi-actions.js?v=1.78.70','./js/werkstatt-ai.js?v=1.78.70','./css/werkstatt-ai.css?v=1.78.70',
  './','./index.html','./manifest.json','./icon.svg','./icon-192.png','./icon-512.png',
  './css/app.css?v=1.78.70','./i18n.js?v=1.78.70','./js/vendor/supabase-2.120.0.js','./supabase-config.js',
  './js/config.js?v=1.78.70','./js/diagnostics.js?v=1.78.70','./js/engine.js?v=1.78.70','./js/payments.js?v=1.78.70','./js/core.js?v=1.78.70','./js/autosiastik.js?v=1.78.70','./js/ocr.js?v=1.78.70','./js/cloud.js?v=1.78.70','./js/doc-sync.js?v=1.78.70',
  './js/lookup.js?v=1.78.70','./js/workshop-features.js?v=1.78.70','./js/quality.js?v=1.78.70','./js/schein-engine.js?v=1.78.70','./js/schein-wizard.js?v=1.78.70','./js/logo-invoice-data.js?v=1.78.70','./js/invoice-print.js?v=1.78.70','./js/e-invoice.js?v=1.78.70','./js/invoice-receive.js?v=1.78.70','./js/cash.js?v=1.78.70','./js/vendor/qrcode-1.4.4.js','./js/fiscal.js?v=1.78.70','./js/teiltool-import.js?v=1.78.70','./js/teiltool-bridge.js?v=1.78.70','./js/supplier-orders.js?v=1.78.70','./js/teile-katalog.js?v=1.78.70','./js/workshops-admin.js?v=1.78.70','./js/company-check.js?v=1.78.70','./js/staff.js?v=1.78.70','./js/team.js?v=1.78.70','./js/activity.js?v=1.78.70','./js/pl24-import.js?v=1.78.70','./js/tax-book.js?v=1.78.70','./js/tax-export.js?v=1.78.70','./js/shop-docs.js?v=1.78.70','./js/teiltool-belege.js?v=1.78.70','./js/important-info.js?v=1.78.70','./js/advisor-pack.js?v=1.78.70','./js/shop-admin.js?v=1.78.70','./js/teiltool-konto.js?v=1.78.70','./js/print.js?v=1.78.70','./js/camera.js?v=1.78.70','./js/customers.js?v=1.78.70','./js/repairs.js?v=1.78.70','./js/invoice-edit.js?v=1.78.70','./js/backup.js?v=1.78.70','./js/numbering.js?v=1.78.70','./js/invoice-lifecycle.js?v=1.78.70','./js/invoice-drafts.js?v=1.78.70','./js/auth.js?v=1.78.70','./js/purchases.js?v=1.78.70','./js/expenses.js?v=1.78.70','./js/workshop-settings.js?v=1.78.70','./js/app.js?v=1.78.70','./logo-app.jpg','./logo-tabah-werkstatt.png','./logo-invoice.jpg'
];
self.addEventListener('install', e=>{
  // The new version takes over only when every file is stored; otherwise the working version stays (review 14.12.2026, H21).
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(PRECACHE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e=>{
  const req=e.request;
  const url=new URL(req.url);
  if(req.method==='POST' && /share-target/i.test(url.pathname)){
    e.respondWith((async()=>{
      try{
        const data=await req.formData();
        const file=data.get('image')||data.get('file')||[...data.values()].find(v=>v&&v.type&&String(v.type).startsWith('image/'));
        if(file && file.size){
          const cache=await caches.open('share-inbox');
          await cache.put('latest', new Response(file,{headers:{'content-type':file.type||'image/jpeg','x-filename':file.name||'whatsapp.jpg','x-received':String(Date.now())}}));
        }
      }catch(err){}
      return Response.redirect('./index.html?share=1', 303);
    })());
    return;
  }
  if(req.method!=='GET') return;
  if(url.origin!==location.origin) return;
  if(/tesseract|jspdf|html2canvas|supabase\.co/i.test(url.href)) return;
  e.respondWith((async()=>{
    try{
      const net=await fetch(req);
      // Only complete answers of this app are kept (review 14.12.2026, H22).
      if(net.ok && net.type==='basic'){ const copy=net.clone(); caches.open(CACHE).then(c=>c.put(req, copy)).catch(()=>{}); }
      return net;
    }catch{
      // The start page stands in for a page that cannot be loaded, never for a script, style or image.
      const hit=await caches.match(req) || (req.mode==='navigate' ? await caches.match('./index.html') : null);
      return hit || new Response('offline', {status:503});
    }
  })());
});
