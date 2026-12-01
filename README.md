# Scriptly Studio

Ein deutschsprachiges, lokal speicherndes Papier- und Handschriftatelier. React 19, TypeScript und Vite; die vorhandene Express/tRPC/Drizzle-Infrastruktur bleibt als kompatible Grundlage für spätere Serverfunktionen erhalten, wird von der Anwendung jedoch nicht benötigt. Es gibt keine Anmeldung, keine Benutzerkonten und keine Cloud-Synchronisierung.

## Starten

Node.js 22 oder neuer und pnpm 10.18.0 verwenden. `pnpm install --frozen-lockfile` installiert die gebundenen Abhängigkeiten. `pnpm dev:static` startet das Studio auf Port 3000. Der Port kann außerhalb der verwalteten Vorschau mit der Umgebungsvariable `PORT` gesetzt werden.

`pnpm build:static` erzeugt die statische Website unter `dist/public`. `pnpm check` führt die TypeScript-Prüfung aus; `SCRIPTLY_FONT_BACKUP=/pfad/Sicherung.json node tests/real-font-workflow.mjs` prüft das Scriptly Format im Browser mit einer echten, eigenen Handschrift; `pnpm test` startet alle Modul- und Infrastrukturtests. Für einen lokalen Produktionsblick nach dem Build: `pnpm exec vite preview --host 0.0.0.0 --port 3000 --strictPort`.

Die Befehle `pnpm dev`, `pnpm build` und `pnpm start` beziehen sich auf die vorbereitete Express-Infrastruktur. Für diese lokale Anwendung sind die statischen Befehle empfohlen; Server- und Datenbankdienste sind nicht aktiviert.

## Funktionsumfang auf einen Blick

| Bereich | Stand |
| --- | --- |
| Speicherung | Lokal: IndexedDB (Arbeitsbereich) und localStorage (Einstellungen, Tarif, Zeitpunkt der letzten Sicherung) |
| Cloud-Synchronisierung, Konten | Nicht vorhanden |
| Export | GoodNotes (`.goodnotes`, alle Seiten in einem Notizbuch), PNG, JPEG |
| PDF-Export | Nicht vorhanden (siehe unten) |
| Mehrseitiger Text | Das Dokument wird aus seinem Inhalt aufgebaut und bei jeder Änderung von Inhalt, Schrift, Farbe, Größe, Ausrichtung oder Papier automatisch neu auf so viele Seiten wie nötig verteilt. |
| OpenType-Varianten/Ligaturen | Nicht vorhanden; die OTF-Datei enthält je Zeichen eine Variante |
| Fehlende Zeichen der Handschrift | Vor dem Erstellen und Exportieren angezeigt, mit Sprung zum Ergänzen; bis dahin aus eigenen Zeichen zusammengesetzt (ä, ², ½ …), mit dem Stift nachgezeichnet (Rechenzeichen, Pfeile, Klammern …) oder in einer Ersatzschrift |
| Scriptly Format (SF 1.0) | Eigenes Textformat für KI-Ausgaben mit Formatierungen, Mathematik, Tabellen, Zahlenstrahlen und Koordinatensystemen; siehe `docs/scriptly-format.md` |
| Abo | Demo mit simuliertem Test-Checkout, keine echten Zahlungen |

## Dokumente automatisch auf Papier setzen

Über „Neues Dokument“ öffnet sich der Generator. Dort werden Dokumentname, Inhalt, Handschrift, Farbe, Größe, Ausrichtung und Blatt gewählt. „KI-Prompt kopieren“ legt die Anleitung für das Scriptly Format in die Zwischenablage; die Antwort einer KI wird einfach ins Inhaltsfeld eingefügt und automatisch erkannt (Hinweise zu fehlerhaften Markierungen erscheinen mit Zeilennummer direkt darunter). Vor dem Erstellen prüft Scriptly, welche Zeichen in der gewählten Handschrift fehlen (siehe unten).

Das Layout (`sf/layout.ts`) setzt jede Zeile mit ihrer Grundlinie genau auf eine Schreiblinie. Ist eine Zeile höher als ein Linienabstand – große Schrift, Überschrift, Bruch, Tabelle, Koordinatensystem –, belegt sie ganze weitere Linien; die Schrift wird also wirklich größer oder kleiner, die Linienstruktur bleibt. Umbrochen wird an Wortgrenzen, nur zu lange Wörter innerhalb des Wortes. Die Seiten (`document-builder.ts`) entstehen an Zeilengrenzen; jede Seite speichert genau ihren Teil als SF-Text in einem fest platzierten Textblock, kein Zeichen geht verloren oder wird doppelt. Mehr als 2000 Seiten werden abgelehnt statt gekürzt; das Seitenlimit des Tarifs wird gemeldet, ohne den Inhalt zu verwerfen.

