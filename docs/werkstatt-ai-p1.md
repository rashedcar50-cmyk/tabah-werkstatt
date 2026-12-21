# Werkstatt AI · P1 · isolierte Simulation

WAI-2026-12-20-P0-P1, Fortsetzung von #199. Die nachgereichte v2 vom 20.12.2026 und der Plan im ZIP waren bytegleich. Die 15 mitgelieferten Referenztests liefen separat. Der PR enthält weder die Anhänge noch einen Transport zum Modellanbieter.

## Grenze und Bedienung

Die PWA lädt das Modul, zeigt die Seite nur bei explizitem `WP.features.werkstattAI`, passender Rolle und bestätigter Bereichsauswahl der Werkstatt (siehe P1-3-FIX). Standard aus. Version 1.78.18 liegt über main (1.78.16) und steht einheitlich in index.html, sw.js und tests/run.js. Vor jedem Merge erneut gegen den dann aktuellen main und auf Konflikte prüfen. In einer lokalen Testkopie im angemeldeten Menü „Werkstatt AI“ öffnen. „Termin“ oder „موعد“ liefert einen Mustertext, „Übersetzung“ oder „ترجم“ ein Sprachbeispiel, sonst erscheint die Hilfe. Keine Buchung, Suche oder freie Modellantwort.

POST werkstatt-ai verwendet Bearer und exakt company_id, request_id (UUID), message und lang (de/ar). Die Varianten mit action usage (Zugangs- und Verfügbarkeitsprüfung) oder status (zusätzlich request_id) fragen nur Metadaten ab. Antworten enthalten keine Modellkennung oder Preise. Bei Abbruch zuerst Status prüfen. Nur bei missing kann der Nutzer denselben Versuch erneut senden. Settled liefert keine gespeicherte Antwort. Bei uncertain oder reserved keine automatische Freigabe und kein erneuter Aufruf.

## Serverseite

