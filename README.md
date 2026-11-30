# Scriptly Studio

Ein deutschsprachiges, lokal speicherndes Papier- und Handschriftatelier. React 19, TypeScript und Vite; die vorhandene Express/tRPC/Drizzle-Infrastruktur bleibt als kompatible Grundlage für spätere Serverfunktionen erhalten, wird von der Anwendung jedoch nicht benötigt. Es gibt keine Anmeldung, keine Benutzerkonten und keine Cloud-Synchronisierung.

## Starten

Node.js 22 oder neuer und pnpm 10.18.0 verwenden. `pnpm install --frozen-lockfile` installiert die gebundenen Abhängigkeiten. `pnpm dev:static` startet das Studio auf Port 3000. Der Port kann außerhalb der verwalteten Vorschau mit der Umgebungsvariable `PORT` gesetzt werden.

`pnpm build:static` erzeugt die statische Website unter `dist/public`. `pnpm check` führt die TypeScript-Prüfung aus; `pnpm test` startet alle 65 Modul- und Infrastrukturtests. Für einen lokalen Produktionsblick nach dem Build: `pnpm exec vite preview --host 0.0.0.0 --port 3000 --strictPort`.

Die Befehle `pnpm dev`, `pnpm build` und `pnpm start` beziehen sich auf die vorbereitete Express-Infrastruktur. Für diese lokale Anwendung sind die statischen Befehle empfohlen; Server- und Datenbankdienste sind nicht aktiviert.

## Funktionsumfang auf einen Blick

| Bereich | Stand |
| --- | --- |
| Speicherung | Lokal: IndexedDB (Arbeitsbereich) und localStorage (Einstellungen, Tarif, Zeitpunkt der letzten Sicherung) |
| Cloud-Synchronisierung, Konten | Nicht vorhanden |
| Export | GoodNotes (`.goodnotes`, mehrseitig als ein Notizbuch pro Seite), PNG, JPEG |
| PDF-Export | Nicht vorhanden (siehe unten) |
| Mehrseitiger Text | Der Generator verteilt Text automatisch auf so viele Seiten wie nötig. Im Editor wird Überlauf angezeigt; auf Knopfdruck geht der Rest auf einer oder automatisch auf allen nötigen Folgeseiten weiter. Ein fortlaufender Live-Textfluss zwischen verketteten Blöcken existiert nicht. |
| OpenType-Varianten/Ligaturen | Nicht vorhanden; die OTF-Datei enthält je Zeichen eine Variante |
| Fehlende Zeichen der Handschrift | Werden einzeln in einer Ersatzschrift dargestellt; im GoodNotes-Export bleibt der übrige Text Tinte |
| Abo | Demo mit simuliertem Test-Checkout, keine echten Zahlungen |

## Dokumente automatisch auf Papier setzen

Über „Neues Dokument“ öffnet sich zuerst der blattfreie Generator. Dort werden Dokumentname, kompletter Text, Handschrift, Schriftfarbe, Größe und Blatt ausgewählt. Eine eigene Handschrift ist Voraussetzung. „Generieren“ verteilt den Text automatisch auf so viele Seiten wie nötig und öffnet anschließend den Editor. Geteilt wird an Wortgrenzen (nur Wörter, die breiter als die Zeile sind, werden innerhalb des Wortes umbrochen); Absätze und Zeilenumbrüche bleiben erhalten, Leerzeilen am Anfang einer neuen Seite entfallen. Die Aufteilung (`paginateText` in `render.ts`) misst mit der eigenen Handschrift und nutzt dieselbe Zeilenberechnung wie Vorschau und Export; keine Seite bleibt leer, kein Text geht verloren oder wird verdoppelt. Ein Text, der mehr als 2000 Seiten bräuchte, wird mit einer Meldung abgelehnt statt gekürzt. Der Textblock wird so gesetzt, dass jede Zeile auf einer Linie des Blatts sitzt (auch bei großen Schriftgrößen, deren Zeilenhöhe unter dem früheren Mindestwert von 0,7 lag), und ist zunächst auf dem Blatt fixiert („Fixierung lösen“ macht ihn verschiebbar).

## Bedienung

Unter „Schrift erstellen“ lassen sich 90 Groß-/Kleinbuchstaben, Zahlen, deutsche Sonderzeichen, Satzzeichen und Symbole zeichnen. Maus, Finger und Stift werden über Pointer-Ereignisse unterstützt; Stiftdruck verändert die Strichbreite. Stift, Strichradierer, Hilfslinien und Rückgängig/Wiederholen sind echte Zeichenwerkzeuge. Striche werden nach jeder Geste gespeichert, der Schriftname ebenfalls automatisch. Pro Zeichen sind je nach Tarif eine (Free) oder bis zu drei Varianten (Pro/Lifetime) möglich.

