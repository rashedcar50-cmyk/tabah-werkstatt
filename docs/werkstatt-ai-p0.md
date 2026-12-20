# Werkstatt AI – P0-Befund

Auftrag WAI-2026-12-20-P0-P1 · main `dbf6712dc116765a92256cc9dcb67d0be9539c0c` · PWA 1.78.16

**Historischer P0-Befund.** Die Dateien wurden anschließend nachgereicht. Für P1 gelten [Mock-Betrieb und aktueller Tarif](werkstatt-ai-p1.md). Im eingebundenen Library-Verzeichnis lagen keine Dateien. Auch in main, Drive und der verfügbaren Seitensuche waren
`Werkstatt-AI-Codex-Claude-Starter-2026-12-20.zip` und
`Werkstatt-AI-Implementierungsplan-2026-12-20.md` nicht auffindbar.
Die folgenden Prüfkriterien stammen aus dem Auftrag und der Codeanalyse. Es wurde kein Referenzcode übernommen.

## Abgrenzung und Bestand

- Frischer Einzelbranch-Klon. Kein versioniertes AGENTS.md in main. CLAUDE.md verweist auf einen externen Projektstand, der außerhalb des Schreibauftrags liegt.
- Suche in main, Branches und PRs nach Werkstatt AI, werkstatt-ai, werkstatt_ai und Auftragskennung ohne gleichnamige Umsetzung. Bereits vorhandene KI-Aufrufe betreffen insbesondere OCR.
- Tabah [#198](https://github.com/rashedcar50-cmyk/tabah-werkstatt/pull/198) (Stand `064171696d5c240a15b37c1a97d01aef2506fb60`) und die zugehörige Teiltool-Server-PR #144 (Stand `9f77b339b047b5e02a87c3bc220c21e412d18a90`) waren offen. Konto und Bestellungen bleiben unberührt.
- [index.html](../index.html) lädt klassische Skripte mit defer, darunter [i18n.js](../i18n.js) mit arabischer RTL-Unterstützung. P1 soll DE/AR im vorhandenen Sprachwechsel testen. Bei Abmeldung, Nutzer- oder Firmenwechsel Verlauf verwerfen und verspätete Antworten ignorieren. Keine vertraulichen Inhalte in Service-Worker-Cache, Browserpersistenz oder Logs.

## Mandant, Rolle und Freischaltung

1. [Fiscal Edge](../supabase/functions/fiscal/index.ts#L16) zeigt die Prüfung von Bearer und getUser(jwt) sowie den Supabase-Client im Nutzerkontext. Die angefragte company_id ist zunächst unbestätigt. Nur die verifizierte User-ID verwenden. Fachzugriffe unter Nutzer-RLS ausführen.
2. [0002](../supabase/migrations/0002_membership_and_staff.sql#L17) definiert wp_staff_can. [0019](../supabase/migrations/0019_trial_limits.sql#L16) ersetzt wp_member_role und berücksichtigt aktive Mitgliedschaft, auth.uid() und Werkstattsperre. Vor jedem Werkzeug die konkrete Firma und den fest zugeordneten Bereich prüfen. Kunden/Fahrzeuge verlangen base, Aufträge/Termine workshop, Rechnungslesen billing_read. Unbekannte Werkzeuge vor der Rollenprüfung ablehnen, denn manager und developer erlauben auch unbekannte Bereiche. Keine neue Rolle oder Berechtigung.
3. [0023](../supabase/migrations/0023_workshop_features.sql) erlaubt Mitgliedern das Lesen der eigenen Konfiguration. Ohne Zeile sind alle Abschnitte sichtbar. Auch workshop_access ohne Zeile sperrt die Werkstatt nicht. Ein eigenes aktives AI-Abo je Firma muss positiv nachgewiesen sein. Fehlender Nachweis, fehlende Limits oder ausgeschalteter serverseitiger Schalter sperren den Aufruf. Standard aus.
4. [consume_ocr](../supabase/migrations/0019_trial_limits.sql#L98) prüft sämtliche Mitgliedschaften und kann bei einer anderen aktiven Werkstatt früh erlauben. Der Bildzähler eignet sich weder als AI-Abo-Prüfung noch als USD-Budget. In main wurde kein passendes AI-Kostenbuch gefunden.

## Modelle und Kosten

[Expense OCR](../supabase/functions/expense-ocr/index.ts#L97), purchase-ocr und vehicle-ocr nutzen serverseitig Responses mit dem String gpt-5.6. [Schein OCR](../supabase/functions/schein-ocr/index.ts#L94) nutzt Chat Completions. Keine Übernahme der Rohantwort-Protokollierung aus expense-ocr. Für den Assistenten ausschließlich Responses über Edge, Anbieterzugang nur im Server-Secret-Store.

Historischer Vergleich ohne Verwendung im P1-Tarif. Öffentliche Modellseiten beim P0-Abruf, USD je Million Texttoken. Beide dokumentieren Responses, Function Calling und Structured Outputs.

| Modell | Eingabe | Cache-Treffer | Ausgabe | Beispiel USD |
| --- | ---: | ---: | ---: | ---: |
| [gpt-5.4-mini-2026-03-17](https://developers.openai.com/api/docs/models/gpt-5.4-mini) | 0.75 | 0.075 | 4.50 | 0.00375 |
| [gpt-5.6-sol](https://developers.openai.com/api/docs/models/gpt-5.6-sol) | 5.00 | 0.50 | 30.00 | 0.02500 |

Beispiel für einen Schritt mit 2.000 regulären Eingabe- und 500 Ausgabetoken, ohne Cache-Schreibkosten, Zuschläge oder kostenpflichtige Tools. Kein Preisversprechen. Modellzugriff, Aliasauflösung und Tarif im Zielprojekt sind ungeprüft. Vor Freigabe aktuelle Preistabelle und konkrete Modellkennung prüfen. Start 9,90 €, Pro 19,90 €, Plus 39,90 € netto sind Vorschläge. USD-Obergrenzen, Abrechnungszeitraum und etwaige gemeinsame Kosten mit OCR sind offen. Keine Buchung.

### Abnahmekriterien für P1 nach Eingang der Unterlagen

- Zunächst ausschließlich Mock. Harte Grenzen für Requestgröße, Gesamtlaufzeit, Schritte, Tools und Token. Typisierte JSON-Allowlist mit striktem Schema, keine Zusatzfelder oder frei wählbaren URLs. Modellausgaben und Werkzeugargumente erneut serverseitig prüfen.
- Vor Anbieterzugriff konservative Obergrenze über alle zulässigen Schritte einschließlich Systemtext, Tool-Schemas, Rückgaben, Reasoning und Zuschlägen ermitteln. Bei unbekanntem Preis ablehnen. In einer DB-Transaktion globalen und Firmenzähler in fester Reihenfolge sperren. Jeweils verbraucht + reserviert + neuer Betrag gegen das Limit prüfen. In ganzzahligen USD-Untereinheiten aufrunden. Beide Reservierungen und eindeutigen Request gemeinsam schreiben oder alles zurückrollen. Keine direkten Browser-Schreibrechte.
- Idempotenz je Firma, Nutzer und Request-ID mit Inhaltsabgleich. Parallelversuche dürfen nur einen Anbieteraufruf auslösen. Bestätigten Verbrauch einmal gegen beide ursprünglichen Budgetperioden abrechnen. Bei Timeout nach Versand, Absturz oder fehlender Usage bleibt der Betrag bis zur belegten Klärung gebunden. Kein automatischer Neuversand oder Ablauf.
- Testfälle mit synthetischen Daten für zwei Firmen, Mehrfachmitgliedschaft, deaktivierte Mitgliedschaft, Sperre, Rollenwechsel, fehlendes Abo, fremde Request-ID, parallele letzte Budgeteinheit, Wiederholung, doppelte Abrechnung, Periodenwechsel und unbekannten Ausgang. Ausschalter und ungültige Requests müssen null Anbieteraufrufe ergeben.

## Geschützte Folgepfade

- P2 bleibt geschlossen. [config.js](../js/config.js#L18) setzt WP.KATALOG_OPEN auf false. [lookup.js](../js/lookup.js#L604) kennt zusätzlich Features.chosen(). Diese UI-Ausnahme darf den AI-Zugriff nicht öffnen. [teile-katalog.js](../js/teile-katalog.js#L109) verwendet GET /fz/nummer, /fz/categories und /fz/parts sowie POST /wp/katalog/verfuegbarkeit mit Bearer für die Verfügbarkeit. Vor P2 den Bearer-Vertrag für alle vier Pfade prüfen. Nur Lesedaten, keine Lieferantenzugänge, Bestellungen, Preis- oder Bestandsänderungen.
- P3 bleibt auf Lesen und bestätigungspflichtige Vorschläge begrenzt. [js/fiscal.js](../js/fiscal.js#L25) ruft fiscal auf. [0016](../supabase/migrations/0016_fiskaly.sql) schützt Fiskalvorgänge, [cash.js](../js/cash.js#L424) verhindert Wiederholung bei unklarem Ausgang. Keine AI-Werkzeuge für Buchung, Belegausgabe, Signatur oder direkten SQL-Zugriff. Bestehende Bestätigungs- und TSE-Wege erhalten. Internet, Medien und Abo-Verkauf bleiben außerhalb dieser Änderung.

## Prüfnachweis und offene Freigaben

- Basis lokal mit Node v24.22.3 und `node tests/run.js` geprüft. Exit 0, 1.961 Zeilen mit Präfix OK. Die [CI](../.github/workflows/tests.yml) prüft Node 22 und KoSIT. Head und Ergebnisse separat in der PR prüfen.
- [TSE-Anleitung](TSE-ANBINDUNG.md) beschreibt ein Testprojekt. Kein isoliertes Werkstatt-Staging anhand der verfügbaren Konfiguration verifiziert. Keine Aussagen zum installierten Migrationsstand, Live-RLS oder zur Anbieterfreischaltung. Vor Integration isoliertes Testprojekt mit synthetischen Konten, geprüften Migrationen und gesperrtem Anbieter-Netz verwenden. RLS direkt als Nutzer und über Edge sowie konkurrierende DB-Transaktionen testen. Kein Produktionszugriff.
- Nur Dokumentation. Keine App-Version, Migration, Berechtigung oder Laufzeit geändert. ChatGPT prüft zuerst Diff und CI. Erst nach Klärung aller Befunde folgt die unabhängige Claude-Prüfung. Nach Korrekturen erneut ChatGPT-Prüfung und Codex-Tests am selben SHA. Nur Claude darf nach dokumentierter Freigabe, Identitäts- und Blockerprüfung sowie beiden Testnachweisen auf dem letzten SHA mergen und deployen.