- Nur für isolierte Testsysteme. Ohne WAI_MODE=mock, WAI_MOCK_MODEL aus der Preisliste, WAI_FINGERPRINT_KEY (mindestens 32 zufällige Zeichen), WAI_MOCK_DB_URL, WAI_MOCK_DB_CA (PEM der vertrauenswürdigen CA, siehe P1-3-FIX-TLS), SUPABASE_URL und SUPABASE_ANON_KEY bleibt der Dienst gesperrt. WAI_ORIGIN muss für Browser exakt passen. Kein Anbieter-Key. Keine reale Supabase-Instanz für diese Tests verwenden.
- Auth über GET /auth/v1/user mit dem übermittelten JWT. Der private DB-Adapter setzt ausschließlich die verifizierte Identität transaktionslokal. Als authenticated prüft er company_memberships unter RLS und wp_staff_can für workshop. Damit gelten manager, developer, office und mechanic. Keine neue Fachberechtigung. Eine aktive, nicht abgelaufene pilot_mock-Freigabe pro Firma ist zusätzlich erforderlich. Keine UI-Freischaltung oder Zahlungsintegration.
- 0025 ist nur für die Simulation vorgesehen. Keine Daten oder Grants bei Installation. Das private Schema muss außerhalb der REST-Schemas bleiben. Der Eigentümer richtet ausschließlich die lokalen Fixtures ein. Die Anwendungstests laufen mit einem eingeschränkten Testkonto. Keine allgemeinen Datenbank-Zugangsdaten als Edge-Konfiguration übernehmen. Ein eingeschränkter, überprüfter DB-Zugang (inklusive Rollenwechsel und Ledger-Rechten) für Staging ist offen. Die Migration allein aktiviert nichts.
- Monat Europe/Berlin. Die Plattformzeile mit leerem scope und die Werkstattzeile müssen beide enabled sein. Vorab Mitgliedschaft, Rolle, Freigabe und Limits prüfen. Nur für eine neue Reservierung unter READ COMMITTED zuerst Plattform, dann Firma sperren und erneut prüfen. Ein Eintrag belastet beide Summen. Maximal 100 Testnachrichten je Werkstatt, 10 Versuche mit Reservierung je Nutzer in 60 Sekunden, zwei laufende je Nutzer und acht je Werkstatt. Zusätzliche Turn- und Kostenlimits pro Monat. Web, Dateien und externe Werkzeuge sind ausgeschlossen.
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
node --test tests/wai/core.test.mjs tests/wai/gate.test.mjs tests/wai/connect.test.mjs
deno check --node-modules-dir=none --no-lock supabase/functions/werkstatt-ai/index.ts
deno lint supabase/functions/werkstatt-ai
deno lint --config tests/wai/deno.json tests/wai
deno test --node-modules-dir=none --no-lock tests/wai/core.test.mjs
bash tests/wai/db.sh
bash tests/wai/tls.sh
node tests/wai/browser.cjs
```

Der DB-Test erstellt einen frischen Cluster ohne TCP. Er lädt die relevanten SQL-Abschnitte aus 0001, 0002, 0018, 0019 und die vollständige 0025 mit synthetischem auth.uid(). Bei je 100 gleichzeitigen Anfragen zu 100 µUSD müssen 7 bei 700 global und 6 bei zweimal 300 je Firma gelingen. Bei 100 identischen UUIDs muss genau eine Reservierung entstehen. Unbekanntes Ergebnis und spätere Nullabrechnung müssen die Obergrenze weiter blockieren. Browser-Test mit isolierter Seite, echten UI-Modulen und simuliertem Supabase-Client. Keine vollständige Supabase- oder Staging-E2E-Prüfung.

## Abschaltung und offene Freigaben

Zuerst Plattformbudget deaktivieren und WAI_MODE entfernen, dann UI-Flag aus. Bei Einzelfällen die Firmenfreigabe deaktivieren. Ledger erhalten. Reserved und uncertain nach Firma, Periode und UUID prüfen. Fehlgeschlagene Settlements bleiben gesperrt. Kein automatischer Ablauf, keine administrative Freigabe im Client. Bei Rücknahme die vorige PWA-Version wiederherstellen, keine Geschäftstabellen ändern.

Staging, echte Auth-Kette, restriktive DB-Identität, dauerhaftes Admin-Änderungsprotokoll, Alarmierung und geprüfte manuelle Klärung, Datenschutz, Lizenzprüfung und Kostenfreigabe bleiben vor Live-Nutzung offen. Keine Änderungen an Katalog, TSE oder Rechnungslogik. ChatGPT prüft den aktuellen Diff und CI erneut vor jeder Übergabe an Claude. Kein Merge oder Deployment durch Codex.

## Nachprüfung P1-2 nach dem [ersten Review](https://github.com/rashedcar50-cmyk/tabah-werkstatt/pull/199#issuecomment-7896394448)

- **F1** · Auf f4c73e3 blieb ein nach dem ersten Byte angehaltener Upload nach 503 gesperrt. Der Reader reagiert nun auf Fristablauf und Client-Abbruch. Das Aufräumen wartet auch bei einem nie aufgelösten cancel-Promise nicht auf den Sender. Node und Deno prüfen Freigabe, verspätete Daten, Größenlimit, ungültiges UTF-8 und Streamfehler. Für den hängenden Upload bleiben Auth- und DB-Aufrufe bei null.
- **F2** · Vor dem fachlichen Zugriff zählt eine eigene kurze Transaktion maximal 40 syntaktisch gültige HTTP-Anfragen pro verifiziertem Nutzer in einem festen 60-Sekunden-Fenster ab dem ersten Aufruf. Auch abgelehnte Firmenwechsel, Statusabfragen und Wiederholungen zählen. Die Tabelle throttle enthält nur Nutzer-ID, Fensterstart und Zähler. Die Zeile wird wiederverwendet. Aufbewahrung und vorgelagerte Begrenzung vor Auth sind für Staging zu klären. Die eigentliche usage/status-Transaktion läuft READ ONLY ohne Budgetsperre. Der bisherige gleitende Grenzwert von zehn Reservierungen je Minute bleibt bestehen. Der lokale Test hält die globale Zeile gesperrt, prüft 24 parallele Lese- und Ablehnungsfälle sowie ein Duplikat und entzieht einem nachweislich wartenden Aufrufer die Mitgliedschaft. Die 100er-Serien testen das Ledger direkt, unabhängig vom zusätzlichen HTTP-Limit.
- **F3** · Der DB-Test startet zwei HTTP-Server auf 127.0.0.1. Er verwendet dieselbe edge-Funktion aus entry.ts wie index.ts und ruft tatsächlich /auth/v1/user auf. Eine lokale Gegenstelle prüft mit jose synthetische signierte JWTs einschließlich Ablauf, Aussteller und Zielgruppe. Fehlende, fehlerhafte, abgelaufene und mit einem anderen Schlüssel signierte Tokens ergeben 401. Die SQL-Verbindung verwendet wai_runner ohne Eigentum, Vererbung, Superuser oder BYPASSRLS. Nur im Testcluster sind der Wechsel zu authenticated und begrenzte Rechte für die privaten Tabellen eingerichtet. Direkter Zugriff auf Benutzer und Mitgliedschaften, Wechsel zu service_role, Ändern der Limits und Freigaben, Löschen und Freigeben ungewisser Reservierungen sind gesperrt. Die Rolle kann für die globale Summenprüfung private Ledger-Metadaten mehrerer Firmen lesen. Sie darf niemals dem Browser zur Verfügung stehen.

Offen bleiben insbesondere der tatsächliche Start von index.ts im Supabase-Runtime mit Projektkonfiguration und TLS-Pool, echte Supabase-Auth und Schlüsselrotation, die Rollen und vollständigen Migrationen im isolierten Staging sowie ein Ende-zu-Ende-Test der gesamten PWA. Die Tests erteilen keine Freigabe für Pilotbetrieb oder Produktion.

## P1-3-FIX · Bereichssperre und verwaiste Reservierungen

**Bereichssperre.** `roleCan('werkstattai')` kehrte vorher vor der Prüfung `WP.Features.allowed` zurück. Jetzt gilt für jede Rolle, auch developer: Flag exakt `true`, Rolle manager/developer/office/mechanic und `WP.Features.aiAllowed()`. Das ist nur wahr, wenn die Zeile `workshop_features` genau dieser Werkstatt erfolgreich gelesen wurde und der Eigentümer keine Bereichsauswahl gespeichert hat. Laufendes oder fehlgeschlagenes Lesen, fehlender Client, Werkstattwechsel bis zum neuen Lesen und jede gespeicherte Auswahl (Werkstatt AI ist dort nicht ankreuzbar) verbergen die Seite. Die Seite prüft das vor jeder Anfrage erneut. Andere Bereiche verhalten sich unverändert. Die Server-Freigabe (Mitgliedschaft, wp_staff_can, pilot_mock-Freigabe, Budget) bleibt die eigentliche Sperre. Keine neue Berechtigung. Tests: `node --test tests/wai/gate.test.mjs` (7 Fälle; 5 schlagen mit dem Stand von c153350 fehl) und der Browser-Test mit Auswahl- und Fehlerfall.

**Verwaiste Reservierung.** Stirbt der Worker zwischen Reservierung und Abrechnung, bleibt die Zeile reserved. Sie blockiert einen der zwei Plätze des Nutzers und einen der acht der Werkstatt, überschreitet aber kein Budget. Die Lebensdauer eines Edge-Workers nach der Antwort ist nicht nachgewiesen. Deshalb gibt es **keinen Timer und keinen automatischen Ablauf**. Die Laufzeit-Freigabe bleibt BLOCKED.

Stattdessen gibt es `werkstatt_ai_private.quarantine_reserved(company, actor, request_id, ref)` nur für den Eigentümer der Datenbank. Sie setzt genau eine benannte Zeile von reserved auf uncertain, wenn sie mindestens 15 Minuten alt ist. actual bleibt leer, damit bleibt die volle Reservierung in ihrer eigenen Periode auf Plattform und Werkstatt angerechnet. Gleiche UUID ergibt weiter DUPLICATE oder CONFLICT. Ein noch lebender Worker kann danach weder einen zweiten Aufruf starten (Prüfung vor dem Werkzeug verlangt reserved) noch abrechnen. Er erhält 503. Abgerechnete oder ungewisse Zeilen werden nie verändert. ref ist ein Vorgangskennzeichen (8–80 Zeichen A–Z, 0–9, `._:-`), keine Freitexte oder Personendaten. anon, authenticated, service_role und das Laufzeitkonto dürfen die Funktion nicht ausführen.

Vorgehen, nur mit Nachweis:
1. Betroffene Zeile über Firma, Periode und UUID aus `request where state='reserved'` bestimmen. Kein Inhalt vorhanden.
2. Nachweisen, dass der Aufruf beendet ist: Edge-Log der Invocation mit Ende oder Abbruch des Workers und kein späterer Log-Eintrag für diese UUID. Ohne diesen Nachweis nichts tun. Das Mindestalter ersetzt den Nachweis nicht.
3. Einen Vorgang mit Kennzeichen anlegen (Log-Referenz, Zeitpunkt, Bearbeiter) außerhalb des öffentlichen Repositorys.
4. Als Eigentümer `select werkstatt_ai_private.quarantine_reserved(...)` mit diesem Kennzeichen ausführen. Ergebnis uncertain prüfen. Keine Änderung an actual, reserved, period oder Budgets.
5. Ungewisse Beträge bleiben dauerhaft angerechnet. Eine spätere Korrektur ist nicht vorgesehen.

Der DB-Test prüft im Wegwerf-Cluster: junge Zeile, ungültige Kennzeichen und alle Nicht-Eigentümer abgelehnt; Summen je Periode und Werkstatt unverändert; Replay DUPLICATE/CONFLICT; späte Abrechnung wirkungslos; nur ein Übergang; ein Platz frei; abgerechnete Zeile unverändert; Wettlauf mit später Abrechnung in beiden Sperrreihenfolgen und 30 gestaffelten Runden; Vormonatszeile bleibt im Vormonat; lebender Worker nach der Quarantäne: genau ein Mock-Aufruf, 503, Zeile uncertain mit voller Reservierung, erneuter Versuch 409.

## P1-3-FIX-TLS · Verbindung zur Ledger-Datenbank

**Befund.** c153350 übergab `ssl: 'require'` an postgres.js 3.4.7. Der Treiber macht daraus `rejectUnauthorized: false` (src/connection.js, secure()). Das Zertifikat des Servers wurde also nicht geprüft. Zusätzlich hätten `?sslmode=`/`?ssl=`/`?sslrootcert=` in der URL oder `PGSSLMODE` den Modus wählen können.

**Korrektur.** [connect.mjs](../supabase/functions/werkstatt-ai/connect.mjs) baut die Verbindung aus Einzelfeldern, nie aus der URL-Zeichenkette. Ohne gültiges `WAI_MOCK_DB_CA` (1–4 PEM-Zertifikate, `\n` erlaubt) bleibt der Pool leer und der Dienst antwortet DISABLED. Abgelehnt werden ebenfalls: jede URL-Query (sslmode, ssl, sslrootcert …), Fragment, mehrere Hosts, Socket-Pfade, fremde Schemata, fehlende Datenbank oder Nutzer, IP-Adressen statt DNS-Namen und gesetztes `NODE_TLS_REJECT_UNAUTHORIZED=0`. Die TLS-Optionen sind fest: `ca`, `rejectUnauthorized: true`, `minVersion: 'TLSv1.2'`, `servername` = Host. Es gibt keinen Schalter zum Abschwächen, weder per URL noch per Umgebung.

IP-Adressen sind gesperrt, weil der lokale Test zeigte: Deno/node:tls akzeptierte das Zertifikat für `localhost` auch bei Verbindung zu `127.0.0.1` (IP nicht im SAN). Mit DNS-Namen wird der Name geprüft (ERR_TLS_CERT_ALTNAME_INVALID).

**Lokale synthetische CA** (nur Wegwerfdaten, keine Produktionszugänge). `bash tests/wai/tls.sh` erzeugt in `/tmp/wai-tls.*` zwei Test-CAs, ein Serverzertifikat für `DNS:localhost`, eines für einen anderen Namen und ein selbstsigniertes, startet PostgreSQL 16 nur auf 127.0.0.1 mit `ssl=on`, `hostssl … scram-sha-256` und einem zufälligen Testpasswort und löscht alles am Ende. Von Hand gleichwertig:

```sh
openssl req -x509 -new -newkey rsa:2048 -nodes -days 2 -subj '/CN=WAI test CA' -keyout ca.key -out ca.crt
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=localhost' -keyout server.key -out server.csr
printf 'subjectAltName=DNS:localhost\n' > ext
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 2 -extfile ext -out server.crt
# postgresql.conf: ssl=on, ssl_cert_file/ssl_key_file; pg_hba.conf: hostssl … scram-sha-256
WAI_MOCK_DB_URL='postgres://<testnutzer>:<testpasswort>@localhost:<port>/postgres' WAI_MOCK_DB_CA="$(cat ca.crt)"
```

**Geprüft (lokal, Deno 2.9.9, postgres.js 3.4.7, PostgreSQL 16).** Vertrauenswürdige CA und richtiger Name: TLSv1.3, `pg_stat_ssl.ssl = true`. Abgelehnt: fremde CA (UNABLE_TO_VERIFY_LEAF_SIGNATURE, auch mit `PGSSLMODE=disable` und `NODE_TLS_REJECT_UNAUTHORIZED=0` im Prozess), Zertifikat für anderen Host (ERR_TLS_CERT_ALTNAME_INVALID), selbstsigniert (DEPTH_ZERO_SELF_SIGNED_CERT), Server ohne TLS (ECONNRESET). Das echte `index.ts` als Unterprozess: mit vertrauenswürdiger CA TLS-Anmeldung im Serverlog; mit fremder CA oder falschem Host keine Anmeldung (503); ohne CA, mit `sslmode=disable`, IP-Host oder `NODE_TLS_REJECT_UNAUTHORIZED=0` DISABLED. 13 unsichere Konfigurationen liefern keinen Pool.

**P1-4-CONFIG-FIX.** `dbOptions` wirft nie. Fehlerhafte Prozentkodierung in Nutzer, Passwort oder Datenbankname (z. B. `%zz`) ergab vorher einen URIError beim Start. Jetzt liefert sie null, und `index.ts` läuft weiter mit 503 DISABLED. Jeder PEM-Block in `WAI_MOCK_DB_CA` muss als X.509-Zertifikat mit CA-Kennzeichen lesbar sein. PEM-förmiger Unsinn, ein Blattzertifikat, abgeschnittene oder mehr als vier Blöcke ergeben ebenfalls DISABLED. Ein abgelaufenes CA-Zertifikat scheitert erst beim Handshake, also ebenfalls ohne Verbindung. Tests: `tests/wai/connect.test.mjs` (Einheit, synthetische Zertifikate ohne Schlüssel) und fünf zusätzliche `index.ts`-Startfälle in `tls.sh`. Die Testskripte beziehen den Treiber über `tests/wai/deno.json` (Import-Map, gleiche Version 3.4.7).

**P1-5-LINT-FIX.** `deno lint --config tests/wai/deno.json tests/wai` prüft alle WAI-Testdateien (7) und meldet null Befunde, auch ohne `--config`. jose 6.1.3 und postgres 3.4.7 kommen über die Import-Map `tests/wai/deno.json` (unveränderte Versionen). `browser.cjs` nutzt in den Chromium-Callbacks `globalThis` (im Browser identisch mit window). Der Supabase-Stub gibt weiter ein Promise zurück, das bei unerwarteter Abfrage verworfen wird. Keine Lint-Ausnahmen in Testdateien.

**Weiter BLOCKED.** Nicht nachgewiesen sind TLS im echten Supabase-Edge-Runtime, die CA-Kette und der Hostname des Supabase-Poolers bzw. der Datenbank in einem isolierten Staging sowie Rotation der CA. Keine gehosteten Ressourcen gestartet.

## P1-7 · CI-Staging: Vorab-Prüfung zurückgezogen, Integrations-Harness BLOCKED

**Zurückgezogen.** `.github/workflows/wai-staging-preflight.yml` (eingeführt in 302659c, einmal gelaufen: [Run 50699804537](https://github.com/rashedcar50-cmyk/tabah-werkstatt/actions/runs/50699804537)) ist entfernt. Pfadfilter von `pull_request` vergleichen den kumulierten PR-Diff (drei Punkte); die Datei hätte bei jedem weiteren Push erneut gepasst. Ohne Datei im Head gibt es keinen weiteren Lauf. Kein Workflow dieses Projekts lädt jetzt Images.

**Gemessene Belege (unverändert, 21.12.2026 00:17 UTC, GitHub-hosted ubuntu-24.04, Image 20261129.29.1).** Docker 28.0.4 overlay2, 4 CPU, 16.759.283.712 B RAM, 91.104.202.752 B frei unter /var/lib/docker. Anonyme Registry-Metadaten, nur BusyBox 1.37.0 (4.417.150 B) geladen. Zwei Container (network none, gemeinsames Loopback, cap-drop ALL, read-only, uid 65534): Loopback erreichbar, nur lo, keine Routen, kein DNS, kein Docker-Socket, keine veröffentlichten Ports.

**Korrektur der Formulierung.** Die frühere Angabe „worst case 10.907.420.954 B“ war ein **Modell** (komprimiert 1.459.989.551 B + angenommene 5-fache Entpackung + 2 GiB), **keine garantierte Obergrenze**. Entpackte Größen sind aus den Manifesten nicht ableitbar. Ein künftiger Lauf muss harte Grenzen technisch erzwingen statt zu schätzen.

**Kandidaten-Pins, nur offizielle Docker-Hub-Images** (aus dem Joblog, Index und linux/amd64-Manifest). Die Supabase-CLI-Spiegel auf ghcr.io (`-r0`) sind nicht bytegleich (andere amd64-Digests und Größen; die Ursache, etwa eine Neukomprimierung, ist aus den Metadaten allein **nicht belegt**) und werden nicht verwendet.

| Dienst | Image | Index-Digest | linux/amd64-Digest | komprimiert B / Layer |
| --- | --- | --- | --- | --- |
| Postgres | supabase/postgres:17.12.0.009 | sha256:284152f16ba3f38a86092f53e7b9b7a42a32d01ef9f1f23d430413a1af3b22a5 | sha256:ba2838cc899e995476b6632c7e700cb47de3d2834ab3b4710e2b7d3decf984e5 | 735.419.397 / 28 |
| GoTrue | supabase/gotrue:v2.199.0 | sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f | sha256:142266ae24accd46cc211d17dae89efa763c0e954f10cb43ca5a31f3c91d30cc | 31.066.606 / 6 |
| PostgREST | postgrest/postgrest:v16.8 | sha256:ffef8afee67c1496cf617f21720073295ea5cf8809e8b9b9c1adbb58853f68fe | sha256:5098cf05ce4a0fbbccff855f8d3c05238187db1698267e5d8af0281e24533337 | 20.541.440 / 1 |
| Edge | supabase/edge-runtime:v1.82.0 | sha256:fbb04a1cd39e603ea1fd9da2277dd5ce45368ee069ded446a9e6601ee955ee22 | sha256:6ab44584d91ec03895b36b957f0dafb09569e6fc3a2895a2af32480603531e2b | 391.004.856 / 6 |
| Storage | supabase/storage-api:v1.112.4 | sha256:a312c1b1b0b241fe9bdddcd53f006056d9660db1c9e2e2bcca2180db0e0a77e8 | sha256:3b9c48cd81c3231b41b7d75dd5d62a8e12ad74fc021bcc4ebc13c335f1c0dfa6 | 232.621.595 / 13 |
| Gateway | library/kong:2.8.1 | sha256:1b53405d8680a09d6f44494b7990bf7da2ea43f84a258c59717d4539abf09f6d | sha256:e21b0b793879ab96720ed4188f9441260273f4bf775bcbff8d435e019ffb759a | 49.335.657 / 4 |

Diese Werte sind Review-Kandidaten, keine Freigabe zum Laden. Config- und Layer-Digests sind noch nicht festgehalten.

**Pflichtbedingungen für jeden künftigen Harness** (aus den Befunden zu 302659c):
1. Auslöser nur `pull_request` mit `types: [labeled]` (offiziell unterstützt; Labelname nur per `if` prüfbar). Kein `synchronize`/`opened`/`reopened`/`push`. Job-`if`: Label exakt `wai-staging-<volle Head-SHA>`, `github.event.pull_request.head.sha` gleich dieser SHA, PR 199, Branch `codex/werkstatt-ai-p0-p1` aus diesem Repository, Base `dbf6712…` bzw. die dann geprüfte Base, `github.event.repository.private == false && github.event.repository.visibility == 'public'`, `github.run_attempt == 1`, Auslöser = Repository-Owner. **Korrektur P1-8:** `run_attempt == 1` allein genügt nicht, weil erneutes Anbringen des Labels einen neuen Lauf mit Versuch 1 erzeugt; nötig ist eine eigene Prüfung je SHA (umgesetzt in P1-8, `guard.mjs`). Erster Schritt prüft die Sichtbarkeit zusätzlich live per API und bricht ohne Beleg ab. Label erst nach ChatGPT-Review dieser SHA anlegen; jetzt existiert keines.
2. Nur die offiziellen Pins oben: Rohbytes jedes Manifests per SHA-256 gegen den Pin, genau ein linux/amd64-Deskriptor, Child- und Config-OS/Arch, eindeutige Config-/Layer-Digests, getypte positive Größen, vollständige Zählungen, begrenzte Summen; jede Parse-Abweichung bricht ab (keine Werte über `echo`/Wortaufteilung). Lokale Image-ID nach dem Laden prüfen.
3. Anonymes Token nur über Datei/Umgebung, nie in argv oder Log; leere eigene `DOCKER_CONFIG`; keine gespeicherten Zugangsdaten.
4. Harte Grenzen statt Schätzung: Docker-Datenverzeichnis auf einem eigenen Dateisystem fester Größe (≤ 20 GiB inklusive Entpacken), DB-Scratch ≤ 4 GiB, Browser-Scratch ≤ 2 GiB, mindestens 8 GiB frei auf dem Host, gemeinsame cgroup ≤ 10 GiB RAM ohne Swap und ≤ 3 CPU, Zeitbudget 3 min Laden + 5 min Tests + 2 min Abbau. Kann eine Grenze nicht erzwungen werden: nicht starten. Laufende Überwachung mit Abbruch.
5. Vorher vorhandene Images erfassen; nur in diesem Lauf geladene, gelabelte Ressourcen entfernen; Fehler beim Aufräumen lassen den Job scheitern; Endzustand prüfen. Kein `prune`.
6. Isolation für alle Dienste und den Browser: network none mit gemeinsamem Loopback, keine Mounts außer tmpfs, kein Socket, keine veröffentlichten Ports, keine Host-Zugangsdaten. Erst Schnittstellen/Routen/Listener erfolgreich prüfen, dann Proben; Verbindungsfehler von HTTP-Status unterscheiden; Werkzeugfehler lassen den Job scheitern.

**BLOCKED – warum kein Harness geliefert wird.** In der Claude-Sitzung läuft kein Docker-Daemon; ein Mehrdienst-Harness könnte vor dem Review nicht ein einziges Mal ausgeführt werden, und ein ungeprüfter Workflow wäre ein irreführender Platzhalter. Konkret unbewiesen:
- Harte Speichergrenze inklusive Daemon verlangt, das Docker-Datenverzeichnis des Runners auf ein Loop-Dateisystem fester Größe zu verlegen und dockerd neu zu starten.
- Gemeinsame RAM/CPU-Grenze für alle Container verlangt eine eigene übergeordnete cgroup.
- Edge Runtime ohne Netz braucht vorab eingebettete Deno-Abhängigkeiten (postgres 3.4.7) in einem lokal gebauten Image, da Mounts ausgeschlossen sind.
- Der PWA-E2E-Browser muss im selben Netz-Namespace laufen: Host-Chromium nur per root-`nsenter`, sonst ein zusätzliches Browser-Image außerhalb der geprüften Pins.
- GoTrue-Passwort-Login, PostgREST-RLS mit zwei Firmen und widerrufenen Nutzern sowie die Migrationen 0001–0025 auf supabase/postgres 17.12 sind ungetestet.
- Der Ablauf über das Label kann erst nach Review mit einem echten Label geprüft werden.

Empfohlener nächster Schritt: Freigabe, diesen Harness in einer Umgebung mit nutzbarem Docker-Daemon zu entwickeln und dort mit genau diesen Pins vor jedem CI-Lauf lokal zu belegen, oder alternativ einen selbst verwalteten, kostenfreien Runner mit Docker zu benennen. Bis dahin bleiben Staging, TLS im Edge-Runtime, Worker-Lebensdauer, Datenschutz und Kosten BLOCKED.

## P1-8 · Staging-Harness (gebaut, inert, noch NICHT ausgeführt)

Freigabe des Owners vom 21.12.2026: Test-Harness, Workflow und Dokumentation in PR #199, Ausführung nur auf dem kostenlosen GitHub-Standard-Runner nach separater ChatGPT-Freigabe des exakten Heads. Der P1-7-Abschnitt oben beschreibt den Stand vor dieser Freigabe; seine BLOCKED-Begründung ist durch diesen Harness ersetzt, soweit unten nicht anders vermerkt.

**Dateien.** `.github/workflows/wai-staging.yml` und `tests/wai/staging/`: `pins.json`, `manifests.mjs` (+ Test), `guard.mjs` (+ Test), `limits.sh`, `stack.sh`, `suite.mjs`, `pwa.cjs`, `run.sh`, `static.mjs`, `jwt.mjs`, `kong.yml`, `fixtures.sql`. Kein Produktionscode, keine bestehenden Tests geändert.

**Auslöser.** Nur `pull_request` `labeled`. Job-`if` und erster Schritt prüfen: Label exakt `wai-staging-<volle Head-SHA>`, PR 199, Branch und Repository, PR-Autor und Absender = Owner, Repository öffentlich, `run_attempt == 1`, GitHub-hosted ubuntu-24.04 x86_64, kein OIDC. `guard.mjs` prüft danach live per API: Repository öffentlich, PR offen, Head/Base seit dem Label unverändert, Label noch vorhanden, und **einmal je SHA** (P1-9, unabhängig von der Reihenfolge der Lauf-IDs): jeder andere Lauf dieses Workflows für diese SHA, der bereits ausgeführt wurde (laufend oder abgeschlossen außer `skipped`), blockiert; nur nie gestartete Läufe (queued/pending/waiting) blockieren nicht und scheitern später an ihrer eigenen Prüfung. Unbekannte Zustände und fehlerhafte Einträge schlagen fehl. Push, `synchronize` und andere Labels lösen nichts aus.

**Grenzen (vor jedem Download bewiesen).** `limits.sh`: vorab allokierte ext4-Loop-Dateisysteme `data` 20 GiB (eigener containerd + dockerd, Entpacken, Tools), `db` 4 GiB, `scratch` 2 GiB (noexec), mindestens 8 GiB Host-frei danach; Slice `wai-<run>.slice` mit 10 GiB RAM, Swap 0, 3 CPU, 4096 Tasks, geprüft über die cgroup-Dateien; eigener containerd/dockerd im Slice mit eigenem Socket (nur root), ohne Bridge/iptables, Runner-Docker unverändert geprüft. Selbsttest: Schreiben über die Größe hinaus scheitert mit ENOSPC, Prozesse landen im Slice. Abbau entfernt nur Ressourcen dieses Laufs; jeder Fehler lässt den Job scheitern. Phasen-Timeouts im Workflow, Job 40 min.

**Images.** `manifests.mjs` prüft vor dem Laden je Image: SHA-256 der Rohbytes von Index und amd64-Manifest gegen den Pin, genau ein linux/amd64-Eintrag ohne Variante, Größe und Typ, Config-Digest gegen den Pin, Config-Blob Hash/Größe/OS/Arch/diff_ids, eindeutige Layer-Digests, positive ganzzahlige Größen, Summe gegen den Pin und Gesamtobergrenze. Antworten größenbegrenzt, Token nur im Speicher. Geladen wird per amd64-Digest in den 20-GiB-Deckel; die lokale Image-ID muss dem gepinnten Config-Digest entsprechen. Edge-Runtime-Image wird **nicht** geladen (siehe unten).

**Stack.** Postgres (supabase/postgres) besitzt den Netz-Namespace (`--network none`), GoTrue, Storage, PostgREST und Kong teilen ihn (`container:`), PWA-Server und der **Produktions-Einstiegspunkt** `index.ts` laufen als Host-Prozesse per `nsenter` im selben Namespace und im Slice, als Runner-Nutzer. Keine veröffentlichten Ports, kein Docker-Socket, nur der DB-Datenordner auf dem 4-GiB-Dateisystem gemountet. Synthetische Zufallsgeheimnisse je Lauf, nur über 0600-Dateien und env-files, nie in argv oder Logs. Postgres mit eigener Test-CA und `ssl=on`. Edge und Harness-Admin: `verify-full` (CA und Hostname). GoTrue und PostgREST: konfiguriert mit `verify-full` und eingespielter CA. Storage: nur `sslmode=require` (verschlüsselt, Zertifikat nicht geprüft) – dokumentierte Grenze.

**Suite.** Isolation (nur lo, keine Routen, kein DNS, Metadaten/Host/extern unerreichbar; Werkzeugfehler zählen als Fehler); Health über das Gateway; alle 25 Migrationen; Schema/RLS/Grants; GoTrue-Login, falsches Passwort, unbekannter Nutzer; abgelaufenes und falsch signiertes JWT, anon; PostgREST-RLS zwischen zwei Werkstätten, Nicht-Mitglied, Mechaniker ohne Buchhaltung, Widerruf bei gültigem JWT; Edge über das Gateway: Auth-Kette, Mandanten, DE/AR-Antwort, Replay 409, Status, Ledger ohne Text, Edge-DB-Sitzungen nur TLS; Kill-Switches; 100 parallele Reservierungen (global 700, zwei Werkstätten je 300), 100 identische IDs, ungewisse Abrechnung; Edge-Prozess per SIGKILL, während er nachweislich nach einer festgeschriebenen Reservierung in `settle()` blockiert ist (siehe P1-9), danach Quarantäne, Budgetsummen und Replay nach Neustart; PWA DE/AR mit echtem Login-Formular, echtem Supabase-Client und Gateway, jede Anfrage außerhalb von localhost lässt den Test scheitern. Vorher: Harness-Unit-Tests, bestehende Basis-Regression `tests/run.js` (Rechnung, E-Rechnung, Kasse) und Geheimnis-Suche im PR-Diff.

**Lokal ausgeführt (Claude-Sitzung, ohne Downloads des Stacks):** Unit-Tests `manifests`/`guard`; `manifests.mjs` gegen die echten Hub-Metadaten aller sechs Pins (nur Manifeste und Config-Blobs); `limits.sh storage-up/selftest/down` mit verkleinerten Größen auf Loop-Dateisystemen inklusive Negativfällen; eigener containerd/dockerd mit genau diesen Flags gestartet und gestoppt; `static.mjs` mit Traversal-/Dotfile-/Methoden-Fällen; Geheimnis-Suche mit Positivkontrolle; Lint und Syntax aller Skripte.

**Noch NICHT ausgeführt:** cgroup-Slice und systemd (lokal kein systemd/cgroup v2), Container-Start, alle Integrationsschritte und der PWA-E2E. Erst der freigegebene CI-Lauf liefert diese Belege. Ein Fehlschlag dort ist ein echtes Ergebnis und braucht eine neue SHA.

**Offene Blocker und Grenzen.**
- Edge-Runtime-Image `supabase/edge-runtime:v1.82.0`: Offline-Auflösung der `npm:`-Importe ohne Mount ist unbewiesen; geprüft wird der Produktions-Einstiegspunkt unter Deno 2.9.9 mit vorab gefülltem Cache. Das Runtime-eigene Worker-Lebensdauer-Verhalten bleibt BLOCKED.
- `index.html` enthält `preconnect`-Hinweise auf das echte Supabase-Projekt und jsDelivr; im Namespace gibt es dafür weder DNS noch Route. Sie sind keine Requests und werden vom Request-Zähler nicht erfasst.
- Die Funktion `pin-auth` existiert im Harness nicht; die App fällt wie vorgesehen auf die E-Mail-Anmeldung zurück.
- P2+-Funktionen (Katalog, echte Modelle) sowie Recht, Datenschutz und Kostenfreigabe bleiben HOLD.

**Start nach Freigabe.** Erst wenn ChatGPT den exakten Head freigegeben hat: der Owner legt in PR #199 das Label `wai-staging-<volle 40-stellige Head-SHA>` an und bringt es an. Nicht erneut anbringen, keinen Re-Run starten: beides scheitert absichtlich vor jedem Download.

## P1-9 · Korrekturen nach ChatGPT-Review von 7b7899a

1. **Slice.** systemd legt Slices mit Bindestrich verschachtelt an (`wai-<id>.slice` unter `wai.slice`). Jetzt flach `wai<id>.slice`, geprüft über `systemctl show -p ControlGroup`. Nach dem Start prüft `limits.sh cgroups`, dass jeder Container, jeder containerd-Shim und die Edge-/PWA-Prozesse in diesem Slice laufen.
2. **Kapazitätstest.** Die Zuordnung Akteur → Werkstatt nutzte `with ordinality` (1-basiert) gegen einen 0-basierten JS-Index: lokal nachgestellt 0 von 100 Treffern, neu 100 von 100. Jetzt paarweises `unnest`, vorab geprüfte Mitgliedschaften und Abbruch bei jedem anderen Ergebnis als `new`/`LIMIT` bzw. `new`/`DUPLICATE`.
3. **Worker-Kill.** Kein Zeitfenster mehr. Ein nur in der Wegwerf-DB angelegter Trigger (`wai_harness_hold`) lässt `settle()` für genau diese Anfrage auf eine Advisory-Sperre warten, die die Suite hält. Erst wenn die Reservierung festgeschrieben ist und die Edge-Sitzung sichtbar auf die Sperre wartet, tötet `run.sh` den Prozess (SIGKILL innerhalb der 2-s-`lock_timeout`), prüft, dass der Prozess und seine DB-Sitzung weg sind und die Zeile `reserved` bleibt; danach Quarantäne → `uncertain`, Plattform- und Werkstattsumme unverändert, Neustart, Replay → 409, Status `uncertain`. „Keine Zeile“ oder „schon abgerechnet“ ist ein Fehlschlag. Mechanismus lokal mit PostgreSQL 16 bestätigt (Wartezustand `advisory` sichtbar, nach SIGKILL Sitzung weg, Zeile unverändert). Alle Edge-Ergebnisse stammen vom Produktions-Einstiegspunkt unter Deno 2.9.9 und sind als **DENO-PROXY** markiert; das Edge-Runtime-Image und seine Worker-Lebensdauer bleiben **BLOCKED** (Offline-Auflösung der `npm:`-Importe ohne Mount nicht belegt, kein Download vor Review).
4. **Einmal je SHA.** Siehe oben; der umgekehrte Fall (aktueller Lauf 7, Lauf 9 bereits erfolgreich) ist jetzt ein Testfall und blockiert.
5. **Abbau.** Root-eigene Besitzmarken in neu angelegten Run-Verzeichnissen; Slice-Datei mit Marke; Abbau entfernt nur markierte Ressourcen, löscht nichts, solange darunter etwas eingehängt ist oder ein Loop-Gerät eine Datei nutzt, und schlägt dann fehl. Lokal geprüft: fremdes Verzeichnis bleibt, belegter Mount verhindert Löschen, zweiter Versuch räumt auf.
6. **Grenzen und Identität.** containerd-State, Docker-Exec-Root, Daemon-Temp und alle Logs liegen auf dem 20-GiB-Dateisystem. Werkzeuge: `npm ci --ignore-scripts` aus `tools/package-lock.json` (drei Pakete, keine Abhängigkeiten, sha512-Integrität, keine Install-Skripte; Deno als Plattform-Binärpaket), Deno-Cache mit `tools/edge.lock --frozen`, beides als Testnutzer im Slice. Alle Host-Prozesse laufen als eigener Systemnutzer `wai<id>` ohne Zusatzgruppen (kein docker-Gruppenzugriff), mit `no_new_privs` und leeren Capability-Mengen; die Suite prüft, dass Docker-/containerd-Sockets, die Run-Geheimnisse, Runner-Zugangsdateien und `/etc/shadow` unzugänglich sind. Der exakte Commit wird read-only auf das Datendateisystem kopiert, weil der Testnutzer nicht auf das Arbeitsverzeichnis des Runner-Nutzers angewiesen sein soll. Jede Container- und Prozess-Netz-Namespace-ID wird gegen die des Postgres-Containers geprüft, auch die Browser-Prozesse.
7. **PWA.** Zwei echte Logins (DE: eine Werkstatt; AR: Nutzer mit zwei Werkstätten). Geprüft werden: ausgelieferte Konfiguration = lokales Gateway; jede Anfrage nur an `http://localhost:54321`; erfolgreicher GoTrue-Passwort-Grant; Werkstattwechsel schließt die Seite und die nächste Anfrage trägt die neue Werkstatt; Abmelden räumt die Seite; mit aktivem Service Worker bleibt kein Nachrichten- oder Antworttext in localStorage, sessionStorage, IndexedDB oder Cache Storage, und keine Funktionsantwort wird gecacht. Hinweis: Im Harness liegt das Gateway auf demselben Origin wie die App, daher cacht der Service Worker dort auch GET-Antworten von REST/Auth – in Produktion ist Supabase ein anderer Origin.

