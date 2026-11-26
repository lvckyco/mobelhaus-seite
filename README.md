# FIRMA Verkaufsberater

Verkauf, Lager, Verkaufsliste, Bestellliste (Excel), Rechnung und Auswertung für den Möbel-Showroom.
Ein PC läuft als Server, alle iPads/Tablets im selben WLAN öffnen die Seite im Browser und sehen Änderungen sofort.
Oberfläche auf Deutsch und Türkisch, keine externen Pakete (nur Node.js ≥ 22.5 mit eingebautem SQLite).

Beim ersten Start werden Demo-Produkte angelegt. Firmenname, Logo und Rechnungsdaten unter **Optionen** eintragen.
Die Standard-Stofffarben für neue Produkte stehen in `public/index.html` (`FABRICS`).

> Der Ordner `data/` (Datenbank, Sicherungen, Kundendaten) ist per `.gitignore` vom Repository ausgeschlossen.

## Starten

1. Einmalig **Node.js** installieren (LTS): https://nodejs.org – oder in PowerShell:
   `winget install OpenJS.NodeJS.LTS`
2. Doppelklick auf **start.bat** (oder `node server.js`).
3. Im Fenster stehen die Adressen, z. B.
   - auf dem PC: `http://localhost:3000`
   - auf dem iPad: `http://192.168.x.x:3000`

Beim ersten Start fragt Windows evtl. nach der Firewall – **„Privates Netzwerk“ zulassen**,
sonst kommen die iPads nicht an den Server.

## Zugangsdaten beim ersten Start

| Zugang  | Passwort / PIN |
|---------|----------------|
| Admin   | `admin`        |
| Lager   | `lager`        |
| Anna    | `1111`         |
| Markus  | `2222`         |

**Bitte sofort als Admin unter „Benutzer“ ändern.**

## Was das Backend macht

- Speichert **alles in einer SQLite-Datenbank**: `data/moebel.sqlite` – Produkte, Fotos, Lager je Farbe/Größe,
  Kunden, Verkäufe, Zahlungen, Verlauf, Benutzer und Einstellungen. SQLite ist in Node.js eingebaut,
  es muss kein Datenbankserver installiert werden. Aufbau der Tabellen: siehe `store.js`.
- Sichert die Datenbank **automatisch einmal täglich** (die letzten 30 Sicherungen bleiben).
- Prüft Passwörter/PINs auf dem Server (verschlüsselt mit scrypt) und vergibt Rechte je Rolle:
  - **Verkauf**: verkaufen, Verkaufsliste, Zahlungen, Status, Notizen, **Verkauf ändern**
  - **Lager**: Produkte und Bestände
  - **Admin**: alles, zusätzlich Storno, Benutzer, Optionen, Auswertung
- Bucht Lagerware beim Verkauf auf dem Server ab (keine Doppelbuchung, wenn zwei iPads gleichzeitig verkaufen),
  bei Storno oder Änderung wird der Bestand automatisch korrigiert.
- Schickt Änderungen live an alle offenen Geräte.

## Verkauf ändern

In **Verkäufe** einen Verkauf aufklappen → **„Verkauf ändern“**. Der Verkauf wird in den Warenkorb geladen
(ein gerade offener Warenkorb wird zur Seite gelegt und danach wiederhergestellt). Dort lassen sich
Produkte hinzufügen/entfernen, Mengen, Rabatte, Lieferung, Anzahlung und Kunde ändern.
**„Änderungen speichern“** aktualisiert den Verkauf, passt den Lagerstand an und schreibt einen Eintrag
in den Verlauf (wer, wann, was). Zahlungen und Status bleiben erhalten.

## Datensicherung

Als Admin unter **Optionen → Datensicherung**:

- sieht man, wann die letzte Sicherung war und welche Sicherungen vorhanden sind,
- **„Jetzt sichern“** legt sofort eine Sicherung an (z. B. vor größeren Änderungen),
- **„Herunterladen“** speichert eine aktuelle Kopie der Datenbank auf dem Gerät,
- **Backup-Ordner**: Standard ist `data/backups/`. Besser einen Ordner wählen, der automatisch **außer Haus**
  landet – z. B. in OneDrive/Google Drive (`C:\Users\<Name>\OneDrive\Möbel-Backup`) oder auf einem NAS.
  Ist der Ordner einmal nicht erreichbar, wird ersatzweise lokal gesichert und unter Optionen eine Warnung angezeigt.

Eine Sicherung ist eine vollständige Datenbank-Datei (`moebel-JJJJ-MM-TT.sqlite`) und wird während des Betriebs
erstellt – der Server muss dafür nicht gestoppt werden.

### Sicherung zurückspielen

1. Server beenden (Fenster von `start.bat` schließen bzw. Strg+C).
2. Im Ordner `data` die Dateien `moebel.sqlite`, `moebel.sqlite-wal` und `moebel.sqlite-shm` wegschieben
   (z. B. in einen Ordner `data/alt`).
3. Die gewünschte Sicherung nach `data/` kopieren und in **`moebel.sqlite`** umbenennen.
4. Server wieder starten. Alle Geräte sehen jetzt den Stand der Sicherung.

### Umziehen auf einen anderen PC

Den ganzen Projektordner kopieren (inkl. `data`), dort Node.js installieren und `start.bat` starten.
