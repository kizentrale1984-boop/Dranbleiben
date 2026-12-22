# Dranbleiben

Eine kleine Web-App, um Verzicht (zum Beispiel Kaffee) und Sport (zum Beispiel Liegestütze) festzuhalten. Ohne Werbung, ohne Tracking, ohne Konto.

## Bedienung

- **Verzicht:** Über das Plus anlegen. Die App zählt Tage und Stunden. Die Kurve steigt, solange man durchhält, und fällt beim Rückfall auf 0. Bei einem Rückfall „Rückfall eintragen“ antippen. Jeder Versuch lässt sich unter „Einzelne Versuche“ ändern.
- **Sport:** Über das Plus anlegen und auswählen, was gemessen wird (Anzahl, Dauer, Strecke, Gewicht). Training mit Sätzen oder Stoppuhr eintragen. Diagramme gibt es nach Einheiten, Wochen und Monaten.
- **Daten aus Sober Time:** werden außerhalb der App in eine Sicherungsdatei umgewandelt und über „Wiederherstellen“ → „Hinzufügen“ geladen. Diese Datei gehört nie in dieses Repository.
- **Sicherung:** Schild-Symbol auf der Seite „Heute“. Dort lässt sich sichern und wiederherstellen.

## Daten und Datenschutz

- Alle Einträge liegen nur im Browser des Geräts (IndexedDB). In diesem Repository stehen keine persönlichen Daten.
- Werden die Browserdaten für die Adresse github.io gelöscht, sind die Einträge weg. Dann hilft nur eine Sicherung.
- Sicherungsdateien sind nicht verschlüsselt und gehören nicht in dieses Repository.
- Andere Apps unter derselben github.io-Adresse teilen sich technisch denselben Speicherbereich.
- Keine fremden Dienste, keine Bibliotheken. Die Schrift „Bricolage Grotesque“ liegt lokal bei (Lizenz: `schrift-lizenz.txt`).

## Grenzen

- Einträge aus Versionen vor 1.2 hatten keine Uhrzeit. Für sie wird 12 Uhr angenommen, für den Tag der Umstellung 0 Uhr.
- „Reduzieren“ (zum Beispiel höchstens eine Tasse am Tag) gibt es noch nicht.
- Sie ersetzt keine ärztliche Hilfe bei Abhängigkeit.

## Stand

Version 1.2 vom 22. Dezember 2026: Verlaufskurve statt Balken, Tage und Stunden beim Verzicht, Uhrzeit bei Rückfall und Neustart, Punktlinie mit Bestleistung beim Sport. Das Diagramm „Rückfälle pro Monat“ ist entfallen.

Version 1.1 vom 22. Dezember 2026: Import mit „Hinzufügen“ statt nur „Ersetzen“, Diagramm „Rückfälle pro Monat“ und nur die letzten 10 Versuche bei vielen Einträgen.

Version 1.0 vom 21. Dezember 2026: erste Fassung.

Bei jeder neuen Version die Nummer in `app.js` (VERSION) und in `sw.js` (CACHE) erhöhen.