Neue Regressionstests: `tests/wai/staging/scripts.test.mjs` (6 Fälle, ohne root lauffähig), erweiterte `guard.test.mjs`. Weiterhin **nicht ausgeführt**: Slice/systemd, Container, Integration und PWA – erst der freigegebene CI-Lauf.

## P1-10 · Letzte begrenzte Harness-Korrektur (Review 6abc014) – Status: NICHT startbereit

**Umgesetzt und lokal verhaltensgeprüft**
- PWA-Persistenz: `pwa.behavior.cjs` mit echtem `sw.js` und Chromium. (1) Gleicher Origin, authentifizierter GET wird vom Service Worker gecacht → der Scanner meldet API-Pfad, Credential-Header, Token und Marker (vorher leer). (2) IndexedDB-Lesefehler → Scan schlägt fehl statt leer. (3) Getrennte Origins wie in Produktion: SW kontrolliert die Seite, 68 App-Cache-Einträge als Positivkontrolle, CORS App→API, nichts vom API-Origin gecacht. Ausgaben nur als Kategorien, ohne Inhalte, Tokens oder volle URLs.
- Abbau/Besitz: `limits.behavior.sh` (root, echte Loop-Dateisysteme): symlinkte oder fremde Verzeichnisse und gefälschte Marken bleiben unberührt; Elternpfad ohne Sticky-Bit und für andere schreibbar wird abgelehnt; fehlschlagendes `findmnt` oder `losetup` → nichts gelöscht, Schritt scheitert; belegter Mount hält Run- und Image-Verzeichnis zurück; je Identität eigener 0700-Scratch-Baum, root-eigenes Signalverzeichnis. Images jetzt unter `/var/lib/wai-staging-<id>` (root-eigene Eltern) statt `RUNNER_TEMP`.
- TLS-Material: `tls-material.sh` setzt Modi explizit; unter `umask 077` öffentliche CA 0644, Schlüssel 0600 (lokal geprüft, als uid 65534 lesbar bzw. nicht lesbar). In Container nur die öffentliche CA als root:root 0644; Postgres-Schlüssel 0600 für den Postgres-Nutzer.

