# Testbericht Scriptly Studio

> **Historischer Bericht (21.11.2026, Code-Stand `e7bf0fb`).** Er beschreibt den Stand **vor** den Arbeitsrunden 1–5. Viele Befunde wurden in Runde 1 behoben (siehe [`ABSCHLUSSBERICHT.md`](ABSCHLUSSBERICHT.md), Abschnitt „Runde 1 – A. Behobene Probleme“), andere betreffen Funktionen, die es inzwischen nicht mehr gibt (Fixierung, Verschieben, „Auf neuer Seite fortsetzen“, eine `.goodnotes`-Datei pro Seite). Für den aktuellen Stand gelten [`README.md`](README.md) und [`TODO.md`](TODO.md).

Stand: 21. November 2026, Code-Stand `e7bf0fb`.

Fünf Test-Agenten haben die ganze Website im Browser durchgespielt (Chromium, Playwright), ohne den Code zu ändern. Jeder Fehler unten wurde tatsächlich nachgestellt; „unsicher“ heißt, dass der Fehler nur teilweise belegt ist oder gewollt sein könnte.

| Tester | Bereich |
| --- | --- |
| T1 | Schriften: Schrift-Editor, Zeichnen, Radierer, Varianten, Ansichtsgröße, Galerie, OTF |
| T2 | Dokumente: Liste, „Neues Dokument“, Editor, Seiten, Fixierung |
| T3 | Papier-Studio, Vorlagen, Blattauswahl |
| T4 | Export (GoodNotes, PNG, JPEG) und Abo |
| T5 | Ganze Website: Navigation, Neuladen, Einstellungen, Sicherung, Dunkelmodus, Handy/Tablet, Barrierefreiheit, Texte |

## Zusammenfassung

- **Keine Abstürze**, auf keiner Seite JavaScript- oder Konsolenfehler, keine kaputten Bilder oder Schriften.
- **72 Befunde** nach Zusammenführen doppelter Meldungen: 8 Hoch, 22 Mittel (davon 1 unsicher), 42 Niedrig. Kritisch (App unbenutzbar) war nichts.
- Das Neuladen jeder Unterseite (Handy wacht auf) funktioniert, die Seite bleibt erhalten.
- Der Export bietet nur noch GoodNotes, PNG und JPEG; PDF taucht nirgends auf. Die `.goodnotes`-Dateien sind gültig aufgebaut. **Ob GoodNotes sie annimmt, konnte keiner der Tester prüfen** (dafür braucht es die GoodNotes-App).

---

## Hoch

### H1 – Zwei offene Tabs: eine Schrift geht ohne Hinweis verloren (T1)
- **Wo:** Schrift-Editor, betrifft den ganzen Speicher.
- **Schritte:** Zwei Tabs mit „Neue Schrift“ öffnen. In Tab 1 Namen und einen Strich, in Tab 2 Namen und einen Strich. Dann „Meine Schriften“ öffnen.
- **Erwartet:** Beide Schriften sind da oder es kommt eine Warnung.
- **Tatsächlich:** Nur die Schrift aus Tab 2 ist da. Der jeweils letzte Tab überschreibt den ganzen gespeicherten Stand. Nebenbei lässt sich so kurz das Free-Limit von einer Schrift umgehen.

### H2 – „Auf neuer Seite fortsetzen“ umgeht das Seitenlimit im Free-Plan (T2, T4)
- **Wo:** Dokument-Editor.
- **Schritte:** Free-Plan, Dokument mit 3 Seiten. Viel Text in einen Block übernehmen, „Auf neuer Seite fortsetzen“ klicken (auch mehrmals).
- **Tatsächlich:** Es entstehen Seite 4, 5 … ohne Hinweis; „Seite hinzufügen“ und „Duplizieren“ sind dagegen korrekt gesperrt.

### H3 – Linienerkennung liegt bei dünnen Linien weit daneben und meldet trotzdem „erkannt“ (T3)
- **Wo:** Papier-Studio, Upload.
- **Schritte:** Ein Blatt mit dünnen Linien hochladen (2-px-Linien im Abstand 8 mm, oder 5-mm-Karo mit 1-px-Linien).
- **Tatsächlich:** Erkannt werden 9,59 mm statt 8,0 mm bzw. 7,91 mm statt 5,0 mm. Die Meldung sagt „Linienabstand erkannt“, die Schrift rutscht ab der 2.–3. Zeile von den Linien.
- **Ursache laut Messung:** Beim Verkleinern auf 360 px gehen einzelne dünne Linien verloren; die Lücken verfälschen den Abstand. Die drei Standardblätter werden dagegen sehr genau erkannt.

