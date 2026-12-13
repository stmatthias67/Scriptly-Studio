# Architektur

Technischer Überblick über `client/src/studio/` – wo welche Logik liegt, wie die Daten fließen und welche Regeln beim Ändern gelten. Bedienung und Befehle stehen im [README](../README.md), das Textformat in [`scriptly-format.md`](scriptly-format.md).

## Grundprinzipien

- **Local-first, kein Backend.** Die App ist eine statische Single-Page-App. Alles liegt im Browser (IndexedDB + localStorage). `server/`, `shared/` und `drizzle/` werden nicht verwendet.
- **Handschrift = Striche.** Eigene Handschrift wird überall (Canvas-Vorschau, PNG/JPEG, GoodNotes, Schriftprobe) aus den gespeicherten Strichen gezeichnet und aus ihnen vermessen, nie über die erzeugte OTF-Datei.
- **Ein Renderer für alles.** Vorschau, PNG/JPEG und GoodNotes nutzen dieselbe Anzeigeliste aus `text-render.ts` und denselben Seitenrenderer `renderPage` in `render.ts`. Was in der Vorschau zu sehen ist, wird auch exportiert.
- **Dokumente entstehen aus ihrem Inhalt.** Ein Dokument speichert seine Quelle (`document.source`); die Seiten werden daraus gebaut. Es gibt keine frei positionierten Elemente mehr.
- **Deutsche Oberfläche, englischer Code.** Alle sichtbaren Texte liegen in `locales/*.ts`; Bezeichner und Code-Kommentare sind englisch.
- **Nichts wird stillschweigend verworfen.** Parser, Seitenaufbau, Sicherung und Speicherung melden Probleme, statt Inhalt zu kürzen oder Daten zu überschreiben.

## Datenfluss: vom Inhalt zur Seite

```
document.source  (text, fontId, color, fontSize, align, paper)
      │
      ▼
document-builder.ts  buildPages()
      │  sf/parser.ts     parseSf()            Text → typisierte Blöcke (sf/ast.ts) + Diagnosen
      │    ├ sf/normalize.ts normalizeAiText() zuerst: KI-Ausgaben reparieren (Codeblöcke, Maskierungen …)
      │    └ sf/latex.ts                       LaTeX/^/_ → Mathe-Knoten
      │  text-render.ts   writingGridForPaper() Schreibraster des Blatts (Linienabstand, erste Linie)
      │  sf/layout.ts     layoutDocument()     Blöcke → Zeilen auf Schreiblinien → Seiten
      │  sf/serialize.ts                       Teil jeder Seite als SF-Text  [[SF:DOC version=1.1]]
      ▼
StudioPage[]  (je Seite ein fest platzierter Textblock mit Schreibraster)
      │
      ▼
text-render.ts  layoutTextElement() → drawItems()   Anzeigeliste (Glyphen, Stiftlinien, Flächen)
      │  glyph-resolver.ts  resolveGlyph()   gezeichnet / zusammengesetzt / Stiftzeichen / Ersatzschrift
      │  font-engine.ts                      Schriften aus Strichen, Variantenwechsel
      ├──► render.ts  renderPage()     Canvas: PaperPreview.tsx (Vorschau), ExportDialog.tsx (PNG/JPEG)
      └──► text-render.ts  inkStrokesForElement()  → goodnotes-export.ts → goodnotes-format.ts (.goodnotes)
```

- Der Seitenaufbau läuft im Generator (`DocumentComposer.tsx`) einmalig und im Editor (`Editor.tsx`) nach jeder Änderung von Inhalt oder Einstellungen (entprellt; „Text übernehmen“ sofort). Ändert sich die Handschrift (`fontStamp`), wird ebenfalls neu gebaut.
- Grenzen: `MAX_DOCUMENT_PAGES = 2000` (`document-builder.ts`), Seitenlimit des Tarifs aus `planLimits()` (`plan.ts`). Überschreitungen ergeben eine Meldung (`buildFailureMessage`), keinen gekürzten Text.
- Fehlende Zeichen: `missingCharacters()` in `text-render.ts` ermittelt sie aus der Anzeigeliste; `MissingGlyphsDialog.tsx` zeigt sie vor Erstellen und Export und verlinkt ins Schriftstudio (`addCharactersHref`).

## Datenmodell (`types.ts`)

| Typ | Inhalt |
| --- | --- |
| `StudioData` | Der ganze Arbeitsbereich: `documents`, `fonts`, `templates` |
| `StudioDocument` | `id`, `title`, `pages`, optional `source`, `favorite`, Zeitstempel. Ohne `source` = Altdokument aus der Zeit vor dem Scriptly Format |
| `DocumentSource` | Generierungsquelle: `text` (SF), `fontId`, `color`, `fontSize`, `align`, `paper`, `fontStamp` |
| `StudioPage` | `paper` + `elements` |
| `PageElement` | Typ `text` (aktuell erzeugt) oder `image`/`rectangle`/`ellipse`/`line`/`arrow`/`checkbox`/`highlight` (nur noch in Altdokumenten, weiterhin gerendert). Generierter Text trägt sein Schreibraster in `lineSpacing`, `firstBaseline`, `lines` |
| `FontProject` | `name`, `glyphs` (Zeichen → `variants: Stroke[][]`), `settings` (Altwerte, werden ignoriert) |
| `Stroke` / `Point` | Punktfolge mit `width` in Zeicheneinheiten (400 je Geviert), optional `pressure` |
| `PaperSettings` | Format/Maße in mm, Farben, `type` (die Standardblätter sind `image`), `background` (Bildpfad oder Data-URL), `textLayout` (Schreibraster in mm) |
| `PaperTemplate` | Gespeichertes Blatt (Papier-Studio); `builtIn` für die drei Standardblätter |
| `StudioSettings` | Darstellung, Startansicht, Standardwerte für neue Dokumente, Demo-Tarif `plan`/`planCycle` |

