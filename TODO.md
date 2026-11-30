# Scriptly Studio – Lieferkriterien und offene Punkte

Stand: 30.11.2026 (mehrseitiger Text und Sonderzeichen im GoodNotes-Export). Diese Liste beschreibt denselben Funktionsstand wie `README.md` und `ABSCHLUSSBERICHT.md`.

## Umgesetzt

- [x] Modulare React-/TypeScript-Anwendung mit deutscher, zentraler Lokalisierung, austauschbarem Branding, Navigation (Übersicht, Schriften, Dokumente, Papier-Studio, Vorlagen, Abo, Einstellungen), mobiler Navigation, Hell/Dunkel, Akzentfarbe und Dichte.
- [x] Übersicht mit zuletzt bearbeiteten Dokumenten, Handschriften, Lieblingspapieren, Hilfe, ehrlichen Leerzuständen und dezenter Sicherungserinnerung.
- [x] Dokumente öffnen, umbenennen, duplizieren, mit Bestätigung löschen, exportieren, suchen, sortieren, favorisieren.
- [x] Schriftstudio: 90 Zeichen in Gruppen, Zeichnen mit Maus/Touch/Stift (mit Druck), Strichradierer, Undo/Redo, Hilfslinien, bis zu 3 Varianten (tarifabhängig), echte OTF-Datei mit geschlossenen Konturen, Unicode-Zuordnung und Fehlzeichenanzeige.
- [x] Blattfreier Dokumentgenerator: Text, Name, Handschrift, Farbe, Größe und Blatt; Text wird auf die Linien des Blatts gesetzt und automatisch auf so viele Seiten wie nötig verteilt (ohne 100-Seiten-Abbruch, ohne Textverlust, ohne leere Seiten).
- [x] Mehrseitiger Editor: Elemente auswählen, verschieben, skalieren, formatieren, fixieren, duplizieren, löschen; Seiten hinzufügen, kopieren, löschen, umsortieren; Undo/Redo für alle diese Schritte; Gesamtübersicht.
- [x] Sichtbarer Textüberlauf für jeden Textblock der Seite (auch an der Seitenkante) mit Fortsetzung auf einer Folgeseite oder automatischer Verteilung auf alle nötigen Folgeseiten, mit gleichem Papier und Format, ohne Zeichenverlust.
- [x] GoodNotes-Export mit gemischter Darstellung je Zeichen: gezeichnete Zeichen als Tinte, fehlende Zeichen in Ersatzschrift auf dem Papier an derselben Position.
- [x] Papier-Studio mit drei Standardblättern und eigenen hochgeladenen Blättern (PNG/JPEG/WebP bis 8 MB) mit automatischer Rastererkennung.
- [x] Export: GoodNotes (`.goodnotes`, ein Notizbuch pro Seite, eigene Handschrift als Tinte), PNG und JPEG in 96/150/300 dpi mit Seitenauswahl und Fehlermeldungen je Seite.
- [x] Abo-Demo: Free, Pro (monatlich/jährlich), Lifetime (einmalig), Test-Checkout über Google Play (Test), Kreditkarte (Test) und PayPal (Test), Test-Belegnummer und Erfolgsseite, deutliche Kennzeichnung als Testmodus.
- [x] Lokale Speicherung in IndexedDB (Arbeitsbereich) und localStorage (Einstellungen), entprelltes Autosave mit Statusanzeige, automatische Wiederholversuche, verständliche Fehlermeldungen, Neuaufbau abgebrochener Datenbankverbindungen, Warnung bei einem zweiten Tab.
- [x] Versionierte, validierte Sicherungen: Prüfung vor dem Download, Bestätigung vor der Wiederherstellung, ungültige Dateien überschreiben nichts, Anzeige der letzten Sicherung.
- [x] Typprüfung, 65 Modultests, Produktionsbuild und vier Playwright-Abläufe (`tests/core-workflow.mjs`, `tests/edge-workflow.mjs`, `tests/text-and-ink-workflow.mjs`, `tests/production-check.mjs`).