### H4 – Großes eigenes Blatt als Standard verhindert das Speichern aller Einstellungen (T3)
- **Wo:** Einstellungen.
- **Schritte:** Pro-Plan, ein Bild von ca. 8 MB als Blatt speichern, in den Einstellungen als Standardblatt wählen, danach z. B. Hell/Dunkel umschalten und neu laden.
- **Tatsächlich:** Meldung „Einstellungen konnten nicht gespeichert werden“, weil das ganze Bild im kleinen Browser-Speicher (localStorage) landet. Ab dann geht jede Einstellungsänderung verloren; nach dem Neuladen ist wieder „Liniert“ Standard, obwohl „Riesig“ angezeigt wurde. Ein 3,7-MB-Bild klappt noch.

### H5 – Seitenleiste unten nicht erreichbar (T5)
- **Wo:** Alle Seiten.
- **Schritte:** Fenster niedriger als ca. 770 px (z. B. 1280×600, Handy quer 844×390).
- **Tatsächlich:** Die Seitenleiste ist fest und lässt sich nicht scrollen; „Einstellungen“ und „Hilfe & erste Schritte“ liegen unterhalb des Bildschirms.

### H6 – „Standardeinstellungen wiederherstellen“ löscht das Abo (T5)
- **Wo:** Einstellungen.
- **Schritte:** Pro per Test-Checkout kaufen, dann in den Einstellungen zurücksetzen.
- **Tatsächlich:** Der Plan ist wieder Free; die Abo-Seite zeigt sogar „Free (jährlich)“.

### H7 – Dunkelmodus: aktive Elemente kaum lesbar (T5)
- **Wo:** Mehrere Seiten im Dunkelmodus.
- **Tatsächlich:** Text in der Akzentfarbe hat nur einen Kontrast von 1,35–1,9 : 1 (nötig sind 4,5 : 1). Betroffen: „Deine Handschrift“ auf der Übersicht, die Überschrift bei „Neues Dokument“, der aktive Schalter „Jährlich“ im Abo, aktive Zeichengruppe und „Stift“ im Schrift-Editor, „Seite 1“ im Editor. Man erkennt nicht, was ausgewählt ist.

### H8 – Ein einziges fehlendes Zeichen macht die ganze Seite in GoodNotes unradierbar (T4)
- **Wo:** GoodNotes-Export. Eingestuft von T4 als Mittel; hier Hoch, weil es den Kernnutzen des Exports betrifft.
- **Schritte:** Text mit einem Zeichen, das in der Handschrift nicht gezeichnet ist (z. B. Punkt, Komma, Ziffer), als GoodNotes exportieren.
- **Tatsächlich:** Der ganze Textblock landet im Papierbild, die Datei hat 0 Striche. Weil „Neues Dokument“ pro Seite einen einzigen Block anlegt, ist so meist die ganze Seite nicht radierbar. Der Hinweis kommt erst nach dem Export.

---

## Mittel

