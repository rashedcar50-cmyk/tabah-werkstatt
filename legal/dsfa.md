## Datenschutz-Folgenabschätzung gemäß Art. 35 DSGVO

**Verarbeitungstätigkeit:** KI-Assistenz Maxi in der Werkstattsoftware

Version: [bitte ergänzen]  
Datum: [bitte ergänzen]  
Verantwortlicher: [bitte ergänzen]  
Auftragsverarbeiter: Autoteile und Autoservice Tabah UG (haftungsbeschränkt)  
Datenschutzbeauftragter: [bitte ergänzen]  
Durchgeführt durch: [bitte ergänzen]

### 1. Beschreibung der Verarbeitung

Zwecke der Nutzung:

[bitte ergänzen]

Eingesetzte Funktionen:

- ☐ Textassistenz
- ☐ Sprachdiktat
- ☐ Live-Gespräche
- ☐ Dokumentenerkennung
- ☐ Gesprächsverlauf
- ☐ Sitzungsübergreifendes Gedächtnis
- ☐ Internetsuche
- ☐ Bedienung der Werkstattsoftware
- ☐ Ersatzteilbestellungen

Anzahl der Beschäftigten: [bitte ergänzen]

Anzahl der Benutzer: [bitte ergänzen]

Geschätzte Anzahl betroffener Kunden pro Monat: [bitte ergänzen]

Verarbeitete Dokumente und Datenkategorien:

[bitte ergänzen]

Eingesetzte Dienstleister und Verarbeitungsländer:

[bitte ergänzen]

### 2. Datenflüsse

**Textverarbeitung**

Endgerät → Serverfunktion → OpenAI → Serverfunktion → Endgerät.

**Live-Sprachverarbeitung**

Endgerät → OpenAI-Echtzeitverbindung → Endgerät.

Serverseitige Sitzungsvorbereitung und Nutzungsabrechnung erfolgen über die eingesetzten Backend-Dienste.

**Dokumentenerkennung**

Endgerät → freigegebener OCR-Dienst → Verarbeitungsergebnis → Überprüfung → gegebenenfalls Übernahme in die Werkstattsoftware.

**Gesprächsverlauf**

Endgerät → Supabase → berechtigter Benutzer → gegebenenfalls erneute Übermittlung ausgewählter Inhalte an OpenAI.

Weitere Datenflüsse:

[bitte ergänzen]

### 3. Rechtsgrundlagen und Erforderlichkeit

| Zweck | Rechtsgrundlage | Erforderlichkeit | Weniger eingriffsintensive Alternative |
|---|---|---|---|
| Kundenverwaltung | [bitte ergänzen] | [bitte ergänzen] | Manuelle Eingabe |
| KI-Textassistenz | [bitte ergänzen] | [bitte ergänzen] | Anonymisierte Anfrage |
| Sprachnutzung | [bitte ergänzen] | [bitte ergänzen] | Texteingabe |
| Dokumentenerkennung | [bitte ergänzen] | [bitte ergänzen] | Manuelle Erfassung |
| Gesprächsverlauf | [bitte ergänzen] | [bitte ergänzen] | Sitzung ohne dauerhaften Verlauf |
| Gedächtnis | [bitte ergänzen] | [bitte ergänzen] | Kontext der aktuellen Sitzung |
| Administrativer Zugriff | [bitte ergänzen] | [bitte ergänzen] | Aggregierte Verbrauchsdaten |

Dokumentierte Interessenabwägungen:

[bitte ergänzen]

### 4. Prüfung der DSFA-Kriterien

- ☐ Einsatz innovativer Technologien.
- ☐ KI-gestützte Interaktion mit betroffenen Personen.
- ☐ Verarbeitung von Beschäftigtendaten.
- ☐ Verarbeitung von Sprachdaten.
- ☐ Möglichkeit der unbeabsichtigten Erfassung Dritter.
- ☐ Zusammenführung unterschiedlicher Datenquellen.
- ☐ Umfangreiche Verarbeitung personenbezogener Daten.
- ☐ Möglichkeiten einer systematischen Überwachung.
- ☐ Verarbeitung besonderer Datenkategorien.
- ☐ Automatisierte Entscheidungen mit erheblichen Folgen.

Einschlägige Muss-Liste und Begründung:

[bitte ergänzen]

### 5. Risikobewertung

Bewertungsskala für Eintrittswahrscheinlichkeit und Schadensschwere:

