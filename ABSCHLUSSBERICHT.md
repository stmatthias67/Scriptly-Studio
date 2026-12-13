# Scriptly Studio – Abschlussberichte

> **Änderungsprotokoll, neueste Runde zuerst.** Jede Runde beschreibt den Stand zu ihrem Zeitpunkt; spätere Runden können frühere Aussagen überholen (z. B. „eine `.goodnotes`-Datei pro Seite“ in Runde 1–2, seit Runde 3 eine Datei für alle Seiten; Testzahlen 44 → 74 → 92 → 94). Den aktuellen Funktionsstand beschreiben [`README.md`](README.md) und [`TODO.md`](TODO.md).

| Runde | Datum | Thema | Wichtigste Dateien |
| --- | --- | --- | --- |
| 6 | 13.12.2026 | Vorschau aus Strichen (Safari-Kästchen), Kasten-Abstand, Pinch-Zoom, „Weitere Zeichen“, OTF-Download entfernt | `text-render.ts`, `font-engine.ts`, `sf/layout.ts`, `Editor.tsx`, `FontStudio.tsx` |
| 5 | 01.12.2026 | Echte ChatGPT-Antwort wird erkannt, Formelabstände | `sf/normalize.ts`, `sf/parser.ts`, `sf/layout.ts`, `sf/fixtures/` |
| 4 | 01.12.2026 | Scriptly Format robust gegen echte KI-Antworten (SF 1.1), LaTeX | `sf/normalize.ts`, `sf/latex.ts`, `sf/prompt.ts`, `tests/real-font-workflow.mjs` |
| 3 | 30.11.2026 | Scriptly Format, GoodNotes in einer Datei, fester Text, Zoom, „Dicke“ | `sf/*`, `document-builder.ts`, `Editor.tsx`, `goodnotes-*.ts` |
| 2 | 30.11.2026 | Mehrseitiger Text, Sonderzeichen im GoodNotes-Export | `render.ts`, `goodnotes-export.ts` |
| 1 | 29.11.2026 | Qualitätsrunde nach dem Testbericht: Speicherung, Sicherung, Export | `store.tsx`, `storage.ts`, `backup.ts`, `ExportDialog.tsx` |

## Runde 6 (13.12.2026): Vorschau, Zoom und Zeichenverwaltung

Rückmeldung vom iPad (Safari): Die Vorschau sah „kaputt“ aus, in GoodNotes dagegen gut.

- **Kästchen in n, m, r (Ursache):** Die Vorschau malte die Handschrift mit `fillText` über die erzeugte OTF-Schrift, der GoodNotes-Export dagegen aus den Strichen. Läuft ein Strich auf derselben Linie zurück (typisch für n, m, r), füllt Safari die überlappenden Umrisse der Schrift fehlerhaft. **Lösung:** Vorschau, PNG/JPEG und Schriftprobe malen die Handschrift jetzt aus den Strichen (`glyphInkStrokes`, gleiche Breite wie die GoodNotes-Tinte) und vermessen sie aus den Strichen (`glyphAdvanceEm`) – unabhängig davon, ob eine Schriftdatei geladen ist.
- **Kasten überlappt die nächste Zeile:** `gapLines` hält zwischen Zeilen innerhalb und außerhalb eines Kastens oder einer Tabelle jetzt vollen Abstand.
- **Zoomen direkt auf dem Blatt:** Zwei-Finger-Pinch (Touch-Ereignisse, `touch-action: pan-x pan-y`) und die Safari-Trackpad-Geste (`gesture*`); die Stelle zwischen den Fingern bleibt stehen, zwei Finger verschieben.
- **Ergänzte Zeichen nicht mehr auffindbar („123 von 121“):** Neue Gruppe „Weitere Zeichen“ mit allen gezeichneten Zeichen außerhalb der 121 Standardzeichen, Feld zum Hinzufügen eigener Zeichen; der Fortschritt zählt sie mit.
- **OTF-Download entfernt** (beide Knöpfe in der Schrift-Ansicht samt Texten).
- **Tests:** `pnpm check`, `pnpm test` (94), Browser `core-workflow` (prüft jetzt, dass kein OTF-Knopf existiert), `edge-workflow`, `document-workflow` und neu `preview-workflow`. Nicht möglich: echtes Safari/iPad (kein WebKit in der Testumgebung).

## Runde 5 (01.12.2026): Echte ChatGPT-Antwort des Nutzers

Die vom Nutzer kopierte ChatGPT-Antwort wurde überhaupt nicht als Scriptly Format erkannt; die ganze Syntax wäre sichtbar auf dem Blatt gelandet.

