# Werkstatt AI · P1 · isolierte Simulation

WAI-2026-12-20-P0-P1, Fortsetzung von #199. Die nachgereichte v2 vom 20.12.2026 und der Plan im ZIP waren bytegleich. Die 15 mitgelieferten Referenztests liefen separat. Der PR enthält weder die Anhänge noch einen Transport zum Modellanbieter.

## Grenze und Bedienung

Die PWA lädt das Modul, zeigt die Seite nur bei explizitem `WP.features.werkstattAI` und passender Rolle. Standard aus. 1.78.18 hält Abstand zur angekündigten 1.78.17 in #198. Gemeinsame Versionsstellen vor einer späteren Integration gegen main prüfen. In einer lokalen Testkopie im angemeldeten Menü „Werkstatt AI“ öffnen. „Termin“ oder „موعد“ liefert einen Mustertext, „Übersetzung“ oder „ترجم“ ein Sprachbeispiel, sonst erscheint die Hilfe. Keine Buchung, Suche oder freie Modellantwort.

POST werkstatt-ai verwendet Bearer und exakt company_id, request_id (UUID), message und lang (de/ar). Die Varianten mit action usage (Zugangs- und Verfügbarkeitsprüfung) oder status (zusätzlich request_id) fragen nur Metadaten ab. Antworten enthalten keine Modellkennung oder Preise. Bei Abbruch zuerst Status prüfen. Nur bei missing kann der Nutzer denselben Versuch erneut senden. Settled liefert keine gespeicherte Antwort. Bei uncertain oder reserved keine automatische Freigabe und kein erneuter Aufruf.

## Serverseite

- Nur für isolierte Testsysteme. Ohne WAI_MODE=mock, WAI_MOCK_MODEL aus der Preisliste, WAI_FINGERPRINT_KEY (mindestens 32 zufällige Zeichen), WAI_MOCK_DB_URL, SUPABASE_URL und SUPABASE_ANON_KEY bleibt der Dienst gesperrt. WAI_ORIGIN muss für Browser exakt passen. Kein Anbieter-Key. Keine reale Supabase-Instanz für diese Tests verwenden.
- Auth über GET /auth/v1/user mit dem übermittelten JWT. Der private DB-Adapter setzt ausschließlich die verifizierte Identität transaktionslokal. Als authenticated prüft er company_memberships unter RLS und wp_staff_can für workshop. Damit gelten manager, developer, office und mechanic. Keine neue Fachberechtigung. Eine aktive, nicht abgelaufene pilot_mock-Freigabe pro Firma ist zusätzlich erforderlich. Keine UI-Freischaltung oder Zahlungsintegration.
- 0025 ist nur für die Simulation vorgesehen. Keine Daten oder Grants bei Installation. Das private Schema muss außerhalb der REST-Schemas bleiben. Für lokale Fixtures erstellt der Test die Daten als Eigentümer. Keine allgemeinen Datenbank-Zugangsdaten als Edge-Konfiguration übernehmen. Ein eingeschränkter, überprüfter DB-Zugang (inklusive Rollenwechsel und Ledger-Rechten) für Staging ist offen. Die Migration allein aktiviert nichts.
- Monat Europe/Berlin. Die Plattformzeile mit leerem scope und die Werkstattzeile müssen beide enabled sein. Unter READ COMMITTED zuerst Plattform, dann Firma sperren. Ein Eintrag belastet beide Summen. Maximal 100 Testnachrichten je Werkstatt, 10 Versuche mit Reservierung je Nutzer in 60 Sekunden, zwei laufende je Nutzer und acht je Werkstatt. Zusätzliche Turn- und Kostenlimits pro Monat. Web, Dateien und externe Werkzeuge sind ausgeschlossen.
- Der Schlüssel besteht aus Firma, Akteur und UUID über Monatsgrenzen hinweg. Ein HMAC bindet ihn an den Inhalt. Keine Nachrichten oder Antworten im Ledger, keine Rohdaten im Anwendungslog. IDs und HMAC sind pseudonyme Metadaten. Die Eingabefilter erkennen nur ausgewählte Muster. Ausschließlich synthetische Eingaben verwenden.
- 12.000 Byte HTTP, 4.000 Byte Nachricht, 25 Sekunden, höchstens zwei simulierte Responses und ein streng typisierter general_chat-Aufruf. Erneute DB-Prüfung vor Werkzeug und Rückgabe. Simulation zählt UTF-8-Bytes des JSON anstelle echter Tokens. Je Runde höchstens 8.192 Eingabe- und 1.000 Ausgabeeinheiten. Kein Live-Kostenversprechen.