| Nr. | Bereich | Fehler | Gefunden von |
| --- | --- | --- | --- |
| M1 | Schrift-Editor | **Sofort neu laden verliert den letzten Strich.** Bei einer brandneuen Schrift steht danach „Diese Schrift ist nicht mehr verfügbar … in einem anderen Tab gelöscht“, was nicht stimmt. Gespeichert wird erst nach 450 ms; passiert nur, wenn man die Browser-Warnung „Seite verlassen?“ bestätigt. Beim schnellen Wechseln zwischen Zeichen (250 ms) wurden in einem Lauf nur 2 von 6 Zeichen gespeichert (unsicher). | T1, T2 |
| M2 | Schrift-Editor | **Zeichen nur in Variante 2 gezeichnet:** Fortschritt und Galerie zählen es als fertig, die Zelle zeigt „Noch offen“, und in der OTF-Datei fehlt das Zeichen. | T1 |
| M3 | Schrift-Editor | **Schriftprobe trennt Wörter mitten im Wort** („Handsc / hrift“), weil jeder Buchstabe ein eigenes Element ist. | T1 |
| M4 | Schrift-Editor, Handy | Das Zeichenraster liegt ca. 900 px unter der Zeichenfläche; für jeden Zeichenwechsel muss man hin und her scrollen. Es gibt keinen „Nächstes Zeichen“-Knopf. | T1 |
| M5 | Dokument-Editor | **Kopfzeile überlappt** bei 1280–1440 px: „Alle Änderungen werden lokal gespeichert.“ bricht auf 4 Zeilen um und liegt über dem Titel, „Rückgängig“ verdeckt lange Titel. | T2, T4, T5 |
| M6 | Dokument-Editor | Fortgesetzter Text ragt über den unteren Blattrand (letzte Zeile halb abgeschnitten) und beginnt bei y = 90 statt auf der ersten Linie. | T2 |
| M7 | Dokument-Editor | „Seite bearbeiten“ in der Ansicht „Alle Seiten“ ist kaum lesbar (hell auf hell) und wirkt deaktiviert. | T2 |
| M8 | Dokument-Editor | Rückgängig nach einer Zahlenänderung braucht 3 Klicks (Tippen, Enter und Verlassen des Felds legen je einen Schritt an). | T2 |
| M9 | Dokument-Editor | Blatt wechseln setzt vorhandenen Text nicht auf die neuen Linien (bis ±3 mm daneben), ohne Hinweis. | T3 |
| M10 | Papier-Studio | Unbekannte oder gelöschte Blatt-Adresse zeigt still „Liniert“; der vorhandene Text „Dieses Blatt gibt es nicht mehr“ erscheint nie. | T3, T5 |
| M11 | Papier-Studio | „Dokument mit diesem Blatt“ bei ungespeichertem Upload zeigt eine unpassende Meldung über das Raster, auch wenn das Raster schon bestätigt ist; gemeint wäre „Speichere das Blatt zuerst“. | T3 |
| M12 | Papier-Studio | Ungespeicherter Upload und ungespeicherte Rasteränderungen gehen beim Wechseln oder Verlassen ohne Rückfrage verloren. | T3 |
| M13 | Papier-Studio, Handy/Tablet | Beim Einstellen des Rasters ist die Vorschau nicht sichtbar (Regler ca. 1300 px tiefer). | T3 |
| M14 | Übersicht | Die Kacheln „Punktiert“ und „Kariert“ unter „Dein Lieblingspapier“ öffnen „Neues Dokument“ trotzdem mit „Liniert“. | T5 |
| M15 | Neues Dokument | Standard-Schriftgröße außerhalb 22–36 px (z. B. 60): Die Auswahl zeigt „22 px“, das Dokument bekommt aber 60 px. | T5 |
| M16 | Dokument nicht gefunden | Der Knopf heißt „Seite hinzufügen“ und legt ungewollt ein neues leeres Dokument an. | T2, T5 |
| M17 | GoodNotes-Export | Querformat- und Nicht-A4-Blätter werden auf A4 hoch verkleinert (z. B. 70,7 %) mit großen weißen Rändern; der Dialog sagt das nicht. | T4 |
| M18 | Abo | Bei aktivem Lifetime-Plan lässt sich Pro ohne Warnung kaufen und überschreibt Lifetime. | T4 |

Weitere Mittel-Befunde zu Barrierefreiheit und Lesbarkeit (T5):
- Die ausgeblendete Seitenleiste bleibt per Tab-Taste erreichbar (10–11 unsichtbare Tab-Stopps auf dem Handy und im Schrift-Editor).
- Eine helle eigene Akzentfarbe macht im hellen Modus Texte unlesbar (Kontrast 1,12 : 1); es gibt keine Prüfung.
- Viel Text ist nur 6–10 px groß, das Grau liegt bei etwa 3,7 : 1 Kontrast.

Unsicher (T4): Die Striche in der `.goodnotes`-Datei sind laut Messung etwa 4,6-mal dünner als im Editor und im PNG. Wie GoodNotes dieses Breitenfeld auslegt, lässt sich nur in GoodNotes prüfen.

---

## Niedrig