- **Ursache 1 – asymmetrische Maskierung:** ChatGPT maskiert die Klammern als `\[\[SF:H1\]]` (öffnend beide, schließend nur eine). Die Reparatur erwartete `\[\[ … \]\]`. Jetzt wird jede Mischform erkannt; `\[[` bleibt die bewusste SF-Maskierung für ein wörtliches „[[“.
- **Ursache 2 – Antwortzeilen in Listen:** `[[SF:SPACE lines=2/]]` zwischen `[[SF:ITEM]]`-Einträgen wurde verworfen. Blöcke zwischen Listenpunkten gehören jetzt zum vorherigen Punkt.
- **Layout:** Zeilen mit Hochzahlen, Brüchen oder Wurzeln stießen an die Zeile darüber, weil sie dieselbe Unterlängen-Toleranz wie Fließtext bekamen. Höhere Zeilen halten jetzt vollen Abstand. Überschriften und „Aufgabe N“ bleiben mit ihrem Inhalt auf derselben Seite.
- **Test:** Die Antwort liegt als `client/src/studio/sf/fixtures/chatgpt-arbeitsblatt.txt` bei; der Regressionstest prüft alle 16 Überschriften, 36 Brüche, 13 Wurzeln, 14 Potenzen, 19 Formeln, 2 Koordinatensysteme, Tabelle und 20 Antwortbereiche sowie, dass kein Markup sichtbar bleibt. Mit der echten Handschrift entsteht daraus ein 9-seitiges Dokument ohne fehlende Zeichen.

## Runde 4 (01.12.2026): Scriptly Format zuverlässig aus echten KI-Antworten, mit echter Handschrift

### Ursache
Die Verarbeitungskette funktionierte nur mit exakt idealer Syntax. Echte KI-Antworten weichen typischerweise ab, und genau dort scheiterte die Erkennung:
1. Der Prompt verbot Codeblöcke. Chat-Apps zeigen die Antwort dann als gerendertes Markdown; beim Kopieren gehen Backslashes, Zeilenstruktur sowie `*`/`_` verloren oder es entstehen Leerzeilen nach jeder Zeile.
2. Der Tokenizer erkannte nur exakt `[[SF:`/`[[/SF:`: Kleinschreibung, Leerzeichen, `[[SF:/BOLD]]`, Markdown-maskierte Klammern und Backticks führten dazu, dass die Syntax sichtbar im Dokument stand.
3. Typografische Anführungszeichen (`”1”`, `‘2’`) in Werten wurden nicht verstanden; Punkte gingen verloren.
4. LaTeX-Mathematik (`$\frac{3}{4}$`) und `x^2` in Formeln blieben normaler Text.
5. Bereiche/Punkte wie `[-5; 5]`, `-4 bis 6`, `0,5`, `(2|-1)` wurden nicht gelesen; Text in einem Koordinatensystem ging verloren, ein nicht geschlossenes Koordinatensystem verlor seine Punkte.
Die Live-Version (Vercel-Deployment von `d0e7838`) enthielt den SF-Code; das Problem lag nicht im Deployment.

### Änderungen
`sf/normalize.ts` (neu, Reparatur von KI-Ausgaben), `sf/latex.ts` (neu, LaTeX/`^`/`_` → Mathe-Knoten), `sf/parser.ts` (Integration, Aliase, Bereiche, Punkte, Gerade `LINE`, rohe LIT-Texte, Koordinatensystem-Text), `sf/prompt.ts` (SF 1.1: Codeblock, Gültigkeit für die ganze Unterhaltung, Verbotsliste, Prüfliste), `sf/ast.ts`/`sf/serialize.ts` (Version 1.1, `extend`, Hinweisstufe „info“), `sf/layout.ts` (Gerade bis zum Rand, lesbarere Achsenbeschriftung, eigenes Σ/Π/∫ der Handschrift, größere Hoch-/Tiefstellung), `glyph-resolver.ts`/`text-render.ts` (↑ ↓ ` als Stiftzeichen; ©, ®, ™, $ und ‰ aus eigenen Buchstaben), `SfAssist.tsx` (automatische Korrekturen werden angezeigt), Tests `sf/robustness.test.ts`, `tests/real-font-workflow.mjs`, `docs/scriptly-format.md`.

### Handschrift
Die bereitgestellte Datei ist eine Scriptly-Sicherung (JSON, Version 1) mit der Handschrift „Meine Handschrift“ (123 gezeichnete Zeichen, je eine Variante, Stiftbreite 10,8 Einheiten ≈ 0,2 mm). Daraus erzeugt Scriptly eine OpenType-CFF-Datei (`OTTO`, 124 cmap-Einträge inkl. Leerzeichen), geprüft mit fontTools. Fehlend aus dem Sonderzeichen-Test: `” ‚ ‘ ’ ' ‰ _ ^ ~ ` $ © ® ™ ✓ → ← ↑ ↓ *`. Die Originaldatei wurde nicht verändert und nicht ins Repository übernommen.

### Tests
`pnpm check`, `pnpm test` (92 Tests), `pnpm build:static`, Browser: `document-workflow`, `core-workflow`, `edge-workflow`, `production-check`, `real-font-workflow` (mit `SCRIPTLY_FONT_BACKUP`). Nicht möglich: Antworten echter KI-Systeme abrufen (AI Gateway lehnte die Verbindung ab), Import in GoodNotes.

## Runde 3 (30.11.2026): Scriptly Format, GoodNotes in einer Datei, fester Text, Zoom

Ausgangsstand `e72d004`. Abo-Demo, Papier-Studio, Sicherungen und Speicherung sind unverändert (nur das Sicherungsschema kennt die neuen Felder).

### 1. Gefundene Probleme und Ursachen

| Problem | Ursache |
| --- | --- |
| Mehrseitige Dokumente ergaben mehrere `.goodnotes`-Dateien | `buildGoodnotesFiles()` erzeugte pro Seite ein Notizbuch, weil `buildGoodnotesNotebook()` die einseitige Hülle unverändert befüllte und keine weiteren Seiten anlegen konnte. |
| Fehlende Zeichen unschön | Fehlende Zeichen wurden immer in der Ersatzschrift (Caveat/Systemsymbole) gemalt, ohne Vorabhinweis, und im GoodNotes-Export als Pixel auf das Papier gelegt. |
| Nachträgliche Bearbeitung zu frei | Der Editor bot pro Textblock Verschieben, Skalieren, Position, Zeilen-/Wort-/Zeichenabstand, Breite, Neigung, Fett/Kursiv, Fixierung. |
| Kleinere Schrift verlässt die Linien | Zeilenhöhe wurde als Faktor der Schriftgröße gespeichert (`lineHeight = Linienabstand ÷ Größe`); eine spätere Größenänderung änderte den Zeilenabstand mit, und die erste Grundlinie hing an einem gemessenen Versatz der Blockoberkante. |
| Kein Zoom, unscharfe Vorschau | Die Vorschau wurde immer mit festem Faktor 1,25 gerendert und per CSS gestreckt; auf Retina-Bildschirmen und beim Vergrößern entstand Unschärfe, Miniaturen wurden unnötig groß gerendert. |
| „Dicke“ passt nicht zu GoodNotes | Der Regler zeigte rohe Zeicheneinheiten (1–30, Standard 8 = etwa 0,15 mm bei Standardgröße) unter dem Namen „Stiftstärke“. |

### 2. Umsetzung

- **Scriptly Format 1.0** (`sf/ast.ts`, `sf/parser.ts`, `sf/serialize.ts`, `sf/expr.ts`, `sf/symbols.ts`, `sf/prompt.ts`, `docs/scriptly-format.md`): Tokenizer → Elementbaum mit Reparatur → typisierte Knoten; Fehler mit Zeile/Spalte; nur `[[SF:`/`[[/SF:` lösen Markierungen aus; Escapes, LIT, DOC/Version, Aliasnamen, Tiefenlimit; sicherer Funktionsterm-Parser ohne `eval`. „KI-Prompt kopieren“ im Generator und im Editor.
- **Layout auf Schreiblinien** (`sf/layout.ts`): Zeilen, Mathe-Boxen (Brüche, Wurzeln, Potenzen, Indizes, Summen/Produkte/Integrale, Überstriche, Vektoren), Listen, Aufgaben, Kästen, Tabellen, Zahlenstrahlen, Koordinatensysteme mit Graphen, Leerzeilen, Seitenumbrüche; Paginierung an Zeilengrenzen und Rückgewinnung des SF-Texts je Seite.
- **Renderer** (`text-render.ts`, `render.ts`): eine Anzeigeliste für Vorschau, PNG/JPEG und GoodNotes-Tinte; Fett als dickerer Stift, Kursiv als Neigung.
- **Fehlende Zeichen** (`glyph-resolver.ts`, `MissingGlyphsDialog.tsx`, `FontStudio.tsx`): Erkennung aus dem tatsächlichen Layout, Dialog vor Erstellen/Export, Sprung ins Schriftstudio mit Gruppe „Fehlende Zeichen“ und Rückweg; Ersatz durch Zusammensetzen, Stiftzeichnung oder Ersatzschrift.
- **Dokumentmodell** (`types.ts`, `document-builder.ts`, `backup.ts`): `document.source` (Inhalt, Schrift, Farbe, Größe, Ausrichtung, Papier); Seiten werden daraus gebaut; Textblöcke tragen ihr Schreibraster (`lineSpacing`, `firstBaseline`, `lines`).
- **Editor** (`Editor.tsx`, `Editor.css`, `PaperPreview.tsx`): feste Texte, nur noch Dokument-Einstellungen, automatischer Neuaufbau, Zoom 50–400 % (Knöpfe, Strg/Cmd+Mausrad/Trackpad, Tastatur), auflösungsgerechte Vorschau.
- **GoodNotes** (`goodnotes-format.ts`, `goodnotes-export.ts`): ein Notizbuch für alle Seiten; Seiten-Datensätze der Hülle je Seite mit eigenen IDs, gleich lange aufsteigende Sortierschlüssel, korrekte Anlagengröße.
- **Dicke** (`FontStudio.tsx`): Werte wie GoodNotes (0,10–1,50 mm, 0,05er-Schritte, Standard 0,35), umgerechnet bei der Bezugsgröße 28 px; neue Zeichengruppe „Mathe“.

### 3. Tests

- `pnpm check`: ohne Fehler.
- `pnpm test`: 11 Dateien, 74 Tests bestanden (u. a. Parser, Layout, Seitenaufbau, GoodNotes-Struktur mit 1/2/10/25 Seiten, Sortierschlüssel bis 2000 Seiten).
- `pnpm build:static`: erfolgreich (Hinweis auf ein Startbundle über 500 kB wie zuvor).
- Browser (Chromium, Playwright): `tests/document-workflow.mjs`, `tests/core-workflow.mjs`, `tests/edge-workflow.mjs`, `tests/production-check.mjs` bestanden. `tests/text-and-ink-workflow.mjs` wurde entfernt, weil es ausschließlich die entfernte freie Positionierung und die alte Fortsetzungslogik prüfte; `document-workflow.mjs` deckt Mehrseitigkeit, Sonderzeichen und GoodNotes-Tinte neu ab.

### 4. Nicht geprüft / offen

- Import in eine echte GoodNotes-App (iPad/Mac) war hier nicht möglich. Die Mehrseiten-Struktur ist aus der einseitigen Hülle abgeleitet und strukturell geprüft, nicht in GoodNotes selbst.
- Die GoodNotes-Entsprechung der „Dicke“ ist eine begründete Umrechnung, kein Abgleich mit echten GoodNotes-Strichen.
- Ältere Dokumente: Zeilen-/Zeichen-/Wortabstand, Breite, Neigung und Drehung werden nicht mehr angewendet; Bilder/Formen bleiben erhalten, sind aber nicht mehr verschiebbar.
- Seiten können nicht mehr einzeln dupliziert, gelöscht oder umsortiert werden (Seiten entstehen aus dem Inhalt).

## Runde 2 (30.11.2026): Mehrseitiger Text und Sonderzeichen im GoodNotes-Export

Ausgangsstand `0851128`. Das Abo-Demosystem (`Subscription.tsx`, `Subscription.css`, `plan.ts`) ist unverändert. `goodnotes-format.ts` und `goodnotes-shell.ts` (Dateiformat, Notizbuchhülle) sind unverändert; `goodnotes-export.ts` wurde nur in der Zählung für die Rückmeldung angepasst.

### 1. Ursache des Problems beim Textüberlauf

Die Analyse im Browser mit echter Schriftmessung ergab mehrere getrennte Ursachen. Ein Fall von 2000 Wörtern in 22 px wurde dagegen bereits korrekt verteilt.

- **Fortsetzung im Editor landete an fester Position.** `continueText()` setzte den Rest immer auf `y = 90` mit einer Höhe von mindestens „Seitenhöhe − 160“. Auf linierten Blättern saßen die Zeilen damit neben den Linien, und je nach Blockhöhe rutschten die letzten Zeilen unter die Seitenkante.
- **Überlauf an der Seitenkante wurde nicht erkannt.** Die Prüfung verglich nur mit der Blockhöhe. Ragte ein Block über die Seite hinaus, wurden die unteren Zeilen unsichtbar abgeschnitten, ohne dass eine Warnung erschien.
- **Nur eine Folgeseite pro Klick.** Passte der Rest auch dort nicht, musste man wiederholt klicken. Eine automatische Verteilung gab es im Editor nicht.
- **Stiller Textverlust im Generator.** `generatedPages()` brach nach 100 Seiten ab. Bei eigenen Blättern mit weitem Linienabstand (wenige Zeilen pro Seite) und Pro-Tarif ging der restliche Text ohne Meldung verloren.
- **Zeilen neben den Linien bei großer Schrift.** Der Generator setzt die Zeilenhöhe auf „Linienabstand ÷ Schriftgröße“ (bei 36 px auf liniertem Blatt 0,648). Renderer und Überlaufprüfung erzwangen aber mindestens 0,7. Bei 32 und 36 px lagen die Zeilen damit nicht mehr auf den Linien des Blatts.
- **Doppelte Zeilenregel.** Renderer (`layoutText`) und Überlaufprüfung (`splitTextForHeight`) hatten jeweils eine eigene Kopie der Regel, wie viele Zeilen in einen Block passen.

### 2. Verbesserung der mehrseitigen Textverarbeitung

- **Eine gemeinsame Zeilenregel** (`render.ts`). `lineHeightPx()` und `fittingLineCount()` werden vom Renderer, von der Überlaufprüfung und von der Seitenaufteilung gemeinsam genutzt. Damit verwenden Vorschau, Überlaufberechnung, Seitenaufteilung, PNG/JPEG und GoodNotes dieselben Zeilenumbrüche und Positionen. Der Mindest-Zeilenfaktor ist jetzt 0,5 (die Grenze, die Sicherungen akzeptieren), sodass auch 36 px auf den Linien sitzt.
- **`paginateText()`** teilt einen Text in aufeinanderfolgende Seiten mit der Wortumbruchlogik des Renderers.
  - Jede Seite ist ein Ausschnitt des Originaltexts, daher geht nichts verloren und nichts wird verdoppelt.
  - Leerzeilen am Seitenanfang entfallen; leere Seiten entstehen nicht.
  - Jede Seite nimmt mindestens eine Zeile auf, also gibt es keine Endlosschleife, auch nicht bei überlangen Wörtern oder winzigen Kästen.
  - Statt still zu kürzen, wird ab 2000 Seiten abgelehnt.
- **`textHeightOnPage()`**: Eine Zeile zählt nur als sichtbar, solange ihre Grundlinie auf der Seite liegt. Damit greift die Überlaufprüfung auch an der Seitenkante.
- **Generator** (`DocumentComposer.tsx`): nutzt `paginateText()`, das 100-Seiten-Limit ist entfernt. Seitenränder, Papierformat, Schreibraster des Blatts, Schriftgröße, Zeilenhöhe und eigene Handschrift fließen in die Messung ein. Die Handschrift wird vorher geladen.
- **Editor** (`Editor.tsx`):
  - Der Überlaufhinweis bietet „Auf neuer Seite fortsetzen“ (eine Folgeseite mit dem gesamten Rest) und neu „Automatisch auf N Folgeseiten verteilen“.
  - Folgeseiten übernehmen Papier, Schrift, Größe, Farbe, Abstände, x-Position und Breite. Auf Blättern mit Schreibraster beginnt der Text auf der ersten Schreiblinie.
  - Vor dem Ändern wird geprüft, dass der gesamte Text erhalten bleibt. Ein Rückgängig-Schritt stellt den Ausgangszustand wieder her.
  - Würde das Seitenlimit des Tarifs überschritten, bleibt alles unverändert.
  - Bestehende Blöcke werden nie ungefragt verschoben oder verteilt.

### 3. Ursache des Problems mit fehlenden Sonderzeichen

`canExportAsInk()` verlangte, dass **jedes** sichtbare Zeichen eines Textblocks in der Handschrift gezeichnet ist. Fehlte ein einziges Zeichen, schloss der Export den ganzen Block von der Tinte aus, und `renderPage()` zeichnete ihn vollständig in das Seitenpapier. Die Tintenberechnung selbst (`inkStrokesForElement`) konnte schon vorher zeichenweise arbeiten, sie wurde nur nie aufgerufen. Zusätzlich fielen Zeichen, die Caveat nicht enthält (✓, Pfeile), auf die unbestimmte CSS-Familie `cursive` zurück.

### 4. Gemischte Zeichenverarbeitung

- `canExportAsInk()` gilt jetzt, sobald **mindestens ein** Zeichen gezeichnet ist. `fallbackCharacters()` und `hasInkGlyph()` bestimmen die fehlenden Zeichen.
- `renderPage()` erhält die Tinten-Blöcke. Für diese zeichnet es auf das Papier nur die Zeichen ohne Tinte, mit demselben Layoutdurchlauf (`layoutText`) wie die Vorschau. Position, Abstand, Ausrichtung, Neigung, Breite und Rotation stimmen also überein.
- Die gezeichneten Zeichen werden wie bisher als GoodNotes-Tinte geschrieben. Für vollständig gezeichnete Blöcke zeichnet das Papier wie vorher nichts.
- **Ersatzschrift-Kette** (`FALLBACK_FONT_STACK`): zuerst Caveat, die sich in Handschrift einfügt und alle Testzeichen außer ✓ und Pfeilen enthält, dann „Segoe UI Symbol“, „Apple Symbols“, „Noto Sans Symbols 2“, „Noto Sans Symbols“, „DejaVu Sans“, `cursive`. Sie gilt identisch für Vorschau, PNG/JPEG und GoodNotes.
- Nach dem Export nennt ein Hinweis die ersetzten Zeichen. Das Ergebnis bleibt immer eine `.goodnotes`-Datei; es wird nie auf PDF, PNG oder JPEG gewechselt.

### 5. Geänderte Dateien

- `client/src/studio/render.ts`: gemeinsame Zeilenregel, `paginateText`, `textHeightOnPage`, Ersatzschrift-Kette, zeichenweise Papierzeichnung, `canExportAsInk`/`fallbackCharacters`/`hasInkGlyph`, `splitTextForHeight` mit wählbarer Höhe
- `client/src/studio/DocumentComposer.tsx`: Verteilung über `paginateText`, kein 100-Seiten-Abbruch
- `client/src/studio/Editor.tsx`: Überlauf mit Seitenkante, Fortsetzungsgeometrie, automatische Verteilung, Limitprüfung
- `client/src/studio/goodnotes-export.ts`: Zählung ersetzter Zeichen (Aufbau des Notizbuchs unverändert)
- `client/src/studio/ExportDialog.tsx`: Hinweis zu ersetzten Zeichen
- `client/src/studio/locales/editor.ts`: neue und angepasste Texte
- Neu: `client/src/studio/pagination.test.ts`, `tests/text-and-ink-workflow.mjs`, `tests/lib/fixtures.mjs`
- `README.md`, `TODO.md`, `ABSCHLUSSBERICHT.md`

### 6. Neue Tests

**`pagination.test.ts`** (21 Tests, Node mit Schätz-Layout):

- Szenarien 1–10 und 12, je mit Prüfung von Vollständigkeit, Reihenfolge, Dopplungen, leeren Seiten und abgeschnittenen Zeilen
- Kasten kleiner als eine Zeile
- Ablehnung bei zu vielen Seiten
- Tinten-Eignung bei fehlenden Zeichen, auch wenn fast jedes zweite Zeichen fehlt

**`tests/text-and-ink-workflow.mjs`** (Browser, echte Schriftmessung mit eigener Handschrift):

- Alle zwölf Szenarien in 15 Läufen: lineare Seite, Grenzfälle, Schriftgrößen 22/30/36, A5 punktiert, Letter quer kariert, eigenes Blatt mit weiten Linien. Jede erzeugte Seite wird mit dem echten Renderer gezeichnet und muss exakt ihre Zeichen zeigen.
- Generator mit 2000 Wörtern; 36 px auf den Linien
- Editor:
  - Überlauf nach Schriftvergrößerung
  - nichts wird ungefragt verschoben
  - automatische Verteilung, Rückgängig, Einzel-Fortsetzung
  - Überlauf an der Seitenkante
  - Free-Limit lässt den Text unverändert
- GoodNotes mit dem vorgegebenen Sonderzeichentext und mit einem Text, in dem fast jedes zweite Zeichen fehlt:
  - Tinte je Zeichen, Strichzahl in der Datei gleich der berechneten
  - fehlende Zeichen an identischer Position wie in der Vorschau
  - Pixelvergleich gegen ein garantiert fehlendes Zeichen (U+E000), damit kein leeres Kästchen durchgeht
  - echte ZIP-Struktur mit `notes/` und Papier-Anlage, keine PDF

### 7. Ergebnisse

| Prüfung | Ergebnis |
| --- | --- |
| `pnpm check` | Bestanden |
| `pnpm test` | Bestanden, 65/65 in 9 Dateien (vorher 44) |
| `pnpm build:static` | Bestanden (Startbundle 518 kB, Vite-Warnschwelle 500 kB) |
| `tests/core-workflow.mjs` | Bestanden, 16 Prüfschritte, inkl. PNG/JPEG, GoodNotes, Test-Kauf |
| `tests/edge-workflow.mjs` | Bestanden, 9 Prüfschritte |
| `tests/text-and-ink-workflow.mjs` | Bestanden, 9 Prüfschritte |
| `tests/production-check.mjs` | Bestanden |
| GoodNotes-Regression vollständig gezeichneter Text (alter vs. neuer Produktionsbuild) | Bestanden: Strich-Punktdaten bytegleich (SHA-256 `8053d07b…`, identisch auch mit dem Ursprungsstand `bbe5cbe`) |
| Sonderzeichentext | Bestanden: 149 Zeichen als Tinte (298 Striche in der Datei), 27 ersetzte Zeichen, keine Kästchen |
| Text mit fast jedem zweiten Zeichen fehlend | Bestanden: 25 Zeichen Tinte, 22 ersetzt |
| Import in GoodNotes (iPad/Mac) | **Nicht ausgeführt** – in dieser Umgebung nicht verfügbar |

Hinweis zur Testumgebung: Ohne UTF-8-Locale meldet Chromium Download-Namen mit Umlauten als „download“. Das ist ein Effekt der Umgebung, kein App-Fehler. Die Browser-Tests laufen deshalb mit `LANG=C.UTF-8`.

### 8. Verbleibende Einschränkungen

- **Ersatzzeichen im GoodNotes-Export** stehen auf dem Seitenpapier. Sie sind sichtbar und richtig platziert, in GoodNotes aber nicht radierbar oder umfärbbar.
- **Kein Live-Textfluss:** Text wird verteilt, wenn man den Generator nutzt oder im Editor darauf klickt. Ein fortlaufender Textfluss zwischen verketteten Blöcken beim Tippen existiert nicht.
- **Leerzeilen an Seitengrenzen** entfallen am Anfang einer neuen Seite. Wörter, die breiter als die Zeile sind, werden innerhalb des Wortes umbrochen.
- **Ersatzschrift außerhalb von Caveat** kommt vom System. Geprüft wurde nur Chromium unter Linux; auf iPad/Mac/Windows greifen die genannten Systemschriften.
- **Geändertes Layout bestehender Dokumente:**
  - Elemente mit Zeilenfaktor unter 0,7 (Generator bei 32/36 px) werden jetzt mit ihrem gespeicherten Faktor gesetzt, also enger und auf den Linien.
  - Zeichen wie ✓ und Pfeile werden mit der neuen Symbol-Ersatzkette gemessen und können dadurch minimal anders laufen.
- **Kein Import-Test:** Der tatsächliche Import in GoodNotes wurde nicht ausgeführt.

---

## Runde 1 (29.11.2026): Qualitätsrunde

Stand: 29.11.2026, Branch `claude/magical-thompson-dp1dkf`, Ausgangsstand `bbe5cbe`.

Ziel dieser Runde war Zuverlässigkeit, nicht neue Funktionen. Das bestehende Design, die Benutzerführung und alle funktionierenden Funktionen sind erhalten. Es wurden keine neuen Abhängigkeiten installiert; `zod` wurde innerhalb der Hauptversion 4 aktualisiert (Sicherheitshinweis, siehe B).

Vorgehen: Projektstruktur, Dokumentation und alle Studio-Module gelesen; Ausgangsmessung mit `pnpm check`, `pnpm test` (34/34) und `pnpm build:static` (grün); die drei Playwright-Abläufe gegen den Ausgangsstand ausgeführt. Dabei zeigte sich, dass sie bereits vorher scheiterten, weil sie die entfernte Werkzeugleiste und den entfernten PDF-Export bedienten.

### A. Behobene Probleme

| # | Problem (vorher) | Auswirkung | Behebung | Dateien |
| --- | --- | --- | --- | --- |
| 1 | Die Prüfregeln für Sicherungen waren enger als das, was die App selbst erzeugt: höchstens 200 Seiten (Pro hat kein Seitenlimit, der Generator kann mehr erzeugen), Zeilenhöhe höchstens 5 (Generator setzt bei weiten Linien und kleiner Schrift höhere Faktoren), 500 Striche je Zeichen, 20 000 Punkte je Strich, 100 Schriften. | Eine korrekt heruntergeladene Sicherung konnte beim Wiederherstellen vollständig abgelehnt werden. | Grenzen über die App-Grenzen angehoben; jede Sicherung wird vor dem Download geprüft und meldet eine Fundstelle, falls sie nicht wiederherstellbar wäre. | `backup.ts`, `Settings.tsx` |
| 2 | Verschieben und Skalieren per Maus hatte keine Obergrenze. | Werte außerhalb der Sicherungsgrenzen machten Sicherungen unbrauchbar. | Position, Größe und Rotation werden bei jeder Änderung auf die Sicherungsgrenzen begrenzt. | `Editor.tsx` |
| 3 | Bei einem Speicherfehler erschien nach jeder Eingabe eine neue Fehlermeldung, ohne automatischen Wiederholversuch und ohne Unterscheidung der Ursache. | Meldungsflut; Änderungen blieben ungespeichert, bis jemand von Hand neu versuchte. | Eine einzige, dauerhafte Meldung mit Ursache (voll / nicht erreichbar / allgemein) und „Erneut versuchen“; automatische Wiederholung nach 2, 5, 15 und 30 s; Erfolgsmeldung nach Behebung. | `store.tsx`, `storage.ts`, `locales/app.ts`, `App.tsx` |
| 4 | Schloss der Browser die IndexedDB-Verbindung unerwartet, blieb die tote Verbindung zwischengespeichert. | Alle weiteren Speicherungen scheiterten bis zum Neuladen. | Verbindung wird bei `terminated`/`blocking` verworfen und bei Verbindungsfehlern einmal neu aufgebaut. | `storage.ts` |
| 5 | Ein gespeicherter Arbeitsbereich mit fehlenden Teilstrukturen (z. B. ohne `elements`) brachte die Oberfläche zum Absturz. | Startfehler. | Lücken werden beim Laden ergänzt, ohne etwas zu verwerfen; ein unlesbarer Inhalt zeigt die Fehleransicht, statt durch ein leeres Atelier überschrieben zu werden. | `storage.ts` |
| 6 | Bei der Wiederherstellung meldete ein Schreibfehler fälschlich „keine gültige Sicherung“. | Irreführende Meldung. | Ungültige Datei und Schreibfehler werden getrennt gemeldet; beide lassen die bestehenden Daten unverändert. | `Settings.tsx`, `locales/settings.ts` |
| 7 | „Standardeinstellungen wiederherstellen“ setzte auch den Namen und den gewählten Demo-Tarif auf Free zurück, obwohl der Dialog nur Darstellung und Dokumentstandards nennt. | Testkauf ging verloren. | Name, Tarif und Abrechnungszyklus bleiben erhalten. Die Abo-Logik selbst ist unverändert. | `Settings.tsx`, `locales/settings.ts` |
| 8 | Zwei schnelle Einstellungsänderungen konnten sich gegenseitig überschreiben (veralteter Zustand im Closure). | Einstellungen gingen verloren. | Änderungen bauen auf dem jeweils aktuellen Stand auf. | `store.tsx` |
| 9 | Schon das bloße Anklicken des Textfelds oder des Titels legte einen Undo-Schritt an und löschte die Redo-Historie. | Redo war nach einem Klick ins Textfeld verloren; leere Undo-Schritte. | Der Undo-Schritt wird erst beim ersten tatsächlichen Tippen angelegt. | `Editor.tsx` |
| 10 | Beim Verlassen des Titelfelds wurde ein zweiter Undo-Schritt angelegt. | Doppelter Undo-Schritt. | Abschluss ohne zusätzlichen Schritt. | `Editor.tsx` |
| 11 | „Auf neuer Seite fortsetzen“ setzte den Text aus Zeilen neu zusammen. | In lange, umbrochene Wörter wurden Leerzeichen eingefügt; Tabs und doppelte Leerzeichen gingen verloren. | Der Originaltext wird an der berechneten Stelle geschnitten; kein Zeichen geht verloren oder kommt hinzu. | `render.ts` |
| 12 | „Auf neuer Seite fortsetzen“ prüfte das Seitenlimit des Tarifs nicht. | Free-Limit von 3 Seiten ließ sich umgehen. | Dieselbe Prüfung wie beim Hinzufügen einer Seite. Tarifstruktur und Grenzen sind unverändert. | `Editor.tsx` |
| 13 | Überlauf wurde nur für den ausgewählten Block angezeigt, ohne Umfang. | Überlaufender Text auf anderen Blöcken blieb unbemerkt. | Jeder überlaufende Textblock der Seite ist auf dem Blatt markiert; der Hinweis nennt die Zahl nicht sichtbarer Zeichen. | `Editor.tsx`, `Editor.css`, `locales/editor.ts` |
| 14 | Der Editor behielt Undo-Historie und Zustand beim Wechsel zwischen Dokumenten über dieselbe Route. | Undo hätte ein fremdes Dokument zurückschreiben können. | Editor wird pro Dokument neu aufgebaut. | `App.tsx` |
| 15 | PNG/JPEG wurden als Data-URL erzeugt, Seiten ohne Pause heruntergeladen, Canvas nicht freigegeben. | Hoher Speicherbedarf bei 300 dpi und vielen Seiten; Browser verwerfen schnelle Folge-Downloads; Fehler ohne Seitenangabe. | `toBlob` statt Data-URL, Canvas sofort freigeben, 400 ms Pause zwischen Downloads, Fehlermeldung mit Seitenzahl und Zahl bereits gespeicherter Seiten, leere Blobs werden abgelehnt. | `ExportDialog.tsx`, `locales/editor.ts` |
| 16 | Jede Dokumentänderung (z. B. jeder Mausschritt beim Ziehen) startete für jede Seitenminiatur ein vollständiges Rendering; die Zwischen-Canvas wurden nicht freigegeben. | Hohe CPU- und Speicherlast bei vielen Seiten. | Pro Vorschau höchstens ein Rendering gleichzeitig (Zwischenstände werden übersprungen), Miniaturen zeichnen verzögert neu, Zwischen-Canvas werden sofort freigegeben. Die Darstellung selbst ist unverändert. | `PaperPreview.tsx`, `Editor.tsx` |
| 17 | War die erste Variante eines Zeichens leer, aber eine weitere gezeichnet, fehlte das Zeichen in der OTF-Datei. | Fehlende Zeichen trotz Zeichnung. | Fallback auf die erste gezeichnete Variante. | `font-engine.ts` |
| 18 | Glyphenschlüssel aus mehr als einem Zeichen oder Steuerzeichen wurden auf ihren ersten Codepunkt abgebildet. | Mögliche doppelte oder falsche Unicode-Zuordnung bei importierten Daten. | Nur genau ein druckbares Zeichen wird abgebildet. | `font-engine.ts` |
| 19 | Der Produktionsbuild schrieb in jedes Element ein `data-loc`-Attribut mit dem Quellpfad. | Interne Dateipfade öffentlich, größere Bundles. | Plugin nur noch im Entwicklungsserver. | `vite.config.ts` |
| 20 | `zod` 4.1.12 ist von einem Speicherverbrauchs-Hinweis betroffen (GHSA, übergroße eingeschränkte Sammlungen), relevant für die Prüfung importierter Sicherungen. | Speicherproblem bei manipulierten Sicherungen. | Aktualisiert auf 4.6.7 (gleiche Hauptversion). | `package.json`, `pnpm-lock.yaml` |
| 21 | Die drei Browser-Abläufe bedienten entfernte Oberflächen (Werkzeugleiste, PDF) und scheiterten bereits im Ausgangsstand. | Keine verwertbare Browserprüfung. | Abläufe neu auf die aktuelle Oberfläche geschrieben (siehe D). | `tests/*.mjs` |
| 22 | README, TODO und Abschlussbericht beschrieben einen PDF-Export, eine Werkzeugleiste, zwei Free-Handschriften, 5-MB-Bildgrenze, Schriftmetriken in der Schrift, 25 Tests und „keine Variantenmischung im Dokument“. | Dokumentation widersprach dem Code. | Alle drei Dateien auf den tatsächlichen Stand gebracht. | `README.md`, `TODO.md`, `ABSCHLUSSBERICHT.md` |

### B. Verbesserungen

- **Sicherungserinnerung:** Die Einstellungen zeigen, wann auf diesem Gerät zuletzt gesichert wurde. Die Übersicht zeigt einen dezenten Hinweis mit „Jetzt sichern“, sobald eigene Arbeit existiert und keine oder nur eine über 14 Tage alte Sicherung vorliegt. Der Hinweistext zur Sicherung nennt jetzt, dass Einstellungen nicht enthalten sind, und schlägt Aufbewahrungsorte vor.
- **Zweiter Tab:** Speichert Scriptly in einem anderen Tab, warnt der aktuelle Tab mit „Neu laden“ (BroadcastChannel, ohne Server).
- **Aufteilung der Sicherungslogik:** Validierung liegt in `backup.ts` und wird erst mit den Einstellungen geladen; die Erinnerung (`backup-reminder.ts`) kommt ohne Prüfbibliothek aus. Das Startbundle sank von 581 kB auf 516 kB.
- **Strengere Tests:** 10 neue Modultests (44 statt 34): Wiederherstellbarkeit großer Sicherungen, Fundstellen, Reparatur gespeicherter Daten, Fehlerklassen, Erinnerungslogik, zeichengenaue Textfortsetzung, vollständiger Zeichensatz der OTF (Unicode, Laufweite, Begrenzungsrahmen innerhalb der Metriken), Variantenfallback, ungültige Glyphenschlüssel.
- **Testumgebung:** `PLAYWRIGHT_CHROMIUM_PATH` erlaubt einen vorinstallierten Browser, `SCRIPTLY_URL` einen anderen Server.

### C. Unveränderte Bereiche

- **GoodNotes-Export:** `goodnotes-format.ts`, `goodnotes-shell.ts` und `goodnotes-export.ts` sind unverändert (per `git diff` gegen `bbe5cbe` bestätigt), ebenso die Funktion `exportGoodnotes` in `ExportDialog.tsx`, das Dateiformat und der Exportmechanismus. `renderPage`, die Textanordnung (`layoutText`) und die Tintenberechnung (`inkStrokesForElement`) in `render.ts` wurden nicht verändert. Zusätzlich wurde derselbe Export mit dem Ausgangsstand und dem neuen Stand als Produktionsbuild erzeugt: Die Punktdaten aller Striche sind bytegleich (gleicher SHA-256); lediglich die bei jedem Export neu vergebenen IDs unterscheiden sich, wie schon zwischen zwei Läufen desselben Stands.
- **Abo- und Test-Kaufsystem:** `Subscription.tsx`, `Subscription.css` und `plan.ts` sind unverändert: Free/Pro/Lifetime, monatlich/jährlich/einmalig, Google Play (Test), Kreditkarte (Test), PayPal (Test), simulierter Kauf, Test-Belegnummer, Erfolgsseite, Testpreise und Kennzeichnung als Testmodus. Kein Zahlungsanbieter wurde angebunden. Berührt wurden nur zwei Stellen außerhalb davon: Das Zurücksetzen der Einstellungen löscht den Tarif nicht mehr (A7), und die Textfortsetzung beachtet das bestehende Seitenlimit (A12).
- Design und Benutzerführung sind unverändert; neu sind nur Hinweise (Überlaufmarkierung, Sicherungserinnerung, letzte Sicherung, Fehlermeldungen).

### D. Tests

Alle Ergebnisse beziehen sich auf den finalen Code dieses Branches.

| Prüfung | Ergebnis |
| --- | --- |
| `pnpm check` (TypeScript) | **Bestanden** |
| `pnpm test` | **Bestanden**, 44/44 in 8 Dateien |
| `pnpm build:static` | **Bestanden** (Hinweis: Startbundle 516 kB über der Vite-Warnschwelle von 500 kB) |
| `tests/core-workflow.mjs` | **Bestanden**, 16 Prüfschritte |
| `tests/edge-workflow.mjs` | **Bestanden**, 9 Prüfschritte |
| `tests/production-check.mjs` | **Bestanden** |
| GoodNotes-Vergleich Ausgangsstand ↔ neuer Stand | **Bestanden** (Punktdaten bytegleich) |
| Playwright-Abläufe im Ausgangsstand (unverändert) | **Fehlgeschlagen**, bereits vor dieser Runde (veraltete Bedienschritte); deshalb neu geschrieben |

Abgedeckte Punkte der Prüfliste:

| Prüfpunkt | Ergebnis | Nachweis |
| --- | --- | --- |
| 1. Schrift erstellen und speichern | Bestanden | Zeichnen A/B, Undo/Redo, Speicherstand in IndexedDB |
| 2. Schrift erneut öffnen | Bestanden | Neuladen, Striche pro Zeichen; OTF unabhängig mit opentype.js geparst (Name, Unicode, fehlendes „C“) |
| 3. Dokument erstellen | Bestanden | Generator → Editor |
| 4. Text bearbeiten und formatieren | Bestanden | Inhalt, Größe 30, Fett gespeichert; Fehlzeichenhinweis |
| 5. Seiten hinzufügen und umsortieren | Bestanden | Hinzufügen, Papierwechsel, Umsortieren, Free-Seitenlimit |
| 6. Speichern und erneut öffnen | Bestanden | Nach Neuladen identische Positionen, Größen, Texte |
| 7. PNG- und JPEG-Export | Bestanden | 3 PNG in Reihenfolge mit 2480 × 3508 px (300 dpi), JPEG 1240 × 1754 px (150 dpi), mit Pillow geprüft |
| 8. GoodNotes nur auf Regressionen | Bestanden | 3 `.goodnotes` (gültige ZIPs) in richtiger Reihenfolge; Tinte vorhanden; Vergleich mit Ausgangsstand bytegleich |
| 9. Sicherung erstellen und wiederherstellen | Bestanden | Download, Abbruch ohne Änderung, Bestätigung stellt exakt her; kaputte, fremde und manipulierte Dateien abgelehnt |
| 10. Dunkelmodus | Bestanden | Bleibt nach Neuladen; Editor im Dunkelmodus |
| 11. Mobile Navigation | Bestanden | 390 px: Menü, Übersicht, Dokumente, Editor, Zeichenstudio, Abo, Generator ohne horizontales Überlaufen |
| 12. Test-Kauf vollständig | Bestanden | Lifetime/PayPal, Pro jährlich/Google Play, Pro monatlich/Kreditkarte; Test-Beleg und Erfolgsseite; Wechsel zu Free |
| 13. Fehler beim Speichern und Exportieren | Bestanden | Simuliert voller Speicher: eine Meldung, automatische Wiederholung, nichts verloren. Simulierte Kodierfehler und fehlendes Blatt: Meldung mit Seitenangabe, kein Download |
| Zusätzlich | Bestanden | Undo/Redo inkl. Redo nach Fokus; Verschieben und exaktes Undo; Überlauf markiert und zeichengenau fortgesetzt; zweiter Tab warnt; nicht wiederherstellbare Sicherung wird gemeldet; keine JavaScript-Laufzeitfehler; keine `data-loc`-Attribute im Produktions-DOM |

**Nicht prüfbar:** Import der `.goodnotes`-Dateien in der GoodNotes-App (iPad/Mac nicht verfügbar; separate Prüfung vorgesehen). Teilen-Menü auf iPad/iPhone. Echte Touch-/Stiftgeräte (nur Mausereignisse). Andere Browser als Chromium, insbesondere Safari mit seinem knappen Canvas-Speicher. Installation der OTF-Datei in einem Betriebssystem (FontTools war nicht installiert; geprüft wurde mit opentype.js).

**Nicht geprüft:** Express-/tRPC-Server (`pnpm dev`, `pnpm build`, `pnpm start`), weil die App ihn nicht nutzt; die zugehörigen Servertests in `pnpm test` laufen und bestehen.

### E. Noch offene Probleme und sinnvolle Erweiterungen

- **Demo-Tarif:** Liegt nur in localStorage und ist keine Zahlungsbestätigung. Für ein echtes Bezahlsystem durch serverseitig geprüfte Kaufbelege ersetzen.
- **GoodNotes (nur Hinweis, nicht verändert):** `goodnotes-export.ts` gibt Zwischen-Canvas nicht explizit frei, und ein Fehler bei `blob.arrayBuffer()` in `canvasToJpeg` würde das Promise weder erfüllen noch ablehnen. Bei vielen Seiten in 300 dpi auf Geräten mit wenig Canvas-Speicher prüfen. Das Format ist inoffiziell und kann sich mit GoodNotes-Versionen ändern.
- **Mehrere Tabs:** Warnung vorhanden, aber keine Sperre und keine Zusammenführung.
- **Editor-Leistung:** Jede Änderung klont das ganze Dokument einschließlich eingebetteter Bilder; bei sehr großen Dokumenten spürbar.
- **Nicht vorhandene Funktionen:** PDF-Export, automatischer Textfluss, OpenType-Kontextvarianten/Ligaturen (Eintrag in `TODO.md`), Werkzeugleiste für neue Elementtypen, Cloud-Synchronisierung, Konten.
- **Abhängigkeiten:** `pnpm audit --prod` meldet Schwachstellen in Express, tRPC, AWS-SDK, MySQL2, axios, drizzle-orm, nanoid und streamdown/recharts. Sie gehören zur ungenutzten Server-Infrastruktur bzw. werden vom Studio nicht importiert. Vor einer Aktivierung des Servers aktualisieren oder entfernen.
- **Startbundle:** 516 kB, weitere Aufteilung möglich.
- **Sicherung:** Einstellungen sind nicht enthalten.
- **`TESTBERICHT_README.md`:** Historischer Bericht einer früheren Prüfung, in dieser Runde nicht überarbeitet; maßgeblich sind die drei hier aktualisierten Dateien.

### F. Geänderte und neue Dateien

Neu:

- `client/src/studio/backup.ts` – Sicherungsformat, Validierung, Prüfung vor dem Download
- `client/src/studio/backup-reminder.ts` – Zeitpunkt der letzten Sicherung und Erinnerungslogik

Geändert:

- `client/src/studio/storage.ts` – IndexedDB-Wiederverbindung, Reparatur beim Laden, Fehlerklassen (Validierung nach `backup.ts` verschoben)
- `client/src/studio/store.tsx` – Wiederholversuche, Fehlermeldungen, Mehr-Tab-Warnung, aktuelle Einstellungen
- `client/src/studio/Settings.tsx` – Sicherung prüfen, Fehler unterscheiden, letzte Sicherung, Zurücksetzen behält Name/Tarif
- `client/src/studio/Dashboard.tsx` – Sicherungserinnerung
- `client/src/studio/Editor.tsx` – Geometriegrenzen, Undo/Redo bei Feldern, Seitenlimit beim Fortsetzen, Überlaufmarkierung, verzögerte Miniaturen
- `client/src/studio/Editor.css` – Überlaufmarkierung
- `client/src/studio/render.ts` – zeichengenaue Textfortsetzung, gemeinsamer Messkontext (Rendering unverändert)
- `client/src/studio/ExportDialog.tsx` – speicherschonender PNG/JPEG-Export (GoodNotes-Funktion unverändert)
- `client/src/studio/PaperPreview.tsx` – ein Rendering gleichzeitig, Freigabe, Verzögerung
- `client/src/studio/font-engine.ts` – Variantenfallback, nur einzelne Zeichen
- `client/src/studio/locales/app.ts`, `locales/editor.ts`, `locales/settings.ts` – neue und präzisierte Texte
- `client/src/App.tsx` – Editor pro Dokument, manueller Wiederholversuch
- `client/src/index.css` – Stile für Erinnerung und letzte Sicherung
- `client/src/studio/storage.test.ts`, `render.test.ts`, `font-engine.test.ts` – neue Tests
- `tests/core-workflow.mjs`, `tests/edge-workflow.mjs`, `tests/production-check.mjs` – an aktuelle Oberfläche angepasst und erweitert
- `vite.config.ts` – `data-loc` nur in der Entwicklung
- `package.json`, `pnpm-lock.yaml` – zod 4.6.7
- `README.md`, `TODO.md`, `ABSCHLUSSBERICHT.md` – Dokumentation
