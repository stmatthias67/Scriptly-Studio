# Scriptly Studio

Deutschsprachiges, lokal speicherndes Papier- und Handschriftatelier im Browser. Man zeichnet die eigene Handschrift, lässt Texte (auch KI-Antworten im **Scriptly Format**) automatisch in dieser Handschrift auf liniertes, kariertes, punktiertes oder eigenes Papier setzen und exportiert das Ergebnis als natives **GoodNotes-Notizbuch** (Tinte bleibt radierbar), PNG oder JPEG.

- **Technik:** React 19, TypeScript 5.9, Vite 7, wouter (Routing), IndexedDB über `idb`, opentype.js (interne Browser-Schriften), JSZip und jsPDF (GoodNotes-Archiv und Papieranlage).
- **Kein Server nötig:** keine Anmeldung, keine Konten, keine Cloud. Alle Daten bleiben im Browser.
- **Abo:** reine Demo mit simuliertem Test-Checkout, es wird nichts abgebucht.
- Die mitgelieferte Express/tRPC/Drizzle-Infrastruktur (`server/`, `drizzle/`, `shared/`) wird von der App **nicht** verwendet; sie ist nur eine Grundlage für spätere Serverfunktionen.

> **Neue Sitzung?** Erst diese Datei lesen, dann bei Bedarf [`docs/architektur.md`](docs/architektur.md) (Module und Datenfluss im Detail) und [`TODO.md`](TODO.md) (offene Punkte). Eine Übersicht aller Dokumente steht [unten](#dokumentation).

## Schnellstart

Voraussetzungen: Node.js 22 oder neuer, pnpm 10.18.0 (`corepack enable` genügt).

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm dev:static
```

Das Studio läuft dann auf <http://localhost:3000> (anderer Port: `PORT=4000 pnpm dev:static`).

## Befehle

| Befehl | Zweck |
| --- | --- |
| `pnpm dev:static` | Entwicklungsserver der App (Vite, Port 3000 bzw. `PORT`) – **der normale Weg** |
| `pnpm build:static` | Statischer Produktionsbuild nach `dist/public` |
| `pnpm exec vite preview --host 0.0.0.0 --port 3000 --strictPort` | Gebauten Stand lokal ansehen |
| `pnpm check` | TypeScript-Prüfung (`tsc --noEmit`) |
| `pnpm test` | Modul- und Infrastrukturtests mit Vitest (12 Dateien, 94 Tests) |
| `pnpm format` | Prettier über das ganze Projekt |
| `pnpm dev` / `pnpm build` / `pnpm start` | Nur für die ungenutzte Express-Infrastruktur (siehe [Server](#server-infrastruktur-ungenutzt)) |
| `pnpm db:push` / `pnpm db:migrate` | Drizzle-Migrationen für diese Infrastruktur (MySQL, `DATABASE_URL`) |

Browser-Abläufe (Playwright) stehen unter [Tests](#tests).

## Projektstruktur

```
client/
  index.html              Einstiegsseite (Titel, Meta, lädt /api/platform/config.js)
  public/                 favicon.svg (Markenzeichen), papers/ (3 Standardblätter), _redirects
  src/
    main.tsx, App.tsx     Einstieg, Seitenleiste, Kopfzeile, alle Routen
    index.css             Design-Tokens (Farben, Schriften, Abstände), globales Layout
    studio/               ★ Die gesamte Anwendung (siehe Tabelle unten)
      sf/                 Scriptly Format: Parser, Reparatur, LaTeX, Layout, Prompt
      locales/            Alle deutschen Oberflächentexte
    pages/NotFound.tsx    404-Seite
    components/, contexts/, hooks/, lib/, _core/, const.ts
                          Reste der Projektvorlage (shadcn/Radix-Bausteine, tRPC-Client,
                          Auth-Hook) – von der App nicht verwendet
docs/                     Fachdokumentation (Architektur, Scriptly Format, Archiv)
tests/                    Playwright-Browserabläufe (*.mjs) und gemeinsame Testdaten
server/, shared/, drizzle/  Ungenutzte Express/tRPC/MySQL-Infrastruktur
patches/                  pnpm-Patch für wouter
artifacts/                Testergebnisse und erzeugte Dateien (nicht versioniert)
dist/                     Build-Ausgabe (nicht versioniert)
```

### Module in `client/src/studio/`

| Bereich | Dateien | Aufgabe |
| --- | --- | --- |
| Datenmodell | `types.ts` | Alle Typen (Dokument, Seite, Element, Schrift, Papier, Einstellungen), Standardblätter `builtInSheets` mit eingemessenem Schreibraster |
| Zustand & Speicher | `store.tsx`, `storage.ts` | React-Kontext `useStudio()`, Autosave (450 ms), Wiederholversuche, IndexedDB, Warnung bei zweitem Tab |
| Sicherung | `backup.ts`, `backup-reminder.ts` | Versionierte JSON-Sicherung mit zod-Validierung; Erinnerung nach 14 Tagen |
| Seiten | `Dashboard.tsx` (Übersicht + Hilfe), `Documents.tsx`, `DocumentComposer.tsx` (Generator „Neues Dokument“), `Editor.tsx`, `FontStudio.tsx` (Schriftenliste + Zeichenfläche), `PaperStudio.tsx` (Papier-Studio + Vorlagen), `Settings.tsx`, `Subscription.tsx` | Je eine Route bzw. ein Arbeitsbereich |
| Dokumentaufbau | `document-builder.ts` | Baut aus `document.source` (Inhalt + Einstellungen) die Seiten, höchstens 2000 |
| Textsatz | `sf/layout.ts`, `text-render.ts` | Setzt Text/Mathe/Tabellen/Diagramme auf die Schreiblinien und erzeugt eine Anzeigeliste |
| Zeichen | `glyph-resolver.ts`, `MissingGlyphsDialog.tsx` | Wie jedes Zeichen geschrieben wird (gezeichnet, zusammengesetzt, Stiftzeichnung, Ersatzschrift); Dialog für fehlende Zeichen |
| Rendering | `render.ts`, `PaperPreview.tsx` | Ein Canvas-Renderer für Vorschau und Export; auflösungsgerechte Vorschau |
| Export | `ExportDialog.tsx`, `goodnotes-export.ts`, `goodnotes-format.ts`, `goodnotes-shell.ts` | GoodNotes (ein Notizbuch), PNG, JPEG; Seitenauswahl, dpi |
| Schrift | `font-engine.ts`, `stroke-tools.ts`, `HandwritingSample.tsx` | Glyphenbreiten und Striche je Zeichen, interne Browser-Schriften, Radierer/Punktverdichtung, Schriftproben aus Strichen (`HandwritingSample`, `InkLetter`) |
| Papier | `sheet-detect.ts`, `PaperControls.tsx` | Linienerkennung in hochgeladenen Blättern, Blattauswahl |
| Scriptly Format | `sf/*.ts`, `SfAssist.tsx` | Parser, Reparatur von KI-Ausgaben, LaTeX, Funktionsterme, KI-Prompt; Statusanzeige im Inhaltsfeld |
| Abo-Demo | `plan.ts`, `Subscription.tsx` | Tarife, Grenzen (`planLimits`), Test-Checkout |
| Gemeinsames | `components.tsx` | `Modal`, `Brand` (Wortmarke), `EmptyState`, `Field` |

Tests liegen jeweils neben dem Modul (`*.test.ts`). Details zu Datenfluss und Datenmodell: [`docs/architektur.md`](docs/architektur.md).

### Routen

| Pfad | Ansicht |
| --- | --- |
| `/` | Übersicht (zuletzt bearbeitet, Handschriften, Lieblingspapiere, Sicherungserinnerung) |
| `/schriften` | Liste der Handschriften |
| `/schrift-erstellen`, `/schriften/:id` | Zeichenfläche einer Handschrift |
| `/dokumente` | Dokumentliste (suchen, sortieren, favorisieren, umbenennen, duplizieren, löschen) |
| `/dokumente/neu` | Generator „Neues Dokument“ |
| `/dokumente/:id` | Editor |
| `/papierstudio`, `/papierstudio/:id` | Papier-Studio (Blatt hochladen und einmessen) |
| `/vorlagen` | Übersicht aller Blätter |
| `/abo` | Abo-Demo mit Test-Checkout |
| `/einstellungen` | Darstellung, Standardwerte, Sicherung/Wiederherstellung, Speicher |

Alle Routen lassen sich direkt aufrufen und neu laden (`vercel.json` und `client/public/_redirects` leiten auf `index.html`).

## Bedienung und Verhalten

### Handschrift erstellen („Schriften“)

- 121 Zeichen in sieben Gruppen (`locales/fonts.ts`, `fontCharacterGroups`): Groß- und Kleinbuchstaben, Zahlen, Satzzeichen, Deutsch (ä ö ü Ä Ö Ü ß), Symbole (@ & + = / € § #) und Mathe (× ÷ · − ± < > ≤ ≥ ≠ ≈ % ° ² ³ √ π ∞ Δ Σ, griechische Buchstaben, Klammern, |). Fehlen Zeichen für ein Dokument, erscheint zusätzlich die Gruppe „Fehlende Zeichen“. Alle gezeichneten Zeichen außerhalb dieser Gruppen (z. B. für ein Dokument ergänzte ✓ oder →) stehen unter „Weitere Zeichen“ und lassen sich dort jederzeit wieder öffnen und ändern; dort kann man auch selbst ein beliebiges Zeichen hinzufügen. Der Fortschritt („x / y fertig“) zählt diese Zeichen mit.
- Eingabe mit Maus, Finger oder Stift (Pointer-Ereignisse, Stiftdruck verändert die Strichbreite). Werkzeuge: Stift, Radierer (schneidet Striche wie ein echter Radierer), Hilfslinien (Ober-, Mittel-, Grund-, Unterlinie, zwei „Breite“-Linien), Rückgängig/Wiederholen, Ansichtsgröße 50–160 %.
- „Dicke“ in GoodNotes-Werten: 0,10–1,50 mm in 0,05er-Schritten, Standard 0,35. Umgerechnet bei der Bezugsgröße 28 px (1 Geviert = 7,41 mm, füllt eine 6-mm-Lineatur); bei anderen Schriftgrößen wächst der Stift mit.
- Striche und Schriftname werden automatisch gespeichert. Varianten je Zeichen: 1 (Free) bzw. bis zu 3 (Pro/Lifetime); in Dokumenten wechseln sich die gezeichneten Varianten ab.
- Schriften haben keine eigenen Metrik-Einstellungen: Jedes Zeichen wird eng auf seine Tinte zugeschnitten (0,04 Geviert Rand je Seite); gespeicherte Altwerte werden ignoriert.
- Einen OTF-Download gibt es nicht (entfernt). Die Schriftprobe zeigt die Zeichen direkt aus ihren Strichen.

### Dokument erstellen („Neues Dokument“)

Im Generator werden Name, Inhalt, Handschrift, Farbe, Größe, Ausrichtung und Blatt gewählt. „KI-Prompt kopieren“ legt die Anleitung für das Scriptly Format in die Zwischenablage; die Antwort einer KI wird einfach ins Inhaltsfeld eingefügt. Scriptly erkennt das Format automatisch, repariert typische KI-Abweichungen und zeigt Hinweise mit Zeilennummer direkt unter dem Feld. Vor dem Erstellen prüft es, welche Zeichen in der Handschrift fehlen (siehe [Fehlende Zeichen](#fehlende-zeichen)).

Der Text wird mit der Grundlinie jeder Zeile genau auf eine Schreiblinie gesetzt. Höhere Zeilen (große Schrift, Überschriften, Brüche, Tabellen, Koordinatensysteme) belegen ganze weitere Linien, die Linienstruktur bleibt. Umbrochen wird an Wortgrenzen. Seiten entstehen an Zeilengrenzen, jede Seite speichert genau ihren Teil als SF-Text – kein Zeichen geht verloren oder wird doppelt. Mehr als 2000 Seiten werden abgelehnt statt gekürzt; das Seitenlimit des Tarifs wird gemeldet, ohne Inhalt zu verwerfen.

### Editor

- Die Vorschau malt die Handschrift genau wie der GoodNotes-Export aus den gezeichneten Strichen, nicht über eine Schriftdatei. (Früher zeigte Safari auf dem iPad bei Buchstaben mit zurücklaufendem Strich wie n, m, r Kästchen.)
- Der Text liegt fest auf dem Papier: kein Verschieben, Skalieren, Drehen oder Positionieren einzelner Elemente.
- Einstellbar für das ganze Dokument: Inhalt, Schrift, Farbe, Größe, Ausrichtung (links/mittig/rechts) und Papier (gilt für alle Seiten). Nach einer kurzen Tipp-Pause wird das Dokument automatisch neu aufgebaut, „Text übernehmen“ tut es sofort.
- Fett, Kursiv, Überschriften, Listen, Kästen, Tabellen usw. kommen aus dem Scriptly Format. „Seite hinzufügen“ hängt einen Seitenumbruch an den Inhalt an. Alles ist rückgängig zu machen.
- „Alle Seiten“ / „Seite bearbeiten“ schaltet zwischen Seitenübersicht und Einzelseite.
- Zoom 50–400 % direkt auf dem Blatt: mit zwei Fingern auseinander-/zusammenziehen (Touch, iPad), Trackpad-Geste (auch Safari auf dem Mac), Strg/Cmd + Mausrad; der Punkt zwischen den Fingern bzw. unter dem Zeiger bleibt stehen, zwei Finger verschieben die Ansicht. Zusätzlich Knöpfe über dem Blatt und Strg/Cmd + `+`, `−`, `0`. Die Vorschau wird in der tatsächlich sichtbaren Auflösung gezeichnet (CSS-Breite × Geräte-Pixelverhältnis, Viertelschritte, höchstens 16 Mio. Pixel je Seite).
- Ältere Dokumente ohne gespeicherten Inhalt werden unverändert angezeigt; beim ersten Bearbeiten wird ihr Text als Inhalt übernommen. Bilder und Formen bleiben auf ihrer Seite, sind aber nicht mehr verschiebbar.

### Papier-Studio und Vorlagen

- Drei Standardblätter (liniert, punktiert, kariert) unter `client/public/papers/`; ihr Schreibraster ist in `types.ts` (`builtInSheets`) eingemessen.
- Eigene Blätter: PNG, JPEG oder WebP bis 8 MB. Linienabstand und erste Linie werden automatisch erkannt (`sheet-detect.ts`) und lassen sich an einem Vorschautext feinjustieren. Gespeichert wird ein Blatt erst, wenn sein Raster eingestellt oder bestätigt wurde.

### Fehlende Zeichen

Vor dem Erstellen und vor dem Export ermittelt Scriptly aus dem tatsächlichen Layout, welche Zeichen nicht gezeichnet sind, und zeigt sie gruppiert danach, wie sie vorerst geschrieben würden:

1. **zusammengesetzt** aus eigenen Zeichen (Umlaute/Akzente als Grundbuchstabe + Zeichen, ², ₂, ½, ß als ss, … als ..., ©/®/™/$/‰ aus eigenen Buchstaben),
2. **mit dem Stift nachgezeichnet** (+ − × ÷ · = ≠ ≈ < > ≤ ≥ ± ° ∞ √ π Δ Σ Π, Pfeile, Klammern, Satzzeichen u. a.),
3. **Ersatzschrift** (Caveat bzw. Systemschrift).

„Zeichen jetzt ergänzen“ öffnet die Handschrift mit der Gruppe „Fehlende Zeichen“; „Zurück zum Dokument“ führt zurück (der Generator-Entwurf bleibt erhalten, ein Dokument wird mit den neuen Zeichen neu aufgebaut). „Trotzdem erstellen/exportieren“ nutzt die Ersatzdarstellung.

### Scriptly Format (SF 1.1)

Eigene Textsprache für KI-Ausgaben: Formatierungen, Überschriften, Listen, Aufgaben, Mathematik (Brüche, Wurzeln, Potenzen, Summen …), Tabellen, Zahlenstrahlen, Koordinatensysteme mit Graphen. Markierungen beginnen immer mit `[[SF:`, z. B. `[[SF:BOLD]]fett[[/SF:BOLD]]` oder `[[SF:FRAC:3/4]]`. Vollständige Referenz: [`docs/scriptly-format.md`](docs/scriptly-format.md). Der KI-Prompt steht in `client/src/studio/sf/prompt.ts`.

## Export

GoodNotes, PNG und JPEG verwenden denselben Canvas-Renderer wie die Vorschau. Wählbar: 96, 150 oder 300 dpi (300 nur Pro/Lifetime), alle Seiten, die aktuelle Seite oder eine Auswahl wie „1, 3–5“. Sicherheitslimit: 16 Mio. Pixel und 8192 px Kantenlänge je Seite. **Einen PDF-Export gibt es nicht.**

- **GoodNotes (`.goodnotes`):** **eine** Datei mit allen gewählten Seiten in Reihenfolge. Alles in der eigenen Handschrift Geschriebene und alles von Scriptly mit dem Stift Gezeichnete (zusammengesetzte Zeichen, Rechenzeichen, Bruchstriche, Wurzeln, Tabellenlinien, Achsen, Graphen) ist echte GoodNotes-Tinte – radierbar, mit dem Lasso auswählbar, umfärbbar. Nur Zeichen in der Ersatzschrift und Textmarker-Hinterlegungen liegen auf dem Papier der Seite. Seiten, die nicht A4 hochkant sind, werden auf A4 eingepasst. Auf iPad/iPhone öffnet sich das Teilen-Menü, sonst ein Download.
- **PNG/JPEG** (nur Pro/Lifetime): jede Seite wird einzeln gerendert, kodiert und heruntergeladen (`Name-seite-01.png` …), mit kurzer Pause dazwischen; es liegt immer nur eine Seite in voller Auflösung im Speicher. Fehler nennen die Seitenzahl und wie viele Seiten bereits gespeichert wurden.

**Technik des GoodNotes-Formats:** GoodNotes veröffentlicht keine Spezifikation. `goodnotes-format.ts` ist eine Portierung von [Inkly](https://github.com/Benspiel/Inkly) (MIT, Lizenz in `docs/third-party/inkly-LICENSE.txt`). Ein echtes, leeres Notizbuch (`goodnotes-shell.ts`) dient als Hülle, alle IDs werden neu vergeben, Striche werden als Protobuf-Datensätze mit LZ4-gerahmten Punktdaten unter `notes/<ID>` abgelegt, das Papier jeder Seite wird als interne PDF-Anlage (jsPDF) eingebettet. Für mehrere Seiten werden die Seiten-Datensätze der Hülle je Seite mit eigenen IDs und gleich langen, aufsteigenden Sortierschlüsseln kopiert. Diese Mehrseiten-Struktur ist strukturell getestet, aber **noch nicht in einer echten GoodNotes-App geprüft**.

## Abo (Demo)

| Tarif | Preis (Test) | Grenzen |
| --- | --- | --- |
| Free | – | 1 Handschrift, 1 Variante je Zeichen, 1 eigenes Blatt, 3 Seiten je Dokument, GoodNotes bis 150 dpi, kein PNG/JPEG |
| Pro | 4,99 € monatlich / 39,99 € jährlich | unbegrenzt, 3 Varianten, 300 dpi, PNG/JPEG |
| Lifetime | 89 € einmalig | wie Pro, dauerhaft |

Test-Checkout mit Google Play (Test), Kreditkarte (Test, feste Testkarte) und PayPal (Test); danach Erfolgsseite mit Belegnummer `TEST-…`. Es werden keine Zahlungsdaten abgefragt. Als „bald verfügbar“ markierte Funktionen existieren nicht. Grenzen und Tarife stehen in `plan.ts`.

**Wichtig:** Der Tarif liegt nur in localStorage und lässt sich lokal verändern. Für echte Zahlungen muss die Freischaltung durch eine serverseitig geprüfte Kaufbestätigung ersetzt werden.

## Speicherung, Sicherung, Datenschutz

- **IndexedDB** (`storage.ts`): der gesamte Arbeitsbereich (Dokumente, Seiten, Elemente, Schriften, Vorlagen) unter einem Schlüssel – ein Schreibvorgang ersetzt ihn ganz oder gar nicht.
- **localStorage**: Einstellungen, Demo-Tarif, Zeitpunkt der letzten Sicherung, Ansichtsgröße und „Dicke“ der Zeichenfläche.
- Autosave nach 450 ms Pause; Statusanzeige „Speichert …“ / „Alle Änderungen gespeichert“ / „Speichern fehlgeschlagen“. Beim Verlassen mit ungespeicherten Änderungen fragt der Browser nach, beim Wechsel in den Hintergrund wird sofort gespeichert.
- Fehler: eine verständliche Meldung (Speicher voll / nicht erreichbar / allgemein), automatische Wiederholung nach 2, 5, 15 und 30 s, manuell per Klick auf die Statusanzeige. Abgebrochene Datenbankverbindungen werden neu aufgebaut, unvollständige Arbeitsbereiche beim Laden ergänzt; ein unlesbarer Inhalt führt zur Fehleransicht statt zu einem leeren Atelier. Speichert ein zweiter Tab, warnt der erste mit „Neu laden“ (BroadcastChannel).
- **Sicherungen** (Einstellungen → „Sicherung herunterladen/wiederherstellen“, `backup.ts`): versionierte JSON-Dateien mit Dokumenten, Schriften und Vorlagen (ohne Einstellungen), höchstens 30 MB. Vor dem Download wird die Wiederherstellbarkeit geprüft; eine Wiederherstellung prüft die Datei vollständig und ersetzt die lokalen Daten erst nach Bestätigung. Ungültige Dateien ändern nichts.
- Daten hängen an Browser und Website-Ursprung. Browserdaten löschen, privater Modus oder ein anderes Gerät machen sie unzugänglich – daher regelmäßig sichern (die Übersicht erinnert nach 14 Tagen).

## Tests

### Modultests (Vitest)

```bash
pnpm test
```

12 Testdateien, 94 Tests: Scriptly-Format-Parser, -Layout und -Robustheit (inkl. echter ChatGPT-Antwort als Fixture in `sf/fixtures/`), Seitenaufbau, GoodNotes-Struktur, Speicherung, Schrift-Engine, Radierer, Linienerkennung, Renderer sowie zwei Servertests. Konfiguration: `vitest.config.ts` (Umgebung `node`, IndexedDB über `fake-indexeddb`).

### Browser-Abläufe (Playwright)

Voraussetzungen: Playwright 1.64.1 mit Chromium (`pnpm exec playwright install chromium` oder vorhandenes Chromium über `PLAYWRIGHT_CHROMIUM_PATH`), `python3` mit Pillow (Bildprüfung). Ohne UTF-8-Locale verwirft Chromium Download-Namen mit Umlauten – dann `LANG=C.UTF-8` setzen. Anderer Server: `SCRIPTLY_URL`. Ergebnisse landen in `artifacts/` (nicht versioniert).

Erst `pnpm dev:static` starten, dann:

| Ablauf | Prüft |
| --- | --- |
| `node tests/core-workflow.mjs` | Schrift zeichnen, speichern, wieder öffnen (kein OTF-Knopf), Dokument über den Generator, Inhalt/Größe ändern, Undo/Redo, automatische Mehrseitigkeit, Seite hinzufügen, Papierwechsel, Seitenlimit, Wiederöffnen, GoodNotes (eine Datei, alle Seiten), Test-Kauf mit allen drei Zahlungsarten, PNG/JPEG-Pixelmaße, Sicherung, Dunkelmodus, mobile Navigation. Schreibt `artifacts/workspace-backup.json`. |
| `node tests/edge-workflow.mjs` | Benötigt die Sicherung aus `core-workflow`. Ungültige/fremde/manipulierte Sicherungen, abgebrochene und bestätigte Wiederherstellung, GoodNotes-Tinte, voller Speicher mit Wiederholung, Exportfehler, zweiter Tab |
| `node tests/document-workflow.mjs` | Scriptly Format, fehlende Zeichen, Bearbeitung über den Inhalt, Schriftgröße auf Linien, Zoom/Vorschauqualität, GoodNotes mit allen Seiten in einer Datei |
| `node tests/preview-workflow.mjs` | Vorschau malt die Handschrift aus Strichen (auch zurücklaufende Striche in n/m/r), Kasten mit Abstand, Zwei-Finger-Pinch-Zoom, Gruppe „Weitere Zeichen“, kein OTF-Knopf. Bilder in `artifacts/vorschau/` |
| `SCRIPTLY_FONT_BACKUP=/pfad/Sicherung.json node tests/real-font-workflow.mjs` | Scriptly Format mit einer echten, eigenen Handschrift aus einer Sicherung (ohne Variable wird der Test übersprungen; die Datei gehört nicht ins Repository) |
| `node tests/production-check.mjs` | Nach `pnpm build:static`: startet selbst `vite preview` auf Port 5173 und prüft den gebauten Stand |

## Deployment

- **Vercel:** `vercel.json` baut mit `pnpm build:static`, liefert `dist/public` aus und leitet alle App-Routen auf `index.html` um.
- **Andere statische Hosts:** `dist/public` hochladen; `client/public/_redirects` enthält die SPA-Weiterleitung (z. B. Netlify).
- `Dockerfile` baut die **Express**-Variante (`pnpm build`, `node dist/index.js`) und ist für die statische App nicht nötig.

## Server-Infrastruktur (ungenutzt)

`server/_core/` enthält einen Express-Server mit tRPC (`/api/trpc`), OAuth-Sitzungen, `/api/health` und `/api/platform/config.js`; `drizzle/` ein MySQL-Schema mit Benutzertabelle. Umgebungsvariablen (`server/_core/env.ts`): `SCRIPTLY_PROJECT_ID`, `SCRIPTLY_JWT_SECRET`, `DATABASE_URL`, `SCRIPTLY_OAUTH_API_URL`, `OWNER_OPEN_ID`, `SCRIPTLY_API_URL`, `SCRIPTLY_API_KEY`. Die App ruft keinen dieser Endpunkte auf; `/api/platform/config.js` liefert im Vite-Server und im statischen Build ein Plugin aus `vite.config.ts`. Laut `pnpm audit` haben Server-Abhängigkeiten bekannte Schwachstellen – vor einer Aktivierung aktualisieren oder entfernen.

## Anpassung

- **Texte:** alle deutschen Oberflächentexte in `client/src/studio/locales/` (`app.ts`, `editor.ts`, `fonts.ts`, `paper.ts`, `settings.ts`); Seitentitel in `client/index.html`.
- **Marke:** Wortmarke in `studio/components.tsx` (`Brand`), Markenzeichen `client/public/favicon.svg`, Projektlogo in `app.config.ts`.
- **Gestaltung:** Design-Tokens (Akzent `#315c4c`, Manrope/Lora) in `client/src/index.css`, bereichsspezifisches CSS neben den Komponenten (`Editor.css`, `FontStudio.css` …).
- **Tarife:** `studio/plan.ts`.

## Dokumentation

| Datei | Inhalt | Stand |
| --- | --- | --- |
| `README.md` | Einstieg, Bedienung, Befehle, Struktur | aktuell |
| [`docs/architektur.md`](docs/architektur.md) | Datenfluss, Datenmodell, Module im Detail, Konventionen | aktuell |
| [`docs/scriptly-format.md`](docs/scriptly-format.md) | Referenz des Scriptly Formats 1.1 | aktuell |
| [`TODO.md`](TODO.md) | Umgesetzt, bewusst nicht vorhanden, offene Punkte | aktuell |
| [`ASSET_SOURCES.md`](ASSET_SOURCES.md) | Schriften, Bibliotheken, Fremdcode und Lizenzen | aktuell |
| [`CLAUDE.md`](CLAUDE.md) | Kurzanleitung für KI-Assistenz-Sitzungen | aktuell |
| [`ABSCHLUSSBERICHT.md`](ABSCHLUSSBERICHT.md) | Änderungsprotokoll der Arbeitsrunden 1–5 | historisch |
| [`TESTBERICHT_README.md`](TESTBERICHT_README.md) | QA-Bericht vom 21.11.2026 (vor Runde 1) | historisch |
| [`docs/dokument-werkzeugleiste.md`](docs/dokument-werkzeugleiste.md) | Beschreibung der entfernten Editor-Werkzeugleiste | Archiv |
| [`plan.md`](plan.md) | Ursprünglicher Plan und Gestaltungsrichtung | historisch |