## Preisstand für das Rechenmodell

Öffentliche OpenAI-Modellseiten, Standard-Kurzkontext, Stand 20.12.2026. USD je Million Tokens. Der [Servercode](../supabase/functions/werkstatt-ai/core.mjs) rechnet mit ganzzahligen Zehntel-Mikrodollar pro Einheit und rundet je Schritt auf volle Mikrodollar auf. Kein Cache-Rabatt.

| Modell | Input | Output | Cache-Lesen | Reservierung für zwei Schritte in µUSD |
| --- | ---: | ---: | ---: | ---: |
| [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | 0.10 | 0.50 | 0.01 | 2.640 |
| [Terra](https://developers.openai.com/api/docs/models/gpt-6.1-terra) | 1.00 | 5.00 | 0.05 | 26.384 |
| [Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) | 2.00 | 10.00 | 0.10 | 52.768 |

Tarif mock-2026-12-20-v1. Keine automatische Auswahl oder Hochstufung. Tatsächlicher Anbieteraufwand 0 USD. Projektzugriff, [aktuelle Preise](https://developers.openai.com/api/docs/pricing), Cache-Schreibkosten, regionale Aufschläge, Reasoning, weitere Gebühren und reale Tokenobergrenzen vor jedem Live-Entwurf neu prüfen. Monatliche Tarifprüfung vorsehen. Keine Freigabe eines Geldbetrags.

## Reproduktion

Vom Repository-Stamm mit Node 22+, Deno 2, PostgreSQL 16 (initdb und pg_ctl im PATH, kein root), Chromium und playwright-core aus einem separaten Testverzeichnis wie in der CI.

```sh
node tests/run.js
node --test tests/wai/core.test.mjs
deno check --node-modules-dir=none --no-lock supabase/functions/werkstatt-ai/index.ts
deno lint supabase/functions/werkstatt-ai
deno test --node-modules-dir=none --no-lock tests/wai/core.test.mjs
bash tests/wai/db.sh
node tests/wai/browser.cjs
```

Der DB-Test erstellt einen frischen Cluster ohne TCP. Er lädt die relevanten SQL-Abschnitte aus 0001, 0002, 0018, 0019 und die vollständige 0025 mit synthetischem auth.uid(). Bei je 100 gleichzeitigen Anfragen zu 100 µUSD müssen 7 bei 700 global und 6 bei zweimal 300 je Firma gelingen. Bei 100 identischen UUIDs muss genau eine Reservierung entstehen. Unbekanntes Ergebnis und spätere Nullabrechnung müssen die Obergrenze weiter blockieren. Browser-Test mit isolierter Seite, echten UI-Modulen und simuliertem Supabase-Client. Keine vollständige Supabase- oder Staging-E2E-Prüfung.

## Abschaltung und offene Freigaben

Zuerst Plattformbudget deaktivieren und WAI_MODE entfernen, dann UI-Flag aus. Bei Einzelfällen die Firmenfreigabe deaktivieren. Ledger erhalten. Reserved und uncertain nach Firma, Periode und UUID prüfen. Fehlgeschlagene Settlements bleiben gesperrt. Kein automatischer Ablauf, keine administrative Freigabe im Client. Bei Rücknahme die vorige PWA-Version wiederherstellen, keine Geschäftstabellen ändern.

Staging, echte Auth-Kette, restriktive DB-Identität, dauerhaftes Admin-Änderungsprotokoll, Alarmierung und geprüfte manuelle Klärung, Datenschutz, Lizenzprüfung und Kostenfreigabe bleiben vor Live-Nutzung offen. Keine Änderungen an Katalog, TSE oder Rechnungslogik. ChatGPT prüft den aktuellen Diff und CI erneut vor jeder Übergabe an Claude. Kein Merge oder Deployment durch Codex.
