# Scriptly Studio – Lieferkriterien und offene Punkte

Stand: 13.12.2026 (nach Runde 6: Vorschau aus Strichen, Pinch-Zoom, „Weitere Zeichen“, OTF-Download entfernt). Beschreibt denselben Funktionsstand wie [`README.md`](README.md); Hintergründe zu einzelnen Änderungen stehen in [`ABSCHLUSSBERICHT.md`](ABSCHLUSSBERICHT.md).

## Umgesetzt

- [x] Modulare React-/TypeScript-Anwendung mit zentraler deutscher Lokalisierung (`client/src/studio/locales/`), austauschbarem Branding, Navigation (Übersicht, Schriften, Dokumente, Papier-Studio, Vorlagen, Abo, Einstellungen), mobiler Navigation, Hell/Dunkel, Akzentfarbe und Dichte.
- [x] Übersicht mit zuletzt bearbeiteten Dokumenten, Handschriften, Lieblingspapieren, Hilfe, ehrlichen Leerzuständen und dezenter Sicherungserinnerung.
- [x] Dokumente öffnen, umbenennen, duplizieren, mit Bestätigung löschen, exportieren, suchen, sortieren, favorisieren.
- [x] Schriftstudio: 121 Zeichen in sieben Gruppen (inkl. „Mathe“) plus Gruppe „Weitere Zeichen“ für alle übrigen gezeichneten oder selbst hinzugefügten Zeichen, Zeichnen mit Maus/Touch/Stift (mit Druck), Radierer, Undo/Redo, Hilfslinien, Ansichtsgröße, „Dicke“ in GoodNotes-Werten (mm), bis zu 3 Varianten (tarifabhängig), Schriftprobe aus den Strichen.
- [x] Dokumentgenerator: Name, Inhalt, Handschrift, Farbe, Größe, Ausrichtung und Blatt; Text wird auf die Schreiblinien gesetzt und automatisch auf so viele Seiten wie nötig verteilt (bis 2000, ohne Textverlust).
- [x] Scriptly Format 1.1 mit Parser, Fehlermeldungen mit Zeilennummer, automatischer Reparatur von KI-Ausgaben, LaTeX-Umwandlung, KI-Prompt, Mathematik, Tabellen, Zahlenstrahl und Koordinatensystem (`docs/scriptly-format.md`); Regressionstest mit echter ChatGPT-Antwort.
- [x] Prüfung fehlender Zeichen vor Erstellen und Export mit Sprung ins Schriftstudio und zurück; Ersatzdarstellung durch Zusammensetzen, Stiftzeichnung oder Ersatzschrift.
- [x] Editor ohne freie Positionierung: Inhalt, Schrift, Farbe, Größe, Ausrichtung, Papier für das ganze Dokument, automatischer Neuaufbau, Undo/Redo; Zoom 50–400 % (auch Zwei-Finger-Pinch und Trackpad direkt auf dem Blatt) mit gerätescharfer Vorschau; Handschrift wird wie in GoodNotes aus den Strichen gemalt.
- [x] Papier-Studio mit drei Standardblättern und eigenen hochgeladenen Blättern (PNG/JPEG/WebP bis 8 MB) mit automatischer Rastererkennung.
- [x] Export: GoodNotes (`.goodnotes`, alle Seiten in einem Notizbuch, Handschrift und gezeichnete Mathe-Elemente als Tinte), PNG und JPEG in 96/150/300 dpi mit Seitenauswahl und Fehlermeldungen je Seite.
- [x] Abo-Demo: Free, Pro (monatlich/jährlich), Lifetime (einmalig), Test-Checkout über Google Play (Test), Kreditkarte (Test) und PayPal (Test), Test-Belegnummer und Erfolgsseite, deutliche Kennzeichnung als Testmodus.
- [x] Lokale Speicherung in IndexedDB (Arbeitsbereich) und localStorage (Einstellungen), entprelltes Autosave mit Statusanzeige, automatische Wiederholversuche, verständliche Fehlermeldungen, Neuaufbau abgebrochener Datenbankverbindungen, Warnung bei einem zweiten Tab.
- [x] Versionierte, validierte Sicherungen: Prüfung vor dem Download, Bestätigung vor der Wiederherstellung, ungültige Dateien überschreiben nichts, Anzeige der letzten Sicherung.
- [x] Qualitätssicherung: `pnpm check` fehlerfrei, `pnpm test` mit 94 Tests in 12 Dateien, Produktionsbuild, sechs Playwright-Abläufe (`core-workflow`, `edge-workflow`, `document-workflow`, `preview-workflow`, `real-font-workflow`, `production-check`).

## Bewusst nicht vorhanden