## Bedienung

Unter „Schrift erstellen“ lassen sich 90 Groß-/Kleinbuchstaben, Zahlen, deutsche Sonderzeichen, Satzzeichen und Symbole zeichnen. Maus, Finger und Stift werden über Pointer-Ereignisse unterstützt; Stiftdruck verändert die Strichbreite. Stift, Strichradierer, Hilfslinien und Rückgängig/Wiederholen sind echte Zeichenwerkzeuge. Striche werden nach jeder Geste gespeichert, der Schriftname ebenfalls automatisch. Pro Zeichen sind je nach Tarif eine (Free) oder bis zu drei Varianten (Pro/Lifetime) möglich.

Der OTF-Download erstellt eine echte, installierbare OpenType-Schrift mit geschlossenen Konturen und Unicode-Zuordnung. Fehlende Zeichen sind sichtbar. In die OTF-Datei wird je Zeichen eine Variante geschrieben: die erste, oder, falls diese leer ist, die erste gezeichnete. In Dokumenten (Vorschau, PNG/JPEG und GoodNotes) wechseln sich wiederholte Buchstaben dagegen über alle gezeichneten Varianten ab. Kontextabhängige OpenType-Varianten (`calt`, Ligaturen) gibt es nicht.

Die Einstellung „Dicke“ verwendet die Werte von GoodNotes-Stiften (Millimeter in 0,05er-Schritten, 0,10–1,50, Standard 0,35). Gespeichert werden Striche in Zeicheneinheiten (400 je Geviert); umgerechnet wird bei der Bezugsgröße 28 px (Standardgröße, 1 Geviert = 7,41 mm), bei der die Schrift eine 6-mm-Lineatur füllt. Bei anderen Schriftgrößen wächst der Stift mit den Buchstaben. Die Gruppe „Mathe“ enthält Rechenzeichen, Hochzahlen, Wurzel, π, griechische Buchstaben und Klammern.

Im Editor wird die Gestaltung nicht mehr nachträglich an einzelnen Elementen vorgenommen. Der Text liegt fest auf dem Papier; es gibt kein Verschieben, Skalieren, Drehen oder Positionieren mehr. Für das ganze Dokument bleiben: Inhalt (Änderungen bauen das Dokument nach kurzer Tipp-Pause automatisch neu auf, „Text übernehmen“ sofort), Schrift, Farbe, Größe, Ausrichtung (links, mittig, rechts) und Papier (gilt für alle Seiten). Zeilenabstand, Wort- und Zeichenabstand, Zeichenbreite, Neigung, Fett/Kursiv als Schalter, Position und Fixierung sind entfernt; Fett, Kursiv und weitere Formatierungen kommen aus dem Scriptly Format. „Seite hinzufügen“ hängt einen Seitenumbruch an den Inhalt an. Alle Änderungen sind rückgängig zu machen. Ältere Dokumente ohne gespeicherten Inhalt werden unverändert angezeigt; beim ersten Bearbeiten wird ihr Text (Seiten in Reihenfolge) als Inhalt übernommen, Bilder und Formen bleiben auf ihrer Seite.

Die Papieransicht lässt sich von 50 % bis 400 % zoomen: mit den Knöpfen über dem Blatt, Strg/Cmd + Mausrad bzw. Trackpad-Zoom (der Punkt unter dem Zeiger bleibt stehen) und Strg/Cmd +, −, 0. Jede Vorschau wird in der Auflösung gezeichnet, in der sie gerade zu sehen ist (CSS-Breite × Geräte-Pixelverhältnis, in Viertelschritten, höchstens 16 Millionen Pixel je Seite); die Hauptansicht bleibt so bei jeder Zoomstufe scharf, Seitenminiaturen bleiben klein und schnell.

Im Papier-Studio gibt es drei Standardblätter (liniert, punktiert, kariert) unter `client/public/papers/`. Ihre Textraster sind in `types.ts` (`builtInSheets`) eingemessen. Eigene Blätter werden als PNG, JPEG oder WebP (höchstens 8 MB) hochgeladen; Linienabstand und erste Linie werden automatisch erkannt (`sheet-detect.ts`) und lassen sich an einem Vorschautext feinjustieren. Gespeichert werden nur hochgeladene Blätter, deren Raster eingestellt oder bestätigt wurde.

