/* Tabah Werkstatt i18n
   UI follows selected language.
   Invoices/print for DE companies stay German. */
window.WP_RTL = ['ar','fa','ur','he','ps','sd','ug','dv','yi'];
// The seven languages offered in the picker, each shown with a small flag
// (see .lang-sel in css/app.css). Serbian stays loadable for devices that
// already use it, but is no longer offered.
window.WP_LANGS = [
  ['de','Deutsch'],
  ['en','English'],
  ['ar','العربية'],
  ['tr','Türkçe'],
  ['pl','Polski'],
  ['ru','Русский'],
  ['es','Español']
];
window.WP_ALLOWED_LANGS = ['de','ar','en','tr','sr','ru','pl','es'];

window.WP_I18N = {
en:{positions:'Positions',quickEntry:'Quick entry',colPos:'Pos',colArt:'Type',colQty:'Qty',colPrice:'Unit',colSum:'Sum',colVat:'VAT',orderNo:'Part no.',apply:'Apply',henryHint:'Enter number and press Enter.',catalog:'Catalog',pasteHint:'Paste lines',paste:'Paste',laborDefault:'Labor',app:'Werkivo',tag:'WORKSHOP. DIGITAL. EFFICIENT.',user:'Username',pass:'Password',login:'Sign in',logout:'Logout',setPasswordTitle:'Set a password',setPasswordFreshHint:'This account has no password yet. Choose one now.',setPasswordLegacyHint:'This account is still using a default password that is public in this app\'s own source history. Choose a new one now.',newPassword:'New password',newPasswordConfirm:'Confirm new password',setPasswordTooShort:'Password must be at least 4 characters.',setPasswordMismatch:'Passwords do not match.',setPasswordStillDefault:'Choose a password other than the old default.',forgotPassword:'Forgot password?',resetPasswordTitle:'Reset your password',resetPasswordHint:'Enter the email linked to your account and we\'ll send a secure link to set a new password.',resetPasswordEmailLabel:'Email',resetPasswordSendBtn:'Send reset link',resetPasswordSentGeneric:'If that email is linked to an account, a reset link has been sent. Check your inbox.',resetPasswordUnavailable:'Password recovery isn\'t set up for this installation yet. Ask your administrator.',resetPasswordSetTitle:'Set a new password',resetPasswordSetHint:'Choose a new password for your account.',resetLinkInvalid:'This link is invalid or has expired. Request a new one from the login screen.',resetPasswordDone:'Password updated. You can now sign in with your new password.',linkCloudEmailLabel:'Cloud email',linkCloudEmailHint:'Optional: link this account to a cloud login so it can use password recovery by email and company-protected cloud sync.',linkCloudFailed:'Could not link the cloud account. Check the email and try again.',linkCloudSectionTitle:'Cloud account',linkCloudCurrentPass:'Current password',linkCloudBtn:'Link to cloud',linkCloudOk:'Linked.',linkCloudEmailTaken:'This email already has a cloud account with a different password.',linkCloudEmailTakenHint:'Enter that cloud account\'s own password below, or reset it if you don\'t know it.',linkCloudExistingPass:'Cloud account password',linkCloudTryExistingBtn:'Use this password',
cashSale:'Cash sale',netParts:'Net parts',netLabor:'Net labor',vat19:'VAT 19%',
dash:'Today',todayBoard:'Today',carsInShop:'Cars in shop',openJobs:'Open jobs',todayAppts:'Appointments today',lowStock:'Low stock',sales:'Sales',netApprox:'Approx. net',
stockAlert:'Stock alert',maintDue:'Service due',
vatReport:'VAT report (19%)',backupWarn:'No backup exported for more than a day. Settings → Export backup.',legalGaps:'Invoice legal fields missing',checkFields:'Check fields before save',
todayCars:'Today / active jobs',todayApptsTitle:'Appointments today',
noCarsInShop:'No vehicles in the shop now.',noApptsToday:'No appointments today.',
openBtn:'Open',stInProgress:'In progress',stWaitParts:'Waiting for parts',
stConfirmed:'Confirmed',stIntake:'Check-in',stDiag:'Diagnosis',stWorking:'Working',
stDone:'Completed',stClosed:'Closed',
customers:'Customers',vehicles:'Vehicles',repairs:'Repair orders',appointments:'Appointments',
estimates:'Quotes',invoices:'Invoices & cash sale',purchases:'Purchases',inventory:'Inventory & parts',
employees:'Staff & payroll',expenses:'Expenses',journal:'Journal',reports:'Reports',integrations:'Integrations',
audit:'Activity log',settings:'Settings',help:'Help',search:'Search: plate / customer / part / job',
save:'Save',cancel:'Cancel',print:'Print',pdf:'PDF',email:'Email',whatsapp:'WhatsApp',
printList:'Print list',pdfList:'PDF list',
name:'Name / company',phone:'Phone',taxId:'Tax ID',address:'Address',cars:'Vehicles',action:'Action',
edit:'Edit',newInvoice:'New invoice',invoicesOf:'Invoices',preview:'Preview',del:'Delete',
invoiceNo:'Number',type:'Type',vehicle:'Vehicle',total:'Total',payment:'Payment',design:'Actions',
newCustomer:'New customer',newVehicle:'Add vehicle',newRepair:'New repair order',newAppt:'New appointment',
studio:'Developer studio',shopAdmin:'Shop',supplierOrders:'Supplier orders',todayShort:'Today',ordersShort:'Jobs',carsShort:'Cars',apptShort:'Dates',invShort:'Invoices',
confirmDelInv:'Delete invoice',invDeleted:'Invoice deleted',invMissing:'Invoice not found',
allInvoices:'All invoices',createInvoice:'+ New invoice',
editCustomer:'Edit customer',customerType:'Customer type',person:'Person',company:'Company',
contact:'Name / contact',companyName:'Company name',custNo:'Customer no.',
custVehicle:'Customer vehicle',plate:'Plate',vinLbl:'VIN (Enter to load data)',
kbaKey:'KBA key',make:'Make',model:'Model',year:'Year',km:'Mileage',
needName:'Enter customer or company name',noPhoto:'No photo',openCam:'Open camera',
savePhoto:'Save photo',pickPhoto:'Choose a photo first',photoSaved:'Vehicle photo saved',
addVehicle:'Add vehicle',customer:'Customer',displacement:'Displacement (cm³)',
fuel:'Fuel',powerKw:'Power (kW)',engineCode:'Engine code',paintCode:'Color code',gearboxCode:'Gearbox code',brakeCodeFront:'Brake code front',brakeCodeRear:'Brake code rear',
nextService:'Next service at km',partsCat:'Parts catalog',
editInvoice:'Edit invoice',createInv:'New invoice',payMethod:'Payment method',
payOpen:'Open',payCash:'Cash',payCard:'Card',payBank:'Bank transfer',
taxPct:'VAT %',discount:'Discount €',invLines:'Invoice lines',
kindParts:'Parts',kindLabor:'Labor',sku:'Part no.',desc:'Description',
qty:'Qty',price:'Price',noVehicle:'No vehicle / direct sale',
prev:'Previous',next:'Next',cancelBtn:'Cancel',
font:'Font size',language:'Program language',hourly:'Labor hourly rate €',wsPhone:'Workshop / WhatsApp phone',
invoiceNote:'Invoices stay in German when the active company is in Germany.',
saved:'Saved',backup:'Export backup',sync:'Sync from cloud',reset:'Reset demo data'},
de:{positions:'Positionen',quickEntry:'Schnellerfassung',colPos:'Pos',colArt:'Art',colQty:'Menge',colPrice:'E-Preis',colSum:'Summe',colVat:'MwSt.',orderNo:'Bestellnummer',apply:'Übernehmen',henryHint:'Nummer eingeben und Enter.',catalog:'Katalog',pasteHint:'Zeilen einfügen',paste:'Einfügen',laborDefault:'Arbeitswert',app:'Werkivo',tag:'WERKSTATT. DIGITAL. EFFIZIENT.',user:'Benutzername',pass:'Passwort',login:'Anmelden',logout:'Abmelden',setPasswordTitle:'Passwort festlegen',setPasswordFreshHint:'Für dieses Konto ist noch kein Passwort eingerichtet. Legen Sie jetzt eines fest.',setPasswordLegacyHint:'Dieses Konto verwendet noch ein Standardpasswort, das im öffentlichen Quellcode-Verlauf dieser App sichtbar ist. Legen Sie jetzt ein neues fest.',newPassword:'Neues Passwort',newPasswordConfirm:'Neues Passwort bestätigen',setPasswordTooShort:'Das Passwort muss mindestens 4 Zeichen haben.',setPasswordMismatch:'Die Passwörter stimmen nicht überein.',setPasswordStillDefault:'Wählen Sie ein anderes Passwort als das alte Standardpasswort.',forgotPassword:'Passwort vergessen?',resetPasswordTitle:'Passwort zurücksetzen',resetPasswordHint:'Geben Sie die mit Ihrem Konto verknüpfte E-Mail-Adresse ein. Wir senden Ihnen einen sicheren Link zum Festlegen eines neuen Passworts.',resetPasswordEmailLabel:'E-Mail',resetPasswordSendBtn:'Link zum Zurücksetzen senden',resetPasswordSentGeneric:'Falls diese E-Mail mit einem Konto verknüpft ist, wurde ein Link zum Zurücksetzen gesendet. Prüfen Sie Ihr Postfach.',resetPasswordUnavailable:'Die Passwort-Wiederherstellung ist für diese Installation noch nicht eingerichtet. Fragen Sie Ihren Administrator.',resetPasswordSetTitle:'Neues Passwort festlegen',resetPasswordSetHint:'Wählen Sie ein neues Passwort für Ihr Konto.',resetLinkInvalid:'Dieser Link ist ungültig oder abgelaufen. Fordern Sie auf dem Anmeldebildschirm einen neuen an.',resetPasswordDone:'Passwort aktualisiert. Sie können sich jetzt mit dem neuen Passwort anmelden.',linkCloudEmailLabel:'Cloud-E-Mail',linkCloudEmailHint:'Optional: Dieses Konto mit einem Cloud-Login verknüpfen, um Passwort-Wiederherstellung per E-Mail und firmengeschützte Cloud-Synchronisierung zu nutzen.',linkCloudFailed:'Cloud-Konto konnte nicht verknüpft werden. E-Mail prüfen und erneut versuchen.',linkCloudSectionTitle:'Cloud-Konto',linkCloudCurrentPass:'Aktuelles Passwort',linkCloudBtn:'Mit Cloud verknüpfen',linkCloudOk:'Verknüpft.',linkCloudEmailTaken:'Diese E-Mail hat bereits ein Cloud-Konto mit einem anderen Passwort.',linkCloudEmailTakenHint:'Geben Sie unten das Passwort dieses Cloud-Kontos ein, oder setzen Sie es zurück, falls unbekannt.',linkCloudExistingPass:'Passwort des Cloud-Kontos',linkCloudTryExistingBtn:'Dieses Passwort verwenden',
cashSale:'Barverkauf',netParts:'Netto Teile',netLabor:'Netto Leistungen',vat19:'MwSt. 19%',
dash:'Heute',todayBoard:'Heute',carsInShop:'Fahrzeuge in der Werkstatt',openJobs:'Offene Aufträge',todayAppts:'Termine heute',lowStock:'Lagerengpass',sales:'Umsatz',netApprox:'Näherungsweise Netto',
stockAlert:'Lagerhinweis',maintDue:'Fällige Wartung',
vatReport:'USt-Bericht (19%)',backupWarn:'Seit über einem Tag kein Backup. Einstellungen → Backup exportieren.',legalGaps:'Pflichtangaben auf der Rechnung fehlen',checkFields:'Bitte Felder vor dem Speichern prüfen',
todayCars:'Heute / aktive Aufträge',todayApptsTitle:'Termine heute',
noCarsInShop:'Keine Fahrzeuge in der Werkstatt.',noApptsToday:'Keine Termine heute.',
openBtn:'Öffnen',stInProgress:'In Arbeit',stWaitParts:'Wartet auf Teile',
stConfirmed:'Bestätigt',stIntake:'Annahme',stDiag:'Diagnose',stWorking:'In Arbeit',
stDone:'Fertig',stClosed:'Abgeschlossen',
customers:'Kunden',vehicles:'Fahrzeuge',repairs:'Reparaturaufträge',appointments:'Termine',
estimates:'Kostenvoranschläge',invoices:'Rechnungen & Barverkauf',purchases:'Einkäufe',inventory:'Lager & Teile',
employees:'Mitarbeiter & Lohn',expenses:'Ausgaben',journal:'Buchungsjournal',reports:'Berichte',integrations:'Integrationen',
audit:'Aktivitätsprotokoll',settings:'Einstellungen',help:'Hilfe',search:'Suche: Kennzeichen / Kunde / Teil / Auftrag',
save:'Speichern',cancel:'Abbrechen',print:'Drucken',pdf:'PDF',email:'E-Mail',whatsapp:'WhatsApp',
printList:'Liste drucken',pdfList:'Liste als PDF',
name:'Name / Firma',phone:'Telefon',taxId:'USt-IdNr.',address:'Adresse',cars:'Fahrzeuge',action:'Aktion',
edit:'Bearbeiten',newInvoice:'Neue Rechnung',invoicesOf:'Rechnungen',preview:'Vorschau',del:'Löschen',
invoiceNo:'Nummer',type:'Art',vehicle:'Fahrzeug',total:'Gesamt',payment:'Zahlung',design:'Aktionen',
newCustomer:'Neuer Kunde',newVehicle:'Fahrzeug hinzufügen',newRepair:'Neuer Auftrag',newAppt:'Neuer Termin',
studio:'Entwicklerstudio',shopAdmin:'Shop',supplierOrders:'Lieferantenbestellungen',todayShort:'Heute',ordersShort:'Aufträge',carsShort:'Autos',apptShort:'Termine',invShort:'Rechnungen',
confirmDelInv:'Rechnung löschen',invDeleted:'Rechnung gelöscht',invMissing:'Rechnung nicht gefunden',
allInvoices:'Alle Rechnungen',createInvoice:'+ Neue Rechnung',
editCustomer:'Kunde bearbeiten',customerType:'Kundentyp',person:'Privat',company:'Firma',
contact:'Name / Ansprechpartner',companyName:'Firmenname',custNo:'Kundennummer',
custVehicle:'Kundenfahrzeug',plate:'Kennzeichen',vinLbl:'FIN (Enter lädt Daten)',
kbaKey:'KBA-Schlüssel',make:'Marke',model:'Modell',year:'Baujahr',km:'Kilometerstand',
needName:'Name oder Firma eingeben',noPhoto:'Kein Foto',openCam:'Kamera öffnen',
savePhoto:'Foto speichern',pickPhoto:'Zuerst ein Foto wählen',photoSaved:'Fahrzeugfoto gespeichert',
addVehicle:'Fahrzeug anlegen',customer:'Kunde',displacement:'Hubraum (cm³)',
fuel:'Kraftstoff',powerKw:'Leistung (kW)',engineCode:'Motorcode',paintCode:'Farbcode',gearboxCode:'Getriebecode',brakeCodeFront:'Bremsencode vorne',brakeCodeRear:'Bremsencode hinten',
nextService:'Nächste Wartung bei km',partsCat:'Teilekatalog',
editInvoice:'Rechnung bearbeiten',createInv:'Neue Rechnung',payMethod:'Zahlungsart',
payOpen:'Offen',payCash:'Bar',payCard:'Karte',payBank:'Überweisung',
taxPct:'MwSt. %',discount:'Rabatt €',invLines:'Rechnungspositionen',
kindParts:'Ersatzteile',kindLabor:'Arbeitslohn',sku:'Art.-Nr.',desc:'Bezeichnung',
qty:'Menge',price:'Preis',noVehicle:'Kein Fahrzeug / Barverkauf',
prev:'Zurück',next:'Weiter',cancelBtn:'Abbrechen',
font:'Schriftgröße',language:'Programmsprache',hourly:'Stundensatz €',wsPhone:'Werkstatt / WhatsApp',
invoiceNote:'Rechnungen bleiben auf Deutsch, wenn die aktive Firma in Deutschland ist.',
saved:'Gespeichert',backup:'Backup exportieren',sync:'Aus Cloud synchronisieren',reset:'Demodaten löschen'},
ar:{positions:'البنود',quickEntry:'إدخال سريع',colPos:'م',colArt:'النوع',colQty:'العدد',colPrice:'السعر',colSum:'المجموع',colVat:'الضريبة',orderNo:'رقم القطعة',apply:'اعتماد',henryHint:'اكتب الرقم واضغط Enter.',catalog:'الكتالوج',pasteHint:'لصق الأسطر',paste:'لصق',laborDefault:'أجور عمل',app:'Werkivo',tag:'ورشة. رقمية. فعالة.',user:'اسم المستخدم',pass:'كلمة المرور',login:'دخول',logout:'خروج',setPasswordTitle:'تعيين كلمة مرور',setPasswordFreshHint:'لا توجد كلمة مرور لهذا الحساب بعد. اختر واحدة الآن.',setPasswordLegacyHint:'لا يزال هذا الحساب يستخدم كلمة مرور افتراضية ظاهرة في سجل كود التطبيق العلني. اختر كلمة مرور جديدة الآن.',newPassword:'كلمة المرور الجديدة',newPasswordConfirm:'تأكيد كلمة المرور الجديدة',setPasswordTooShort:'يجب ألا تقل كلمة المرور عن 4 أحرف أو أرقام.',setPasswordMismatch:'كلمتا المرور غير متطابقتين.',setPasswordStillDefault:'اختر كلمة مرور غير الكلمة الافتراضية القديمة.',forgotPassword:'نسيت كلمة المرور؟',resetPasswordTitle:'إعادة تعيين كلمة المرور',resetPasswordHint:'أدخل البريد الإلكتروني المرتبط بحسابك، وسنرسل لك رابطًا آمنًا لتعيين كلمة مرور جديدة.',resetPasswordEmailLabel:'البريد الإلكتروني',resetPasswordSendBtn:'إرسال رابط إعادة التعيين',resetPasswordSentGeneric:'إذا كان هذا البريد مرتبطًا بحساب، فسيصلك رابط لإعادة التعيين. تحقق من بريدك الوارد.',resetPasswordUnavailable:'استعادة كلمة المرور غير مُفعّلة بعد لهذا التثبيت. اسأل المسؤول لديك.',resetPasswordSetTitle:'تعيين كلمة مرور جديدة',resetPasswordSetHint:'اختر كلمة مرور جديدة لحسابك.',resetLinkInvalid:'هذا الرابط غير صالح أو منتهي الصلاحية. اطلب رابطًا جديدًا من شاشة تسجيل الدخول.',resetPasswordDone:'تم تحديث كلمة المرور. يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.',linkCloudEmailLabel:'بريد الحساب السحابي',linkCloudEmailHint:'اختياري: اربط هذا الحساب بتسجيل دخول سحابي لاستخدام استعادة كلمة المرور بالبريد والمزامنة السحابية المحمية حسب الشركة.',linkCloudFailed:'تعذّر ربط الحساب السحابي. تحقق من البريد وحاول مجددًا.',linkCloudSectionTitle:'الحساب السحابي',linkCloudCurrentPass:'كلمة المرور الحالية',linkCloudBtn:'ربط بالسحابة',linkCloudOk:'تم الربط.',linkCloudEmailTaken:'هذا البريد مرتبط مسبقًا بحساب سحابي بكلمة مرور مختلفة.',linkCloudEmailTakenHint:'أدخل كلمة مرور ذلك الحساب السحابي نفسه أدناه، أو أعد تعيينها إن كنت لا تعرفها.',linkCloudExistingPass:'كلمة مرور الحساب السحابي',linkCloudTryExistingBtn:'استخدم هذه الكلمة',
cashSale:'بيع نقدي',netParts:'صافي القطع',netLabor:'صافي الأجور',vat19:'الضريبة 19%',
dash:'الرئيسية',todayBoard:'لوحة اليوم',carsInShop:'سيارات داخل الورشة',openJobs:'أوامر مفتوحة',todayAppts:'مواعيد اليوم',lowStock:'نقص مخزون',sales:'المبيعات',netApprox:'صافي تقريبي',
stockAlert:'تنبيه مخزون',maintDue:'صيانة مستحقة',
vatReport:'تقرير الضريبة (19%)',backupWarn:'لم يتم تصدير البيانات منذ أكثر من يوم. من الإعدادات → نسخ احتياطي.',legalGaps:'نواقص قانونية بالفاتورة',checkFields:'راجع الخانات قبل الحفظ',
todayCars:'سيارات اليوم / الأوامر النشطة',todayApptsTitle:'مواعيد اليوم',
noCarsInShop:'لا توجد سيارات داخل الورشة الآن.',noApptsToday:'لا مواعيد اليوم.',
openBtn:'فتح',stInProgress:'قيد التنفيذ',stWaitParts:'انتظار قطع',
stConfirmed:'مؤكد',stIntake:'استلام',stDiag:'تشخيص',stWorking:'جاري العمل',
stDone:'منجز',stClosed:'مغلق',
customers:'العملاء',vehicles:'السيارات',repairs:'أوامر الإصلاح',appointments:'المواعيد',
estimates:'عروض الأسعار',invoices:'الفواتير والبيع النقدي',purchases:'المشتريات',inventory:'المخزون وقطع الغيار',
employees:'الموظفون والرواتب',expenses:'المصاريف',journal:'دفتر اليومية',reports:'التقارير',integrations:'التكاملات',
audit:'سجل النشاط',settings:'الإعدادات',help:'مساعدة',search:'بحث: لوحة / زبون / قطعة / أمر',
save:'حفظ',cancel:'إلغاء',print:'طباعة',pdf:'PDF',email:'إيميل',whatsapp:'واتساب',
printList:'طباعة القائمة',pdfList:'PDF القائمة',
name:'الاسم / الشركة',phone:'الهاتف',taxId:'الرقم الضريبي',address:'العنوان',cars:'السيارات',action:'إجراء',
edit:'تعديل',newInvoice:'فاتورة جديدة',invoicesOf:'فواتير',preview:'معاينة',del:'حذف',
invoiceNo:'رقم',type:'النوع',vehicle:'السيارة',total:'الإجمالي',payment:'الدفع',design:'إجراء',
newCustomer:'عميل جديد',newVehicle:'إضافة سيارة',newRepair:'أمر إصلاح جديد',newAppt:'موعد جديد',
studio:'استوديو التطوير',shopAdmin:'المتجر',supplierOrders:'طلبات الموردين',todayShort:'اليوم',ordersShort:'الأوامر',carsShort:'سيارات',apptShort:'مواعيد',invShort:'فواتير',
confirmDelInv:'حذف الفاتورة',invDeleted:'تم حذف الفاتورة',invMissing:'الفاتورة غير موجودة',
allInvoices:'كل الفواتير',createInvoice:'+ إنشاء فاتورة',
editCustomer:'تعديل عميل',customerType:'نوع العميل',person:'شخص',company:'شركة',
contact:'الاسم / جهة الاتصال',companyName:'اسم الشركة',custNo:'رقم العميل',
custVehicle:'سيارة العميل',plate:'اللوحة',vinLbl:'VIN (Enter لجلب البيانات)',
kbaKey:'مفتاح KBA',make:'الماركة',model:'الموديل',year:'السنة',km:'الكيلومتر',
needName:'أدخل اسم العميل أو اسم الشركة',noPhoto:'لا صورة',openCam:'فتح الكاميرا',
savePhoto:'حفظ الصورة',pickPhoto:'اختر صورة أولاً',photoSaved:'تم حفظ صورة السيارة',
addVehicle:'إضافة سيارة',customer:'العميل',displacement:'سعة المحرك (cm³)',
fuel:'نوع الوقود',powerKw:'قوة المحرك (kW)',engineCode:'كود المحرك',paintCode:'كود اللون',gearboxCode:'كود ناقل الحركة',brakeCodeFront:'كود الفرامل الأمامية',brakeCodeRear:'كود الفرامل الخلفية',
nextService:'الصيانة القادمة عند كم',partsCat:'كتالوج القطع',
editInvoice:'تعديل فاتورة',createInv:'إنشاء فاتورة',payMethod:'طريقة الدفع',
payOpen:'غير محدد',payCash:'نقدي',payCard:'بطاقة',payBank:'تحويل بنكي',
taxPct:'الضريبة %',discount:'الخصم €',invLines:'بنود الفاتورة',
kindParts:'قطع غيار',kindLabor:'أجور عمالة',sku:'البند',desc:'الوصف',
qty:'العدد',price:'السعر',noVehicle:'بدون سيارة / بيع مباشر',
prev:'السابق',next:'التالي',cancelBtn:'إلغاء',
font:'حجم الخط',language:'لغة البرنامج',hourly:'سعر ساعة العمل €',wsPhone:'هاتف الورشة / واتساب',
invoiceNote:'الفاتورة تبقى بالألمانية إذا كانت الشركة النشطة في ألمانيا.',
saved:'تم الحفظ',backup:'تصدير نسخة احتياطية',sync:'مزامنة من السحابة',reset:'مسح بيانات التجربة'}
};
['es','fr','tr','ru','pl','it','nl','pt','uk','fa','hi','zh','ja','ko'].forEach(code=>{
  if(!window.WP_I18N[code]) window.WP_I18N[code]=Object.assign({}, window.WP_I18N.en);
});
Object.assign(window.WP_I18N.es,{
app:'Werkivo',tag:'TALLER. DIGITAL. EFICIENTE.',user:'Usuario',pass:'Contraseña',login:'Entrar',logout:'Salir',setPasswordTitle:'Establecer contraseña',setPasswordFreshHint:'Esta cuenta aún no tiene contraseña. Elija una ahora.',setPasswordLegacyHint:'Esta cuenta todavía usa una contraseña predeterminada que es pública en el historial del código fuente de esta app. Elija una nueva ahora.',newPassword:'Nueva contraseña',newPasswordConfirm:'Confirmar nueva contraseña',setPasswordTooShort:'La contraseña debe tener al menos 6 caracteres.',setPasswordMismatch:'Las contraseñas no coinciden.',setPasswordStillDefault:'Elija una contraseña distinta de la predeterminada anterior.',forgotPassword:'¿Olvidó su contraseña?',resetPasswordTitle:'Restablecer contraseña',resetPasswordHint:'Introduzca el correo vinculado a su cuenta y le enviaremos un enlace seguro para establecer una nueva contraseña.',resetPasswordEmailLabel:'Correo electrónico',resetPasswordSendBtn:'Enviar enlace de restablecimiento',resetPasswordSentGeneric:'Si ese correo está vinculado a una cuenta, se ha enviado un enlace de restablecimiento. Revise su bandeja de entrada.',resetPasswordUnavailable:'La recuperación de contraseña aún no está configurada para esta instalación. Consulte con su administrador.',resetPasswordSetTitle:'Establecer nueva contraseña',resetPasswordSetHint:'Elija una nueva contraseña para su cuenta.',resetLinkInvalid:'Este enlace no es válido o ha caducado. Solicite uno nuevo desde la pantalla de inicio de sesión.',resetPasswordDone:'Contraseña actualizada. Ya puede iniciar sesión con la nueva contraseña.',linkCloudEmailLabel:'Correo de la nube',linkCloudEmailHint:'Opcional: vincule esta cuenta a un inicio de sesión en la nube para usar la recuperación de contraseña por correo y la sincronización en la nube protegida por empresa.',linkCloudFailed:'No se pudo vincular la cuenta en la nube. Verifique el correo e inténtelo de nuevo.',linkCloudSectionTitle:'Cuenta en la nube',linkCloudCurrentPass:'Contraseña actual',linkCloudBtn:'Vincular a la nube',linkCloudOk:'Vinculado.',
cashSale:'Venta al contado',netParts:'Neto recambios',netLabor:'Neto mano de obra',vat19:'IVA 19%',
dash:'Hoy',todayBoard:'Hoy',carsInShop:'Coches en el taller',openJobs:'Órdenes abiertas',todayAppts:'Citas hoy',lowStock:'Stock bajo',sales:'Ventas',netApprox:'Neto aprox.',
stockAlert:'Aviso de stock',maintDue:'Mantenimiento pendiente',
vatReport:'Informe de IVA (19%)',backupWarn:'Sin copia de seguridad desde hace más de un día. Ajustes → Exportar copia.',
todayCars:'Hoy / órdenes activas',todayApptsTitle:'Citas de hoy',
noCarsInShop:'No hay vehículos en el taller.',noApptsToday:'No hay citas hoy.',
openBtn:'Abrir',stInProgress:'En curso',stWaitParts:'Esperando piezas',
stConfirmed:'Confirmado',stIntake:'Recepción',stDiag:'Diagnóstico',stWorking:'En trabajo',
stDone:'Terminado',stClosed:'Cerrado',stReady:'Listo para entrega',stDelivered:'Entregado',
customers:'Clientes',vehicles:'Vehículos',repairs:'Órdenes de reparación',appointments:'Citas',
estimates:'Presupuestos',invoices:'Facturas y venta al contado',purchases:'Compras',inventory:'Almacén y piezas',
employees:'Personal y nómina',expenses:'Gastos',journal:'Diario',reports:'Informes',integrations:'Integraciones',
audit:'Registro',settings:'Ajustes',search:'Buscar: matrícula / cliente / pieza / orden',
save:'Guardar',cancel:'Cancelar',print:'Imprimir',pdf:'PDF',email:'Correo',whatsapp:'WhatsApp',
printList:'Imprimir lista',pdfList:'Lista PDF',
name:'Nombre / empresa',phone:'Teléfono',taxId:'NIF / IVA',address:'Dirección',cars:'Vehículos',action:'Acción',
edit:'Editar',newInvoice:'Nueva factura',invoicesOf:'Facturas',preview:'Vista previa',del:'Eliminar',
invoiceNo:'Número',type:'Tipo',vehicle:'Vehículo',total:'Total',payment:'Pago',design:'Acciones',
newCustomer:'Nuevo cliente',newVehicle:'Añadir vehículo',newRepair:'Nueva orden',newAppt:'Nueva cita',
studio:'Estudio de desarrollo',shopAdmin:'Tienda',supplierOrders:'Pedidos a proveedores',todayShort:'Hoy',ordersShort:'Órdenes',carsShort:'Coches',apptShort:'Citas',invShort:'Facturas',
confirmDelInv:'Eliminar factura',invDeleted:'Factura eliminada',invMissing:'Factura no encontrada',
allInvoices:'Todas las facturas',createInvoice:'+ Nueva factura',
editCustomer:'Editar cliente',customerType:'Tipo de cliente',person:'Particular',company:'Empresa',
contact:'Nombre / contacto',companyName:'Nombre de empresa',custNo:'N.º cliente',
custVehicle:'Vehículo del cliente',plate:'Matrícula',vinLbl:'VIN (Enter carga datos)',
kbaKey:'Clave KBA',make:'Marca',model:'Modelo',year:'Año',km:'Kilometraje',
needName:'Introduzca nombre o empresa',noPhoto:'Sin foto',openCam:'Abrir cámara',
savePhoto:'Guardar foto',pickPhoto:'Elija una foto primero',photoSaved:'Foto del vehículo guardada',
addVehicle:'Añadir vehículo',customer:'Cliente',displacement:'Cilindrada (cm³)',
fuel:'Combustible',powerKw:'Potencia (kW)',engineCode:'Código motor',paintCode:'Código color',gearboxCode:'Código caja de cambios',brakeCodeFront:'Código frenos delanteros',brakeCodeRear:'Código frenos traseros',
nextService:'Próximo servicio a km',partsCat:'Catálogo de piezas',
editInvoice:'Editar factura',createInv:'Nueva factura',payMethod:'Forma de pago',
payOpen:'Pendiente',payCash:'Efectivo',payCard:'Tarjeta',payBank:'Transferencia',
taxPct:'IVA %',discount:'Descuento €',invLines:'Líneas de factura',
kindParts:'Recambios',kindLabor:'Mano de obra',sku:'N.º art.',desc:'Descripción',
qty:'Cant.',price:'Precio',noVehicle:'Sin vehículo / venta directa',
prev:'Anterior',next:'Siguiente',cancelBtn:'Cancelar',
font:'Tamaño de fuente',language:'Idioma del programa',hourly:'Tarifa horaria €',
invoiceNote:'Las facturas legales de Alemania permanecen en alemán.',
saved:'Guardado',backup:'Exportar copia',sync:'Sincronizar nube',reset:'Borrar datos demo'
});
window.WP_I18N.tr=Object.assign({},window.WP_I18N.de,{
  tag:'ATÖLYE. DİJİTAL. VERİMLİ.',user:'Kullanıcı adı',pass:'Şifre',login:'Giriş',logout:'Çıkış',setPasswordTitle:'Şifre belirle',setPasswordFreshHint:'Bu hesabın henüz şifresi yok. Şimdi bir tane seçin.',setPasswordLegacyHint:'Bu hesap hâlâ, bu uygulamanın herkese açık kaynak kodu geçmişinde görünen varsayılan bir şifre kullanıyor. Şimdi yeni bir şifre seçin.',newPassword:'Yeni şifre',newPasswordConfirm:'Yeni şifreyi onayla',setPasswordTooShort:'Şifre en az 6 karakter olmalı.',setPasswordMismatch:'Şifreler eşleşmiyor.',setPasswordStillDefault:'Eski varsayılandan farklı bir şifre seçin.',forgotPassword:'Şifrenizi mi unuttunuz?',resetPasswordTitle:'Şifreyi sıfırla',resetPasswordHint:'Hesabınıza bağlı e-postayı girin, size yeni bir şifre belirlemeniz için güvenli bir bağlantı gönderelim.',resetPasswordEmailLabel:'E-posta',resetPasswordSendBtn:'Sıfırlama bağlantısı gönder',resetPasswordSentGeneric:'Bu e-posta bir hesaba bağlıysa, sıfırlama bağlantısı gönderildi. Gelen kutunuzu kontrol edin.',resetPasswordUnavailable:'Şifre kurtarma bu kurulum için henüz ayarlanmadı. Yöneticinize sorun.',resetPasswordSetTitle:'Yeni şifre belirle',resetPasswordSetHint:'Hesabınız için yeni bir şifre seçin.',resetLinkInvalid:'Bu bağlantı geçersiz veya süresi dolmuş. Giriş ekranından yeni bir tane isteyin.',resetPasswordDone:'Şifre güncellendi. Artık yeni şifrenizle giriş yapabilirsiniz.',linkCloudEmailLabel:'Bulut e-postası',linkCloudEmailHint:'İsteğe bağlı: bu hesabı bir bulut girişine bağlayarak e-posta ile şifre kurtarma ve şirkete özel bulut senkronizasyonunu kullanın.',linkCloudFailed:'Bulut hesabı bağlanamadı. E-postayı kontrol edip tekrar deneyin.',linkCloudSectionTitle:'Bulut hesabı',linkCloudCurrentPass:'Mevcut şifre',linkCloudBtn:'Buluta bağla',linkCloudOk:'Bağlandı.',
  dash:'Bugün',todayBoard:'Bugün',carsInShop:'Atölyedeki araçlar',openJobs:'Açık işler',todayAppts:'Bugünkü randevular',lowStock:'Düşük stok',sales:'Ciro',
  customers:'Müşteriler',vehicles:'Araçlar',repairs:'İş emirleri',appointments:'Randevular',
  estimates:'Teklifler',invoices:'Faturalar ve peşin satış',purchases:'Alımlar',inventory:'Depo ve parçalar',
  employees:'Personel ve maaş',expenses:'Giderler',journal:'Yevmiye',reports:'Raporlar',settings:'Ayarlar',
  search:'Arama: plaka / müşteri / parça / iş',save:'Kaydet',cancelBtn:'İptal',print:'Yazdır',
  createInvoice:'+ Yeni fatura',cashSale:'Peşin satış',prev:'Geri',language:'Program dili',
  kindParts:'Yedek parça',kindLabor:'İşçilik',payOpen:'Açık',payCash:'Nakit',payCard:'Kart',payBank:'Havale',
  invoiceNote:'Aktif firma Almanya’daysa fatura Almanca basılır.'
});
window.WP_I18N.sr=Object.assign({},window.WP_I18N.de,{
  tag:'RADIONICA. DIGITALNO. EFIKASNO.',user:'Korisničko ime',pass:'Lozinka',login:'Prijava',logout:'Odjava',setPasswordTitle:'Postavi lozinku',setPasswordFreshHint:'Ovaj nalog još uvek nema lozinku. Izaberite je sada.',setPasswordLegacyHint:'Ovaj nalog i dalje koristi podrazumevanu lozinku koja je javna u istoriji izvornog koda ove aplikacije. Izaberite novu sada.',newPassword:'Nova lozinka',newPasswordConfirm:'Potvrdi novu lozinku',setPasswordTooShort:'Lozinka mora imati najmanje 6 karaktera.',setPasswordMismatch:'Lozinke se ne podudaraju.',setPasswordStillDefault:'Izaberite drugu lozinku umesto stare podrazumevane.',forgotPassword:'Zaboravili ste lozinku?',resetPasswordTitle:'Resetuj lozinku',resetPasswordHint:'Unesite email povezan sa vašim nalogom i poslaćemo vam bezbedan link za postavljanje nove lozinke.',resetPasswordEmailLabel:'Email',resetPasswordSendBtn:'Pošalji link za resetovanje',resetPasswordSentGeneric:'Ako je taj email povezan sa nalogom, poslat je link za resetovanje. Proverite vaš inboks.',resetPasswordUnavailable:'Oporavak lozinke još nije podešen za ovu instalaciju. Pitajte vašeg administratora.',resetPasswordSetTitle:'Postavi novu lozinku',resetPasswordSetHint:'Izaberite novu lozinku za vaš nalog.',resetLinkInvalid:'Ovaj link nije važeći ili je istekao. Zatražite novi sa ekrana za prijavu.',resetPasswordDone:'Lozinka je ažurirana. Sada se možete prijaviti novom lozinkom.',linkCloudEmailLabel:'Cloud email',linkCloudEmailHint:'Opciono: povežite ovaj nalog sa cloud nalogom za oporavak lozinke putem email-a i cloud sinhronizaciju zaštićenu po firmi.',linkCloudFailed:'Nije moguće povezati cloud nalog. Proverite email i pokušajte ponovo.',linkCloudSectionTitle:'Cloud nalog',linkCloudCurrentPass:'Trenutna lozinka',linkCloudBtn:'Poveži sa cloud-om',linkCloudOk:'Povezano.',
  dash:'Danas',todayBoard:'Danas',carsInShop:'Vozila u radionici',openJobs:'Otvoreni nalozi',todayAppts:'Termini danas',lowStock:'Niska zaliha',sales:'Promet',
  customers:'Klijenti',vehicles:'Vozila',repairs:'Nalozi',appointments:'Termini',
  estimates:'Ponude',invoices:'Računi i gotovina',purchases:'Nabavke',inventory:'Magacin i delovi',
  employees:'Zaposleni i plata',expenses:'Troškovi',journal:'Dnevnik',reports:'Izveštaji',settings:'Podešavanja',
  search:'Pretraga: tablica / klijent / deo / nalog',save:'Sačuvaj',cancelBtn:'Otkaži',print:'Štampaj',
  createInvoice:'+ Novi račun',cashSale:'Gotovinska prodaja',prev:'Nazad',language:'Jezik programa',
  kindParts:'Rezervni deo',kindLabor:'Rad',payOpen:'Otvoreno',payCash:'Gotovina',payCard:'Kartica',payBank:'Prenos',
  invoiceNote:'Ako je aktivna firma u Nemačkoj, račun ostaje na nemačkom.'
});
window.WP_I18N.ru=Object.assign({},window.WP_I18N.de,{
  tag:'МАСТЕРСКАЯ. ЦИФРОВО. ЭФФЕКТИВНО.',user:'Логин',pass:'Пароль',login:'Вход',logout:'Выход',setPasswordTitle:'Установить пароль',setPasswordFreshHint:'У этой учётной записи ещё нет пароля. Выберите его сейчас.',setPasswordLegacyHint:'Эта учётная запись всё ещё использует пароль по умолчанию, который виден в публичной истории исходного кода приложения. Выберите новый пароль сейчас.',newPassword:'Новый пароль',newPasswordConfirm:'Подтвердите новый пароль',setPasswordTooShort:'Пароль должен содержать не менее 6 символов.',setPasswordMismatch:'Пароли не совпадают.',setPasswordStillDefault:'Выберите пароль, отличный от старого по умолчанию.',forgotPassword:'Забыли пароль?',resetPasswordTitle:'Сброс пароля',resetPasswordHint:'Введите email, связанный с вашей учётной записью, и мы отправим безопасную ссылку для установки нового пароля.',resetPasswordEmailLabel:'Email',resetPasswordSendBtn:'Отправить ссылку для сброса',resetPasswordSentGeneric:'Если этот email связан с учётной записью, ссылка для сброса отправлена. Проверьте почту.',resetPasswordUnavailable:'Восстановление пароля ещё не настроено для этой установки. Обратитесь к администратору.',resetPasswordSetTitle:'Установить новый пароль',resetPasswordSetHint:'Выберите новый пароль для вашей учётной записи.',resetLinkInvalid:'Эта ссылка недействительна или истекла. Запросите новую на экране входа.',resetPasswordDone:'Пароль обновлён. Теперь вы можете войти с новым паролем.',linkCloudEmailLabel:'Облачная почта',linkCloudEmailHint:'Необязательно: свяжите эту учётную запись с облачным входом для восстановления пароля по email и защищённой по компании облачной синхронизации.',linkCloudFailed:'Не удалось привязать облачную учётную запись. Проверьте email и попробуйте снова.',linkCloudSectionTitle:'Облачная учётная запись',linkCloudCurrentPass:'Текущий пароль',linkCloudBtn:'Привязать к облаку',linkCloudOk:'Привязано.',
  dash:'Сегодня',todayBoard:'Сегодня',carsInShop:'Авто в цехе',openJobs:'Открытые заказы',todayAppts:'Записи на сегодня',lowStock:'Мало на складе',sales:'Оборот',
  customers:'Клиенты',vehicles:'Автомобили',repairs:'Заказ-наряды',appointments:'Записи',
  estimates:'Сметы',invoices:'Счета и наличные',purchases:'Закупки',inventory:'Склад и запчасти',
  employees:'Сотрудники и зарплата',expenses:'Расходы',journal:'Журнал',reports:'Отчёты',settings:'Настройки',
  search:'Поиск: номер / клиент / деталь / заказ',save:'Сохранить',cancelBtn:'Отмена',print:'Печать',
  createInvoice:'+ Новый счёт',cashSale:'Наличная продажа',prev:'Назад',language:'Язык программы',
  kindParts:'Запчасть',kindLabor:'Работа',payOpen:'Открыто',payCash:'Наличные',payCard:'Карта',payBank:'Перевод',
  invoiceNote:'Если фирма в Германии, счёт печатается по-немецки.'
});
window.WP_I18N.pl=Object.assign({},window.WP_I18N.de,{
  tag:'WARSZTAT. CYFROWO. EFEKTYWNIE.',user:'Użytkownik',pass:'Hasło',login:'Zaloguj',logout:'Wyloguj',setPasswordTitle:'Ustaw hasło',setPasswordFreshHint:'To konto nie ma jeszcze hasła. Wybierz je teraz.',setPasswordLegacyHint:'To konto nadal używa domyślnego hasła, które jest widoczne w publicznej historii kodu źródłowego tej aplikacji. Wybierz teraz nowe.',newPassword:'Nowe hasło',newPasswordConfirm:'Potwierdź nowe hasło',setPasswordTooShort:'Hasło musi mieć co najmniej 6 znaków.',setPasswordMismatch:'Hasła nie są identyczne.',setPasswordStillDefault:'Wybierz inne hasło niż stare domyślne.',forgotPassword:'Nie pamiętasz hasła?',resetPasswordTitle:'Resetuj hasło',resetPasswordHint:'Wpisz adres e-mail powiązany z Twoim kontem, a wyślemy bezpieczny link do ustawienia nowego hasła.',resetPasswordEmailLabel:'E-mail',resetPasswordSendBtn:'Wyślij link resetujący',resetPasswordSentGeneric:'Jeśli ten adres e-mail jest powiązany z kontem, link resetujący został wysłany. Sprawdź skrzynkę odbiorczą.',resetPasswordUnavailable:'Odzyskiwanie hasła nie jest jeszcze skonfigurowane dla tej instalacji. Zapytaj administratora.',resetPasswordSetTitle:'Ustaw nowe hasło',resetPasswordSetHint:'Wybierz nowe hasło dla swojego konta.',resetLinkInvalid:'Ten link jest nieprawidłowy lub wygasł. Poproś o nowy na ekranie logowania.',resetPasswordDone:'Hasło zaktualizowane. Możesz teraz zalogować się nowym hasłem.',linkCloudEmailLabel:'E-mail chmury',linkCloudEmailHint:'Opcjonalnie: połącz to konto z logowaniem w chmurze, aby korzystać z odzyskiwania hasła przez e-mail i synchronizacji w chmurze chronionej według firmy.',linkCloudFailed:'Nie udało się połączyć konta w chmurze. Sprawdź e-mail i spróbuj ponownie.',linkCloudSectionTitle:'Konto w chmurze',linkCloudCurrentPass:'Obecne hasło',linkCloudBtn:'Połącz z chmurą',linkCloudOk:'Połączono.',
  dash:'Dziś',todayBoard:'Dziś',carsInShop:'Auta w warsztacie',openJobs:'Otwarte zlecenia',todayAppts:'Terminy dziś',lowStock:'Niski stan',sales:'Obrót',
  customers:'Klienci',vehicles:'Pojazdy',repairs:'Zlecenia',appointments:'Terminy',
  estimates:'Oferty',invoices:'Faktury i sprzedaż gotówkowa',purchases:'Zakupy',inventory:'Magazyn i części',
  employees:'Pracownicy i płace',expenses:'Koszty',journal:'Dziennik',reports:'Raporty',settings:'Ustawienia',
  search:'Szukaj: tablica / klient / część / zlecenie',save:'Zapisz',cancelBtn:'Anuluj',print:'Drukuj',
  createInvoice:'+ Nowa faktura',cashSale:'Sprzedaż gotówkowa',prev:'Wstecz',language:'Język programu',
  kindParts:'Część',kindLabor:'Robocizna',payOpen:'Otwarte',payCash:'Gotówka',payCard:'Karta',payBank:'Przelew',
  invoiceNote:'Gdy firma jest w Niemczech, faktura zostaje po niemiecku.'
});

