# Edge Functions (Tabah Werkstatt)

## Dokumentenerkennung: `expense-ocr`, `purchase-ocr`, `vehicle-ocr`, `schein-ocr`, `autosiastik-scan`

Stand 14.12.2026 (Prüfung H24):

- **Im Repository:** Jede Funktion beantwortet nur Anfragen eines angemeldeten Benutzers von Tabah Werkstatt
  (`signedIn`). Die App sendet dafür ab Version 1.77.45 das Sitzungs-Token im Anfragetext (`userToken`).
  Der öffentliche Schlüssel allein genügt nicht mehr.
- **In Produktion (Supabase-Projekt WerkPilot):** läuft noch der Stand **ohne** diese Prüfung.
  `expense-ocr`, `purchase-ocr`, `vehicle-ocr` entsprechen Commit `765cf80` (aus dem Dashboard abgeschrieben,
  Leerzeilen und Einrückung normalisiert). Ob `schein-ocr` und `autosiastik-scan` in Produktion dem
  Repository entsprechen, ist vor dem Veröffentlichen zu vergleichen.

## Reihenfolge beim Veröffentlichen

1. App 1.77.45 (oder neuer) ist veröffentlicht und die Geräte der Werkstätten haben sie geladen (ältere Versionen senden
   kein `userToken` und bekämen nach Schritt 3 die Antwort 401).
2. Funktionen im Projekt WerkPilot-TEST veröffentlichen und prüfen: ohne Token 401, mit dem Token eines
   angemeldeten Benutzers die normale Antwort.
3. Erst danach in Produktion veröffentlichen. Schlüssel (OPENAI_API_KEY, AUTOSIASTIK_ACCESS_KEY) bleiben
   Supabase-Secrets und werden nur vom Inhaber eingetragen.

Noch offen: Begrenzung der Anfragen je Werkstatt (braucht eine Tabelle, also eine Migration).

## Archiv-Ablage ohne App: `archiv-ablage` (Inhaber 20.12.2026)

Belege, die per E-Mail kommen (Lieferantenrechnungen, Abos, Barverkaufsrechnungen), landen in
«معلومات مهمة» / Wichtige Informationen (`<werkstatt>/archiv/<bereich>/` im privaten Bucket `workshop-receipts`),
auch wenn kein Browser mit angemeldeter App offen ist.

- **Zugang nur mit Ticket** (Migration `0021_archive_intake.sql`): Nur der Datenbank-Inhaber stellt ein Ticket aus
  (`select public.archive_intake_ticket('de', array['einkauf','ausgaben'], 12, 10, 'Notiz');`). Ein Ticket gilt für
  eine Werkstatt, die genannten Bereiche (`einkauf`, `ausgaben`, `henry-rechnungen`, `henry-gutschriften`),
  höchstens 100 Dateien und höchstens 30 Minuten. Kein dauerhafter Schlüssel, nichts im Repository.
- **Nur hinzufügen:** `upsert: false`; eine vorhandene Datei bleibt unverändert (Antwort 409). Nichts wird
  überschrieben, verschoben oder gelöscht. Jeder angenommene Dateiname bleibt am Ticket vermerkt.
- **Prüfungen** (`rules.mjs`, auch in `tests/run.js`): Name beginnt mit dem Belegdatum `JJJJ-MM-TT_`, keine Ordner,
  nur `.pdf/.jpg/.jpeg/.png/.webp`, echter Dateityp aus den ersten Bytes, höchstens 10 MB.
- **Veröffentlichung:** `verify_jwt = false` (der Aufrufer hat keine Supabase-Sitzung; das Ticket ist der einzige
  Zugang). Keine CORS-Header.
- **Senden:** `node tools/archiv-ablage.mjs --project <ref> --ticket <uuid> --section einkauf 2026-12-19_….pdf …`

Stand 20.12.2026: im Projekt **WerkPilot-TEST** veröffentlicht und geprüft (Ablage PDF und Foto, gleicher Name
→ 409 ohne Überschreiben, falscher Bereich / verbrauchtes / abgelaufenes / fremdes Ticket → 403, falscher
Dateityp und Pfadtricks → 400, anon darf Tickets weder lesen noch ausstellen noch verwenden).
In **Produktion** (WerkPilot) am 20.12.2026 nach Freigabe des Inhabers («1 موافق») angewendet und veröffentlicht
(gleicher Code wie TEST). Abnahme ohne neue Datei: vorhandener Name → 409, fremdes Ticket → 403, falscher Typ → 400,
anon gesperrt. Hinweis: In Produktion ist `companies.id` bigint; der Werkstattschlüssel ist die Text-ID aus
`company_memberships` (z. B. `de`), daher prüft `archive_intake_ticket` die Werkstatt statt eines Fremdschlüssels.

