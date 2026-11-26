# FIRMA Verkaufsberater

**Verkaufs-, Lager- und Bestellsystem für den Möbel-Showroom – läuft im Browser auf jedem iPad, Tablet oder PC im Geschäft.**

Ein PC im Geschäft ist der Server, alle anderen Geräte im selben WLAN öffnen einfach die Adresse im Browser.
Jede Änderung (Verkauf, Zahlung, Lagerstand …) erscheint sofort auf allen Geräten.

- 🛋️ Produkte mit Farben, Größen, Extras und Lagerstand je Farbe × Größe
- 🧾 Verkauf mit Warenkorb, Rabatt, Anzahlung, Lieferung und druckfertiger Rechnung
- 📋 Verkaufsliste mit Zahlungen, Status, Kundendaten, Verlauf und Archiv
- 📦 Bestellliste für den Lieferanten – automatisch bei jedem Verkauf, als Excel-Download
- 📊 Auswertung: Umsatz, offene Beträge, Rohertrag, Verkäufer
- 🌍 Oberfläche auf **Deutsch** und **Türkisch** (umschaltbar je Gerät)
- 💾 SQLite-Datenbank mit täglicher automatischer Sicherung
- 🔒 Rollen mit Passwort/PIN: Verkauf, Lager, Admin
- ⚡ **Keine externen Pakete** – nur Node.js, kein `npm install`, kein Datenbankserver

---

## Inhalt