1 = gering  
2 = mittel  
3 = hoch  
4 = sehr hoch

Risikowert = Eintrittswahrscheinlichkeit × Schadensschwere.

Die Bewertungsskala ist eine interne Arbeitshilfe. Die abschließende rechtliche Bewertung erfolgt unter Berücksichtigung der tatsächlichen Auswirkungen auf die betroffenen Personen.

| Risiko | Schutzmaßnahme | Ausgangsrisiko | Restrisiko |
|---|---|---|---|
| Erfassung fremder Gespräche | Sprechtaste, Headset, Mikrofonabschaltung | [bitte ergänzen] | [bitte ergänzen] |
| Offenlegung von Kundendaten | Datenminimierung und Maskierung | [bitte ergänzen] | [bitte ergänzen] |
| Unzulässige Beschäftigtenkontrolle | Beschränkung administrativer Einsicht | [bitte ergänzen] | [bitte ergänzen] |
| Unberechtigte Einsicht anderer Werkstätten | Mandantentrennung und Berechtigungsprüfung | [bitte ergänzen] | [bitte ergänzen] |
| Fehlerhafte Dokumentenerkennung | Sichtprüfung vor Übernahme | [bitte ergänzen] | [bitte ergänzen] |
| Fehlerhafte technische Empfehlungen | Fachliche Überprüfung | [bitte ergänzen] | [bitte ergänzen] |
| Unbeabsichtigte Änderung oder Bestellung | Verbindliche Bestätigung | [bitte ergänzen] | [bitte ergänzen] |
| Überlange Speicherung | Automatisierte Löschung und Kontrolle | [bitte ergänzen] | [bitte ergänzen] |
| Unzulässige Drittlandübermittlung | Vertragsprüfung, SCC, TIA und geeignete Maßnahmen | [bitte ergänzen] | [bitte ergänzen] |
| Wiederverwendung alter Gesprächsdaten | Abschaltbare Speicherfunktion | [bitte ergänzen] | [bitte ergänzen] |
| Verlust von Daten oder Verfügbarkeit | Sicherungs- und Wiederherstellungskonzept | [bitte ergänzen] | [bitte ergänzen] |
| Verarbeitung sensibler Inhalte | Einschränkung zulässiger Eingaben und Löschverfahren | [bitte ergänzen] | [bitte ergänzen] |

### 6. Technische und organisatorische Maßnahmen

Verweis auf aktuelle TOM:

[bitte ergänzen]

Ergebnisse der Wirksamkeitsprüfung:

[bitte ergänzen]

Noch offene Maßnahmen:

| Maßnahme | Verantwortlich | Frist | Erledigt |
|---|---|---|---|
| [bitte ergänzen] | [bitte ergänzen] | [bitte ergänzen] | ☐ |
| [bitte ergänzen] | [bitte ergänzen] | [bitte ergänzen] | ☐ |
| [bitte ergänzen] | [bitte ergänzen] | [bitte ergänzen] | ☐ |

### 7. Beteiligung und Stellungnahmen

Stellungnahme des Datenschutzbeauftragten:

[bitte ergänzen]

Beteiligung des Betriebsrats:

[bitte ergänzen]

Standpunkte betroffener Personen oder ihrer Vertreter gemäß Art. 35 Abs. 9 DSGVO beziehungsweise Begründung, weshalb diese nicht eingeholt wurden:

[bitte ergänzen]

### 8. Ergebnis und Freigabe

- ☐ Die Verarbeitung ist nach Umsetzung der dokumentierten Maßnahmen vertretbar.
- ☐ Die Verarbeitung darf erst nach Erledigung weiterer Maßnahmen beginnen.
- ☐ Es verbleibt ein hohes Risiko. Eine vorherige Konsultation gemäß Art. 36 DSGVO ist erforderlich.
- ☐ Die Verarbeitung wird nicht freigegeben.

Begründung:

[bitte ergänzen]

Nächste Überprüfung:

[bitte ergänzen]

Eine erneute Bewertung erfolgt insbesondere bei Änderungen der KI-Modelle, Verarbeitungsländer, Speicherfristen, Zugriffsberechtigungen, Sprachfunktionen oder Verarbeitungszwecke, soweit sich hierdurch das Risiko verändert.

Verantwortliche Person: _____________________

Datum und Unterschrift: _____________________

---



|---|---|
