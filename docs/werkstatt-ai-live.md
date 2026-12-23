# Maxi mit echtem Modell: Einschalten

Ausgeschaltet, bis alle Schritte erledigt sind. Fehlt ein Schritt, antwortet der Server mit 503 und es entstehen keine Kosten.

1. Migrationen 0026 bis 0033 auf Produktion anwenden (nur neue Objekte, keine Änderung an Werkstattdaten).
2. Funktion `werkstatt-ai` veröffentlichen, `verify_jwt = true`.
3. Secrets, eingetragen vom Inhaber: `WAI_MODE=live`, `WAI_MODEL=gpt-6.1-terra`, `WAI_PROJECT_REF`, `WAI_ORIGIN`,
   `WAI_FINGERPRINT_KEY`, `WAI_RPC_KEY`. Als Modellschlüssel dient `WAI_OPENAI_KEY`, sonst das vorhandene
   `OPENAI_API_KEY` der Belegerkennung.
4. Zeilen für `signer`, `capacity` (120/8/320), `entitlement` und `budget`. Nur die Werkstatt des Inhabers.
   `cap` steht in Millionstel US-Dollar und gilt je Kalendermonat. Eine Probe über den Monatswechsel braucht für den
   neuen Monat nur den Rest des Betrags, sonst verdoppelt sich die Grenze.
5. Eine Frage auf Deutsch, eine auf Arabisch, eine Folgefrage, eine Meldung. Danach die Kosten mit OpenAI vergleichen.

Sofort aus: `delete from werkstatt_ai_private.capacity`.

- Je Nachricht genau ein Aufruf an OpenAI, `store: false`, ohne Werkstattdaten. Einziges Werkzeug ist die Websuche
  (seit 23.12.2026): höchstens drei Suchen, 10 $ je 1000 Suchen plus gelesener Text, schnelle Stufe zum doppelten
  Tokenpreis. Reserviert werden 0,15 $ (Migration 0032), gebucht wird der wirkliche Verbrauch.
- `WAI_WEB=off` schaltet die Suche ab, `WAI_TIER=default` die schnelle Stufe. Ohne beide Werte sind sie an.
- Vor dem Aufruf wird der Höchstbetrag reserviert, danach der wirkliche Verbrauch gebucht. Eingabe zählt mit Faktor
  1,25 (Preis für Zwischenspeicher). Geht eine Antwort verloren, bleibt der volle Betrag gebucht.
- Der Tarifname enthält noch «mock», weil die Datenbankfunktion ihn fest prüft. Die Beträge sind Listenpreise vom 22.12.2026.
- Nicht enthalten: Spracheingabe, Bilder, Live-Gespräch. Vor Kunden: Prüfung durch einen unabhängigen Entwickler.