- [Schnellstart](#schnellstart)
- [Zugang & Rollen](#zugang--rollen)
- [Funktionen im Überblick](#funktionen-im-überblick)
- [Einrichten](#einrichten)
- [Datenbank & Sicherung](#datenbank--sicherung)
- [Projektaufbau](#projektaufbau)
- [Technik & API](#technik--api)
- [Sicherheitshinweise](#sicherheitshinweise)
- [Häufige Fragen](#häufige-fragen)

---

## Schnellstart

### Voraussetzung

**Node.js 22.5 oder neuer** (wegen des eingebauten SQLite). Download der LTS-Version: <https://nodejs.org>
oder unter Windows in PowerShell:

```bash
winget install OpenJS.NodeJS.LTS
```

### Starten

**Windows:** Doppelklick auf `start.bat`.

**Alle Systeme:**

```bash
node server.js
```

Im Fenster stehen danach die Adressen:

| Gerät | Adresse |
|-------|---------|
| Server-PC | `http://localhost:3000` |
| iPad / Tablet im WLAN | `http://192.168.x.x:3000` (wird beim Start angezeigt) |

> **Windows-Firewall:** Beim ersten Start fragt Windows nach dem Netzwerkzugriff – **„Private Netzwerke“ zulassen**,
> sonst erreichen die Tablets den Server nicht.

**Tipp fürs iPad:** Seite in Safari öffnen → Teilen → **„Zum Home-Bildschirm“**. Dann startet der Verkaufsberater wie eine App.

Beim allerersten Start wird die Datenbank angelegt und mit Demo-Produkten gefüllt.

---

## Zugang & Rollen

Zugangsdaten beim ersten Start:

| Zugang | Passwort / PIN | Rolle |
|--------|----------------|-------|
| Admin  | `admin` | Admin |
| Lager  | `lager` | Lager |
| Anna   | `1111`  | Verkauf |
| Markus | `2222`  | Verkauf |

> ⚠️ **Sofort nach dem ersten Start als Admin unter „Benutzer“ ändern** – Verkäufer anlegen, umbenennen oder löschen
> und eigene PINs/Passwörter vergeben.

| Rolle | Darf |
|-------|------|
| **Verkauf** | Verkaufen, Verkaufsliste, Zahlungen erfassen, Status setzen, Notizen, Kundendaten, Verkauf ändern, Archiv |
| **Lager** | Produkte anlegen und bearbeiten, Lagerstand pflegen |
| **Admin** | Alles – zusätzlich Storno, Auswertung, Bestellliste, Benutzer, Optionen, Einkaufspreise, Datensicherung |

Einkaufspreise und Rohertrag werden **nur dem Admin** übertragen – Verkauf und Lager bekommen diese Daten gar nicht erst vom Server.

---

## Funktionen im Überblick

### Verkauf

- Produkte nach Kategorie oder per Suche finden
- Im Konfigurator Farbe, Größe/Ausführung und Extras wählen – Preis und Lagerstand je Größe werden direkt angezeigt
  (Lagermatrix Farben × Größen)
- Warenkorb mit Mengen, Rabatt (€ oder %), Lieferung & Montage, Anzahlung und Zahlungsart
- Lagerware wird beim Verkauf **auf dem Server** abgebucht – zwei Tablets können nicht dasselbe Stück doppelt verkaufen

### Verkaufsliste

- Sortieren nach **„Geld ausständig zuerst“**, Status, Betrag oder Datum; Filter nach Status und Archiv
- **Zahlung erfassen** – mit Häkchen „Ist eine Anzahlung“; negative Beträge = Rückerstattung
- **Status** (Bestellt, Lieferbereit, Geliefert, Abgeholt, Reklamation) und Notizen; jede Änderung landet im **Verlauf** (wer, wann, was)
- **Kundendaten** nachtragen: Vorname, Nachname, Adresse, PLZ, Ort, Land, Telefon, E-Mail
- **Verkauf ändern:** Verkauf wird in den Warenkorb geladen, Produkte/Mengen/Rabatte anpassen, speichern –
  Lagerstand wird automatisch korrigiert, Zahlungen und Status bleiben erhalten
- **Storno** (Admin): Ware geht zurück ins Lager, die Zeilen verschwinden aus der Bestellliste
- **Archiv:** Gelieferte und vollständig bezahlte Verkäufe können archiviert werden (einzeln oder alle auf einmal)
  – sie zählen in der Auswertung weiterhin mit

### Rechnung / Beleg

- Druckfertige A4-Rechnung mit Logo, Firmendaten, Kundendaten, Positionen, Rabatt, Anzahlung, Zahlungen und offenem Betrag
- Positionen werden automatisch beschrieben, z. B. *„Bett Modell Maße 160x200 · Farbe Sand“*
- Bankverbindung, Zahlungsziel und Text unten (Eigentumsvorbehalt) unter **Optionen** einstellbar
- Drucken oder als PDF speichern direkt aus dem Browser

### Bestellliste (Excel)

- Bei **jedem Verkauf** wird automatisch eine Zeile je Position geschrieben – bei Änderung aktualisiert, bei Storno entfernt
- Spalten: Firma · Satıcı · Ürün · Model · Renk · Kategori · Adet · Şehir · Ülke · Müşteri İsmi · Sp Tarih · Açıklama · Ürün Kodu
- Ansicht im Programm und **Excel-Download** (`.xlsx`) jederzeit – Möbel und Matratzen auf **getrennten Blättern**

### Lager & Produkte

- Jedes Produkt aufklappbar mit **Matrix Farben × Größen** – Stückzahlen direkt eintragen
- Grundpreis direkt im Lager ändern
- **Produkt anlegen:** Größen per Häkchen auswählen (80×200 … 200×220, eigene Maße möglich), Preis und Artikelnummer je Größe;
  neue Produkte bekommen automatisch die Standard-Stofffarben
- Weitere Eigenschaften (z. B. Härtegrad), Extras mit Aufpreis, Lieferzeit, Foto, Artikelnummer, Einkaufspreis (Admin)

### Auswertung (Admin)

Umsatz pro Monat und Jahr (inkl. MwSt.-Anteil), Anzahl Verkäufe, bezahlte und offene Beträge, Rabatte, Rohertrag,
Umsatz je Verkäufer und Top-Produkte – filterbar nach Jahr, Monat und Verkäufer, mit „Details anzeigen“ für jeden Verkauf.

---

## Einrichten

### Optionen (als Admin)

| Bereich | Einstellung |
|---------|-------------|
| Allgemein | Firmenname, Anzeige von Lagerstand und Lieferzeiten, Standard-Lieferzeiten |
| Bestellliste | Firmenname in der Excel-Liste (leer = Firmenname) |
| Rechnung | Logo, Firmenanschrift, Telefonnummern, E-Mail, Web, IBAN/BIC, Zahlungsziel, Text unten |
| Datensicherung | Backup-Ordner, „Jetzt sichern“, Datenbank herunterladen |

### Standard-Stofffarben

Die Farben, die neue Produkte automatisch bekommen, stehen in `public/index.html` in der Liste `FABRICS`
(Name + Farbcode). Dort an die eigene Stoffkollektion anpassen.

### Port & Netzwerk

| Umgebungsvariable | Standard | Bedeutung |
|-------------------|----------|-----------|
| `PORT` | `3000` | Port des Servers |
| `HOST` | `0.0.0.0` | Netzwerk-Schnittstelle (`127.0.0.1` = nur dieser PC) |

```bash
PORT=8080 node server.js
```

Unter Windows (PowerShell): `$env:PORT=8080; node server.js`

---

## Datenbank & Sicherung

Alles liegt in **einer Datei**: `data/moebel.sqlite` – Produkte, Fotos, Lager, Kunden, Verkäufe, Zahlungen,
Verlauf, Bestellliste, Benutzer und Einstellungen. Aufbau der Tabellen: siehe `store.js`.

- **Automatisch einmal täglich** wird gesichert, die letzten **30 Sicherungen** bleiben erhalten
- Sicherungen entstehen im laufenden Betrieb – der Server muss nicht gestoppt werden
- Standard-Ordner: `data/backups/` – besser einen Ordner wählen, der **außer Haus** landet
  (OneDrive, Google Drive, NAS). Ist er nicht erreichbar, wird lokal gesichert und unter Optionen gewarnt.

### Sicherung zurückspielen

1. Server beenden (Fenster von `start.bat` schließen bzw. `Strg + C`).
2. Aus `data/` die Dateien `moebel.sqlite`, `moebel.sqlite-wal` und `moebel.sqlite-shm` wegschieben (z. B. nach `data/alt/`).
3. Gewünschte Sicherung nach `data/` kopieren und in **`moebel.sqlite`** umbenennen.
4. Server starten – alle Geräte sehen den Stand der Sicherung.

### Auf einen anderen PC umziehen

Den Projektordner **inklusive `data/`** kopieren, Node.js installieren, `start.bat` starten.

---

## Projektaufbau

```
├── server.js          HTTP-Server, API, Rechte, Live-Updates, Bestellliste, Sicherung
├── store.js           SQLite-Datenbank: Tabellen, Migrationen, Lesen/Schreiben, Backup
├── xlsx.js            Kleiner Excel-Schreiber (.xlsx ohne externe Pakete)
├── public/
│   └── index.html     Komplette Oberfläche (HTML, CSS, JavaScript, Deutsch/Türkisch)
├── start.bat          Start unter Windows
├── package.json
└── data/              ← wird beim ersten Start angelegt (nicht im Repository)
    ├── moebel.sqlite
    └── backups/
```

---

## Technik & API

- **Backend:** Node.js (`http`, `crypto`, `node:sqlite`) – keine Abhängigkeiten
- **Frontend:** eine einzige HTML-Datei mit Vanilla JavaScript
- **Live-Updates:** Server-Sent Events (`/api/stream`)
- **Anmeldung:** signierte Tokens (HMAC), Passwörter/PINs mit **scrypt** gehasht
- **Datenbank:** SQLite im WAL-Modus, jede Änderung in einer Transaktion; der Server hält zusätzlich eine Kopie im Speicher

<details>
<summary><b>API-Endpunkte</b></summary>

| Methode | Pfad | Rolle | Zweck |
|---------|------|-------|-------|
| GET | `/api/public` | – | Firmenname, Verkäuferliste (für die Anmeldung) |
| POST | `/api/login` | – | Anmelden, liefert Token |
| GET | `/api/me` · `/api/state` | alle | Eigene Rolle · kompletter Datenstand |
| GET | `/api/stream` | alle | Live-Updates (SSE) |
| GET / POST | `/api/products` | Lager, Admin | Produkte lesen / anlegen |
| PUT / DELETE | `/api/products/:id` | Lager, Admin | Produkt ändern / löschen |
| PUT | `/api/products/:id/stock` · `/price` | Lager, Admin | Lagerstand · Grundpreis |
| GET / POST | `/api/sales` | Verkauf, Admin | Verkäufe lesen / anlegen |
| PUT | `/api/sales/:id` | Verkauf, Admin | Verkauf ändern |
| DELETE | `/api/sales/:id` | Admin | Storno |
| PUT | `/api/sales/:id/contact` | Verkauf, Admin | Kundendaten |
| POST | `/api/sales/:id/archive` | Verkauf, Admin | Archivieren / zurückholen |
| GET / POST | `/api/events` | Verkauf, Admin | Zahlungen, Status, Notizen |
| PUT | `/api/settings` | Admin | Optionen |
| GET | `/api/orders` · `/api/orders.xlsx` | Admin | Bestellliste · Excel |
| GET / POST | `/api/backup` | Admin | Sicherungen anzeigen / jetzt sichern |
| GET | `/api/backup/download` | Admin | Datenbank herunterladen |
| POST / PUT / DELETE | `/api/sellers` | Admin | Verkäufer verwalten |
| PUT | `/api/passwords` | Admin | Passwörter Admin/Lager |

Anfragen mit Anmeldung senden den Header `Authorization: Bearer <token>`.

</details>

---

## Sicherheitshinweise

- Gedacht für den Betrieb **im eigenen Geschäfts-WLAN**. Der Server spricht nur HTTP –
  **nicht direkt ins Internet stellen** (keine Portfreigabe im Router).
  Für Zugriff von außen ein VPN (z. B. Tailscale/WireGuard) oder einen Reverse-Proxy mit HTTPS verwenden.
- Standard-Passwörter und -PINs sofort ändern.
- Der Ordner `data/` enthält Kundendaten – er ist per `.gitignore` vom Repository ausgeschlossen und darf nicht
  veröffentlicht werden. Sicherungen ebenso vertraulich behandeln.

---

## Häufige Fragen

**Das iPad findet den Server nicht.**
PC und iPad müssen im selben WLAN sein. Windows-Firewall für Node.js im privaten Netzwerk erlauben.
Die richtige Adresse steht im Server-Fenster.

**Seite zeigt „offline“.**
Der Server läuft nicht oder der PC ist im Standby. `start.bat` neu starten; die Seite verbindet sich selbst wieder.

**Ich habe das Admin-Passwort vergessen.**
Es gibt keine „Passwort vergessen“-Funktion. Ausweg: eine Sicherung von **vor** der Passwortänderung einspielen
(siehe oben) – dabei gehen spätere Daten verloren. Deshalb: Admin-Passwort sicher notieren.

**Wie viele Daten schafft das?**
Zehntausende Verkäufe und tausende Produkte sind für SQLite problemlos. Fotos werden verkleinert gespeichert.

**Muss ich `npm install` ausführen?**
Nein. Es gibt keine Abhängigkeiten – Node.js reicht.
