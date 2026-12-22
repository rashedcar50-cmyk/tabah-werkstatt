// Maxi as the mechanic's helper (owner 22.12.2026). Reads generic OBD-II trouble codes, the symptoms and live values
// the mechanic gives, and returns typical causes in order with test steps. Everything here is general knowledge
// about the standardised codes (SAE J2012 / ISO 15031-6) in our own words: no manufacturer values, no wiring
// diagrams, no invented numbers. Manufacturer data comes from TecRMI once the workshop has that licence.
(function (W) {
  const WP = W.WP = W.WP || {};
  const L = ['de', 'ar', 'en'], at = (lang) => Math.max(0, L.indexOf(lang === 'de' || lang === 'ar' ? lang : 'en'));
  // ---- causes and test steps, shared by the code families ----
  const C = {
    leak: ['Falschluft (Ansaugschlauch, Unterdruckschläuche, Kurbelgehäuseentlüftung, Dichtungen)', 'تسريب هواء (خرطوم السحب، خراطيم الفاكيوم، تهوية علبة المرفق، الجوانات)', 'Intake or vacuum leak (intake hose, vacuum lines, crankcase ventilation, gaskets)'],
    maf: ['Luftmassenmesser verschmutzt oder defekt', 'حساس كتلة الهواء (MAF) وسخ أو تالف', 'MAF sensor dirty or faulty'],
    fuelLow: ['Kraftstoffdruck zu niedrig (Pumpe, Filter, Druckregler)', 'ضغط وقود منخفض (الطرمبة، الفلتر، منظم الضغط)', 'Low fuel pressure (pump, filter, regulator)'],
    fuelHigh: ['Kraftstoffdruck zu hoch (Druckregler, Rücklauf)', 'ضغط وقود مرتفع (منظم الضغط، خط الراجع)', 'High fuel pressure (regulator, return line)'],
    injector: ['Einspritzventil verschmutzt, undicht oder elektrisch defekt', 'بخاخ وسخ أو مسرّب أو فيه عطل كهربائي', 'Injector clogged, leaking or electrically faulty'],
    plug: ['Zündkerzen verschlissen oder falsch', 'بواجي مستهلكة أو غير مناسبة', 'Spark plugs worn or of the wrong type'],
    coil: ['Zündspule oder Zündkabel/Stecker defekt', 'كويل الإشعال أو السلك/الفيشة تالف', 'Ignition coil or lead/connector faulty'],
    compression: ['Mechanischer Schaden (Kompression, Ventile, Kopfdichtung)', 'عطل ميكانيكي (ضغط الأسطوانة، الصبابات، جوان الراس)', 'Mechanical fault (compression, valves, head gasket)'],
    exhLeak: ['Undichtigkeit im Abgas vor der Sonde', 'تسريب بالعادم قبل الحساس', 'Exhaust leak ahead of the sensor'],
    o2: ['Lambdasonde gealtert oder defekt', 'حساس الأوكسجين (لامبدا) قديم أو تالف', 'Oxygen sensor aged or faulty'],
    wiring: ['Kabel, Stecker oder Masse des betroffenen Bauteils', 'الأسلاك أو الفيشة أو الأرضي للقطعة المعنية', 'Wiring, connector or ground of the affected part'],
    fuse: ['Sicherung oder Relais der Versorgung', 'الفيوز أو الريليه', 'Fuse or relay of the supply'],
    cat: ['Katalysator gealtert oder beschädigt', 'دبّة التلوث (الكتلايزر) قديمة أو متضررة', 'Catalytic converter aged or damaged'],
    purge: ['Tankentlüftungsventil hängt offen', 'صمام تهوية الخزان (purge) عالق مفتوح', 'EVAP purge valve stuck open'],
    ect: ['Kühlmitteltemperatursensor liefert falschen Wert', 'حساس حرارة المي يعطي قراءة غلط', 'Coolant temperature sensor reads wrong'],
    airFilter: ['Luftfilter stark verschmutzt', 'فلتر الهواء مسدود', 'Air filter badly clogged'],
    thermostat: ['Thermostat hängt offen', 'الترموستات عالق مفتوح', 'Thermostat stuck open'],
    coolant: ['Kühlmittelstand zu niedrig oder Luft im System', 'مي الرادياتير ناقصة أو في هوا بالدورة', 'Coolant level low or air in the system'],
    sensor: ['Der gemeldete Sensor selbst', 'الحساس المذكور نفسه', 'The reported sensor itself'],
    cap: ['Tankdeckel undicht oder nicht richtig geschlossen', 'غطا الخزان مو محكم أو جوانه تالف', 'Fuel cap leaking or not closed properly'],
    evapHose: ['Schläuche oder Aktivkohlebehälter der Tankentlüftung undicht', 'خراطيم أو علبة الفحم لتهوية الخزان فيها تسريب', 'EVAP hoses or charcoal canister leaking'],
    vent: ['Belüftungsventil der Tankentlüftung', 'صمام التهوية (vent) لنظام الخزان', 'EVAP vent valve'],
    egrValve: ['AGR-Ventil verkokt oder hängt', 'صمام EGR مكربن أو عالق', 'EGR valve carbon-fouled or sticking'],
    egrPass: ['AGR-Kanäle oder AGR-Kühler zugesetzt', 'مجاري أو مبرّد EGR مسدودة', 'EGR passages or cooler clogged'],
    timing: ['Steuerkette oder Zahnriemen gelängt oder versetzt', 'جنزير أو قشاط التوقيت مرخي أو مزاح', 'Timing chain or belt stretched or jumped'],
    oil: ['Ölstand, falsches oder altes Öl, Öldruck', 'مستوى الزيت، زيت غلط أو قديم، ضغط الزيت', 'Oil level, wrong or old oil, oil pressure'],
    vvt: ['Nockenwellenversteller oder sein Magnetventil', 'مغيّر توقيت الكامات (VVT) أو صمامه', 'Camshaft adjuster or its solenoid'],
    boostLeak: ['Ladeluftstrecke undicht (Schläuche, Ladeluftkühler)', 'تسريب بخط هوا التيربو (الخراطيم، الإنتركولر)', 'Charge air leak (hoses, intercooler)'],
    actuator: ['Ladedrucksteller, Wastegate oder verstellbare Leitschaufeln schwergängig', 'محرك التحكم بالتيربو أو الويست غيت أو الريش المتغيرة عالقة', 'Boost actuator, wastegate or variable vanes sticking'],
    boostValve: ['Ladedruckregelventil oder Unterdruckversorgung', 'صمام تنظيم ضغط التيربو أو خط الفاكيوم', 'Boost control valve or vacuum supply'],
    turbo: ['Turbolader verschlissen', 'التيربو مستهلك', 'Turbocharger worn'],
    battery: ['Batterie schwach oder defekt', 'البطارية ضعيفة أو تالفة', 'Battery weak or faulty'],
    alternator: ['Generator oder Regler lädt nicht richtig', 'الدينمو أو المنظم ما عم يشحن منيح', 'Alternator or regulator not charging correctly'],
    ground: ['Masse- und Plusverbindungen, Polklemmen', 'وصلات الأرضي والموجب وأقطاب البطارية', 'Ground and positive connections, battery terminals'],
    module: ['Steuergerät selbst (erst nach Prüfung von Spannung und Leitungen)', 'الكمبيوتر نفسه (بعد فحص الكهربا والأسلاك)', 'The control unit itself (only after checking supply and wiring)'],
    can: ['CAN-Leitungen oder Stecker (Unterbrechung, Kurzschluss, Korrosion)', 'خطوط CAN أو الفيش (قطع، شورت، صدأ)', 'CAN wiring or connectors (open, short, corrosion)'],
    dpfLoad: ['Partikelfilter mit Ruß oder Asche beladen', 'فلتر الجزيئات (DPF) مليان سخام أو رماد', 'Particulate filter loaded with soot or ash'],
    dpfSensor: ['Differenzdrucksensor oder seine Schläuche', 'حساس فرق الضغط أو خراطيمه', 'Differential pressure sensor or its hoses'],
    shortTrips: ['Kurzstrecke, Regeneration nicht abgeschlossen', 'مشاوير قصيرة والتجديد ما اكتمل', 'Short trips, regeneration not completed'],
    glow: ['Glühkerze defekt', 'بوجية التسخين تالفة', 'Glow plug faulty'],
    glowModule: ['Glühzeitsteuergerät oder Relais', 'كمبيوتر أو ريليه بواجي التسخين', 'Glow control unit or relay'],
    throttle: ['Drosselklappe verschmutzt oder defekt', 'بوابة الهوا (الثروتل) وسخة أو تالفة', 'Throttle body dirty or faulty'],
    pedal: ['Fahrpedalgeber', 'حساس دعسة البنزين', 'Accelerator pedal sensor'],
    atf: ['Getriebeölstand oder Getriebeölzustand', 'مستوى أو حالة زيت القير', 'Transmission fluid level or condition'],
    valveBody: ['Magnetventile oder Schieberkasten', 'صمامات أو بلوك صمامات القير', 'Solenoids or valve body'],
    tcc: ['Wandlerüberbrückungskupplung', 'كلتش محوّل العزم', 'Torque converter clutch'],
    speed: ['Geschwindigkeits- oder Drehzahlsensor oder sein Geberrad', 'حساس السرعة أو الدوران أو الترس تبعه', 'Speed sensor or its tone wheel'],
    adblue: ['AdBlue-Qualität, Dosierung oder NOx-Sensor', 'جودة AdBlue أو الحقن أو حساس NOx', 'AdBlue quality, dosing or NOx sensor'],
    runner: ['Saugrohrklappen oder ihr Steller/Geber', 'بوابات مجمع السحب أو محركها/حساسها', 'Intake manifold flaps or their actuator/sensor'],
    other: ['Ursache der anderen gespeicherten Fehler (Aussetzer, Gemisch)', 'سبب الأكواد التانية المخزّنة (تقطيع، خليط)', 'The cause of the other stored codes (misfire, mixture)'],
  };
  const S = {
    freeze: ['Fehlerspeicher vollständig auslesen und Freeze-Frame-Daten notieren, erst danach löschen', 'اقرأ كل الأكواد وسجّل بيانات Freeze Frame قبل المسح', 'Read all codes and note the freeze frame data before clearing'],
    others: ['Zuerst die anderen gespeicherten Fehler beheben, sie können diesen auslösen', 'صلّح الأكواد التانية أول، ممكن تكون هي السبب', 'Fix the other stored codes first, they can cause this one'],
    visual: ['Sichtprüfung: Schläuche, Stecker, Kabel, Undichtigkeiten', 'فحص بالنظر: الخراطيم، الفيش، الأسلاك، التسريبات', 'Visual check: hoses, connectors, wiring, leaks'],
    trims: ['Kraftstoffkorrekturen (kurz und lang) im Leerlauf und bei erhöhter Drehzahl vergleichen', 'قارن تصحيحات الوقود (القصير والطويل) عالرلنتي ومع رفع الدوران', 'Compare short and long fuel trims at idle and at raised engine speed'],
    smoke: ['Ansaugtrakt mit Rauchgerät auf Falschluft prüfen', 'افحص السحب بجهاز الدخان لتسريب الهوا', 'Smoke-test the intake for leaks'],
    mafCheck: ['Luftmassenwert mit dem Sollwert des Herstellers vergleichen', 'قارن قراءة MAF مع قيمة المصنّع', 'Compare the MAF reading with the manufacturer value'],
    fuelTest: ['Kraftstoffdruck mit Manometer nach Herstellerwert prüfen', 'افحص ضغط الوقود بالساعة حسب قيمة المصنّع', 'Measure fuel pressure against the manufacturer value'],
    swap: ['Zündspule und Kerze mit einem anderen Zylinder tauschen: wandert der Aussetzer mit?', 'بدّل الكويل والبوجية مع أسطوانة تانية: هل انتقل التقطيع؟', 'Swap coil and plug with another cylinder: does the misfire move?'],
    plugLook: ['Kerzenbild aller Zylinder vergleichen', 'قارن شكل البواجي بكل الأسطوانات', 'Compare the spark plugs of all cylinders'],
    injTest: ['Einspritzventile prüfen (Widerstand, Ansteuerung, Mengenvergleich)', 'افحص البخاخات (المقاومة، الإشارة، مقارنة الكميات)', 'Test the injectors (resistance, control signal, balance)'],
    comp: ['Kompression oder Druckverlust messen', 'قِس ضغط الأسطوانات أو تسريب الضغط', 'Measure compression or leak-down'],
    o2Live: ['Sondensignale vor und nach Katalysator bei warmem Motor vergleichen', 'قارن إشارات حساسات الأوكسجين قبل وبعد الدبّة والمحرك حامي', 'Compare the sensor signals before and after the catalyst with a warm engine'],
    exh: ['Abgasanlage auf Undichtigkeit prüfen', 'افحص العادم للتسريب', 'Check the exhaust for leaks'],
    elec: ['Versorgung, Masse und Signalleitung am Stecker messen (Schaltplan nötig)', 'قِس التغذية والأرضي وخط الإشارة عند الفيشة (بدك مخطط كهربا)', 'Measure supply, ground and signal at the connector (wiring diagram needed)'],
    fuseCheck: ['Sicherungen und Relais prüfen', 'افحص الفيوزات والريليهات', 'Check fuses and relays'],
    resist: ['Widerstand des Bauteils mit dem Herstellerwert vergleichen', 'قارن مقاومة القطعة مع قيمة المصنّع', 'Compare the part\'s resistance with the manufacturer value'],
    tempCompare: ['Temperaturwert mit einem Thermometer vergleichen, kalt und warm', 'قارن قراءة الحرارة مع ميزان حرارة، بارد وحامي', 'Compare the temperature reading with a thermometer, cold and warm'],
    warmup: ['Aufwärmen beobachten: wird die Betriebstemperatur erreicht und gehalten?', 'راقب التسخين: هل بيوصل لحرارة التشغيل وبيثبت؟', 'Watch the warm-up: is operating temperature reached and held?'],
    capCheck: ['Tankdeckel und Dichtung prüfen, richtig schließen', 'افحص غطا الخزان وجوانه وسكّره منيح', 'Check the fuel cap and its seal, close it properly'],
    evapSmoke: ['Tankentlüftung mit dem Rauchgerät prüfen', 'افحص نظام تهوية الخزان بجهاز الدخان', 'Smoke-test the EVAP system'],
    valveAct: ['Ventil oder Steller mit dem Tester ansteuern und Funktion prüfen', 'شغّل الصمام أو المحرك من جهاز الفحص وتأكد من حركته', 'Actuate the valve or actuator with the scan tool and check its function'],
    egrClean: ['AGR-Ventil und Kanäle auf Verkokung prüfen', 'افحص صمام ومجاري EGR من الكربون', 'Check EGR valve and passages for carbon'],
    oilCheck: ['Ölstand, Ölsorte und Wechselintervall prüfen', 'افحص مستوى الزيت ونوعه وموعد غياره', 'Check oil level, grade and change interval'],
    timingCheck: ['Steuerzeiten nach Herstellerangabe prüfen', 'افحص التوقيت حسب تعليمات المصنّع', 'Check valve timing per manufacturer instructions'],
    scope: ['Nockenwellen- und Kurbelwellensignal vergleichen (Oszilloskop)', 'قارن إشارة الكام والكرنك (أوسيلوسكوب)', 'Compare cam and crank signals (oscilloscope)'],
    boostTest: ['Ladeluftstrecke abdrücken', 'اضغط خط هوا التيربو وافحص التسريب', 'Pressure-test the charge air path'],
    actCheck: ['Ladedrucksteller auf Leichtgängigkeit und Ansteuerung prüfen', 'افحص حركة وتشغيل محرك التيربو', 'Check the boost actuator for free movement and control'],
    boostLive: ['Soll- und Ist-Ladedruck bei einer Probefahrt vergleichen', 'قارن ضغط التيربو المطلوب والفعلي بتجربة عالطريق', 'Compare requested and actual boost on a road test'],
    batt: ['Batteriespannung in Ruhe und beim Start und die Ladespannung bei laufendem Motor messen', 'قِس فولت البطارية واقف وعند التشغيل، وفولت الشحن والمحرك شغال', 'Measure battery voltage at rest and while cranking, and the charging voltage with the engine running'],
    grounds: ['Massepunkte und Polklemmen reinigen und festziehen', 'نضّف وشدّ نقاط الأرضي وأقطاب البطارية', 'Clean and tighten grounds and battery terminals'],
    canCheck: ['CAN-Bus messen (Abschlusswiderstand, Pegel), Steuergerät für Steuergerät', 'قِس خط CAN (مقاومة النهاية، الجهد)، كمبيوتر كمبيوتر', 'Measure the CAN bus (termination, levels), module by module'],
    supply: ['Versorgung und Masse des nicht erreichbaren Steuergeräts prüfen', 'افحص تغذية وأرضي الكمبيوتر يلي ما عم يرد', 'Check supply and ground of the module that does not answer'],
    dpfLive: ['Differenzdruck und Rußbeladung in den Messwerten ansehen', 'شوف فرق الضغط ونسبة السخام بالقيم الحية', 'Look at differential pressure and soot load in the live data'],
    dpfHoses: ['Druckschläuche des Sensors auf Risse und Verstopfung prüfen', 'افحص خراطيم الحساس من الشقوق والانسداد', 'Check the sensor hoses for cracks and blockage'],
    regen: ['Regeneration nach Herstellerangabe durchführen', 'اعمل تجديد حسب تعليمات المصنّع', 'Run a regeneration per manufacturer instructions'],
    glowTest: ['Glühkerzen einzeln messen (Widerstand oder Strom)', 'قِس بواجي التسخين وحدة وحدة (مقاومة أو تيار)', 'Measure the glow plugs one by one (resistance or current)'],
    throttleClean: ['Drosselklappe prüfen, reinigen und anlernen', 'افحص ونضّف الثروتل واعمل له تعريف', 'Inspect, clean and adapt the throttle body'],
    atfCheck: ['Getriebeölstand und -zustand nach Herstellerangabe prüfen', 'افحص مستوى وحالة زيت القير حسب المصنّع', 'Check transmission fluid level and condition per manufacturer'],
    tcmCodes: ['Fehlerspeicher des Getriebesteuergeräts auslesen', 'اقرأ أكواد كمبيوتر القير', 'Read the transmission control unit\'s codes'],
    adblueCheck: ['AdBlue-Qualität und Füllstand prüfen, NOx-Werte ansehen', 'افحص جودة ومستوى AdBlue وشوف قراءات NOx', 'Check AdBlue quality and level, look at the NOx values'],
    verify: ['Nach der Reparatur löschen, Probefahrt machen, erneut auslesen', 'بعد التصليح امسح الأكواد، جرّب عالطريق، واقرأ من جديد', 'After the repair clear the codes, road test and read again'],
  };
  // family: typical causes first to last, then the tests in a sensible order.
  const F = {
    misfire: ['coil plug injector leak fuelLow compression', 'swap plugLook trims injTest comp'],
    misfireAll: ['leak plug coil fuelLow maf compression', 'trims smoke plugLook fuelTest comp'],
    lean: ['leak maf fuelLow injector exhLeak o2', 'visual trims smoke mafCheck fuelTest'],
    rich: ['injector fuelHigh maf purge ect airFilter', 'trims fuelTest injTest valveAct tempCompare'],
    cat: ['cat exhLeak o2', 'o2Live exh'],
    o2: ['o2 wiring exhLeak leak', 'visual o2Live elec exh'],
    o2heater: ['o2 fuse wiring', 'fuseCheck resist elec'],
    maf: ['maf leak wiring airFilter', 'visual mafCheck smoke elec'],
    map: ['sensor leak wiring', 'visual elec smoke'],
    temp: ['sensor wiring coolant', 'tempCompare resist elec'],
    thermostat: ['thermostat ect coolant', 'warmup tempCompare'],
    tps: ['throttle wiring pedal', 'visual elec throttleClean'],
    fuelLowP: ['fuelLow sensor wiring injector', 'fuelTest elec visual'],
    fuelHighP: ['fuelHigh sensor wiring', 'fuelTest elec'],
    railSensor: ['sensor wiring fuelLow', 'elec fuelTest'],
    injCircuit: ['injector wiring module', 'resist elec injTest'],
    coilCircuit: ['coil wiring plug module', 'swap elec plugLook'],
    knock: ['sensor wiring compression', 'elec visual'],
    crank: ['sensor wiring timing', 'visual elec scope'],
    cam: ['sensor wiring timing oil', 'visual elec scope timingCheck'],
    vvt: ['oil vvt timing wiring', 'oilCheck valveAct timingCheck scope'],
    egr: ['egrValve egrPass wiring sensor', 'valveAct egrClean elec'],
    evapLeak: ['cap evapHose purge vent', 'capCheck evapSmoke valveAct'],
    evapValve: ['purge vent wiring', 'valveAct elec'],
    overboost: ['actuator boostValve sensor', 'actCheck boostLive elec'],
    underboost: ['boostLeak actuator boostValve turbo maf', 'boostTest actCheck boostLive'],
    speed: ['speed wiring', 'visual elec'],
    idle: ['leak throttle wiring', 'smoke throttleClean trims'],
    voltage: ['battery alternator ground', 'batt grounds'],
    module: ['battery ground wiring module', 'batt grounds elec'],
    trans: ['atf valveBody speed wiring', 'tcmCodes atfCheck elec'],
    tcc: ['atf tcc valveBody', 'tcmCodes atfCheck'],
    comm: ['battery can ground module', 'batt supply canCheck'],
    dpf: ['dpfLoad shortTrips dpfSensor egrValve injector', 'dpfLive dpfHoses regen'],
    dpfSensor: ['dpfSensor wiring', 'dpfHoses elec dpfLive'],
    scr: ['adblue wiring exhLeak', 'adblueCheck exh elec'],
    glow: ['glow glowModule wiring', 'glowTest fuseCheck elec'],
    throttle: ['throttle wiring pedal', 'throttleClean elec'],
    runner: ['runner wiring leak', 'valveAct visual elec'],
    intakeLeak: ['leak', 'visual smoke trims'],
  };
  // code: family, then the standard meaning in German, Arabic and English.
  const T = {
    P0010: ['vvt', 'Nockenwellenverstellung A, Stromkreis (Bank 1)', 'دارة مغيّر توقيت الكامة A (بنك 1)', 'Camshaft position actuator A circuit (bank 1)'],
    P0011: ['vvt', 'Nockenwelle A: Verstellung zu früh oder Systemleistung (Bank 1)', 'الكامة A: توقيت متقدم زيادة أو أداء النظام (بنك 1)', 'Camshaft A timing over-advanced or system performance (bank 1)'],
    P0012: ['vvt', 'Nockenwelle A: Verstellung zu spät (Bank 1)', 'الكامة A: توقيت متأخر زيادة (بنك 1)', 'Camshaft A timing over-retarded (bank 1)'],
    P0014: ['vvt', 'Nockenwelle B: Verstellung zu früh oder Systemleistung (Bank 1)', 'الكامة B: توقيت متقدم زيادة أو أداء النظام (بنك 1)', 'Camshaft B timing over-advanced or system performance (bank 1)'],
    P0016: ['cam', 'Zuordnung Kurbelwelle zu Nockenwelle (Bank 1, Sensor A)', 'عدم تطابق الكرنك مع الكامة (بنك 1، حساس A)', 'Crankshaft/camshaft position correlation (bank 1, sensor A)'],
    P0017: ['cam', 'Zuordnung Kurbelwelle zu Nockenwelle (Bank 1, Sensor B)', 'عدم تطابق الكرنك مع الكامة (بنك 1، حساس B)', 'Crankshaft/camshaft position correlation (bank 1, sensor B)'],
    P0030: ['o2heater', 'Lambdasonden-Heizung, Stromkreis (Bank 1, Sonde 1)', 'دارة تسخين حساس الأوكسجين (بنك 1، حساس 1)', 'Oxygen sensor heater control circuit (bank 1, sensor 1)'],
    P0036: ['o2heater', 'Lambdasonden-Heizung, Stromkreis (Bank 1, Sonde 2)', 'دارة تسخين حساس الأوكسجين (بنك 1، حساس 2)', 'Oxygen sensor heater control circuit (bank 1, sensor 2)'],
    P0087: ['fuelLowP', 'Kraftstoffdruck im Rail/System zu niedrig', 'ضغط الوقود بالريل/النظام منخفض', 'Fuel rail/system pressure too low'],
    P0088: ['fuelHighP', 'Kraftstoffdruck im Rail/System zu hoch', 'ضغط الوقود بالريل/النظام مرتفع', 'Fuel rail/system pressure too high'],
    P0100: ['maf', 'Luftmassenmesser, Stromkreis', 'دارة حساس كتلة الهواء (MAF)', 'Mass air flow circuit'],
    P0101: ['maf', 'Luftmassenmesser, Messbereich oder Leistung', 'حساس MAF: القراءة خارج المجال أو الأداء', 'Mass air flow range/performance'],
    P0102: ['maf', 'Luftmassenmesser, Signal zu niedrig', 'حساس MAF: إشارة منخفضة', 'Mass air flow circuit low input'],
    P0103: ['maf', 'Luftmassenmesser, Signal zu hoch', 'حساس MAF: إشارة مرتفعة', 'Mass air flow circuit high input'],
    P0105: ['map', 'Saugrohrdrucksensor, Stromkreis', 'دارة حساس ضغط مجمع السحب (MAP)', 'Manifold absolute pressure circuit'],
    P0106: ['map', 'Saugrohrdrucksensor, Messbereich oder Leistung', 'حساس MAP: القراءة خارج المجال أو الأداء', 'Manifold absolute pressure range/performance'],
    P0107: ['map', 'Saugrohrdrucksensor, Signal zu niedrig', 'حساس MAP: إشارة منخفضة', 'Manifold absolute pressure circuit low input'],
    P0108: ['map', 'Saugrohrdrucksensor, Signal zu hoch', 'حساس MAP: إشارة مرتفعة', 'Manifold absolute pressure circuit high input'],
    P0110: ['temp', 'Ansauglufttemperatursensor, Stromkreis', 'دارة حساس حرارة هواء السحب', 'Intake air temperature circuit'],
    P0112: ['temp', 'Ansauglufttemperatursensor, Signal zu niedrig', 'حساس حرارة هواء السحب: إشارة منخفضة', 'Intake air temperature circuit low input'],
    P0113: ['temp', 'Ansauglufttemperatursensor, Signal zu hoch', 'حساس حرارة هواء السحب: إشارة مرتفعة', 'Intake air temperature circuit high input'],
    P0115: ['temp', 'Kühlmitteltemperatursensor, Stromkreis', 'دارة حساس حرارة المي', 'Engine coolant temperature circuit'],
    P0116: ['temp', 'Kühlmitteltemperatursensor, Messbereich oder Leistung', 'حساس حرارة المي: القراءة خارج المجال أو الأداء', 'Engine coolant temperature range/performance'],
    P0117: ['temp', 'Kühlmitteltemperatursensor, Signal zu niedrig', 'حساس حرارة المي: إشارة منخفضة', 'Engine coolant temperature circuit low input'],
    P0118: ['temp', 'Kühlmitteltemperatursensor, Signal zu hoch', 'حساس حرارة المي: إشارة مرتفعة', 'Engine coolant temperature circuit high input'],
    P0120: ['tps', 'Drosselklappen-/Pedalgeber A, Stromkreis', 'دارة حساس وضعية الثروتل/الدعسة A', 'Throttle/pedal position sensor A circuit'],
    P0121: ['tps', 'Drosselklappen-/Pedalgeber A, Messbereich oder Leistung', 'حساس الثروتل/الدعسة A: القراءة خارج المجال أو الأداء', 'Throttle/pedal position sensor A range/performance'],
    P0122: ['tps', 'Drosselklappen-/Pedalgeber A, Signal zu niedrig', 'حساس الثروتل/الدعسة A: إشارة منخفضة', 'Throttle/pedal position sensor A circuit low input'],
    P0123: ['tps', 'Drosselklappen-/Pedalgeber A, Signal zu hoch', 'حساس الثروتل/الدعسة A: إشارة مرتفعة', 'Throttle/pedal position sensor A circuit high input'],
    P0125: ['thermostat', 'Kühlmitteltemperatur für Lambdaregelung nicht erreicht', 'حرارة المي ما وصلت للحد اللازم للتحكم بالخليط', 'Insufficient coolant temperature for closed loop fuel control'],
    P0128: ['thermostat', 'Thermostat: Kühlmitteltemperatur unter Regeltemperatur', 'الترموستات: حرارة المي أقل من حرارة التنظيم', 'Coolant thermostat (coolant temperature below regulating temperature)'],
    P0130: ['o2', 'Lambdasonde, Stromkreis (Bank 1, Sonde 1)', 'دارة حساس الأوكسجين (بنك 1، حساس 1)', 'Oxygen sensor circuit (bank 1, sensor 1)'],
    P0131: ['o2', 'Lambdasonde, Spannung zu niedrig (Bank 1, Sonde 1)', 'حساس الأوكسجين: جهد منخفض (بنك 1، حساس 1)', 'Oxygen sensor circuit low voltage (bank 1, sensor 1)'],
    P0132: ['o2', 'Lambdasonde, Spannung zu hoch (Bank 1, Sonde 1)', 'حساس الأوكسجين: جهد مرتفع (بنك 1، حساس 1)', 'Oxygen sensor circuit high voltage (bank 1, sensor 1)'],
    P0133: ['o2', 'Lambdasonde, träge Reaktion (Bank 1, Sonde 1)', 'حساس الأوكسجين: استجابة بطيئة (بنك 1، حساس 1)', 'Oxygen sensor circuit slow response (bank 1, sensor 1)'],
    P0134: ['o2', 'Lambdasonde, keine Aktivität (Bank 1, Sonde 1)', 'حساس الأوكسجين: ما في نشاط (بنك 1، حساس 1)', 'Oxygen sensor circuit no activity detected (bank 1, sensor 1)'],
    P0135: ['o2heater', 'Lambdasonden-Heizung (Bank 1, Sonde 1)', 'تسخين حساس الأوكسجين (بنك 1، حساس 1)', 'Oxygen sensor heater circuit (bank 1, sensor 1)'],
    P0136: ['o2', 'Lambdasonde, Stromkreis (Bank 1, Sonde 2)', 'دارة حساس الأوكسجين (بنك 1، حساس 2)', 'Oxygen sensor circuit (bank 1, sensor 2)'],
    P0137: ['o2', 'Lambdasonde, Spannung zu niedrig (Bank 1, Sonde 2)', 'حساس الأوكسجين: جهد منخفض (بنك 1، حساس 2)', 'Oxygen sensor circuit low voltage (bank 1, sensor 2)'],
    P0138: ['o2', 'Lambdasonde, Spannung zu hoch (Bank 1, Sonde 2)', 'حساس الأوكسجين: جهد مرتفع (بنك 1، حساس 2)', 'Oxygen sensor circuit high voltage (bank 1, sensor 2)'],
    P0140: ['o2', 'Lambdasonde, keine Aktivität (Bank 1, Sonde 2)', 'حساس الأوكسجين: ما في نشاط (بنك 1، حساس 2)', 'Oxygen sensor circuit no activity detected (bank 1, sensor 2)'],
    P0141: ['o2heater', 'Lambdasonden-Heizung (Bank 1, Sonde 2)', 'تسخين حساس الأوكسجين (بنك 1، حساس 2)', 'Oxygen sensor heater circuit (bank 1, sensor 2)'],
    P0171: ['lean', 'Gemisch zu mager (Bank 1)', 'الخليط فقير (بنك 1)', 'System too lean (bank 1)'],
    P0172: ['rich', 'Gemisch zu fett (Bank 1)', 'الخليط غني (بنك 1)', 'System too rich (bank 1)'],
    P0174: ['lean', 'Gemisch zu mager (Bank 2)', 'الخليط فقير (بنك 2)', 'System too lean (bank 2)'],
    P0175: ['rich', 'Gemisch zu fett (Bank 2)', 'الخليط غني (بنك 2)', 'System too rich (bank 2)'],
    P0190: ['railSensor', 'Raildrucksensor, Stromkreis', 'دارة حساس ضغط الريل', 'Fuel rail pressure sensor circuit'],
    P0191: ['railSensor', 'Raildrucksensor, Messbereich oder Leistung', 'حساس ضغط الريل: القراءة خارج المجال أو الأداء', 'Fuel rail pressure sensor range/performance'],
    P0192: ['railSensor', 'Raildrucksensor, Signal zu niedrig', 'حساس ضغط الريل: إشارة منخفضة', 'Fuel rail pressure sensor circuit low input'],
    P0193: ['railSensor', 'Raildrucksensor, Signal zu hoch', 'حساس ضغط الريل: إشارة مرتفعة', 'Fuel rail pressure sensor circuit high input'],
    P0200: ['injCircuit', 'Einspritzventil, Stromkreis', 'دارة البخاخات', 'Injector circuit'],
    P0230: ['fuelLowP', 'Kraftstoffpumpe, Primärstromkreis', 'الدارة الأساسية لطرمبة الوقود', 'Fuel pump primary circuit'],
    P0234: ['overboost', 'Ladedruck zu hoch (Überladung)', 'ضغط التيربو زايد', 'Turbo/supercharger overboost condition'],
    P0299: ['underboost', 'Ladedruck zu niedrig', 'ضغط التيربو ناقص', 'Turbo/supercharger underboost'],
    P0300: ['misfireAll', 'Zündaussetzer, mehrere oder wechselnde Zylinder', 'تقطيع إشعال بعدة أسطوانات أو بشكل عشوائي', 'Random/multiple cylinder misfire detected'],
    P0325: ['knock', 'Klopfsensor 1, Stromkreis', 'دارة حساس الطرق 1', 'Knock sensor 1 circuit'],
    P0335: ['crank', 'Kurbelwellensensor A, Stromkreis', 'دارة حساس الكرنك A', 'Crankshaft position sensor A circuit'],
    P0336: ['crank', 'Kurbelwellensensor A, Messbereich oder Leistung', 'حساس الكرنك A: القراءة خارج المجال أو الأداء', 'Crankshaft position sensor A range/performance'],
    P0340: ['cam', 'Nockenwellensensor A, Stromkreis (Bank 1)', 'دارة حساس الكامة A (بنك 1)', 'Camshaft position sensor A circuit (bank 1)'],
    P0341: ['cam', 'Nockenwellensensor A, Messbereich oder Leistung (Bank 1)', 'حساس الكامة A: القراءة خارج المجال أو الأداء (بنك 1)', 'Camshaft position sensor A range/performance (bank 1)'],
    P0380: ['glow', 'Glühkerzen/Heizung, Stromkreis A', 'دارة بواجي التسخين A', 'Glow plug/heater circuit A'],
    P0400: ['egr', 'Abgasrückführung, Durchfluss', 'تدفق نظام EGR', 'Exhaust gas recirculation flow'],
    P0401: ['egr', 'Abgasrückführung, Durchfluss zu gering', 'تدفق EGR غير كافي', 'Exhaust gas recirculation flow insufficient'],
    P0402: ['egr', 'Abgasrückführung, Durchfluss zu hoch', 'تدفق EGR زايد', 'Exhaust gas recirculation flow excessive'],
    P0403: ['egr', 'Abgasrückführung, Steuerkreis', 'دارة التحكم بـ EGR', 'Exhaust gas recirculation control circuit'],
    P0404: ['egr', 'Abgasrückführung, Messbereich oder Leistung', 'EGR: القراءة خارج المجال أو الأداء', 'Exhaust gas recirculation range/performance'],
    P0420: ['cat', 'Katalysator, Wirkung unter Schwellenwert (Bank 1)', 'كفاءة دبّة التلوث أقل من الحد (بنك 1)', 'Catalyst system efficiency below threshold (bank 1)'],
    P0430: ['cat', 'Katalysator, Wirkung unter Schwellenwert (Bank 2)', 'كفاءة دبّة التلوث أقل من الحد (بنك 2)', 'Catalyst system efficiency below threshold (bank 2)'],
    P0440: ['evapLeak', 'Tankentlüftungssystem', 'نظام تهوية الخزان (EVAP)', 'Evaporative emission system'],
    P0441: ['evapValve', 'Tankentlüftung, falscher Spülstrom', 'EVAP: تدفق التنفيس غير صحيح', 'Evaporative emission system incorrect purge flow'],
    P0442: ['evapLeak', 'Tankentlüftung, kleines Leck', 'EVAP: تسريب صغير', 'Evaporative emission system leak detected (small leak)'],
    P0443: ['evapValve', 'Tankentlüftungsventil, Stromkreis', 'دارة صمام تنفيس الخزان', 'Evaporative emission purge control valve circuit'],
    P0446: ['evapValve', 'Tankentlüftung, Belüftungssteuerung', 'EVAP: دارة التحكم بالتهوية', 'Evaporative emission vent control circuit'],
    P0455: ['evapLeak', 'Tankentlüftung, großes Leck', 'EVAP: تسريب كبير', 'Evaporative emission system leak detected (large leak)'],
    P0456: ['evapLeak', 'Tankentlüftung, sehr kleines Leck', 'EVAP: تسريب صغير جداً', 'Evaporative emission system leak detected (very small leak)'],
    P0500: ['speed', 'Fahrgeschwindigkeitssensor A', 'حساس سرعة السيارة A', 'Vehicle speed sensor A'],
    P0505: ['idle', 'Leerlaufregelung', 'نظام التحكم بالرلنتي', 'Idle control system'],
    P0506: ['idle', 'Leerlaufdrehzahl niedriger als erwartet', 'دوران الرلنتي أقل من المتوقع', 'Idle control system RPM lower than expected'],
    P0507: ['idle', 'Leerlaufdrehzahl höher als erwartet', 'دوران الرلنتي أعلى من المتوقع', 'Idle control system RPM higher than expected'],
    P0560: ['voltage', 'Bordspannung', 'جهد النظام', 'System voltage'],
    P0562: ['voltage', 'Bordspannung zu niedrig', 'جهد النظام منخفض', 'System voltage low'],
    P0563: ['voltage', 'Bordspannung zu hoch', 'جهد النظام مرتفع', 'System voltage high'],
    P0600: ['module', 'Serielle Datenverbindung', 'خط الاتصال التسلسلي', 'Serial communication link'],
    P0601: ['module', 'Steuergerät, Speicherprüfsumme', 'الكمبيوتر: خطأ فحص الذاكرة', 'Internal control module memory check sum error'],
    P0606: ['module', 'Steuergerät, Prozessor', 'الكمبيوتر: المعالج', 'Control module processor'],
    P0670: ['glow', 'Glühzeitsteuergerät, Stromkreis', 'دارة كمبيوتر بواجي التسخين', 'Glow plug control module circuit'],
    P0700: ['trans', 'Getriebesteuerung meldet einen Fehler', 'كمبيوتر القير عم يبلّغ عن عطل', 'Transmission control system (MIL request)'],
    P0715: ['trans', 'Getriebe-Eingangsdrehzahlsensor A, Stromkreis', 'دارة حساس سرعة دخل القير A', 'Input/turbine speed sensor A circuit'],
    P0720: ['trans', 'Getriebe-Ausgangsdrehzahlsensor, Stromkreis', 'دارة حساس سرعة خرج القير', 'Output speed sensor circuit'],
    P0730: ['trans', 'Falsches Übersetzungsverhältnis', 'نسبة غيار غير صحيحة', 'Incorrect gear ratio'],
    P0741: ['tcc', 'Wandlerüberbrückung: Leistung oder hängt offen', 'كلتش محوّل العزم: أداء أو عالق مفتوح', 'Torque converter clutch circuit performance or stuck off'],
    P2002: ['dpf', 'Partikelfilter, Wirkung unter Schwellenwert (Bank 1)', 'كفاءة فلتر الجزيئات أقل من الحد (بنك 1)', 'Diesel particulate filter efficiency below threshold (bank 1)'],
    P2015: ['runner', 'Saugrohrklappen-Positionsgeber, Messbereich oder Leistung (Bank 1)', 'حساس وضعية بوابات مجمع السحب: خارج المجال أو الأداء (بنك 1)', 'Intake manifold runner position sensor/switch range/performance (bank 1)'],
    P20EE: ['scr', 'SCR-NOx-Katalysator, Wirkung unter Schwellenwert (Bank 1)', 'كفاءة كتلايزر SCR لـ NOx أقل من الحد (بنك 1)', 'SCR NOx catalyst efficiency below threshold (bank 1)'],
    P2096: ['lean', 'Gemischanpassung nach Katalysator zu mager (Bank 1)', 'تصحيح الخليط بعد الدبّة فقير (بنك 1)', 'Post catalyst fuel trim system too lean (bank 1)'],
    P2097: ['rich', 'Gemischanpassung nach Katalysator zu fett (Bank 1)', 'تصحيح الخليط بعد الدبّة غني (بنك 1)', 'Post catalyst fuel trim system too rich (bank 1)'],
    P2101: ['throttle', 'Drosselklappensteller, Messbereich oder Leistung', 'محرك الثروتل: خارج المجال أو الأداء', 'Throttle actuator control motor circuit range/performance'],
    P2135: ['throttle', 'Drosselklappen-/Pedalgeber A/B, Spannungen passen nicht zusammen', 'حساسات الثروتل/الدعسة A/B: الجهدين مو متطابقين', 'Throttle/pedal position sensor A/B voltage correlation'],
    P2138: ['throttle', 'Pedalgeber D/E, Spannungen passen nicht zusammen', 'حساسات الدعسة D/E: الجهدين مو متطابقين', 'Throttle/pedal position sensor D/E voltage correlation'],
    P2187: ['lean', 'Gemisch im Leerlauf zu mager (Bank 1)', 'الخليط فقير عالرلنتي (بنك 1)', 'System too lean at idle (bank 1)'],
    P2188: ['rich', 'Gemisch im Leerlauf zu fett (Bank 1)', 'الخليط غني عالرلنتي (بنك 1)', 'System too rich at idle (bank 1)'],
    P2195: ['o2', 'Lambdasonde, Signal hängt auf mager (Bank 1, Sonde 1)', 'حساس الأوكسجين: الإشارة عالقة عالفقير (بنك 1، حساس 1)', 'Oxygen sensor signal biased/stuck lean (bank 1, sensor 1)'],
    P2196: ['o2', 'Lambdasonde, Signal hängt auf fett (Bank 1, Sonde 1)', 'حساس الأوكسجين: الإشارة عالقة عالغني (بنك 1، حساس 1)', 'Oxygen sensor signal biased/stuck rich (bank 1, sensor 1)'],
    P2279: ['intakeLeak', 'Undichtigkeit im Ansaugsystem', 'تسريب بنظام السحب', 'Intake air system leak'],
    P242F: ['dpf', 'Partikelfilter verstopft, Ascheansammlung', 'فلتر الجزيئات مسدود: تراكم رماد', 'Diesel particulate filter restriction, ash accumulation'],
    P2452: ['dpfSensor', 'Partikelfilter-Drucksensor A, Stromkreis', 'دارة حساس ضغط فلتر الجزيئات A', 'Diesel particulate filter pressure sensor A circuit'],
    P2463: ['dpf', 'Partikelfilter verstopft, Rußansammlung', 'فلتر الجزيئات مسدود: تراكم سخام', 'Diesel particulate filter restriction, soot accumulation'],
    U0001: ['comm', 'CAN-Datenbus (High Speed)', 'خط بيانات CAN السريع', 'High speed CAN communication bus'],
    U0100: ['comm', 'Keine Verbindung zum Motorsteuergerät', 'انقطع الاتصال مع كمبيوتر المحرك', 'Lost communication with ECM/PCM A'],
    U0101: ['comm', 'Keine Verbindung zum Getriebesteuergerät', 'انقطع الاتصال مع كمبيوتر القير', 'Lost communication with TCM'],
    U0121: ['comm', 'Keine Verbindung zum ABS-Steuergerät', 'انقطع الاتصال مع كمبيوتر ABS', 'Lost communication with ABS control module'],
    U0140: ['comm', 'Keine Verbindung zum Karosseriesteuergerät', 'انقطع الاتصال مع كمبيوتر البودي', 'Lost communication with body control module'],
    U0155: ['comm', 'Keine Verbindung zum Kombiinstrument', 'انقطع الاتصال مع لوحة العدادات', 'Lost communication with instrument panel cluster'],
  };
  const each = (from, to, make) => {
    for (let n = from; n <= to; n++) make(n);
  };
  each(1, 12, (n) => T['P03' + String(n).padStart(2, '0')] = ['misfire', 'Zündaussetzer Zylinder ' + n, 'تقطيع إشعال بالأسطوانة ' + n, 'Cylinder ' + n + ' misfire detected']);
  each(1, 8, (n) => T['P020' + n] = ['injCircuit', 'Einspritzventil Zylinder ' + n + ', Stromkreis', 'دارة بخاخ الأسطوانة ' + n, 'Injector circuit, cylinder ' + n]);
  each(1, 8, (n) => T['P035' + n] = ['coilCircuit', 'Zündspule ' + 'ABCDEFGH'[n - 1] + ', Primär-/Sekundärkreis', 'كويل الإشعال ' + 'ABCDEFGH'[n - 1] + ': الدارة الأولية/الثانوية', 'Ignition coil ' + 'ABCDEFGH'[n - 1] + ' primary/secondary circuit']);
  each(1, 8, (n) => T['P067' + n] = ['glow', 'Glühkerze Zylinder ' + n + ', Stromkreis', 'دارة بوجية تسخين الأسطوانة ' + n, 'Cylinder ' + n + ' glow plug circuit']);
  const M = {
    de: {
      vehicle: 'Fahrzeug', engineUnknown: 'Motor nicht eindeutig: Schlüsselnummer (HSN/TSN) oder Motorkennbuchstaben am Fahrzeug nachtragen.',
      noVehicle: 'Kein Fahrzeug genannt: Die Aussagen gelten allgemein, nicht für ein bestimmtes Modell.',
      codes: 'Fehlercodes', causes: 'Mögliche Ursachen (typische Reihenfolge, kein bestätigter Befund)', steps: 'Prüfschritte',
      confidence: 'Vertrauen', low: 'niedrig, nur aus den Codes abgeleitet', medium: 'mittel, Codes und Angaben passen zusammen',
      source: 'Quelle: allgemeine Bedeutung der OBD-II-Standardcodes (SAE J2012). Keine Herstellerdaten.',
      tecrmiOff: 'TecRMI ist nicht verbunden: keine Sollwerte, Schaltpläne oder Reparaturanleitungen des Herstellers.',
      tecrmiOn: 'TecRMI ist verbunden: Herstellerdaten im Katalog nachschlagen.',
      maker: 'herstellerspezifischer Code. Die Bedeutung hängt von der Marke ab und steht nur in Herstellerdaten. Ich rate nicht.',
      unknown: 'Standardcode, der in meiner Kurzliste fehlt', group: 'Bereich',
      sys: { P: 'Antrieb', C: 'Fahrwerk', B: 'Karosserie', U: 'Datennetz' },
      first: 'Erst messen, dann tauschen. Kein Bauteil nur wegen des Codes ersetzen.',
      lean: 'Die Kraftstoffkorrekturen sind deutlich positiv: Das Steuergerät gleicht ein mageres Gemisch aus.',
      rich: 'Die Kraftstoffkorrekturen sind deutlich negativ: Das Steuergerät gleicht ein fettes Gemisch aus.',
      catFirst: 'Der Katalysator-Code ist oft eine Folge. Erst Aussetzer und Gemischfehler beheben, dann neu bewerten.',
      cold: 'Die Kühlmitteltemperatur bleibt niedrig: Das passt zu einem offen hängenden Thermostat.',
      oneCyl: 'Nur ein Zylinder betroffen: Zündung und Einspritzung dieses Zylinders zuerst.',
      safety: 'Sicherheit: Kraftstoffanlage steht unter Druck, Airbag- und Hochvoltsysteme nur durch geschultes Personal.',
      web: 'Freie Suche im Internet (Ergebnisse sind ungeprüft)', needCodes: 'Bitte die Fehlercodes nennen, zum Beispiel «P0171 P0300», dazu Symptome und Messwerte.',
    },
    ar: {
      vehicle: 'السيارة', engineUnknown: 'المحرك غير محدد بدقة: أضف رقم المفتاح (HSN/TSN) أو رمز المحرك للسيارة.',
      noVehicle: 'ما انذكرت سيارة: الكلام عام، مو لموديل محدد.',
      codes: 'أكواد الأعطال', causes: 'الأسباب المحتملة (ترتيب نموذجي، مو تشخيص مؤكد)', steps: 'خطوات الفحص',
      confidence: 'درجة الثقة', low: 'منخفضة، مبنية على الأكواد بس', medium: 'متوسطة، الأكواد والمعطيات متوافقين',
      source: 'المصدر: المعنى العام لأكواد OBD-II القياسية (SAE J2012). بدون بيانات المصنّع.',
      tecrmiOff: 'TecRMI غير مربوط: ما في قيم مصنّع ولا مخططات كهربا ولا تعليمات إصلاح.',
      tecrmiOn: 'TecRMI مربوط: راجع بيانات المصنّع بالكتالوج.',
      maker: 'كود خاص بالمصنّع. معناه بيختلف حسب الماركة وما بينعرف إلا من بيانات المصنّع. ما بخمّن.',
      unknown: 'كود قياسي مو موجود بقائمتي المختصرة', group: 'المجال',
      sys: { P: 'المحرك وناقل الحركة', C: 'الشاسيه', B: 'البودي', U: 'شبكة البيانات' },
      first: 'القياس أول وبعدين التبديل. لا تبدّل قطعة بس لأن الكود طلع.',
      lean: 'تصحيحات الوقود موجبة بشكل واضح: الكمبيوتر عم يعوّض خليط فقير.',
      rich: 'تصحيحات الوقود سالبة بشكل واضح: الكمبيوتر عم يعوّض خليط غني.',
      catFirst: 'كود الدبّة غالباً نتيجة. صلّح التقطيع وأعطال الخليط أول وبعدين قيّم من جديد.',
      cold: 'حرارة المي عم تضل واطية: هاد بيتوافق مع ترموستات عالق مفتوح.',
      oneCyl: 'أسطوانة وحدة بس متأثرة: ابدأ بإشعال وبخاخ هالأسطوانة.',
      safety: 'للسلامة: دورة الوقود تحت ضغط، وأنظمة الإيرباغ والجهد العالي بس لشخص مؤهل.',
      web: 'بحث مجاني بالإنترنت (النتائج غير مدققة)', needCodes: 'اذكر أكواد الأعطال، مثلاً «P0171 P0300»، ومعها الأعراض والقياسات.',
    },
    en: {
      vehicle: 'Vehicle', engineUnknown: 'Engine not identified: add the key number (HSN/TSN) or the engine code to the vehicle.',
      noVehicle: 'No vehicle named: this is general, not for a specific model.',
      codes: 'Trouble codes', causes: 'Possible causes (typical order, not a confirmed finding)', steps: 'Test steps',
      confidence: 'Confidence', low: 'low, derived from the codes alone', medium: 'medium, codes and readings agree',
      source: 'Source: general meaning of the standard OBD-II codes (SAE J2012). No manufacturer data.',
      tecrmiOff: 'TecRMI is not connected: no manufacturer values, wiring diagrams or repair instructions.',
      tecrmiOn: 'TecRMI is connected: look up manufacturer data in the catalogue.',
      maker: 'manufacturer-specific code. Its meaning depends on the make and is only in manufacturer data. I do not guess.',
      unknown: 'standard code missing from my short list', group: 'area',
      sys: { P: 'powertrain', C: 'chassis', B: 'body', U: 'network' },
      first: 'Measure first, replace second. Never replace a part because of the code alone.',
      lean: 'The fuel trims are clearly positive: the control unit is compensating for a lean mixture.',
      rich: 'The fuel trims are clearly negative: the control unit is compensating for a rich mixture.',
      catFirst: 'The catalyst code is often a consequence. Fix misfires and mixture faults first, then judge again.',
      cold: 'The coolant temperature stays low: that fits a thermostat stuck open.',
      oneCyl: 'Only one cylinder affected: start with the ignition and injection of that cylinder.',
      safety: 'Safety: the fuel system is under pressure; airbag and high-voltage systems only for trained staff.',
      web: 'Free internet search (results are unchecked)', needCodes: 'Please give the trouble codes, for example "P0171 P0300", with symptoms and readings.',
    },
  };
  const pack = (lang) => M[lang] || M.en;
  // Codes in any text, also from a recognised photo: P0420, p0171, "P 0300". Each once, in order. Text recognition
  // often reads the letter O for a zero or I/L for a one ("po302"), so those are accepted when at least two real
  // digits remain. Ordinary words (BOLD, COOL) have none and stay out.
  function readCodes(text) {
    const found = String(text || '').toUpperCase().match(/(?<![A-Z0-9])[PCBU] ?[0-3O][0-9A-FOIL]{3}(?![A-Z0-9])/g) || [];
    const codes = found.filter((c) => (c.match(/\d/g) || []).length >= 2)
      .map((c) => c[0] + c.slice(1).replace(' ', '').replace(/O/g, '0').replace(/[IL]/g, '1'))
      .filter((c) => /^[PCBU][0-3][0-9A-F]{3}$/.test(c));
    return [...new Set(codes)].slice(0, 12);
  }
  // Sum of the fuel trims named in the text ("STFT B1 +14.8 % LTFT B1 +11.7 %"). The bank number is not a value.
  function trims(text) {
    let sum = 0, any = false;
    for (const m of String(text || '').matchAll(/(?:stft|l[ti]ft|kurzzeit\w*|langzeit\w*|short[ -]?term\w*|long[ -]?term\w*|القصير|الطويل)(?:\s*b(?:ank)?\s*\d\b)?[^\d+-]{0,24}([+-]?\d+(?:[.,]\d+)?)/gi)) {
      sum += Number(m[1].replace(',', '.'));
      any = true;
    }
    return any ? sum : null;
  }
  function coolant(text) {
    const m = String(text || '').match(/(?:kühlmittel\w*|coolant|(?<![a-z])ect(?![a-z])|حرارة المي|حرارة المحرك)[^\d-]{0,24}(-?\d{1,3})/i);
    return m ? Number(m[1]) : null;
  }
  function analyse({ codes, text, vehicle, lang }) {
    const i = at(lang), known = [], unknown = [], weight = new Map(), steps = [], notes = [];
    const bump = (key, n) => weight.set(key, (weight.get(key) || 0) + n);
    for (const code of codes) {
      const row = T[code];
      if (row) known.push({ code, family: row[0], meaning: row[1 + i] });
      else unknown.push({ code, maker: code[1] === '1' || (code[0] === 'P' && code[1] === '3' && code[2] <= '3') });
    }
    const families = known.map((k) => k.family), has = (...f) => families.some((x) => f.includes(x));
    for (const family of families) {
      const [causes, tests] = F[family].map((s) => s.split(' '));
      causes.forEach((key, n) => bump(key, causes.length - n));
      for (const key of tests) if (!steps.includes(key)) steps.push(key);
    }
    let support = false;
    const trim = trims(text), temp = coolant(text);
    if (trim !== null && trim >= 10) {
      notes.push('lean');
      for (const key of ['leak', 'maf', 'fuelLow']) if (weight.has(key)) bump(key, 3);
      support = has('lean', 'misfire', 'misfireAll', 'maf', 'idle', 'intakeLeak');
    } else if (trim !== null && trim <= -10) {
      notes.push('rich');
      for (const key of ['injector', 'purge', 'fuelHigh']) if (weight.has(key)) bump(key, 3);
      support = has('rich');
    }
    if (has('cat') && has('misfire', 'misfireAll', 'lean', 'rich')) {
      notes.push('catFirst');
      bump('cat', -4);
      bump('other', 6);
      steps.unshift('others');
    }
    if (families.filter((f) => f === 'misfire').length === 1 && !has('misfireAll', 'lean')) notes.push('oneCyl');
    if (has('thermostat') && temp !== null && temp < 75) {
      notes.push('cold');
      bump('thermostat', 3);
      support = true;
    }
    if (has('fuelLowP', 'fuelHighP', 'railSensor', 'injCircuit') || codes.some((c) => c[0] === 'B')) notes.push('safety');
    const causes = [...weight.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([key]) => key);
    const order = known.length ? ['freeze', ...new Set(steps), 'verify'] : [];
    return {
      vehicle: vehicle || null, known, unknown, notes, confidence: support ? 'medium' : 'low',
      causes: causes.map((key) => ({ key, text: C[key][i] })), steps: order.map((key) => ({ key, text: S[key][i] })),
    };
  }
  const engineKnown = (v) => !!(v && ((v.hsn && v.tsn) || v.engineCode || v.engine || /^\d{1,9}$/.test(String(v.catalogVehicleId || ''))));
  // Words for a free search the mechanic can open. Make, model and codes only: never a plate, VIN or name.
  function links(d) {
    const v = d.vehicle, q = [...d.known, ...d.unknown].map((x) => x.code).concat(v ? [v.make, v.model, v.year].filter(Boolean) : []).join(' ');
    // The mechanic opens them himself: web search and videos on testing and fitting. Codes and vehicle type only.
    return q ? ['https://duckduckgo.com/?q=' + encodeURIComponent(q), 'https://www.google.com/search?q=' + encodeURIComponent(q), 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q)] : [];
  }
  function report(d, lang, opts = {}) {
    const p = pack(lang), v = d.vehicle, out = [];
    if (v) {
      out.push(p.vehicle + ': ' + [v.make, v.model, v.year, v.hsn && v.tsn ? 'HSN/TSN ' + v.hsn + '/' + v.tsn : ''].filter(Boolean).join(' · '));
      if (!engineKnown(v)) out.push('⚠ ' + p.engineUnknown);
    } else out.push('ℹ ' + p.noVehicle);
    out.push('', p.codes + ':');
    for (const k of d.known) out.push('• ' + k.code + ' – ' + k.meaning);
    for (const u of d.unknown) out.push('• ' + u.code + ' – ' + (u.maker ? p.maker : p.unknown + ' (' + p.group + ': ' + p.sys[u.code[0]] + ')'));
    if (d.causes.length) {
      out.push('', p.causes + ':');
      d.causes.forEach((c, n) => out.push((n + 1) + '. ' + c.text));
      out.push('', p.steps + ':');
      d.steps.forEach((s, n) => out.push((n + 1) + '. ' + s.text));
    }
    for (const key of d.notes) out.push('', '⚠ ' + p[key]);
    out.push('', p.confidence + ': ' + p[d.confidence] + '. ' + p.first, p.source, opts.tecrmi ? p.tecrmiOn : p.tecrmiOff);
    const web = links(d);
    if (web.length) out.push('', p.web + ':', ...web);
    return out.join('\n');
  }
  // Short form for the repair order: what was read, the first causes, how sure, from which source.
  function summary(d, lang) {
    const p = pack(lang);
    return {
      codes: [...d.known, ...d.unknown].map((x) => x.code),
      meanings: d.known.map((k) => k.code + ' – ' + k.meaning),
      causes: d.causes.slice(0, 3).map((c) => c.text),
      confidence: p[d.confidence],
      source: 'OBD-II (SAE J2012)',
    };
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  // The saved diagnosis notes of one repair order, for the job card. Rows of this workshop only.
  function cardHtml(repairId, rows, lang) {
    const list = (rows || []).filter((x) => x && x.repairId === repairId);
    if (!list.length) return '';
    const p = pack(lang);
    return '<div class="card" style="margin:10px 0"><b>Maxi · ' + esc(p.codes) + '</b>' + list.map((x) =>
      '<p style="margin:6px 0"><span class="muted">' + esc(String(x.at || '').slice(0, 16).replace('T', ' ')) + ' · ' + esc(x.by || '') + '</span><br>' +
      (x.meanings || x.codes || []).map(esc).join('<br>') + (x.causes && x.causes.length ? '<br><i>' + x.causes.map(esc).join(' · ') + '</i>' : '') +
      '<br><span class="muted">' + esc(p.confidence) + ': ' + esc(x.confidence || '') + ' · ' + esc(x.source || '') + '</span></p>').join('') + '</div>';
  }
  WP.MaxiDiagnose = { table: T, readCodes, analyse, report, summary, links, cardHtml, text: pack };
  if (typeof module !== 'undefined' && module.exports) module.exports = WP.MaxiDiagnose;
})(typeof window !== 'undefined' ? window : globalThis);
