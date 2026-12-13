# Schriftressourcen, Fremdcode und technische Quellen

## Schriften der Oberfläche

Lokal mitgelieferte Schriftdateien der Pakete `@fontsource/manrope`, `@fontsource/lora` und `@fontsource/caveat`, jeweils Version 5.3.0, eingebunden in `client/src/main.tsx`. Es werden während der Nutzung keine externen Google-Fonts-Anfragen gestellt. Die Lizenztexte (SIL Open Font License) liegen in den installierten Fontsource-Paketen.

- **Manrope** – Oberflächenschrift.
- **Lora** – redaktionelle Überschriften.
- **Caveat** – ausdrücklich bezeichnete Beispielhandschrift und Ersatzschrift für Zeichen, die in einer eigenen Handschrift fehlen; nie als vom Nutzer erzeugte Schrift ausgegeben. Quelle: https://github.com/googlefonts/caveat und https://fonts.google.com/specimen/Caveat (Pablo Impallari).

## Fremdcode

- **Inkly** (https://github.com/Benspiel/Inkly), MIT-Lizenz, © 2026 Ben/Benspiel. `client/src/studio/goodnotes-format.ts` ist eine Portierung des dort entschlüsselten GoodNotes-Dateiformats; `goodnotes-shell.ts` enthält das leere GoodNotes-Notizbuch aus Inkly als Hülle. Lizenztext: `docs/third-party/inkly-LICENSE.txt`.

## Wichtige Bibliotheken

| Paket | Version | Verwendung |
| --- | --- | --- |
| `opentype.js` | 2.0.0 | Erzeugt aus den Strichen interne Browser-Schriften (`font-engine.ts`, Rückfall für Altdokumente). Es gibt keinen OTF-Download mehr; gemalt wird die Handschrift aus den Strichen. Doku: https://opentype.js.org/ |
| `jszip` | 3.10.1 | ZIP-Archiv der `.goodnotes`-Notizbücher |
| `jspdf` | 4.2.1 | PDF-Papieranlage je Seite innerhalb des GoodNotes-Notizbuchs (kein eigener PDF-Export) |
| `idb` | 8.x | IndexedDB-Zugriff (`storage.ts`) |
| `zod` | 4.6.7 | Validierung von Sicherungsdateien (`backup.ts`) |
| `lucide-react` | 0.453 | Oberflächensymbole |
| `wouter` | 3.x (gepatcht, `patches/`) | Routing |

## Bilder und Marke

- Die drei Standardblätter `client/public/papers/liniert.jpg`, `punktiert.jpg` und `kariert.jpg` gehören zum Projekt; ihr Schreibraster ist in `client/src/studio/types.ts` (`builtInSheets`) eingemessen.
- Das Feder-Markenzeichen `client/public/favicon.svg` ist ein austauschbares, eigenes SVG.
- Es sind keine Stockfotos oder generierten Schmuckbilder eingebaut. Papiervorschauen werden mit dem Seitenrenderer der App erzeugt.