Standardwerte: `defaultSettings`, `builtInSheets` (liniert, punktiert, kariert mit eingemessenem Raster), `builtInTemplates`.

## Speicherorte im Browser

| Ort | Schlüssel | Inhalt | Modul |
| --- | --- | --- | --- |
| IndexedDB | DB `scriptly-studio`, Store `workspace` | gesamter `StudioData` unter einem Schlüssel | `storage.ts` |
| localStorage | `scriptly-settings` | `StudioSettings` inkl. Demo-Tarif | `store.tsx` |
| localStorage | `scriptly-last-backup` | Zeitpunkt der letzten heruntergeladenen Sicherung | `backup-reminder.ts` |
| localStorage | `scriptly-font-dicke`, `scriptly-font-view-scale` | „Dicke“ und Ansichtsgröße der Zeichenfläche | `FontStudio.tsx` |
| sessionStorage | `scriptly-composer-draft` | Entwurf des Generators (überlebt den Sprung ins Schriftstudio) | `DocumentComposer.tsx` |
| BroadcastChannel | `scriptly-studio` | Hinweis an andere Tabs nach dem Speichern | `store.tsx` |

Sicherungsdateien (`backup.ts`) enthalten nur `StudioData` (keine Einstellungen), sind versioniert und werden mit zod streng geprüft. Neue Felder im Datenmodell müssen dort ergänzt werden, sonst lehnt die Wiederherstellung sie ab.

## Module im Detail

### Zustand und Persistenz
- **`store.tsx`** – `StudioProvider` und `useStudio()`: Daten, Einstellungen, CRUD-Funktionen (`updateFont`, `updateSettings` …), Autosave nach 450 ms, Speicherstatus (`saveStatus`), automatische Wiederholung nach 2/5/15/30 s, `beforeunload`-Schutz, Tab-Warnung.
- **`storage.ts`** – IndexedDB-Zugriff über `idb`; baut abgebrochene Verbindungen neu auf, ergänzt fehlende Teilstrukturen beim Laden, klassifiziert Fehler (voll / nicht erreichbar / allgemein).
- **`backup.ts`** – Erzeugen, Prüfen und Einlesen von Sicherungen (max. 30 MB); wird erst mit den Einstellungen geladen. **`backup-reminder.ts`** – Erinnerungslogik ohne Validierungsbibliothek (hält das Startbundle klein).

### Seiten (React-Komponenten)
- **`App.tsx`** (eine Ebene höher) – Shell mit Seitenleiste, Kopfzeile, Speicherstatus, Routen; alle großen Seiten werden per `lazy()` nachgeladen.
- **`Dashboard.tsx`** – Übersicht und Hilfe-Fenster (`HelpModal`). **`Documents.tsx`** – Dokumentliste und `DocumentCard`.
- **`DocumentComposer.tsx`** – Generator „Neues Dokument“ mit `CopyPromptCard`/`SfStatus` aus `SfAssist.tsx`.
- **`Editor.tsx`** – Dokument-Einstellungen, Neuaufbau, Undo/Redo, Seitenübersicht, Zoom (50–400 %: Knöpfe, Tastatur, Strg/Cmd + Mausrad, Zwei-Finger-Pinch über Touch-Ereignisse, Safari-`gesture*`-Ereignisse; `touch-action: pan-x pan-y` verhindert das Zoomen der ganzen Seite), Export-Dialog.
- **`FontStudio.tsx`** – `FontsPage` (Liste) und Zeichenfläche (`FontWorkspace`) mit Stift, Radierer, Varianten, „Dicke“, Ansichtsgröße, Gruppe „Weitere Zeichen“ (alle gezeichneten Zeichen außerhalb von `fontCharacterGroups`, `extraFontCharacters`) und Schriftprobe aus `InkLetter`. Einen OTF-Download gibt es nicht.
- **`PaperStudio.tsx`** – Papier-Studio (Upload, Rastererkennung, Feinjustierung) und `TemplatesPage`.
- **`Settings.tsx`**, **`Subscription.tsx`** – Einstellungen inkl. Sicherung; Abo-Demo mit Test-Checkout.