**Umgesetzt, aber ohne systemd/Container hier NICHT ausführbar (Restrisiko)**
- Getrennte Origins im Stack: PWA `http://localhost:8080` (eigener Dienst), API `http://localhost:54321` (Kong ohne App-Route), CORS-Preflight-Prüfung, Edge-Origin = App-Origin.
- UI: sichtbares Abmelden über `.side-logout` (mobil über `#menu`), Werkstattwahl mobil über `#moreBtn`, Startwerkstatt fest `wai-a`, Warten auf echten `afterRender`-Durchlauf und Prüfung, dass die alte AI-Ansicht vom DOM gelöst ist.
- Drei Identitäten (`wai<id>t` Suite/Browser, `wai<id>e` Edge, `wai<id>w` PWA-Server) als systemd-Transient-Dienste mit `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp`, `PrivateDevices`, `NoNewPrivileges`, leeren Capabilities, `InaccessiblePaths` für Docker/containerd-Sockets, Run-Geheimnisse, TLS-Schlüssel, DB-Daten, fremde Scratch-Bäume, und nur dem eigenen Scratch-Baum schreibbar; Netz über `NetworkNamespacePath`. `inspect` prüft eigenen Mount-Namespace, Nutzer, no_new_privs, Capabilities, Gruppen und versucht als Dienst-UID im Dienst-Mount-Namespace Sockets, Geheimnisse und DB zu lesen sowie den Checkout zu schreiben (muss scheitern) und den eigenen Baum (muss gehen). Lesbarkeit der CA wird als effektive UID jedes Containers über `/proc/<pid>/root` geprüft.
- Exakte Erwartungen: genau fünf Container, ein Shim je Container, Daemons, Edge und PWA-Dienst als eigene Nutzer im Slice; erneut nach dem Edge-Neustart.
- Worker-Kill-Handshake: Suite schreibt nur in ihren Baum, root liest dort ohne Symlink-Folgen (`find -P`) und schreibt nur ins root-eigene Signalverzeichnis; Log auf dem gedeckelten Dateisystem.

**Weiter offen / BLOCKED**
- Alles im vorigen Block ist erst im freigegebenen CI-Lauf belegbar (keine Container, kein systemd in der Claude-Umgebung).
- Supabase Edge Runtime (Image) bleibt BLOCKED; Edge-Ergebnisse sind DENO-PROXY.
- Storage-DB-Verbindung nur `sslmode=require`.
- Release-Gates (Recht, Datenschutz, Kosten) unverändert HOLD.

Damit ist die Korrekturschleife für den Harness ausgeschöpft: Weitere Sicherheit ist nur durch einen ausgeführten, freigegebenen Lauf zu belegen. Ohne diesen Beleg gilt der Harness nicht als startbereit.