**Schriften (T1)**
- Bestätigungsknopf im Umbenennen-Dialog heißt „Schrift gespeichert.“ statt „Speichern“.
- Duplizieren bei 80-Zeichen-Namen: „– Kopie“ wird abgeschnitten, zwei Karten heißen gleich.
- Galerie hat keinen OTF-Download (nur im Editor); der Text dafür ist angelegt, aber unbenutzt (unsicher, ob gewollt).
- „Zeichen gespeichert.“ erscheint bei leerem Entwurf, obwohl nichts gespeichert wird.
- Stiftstärke: Feld leeren + Enter setzt 1 statt den alten Wert; „2,5“ wird als „2.5“ angezeigt; Slider und Zahl runden unterschiedlich; nach dem Neuladen wieder 8 (unsicher, ob gewollt).
- Breiten-Hilfslinien bei schmalen Zeichen viel zu breit (beim „i“ 119 statt ca. 30 Einheiten).
- Schreibhinweise passen nicht überall: „Bauch“ bei l, t, f, k; bei ä, ö, ü, i, j liegen die Punkte über dem beschriebenen Band.
- Radierer-Tipp ins Leere legt einen leeren Rückgängig-Schritt an und löscht das Wiederholen.
- „Zur Schriftübersicht“ bricht auf zwei Zeilen um; Knöpfe auf der Limit-Seite ohne Abstand; Breadcrumb zeigt auch bei bestehender Schrift „Schrift erstellen“.
- Duplizieren im Free-Plan: Meldung nennt nicht, dass Free nur eine Schrift erlaubt.
- Dateiname mit Umlauten beim OTF-Download (unsicher, wahrscheinlich nur im Test-Browser).

**Dokumente (T2)**
- Fixierter Textblock lässt sich mit Entf/Rücktaste ohne Rückfrage löschen (Rückgängig hilft).
- Schrittanzeige 1–2–3 bei „Neues Dokument“ verrutscht; Schritte 2 und 3 werden nie aktiv.
- Favorit-Stern ändert „Zuletzt bearbeitet“, das Dokument springt nach oben.
- Suche ignoriert führende Leerzeichen nicht („  Alpha“ findet nichts).
- Umbenennen mit leerem Namen zeigt „höchstens 100 Zeichen“ statt „Name fehlt“.
- Große Schrift (36 px auf Punktiert): Zeilen sehr eng, Großbuchstaben stoßen an die Zeile darüber (unsicher, ob gewollt).
- Hochgeladenes Blatt: linker Rand fest 12 mm, Text läuft über einen Randstrich; Grundlinie ca. 1,5 mm über der Linie (unsicher).

**Papier-Studio (T3)**
- Zwei Blätter mit demselben Bild sind in den Einstellungen beide „aktiv“; „Neues Dokument“ wählt das falsche.
- Ein gelöschtes Blatt bleibt als Standardblatt gespeichert.
- Rasterfelder ohne Plausibilitätsprüfung: Ränder größer als das Blatt, Zeilenabstand bis 40 mm (Regler nur bis 20), erste Linie 0 schneidet die Zeile ab – alles speicherbar.
- Symbol im Knopf „Eigenes Blatt hochladen“ verschwindet bei 820–1024 px.
- „Eigenes Blatt hochladen“ auf /vorlagen öffnet keinen Dateidialog, sondern nur das Papier-Studio.
- Uneinheitlich „Papierstudio“, „Papier-Studio“, „Papieratelier“; lange Schriftnamen in der Auswahl abgeschnitten.
- Kariert-Upload: kleine Abweichung der Erkennung (ca. 0,35 mm über 50 Zeilen, unsicher).

**Export und Abo (T4)**
- Pro monatlich lässt sich nicht auf jährlich umstellen.
- Bei Lifetime → Free steht „Im Test endet das Abo sofort“, obwohl Lifetime kein Abo ist.
- Ungültige Seitenangaben (z. B. „1-2,4“ bei 3 Seiten) deaktivieren nur den Knopf; die Fehlermeldung erscheint nie.
- Dateinamen uneinheitlich: GoodNotes „Name (Seite 1).goodnotes“, PNG „Name-seite-01.png“; bei „Aktuelle Seite“ fehlt die Nummer; „Hallo.goodnotes“ wird zu „Hallo.goodnotes.goodnotes“.
- Meldung „GoodNotes-Datei gespeichert“ in der Einzahl auch bei mehreren Dateien; „1 Textblock/Textblöcke“ holprig.
- Export-Dialog merkt sich die Seitenauswahl; ein zweiter Export lieferte dadurch nur die Seiten 1 und 3.
- PNG/JPEG ohne dpi-Angabe in der Datei (druckt nicht in A4-Größe).
- Plan-Sperre (PNG, JPEG, 300 dpi) nur in der Oberfläche; per Skript umgehbar.
- Nach Pro → Free bleiben vorhandene Seiten und Blätter nutzbar (wohl gewollt), ein Hinweis fehlt aber außer bei Schriften.