### Scriptly Format (`sf/`)
| Datei | Aufgabe |
| --- | --- |
| `ast.ts` | Typisierte Knoten (Blöcke, Inline, Mathe, Diagramme), `SF_VERSION = "1.1"` |
| `normalize.ts` | Repariert eindeutig erkennbare KI-/Copy-&-Paste-Verfälschungen, meldet sie als „info“ |
| `latex.ts` | `\frac`, `\sqrt`, `^`, `_`, `\sum` … → Mathe-Knoten |
| `parser.ts` | Tokenizer → Elementbaum mit Reparatur → typisierte Knoten; Aliasnamen, Diagnosen mit Zeile/Spalte; `looksLikeSf()`, `parseSf()` |
| `expr.ts` | Sicherer Funktionsterm-Parser für `PLOT` (kein `eval`) |
| `symbols.ts` | Namen für `[[SF:SYM name=…/]]` |
| `layout.ts` | Satz auf Schreiblinien, Mathe-Boxen, Tabellen, Diagramme, Paginierung, Zerlegen in Seitenteile |
| `serialize.ts` | Knoten → SF-Text (Seitenteile); `parseSf(serializeSf(x))` ergibt wieder `x` |
| `prompt.ts` | Text für „KI-Prompt kopieren“ |
| `fixtures/` | Echte ChatGPT-Antwort als Regressionstest |

### Schrift und Zeichen
- **`font-engine.ts`** – Liefert je Zeichen die Striche (`glyphInkStrokes`, zwischengespeichert) und die Laufweite (`glyphAdvanceEm`) – beides nutzen Layout, Vorschau und GoodNotes-Tinte. Wählt die Variante je Vorkommen (`variantForOccurrence`). Baut außerdem OpenType-Schriften (opentype.js) und registriert sie als Browser-Schriften (`loadFontVariants`); diese dienen nur noch als Rückfall für Altdokumente, **gemalt wird die Handschrift nie über die Schriftdatei** (Safari füllt Umrisse mit zurücklaufenden Strichen fehlerhaft). Schriften haben feste Metriken (`FIXED_FONT_SETTINGS`).
- **`glyph-resolver.ts`** – Rezept je Zeichen: gezeichnet, zusammengesetzt (Umlaute/Akzente, Hoch-/Tiefzahlen, ½ als 1/2, ß als ss, … als ...), Stiftzeichnung (Rechenzeichen, Pfeile, Klammern, einige griechische Großbuchstaben) oder Ersatzschrift (Caveat, dann Systemsymbolschriften). Bereits gezeichnete Zeichen werden nie ersetzt.
- **`stroke-tools.ts`** – Punktverdichtung und Radierer, der Striche zerschneidet. **`HandwritingSample.tsx`** – Schriftproben direkt aus gespeicherten Strichen.

### Rendering und Export
- **`render.ts`** – `renderPage()` (Papier, Hintergrundbild, Altelemente, Text), Pixelmaße, Limits (`MAX_RENDER_PIXELS = 16 000 000`).
- **`PaperPreview.tsx`** – Canvas-Vorschau in sichtbarer Auflösung (Viertelschritte), höchstens ein Rendering gleichzeitig.
- **`ExportDialog.tsx`** – Formatwahl, dpi, Seitenauswahl (`parsePageSelection`), Dateinamen (`sanitizeFilename`), PNG/JPEG-Folge-Downloads, GoodNotes inkl. Teilen-Menü.
- **`goodnotes-export.ts`** – `buildGoodnotesFiles()`: Papier je Seite als PDF-Anlage (jsPDF), Handschrift und Stiftzeichnungen als Tinte.
- **`goodnotes-format.ts`** / **`goodnotes-shell.ts`** – Binärformat (Protobuf, LZ4-Rahmen, ZIP), Mehrseiten-Struktur, Sortierschlüssel (`pageOrderKey`); Portierung von Inkly (MIT).

### Papier
- **`sheet-detect.ts`** – Findet gleichmäßige Linien/Punkt-/Kästchenreihen in einem Helligkeitsprofil.
- **`PaperControls.tsx`** – Blattauswahl (Standardblätter + hochgeladene).

## Konventionen beim Ändern

- Neue sichtbare Texte immer in `locales/` anlegen, nie direkt in Komponenten.
- Neue Felder im Datenmodell: `types.ts`, Validierung in `backup.ts`, ggf. Reparatur beim Laden in `storage.ts` ergänzen und testen.
- Tarifgrenzen nur über `planLimits()` abfragen; Funktionen, die nicht existieren, in `plan.ts` mit `soon: true` markieren.
- Zwischen Zeilen innerhalb und außerhalb eines Kastens oder einer Tabelle hält `gapLines` vollen Abstand, damit die Rahmenlinie nichts überschneidet.
- Änderungen am Textsatz in `sf/layout.ts` wirken auf Vorschau **und** alle Exporte; `pagination.test.ts`, `sf/layout.test.ts` und `sf/robustness.test.ts` decken das ab.
- Am GoodNotes-Format nur mit Strukturtests (`goodnotes-format.test.ts`) arbeiten; ein Import in die echte App ist bisher ungeprüft.
- Vor dem Abschluss: `pnpm check`, `pnpm test`, `pnpm build:static`; bei Oberflächenänderungen die Playwright-Abläufe (siehe README).