Der OTF-Download erstellt eine echte, installierbare OpenType-Schrift mit geschlossenen Konturen und Unicode-Zuordnung. Fehlende Zeichen sind sichtbar. In die OTF-Datei wird je Zeichen eine Variante geschrieben: die erste, oder, falls diese leer ist, die erste gezeichnete. In Dokumenten (Vorschau, PNG/JPEG und GoodNotes) wechseln sich wiederholte Buchstaben dagegen über alle gezeichneten Varianten ab. Kontextabhängige OpenType-Varianten (`calt`, Ligaturen) gibt es nicht.

Dokumente bestehen aus getrennten Seiten mit frei beweglichen und skalierbaren Elementen. Neue Textblöcke entstehen über den Generator; die frühere Werkzeugleiste zum Einfügen von Text, Überschriften, Listen, Bildern und Formen ist entfernt (siehe `docs/dokument-werkzeugleiste.md`). Bestehende Elemente dieser Typen werden weiterhin dargestellt und exportiert. Die Eigenschaften enthalten Schrift, Farbe, Größe, Zeilen-, Zeichen-, Wort- und Absatzabstand, Zeichenbreite, Neigung, Ausrichtung, Fett/Kursiv, Rotation, Position, Größe und Fixierung. Elemente lassen sich duplizieren und löschen, Seiten hinzufügen, kopieren, löschen und umsortieren; alle diese Schritte sind rückgängig zu machen.

Textüberlauf wird mit denselben Browser-Schriftmaßen und derselben Zeilenregel wie beim Zeichnen berechnet. Als übergelaufen gilt auch Text, dessen Zeilen unter die Seitenkante rutschen, selbst wenn der Block dort noch weitergeht. Jeder überlaufende Textblock der aktuellen Seite ist auf dem Blatt gestrichelt markiert; im ausgewählten Block nennt ein Hinweis die Zahl der nicht sichtbaren Zeichen. „Auf neuer Seite fortsetzen“ legt eine Folgeseite mit dem gesamten Rest an; „Automatisch auf N Folgeseiten verteilen“ legt so viele Seiten an, bis alles sichtbar ist. Folgeseiten übernehmen Papier und alle Textformate; auf Blättern mit Schreibraster beginnt der Text auf der ersten Schreiblinie. Geteilt wird der Originaltext, ohne Zeichen zu verlieren oder einzufügen; ein Schritt rückgängig stellt alles wieder her. Würde das Seitenlimit des Tarifs überschritten, bleibt der Text unverändert. Bestehende Textblöcke werden nie ungefragt verschoben oder verteilt, und es gibt keinen fortlaufenden Live-Textfluss zwischen Blöcken.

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

Das Format „GoodNotes“ erzeugt ausschließlich native GoodNotes-Notizbücher mit der Endung `.goodnotes`. Jedes Zeichen, das in der eigenen Handschrift gezeichnet ist, wird als echte GoodNotes-Tinte geschrieben und lässt sich in GoodNotes radieren, mit dem Lasso auswählen und umfärben. Fehlt einer Handschrift ein Zeichen (z. B. `✓`, `€`, `©`, Pfeile oder Klammern), wird nur dieses Zeichen in der Ersatzschrift auf das Papier der Seite gezeichnet, an exakt der Position, die es auch in der Vorschau hat; der übrige Block bleibt Tinte. Ersatzschrift ist zuerst Caveat (fügt sich in Handschrift ein), für Zeichen, die Caveat nicht hat, eine Symbolschrift des Systems (Segoe UI Symbol, Apple Symbols, Noto Sans Symbols, DejaVu Sans). Nur Textblöcke ohne ein einziges gezeichnetes Zeichen (z. B. eingebaute Schrift) stehen vollständig im Papier. Nach dem Export nennt ein Hinweis die ersetzten Zeichen. Es wird nie auf PDF, PNG oder JPEG ausgewichen.

Mehrseitige Dokumente: Pro Dokumentseite entsteht ein eigenes Notizbuch (`Name (Seite 1).goodnotes`, `Name (Seite 2).goodnotes`, …), weil die Notizbuch-Hülle genau eine Seite beschreibt. Seiten, die nicht A4 hochkant sind, werden auf A4 eingepasst. Auf iPad/iPhone öffnet sich das Teilen-Menü, sonst werden die Dateien heruntergeladen.

Technik: GoodNotes veröffentlicht keine Spezifikation. Der Schreiber (`goodnotes-format.ts`) ist eine Portierung von [Inkly](https://github.com/Benspiel/Inkly) (MIT, © 2026 Ben/Benspiel): Ein echtes, leeres GoodNotes-Notizbuch (`goodnotes-shell.ts`) dient als Hülle, alle IDs werden neu vergeben, die Striche kommen als Protobuf-Datensätze mit LZ4-gerahmten Punktdaten nach `notes/<ID>`, und das Blatt ersetzt die Papier-Anlage. Weil das Format inoffiziell entschlüsselt ist, kann eine künftige GoodNotes-Version es ändern.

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