**Ganze Website (T5)**
- Escape schließt weder Handy-Menü noch das Menü im Schrift-Editor.
- 404: kompletter Neuladen nach /404, Breadcrumb zeigt „Übersicht“, der Server antwortet mit Status 200.
- Ganzzahl-Feld Schriftgröße speichert 12,5 und zeigt 13.
- Sehr langer Name ohne Leerzeichen erzeugt auf dem Handy seitliches Scrollen.
- Barrierefreiheit: Zahlenfeld im Papier-Studio ohne Beschriftung; zwei „main“-Bereiche (Editor und Schrift-Editor); Navigation auf der Übersicht als Buttons statt Links; kein „Zum Inhalt springen“-Link; gleicher Seitentitel auf allen Seiten.
- Texte: Hilfe-Schritt 3 beschreibt Format/Farben/Muster, die das Papier-Studio nicht mehr hat; Hilfe-Schritt 4 nennt PNG/JPEG ohne Hinweis auf Pro; „Strg/⌘“ neben „Strg/Cmd“.
- Ein Editor-Hinweis nennt den Namen der entfernten Testschrift „Caveat“ (unsicher, nur im Quelltext gesehen).
- Die Sicherung enthält weder Einstellungen noch Abo-Status.

---

## Was funktioniert

- **Schriften:** Entwurf wird erst beim ersten Strich angelegt; Zeichnen mit Maus und Touch (Seite scrollt nicht mit); Radierer löscht nur die Stelle; Ansichtsgröße 50–160 % ändert nur die Anzeige, gespeicherte Punkte bleiben identisch; Varianten und Limits; Galerie mit echten Strichen; OTF-Datei gültig, auch mit Umlauten und Emoji im Namen.
- **Dokumente:** Nur eigene Schriften wählbar; ohne Schrift ein klarer Hinweis; Text sitzt auf Liniert, Kariert und Punktiert genau auf den Linien (±0,11 mm über alle Zeilen); gleichmäßige Buchstabenabstände; Fixierung, Eigenschaften, Wortabstand, Breite und Neigung; Seiten hinzufügen, duplizieren, verschieben, löschen; Free-Limits beim Erzeugen und Hinzufügen; alles bleibt nach Neuladen erhalten.
- **Papier-Studio:** Standardblätter gesperrt und korrekt; Upload-Prüfungen (Typ, Größe, kaputte Datei); Speichern erst nach Raster-Einstellung; Free-Limit; Löschen; Vorlagen-Seite.
- **Export und Abo:** Nur GoodNotes, PNG, JPEG; gültige `.goodnotes`-Dateien mit neuen IDs, eine Datei pro Seite, Striche liegen deckungsgleich auf dem Blatt; drei Varianten wechseln sich sichtbar ab; Preise und Test-Checkout mit allen drei Zahlungsarten; Plan bleibt nach Neuladen.
- **Ganze Website:** Alle 13 Routen bei Handy, Tablet und Desktop, hell und dunkel, ohne Fehler; Neuladen jeder Unterseite; Navigation, Einklappen, Hilfe-Fenster; Einstellungen wirken; Sicherung und Wiederherstellung inklusive Ablehnung ungültiger oder zu großer Dateien; sichtbare Fokusrahmen.

## Nicht getestet

- **Import in die echte GoodNotes-App** (radierbar, Strichbreite, Papier): braucht ein iPad oder einen Mac mit GoodNotes.
- Echter Apple Pencil (Druck) und Safari auf iPad/iPhone: getestet wurde nur mit simulierten Touch-Eingaben in Chromium.
- Das Teilen-Menü auf iPad/iPhone und die Browser-Abfrage „mehrere Downloads zulassen“.
- Der Produktions-Build auf einem echten Hosting-Anbieter.