## Abo (Demo)

Unter „Abo“ gibt es die Pläne Free, Pro (monatlich 4,99 €, jährlich 39,99 €) und Lifetime (einmalig 89 €) mit einem reinen Test-Checkout: Google Play (Test), Kreditkarte (Test, feste Testkarte) und PayPal (Test). Nach der Bestätigung wird die Zahlung simuliert und eine Erfolgsseite mit Test-Belegnummer (`TEST-…`) angezeigt. Es werden keine Zahlungsdaten abgefragt und nichts abgebucht.

Free: 1 eigene Handschrift, 1 Variante pro Zeichen, 1 eigenes Blatt, höchstens 3 Seiten pro Dokument, GoodNotes in bis zu 150 dpi. Pro und Lifetime heben diese Grenzen auf und schalten 300 dpi sowie PNG/JPEG frei. Als „bald verfügbar“ markierte Funktionen existieren noch nicht.

**Wichtig:** Der gewählte Tarif liegt nur in localStorage dieses Browsers. Das ist für die Demo ausreichend, aber keine Zahlungsbestätigung und lässt sich lokal verändern. Für ein echtes Bezahlsystem muss die Freischaltung durch eine serverseitig geprüfte Kaufbestätigung (z. B. Google-Play-Billing-Beleg oder Zahlungsanbieter-Webhook) ersetzt werden.

## Export

GoodNotes, PNG und JPEG verwenden denselben Canvas-Renderer wie die Vorschau. 96, 150 und 300 dpi sind wählbar (300 dpi nur Pro/Lifetime), innerhalb eines Sicherheitslimits von 16 Millionen Pixeln und 8192 Pixeln Kantenlänge pro Seite. Alle Seiten, die aktuelle Seite oder eine Auswahl wie „1, 3–5“ sind möglich.

PNG/JPEG: Jede gewählte Seite wird nacheinander gerendert, kodiert und einzeln heruntergeladen (`Name-seite-01.png` …), mit kurzer Pause zwischen den Downloads. Es liegt immer nur eine Seite in voller Auflösung im Speicher. Schlägt eine Seite fehl, nennt die Meldung die Seitenzahl und wie viele Seiten davor bereits gespeichert wurden; leere Dateien entstehen nicht.

Einen PDF-Export gibt es nicht. Intern erzeugt der GoodNotes-Export für das Papier jeder Seite eine PDF-Anlage innerhalb des Notizbuchs (siehe unten); diese wird nie als eigene Datei ausgegeben.

## GoodNotes-Export (.goodnotes)

Das Format „GoodNotes“ erzeugt ausschließlich native GoodNotes-Notizbücher mit der Endung `.goodnotes` – und zwar **eine** Datei mit allen gewählten Seiten in der richtigen Reihenfolge. Alles, was in der eigenen Handschrift geschrieben oder von Scriptly mit dem Stift gezeichnet wird (Buchstaben, zusammengesetzte Zeichen, nachgezeichnete Rechenzeichen, Bruchstriche, Wurzeln, Tabellenlinien, Achsen, Graphen), ist echte GoodNotes-Tinte und lässt sich radieren, mit dem Lasso auswählen und umfärben. Nur Zeichen ohne jede Handschrift- oder Stiftform (z. B. `%` oder `©`, solange sie nicht gezeichnet sind) stehen in der Ersatzschrift auf dem Papier der Seite, an genau der Position wie in der Vorschau; ebenso Textmarker-Hinterlegungen. Seiten, die nicht A4 hochkant sind, werden auf A4 eingepasst. Auf iPad/iPhone öffnet sich das Teilen-Menü, sonst wird die Datei heruntergeladen.

## Fehlende Zeichen