window.WP_INV_DE = {
  invoice:'Rechnung', invoices:'Rechnungsliste', number:'Rechnungsnr.', date:'Datum', customer:'Kunde',
  vehicle:'Fahrzeug', plate:'Kennzeichen', type:'Art', net:'Netto', tax:'MwSt.', total:'Gesamt',
  payment:'Zahlungsart', cash:'Barverkauf', item:'Position', qty:'Menge', price:'Einzelpreis',
  workshop:'Werkstatt', page:'Seite', thanks:'Vielen Dank für Ihr Vertrauen.',
  unpaid:'offen', paid:'bezahlt', labor:'Arbeitslohn', parts:'Ersatzteile'
};

(function(){
  const extra={
    en:{
      noData:'No data yet.',noResults:'No results',records:'records',showing:'Showing',of:'of',
      searchResults:'Search results',photo:'Photo',noPhoto:'No photo',savePhoto:'Save photo',
      photoSaved:'Photo saved',carMissing:'Vehicle not found',photoFail:'Could not save photo',
      takeOrUploadPhoto:'Take or upload a vehicle photo after saving the data',
      openCam:'Open camera',loginBlocked:'Too many attempts. Refresh the page shortly.',
      loginBad:'Incorrect username or password',newWorkshop:'New workshop',
      email:'Email',date:'Date',time:'Time',status:'Status',note:'Note',tech:'Technician',
      hours:'Hours',qty:'Qty',skuCol:'Part no.',buy:'Buy',sell:'Sell',minQty:'Min. qty',
      inStock:'In stock',shortStock:'Low',underMin:'Below minimum',
      newPart:'New part',newEmployee:'New employee',roleJob:'Role',salary:'Salary',
      newExpense:'New expense',scanBill:'Scan receipt',amount:'Amount',category:'Category',
      statement:'Description',newEntry:'New entry',account:'Account',debit:'Debit',credit:'Credit',
      sales:'Sales',costsPurch:'Expenses + purchases',approxDiff:'Approximate difference',
      unpaidInvoices:'Unpaid invoices',hoursLogged:'Logged labor hours',topParts:'Most used parts',
      customerDebts:'Customer debts',noDebts:'No open debts.',
      listCustomers:'Customer list',listVehicles:'Vehicle list',listPurchases:'Purchase list',
      listInventory:'Inventory list',report:'Report',purchaseInv:'Purchase invoice',
      supplier:'Supplier',invNum:'Invoice no.',
      repairOrders:'Repair orders',manualOrder:'Manual order',scanSchein:'Scan registration',
      scanScheinOpen:'Scan registration and open job',noOrders:'No repair orders yet.',
      jobCard:'Job card',back:'Back',saveKm:'Save mileage',complaint:'Complaint',work:'Work',
      fuel:'Fuel',jobsList:'Jobs',issuePart:'Issue part from stock',issue:'Issue',
      labor:'Labor',parts:'Parts',photosBA:'Photos before / after',before:'Before',after:'After',
      toInvoice:'Convert to invoice',waReady:'WhatsApp ready',editOrder:'Edit repair order',
      newOrder:'New repair order',saveEdit:'Save changes',createOrder:'Create job',
      orderMissing:'Job not found',kmNow:'Current mileage',
      fuelEmpty:'Empty',fuelQ:'1/4',fuelH:'1/2',fuelF:'Full',
      jobsOnePerLine:'Jobs (one per line)',partsLineFmt:'Parts: SKU|name|qty|price (one per line)',
      appointmentsTitle:'Appointments',newApptBtn:'+ New appointment',convertJob:'Convert to job',
      converted:'Converted',apptMissing:'Appointment not found',
      clash:'Conflict: same technician and time already booked',
      createQuote:'Create quote',partsCol:'Parts',laborCol:'Labor',discount:'Discount',tax:'VAT',
      quoteFee:'Quote fee',
      stReady:'Ready for pickup',stDelivered:'Delivered',
      activeWs:'Active workshop',wsOnly:'Every invoice and stock item belongs to this workshop only.',
      langHint:'The interface changes immediately. Printed invoices stay German for DE companies.',
      invAddr:'Workshop address on invoice',invTpl:'Invoice template',
      tplShop:'Workshop — current invoice style',tplModern:'Modern — black & gold',
      tplClassic:'Classic — blue frame',tplAtelier:'Atelier — wide header',
      brandName:'Trade name',legalName:'Legal name on invoice',payDays:'Payment term (days)',
      paper:'Paper',margins:'Print margins',printColors:'Print colors',
      marginTight:'Tight 6 mm',marginDef:'Default 8 mm',marginNorm:'Normal 12 mm',
      colorYes:'Color (black/gold)',colorNo:'Black & white',
      bank:'Bank',invEmail:'Invoice email',ownerGf:'Managing director',
      newPass:'New password for your account',passUnchanged:'Leave empty to keep current password',
      integrationsTitle:'Integrations',auditTitle:'Activity log',when:'Time',userCol:'User',
      actionCol:'Action',detailCol:'Details',
      journalTitle:'Journal',reportsTitle:'Reports',
      expensesTitle:'Expenses',employeesTitle:'Staff & payroll',
      inventoryTitle:'Inventory & parts',
      readAdd:'Read and add',readingInv:'Reading invoice...',
      pickBillFirst:'Choose or photograph the receipt first',
      expenseAdded:'Expense added',errGeneric:'An error occurred',
      camDenied:'Camera permission denied',shotOk:'Photo captured',
      pdfOk:'PDF created',pdfFail:'Could not create PDF',pdfWait:'Preparing PDF...',
      printFail:'Could not open printer',
      workshopAdded:'Workshop added — complete legal data in Settings',
      needWsName:'Enter a workshop name',
      resetAsk:'Delete all local data?',synced:'Synced',syncing:'Syncing...',
      exported:'Exported',
      hoursShort:'h'
    },
    de:{
      noData:'Noch keine Daten.',noResults:'Keine Treffer',records:'Datensätze',showing:'Anzeige',of:'von',
      searchResults:'Suchergebnisse',photo:'Foto',noPhoto:'Kein Foto',savePhoto:'Foto speichern',
      photoSaved:'Foto gespeichert',carMissing:'Fahrzeug nicht gefunden',photoFail:'Foto konnte nicht gespeichert werden',
      takeOrUploadPhoto:'Fahrzeugfoto nach dem Speichern aufnehmen oder hochladen',
      openCam:'Kamera öffnen',loginBlocked:'Zu viele Versuche. Seite in Kürze neu laden.',
      loginBad:'Benutzername oder Passwort falsch',newWorkshop:'Neue Werkstatt',
      email:'E-Mail',date:'Datum',time:'Uhrzeit',status:'Status',note:'Notiz',tech:'Techniker',
      hours:'Stunden',qty:'Menge',skuCol:'Art.-Nr.',buy:'EK',sell:'VK',minQty:'Mindestbestand',
      inStock:'Vorrätig',shortStock:'Knapp',underMin:'Unter Mindestbestand',
      newPart:'Neues Teil',newEmployee:'Neuer Mitarbeiter',roleJob:'Funktion',salary:'Gehalt',
      newExpense:'Neue Ausgabe',scanBill:'Beleg scannen',amount:'Betrag',category:'Kategorie',
      statement:'Bezeichnung',newEntry:'Neuer Buchungssatz',account:'Konto',debit:'Soll',credit:'Haben',
      sales:'Umsatz',costsPurch:'Ausgaben + Einkäufe',approxDiff:'Ungefährer Saldo',
      unpaidInvoices:'Offene Rechnungen',hoursLogged:'Erfasste Arbeitsstunden',topParts:'Meistgenutzte Teile',
      customerDebts:'Kundenforderungen',noDebts:'Keine offenen Forderungen.',
      listCustomers:'Kundenliste',listVehicles:'Fahrzeugliste',listPurchases:'Einkaufsliste',
      listInventory:'Lagerliste',report:'Bericht',purchaseInv:'Einkaufsbeleg',
      supplier:'Lieferant',invNum:'Belegnr.',
      repairOrders:'Reparaturaufträge',manualOrder:'Manueller Auftrag',scanSchein:'Fahrzeugschein scannen',
      scanScheinOpen:'Schein scannen und Auftrag öffnen',noOrders:'Noch keine Aufträge.',
      jobCard:'Auftragskarte',back:'Zurück',saveKm:'km speichern',complaint:'Kundenangabe',work:'Arbeit',
      fuel:'Kraftstoff',jobsList:'Arbeiten',issuePart:'Teil aus Lager entnehmen',issue:'Entnehmen',
      labor:'Lohn',parts:'Teile',photosBA:'Fotos vorher / nachher',before:'Vorher',after:'Nachher',
      toInvoice:'In Rechnung wandeln',waReady:'WhatsApp fertig',editOrder:'Auftrag bearbeiten',
      newOrder:'Neuer Auftrag',saveEdit:'Änderung speichern',createOrder:'Auftrag anlegen',
      orderMissing:'Auftrag nicht gefunden',kmNow:'Aktueller Kilometerstand',
      fuelEmpty:'Leer',fuelQ:'1/4',fuelH:'1/2',fuelF:'Voll',
      jobsOnePerLine:'Arbeiten (eine je Zeile)',partsLineFmt:'Teile: SKU|Name|Menge|Preis (eine je Zeile)',
      appointmentsTitle:'Termine',newApptBtn:'+ Neuer Termin',convertJob:'In Auftrag wandeln',
      converted:'Übernommen',apptMissing:'Termin nicht gefunden',
      clash:'Konflikt: gleicher Techniker zur gleichen Zeit',
      createQuote:'Kostenvoranschlag erstellen',partsCol:'Teile',laborCol:'Lohn',discount:'Rabatt',tax:'MwSt.',
      quoteFee:'KV-Gebühr',
      stReady:'Abholbereit',stDelivered:'Ausgeliefert',
      activeWs:'Aktive Werkstatt',wsOnly:'Jede Rechnung und jeder Lagerartikel gehört nur zu dieser Werkstatt.',
      langHint:'Die Oberfläche wechselt sofort. Gedruckte Rechnungen bleiben bei DE-Firmen auf Deutsch.',
      invAddr:'Adresse auf der Rechnung',invTpl:'Rechnungsvorlage',
      tplShop:'Werkstatt — aktuelles Layout',tplModern:'Modern — Schwarz/Gold',
      tplClassic:'Klassisch — blauer Rahmen',tplAtelier:'Atelier — breite Kopfzeile',
      brandName:'Handelsname',legalName:'Rechtsname auf der Rechnung',payDays:'Zahlungsziel (Tage)',
      paper:'Papier',margins:'Druckränder',printColors:'Druckfarben',
      marginTight:'Eng 6 mm',marginDef:'Standard 8 mm',marginNorm:'Normal 12 mm',
      colorYes:'Farbe (Schwarz/Gold)',colorNo:'Schwarzweiß',
      bank:'Bank',invEmail:'Rechnungs-E-Mail',ownerGf:'Geschäftsführer',
      newPass:'Neues Passwort für Ihr Konto',passUnchanged:'Leer lassen = unverändert',
      integrationsTitle:'Integrationen',auditTitle:'Aktivitätsprotokoll',when:'Zeit',userCol:'Benutzer',
      actionCol:'Aktion',detailCol:'Details',
      journalTitle:'Buchungsjournal',reportsTitle:'Berichte',
      expensesTitle:'Ausgaben',employeesTitle:'Mitarbeiter & Lohn',
      inventoryTitle:'Lager & Teile',
      readAdd:'Lesen und hinzufügen',readingInv:'Beleg wird gelesen...',
      pickBillFirst:'Zuerst Beleg wählen oder fotografieren',
      expenseAdded:'Ausgabe hinzugefügt',errGeneric:'Ein Fehler ist aufgetreten',
      camDenied:'Kamerazugriff verweigert',shotOk:'Foto aufgenommen',
      pdfOk:'PDF erstellt',pdfFail:'PDF konnte nicht erstellt werden',pdfWait:'PDF wird vorbereitet...',
      printFail:'Drucker konnte nicht geöffnet werden',
      workshopAdded:'Werkstatt angelegt — Rechtsdaten unter Einstellungen ergänzen',
      needWsName:'Werkstattname eingeben',
      resetAsk:'Alle lokalen Daten löschen?',synced:'Synchronisiert',syncing:'Synchronisiere...',
      exported:'Exportiert',
      hoursShort:'Std.'
    },
    ar:{
      noData:'لا توجد بيانات بعد.',noResults:'لا نتائج',records:'سجل',showing:'عرض',of:'من',
      searchResults:'نتائج البحث',photo:'صورة',noPhoto:'لا صورة',savePhoto:'حفظ الصورة',
      photoSaved:'تم حفظ الصورة',carMissing:'السيارة غير موجودة',photoFail:'تعذر حفظ الصورة',
      takeOrUploadPhoto:'التقط أو ارفع صورة السيارة بعد تسجيل البيانات',
      openCam:'فتح الكاميرا',loginBlocked:'تم إيقاف المحاولة مؤقتاً. حدّث الصفحة بعد قليل.',
      loginBad:'بيانات الدخول غير صحيحة',newWorkshop:'ورشة جديدة',
      email:'إيميل',date:'التاريخ',time:'الوقت',status:'حالة',note:'ملاحظة',tech:'الفني',
      hours:'ساعات',qty:'الكمية',skuCol:'رقم القطعة',buy:'شراء',sell:'بيع',minQty:'الحد الأدنى',
      inStock:'متوفر',shortStock:'نقص',underMin:'تحت الحد الأدنى',
      newPart:'قطعة جديدة',newEmployee:'موظف جديد',roleJob:'الوظيفة',salary:'الراتب',
      newExpense:'مصروف جديد',scanBill:'تصوير فاتورة',amount:'المبلغ',category:'الفئة',
      statement:'البيان',newEntry:'قيد جديد',account:'الحساب',debit:'مدين',credit:'دائن',
      sales:'المبيعات',costsPurch:'المصاريف + المشتريات',approxDiff:'الفرق التقريبي',
      unpaidInvoices:'فواتير غير مسددة',hoursLogged:'ساعات العمل المسجّلة',topParts:'أكثر القطع استخداماً',
      customerDebts:'ديون الزبائن',noDebts:'لا ديون ظاهرة.',
      listCustomers:'قائمة العملاء',listVehicles:'قائمة السيارات',listPurchases:'قائمة المشتريات',
      listInventory:'قائمة المخزون',report:'تقرير',purchaseInv:'فاتورة شراء',
      supplier:'المورد',invNum:'رقم الفاتورة',
      repairOrders:'أوامر الإصلاح',manualOrder:'أمر يدوي',scanSchein:'تصوير ورقة السيارة',
      scanScheinOpen:'تصوير ورقة السيارة وفتح أمر',noOrders:'لا أوامر بعد.',
      jobCard:'بطاقة الأمر',back:'رجوع',saveKm:'حفظ الكم',complaint:'الشكوى',work:'العمل',
      fuel:'وقود',jobsList:'الأعمال',issuePart:'صرف قطعة من المخزون',issue:'صرف',
      labor:'أجور',parts:'قطع',photosBA:'صور قبل / بعد',before:'قبل',after:'بعد',
      toInvoice:'تحويل لفاتورة',waReady:'واتساب جاهز',editOrder:'تعديل أمر الإصلاح',
      newOrder:'أمر إصلاح جديد',saveEdit:'حفظ التعديل',createOrder:'إنشاء الأمر',
      orderMissing:'الأمر غير موجود',kmNow:'الكيلومتر الحالي',
      fuelEmpty:'فارغ',fuelQ:'ربع',fuelH:'نصف',fuelF:'ممتلئ',
      jobsOnePerLine:'قائمة الأعمال (سطر لكل عمل)',partsLineFmt:'القطع: SKU|الاسم|الكمية|السعر (سطر لكل قطعة)',
      appointmentsTitle:'المواعيد',newApptBtn:'+ موعد جديد',convertJob:'تحويل لأمر',
      converted:'تم التحويل',apptMissing:'الموعد غير موجود',
      clash:'تعارض: نفس الفني ونفس الوقت محجوز',
      createQuote:'إنشاء تقدير',partsCol:'القطع',laborCol:'الأجور',discount:'الخصم',tax:'الضريبة',
      quoteFee:'رسوم التقدير',
      stReady:'جاهز للتسليم',stDelivered:'مسلَّم',
      activeWs:'الورشة النشطة',wsOnly:'كل فاتورة ومخزون مربوط بهذه الورشة فقط.',
      langHint:'واجهة البرنامج تتغير فوراً. الفاتورة المطبوعة تبقى بلغة الشركة (ألماني لـ DE).',
      invAddr:'عنوان الورشة على الفاتورة',invTpl:'قالب الفاتورة',
      tplShop:'ورشة — مثل فاتورتكم الحالية',tplModern:'حديث — شريط أسود وذهبي',
      tplClassic:'كلاسيكي — إطار أزرق رسمي',tplAtelier:'أتيليه — عنوان عريض',
      brandName:'اسم الورشة التجاري',legalName:'الاسم القانوني على الفاتورة',payDays:'مهلة الدفع (أيام)',
      paper:'ورق الطباعة',margins:'هوامش الطباعة',printColors:'ألوان الطباعة',
      marginTight:'ضيقة 6مم',marginDef:'افتراضي 8مم',marginNorm:'عادية 12مم',
      colorYes:'ملون (أسود/ذهبي)',colorNo:'أبيض وأسود',
      bank:'البنك',invEmail:'إيميل الفاتورة',ownerGf:'صاحب الورشة',
      newPass:'كلمة سر جديدة لحسابك',passUnchanged:'فارغة = بدون تغيير',
      integrationsTitle:'التكاملات',auditTitle:'سجل النشاط',when:'الوقت',userCol:'المستخدم',
      actionCol:'الإجراء',detailCol:'التفاصيل',
      journalTitle:'دفتر اليومية',reportsTitle:'التقارير',
      expensesTitle:'المصاريف',employeesTitle:'الموظفون والرواتب',
      inventoryTitle:'المخزون وقطع الغيار',
      readAdd:'قراءة وإضافة',readingInv:'جاري قراءة الفاتورة...',
      pickBillFirst:'اختر أو صوّر الفاتورة أولاً',
      expenseAdded:'تمت إضافة المصروف بنجاح',errGeneric:'حدث خطأ',
      camDenied:'لم يتم السماح باستخدام الكاميرا',shotOk:'تم التقاط الصورة بنجاح',
      pdfOk:'تم إنشاء PDF',pdfFail:'تعذر إنشاء PDF',pdfWait:'جاري تجهيز PDF...',
      printFail:'تعذر فتح الطابعة',
      workshopAdded:'تمت إضافة الورشة — املأ البيانات القانونية من الإعدادات',
      needWsName:'أدخل اسم الورشة',
      resetAsk:'سيتم حذف كل البيانات المحلية. متابعة؟',synced:'تمت المزامنة',syncing:'جاري المزامنة...',
      exported:'تم التصدير',
      hoursShort:'س'
    }
  };
  ['en','de','ar'].forEach(function(code){
    if(window.WP_I18N[code]) Object.assign(window.WP_I18N[code], extra[code]);
  });
})();
(function(){
  const w={
    en:{laborTextLbl:'Default text for labour lines',laborTextHint:'Written into the description when you choose labour; you can change it on each invoice.',mkTitle:'Your margin on Teiltool24 parts',mkPct:'Margin %',mkBuy:'Your purchase (net)',mkProfit:'Your profit (net)',mkHint:'Internal – not printed on the invoice. Changing the margin recalculates the Teiltool24 parts; you can still change any price by hand.',mkNote:'Prices = Teiltool24 price + your margin (set it on the side).',vfPickCustomer:'Choose customer…',vfNewCustName:'Name of the new customer',salutation:'Salutation',salNone:'Not specified',salHerr:'Mr',salFrau:'Ms',vfStreet:'Street and number',vfZip:'Postcode',vfCity:'Town',wsLogo:'Workshop logo',wsLogoPick:'Choose logo',wsLogoDel:'Remove logo',wsLogoNone:'No logo yet',wsLogoBad:'This file cannot be used (PNG or JPG, up to 8 MB).',wsLogoHint:'Shown in the menu and at the top of your invoices. PNG or JPG; the same on all your devices.',vfPhone:'Phone',vfPickModel:'Choose model',vfPickEngine:'Choose engine',wsEmail:'Login e-mail of the workshop',wsEmailHint:'With an e-mail the workshop is registered in the cloud and receives a mail to set its own password. Without it, the workshop exists on this device only (for testing).',wsEmailBad:'Please enter a valid e-mail address.',wsEmailUsed:'A login with this e-mail already exists.',wsNotAllowed:'Only the platform owner may add workshops.',wsCloudFail:'The workshop could not be created. Please try again.',wsInvited:'Workshop created. The password mail has been sent.',wsCreatedNoMail:'Workshop created, but the mail could not be sent – use \'Forgot password\' on the login page.',firstReg:'First registration',vfOwner:'Customer and plate',vfFind:'Identify the vehicle',vfOr:'or choose from the catalogue',vfPickMake:'Type or choose…',vfEngine:'Engine / version',vfData:'Vehicle data',vfMore:'More data and parts catalogues',vfBuilt:'built',ttKbaBtn:'Find vehicle',ttKbaInput:'Enter HSN (4 digits) and TSN (3 characters).',ttKbaNone:'No vehicle found for this number.',ttKbaPick:'Several vehicles – choose:',ttOffline:'The Teiltool24 service is not reachable right now.',ttCustBtn:'Create Teiltool24 customer account',ttCustHint:'Creates one customer account in the Teiltool24 shop for this workshop, with your login e-mail.',ttCustNew:'Teiltool24 customer account created. Sign in to the shop with your e-mail.',ttCustOld:'This workshop is linked to a Teiltool24 customer account.',ttSetup:'The connection to Teiltool24 is not set up on the server yet.',ttAuth:'Please sign in again.',ttImported:'Cart from Teiltool24.',ttDraftHint:'This is a draft: choose the customer, check the prices, then issue.',ttVehNew:'This vehicle is not in the workshop program yet.',ttVehMany:'Several vehicles match this type – please choose one above.',ttBad:'The cart from Teiltool24 could not be read.',ttAgain:'This cart was already imported',ttAgainHint:'Import it again as a new draft?',webSearch:'Web search',wsAdd:'Add your own site',wsName:'Name',wsHint:'Paste the address of the site\'s search page; {q} marks where the part number goes.',wsBad:'Please enter a name and an https address.',invDate:'Invoice date',unitNet:'Unit price net',sumNet:'Line total net',sumTitle:'Totals',sumItems:'Items net',netTotal:'Net',taxDefault:'VAT % for new lines',serviceDate:'Service date',reviewIssue:'Review and issue invoice',issueHint:'An issued invoice gets its final number and can no longer be changed, only cancelled.',invoiceExists:'This order already has an invoice:',deliverNoInvoice:'Hand over without invoice?',deliverNoInvoiceHint:'No invoice has been issued for this order yet. Handing over does not mean paid. Please choose why the vehicle leaves without an invoice, or create the invoice now.',nirReason:'Reason',nirLater:'Invoice follows later',nirCollective:'Collective invoice',nirWarranty:'Warranty',nirGoodwill:'Goodwill (free of charge)',nirEarlier:'billed in the earlier program',deliverAnyway:'Hand over without invoice',notBilledYet:'not billed yet',deliveredNotBilled:'Handed over, not billed',stornoNew:'Cancel and create new',stornoNewHint:'An issued invoice cannot be changed. It is cancelled with its own cancellation document, and a new invoice with the same items opens for editing.',invLocked:'This invoice has been issued and cannot be changed.',stornoDone:'Cancellation document created',stornoNotPossible:'This document cannot be cancelled.',stornoDoc:'Cancellation document',cancelled:'cancelled',download:'Download',walkIn:'No customer / direct sale',stornoHint:'The invoice is cancelled (Storno), not deleted. The number stays archived.',pickFile:'Choose file',openCam:'Open camera',takePhoto:'Take photo',shotOk:'Photo captured',camDenied:'Camera permission denied',camUnsupported:'Camera not supported in this browser'},
    de:{laborTextLbl:'Standardtext für Arbeitslohn',laborTextHint:'Wird bei Auswahl von Arbeitslohn in die Beschreibung eingetragen und kann auf jeder Rechnung geändert werden.',mkTitle:'Ihr Aufschlag auf Teiltool24-Teile',mkPct:'Aufschlag %',mkBuy:'Ihr Einkauf (netto)',mkProfit:'Ihr Ertrag (netto)',mkHint:'Intern – wird nicht auf die Rechnung gedruckt. Ein neuer Aufschlag rechnet die Teiltool24-Teile neu; jeder Preis lässt sich danach von Hand ändern.',mkNote:'Preise = Teiltool24-Preis + Ihr Aufschlag (seitlich einstellen).',vfPickCustomer:'Kunde wählen…',vfNewCustName:'Name des neuen Kunden',salutation:'Anrede',salNone:'Keine Angabe',salHerr:'Herr',salFrau:'Frau',vfStreet:'Straße und Hausnummer',vfZip:'PLZ',vfCity:'Ort',wsLogo:'Logo der Werkstatt',wsLogoPick:'Logo auswählen',wsLogoDel:'Logo entfernen',wsLogoNone:'Noch kein Logo',wsLogoBad:'Diese Datei kann nicht verwendet werden (PNG oder JPG, bis 8 MB).',wsLogoHint:'Erscheint im Menü und oben auf Ihren Rechnungen. PNG oder JPG; auf allen Ihren Geräten gleich.',vfPhone:'Telefon',vfPickModel:'Modell wählen',vfPickEngine:'Motor wählen',wsEmail:'Anmelde-E-Mail der Werkstatt',wsEmailHint:'Mit E-Mail wird die Werkstatt in der Cloud angelegt und erhält eine Mail, um ihr eigenes Passwort zu setzen. Ohne E-Mail existiert sie nur auf diesem Gerät (zum Testen).',wsEmailBad:'Bitte eine gültige E-Mail-Adresse eingeben.',wsEmailUsed:'Mit dieser E-Mail gibt es bereits eine Anmeldung.',wsNotAllowed:'Nur der Plattform-Inhaber darf Werkstätten anlegen.',wsCloudFail:'Die Werkstatt konnte nicht angelegt werden. Bitte erneut versuchen.',wsInvited:'Werkstatt angelegt. Die Passwort-Mail wurde versendet.',wsCreatedNoMail:'Werkstatt angelegt, aber die Mail konnte nicht gesendet werden – auf der Anmeldeseite „Passwort vergessen“ nutzen.',firstReg:'Erstzulassung',vfOwner:'Kunde und Kennzeichen',vfFind:'Fahrzeug bestimmen',vfOr:'oder aus dem Katalog wählen',vfPickMake:'Tippen oder wählen…',vfEngine:'Motor / Ausführung',vfData:'Fahrzeugdaten',vfMore:'Weitere Daten und Teilekataloge',vfBuilt:'Bauzeit',ttKbaBtn:'Fahrzeug suchen',ttKbaInput:'Bitte HSN (4 Ziffern) und TSN (3 Zeichen) eingeben.',ttKbaNone:'Kein Fahrzeug zu dieser Nummer gefunden.',ttKbaPick:'Mehrere Fahrzeuge – bitte wählen:',ttOffline:'Der Teiltool24-Dienst ist gerade nicht erreichbar.',ttCustBtn:'Teiltool24-Kundenkonto anlegen',ttCustHint:'Legt für diese Werkstatt ein Kundenkonto im Teiltool24-Shop an, mit Ihrer Anmelde-E-Mail.',ttCustNew:'Teiltool24-Kundenkonto angelegt. Im Shop mit Ihrer E-Mail anmelden.',ttCustOld:'Diese Werkstatt ist mit einem Teiltool24-Kundenkonto verknüpft.',ttSetup:'Die Verbindung zu Teiltool24 ist auf dem Server noch nicht eingerichtet.',ttAuth:'Bitte neu anmelden.',ttImported:'Warenkorb aus Teiltool24.',ttDraftHint:'Das ist ein Entwurf: Kunde wählen, Preise prüfen, dann ausstellen.',ttVehNew:'Dieses Fahrzeug ist im Werkstattprogramm noch nicht angelegt.',ttVehMany:'Mehrere Fahrzeuge passen zu diesem Typ – bitte oben auswählen.',ttBad:'Der Warenkorb aus Teiltool24 konnte nicht gelesen werden.',ttAgain:'Dieser Warenkorb wurde bereits übernommen',ttAgainHint:'Noch einmal als neuen Entwurf übernehmen?',webSearch:'Web-Suche',wsAdd:'Eigene Seite hinzufügen',wsName:'Name',wsHint:'Adresse der Suchseite einfügen; {q} steht für die Teilenummer.',wsBad:'Bitte Name und https-Adresse eingeben.',invDate:'Rechnungsdatum',unitNet:'E-Preis netto',sumNet:'Summe netto',sumTitle:'Summen',sumItems:'Positionen netto',netTotal:'Netto',taxDefault:'MwSt. % für neue Positionen',serviceDate:'Leistungsdatum',reviewIssue:'Prüfen und Rechnung ausstellen',issueHint:'Eine ausgestellte Rechnung erhält ihre endgültige Nummer und kann nicht mehr geändert, nur noch storniert werden.',invoiceExists:'Für diesen Auftrag gibt es bereits eine Rechnung:',deliverNoInvoice:'Ohne Rechnung übergeben?',deliverNoInvoiceHint:'Für diesen Auftrag ist noch keine Rechnung ausgestellt. Übergeben heißt nicht bezahlt. Bitte wählen Sie, warum das Fahrzeug ohne Rechnung übergeben wird, oder erstellen Sie die Rechnung jetzt.',nirReason:'Grund',nirLater:'Rechnung folgt später',nirCollective:'Sammelrechnung',nirWarranty:'Garantie / Gewährleistung',nirGoodwill:'Kulanz (kostenlos)',nirEarlier:'im früheren Programm abgerechnet',deliverAnyway:'Ohne Rechnung übergeben',notBilledYet:'noch nicht abgerechnet',deliveredNotBilled:'Übergeben, nicht abgerechnet',stornoNew:'Stornieren und neu erstellen',stornoNewHint:'Eine ausgestellte Rechnung kann nicht geändert werden. Sie wird mit einer eigenen Stornorechnung storniert, und eine neue Rechnung mit denselben Positionen wird zum Bearbeiten geöffnet.',invLocked:'Diese Rechnung ist ausgestellt und kann nicht geändert werden.',stornoDone:'Stornorechnung erstellt',stornoNotPossible:'Dieser Beleg kann nicht storniert werden.',stornoDoc:'Stornorechnung',cancelled:'storniert',download:'Herunterladen',walkIn:'Ohne Kunde / Barverkauf',stornoHint:'Die Rechnung wird storniert, nicht gelöscht. Die Nummer bleibt im Archiv.',pickFile:'Datei wählen',openCam:'Kamera öffnen',takePhoto:'Foto aufnehmen',shotOk:'Foto aufgenommen',camDenied:'Kamerazugriff verweigert',camUnsupported:'Kamera in diesem Browser nicht verfügbar'},
    ar:{laborTextLbl:'النص الافتراضي لأجور العمل',laborTextHint:'يُكتب في خانة الوصف عند اختيار أجور العمل، ويمكنك تغييره في كل فاتورة.',mkTitle:'نسبة ربحك على قطع Teiltool24',mkPct:'نسبة الربح %',mkBuy:'سعر شرائك (صافي)',mkProfit:'ربحك (صافي)',mkHint:'معلومة داخلية – لا تُطبع على الفاتورة. تغيير النسبة يعيد حساب قطع Teiltool24، وتستطيع تعديل أي سعر بيدك بعدها.',mkNote:'الأسعار = سعر Teiltool24 + نسبة ربحك (حدّدها من الجانب).',vfPickCustomer:'اختر العميل…',vfNewCustName:'اسم العميل الجديد',salutation:'اللقب',salNone:'بدون تحديد (Keine Angabe)',salHerr:'سيد (Herr)',salFrau:'سيدة (Frau)',vfStreet:'الشارع ورقم المنزل',vfZip:'الرمز البريدي',vfCity:'المدينة',wsLogo:'شعار الورشة',wsLogoPick:'اختيار الشعار',wsLogoDel:'حذف الشعار',wsLogoNone:'لا يوجد شعار بعد',wsLogoBad:'لا يمكن استخدام هذا الملف (PNG أو JPG حتى 8 ميغابايت).',wsLogoHint:'يظهر في القائمة وأعلى فواتيرك. PNG أو JPG؛ يظهر على كل أجهزتك.',vfPhone:'رقم الهاتف',vfPickModel:'اختر الموديل',vfPickEngine:'اختر المحرك',wsEmail:'بريد دخول الورشة',wsEmailHint:'مع البريد تُسجَّل الورشة في السحابة وتصلها رسالة لتضع كلمة مرورها بنفسها. بدون بريد تبقى الورشة على هذا الجهاز فقط (للتجربة).',wsEmailBad:'أدخل بريداً إلكترونياً صحيحاً.',wsEmailUsed:'يوجد حساب دخول بهذا البريد.',wsNotAllowed:'إضافة الورش لمالك المنصة فقط.',wsCloudFail:'تعذر إنشاء الورشة. حاول مرة أخرى.',wsInvited:'تم إنشاء الورشة وأُرسلت رسالة كلمة المرور.',wsCreatedNoMail:'تم إنشاء الورشة لكن تعذر إرسال الرسالة – استعمل «نسيت كلمة المرور» في صفحة الدخول.',firstReg:'أول تسجيل',vfOwner:'العميل واللوحة',vfFind:'تحديد السيارة',vfOr:'أو اختر من الكتالوج',vfPickMake:'اكتب أو اختر…',vfEngine:'المحرك / الفئة',vfData:'بيانات السيارة',vfMore:'بيانات إضافية وكتالوجات القطع',vfBuilt:'سنوات الإنتاج',ttKbaBtn:'ابحث عن السيارة',ttKbaInput:'أدخل HSN (4 أرقام) و TSN (3 خانات).',ttKbaNone:'لا توجد سيارة بهذا الرقم.',ttKbaPick:'أكثر من سيارة – اختر:',ttOffline:'خدمة Teiltool24 غير متاحة الآن.',ttCustBtn:'إنشاء حساب عميل في Teiltool24',ttCustHint:'ينشئ لهذه الورشة حساب عميل واحداً في متجر Teiltool24 ببريد تسجيل الدخول.',ttCustNew:'تم إنشاء حساب العميل في Teiltool24. ادخل المتجر ببريدك.',ttCustOld:'هذه الورشة مرتبطة بحساب عميل في Teiltool24.',ttSetup:'الربط مع Teiltool24 غير مُعدّ على الخادم بعد.',ttAuth:'سجّل الدخول من جديد.',ttImported:'سلة من Teiltool24.',ttDraftHint:'هذه مسودة: اختر العميل وراجع الأسعار ثم أصدر الفاتورة.',ttVehNew:'هذه السيارة غير مسجلة في برنامج الورشة بعد.',ttVehMany:'أكثر من سيارة تطابق هذا النوع – اختر واحدة من الأعلى.',ttBad:'تعذرت قراءة السلة القادمة من Teiltool24.',ttAgain:'هذه السلة تم استيرادها من قبل',ttAgainHint:'هل تريد استيرادها مرة أخرى كمسودة جديدة؟',webSearch:'بحث في الويب',wsAdd:'إضافة موقع خاص بك',wsName:'الاسم',wsHint:'الصق عنوان صفحة البحث في الموقع؛ {q} مكان رقم القطعة.',wsBad:'أدخل اسماً وعنواناً يبدأ بـ https.',invDate:'تاريخ الفاتورة',unitNet:'السعر صافي',sumNet:'المجموع صافي',sumTitle:'المجاميع',sumItems:'مجموع البنود (صافي)',netTotal:'الصافي',taxDefault:'نسبة الضريبة للبنود الجديدة %',serviceDate:'تاريخ تنفيذ الخدمة',reviewIssue:'مراجعة وإصدار الفاتورة',issueHint:'الفاتورة الصادرة تأخذ رقمها النهائي ولا تُعدَّل بعدها، تُلغى فقط.',invoiceExists:'لهذا الأمر فاتورة صادرة:',deliverNoInvoice:'تسليم بدون فاتورة؟',deliverNoInvoiceHint:'لم تصدر فاتورة لهذا الأمر بعد. «مسلّم» لا تعني «مدفوع». اختر سبب التسليم بدون فاتورة، أو أنشئ الفاتورة الآن.',nirReason:'السبب',nirLater:'الفاتورة لاحقاً',nirCollective:'فاتورة مجمّعة',nirWarranty:'ضمان',nirGoodwill:'مجاملة (بدون مقابل)',nirEarlier:'انحسب بالبرنامج القديم',deliverAnyway:'تسليم بدون فاتورة',notBilledYet:'لم تُفوتر بعد',deliveredNotBilled:'مسلّمة ولم تُفوتر',stornoNew:'إلغاء وإنشاء فاتورة جديدة',stornoNewHint:'الفاتورة الصادرة لا تُعدَّل. تُلغى بمستند إلغاء له رقم خاص، وتُفتح فاتورة جديدة بنفس البنود للتعديل.',invLocked:'هذه الفاتورة صادرة ولا يمكن تعديلها.',stornoDone:'تم إنشاء مستند الإلغاء',stornoNotPossible:'هذا المستند لا يمكن إلغاؤه.',stornoDoc:'مستند إلغاء',cancelled:'ملغاة',download:'تحميل',walkIn:'بدون عميل / بيع مباشر',stornoHint:'الفاتورة تتلغى (Storno) وما بتنحذف. الرقم بيضل بالأرشيف.',pickFile:'اختيار ملف',openCam:'فتح الكاميرا',takePhoto:'التقاط الصورة',shotOk:'تم التقاط الصورة',camDenied:'لم يُسمح بالكاميرا',camUnsupported:'الكاميرا غير مدعومة في هذا المتصفح'},
    tr:{walkIn:'Müşterisiz / peşin satış',pickFile:'Dosya seç',openCam:'Kamerayı aç',takePhoto:'Fotoğraf çek',shotOk:'Fotoğraf alındı',camDenied:'Kamera izni yok',camUnsupported:'Kamera yok'},
    sr:{walkIn:'Bez klijenta / gotovina',pickFile:'Izaberi fajl',openCam:'Otvori kameru',takePhoto:'Slikaj',shotOk:'Slika snimljena',camDenied:'Nema dozvole za kameru',camUnsupported:'Kamera nije podržana'},
    ru:{walkIn:'Без клиента / наличные',pickFile:'Выбрать файл',openCam:'Открыть камеру',takePhoto:'Сделать фото',shotOk:'Фото сохранено',camDenied:'Нет доступа к камере',camUnsupported:'Камера недоступна'},
    pl:{walkIn:'Bez klienta / sprzedaż bezpośrednia',pickFile:'Wybierz plik',openCam:'Otwórz kamerę',takePhoto:'Zrób zdjęcie',shotOk:'Zdjęcie zapisane',camDenied:'Brak dostępu do kamery',camUnsupported:'Kamera niedostępna'},
    es:{walkIn:'Sin cliente / venta directa',pickFile:'Elegir archivo',openCam:'Abrir cámara',takePhoto:'Tomar foto',shotOk:'Foto guardada',camDenied:'Cámara no permitida',camUnsupported:'Cámara no disponible'}
  };
  Object.keys(w).forEach(c=>{ if(window.WP_I18N&&WP_I18N[c]) Object.assign(WP_I18N[c], w[c]); });
})();
(function(){
  const extra={
    en:{plHint:'Open PartsLink24 with the selected VIN.',plOpen:'Open PartsLink24',waTitle:'Workshop WhatsApp',waHint:'Send ready-for-pickup from the repair order.',tseHint:'Interface ready. Live TSE needs a certified provider.',katyHintInt:'Save login once. Type the part number on the invoice to fill name and price.',katyUser:'Katy user',katyPass:'Katy password',saveLogin:'Save login',openKaty:'Open Katy',openHenry:'Open Henry',henryImportHint:'Import Henry CSV (number;name;price).',katySaved:'Login saved on this device',imported:'Imported',exportWs:'Export this workshop',newWorkshop:'New workshop'},
    de:{plHint:'PartsLink24 mit der VIN des gewählten Fahrzeugs öffnen.',plOpen:'PartsLink24 öffnen',waTitle:'Werkstatt-WhatsApp',waHint:'Abholbereit-Nachricht aus dem Reparaturauftrag senden.',tseHint:'Schnittstelle vorbereitet. Live-TSE braucht einen zertifizierten Anbieter.',katyHintInt:'Einmal anmelden. Teilenummer in der Rechnung eingeben — Name und Preis kommen aus Lager oder Henry-Import.',katyUser:'Katy-Benutzer',katyPass:'Katy-Passwort',saveLogin:'Anmeldung speichern',openKaty:'Katy öffnen',openHenry:'Henry öffnen',henryImportHint:'Henry-Liste importieren (CSV: Nummer;Name;Preis).',katySaved:'Anmeldung auf diesem Gerät gespeichert',imported:'Importiert',exportWs:'Diese Werkstatt exportieren',newWorkshop:'Neue Werkstatt'},
    ar:{plHint:'افتح الموقع مع VIN السيارة المحددة.',plOpen:'فتح PartsLink24',waTitle:'واتساب الورشة',waHint:'إرسال جاهزية السيارة من أوامر الإصلاح.',tseHint:'نقطة تكامل جاهزة. الربط الحقيقي يحتاج مزوداً معتمداً.',katyHintInt:'سجّل دخولك مرة. رقم القطعة بالفاتورة يعبّي الاسم والسعر.',katyUser:'مستخدم Katy',katyPass:'كلمة سر Katy',saveLogin:'حفظ الدخول',openKaty:'فتح Katy',openHenry:'فتح Henry',henryImportHint:'استورد قائمة Henry (CSV).',katySaved:'تم حفظ الدخول على هذا الجهاز',imported:'تم الاستيراد',exportWs:'نسخة هذه الورشة',newWorkshop:'ورشة جديدة'}
  };
  Object.keys(extra).forEach(c=>{ if(window.WP_I18N&&WP_I18N[c]) Object.assign(WP_I18N[c], extra[c]); });
  ['tr','sr','ru','pl','es'].forEach(c=>{ if(window.WP_I18N&&WP_I18N[c]) Object.assign(WP_I18N[c], extra.en||{}); });
})();
(function(){
  const z={
    en:{
      pdfFailLib:'Could not load PDF library',pdfNotLoaded:'PDF library missing — refresh the page',
      ocrFailSchein:'Could not read the registration document',newCustDefault:'New customer',holderOf:'Keeper',
      scheinIntake:'Check-in from registration',jobOpened:'Job opened',kmSaved:'Mileage saved',
      noStockItem:'Part not in stock',qtyLow:'Not enough quantity',jobMissing:'Job not found',
      apptMissing:'Appointment not found',shopAppt:'Workshop appointment',purchaseAdded:'Purchase saved',
      deleted:'Deleted',noReceipt:'No receipt stored',expenseDefault:'Expense',errorGeneric:'Error',
      enterWsName:'Enter workshop name',wsAdded:'Workshop added — fill legal data in Settings',
      exported:'Exported',syncing:'Syncing…',synced:'Synced',resetConfirm:'Delete all local data?',
      resetDone:'Reset done',ownerOnly:'Owner only',vinNeed17:'VIN must be 17 characters',
      fetchingCar:'Looking up vehicle…',missModel:'model',missEngine:'engine code',missCc:'displacement',
      vinFail:'VIN lookup failed',hsnNeed:'Enter HSN (4) and TSN (3)',fetchingKba:'Looking up KBA…',
      kbaNoModel:'Model not in free source — complete manually',invoiceCreated:'Invoice created',
      copyVinPl24:'— copy into PartsLink24',openPl24:'Open PartsLink24',
      waTpl:'Hello {name},\nYour vehicle {car} is ready for pickup.\nWork: {work}\nPlease come during opening hours.\nTABAH AUTO',
      askWriteFirst:'Write a request first',reqSaved:'Request saved',copiedGrok:'Copied — paste in Grok',
      devTitle:'Grok in the workshop',devHint:'Owner only. Save a change request, then paste it in Grok.',
      devPh:'Example: add VIN field on the job card',saveReq:'Save request',copyAll:'Copy all',closeBtn:'Close',
      noReqs:'No requests yet.',exportFull:'Export full JSON',importJson:'Import JSON',reseed:'Reload demo data',
      devNotesLbl:'Dev notes',notesSaved:'Notes saved',invalidFile:'Invalid file',pdfSaved:'PDF saved',
      reportWord:'Report',mechanic:'Technician',saveSlim:'Saved after reducing photos',saveFail:'Local save failed — export a backup now',loggedInAs:'Signed in as',helpTitle:'Tabah Werkstatt — short guide',invoice:'Invoice',help1:'Sign in with your user name or e-mail and your password.',help2:'Photograph the registration — customer and vehicle are created.',help3:'Check mileage, open a job or invoice.',help4:'Enter lines: number, quantity, Enter.',help5:'Save → preview → print / PDF (number stays).',helpInv:'The invoice stays German. UI language only changes the screens.',archive:'Document archive',conflicts:'Sync conflicts',impressum:'Imprint',privacy:'Privacy',scheinFilled:'Registration read — check and save',nextForCar:'Next: appointment, invoice or quote',alignSchein:'Fit the registration card inside the gold frame',retake:'Retake',usePhoto:'Use photo',noFlash:'Flash not available',fromWhatsApp:'From WhatsApp',waNoShareIcon:'WhatsApp on iPhone does not show web apps in Share. Save the photo in the chat, then pick it here.',waSaveInChat:'In the chat: open the photo → Share → Save Image',waThenPick:'Back here: choose the saved photo',vehicleExists:'This vehicle is already saved — not created twice',waPickHint:'WhatsApp → photo → Share → Werkivo. Or save the photo and pick the file.',waGoHint:'Open WhatsApp, choose the photo, tap Share and pick Werkivo. The image returns here.',openWhatsApp:'Open WhatsApp',
      possibleDuplicateCustomer:'Customer may already exist',possibleDuplicateHint:'A customer named "{name}" already exists. Link the scanned vehicle to them, or create a separate customer record?',createNewCustAnyway:'Create new customer anyway',scanAborted:'Scan cancelled — nothing was saved',autosiastikError:'Vehicle-document scan service failed: {msg}',useThisData:'Use this data',
      scanWizardTitle:'Scan vehicle registration',reviewStepTitle:'Review and correct data',ownerSectionTitle:'Registered keeper (suggestion for the customer)',vehicleSectionTitle:'Vehicle data',manualEntryPlaceholder:'enter manually',rawPanelTitle:'Provider raw data',continueToMatch:'Next: assign customer',vehicleConflictTitle:'Vehicle already linked',vehicleConflictBody:'This vehicle (VIN) is already linked to a different customer:',keepWithExistingCustomer:'Keep with existing customer, only update vehicle data',moveToSelectedCustomerAnyway:'Move to the selected customer anyway',updateVehicleTitle:'Update existing vehicle',updateVehicleBody:'This vehicle already exists — the scanned data will be applied to the existing vehicle, no copy will be created.',matchStepTitle:'Assign customer',weakPlateMatch:'An existing vehicle has the same plate but a different/no VIN — please check this is really the same vehicle before continuing.',ownerDiffersFromSelectedCustomer:'The recognized keeper name differs from the selected customer — please check this vehicle really belongs to them.',selectedCustomerLabel:'Assigned customer',chooseDifferentCustomer:'Choose a different customer',candidatesHint:'Possibly already exists:',newCustomerWillBeCreated:'New customer will be created',candidateSelected:'Customer selected — now save',newCustomerChosen:'New customer will be created — now save',saveBtn:'Save',srcUnknown:'Source unknown',srcFallback:'Fallback',sourceLabel:'Source',autosiastikErrPrefix:'Autosiastik error (fallback used)',addVehicleToCustomer:'Add vehicle to this customer'
    },
    de:{
      pdfFailLib:'PDF-Bibliothek konnte nicht geladen werden',pdfNotLoaded:'PDF-Bibliothek fehlt — Seite aktualisieren',
      ocrFailSchein:'Fahrzeugschein konnte nicht gelesen werden',newCustDefault:'Neukunde',holderOf:'Halter',
      scheinIntake:'Annahme über Fahrzeugschein',jobOpened:'Auftrag geöffnet',kmSaved:'Kilometerstand gespeichert',
      noStockItem:'Teil nicht im Lager',qtyLow:'Menge nicht ausreichend',jobMissing:'Auftrag nicht gefunden',
      apptMissing:'Termin nicht gefunden',shopAppt:'Werkstatttermin',purchaseAdded:'Einkauf gespeichert',
      deleted:'Gelöscht',noReceipt:'Kein Beleg gespeichert',expenseDefault:'Ausgabe',errorGeneric:'Fehler',
      enterWsName:'Werkstattname eingeben',wsAdded:'Werkstatt angelegt — Rechtsdaten in den Einstellungen ergänzen',
      exported:'Exportiert',syncing:'Synchronisiere…',synced:'Synchronisiert',resetConfirm:'Alle lokalen Daten löschen?',
      resetDone:'Zurückgesetzt',ownerOnly:'Nur Inhaber',vinNeed17:'VIN muss 17 Zeichen haben',
      fetchingCar:'Fahrzeugdaten werden geladen…',missModel:'Modell',missEngine:'Motorcode',missCc:'Hubraum',
      vinFail:'VIN-Abfrage fehlgeschlagen',hsnNeed:'HSN (4) und TSN (3) eingeben',fetchingKba:'KBA-Daten werden geladen…',
      kbaNoModel:'Modell in der freien Quelle nicht enthalten — manuell ergänzen',invoiceCreated:'Rechnung erstellt',
      copyVinPl24:'— in PartsLink24 kopieren',openPl24:'PartsLink24 öffnen',
      waTpl:'Guten Tag {name},\nIhr Fahrzeug {car} ist abholbereit.\nArbeit: {work}\nBitte kommen Sie in den Öffnungszeiten vorbei.\nTABAH AUTO',
      askWriteFirst:'Zuerst die Anfrage schreiben',reqSaved:'Anfrage gespeichert',copiedGrok:'Kopiert — in Grok einfügen',
      devTitle:'Grok in der Werkstatt',devHint:'Nur Inhaber. Anfrage speichern, dann in Grok einfügen.',
      devPh:'Beispiel: VIN-Feld auf der Auftragskarte',saveReq:'Anfrage speichern',copyAll:'Alles kopieren',closeBtn:'Schließen',
      noReqs:'Noch keine Anfragen.',exportFull:'Komplettes JSON exportieren',importJson:'JSON importieren',reseed:'Demodaten laden',
      devNotesLbl:'Entwickler-Notizen',notesSaved:'Notizen gespeichert',invalidFile:'Ungültige Datei',pdfSaved:'PDF gespeichert',
      reportWord:'Bericht',mechanic:'Techniker',saveSlim:'Gespeichert nach Verkleinern der Fotos',saveFail:'Lokales Speichern fehlgeschlagen — jetzt Backup exportieren',loggedInAs:'Sie sind angemeldet als',helpTitle:'Tabah Werkstatt — Kurz-Anleitung',invoice:'Rechnung',help1:'Mit Benutzername oder E-Mail und Passwort anmelden.',help2:'Fahrzeugschein fotografieren — Kunde und Fahrzeug werden angelegt.',help3:'km-Stand prüfen, Auftrag oder Rechnung öffnen.',help4:'Positionen eingeben: Nummer, Menge, Enter.',help5:'Speichern → Vorschau → Drucken / PDF (Belegnummer bleibt).',helpInv:'Die Rechnung bleibt immer Deutsch. Die Programmsprache ändert nur die Bedienung.',archive:'Beleg-Archiv',conflicts:'Sync-Konflikte',impressum:'Impressum',privacy:'Datenschutz',scheinFilled:'Fahrzeugschein gelesen — prüfen und speichern',nextForCar:'Weiter: Termin, Rechnung oder Kostenvoranschlag',alignSchein:'Fahrzeugschein in den goldenen Rahmen legen',retake:'Erneut aufnehmen',usePhoto:'Foto verwenden',noFlash:'Blitz nicht verfügbar',fromWhatsApp:'Aus WhatsApp',waNoShareIcon:'Auf dem iPhone erscheint keine Web-App in Teilen. Foto im Chat sichern, dann hier wählen.',waSaveInChat:'Im Chat: Foto öffnen → Teilen → Bild sichern',waThenPick:'Zurück: gespeichertes Foto wählen',vehicleExists:'Fahrzeug schon vorhanden — wird nicht doppelt gespeichert',waPickHint:'WhatsApp → Foto → Teilen → Werkivo. Oder Foto speichern und Datei wählen.',waGoHint:'WhatsApp öffnen, Foto wählen, Teilen → Werkivo. Das Bild kommt zurück ins Programm.',openWhatsApp:'WhatsApp öffnen',
      possibleDuplicateCustomer:'Kunde eventuell schon vorhanden',possibleDuplicateHint:'Ein Kunde namens "{name}" existiert bereits. Das gescannte Fahrzeug mit diesem Kunden verknüpfen oder einen neuen, separaten Kunden anlegen?',createNewCustAnyway:'Trotzdem neuen Kunden anlegen',scanAborted:'Scan abgebrochen — es wurde nichts gespeichert',autosiastikError:'Fahrzeugschein-Scan fehlgeschlagen: {msg}',useThisData:'Diese Daten übernehmen',
      scanWizardTitle:'Fahrzeugschein scannen',reviewStepTitle:'Daten prüfen und korrigieren',ownerSectionTitle:'Halter laut Fahrzeugschein (Vorschlag für den Kunden)',vehicleSectionTitle:'Fahrzeugdaten',manualEntryPlaceholder:'manuell eintragen',rawPanelTitle:'Rohdaten des Anbieters',continueToMatch:'Weiter: Kunde zuordnen',vehicleConflictTitle:'Fahrzeug bereits verknüpft',vehicleConflictBody:'Dieses Fahrzeug (FIN) ist bereits mit einem anderen Kunden verknüpft:',keepWithExistingCustomer:'Beim bisherigen Kunden belassen, nur Fahrzeugdaten aktualisieren',moveToSelectedCustomerAnyway:'Trotzdem zum gewählten Kunden verschieben',updateVehicleTitle:'Vorhandenes Fahrzeug aktualisieren',updateVehicleBody:'Dieses Fahrzeug existiert bereits — die gelesenen Daten werden in das bestehende Fahrzeug übernommen, es wird keine Kopie angelegt.',matchStepTitle:'Kunde zuordnen',weakPlateMatch:'Ein vorhandenes Fahrzeug hat dasselbe Kennzeichen, aber eine andere/keine FIN — bitte prüfen, ob es sich wirklich um dasselbe Fahrzeug handelt, bevor Sie fortfahren.',ownerDiffersFromSelectedCustomer:'Der erkannte Halter-Name weicht vom gewählten Kunden ab — bitte prüfen, ob dieses Fahrzeug wirklich zu diesem Kunden gehört.',selectedCustomerLabel:'Zugeordneter Kunde',chooseDifferentCustomer:'Anderen Kunden wählen',candidatesHint:'Möglicherweise bereits vorhanden:',newCustomerWillBeCreated:'Neuer Kunde wird angelegt',candidateSelected:'Kunde ausgewählt — jetzt speichern',newCustomerChosen:'Neuer Kunde wird angelegt — jetzt speichern',saveBtn:'Speichern',srcUnknown:'Quelle unbekannt',srcFallback:'Fallback',sourceLabel:'Quelle',autosiastikErrPrefix:'Autosiastik-Fehler (Fallback genutzt)',addVehicleToCustomer:'Fahrzeug zu diesem Kunden hinzufügen'
    },
    ar:{
      pdfFailLib:'تعذر تحميل مكتبة PDF',pdfNotLoaded:'مكتبة PDF غير محمّلة — حدّث الصفحة',
      ocrFailSchein:'تعذرت قراءة ورقة السيارة',newCustDefault:'زبون جديد',holderOf:'مالك',
      scheinIntake:'استلام من ورقة السيارة',jobOpened:'تم فتح الأمر',kmSaved:'تم حفظ الكيلومتر',
      noStockItem:'لا قطعة بالمخزون',qtyLow:'الكمية غير كافية',jobMissing:'الأمر غير موجود',
      apptMissing:'الموعد غير موجود',shopAppt:'موعد ورشة',purchaseAdded:'تمت إضافة الشراء',
      deleted:'تم الحذف',noReceipt:'لا توجد فاتورة محفوظة',expenseDefault:'مصروف',errorGeneric:'حدث خطأ',
      enterWsName:'أدخل اسم الورشة',wsAdded:'تمت إضافة الورشة — املأ البيانات القانونية من الإعدادات',
      exported:'تم التصدير',syncing:'جاري المزامنة...',synced:'تمت المزامنة',resetConfirm:'سيتم حذف كل البيانات المحلية. متابعة؟',
      resetDone:'تمت إعادة الضبط',ownerOnly:'هذه الصفحة لصاحب الورشة فقط',vinNeed17:'VIN لازم 17 خانة',
      fetchingCar:'جاري جلب بيانات السيارة...',missModel:'الموديل',missEngine:'كود المحرك',missCc:'سعة المحرك',
      vinFail:'تعذر قراءة VIN',hsnNeed:'أدخل HSN (4) وTSN (3)',fetchingKba:'جاري جلب بيانات السيارة من المواقع المجانية...',
      kbaNoModel:'الموديل مو موجود بهالمصدر المجاني، كمّل يدوياً',invoiceCreated:'تم إنشاء الفاتورة',
      copyVinPl24:'— انسخه في PartsLink24',openPl24:'افتح حساب PartsLink24',
      waTpl:'مرحباً {name}،\nسيارتك {car}\nأصبحت جاهزة للتسليم في الورشة.\nالعمل: {work}\nيمكنكم الحضور خلال ساعات العمل.\nTABAH AUTO',
      askWriteFirst:'اكتب الطلب أولاً',reqSaved:'تم حفظ الطلب',copiedGrok:'تم النسخ — الصقه في Grok',
      devTitle:'Grok داخل الورشة',devHint:'هاللوحة إلك وحدك (owner). اكتب التعديل ثم الصقه في Grok.',
      devPh:'مثال: أضف خانة رقم الهيكل على بطاقة الأمر',saveReq:'حفظ الطلب',copyAll:'نسخ الكل',closeBtn:'إغلاق',
      noReqs:'ما في طلبات بعد.',exportFull:'تصدير JSON كامل',importJson:'استيراد JSON',reseed:'إعادة بيانات التجربة',
      devNotesLbl:'ملاحظات تطوير',notesSaved:'تم حفظ الملاحظات',invalidFile:'ملف غير صالح',pdfSaved:'تم حفظ PDF',
      reportWord:'تقرير',mechanic:'الميكانيكي',saveSlim:'الحفظ تم بعد تخفيف الصور',saveFail:'تعذر الحفظ المحلي — صدّر نسخة احتياطية',loggedInAs:'مسجّل الدخول باسم',helpTitle:'Tabah Werkstatt — دليل مختصر',invoice:'الفاتورة',help1:'سجّل الدخول باسم المستخدم أو الإيميل وكلمة السر.',help2:'صوّر ورقة السيارة — ينحفظ العميل والسيارة.',help3:'راجع الكم وافتح أمر أو فاتورة.',help4:'اكتب البنود: الرقم، الكمية، Enter.',help5:'حفظ ثم معاينة ثم طباعة / PDF (الرقم يبقى).',helpInv:'الفاتورة تبقى بالألمانية. لغة البرنامج للواجهة فقط.',archive:'أرشيف المستندات',conflicts:'تعارضات المزامنة',impressum:'البيان القانوني',privacy:'الخصوصية',scheinFilled:'تمت قراءة ورقة السيارة — راجع واحفظ',nextForCar:'التالي: موعد أو فاتورة أو تقدير',alignSchein:'حط كرت السيارة جوا الإطار الذهبي',retake:'إعادة التصوير',usePhoto:'اعتماد الصورة',noFlash:'الفلاش غير متاح',fromWhatsApp:'من واتساب',waNoShareIcon:'ع الآيفون واتساب ما بيظهر برامج الويب بالمشاركة. احفظ الصورة من المحادثة وبعدين اختارها من هون.',waSaveInChat:'بالمحادثة: افتح الصورة → مشاركة → حفظ الصورة',waThenPick:'ارجع لهون واختر الصورة المحفوظة',vehicleExists:'السيارة موجودة مسبقاً — ما رح تنحفظ مرتين',waPickHint:'واتساب → الصورة → مشاركة → Werkivo. أو احفظ الصورة واختر الملف.',waGoHint:'افتح واتساب، حدّد الصورة، مشاركة، واختر Werkivo. الصورة بترجع لهون.',openWhatsApp:'فتح واتساب',
      possibleDuplicateCustomer:'ربما يوجد عميل بهذا الاسم مسبقاً',possibleDuplicateHint:'يوجد عميل باسم "{name}" مسبقاً. اربط السيارة الممسوحة بهذا العميل أو أنشئ سجل عميل منفصل؟',createNewCustAnyway:'إنشاء عميل جديد رغم ذلك',scanAborted:'تم إلغاء المسح — لم يُحفظ أي شيء',autosiastikError:'فشلت خدمة مسح ورقة السيارة: {msg}',useThisData:'اعتماد هذه البيانات',
      scanWizardTitle:'مسح ورقة السيارة',reviewStepTitle:'مراجعة البيانات وتصحيحها',ownerSectionTitle:'صاحب الرخصة (اقتراح لبيانات العميل)',vehicleSectionTitle:'بيانات السيارة',manualEntryPlaceholder:'إدخال يدوي',rawPanelTitle:'البيانات الخام من المزوّد',continueToMatch:'التالي: تحديد العميل',vehicleConflictTitle:'السيارة مرتبطة مسبقًا',vehicleConflictBody:'هذه السيارة (رقم الهيكل) مرتبطة بالفعل بعميل آخر:',keepWithExistingCustomer:'الإبقاء على العميل الحالي، وتحديث بيانات السيارة فقط',moveToSelectedCustomerAnyway:'نقلها إلى العميل المحدد رغم ذلك',updateVehicleTitle:'تحديث سيارة موجودة',updateVehicleBody:'هذه السيارة موجودة بالفعل — ستُطبَّق البيانات الممسوحة على السجل الموجود، ولن يُنشأ نسخة جديدة.',matchStepTitle:'تحديد العميل',weakPlateMatch:'توجد سيارة بنفس اللوحة لكن برقم هيكل مختلف أو غير مقروء — تحقق أنها نفس السيارة فعلًا قبل المتابعة.',ownerDiffersFromSelectedCustomer:'اسم صاحب الرخصة المُستخرَج يختلف عن العميل المحدد — تحقق أن هذه السيارة تخص هذا العميل فعلًا.',selectedCustomerLabel:'العميل المحدد',chooseDifferentCustomer:'اختيار عميل آخر',candidatesHint:'ربما موجود مسبقًا:',newCustomerWillBeCreated:'سيُنشأ عميل جديد',candidateSelected:'تم اختيار العميل — احفظ الآن',newCustomerChosen:'سيُنشأ عميل جديد — احفظ الآن',saveBtn:'حفظ',srcUnknown:'المصدر غير معروف',srcFallback:'بديل احتياطي',sourceLabel:'المصدر',autosiastikErrPrefix:'خطأ في Autosiastik (استُخدم البديل الاحتياطي)',addVehicleToCustomer:'إضافة سيارة لهذا العميل'
    }
  };
  Object.keys(z).forEach(c=>{ if(window.WP_I18N&&WP_I18N[c]) Object.assign(WP_I18N[c], z[c]); });
  ['tr','sr','ru','pl','es'].forEach(c=>{ if(window.WP_I18N&&WP_I18N[c]) Object.assign(WP_I18N[c], z.en); });
})();
window.t = function(key){
  const store = (typeof db!=='undefined' && db) || window.db || (window.WP && WP.db);
  let lang = (store && store.settings && store.settings.uiLang) || 'de';
  if(!(window.WP_ALLOWED_LANGS||['de','ar','en']).includes(lang)) lang='de';
  const pack = (window.WP_I18N && (WP_I18N[lang] || WP_I18N.de)) || {};
  return pack[key] || (WP_I18N.de && WP_I18N.de[key]) || (WP_I18N.en && WP_I18N.en[key]) || key;
};
window.stLabel = function(s){
  const map={
    intake:'stIntake',diag:'stDiag',wait_parts:'stWaitParts',working:'stWorking',ready:'stReady',delivered:'stDelivered',done:'stDone',closed:'stClosed',confirmed:'stConfirmed',converted:'converted','قيد التنفيذ':'stInProgress','جاري العمل':'stWorking','استلام':'stIntake',
    'تشخيص':'stDiag','انتظار قطع':'stWaitParts','مؤكد':'stConfirmed',
    'منجز':'stDone','مغلق':'stClosed','جاهز للتسليم':'stReady','مسلَّم':'stDelivered','مسلم':'stDelivered',
    'تم التحويل':'converted','In Arbeit':'stInProgress','Bestätigt':'stConfirmed'
  };
  return map[s] ? t(map[s]) : (s||'');
};
window.dLabel = function(s){
  if(!s) return '';
  const lang=((typeof db!=='undefined'&&db&&db.settings&&db.settings.uiLang)||'de');
  const map={
    'تغيير زيت + فلتر':{de:'Ölwechsel + Filter',en:'Oil change + filter',es:'Cambio de aceite + filtro'},
    'صوت من المحرك عند التشغيل':{de:'Geräusch beim Start',en:'Noise at start',es:'Ruido al arrancar'},
    'تغيير زيت':{de:'Ölwechsel',en:'Oil change',es:'Cambio de aceite'},
    'تغيير فلتر زيت':{de:'Ölfilterwechsel',en:'Oil filter change',es:'Cambio de filtro de aceite'},
    'فحص فرامل أمامية':{de:'Vorderbremsen prüfen',en:'Front brake check',es:'Revisión de frenos delanteros'},
    'صرير عند الفرملة':{de:'Quietschen beim Bremsen',en:'Squeal when braking',es:'Chirrido al frenar'},
    'فحص فرامل':{de:'Bremsen prüfen',en:'Brake check',es:'Revisión de frenos'},
    'تغيير فحمات إن لزم':{de:'Beläge wechseln falls nötig',en:'Replace pads if needed',es:'Cambiar pastillas si hace falta'},
    'تسليم بعد تغيير الزيت':{de:'Abholung nach Ölwechsel',en:'Pickup after oil change',es:'Entrega tras el cambio de aceite'},
    'الميكانيكي':{de:'Mechaniker',en:'Mechanic',es:'Mecánico'},
    'المدير':{de:'Manager',en:'Manager',es:'Gerente'},
    'أمين المستودع':{de:'Lagerist',en:'Warehouse',es:'Almacenero'},
    'صاحب الورشة / تطوير':{de:'Inhaber / Entwicklung',en:'Owner / development',es:'Propietario / desarrollo'},
    'المحاسب':{de:'Buchhaltung',en:'Accountant',es:'Contable'},
    'إيجار الورشة':{de:'Werkstattmiete',en:'Shop rent',es:'Alquiler del taller'},
    'تشغيل':{de:'Betrieb',en:'Operations',es:'Operación'},
    'فني':{de:'Techniker',en:'Technician',es:'Técnico'},
    'مستودع':{de:'Lager',en:'Warehouse',es:'Almacén'},
    'زيت محرك 5W30 5L':{de:'Motoröl 5W30 5L',en:'Engine oil 5W30 5L',es:'Aceite 5W30 5L'},
    'فلتر زيت VW':{de:'Ölfilter VW',en:'VW oil filter',es:'Filtro de aceite VW'},
    'فحمات فرامل أمامية':{de:'Vorderbremsbeläge',en:'Front brake pads',es:'Pastillas delanteras'},
    'بطارية 12V 70Ah':{de:'Batterie 12V 70Ah',en:'Battery 12V 70Ah',es:'Batería 12V 70Ah'},
    'طلب تجريبي':{de:'Testdatensatz',en:'Demo record',es:'Registro de prueba'},
    'أحمد الخليل':{de:'Ahmad Al-Khalil',en:'Ahmad Al-Khalil',es:'Ahmad Al-Khalil'},
    'يوسف منصور':{de:'Youssef Mansour',en:'Youssef Mansour',es:'Youssef Mansour'},
    'فاتورة':{de:'Rechnung',en:'Invoice',es:'Factura'},
    'مبيعات':{de:'Umsatz',en:'Sales',es:'Ventas'},
    'مصروف':{de:'Ausgabe',en:'Expense',es:'Gasto'},
    'قطع':{de:'Teile',en:'Parts',es:'Piezas'},
    'أجور':{de:'Lohn',en:'Labor',es:'Mano de obra'},
    'أجر':{de:'Lohn',en:'Labor',es:'Mano de obra'},
    'قطعة':{de:'Teil',en:'Part',es:'Pieza'},
    'نصف':{de:'halb',en:'half',es:'medio'},
    'ربع':{de:'viertel',en:'quarter',es:'cuarto'},
    'فارغ':{de:'leer',en:'empty',es:'vacío'},
    'ممتلئ':{de:'voll',en:'full',es:'lleno'},
    'نقدي':{de:'Bar',en:'Cash',es:'Efectivo'},
    'بطاقة':{de:'Karte',en:'Card',es:'Tarjeta'},
    'تحويل بنكي':{de:'Überweisung',en:'Bank transfer',es:'Transferencia'},
    'غير محدد':{de:'offen',en:'open',es:'pendiente'},
    'مدفوع':{de:'bezahlt',en:'paid',es:'pagado'},
    'معلق':{de:'offen',en:'pending',es:'pendiente'},
    'زيت محرك':{de:'Motoröl',en:'Engine oil',es:'Aceite de motor'},
    'فلتر زيت':{de:'Ölfilter',en:'Oil filter',es:'Filtro de aceite'},
    'فحمات فرامل':{de:'Bremsbeläge',en:'Brake pads',es:'Pastillas de freno'},
    'بيع نقدي':{de:'Barverkauf',en:'Cash sale',es:'Venta al contado'}
  };
  if(map[s]) return lang==='ar' ? s : (map[s][lang]||s);
  for(const [ar,locs] of Object.entries(map)){
    if(locs.de===s || locs.en===s || locs.es===s || s==='Barverkauf' || s==='Rechnung'){
      if(s==='Barverkauf' || locs.de===s || locs.en===s || locs.es===s){
        if(lang==='ar') return ar;
        return locs[lang]||ar;
      }
    }
  }
  if(s==='Barverkauf') return t('cashSale');
  if(s==='Rechnung' || s==='فاتورة') return t('createInv')==='إنشاء فاتورة' && lang==='ar' ? 'فاتورة' : (lang==='de'?'Rechnung':lang==='es'?'Factura':'Invoice');
  return s;
};
window.L = function(s){
  if(s==null) return '';
  s=String(s);
  const lang=((typeof db!=='undefined'&&db&&db.settings&&db.settings.uiLang)||'de');
  const phrases={
    'WERKSTATT. DIGITAL. EFFIZIENT.':{ar:'ورشة. رقمية. فعالة.',en:'WORKSHOP. DIGITAL. EFFICIENT.',es:'TALLER. DIGITAL. EFICIENTE.',de:'WERKSTATT. DIGITAL. EFFIZIENT.',tr:'ATÖLYE. DİJİTAL. VERİMLİ.',sr:'RADIONICA. DIGITALNO. EFIKASNO.',ru:'МАСТЕРСКАЯ. ЦИФРОВО. ЭФФЕКТИВНО.',pl:'WARSZTAT. CYFROWO. EFEKTYWNIE.'},
    'Netto Teile':{ar:'صافي القطع',en:'Net parts',es:'Neto recambios',de:'Netto Teile'},
    'Netto Leistungen':{ar:'صافي الأجور',en:'Net labor',es:'Neto mano de obra',de:'Netto Leistungen'},
    'MwSt 19%':{ar:'الضريبة 19%',en:'VAT 19%',es:'IVA 19%',de:'MwSt. 19%'},
    'Barverkauf':{ar:'بيع نقدي',en:'Cash sale',es:'Venta al contado',de:'Barverkauf'}
  };
  const trim=s.trim();
  if(phrases[trim] && phrases[trim][lang]) return phrases[trim][lang];
  const exact=window.dLabel(s);
  if(exact && exact!==s) return exact;
  if(lang==='ar') return s;
  if(!/[\u0600-\u06FF]/.test(s)) return s;
  return s.split(/(\s+|·|,|\(|\)|\/|\+|—|-)/).map(p=>{
    if(!/[\u0600-\u06FF]/.test(p)) return p;
    const d=window.dLabel(p);
    if(d && d!==p) return d;
    if(typeof stLabel==='function'){ const st=stLabel(p); if(st && st!==p) return st; }
    if(typeof fuelLabel==='function'){ const fl=fuelLabel(p); if(fl && fl!==p) return fl; }
    return p;
  }).join('');
};
window.scrubUiLang = function(root){
  if(!root) return;
  const skip=/^(INPUT|TEXTAREA|SCRIPT|STYLE)$/;
  const walk=document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n){
      const pe=n.parentElement;
      if(!pe || skip.test(pe.tagName)) return NodeFilter.FILTER_REJECT;
      if(pe.closest && (pe.closest('.print-doc') || pe.closest('#prevHost') || pe.closest('.rh-sheet') || pe.closest('.rechnung'))) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const nodes=[];
  while(walk.nextNode()) nodes.push(walk.currentNode);
  nodes.forEach(n=>{
    const nv=window.L(n.nodeValue);
    if(nv!==n.nodeValue) n.nodeValue=nv;
  });
  root.querySelectorAll('option').forEach(o=>{
    if(o.closest && (o.closest('.print-doc')||o.closest('#prevHost'))) return;
    const nv=window.L(o.textContent);
    if(nv!==o.textContent) o.textContent=nv;
  });
};
window.fuelLabel = function(s){
  const map={'فارغ':'fuelEmpty','ربع':'fuelQ','نصف':'fuelH','ممتلئ':'fuelF',empty:'fuelEmpty',quarter:'fuelQ',half:'fuelH',full:'fuelF'};
  return map[s]?t(map[s]):(s||'');
};
window.docLang = function(){
  const co = window.session && session.company;
  if(co && (co.country === 'DE' || co.id === 'de' || /AUTOSERVICE|Deutschland|Germany/i.test(co.name||''))) return 'de';
  if(co && co.country === 'ES') return 'es';
  return 'de';
};
window.applyUiLang = function(){
  const lang = (db && db.settings && db.settings.uiLang) || 'de';
  const rtl = window.WP_RTL.includes(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = rtl ? 'rtl' : 'ltr';
};
window.langOptions = function(selected){
  return window.WP_LANGS.map(([code,name])=>`<option value="${code}" ${code===selected?'selected':''}>${name} (${code})</option>`).join('');
};
(function(){
  const more={
    en:{
      purchasesTitle:'Purchases',scanPurchase:'Scan / upload invoice',manualBuy:'+ Manual purchase',
      invCount:'Invoice count',purchaseTotal:'Purchase total',paid:'Paid',pending:'Pending',
      document:'Document',send:'Send',viewDoc:'View',deleteBtn:'Delete',
      pickCustomerFirst:'Select a customer first',scanScheinTitle:'Scan vehicle registration',
      pickSchein:'Choose a Fahrzeugschein / Zulassungsbescheinigung photo',
      ocrHint:'The image is read in the browser. Check data before saving.',
      readingSchein:'Reading registration...',ocrFail:'Could not read the document',
      ocrManual:'Automatic read failed. Enter data manually.',readData:'Read data',
      pickScheinFirst:'Choose or photograph the document first',
      katyParts:'Katy / Henry parts',skuEnter:'Part number then Enter',fetchBtn:'Fetch',
      pasteLines:'Paste one part per line: no. | desc | qty | price',pasteAdd:'Paste and add',
      katyHint:'1) Open Katy/Henry for the car. 2) Copy number+name+price. 3) Paste here.',
      invLinesLbl:'Invoice lines',colType:'Type',colSku:'Item',colDesc:'Description',
      colQty:'Qty',colPrice:'Price',colSum:'Sum',addParts:'+ Parts',addLaborBtn:'+ Labor',
      chooseCustomer:'Select customer',needLine:'Add at least one line',
      needDesc:'Every line needs a description',needQtyPrice:'Qty and price must be over zero',
      needCustomer:'Select a customer or a vehicle linked to a customer',
      saveShowDesign:'Save and preview',addedFrom:'Added from',
      notFoundLocal:'Not found locally. Complete name and price or open Katy.',
      needSku:'Enter a part number',maxWeight:'Max weight (kg)',seats:'Seats',vClass:'Vehicle class',ratedRpm:'Rated speed (rpm)',
      scheinExtraFields:'Additional registration document fields',
      fieldGroupHint:'Grouped by page 1/2/3 of the currently configured scan report -- not a graphical replica of the original document.',
      cloudNotLinkedTitle:'Cloud not linked on this device',cloudNotLinkedBody:'Link this account to the cloud in Settings so it can sync with other devices.',
      cloudAuthFailTitle:'Cloud sign-in failed',cloudPendingTitle:'Records waiting to sync',
      cloudLinkNowBtn:'Link cloud now',cloudRelinkBtn:'Sign in to cloud again',cloudSyncNowBtn:'Sync now',
      cloudDetailsBtn:'Details',cloudDiagTitle:'Sync status',cloudDiagConnection:'Connection',cloudDiagAccount:'Account',
      cloudDiagWorkshop:'Workshop',cloudDiagPending:'Pending records',cloudDiagLastError:'Last error',cloudDiagNone:'None',
      cloudOnline:'Online',cloudOffline:'Offline -- will retry automatically when connectivity returns',
      cloudNoCompanyAccessTitle:'Signed in, but no access to this workshop',cloudNoCompanyAccessBody:'This cloud account is signed in correctly, but isn\'t granted access to this workshop\'s data. Contact the owner.',
      cloudSessionExpiredTitle:'Cloud session expired',cloudSessionExpiredBody:'Your cloud sign-in is no longer valid on this device. Sign in again to resume syncing.',
      cloudDataErrorTitle:'A record was rejected by the server',cloudNetworkTitle:'Can\'t reach the server right now',cloudNetworkBody:'Will retry automatically once connectivity returns.',
      cloudStatusOk:'Signed in and up to date',cloudSyncingNow:'Syncing...',cloudSyncDone:'Sync finished',
      syncDetailTitle:'Record sync status',syncDetailCloudId:'Cloud ID',syncDetailNotSynced:'Not yet synced to the cloud',syncDetailSynced:'Synced',
      syncDetailRetryBtn:'Retry now',syncDetailRetryOk:'Synced successfully',syncDetailRetryFail:'Still failing',
      readingAI:'Reading registration with AI...',ocrManual2:'Automatic read failed. Enter manually.',
      newCustShort:'New customer',scanOpenJob:'Scan registration — open job',
      kmNowEx:'Current mileage',repairNeeded:'Work required',saveOpenJob:'Save and open job',
      readPaper:'Read document',readFailClear:'Could not read. Take a clearer photo or enter manually.',
      enterKmSave:'Enter mileage then save',noPhotos:'No photos',
      showDesign:'Show design',newInv:'New invoice',noCar:'No vehicle',
      partsEuro:'Parts €',laborEuro:'Labor €',discEuro:'Discount €',taxPct2:'VAT %',
      quoteFee2:'Quote fee €',manualBuyTitle:'Manual purchase',notesItems:'Notes / items',
      delPurchase:'Delete purchase invoice?',scanBuy:'Scan / upload purchase invoice',
      clickFull:'Click for full view',supplierName:'Supplier name',netEuro:'Net €',taxEuro:'VAT €',
      saving:'Saving...',saveInv:'Save invoice',underMin:'Below minimum',limit:'min',
      scanExp:'Scan expense receipt',readingInv2:'Reading invoice...',expAdded:'Expense added',
      readAdd2:'Read and add',wsTrade:'Trade name',wsLegal:'Legal name',country:'Country',
      currency:'Currency',devStudio:'Developer studio',saveFailed:'Save failed'
    },
    de:{
      purchasesTitle:'Einkäufe',scanPurchase:'Beleg scannen / laden',manualBuy:'+ Manueller Einkauf',
      invCount:'Anzahl Belege',purchaseTotal:'Einkaufssumme',paid:'Bezahlt',pending:'Offen',
      document:'Beleg',send:'Senden',viewDoc:'Anzeigen',deleteBtn:'Löschen',
      pickCustomerFirst:'Zuerst einen Kunden wählen',scanScheinTitle:'Fahrzeugschein scannen',
      pickSchein:'Foto vom Fahrzeugschein / Zulassungsbescheinigung wählen',
      ocrHint:'Das Bild wird im Browser gelesen. Daten vor dem Speichern prüfen.',
      readingSchein:'Schein wird gelesen...',ocrFail:'Dokument konnte nicht gelesen werden',
      ocrManual:'Automatik fehlgeschlagen. Daten manuell eingeben.',readData:'Daten lesen',
      pickScheinFirst:'Zuerst Dokument wählen oder fotografieren',
      katyParts:'Katy- / Henry-Teile',skuEnter:'Teilenummer dann Enter',fetchBtn:'Abrufen',
      pasteLines:'Eine Position je Zeile: Nr. | Text | Menge | Preis',pasteAdd:'Einfügen und hinzufügen',
      katyHint:'1) Katy/Henry zum Fahrzeug öffnen. 2) Nr.+Name+Preis kopieren. 3) Hier einfügen.',
      invLinesLbl:'Rechnungspositionen',colType:'Art',colSku:'Pos.',colDesc:'Bezeichnung',
      colQty:'Menge',colPrice:'Preis',colSum:'Summe',addParts:'+ Teile',addLaborBtn:'+ Lohn',
      chooseCustomer:'Kunde wählen',needLine:'Mindestens eine Position',
      needDesc:'Jede Position braucht eine Bezeichnung',needQtyPrice:'Menge und Preis größer null',
      needCustomer:'Kunde oder zugeordnetes Fahrzeug wählen',
      saveShowDesign:'Speichern und Vorschau',addedFrom:'Übernommen aus',
      notFoundLocal:'Lokal nicht gefunden. Name und Preis ergänzen oder Katy öffnen.',
      needSku:'Teilenummer eingeben',maxWeight:'Zul. Gesamtmasse (kg)',seats:'Sitze',vClass:'Fahrzeugklasse',ratedRpm:'Nenndrehzahl (U/min)',
      scheinExtraFields:'Weitere Angaben laut Fahrzeugschein',
      fieldGroupHint:'Gruppierung nach Seite 1/2/3 des aktuell konfigurierten Scan-Berichts -- keine grafische Nachbildung des Originaldokuments.',
      cloudNotLinkedTitle:'Cloud auf diesem Gerät nicht verknüpft',cloudNotLinkedBody:'Dieses Konto in den Einstellungen mit der Cloud verknüpfen, damit es mit anderen Geräten synchronisiert.',
      cloudAuthFailTitle:'Cloud-Anmeldung fehlgeschlagen',cloudPendingTitle:'Datensätze warten auf Synchronisierung',
      cloudLinkNowBtn:'Jetzt mit der Cloud verknüpfen',cloudRelinkBtn:'Erneut bei der Cloud anmelden',cloudSyncNowBtn:'Jetzt synchronisieren',
      cloudDetailsBtn:'Details',cloudDiagTitle:'Synchronisierungsstatus',cloudDiagConnection:'Verbindung',cloudDiagAccount:'Konto',
      cloudDiagWorkshop:'Werkstatt',cloudDiagPending:'Ausstehende Datensätze',cloudDiagLastError:'Letzter Fehler',cloudDiagNone:'Keiner',
      cloudOnline:'Online',cloudOffline:'Offline -- wird automatisch erneut versucht, sobald die Verbindung zurückkehrt',
      cloudNoCompanyAccessTitle:'Angemeldet, aber kein Zugriff auf diese Werkstatt',cloudNoCompanyAccessBody:'Dieses Cloud-Konto ist korrekt angemeldet, hat aber keinen Zugriff auf die Daten dieser Werkstatt. Bitte den Inhaber kontaktieren.',
      cloudSessionExpiredTitle:'Cloud-Sitzung abgelaufen',cloudSessionExpiredBody:'Ihre Cloud-Anmeldung ist auf diesem Gerät nicht mehr gültig. Erneut anmelden, um die Synchronisierung fortzusetzen.',
      cloudDataErrorTitle:'Ein Datensatz wurde vom Server abgelehnt',cloudNetworkTitle:'Server derzeit nicht erreichbar',cloudNetworkBody:'Wird automatisch erneut versucht, sobald die Verbindung zurückkehrt.',
      cloudStatusOk:'Angemeldet und aktuell',cloudSyncingNow:'Synchronisiere...',cloudSyncDone:'Synchronisierung abgeschlossen',
      syncDetailTitle:'Synchronisierungsstatus des Datensatzes',syncDetailCloudId:'Cloud-ID',syncDetailNotSynced:'Noch nicht mit der Cloud synchronisiert',syncDetailSynced:'Synchronisiert',
      syncDetailRetryBtn:'Jetzt erneut versuchen',syncDetailRetryOk:'Erfolgreich synchronisiert',syncDetailRetryFail:'Weiterhin fehlgeschlagen',
      readingAI:'Schein wird per KI gelesen...',ocrManual2:'Automatik fehlgeschlagen. Manuell eingeben.',
      newCustShort:'Neuer Kunde',scanOpenJob:'Schein scannen — Auftrag öffnen',
      kmNowEx:'Aktueller km-Stand',repairNeeded:'Gewünschte Arbeit',saveOpenJob:'Speichern und Auftrag öffnen',
      readPaper:'Dokument lesen',readFailClear:'Lesen fehlgeschlagen. Schärferes Foto oder manuell.',
      enterKmSave:'km eingeben und speichern',noPhotos:'Keine Fotos',
      showDesign:'Layout zeigen',newInv:'Neue Rechnung',noCar:'Kein Fahrzeug',
      partsEuro:'Teile €',laborEuro:'Lohn €',discEuro:'Rabatt €',taxPct2:'MwSt. %',
      quoteFee2:'KV-Gebühr €',manualBuyTitle:'Manueller Einkauf',notesItems:'Notizen / Positionen',
      delPurchase:'Einkaufsbeleg löschen?',scanBuy:'Einkaufsbeleg scannen / laden',
      clickFull:'Für Vollansicht klicken',supplierName:'Lieferant',netEuro:'Netto €',taxEuro:'MwSt. €',
      saving:'Speichern...',saveInv:'Beleg speichern',underMin:'Unter Mindestbestand',limit:'Min.',
      scanExp:'Ausgabenbeleg scannen',readingInv2:'Beleg wird gelesen...',expAdded:'Ausgabe hinzugefügt',
      readAdd2:'Lesen und hinzufügen',wsTrade:'Handelsname',wsLegal:'Rechtsname',country:'Land',
      currency:'Währung',devStudio:'Entwicklerstudio',saveFailed:'Speichern fehlgeschlagen'
    },
    ar:{
      purchasesTitle:'المشتريات',scanPurchase:'تصوير / رفع فاتورة',manualBuy:'+ شراء يدوي',
      invCount:'عدد الفواتير',purchaseTotal:'إجمالي المشتريات',paid:'مدفوع',pending:'معلق',
      document:'المستند',send:'إرسال',viewDoc:'عرض',deleteBtn:'حذف',
      pickCustomerFirst:'اختر عميلاً أولاً',scanScheinTitle:'تصوير/رفع ورقة السيارة',
      pickSchein:'اختر صورة Fahrzeugschein / Zulassungsbescheinigung',
      ocrHint:'تتم قراءة الصورة في المتصفح. راجع البيانات قبل الحفظ.',
      readingSchein:'جارٍ قراءة ورقة السيارة...',ocrFail:'تعذرت قراءة ورقة السيارة',
      ocrManual:'تعذرت القراءة التلقائية. أدخل البيانات يدوياً.',readData:'قراءة البيانات',
      pickScheinFirst:'اختر أو صوّر الورقة أولاً',
      katyParts:'قطع Katy / Henry',skuEnter:'رقم القطعة ثم Enter',fetchBtn:'جلب',
      pasteLines:'الصق سطراً لكل قطعة: رقم | وصف | عدد | سعر',pasteAdd:'لصق وإضافة للجدول',
      katyHint:'1) افتح Katy/Henry بالسيارة. 2) انسخ رقم+اسم+سعر. 3) الصق هنا.',
      invLinesLbl:'بنود الفاتورة',colType:'النوع',colSku:'البند',colDesc:'الوصف',
      colQty:'العدد',colPrice:'السعر',colSum:'المجموع',addParts:'+ قطع غيار',addLaborBtn:'+ أجور عمالة',
      chooseCustomer:'اختر العميل',needLine:'أضف بند واحد على الأقل',
      needDesc:'كل بند يحتاج وصف',needQtyPrice:'العدد والسعر لازم أكبر من صفر',
      needCustomer:'اختر العميل أو سيارة مربوطة بعميل',
      saveShowDesign:'حفظ وعرض التصميم',addedFrom:'تمت الإضافة من',
      notFoundLocal:'ما انوجدت محلياً. كمّل الاسم والسعر أو افتح Katy.',
      needSku:'أدخل رقم القطعة',maxWeight:'الوزن الأقصى (kg)',seats:'عدد المقاعد',vClass:'فئة المركبة',ratedRpm:'سرعة الدوران الاسمية (U/min)',
      scheinExtraFields:'بيانات إضافية حسب ورقة السيارة',
      fieldGroupHint:'التجميع حسب الصفحة 1/2/3 من تقرير المسح المُفعَّل حاليًا -- وليس نسخة مطابقة بصريًا للمستند الأصلي.',
      cloudNotLinkedTitle:'السحابة غير مربوطة على هذا الجهاز',cloudNotLinkedBody:'اربط هذا الحساب بالسحابة من الإعدادات حتى تتم المزامنة مع الأجهزة الأخرى.',
      cloudAuthFailTitle:'فشل تسجيل الدخول للسحابة',cloudPendingTitle:'سجلات بانتظار المزامنة',
      cloudLinkNowBtn:'اربط السحابة الآن',cloudRelinkBtn:'أعد تسجيل الدخول للسحابة',cloudSyncNowBtn:'زامن الآن',
      cloudDetailsBtn:'التفاصيل',cloudDiagTitle:'حالة المزامنة',cloudDiagConnection:'الاتصال',cloudDiagAccount:'الحساب',
      cloudDiagWorkshop:'الورشة',cloudDiagPending:'سجلات معلّقة',cloudDiagLastError:'آخر خطأ',cloudDiagNone:'لا يوجد',
      cloudOnline:'متصل',cloudOffline:'غير متصل -- ستُعاد المحاولة تلقائيًا عند عودة الاتصال',
      cloudNoCompanyAccessTitle:'تم تسجيل الدخول، لكن لا صلاحية لهذه الورشة',cloudNoCompanyAccessBody:'حساب السحابة مسجَّل دخوله بشكل صحيح، لكنه غير مُصرَّح له بالوصول إلى بيانات هذه الورشة. تواصل مع مالك الحساب.',
      cloudSessionExpiredTitle:'انتهت جلسة السحابة',cloudSessionExpiredBody:'تسجيل دخولك للسحابة لم يعد صالحًا على هذا الجهاز. سجّل الدخول مجددًا لاستئناف المزامنة.',
      cloudDataErrorTitle:'رفض الخادم أحد السجلات',cloudNetworkTitle:'تعذر الوصول إلى الخادم الآن',cloudNetworkBody:'ستُعاد المحاولة تلقائيًا عند عودة الاتصال.',
      cloudStatusOk:'مسجَّل الدخول ومُحدَّث',cloudSyncingNow:'جارٍ المزامنة...',cloudSyncDone:'انتهت المزامنة',
      syncDetailTitle:'حالة مزامنة السجل',syncDetailCloudId:'معرّف السحابة',syncDetailNotSynced:'لم تتم مزامنته بالسحابة بعد',syncDetailSynced:'تمت المزامنة',
      syncDetailRetryBtn:'أعد المحاولة الآن',syncDetailRetryOk:'تمت المزامنة بنجاح',syncDetailRetryFail:'ما زالت فاشلة',
      readingAI:'جارٍ قراءة ورقة السيارة بالذكاء الاصطناعي...',ocrManual2:'تعذرت القراءة التلقائية. أدخل يدوياً.',
      newCustShort:'زبون جديد',scanOpenJob:'تصوير ورقة السيارة — فتح أمر',
      kmNowEx:'الكيلومتر الحالي',repairNeeded:'وصف التصليح المطلوب',saveOpenJob:'حفظ وفتح الأمر',
      readPaper:'قراءة الورقة',readFailClear:'تعذرت القراءة. صوّر أوضح أو أدخل يدوياً.',
      enterKmSave:'أدخل الكم ثم اضغط حفظ',noPhotos:'لا صور',
      showDesign:'عرض التصميم',newInv:'فاتورة جديدة',noCar:'بدون سيارة',
      partsEuro:'القطع €',laborEuro:'الأجور €',discEuro:'الخصم €',taxPct2:'الضريبة %',
      quoteFee2:'رسوم التقدير €',manualBuyTitle:'شراء يدوي',notesItems:'ملاحظات / الأصناف',
      delPurchase:'حذف فاتورة الشراء؟',scanBuy:'تصوير / رفع فاتورة شراء',
      clickFull:'اضغط للعرض الكامل',supplierName:'اسم المورد',netEuro:'الصافي €',taxEuro:'الضريبة €',
      saving:'جاري الحفظ...',saveInv:'حفظ الفاتورة',underMin:'تحت الحد الأدنى',limit:'حد',
      scanExp:'تصوير فاتورة مصروف',readingInv2:'جاري قراءة الفاتورة...',expAdded:'تمت إضافة المصروف',
      readAdd2:'قراءة وإضافة',wsTrade:'الاسم التجاري',wsLegal:'الاسم القانوني',country:'الدولة',
      currency:'العملة',devStudio:'استوديو التطوير',saveFailed:'فشل الحفظ'
    }
  };
  ['en','de','ar'].forEach(c=>{ if(WP_I18N[c]) Object.assign(WP_I18N[c], more[c]); });
  ['tr','sr','ru','pl','es'].forEach(c=>{
    if(WP_I18N[c] && WP_I18N.de) WP_I18N[c]=Object.assign({}, WP_I18N.de, WP_I18N[c]);
  });
})();
window.payLabel=function(p){
  const m={'open':'payOpen','offen':'payOpen','غير محدد':'payOpen','cash':'payCash','نقدي':'payCash','Bar':'payCash','card':'payCard','بطاقة':'payCard','bank':'payBank','تحويل بنكي':'payBank'};
  return m[p]?t(m[p]):(p||'');
};
window.payCode=function(p){
  if(['cash','نقدي',t('payCash')].includes(p)) return 'cash';
  if(['card','بطاقة',t('payCard')].includes(p)) return 'card';
  if(['bank','تحويل بنكي',t('payBank')].includes(p)) return 'bank';
  return 'open';
};

// Datenimport
window.WP_IMPORT_TEXT = {
  title:['Datenimport','استيراد البيانات'],back:['Einstellungen','الإعدادات'],
  local:['Die Vorschau entsteht auf diesem Gerät. Gespeicherte Daten gehören zur aktiven Werkstatt und werden mit der Cloud abgeglichen. Der Verlauf bleibt auf diesem Gerät. Mitarbeiter bitte unter „Mitarbeiter & Lohn“ anlegen.','المعاينة بتصير على هالجهاز. البيانات المحفوظة بتتبع الورشة الحالية وبتتزامن مع السحابة. السجل بيضل على هالجهاز. الموظفين ضيفهم من «الموظفون والرواتب».'],
  choose:['Datei auswählen','اختر ملفاً'],rows:['Zeilen','صفوف'],kind:['Datensatzart','نوع البيانات'],
  unknown:['Nicht erkannt – bitte auswählen','غير معروف، اختر النوع'],ignore:['Ignorieren','تجاهل'],
  mapped:['Zugeordnete Spalten','الأعمدة المرتبطة'],left:['Übrige Spalten','الأعمدة المتبقية'],
  created:['Neu','جديد'],matches:['Treffer','تطابقات'],existing:['Vorhanden','الموجود'],incoming:['Aus der Datei','من الملف'],
  filled:['Ergänzungen','الإضافات'],decision:['Aktion','الإجراء'],skip:['Überspringen','تخطي'],
  fill:['Nur leere Felder ergänzen','ملء الحقول الفارغة فقط'],nothing:['Keine leeren Felder zum Ergänzen – übersprungen','لا حقول فارغة للإكمال، سيتم التخطي'],
  invalid:['Nicht importierbar','تعذّر الاستيراد'],save:['Import speichern','حفظ الاستيراد'],confirmSave:['Neue Datensätze und gewählte Ergänzungen jetzt speichern?','هل تريد حفظ السجلات الجديدة والإضافات المحددة الآن؟'],
  history:['Importverlauf','سجل الاستيراد'],undo:['Rückgängig','تراجع'],confirmUndo:['Unveränderte, ungenutzte Datensätze entfernen oder wiederherstellen?','حذف أو استعادة السجلات غير المعدّلة وغير المستخدمة؟'],
  removed:['Entfernt','حُذف'],restored:['Wiederhergestellt','استُعيد'],edited:['Seit dem Import geändert','عُدّل بعد الاستيراد'],missing:['Nicht mehr vorhanden','لم يعد موجوداً'],
  used_invoices:['In Rechnung verwendet','مستخدم في فاتورة'],used_repairs:['In Auftrag verwendet','مستخدم في أمر إصلاح'],used_appointments:['In Termin verwendet','مستخدم في موعد'],
  used_vehicles:['Mit Fahrzeug verknüpft','مرتبط بمركبة'],used_oldInvoices:['In alter Rechnung verwendet','مستخدم في فاتورة قديمة'],used_tyreSets:['Im Reifenlager verwendet','مستخدم في مستودع الإطارات'],
  used_estimates:['In Angebot verwendet','مستخدم في عرض سعر'],used_journal:['Im Journal verwendet','مستخدم في دفتر اليومية'],
  pdf:['PDF benötigt einen externen Leser. Bitte eine Tabelle wählen.','يتطلب PDF قارئاً خارجياً. اختر جدولاً.'],sizeLimit:['Datei über 15 MB','الملف أكبر من 15 ميغابايت'],
  unreadable:['Keine lesbare Tabelle','لم يتم العثور على جدول مقروء'],denied:['Kein Zugriff','غير مسموح'],failed:['Speichern fehlgeschlagen','تعذّر الحفظ'],
  stale:['Daten geändert. Bitte erneut prüfen.','تغيّرت البيانات. راجعها مجدداً.'],repeated:['Zielfeld mehrfach gewählt','تم اختيار الحقل أكثر من مرة'],
  unmapped:['Keine verwertbaren zugeordneten Werte','لا قيم صالحة مرتبطة'],missingPerson:['Name, Kennzeichen oder FIN fehlt','الاسم أو اللوحة أو رقم الهيكل مفقود'],missingCar:['Fahrzeug nicht gefunden','المركبة غير موجودة'],
  conflict:['Widersprüchliche Summen','مجاميع متضاربة'],invalid_employees:['Name fehlt','الاسم مفقود'],employeesTeam:['Mitarbeiter werden hier nicht angelegt. Bitte unter „Mitarbeiter & Lohn“ eintragen.','الموظفين ما بينضافوا من هون. ضيفهم من «الموظفون والرواتب».'],cloudLeft:['Warten noch auf die Cloud (werden automatisch gesendet)','لسا ناطرين السحابة (بينبعتوا لحالهم)'],invalid_stock:['Name oder Menge ungültig','الاسم أو الكمية غير صالحة'],
  invalid_purchases:['Lieferant, Betrag oder Datum ungültig','المورد أو المبلغ أو التاريخ غير صالح'],invalid_expenses:['Datum, Betrag oder Beschreibung ungültig','التاريخ أو المبلغ أو الوصف غير صالح'],
  invalid_invoices:['Nummer, Datum oder Summe ungültig','الرقم أو التاريخ أو المجموع غير صالح'],invalid_tyres:['Größe, Zuordnung oder Datum ungültig','المقاس أو الربط أو التاريخ غير صالح'],
  invalid_repairs:['Auftragstext oder Datum ungültig','وصف الإصلاح أو التاريخ غير صالح'],invalid_appointments:['Datum oder Uhrzeit ungültig','التاريخ أو الوقت غير صالح'],
  match_customers:['Gleicher Name und vereinbare Kontaktdaten','نفس الاسم وبيانات اتصال متوافقة'],match_vehicles:['FIN oder Kennzeichen','رقم الهيكل أو اللوحة'],
  match_stock:['Artikelnummer oder Name','رقم الصنف أو اسمه'],match_employees:['Gleicher Name','نفس الاسم'],match_invoices:['Rechnungsnummer und Datum','رقم الفاتورة والتاريخ'],
  match_tyres:['Fahrzeug oder Kunde, Saison, Größe und Lagerplatz','المركبة أو الزبون والموسم والمقاس والموقع'],match_appointments:['Fahrzeug, Datum und Uhrzeit','المركبة والتاريخ والوقت'],
  match_purchases:['Lieferant und Belegnummer oder Betrag und Datum','المورد ورقم المستند أو المبلغ والتاريخ'],match_expenses:['Datum, Betrag und Belegnummer oder Text','التاريخ والمبلغ ورقم المستند أو النص'],
  match_repairs:['Fahrzeug und Beanstandung bei offenem Auftrag oder gleichem Datum','المركبة والشكوى مع أمر مفتوح أو نفس التاريخ'],
  customers:['Kunden und Fahrzeuge','الزبائن والمركبات'],vehicles:['Fahrzeuge','المركبات'],employees:['Mitarbeiter','الموظفون'],stock:['Lagerartikel','المخزون'],
  purchases:['Einkäufe','المشتريات'],expenses:['Ausgaben','المصروفات'],invoices:['Alte Rechnungen (Archiv)','الفواتير القديمة (الأرشيف)'],appointments:['Termine','المواعيد'],repairs:['Aufträge','أوامر الإصلاح'],tyres:['Reifenlager','مستودع الإطارات'],journal:['Journal','اليومية'],
  number:['Nummer','الرقم'],salutation:['Anrede','اللقب'],first:['Vorname','الاسم الأول'],last:['Nachname','الكنية'],name:['Name','الاسم'],company:['Firma','الشركة'],
  street:['Straße','الشارع'],zip:['PLZ','الرمز البريدي'],city:['Ort','المدينة'],address:['Adresse','العنوان'],phone:['Telefon','الهاتف'],mobile:['Mobil','الجوال'],email:['E-Mail','البريد الإلكتروني'],taxId:['Steuer-ID','الرقم الضريبي'],country:['Land','البلد'],
  plate:['Kennzeichen','اللوحة'],vin:['FIN','رقم الهيكل'],make:['Marke','الماركة'],model:['Modell','الطراز'],year:['Baujahr','سنة الصنع'],firstReg:['Erstzulassung','أول تسجيل'],hsn:['HSN','رمز الصانع'],tsn:['TSN','رمز الطراز'],engine:['Motor','المحرك'],kw:['Leistung (kW)','القدرة بالكيلوواط'],hp:['PS','حصان'],ccm:['Hubraum','سعة المحرك'],fuel:['Kraftstoff','الوقود'],km:['Kilometer','الكيلومترات'],hu:['HU','الفحص الفني'],paint:['Farbe','اللون'],gearbox:['Getriebe','ناقل الحركة'],seats:['Sitze','المقاعد'],
  maxWeight:['Gesamtgewicht','الوزن الكلي'],unladenWeight:['Leergewicht','الوزن الفارغ'],vehicleClass:['Fahrzeugklasse','فئة المركبة'],emissionClass:['Abgasnorm','معيار الانبعاث'],emissionCode:['Emissionscode','رمز الانبعاث'],ratedRpm:['Nenndrehzahl','سرعة الدوران'],tireAxle1:['Reifen Achse 1','إطارات المحور الأول'],tireAxle2:['Reifen Achse 2','إطارات المحور الثاني'],nextServiceKm:['Nächster Service (km)','الصيانة القادمة (كم)'],brakeFront:['Bremse vorn','الفرامل الأمامية'],brakeRear:['Bremse hinten','الفرامل الخلفية'],notes:['Notizen','الملاحظات'],
  empNo:['Personalnummer','رقم الموظف'],job:['Tätigkeit','الوظيفة'],hireDate:['Eintritt','تاريخ التعيين'],salary:['Gehalt','الراتب'],hourly:['Stundenlohn','أجر الساعة'],weekHours:['Wochenstunden','ساعات الأسبوع'],active:['Aktiv','نشط'],
  supplier:['Lieferant','المورد'],invoiceNo:['Eingangsnummer','رقم فاتورة المورد'],date:['Datum','التاريخ'],net:['Netto','الصافي'],tax:['Steuer','الضريبة'],gross:['Brutto','الإجمالي'],rate:['Steuersatz','نسبة الضريبة'],status:['Status','الحالة'],items:['Artikel','الأصناف'],payee:['Empfänger','المستلم'],receiptNo:['Belegnummer','رقم المستند'],note:['Notiz','ملاحظة'],category:['Kategorie','الفئة'],method:['Zahlungsart','طريقة الدفع'],
  sku:['Artikelnummer','رقم الصنف'],qty:['Menge','الكمية'],minQty:['Mindestbestand','الحد الأدنى'],buy:['Einkaufspreis','سعر الشراء'],sell:['Verkaufspreis','سعر البيع'],maker:['Hersteller','الصانع'],ean:['EAN','الباركود'],hall:['Halle','القاعة'],loc:['Lagerplatz','موقع التخزين'],custNo:['Kundennummer','رقم الزبون'],customer:['Kunde','الزبون'],season:['Saison','الموسم'],brand:['Fabrikat','الماركة'],profile:['Profil','النقشة'],size:['Größe','المقاس'],depth:['Profiltiefe','عمق النقشة'],depthVL:['Tiefe vorne links','العمق الأمامي الأيسر'],depthVR:['Tiefe vorne rechts','العمق الأمامي الأيمن'],depthHL:['Tiefe hinten links','العمق الخلفي الأيسر'],depthHR:['Tiefe hinten rechts','العمق الخلفي الأيمن'],dot:['DOT','تاريخ التصنيع'],rim:['Felge','الجنط'],shelf:['Regal','الرف'],
  time:['Uhrzeit','الوقت'],tech:['Mechaniker','الفني'],reason:['Grund','السبب'],complaint:['Beanstandung','الشكوى'],work:['Arbeit','العمل'],orderNo:['Auftragsnummer','رقم الطلب'],hours:['Stunden','الساعات'],invNo:['Rechnungsnummer','رقم الفاتورة'],lines:['Positionen','البنود'],
  customerId:['Kundenverweis','مرجع الزبون'],vehicleId:['Fahrzeugverweis','مرجع المركبة'],contact:['Kontakt','جهة الاتصال'],description:['Beschreibung','الوصف'],wheels:['Räder','العجلات']
};
for (const [field,key] of Object.entries({
  kdNr:'custNo',companyName:'company',customerName:'customer',firstRegistration:'firstReg',engine_power_kw:'kw',
  engine_displacement_cm3:'ccm',fuel_type:'fuel',nextHu:'hu',gearboxCode:'gearbox',brakeCodeFront:'brakeFront',
  brakeCodeRear:'brakeRear',specialNotes:'notes',hourly_rate:'hourly',hire_date:'hireDate',invoice_number:'invoiceNo',
  receipt_number:'receiptNo',warehouse:'hall',total_amount:'gross',subtotal:'net',tax_amount:'tax',net_amount:'net',
  taxRate:'rate',payment_method:'method',payment_status:'status'
})) window.WP_IMPORT_TEXT[field]=window.WP_IMPORT_TEXT[key];
