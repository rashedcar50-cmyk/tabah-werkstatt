const CACHE='baymeister-v1.100.19';
const PRECACHE=[
  './js/fenster.js?v=1.100.19','./js/lernvideos.js?v=1.100.19','./js/fenster-merk.js?v=1.100.19','./js/update.js?v=1.100.19','./js/maxi-text.js?v=1.100.19','./js/old-invoices.js?v=1.100.19','./js/reifenlager.js?v=1.100.19','./js/maxi-voice.js?v=1.100.19','./js/maxi-live.js?v=1.100.19','./js/maxi-control.js?v=1.100.19','./js/maxi-log.js?v=1.100.19','./js/maxi-plans.js?v=1.100.19','./js/maxi-teile.js?v=1.100.19','./js/scan-clean.js?v=1.100.19','./js/maxi-schein.js?v=1.100.19','./js/maxi-datei.js?v=1.100.19','./js/maxi-quellen.js?v=1.100.19','./js/maxi-diagnose.js?v=1.100.19','./js/maxi-actions.js?v=1.100.19','./js/werkstatt-ai.js?v=1.100.19','./css/werkstatt-ai.css?v=1.100.19',
  './','./index.html','./manifest.json','./icon.svg','./icon-192.png','./icon-512.png',
  './css/app.css?v=1.100.19','./i18n.js?v=1.100.19','./js/vendor/supabase-2.120.0.js','./supabase-config.js',
  './js/config.js?v=1.100.19','./js/diagnostics.js?v=1.100.19','./js/engine.js?v=1.100.19','./js/payments.js?v=1.100.19','./js/core.js?v=1.100.19','./js/autosiastik.js?v=1.100.19','./js/ocr.js?v=1.100.19','./js/cloud.js?v=1.100.19','./js/doc-sync.js?v=1.100.19',
  './js/lookup.js?v=1.100.19','./js/workshop-features.js?v=1.100.19','./js/quality.js?v=1.100.19','./js/schein-engine.js?v=1.100.19','./js/schein-wizard.js?v=1.100.19','./js/logo-invoice-data.js?v=1.100.19','./js/invoice-print.js?v=1.100.19','./js/e-invoice.js?v=1.100.19','./js/zugferd.js?v=1.100.19','./js/invoice-receive.js?v=1.100.19','./js/cash.js?v=1.100.19','./js/vendor/qrcode-1.4.4.js','./js/fiscal.js?v=1.100.19','./js/teiltool-import.js?v=1.100.19','./js/teiltool-bridge.js?v=1.100.19','./js/supplier-orders.js?v=1.100.19','./js/teile-katalog.js?v=1.100.19','./js/workshops-admin.js?v=1.100.19','./js/company-check.js?v=1.100.19','./js/staff.js?v=1.100.19','./js/leave.js?v=1.100.19','./js/team.js?v=1.100.19','./js/activity.js?v=1.100.19','./js/pl24-import.js?v=1.100.19','./js/tax-book.js?v=1.100.19','./js/datev-export.js?v=1.100.19','./js/data-import.js?v=1.100.19','./js/tax-export.js?v=1.100.19','./js/shop-docs.js?v=1.100.19','./js/teiltool-belege.js?v=1.100.19','./js/important-info.js?v=1.100.19','./js/advisor-pack.js?v=1.100.19','./js/shop-admin.js?v=1.100.19','./js/teiltool-konto.js?v=1.100.19','./js/werkstatt-bestellungen.js?v=1.100.19','./js/print.js?v=1.100.19','./js/camera.js?v=1.100.19','./js/customers.js?v=1.100.19','./js/vehicle-card.js?v=1.100.19','./img/fahrzeug/limousine.webp','./img/fahrzeug/kombi.webp','./img/fahrzeug/cabrio.webp','./img/fahrzeug/coupe.webp','./img/fahrzeug/suv.webp','./img/fahrzeug/van.webp','./img/fahrzeug/schraegheck.webp','./img/fahrzeug/minivan.webp','./img/fahrzeug/pickup.webp','./img/fahrzeug/bus.webp','./img/fahrzeug/lkw.webp','./img/fahrzeug/motorrad.webp','./js/repairs.js?v=1.100.19','./js/invoice-edit.js?v=1.100.19','./js/backup.js?v=1.100.19','./js/numbering.js?v=1.100.19','./js/invoice-lifecycle.js?v=1.100.19','./js/invoice-drafts.js?v=1.100.19','./js/auth.js?v=1.100.19','./js/purchases.js?v=1.100.19','./js/expenses.js?v=1.100.19','./js/workshop-settings.js?v=1.100.19','./js/app.js?v=1.100.19','./logo-app.jpg','./logo-tabah-werkstatt.png','./logo-invoice.jpg'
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
  if(/\/videos\//.test(url.pathname)) return;   // films are streamed in parts and would fill the device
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