Keine Fehler, sondern nicht implementierte Funktionen. Sie werden nirgends als vorhanden beschrieben.

- [ ] PDF-Export (wurde entfernt). GoodNotes nutzt intern eine PDF-Papieranlage im Notizbuch, gibt sie aber nicht aus.
- [ ] OTF-Download der eigenen Handschrift (auf Wunsch entfernt). Der Code zum Erzeugen (`buildFont` in `font-engine.ts`) existiert noch.
- [ ] Werkzeugleiste zum Einfügen von Bildern und Formen im Editor (entfernt, beschrieben in `docs/dokument-werkzeugleiste.md`); Überschriften, Listen, Kästen und Tabellen gibt es über das Scriptly Format.
- [ ] Freies Verschieben, Skalieren oder Drehen von Elementen sowie Zeilen-/Zeichen-/Wortabstand, Breite und Neigung pro Textblock.
- [ ] Seiten einzeln duplizieren, löschen oder umsortieren (entfällt, weil Seiten aus dem Inhalt entstehen; leere Seiten über „Seite hinzufügen“ bzw. `[[SF:PAGEBREAK/]]`).
- [ ] Cloud-Synchronisierung und Benutzerkonten.
- [ ] Echte Zahlungen. Der Tarif liegt nur in localStorage und ist keine Zahlungsbestätigung.

## Offene Punkte und sinnvolle Erweiterungen

- [ ] Echtes Bezahlsystem: lokale Tarifspeicherung durch serverseitig geprüfte Kaufbelege ersetzen (Google Play Billing bzw. Zahlungsanbieter mit Webhook).
- [ ] Import der `.goodnotes`-Dateien in aktuellen GoodNotes-Versionen auf iPad/Mac prüfen – besonders die Mehrseiten-Struktur (aus der einseitigen Hülle abgeleitet, nur strukturell getestet).
- [ ] „Dicke“ an echten GoodNotes-Stiften auf einem iPad visuell abgleichen (Umrechnung über die Bezugsgröße 28 px ist eine begründete Annahme).
- [ ] Vorschau und Pinch-Zoom auf einem echten iPad in Safari bestätigen (hier nur in Chromium mit simulierten Touch-Ereignissen geprüft; WebKit war nicht verfügbar).
- [ ] Echter Apple Pencil und Safari auf iPad/iPhone (bisher nur simulierte Touch-Eingaben in Chromium), Teilen-Menü und „mehrere Downloads zulassen“.
- [ ] Ältere Dokumente mit Zeilen-/Zeichenabstand, Breite, Neigung oder Drehung werden ohne diese Werte gesetzt; ihre Bilder und Formen sind nicht mehr verschiebbar.
- [ ] Zeichen in der Ersatzschrift stehen im GoodNotes-Export auf dem Papier und sind dort nicht radierbar oder umfärbbar. Echte Tinte dafür bräuchte eine eigene Strich-Glyphenquelle.
- [ ] Die Ersatzschrift für Zeichen außerhalb von Caveat kommt vom System. Fehlt dort jede passende Schrift, kann der Browser ein Ersatzkästchen zeigen; geprüft wurde nur Chromium unter Linux.
- [ ] Sehr viele Seiten in einem GoodNotes-Notizbuch halten alle Papier-PDFs bis zum Packen im Speicher (bei 300 dpi und Hunderten Seiten auf iPads relevant).
- [ ] Mehrere Tabs: Es gibt eine Warnung, aber keine Zusammenführung. Eine echte Sperre (Web Locks API) oder ein Abgleich wäre robuster.
- [ ] Editor-Leistung: Jede Änderung klont das ganze Dokument (auch eingebettete Bilder). Bei sehr großen Dokumenten wäre strukturelles Teilen der Seiten schneller.
- [ ] Startbundle (`index-*.js`) liegt mit ca. 587 kB (gzip ca. 196 kB) über der Vite-Warnschwelle von 500 kB; weitere Aufteilung (z. B. Übersicht/Dokumente verzögert laden) möglich.
- [ ] Ungenutzte Reste der Projektvorlage (`client/src/components/`, `contexts/`, `hooks/`, `lib/`, `_core/`) und viele ungenutzte Abhängigkeiten könnten entfernt werden.
- [ ] Server-Infrastruktur (Express, tRPC, AWS-SDK, MySQL, axios) enthält laut `pnpm audit` bekannte Schwachstellen. Sie wird von der statischen App nicht ausgeliefert; vor einer Aktivierung aktualisieren oder entfernen.
- [ ] Einstellungen (Standardschrift, Darstellung, Tarif) sind nicht Teil der Sicherungsdatei.