Vor dem Erstellen eines Dokuments und vor dem Export ermittelt Scriptly aus dem tatsächlichen Layout, welche Zeichen in der Handschrift nicht gezeichnet sind. Ein Fenster zeigt sie, gruppiert danach, wie sie vorerst geschrieben würden: aus eigenen Zeichen zusammengesetzt (Umlaute und Akzente als Grundbuchstabe mit gezeichnetem Zeichen, ², ₂, ½, ß als ss, … als ...), mit dem Stift nachgezeichnet (+ − × ÷ · = ≠ ≈ < > ≤ ≥ ± ° ∞ √ π Δ Σ Π, Pfeile, Klammern, Satzzeichen und mehr) oder in der Ersatzschrift. „Zeichen jetzt ergänzen“ öffnet die Handschrift mit einer Gruppe „Fehlende Zeichen“; bereits gezeichnete Zeichen bleiben unverändert. „Zurück zum Dokument“ führt zum Generator (Entwurf mit allen Einstellungen bleibt erhalten) bzw. zum Dokument, das mit den neuen Zeichen automatisch neu aufgebaut wird. „Trotzdem erstellen/exportieren“ verwendet die beschriebene Ersatzdarstellung.

Technik: GoodNotes veröffentlicht keine Spezifikation. Der Schreiber (`goodnotes-format.ts`) ist eine Portierung von [Inkly](https://github.com/Benspiel/Inkly) (MIT, © 2026 Ben/Benspiel): Ein echtes, leeres GoodNotes-Notizbuch (`goodnotes-shell.ts`) dient als Hülle, alle IDs werden neu vergeben, die Striche kommen als Protobuf-Datensätze mit LZ4-gerahmten Punktdaten nach `notes/<ID>`, und das Blatt ersetzt die Papier-Anlage. Für mehrere Seiten werden genau die Datensätze, die in der Hülle eine Seite beschreiben (PDF-Anlage, Seite, Seiteneintrag mit Sortierschlüssel, Notizebene), sowie die Einträge in `index.notes.pb` und `index.attachments.pb` je Seite mit eigenen IDs kopiert; die Sortierschlüssel werden gleich lang hochgezählt, das Dokument und sein Autor bleiben gemeinsam. Diese Mehrseiten-Struktur ist aus der Hülle abgeleitet und strukturell getestet, aber noch nicht in einer echten GoodNotes-Installation geprüft. Weil das Format inoffiziell entschlüsselt ist, kann eine künftige GoodNotes-Version es ändern.

## Speicherung und Datenschutz

IndexedDB speichert Dokumente, Seiten, Elemente, Zeichnungen und Vorlagen als einen Arbeitsbereich. Einstellungen, der Demo-Tarif und der Zeitpunkt der letzten Sicherung liegen in localStorage. Änderungen werden nach 450 ms Schreibpause gespeichert; der Kopfbereich zeigt „Speichert …“, „Alle Änderungen gespeichert“ oder „Speichern fehlgeschlagen“. Beim Verlassen mit ungespeicherten Änderungen fragt der Browser nach, beim Wechsel in den Hintergrund wird sofort gespeichert.

Schlägt das Speichern fehl, erscheint eine einzige, verständliche Meldung (voller Speicher, Speicher nicht erreichbar oder allgemein) mit „Erneut versuchen“. Scriptly versucht es automatisch nach 2, 5, 15 und 30 Sekunden erneut; ein Klick auf die Statusanzeige oder die Meldung startet einen manuellen Versuch. Bricht der Browser die Datenbankverbindung ab, wird sie neu aufgebaut. Gespeicherte Arbeitsbereiche mit fehlenden Teilstrukturen werden beim Laden ergänzt, nie verworfen; ein unlesbarer Speicherinhalt führt zur Fehleransicht statt zu einem leeren Atelier, das ihn überschreiben würde. Speichert Scriptly in einem zweiten Tab, warnt der erste Tab mit „Neu laden“, damit keine Änderungen überschrieben werden.

Daten sind an Browser und Website-Ursprung gebunden. Browserdatenlöschung, privater Modus, ein anderer Browser oder ein anderes Gerät können sie unzugänglich machen. Regelmäßige Sicherungen unter „Einstellungen“ sind daher wichtig. Die Einstellungen zeigen, wann auf diesem Gerät zuletzt eine Sicherung heruntergeladen wurde; die Übersicht erinnert dezent, wenn eigene Arbeit existiert und noch keine oder nur eine über 14 Tage alte Sicherung vorliegt.

Sicherungsdateien sind versionierte JSON-Dateien mit Struktur- und Wertevalidierung (`backup.ts`). Sie enthalten Dokumente, Schriften und Vorlagen, nicht die Einstellungen. Vor dem Herunterladen wird geprüft, ob die Sicherung wiederherstellbar wäre; andernfalls nennt eine Meldung die Fundstelle. Eine Wiederherstellung prüft die Datei vollständig, bevor sie nach ausdrücklicher Bestätigung die lokalen Daten ersetzt. Ungültige Dateien und Schreibfehler lassen die bestehenden Daten unverändert und werden unterschiedlich gemeldet. Sicherungen sind auf 30 MB begrenzt.

## Struktur und Anpassung

`client/src/studio/types.ts` bündelt die Modelle. `store.tsx` und `storage.ts` verwalten Zustand und Persistenz, `backup.ts` und `backup-reminder.ts` Sicherungen. `FontStudio.tsx` und `font-engine.ts` erzeugen Schriften. `Editor.tsx`, `render.ts`, `PaperPreview.tsx` und `ExportDialog.tsx` teilen sich Layout und Ausgabe. `PaperStudio.tsx` und `PaperControls.tsx` verwalten Blätter. `Subscription.tsx` und `plan.ts` enthalten die Abo-Demo. Deutsche Texte liegen zentral unter `client/src/studio/locales/`; Styling liegt in `index.css` und bereichsspezifischen CSS-Dateien.

Die Wortmarke lässt sich in `studio/components.tsx` austauschen, Titel und Sprachtexte in `locales/app.ts` und `client/index.html`. `client/public/favicon.svg` enthält das austauschbare Markenzeichen; `app.config.ts` enthält das verwaltete Projektlogo.

## Browser-Funktionstests

Die Abläufe nutzen Playwright 1.64.1. Fehlt dessen Browser, installiert `pnpm exec playwright install chromium` ihn; alternativ zeigt `PLAYWRIGHT_CHROMIUM_PATH` auf ein vorhandenes Chromium. Für die Bildprüfung wird `python3` mit Pillow benötigt.

1. `pnpm dev:static` starten.
2. `node tests/core-workflow.mjs`: Schrift zeichnen, speichern, wieder öffnen, OTF prüfen; Dokument über den Generator erstellen; Text bearbeiten und formatieren; Undo/Redo; Verschieben; Überlauf und Fortsetzung; Seiten hinzufügen, Papier wechseln, umsortieren, Seitenlimit; Wiederöffnen mit identischer Geometrie; GoodNotes-Export (Regression); vollständiger Test-Kauf mit allen drei Zahlungsarten; PNG/JPEG mit Pixelmaßen; Sicherung; Dunkelmodus; mobile Navigation.
3. `node tests/edge-workflow.mjs` (nutzt die Sicherung aus Schritt 2): ungültige, fremde und manipulierte Sicherungen, abgebrochene und bestätigte Wiederherstellung, GoodNotes-Tinte, simulierter voller Speicher mit automatischer Wiederholung, simulierte Exportfehler, zweiter Tab, nicht wiederherstellbare Sicherung, Dunkelmodus.
4. Nach `pnpm build:static`: `node tests/production-check.mjs` prüft den gebauten Stand in einem kurzlebigen Vorschauserver.

5. `node tests/text-and-ink-workflow.mjs`: zwölf Seitenaufteilungs-Szenarien mit eigener Handschrift und echter Messung (jede Seite wird gerendert und muss genau ihren Text zeigen), Generator mit 2000 Wörtern, Editor-Fortsetzung einzeln und automatisch, Seitenkante, Seitenlimit, sowie GoodNotes-Export mit fehlenden Sonderzeichen (Tinte pro Zeichen, Ersatzschrift an gleicher Position, keine leeren Kästchen, ZIP-Struktur und Strichanzahl in der Datei).

Ein anderer Server lässt sich mit `SCRIPTLY_URL` angeben. In Umgebungen ohne UTF-8-Locale verwirft Chromium Download-Namen mit Umlauten (Ergebnis „download“); dann `LANG=C.UTF-8` setzen. Ergebnisse und erzeugte Dateien liegen unter `artifacts/` und werden nicht versioniert.

## Schriften und Textblöcke

Schriften haben keine eigenen Einstellungen (Größe, Grundlinie, Abstände, Breite, Neigung, Glättung); gespeicherte Altwerte werden ignoriert. Jede Schrift wird gleich gebaut: Jedes Zeichen wird eng auf seine Tinte zugeschnitten, mit 0,04 Geviert Rand je Seite. Größe, Zeichenabstand, Wortabstand, Zeichenbreite und Neigung stellt man pro Textblock im Dokument ein. Beim Zeichnen zeigen eine blasse Vorlage sowie Ober-, Mittel-, Grund-, Unterlinie und zwei „Breite“-Linien, wie groß und breit ein Zeichen werden soll; die Stiftstärke ist frei zwischen 1 und 30 einstellbar.