## Bewusst nicht vorhanden

Diese Punkte sind keine Fehler, sondern nicht implementierte Funktionen. Sie werden nirgends als vorhanden beschrieben.

- [ ] PDF-Export (wurde entfernt). GoodNotes nutzt intern eine PDF-Papieranlage im Notizbuch, gibt sie aber nicht aus.
- [ ] Fortlaufender Live-Textfluss zwischen verketteten Textblöcken (Text fließt beim Tippen automatisch zwischen Seiten hin und her). Vorhanden sind die automatische Verteilung im Generator und die Verteilung auf Knopfdruck im Editor.
- [ ] Kontextabhängige OpenType-Varianten (`calt`), Ligaturen und Variantenwechsel innerhalb der OTF-Datei. Die OTF enthält je Zeichen eine Variante; der Variantenwechsel findet nur in Scriptly-Dokumenten statt. Umsetzung erfordert eine GSUB-Tabelle mit eigener Variantenlogik.
- [ ] Werkzeugleiste zum Einfügen neuer Überschriften, Listen, Bilder und Formen im Editor (entfernt, siehe `docs/dokument-werkzeugleiste.md`).
- [ ] Cloud-Synchronisierung und Benutzerkonten.
- [ ] Echte Zahlungen. Der Tarif liegt nur in localStorage und ist keine Zahlungsbestätigung.

## Offene Punkte und sinnvolle Erweiterungen

- [ ] Echtes Bezahlsystem: lokale Tarifspeicherung durch serverseitig geprüfte Kaufbelege ersetzen (Google Play Billing bzw. Zahlungsanbieter mit Webhook).
- [ ] Tatsächlichen Import der `.goodnotes`-Dateien in aktuellen GoodNotes-Versionen auf iPad/Mac prüfen, auch mit ersetzten Sonderzeichen (separate Prüfung vorgesehen; hier nicht möglich).
- [ ] Ersetzte Sonderzeichen stehen im GoodNotes-Export auf dem Papier und sind dort deshalb nicht radierbar oder umfärbbar. Echte Tinte dafür bräuchte Umrisslinien der Ersatzschrift als Striche (z. B. Mittellinien aus einer Strichschrift), was eine eigene Glyphenquelle erfordert.
- [ ] Die Ersatzschrift für Zeichen außerhalb von Caveat kommt vom System. Fehlt dort jede passende Schrift, kann der Browser ein Ersatzkästchen zeigen; geprüft wurde nur Chromium unter Linux.
- [ ] GoodNotes-Export, nur Hinweis ohne Änderung: `goodnotes-export.ts` gibt die Zwischen-Canvas nicht explizit frei, und ein Fehler in `blob.arrayBuffer()` innerhalb von `canvasToJpeg` würde das Promise nicht ablehnen. Bei sehr vielen Seiten in 300 dpi kann das auf iPads mit knappem Canvas-Speicher relevant werden.
- [ ] Mehrere Tabs: Es gibt eine Warnung, aber keine Zusammenführung. Eine echte Sperre (Web Locks API) oder ein Abgleich wäre robuster.
- [ ] Editor-Leistung: Jede Änderung klont das ganze Dokument (auch eingebettete Bilder). Bei sehr großen Dokumenten wäre strukturelles Teilen der Seiten schneller.
- [ ] Startbundle (`index-*.js`) liegt mit ca. 516 kB knapp über der Vite-Warnschwelle von 500 kB; weitere Aufteilung (z. B. Übersicht/Dokumente verzögert laden) möglich.
- [ ] Server-Infrastruktur (Express, tRPC, AWS-SDK, MySQL, axios) enthält laut `pnpm audit` bekannte Schwachstellen. Sie wird von der statischen App nicht ausgeliefert; vor einer Aktivierung des Servers aktualisieren oder entfernen.
- [ ] Einstellungen (Standardschrift, Darstellung, Tarif) sind nicht Teil der Sicherungsdatei.
