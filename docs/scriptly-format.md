# Scriptly Format (SF) 1.0

Das Scriptly Format ist die Textsprache, in der KI-Systeme (oder Menschen) Inhalte für Scriptly schreiben. Scriptly erkennt es automatisch im Inhaltsfeld und setzt es in Handschrift auf die Linien des Blatts. Der vollständige Prompt für KI-Systeme liegt in `client/src/studio/sf/prompt.ts` und wird über „KI-Prompt kopieren“ in die Zwischenablage gelegt.

## Grundregeln

- Markierungen beginnen **nur** mit `[[SF:` (öffnend) bzw. `[[/SF:` (schließend). Sternchen, Unterstriche, `#`, `|` oder einzelne eckige Klammern sind immer normaler Text.
- Öffnend: `[[SF:NAME attribut="wert"]]`, schließend: `[[/SF:NAME]]`, ohne Inhalt: `[[SF:NAME attribut="wert"/]]`.
- Kurzform mit Wert: `[[SF:FRAC:3/4]]`, `[[SF:ROOT:25]]`, `[[SF:POWER:2|3]]`, `[[SF:COORD:-5,5]]`.
- Werte mit Leerzeichen stehen in Anführungszeichen; `\"` und `\\` sind darin möglich.
- `\[[` schreibt ein wörtliches `[[`. `[[SF:LIT]] … [[/SF:LIT]]` übernimmt alles dazwischen als Text.
- Version: `[[SF:DOC version=1.0]] … [[/SF:DOC]]`. Gibt es einen DOC-Block, gilt nur sein Inhalt (Begleittext einer KI wird ignoriert und gemeldet).
- Zeilenumbrüche sind Zeilenumbrüche; eine Leerzeile ist eine leere Schreibzeile. Ein Zeilenumbruch direkt nach einem Block (Überschrift, Liste, Tabelle …) wird nicht als Leerzeile gezählt.
- Namen sind unabhängig von Groß-/Kleinschreibung; gängige Alternativnamen (z. B. `FRACTION`, `B`, `STRONG`, `COORDINATE_AXIS`, `FORMULA`) werden verstanden.

## Elemente

| Bereich | Markierungen |
| --- | --- |
| Text | `BOLD`, `ITALIC`, `UNDERLINE`, `STRIKE`, `MARK`, `COLOR value=rot\|#RRGGBB`, `SMALL`, `LARGE`, `BR` |
| Blöcke | `H1`, `H2`, `H3` (`align=`), `P align=`, `LEFT`/`CENTER`/`RIGHT`/`ALIGN value=`, `BOX`, `RULE`, `SPACE lines=n`, `PAGEBREAK` |
| Listen/Aufgaben | `LIST`, `NUMLIST start=`, `ITEM`, `TASK label= number=`, `CHECKBOX checked=`, `GAP width=` |
| Mathematik | `FRAC num= den=` bzw. `FRAC` mit `NUM`/`DEN`, `SQRT`, `ROOT n=`, `SUP`, `SUB`, `POW base= exp=`, `SUM`/`PROD`/`INT` mit `from=`/`to=` oder `FROM`/`TO`, `OVERLINE`, `VEC`, `SYM name=`, `EQ` (abgesetzte, auch mehrzeilige Formel), `MATH` (nur Gruppierung) |
| Zeichnungen | `NUMBERLINE from= to= step= points="-2:A,3:B"`, `COORD x="-5..5" y="-3..3" grid= step= height=` mit `PLOT f="x^2-2" label= color= from= to=`, `POINT x= y= label=`, `SEGMENT from="x,y" to="x,y" arrow= label=` |
| Tabellen | `TABLE header=yes`, `ROW`, `CELL` (Zeilen mit `\|` ohne ROW/CELL werden ebenfalls in Zellen geteilt) |

Funktionsterme für `PLOT` werden von einem eigenen, sicheren Parser gelesen (kein `eval`): Zahlen (Punkt oder Komma), `x`, `pi`, `e`, `+ - * / ^`, Klammern, implizite Multiplikation (`2x`, `3(x+1)`), `sin cos tan sqrt abs ln log exp`.

## Fehlerbehandlung

Der Parser (`client/src/studio/sf/parser.ts`) arbeitet in drei Schritten: Tokenizer, Elementbaum mit Reparatur der Verschachtelung, typisierte Umwandlung. Jedes Problem wird mit Zeile und Spalte gemeldet und im Inhaltsfeld angezeigt. Nichts wird stillschweigend verworfen:

- Markierung ohne `]]` oder ohne Namen → bleibt als Text sichtbar.
- Unbekannte Markierung → ihr Inhalt wird als Text übernommen.
- Nicht geschlossene Markierung → gilt bis zum Ende des umgebenden Elements.
- Schließende Markierung ohne Gegenstück → wird ignoriert.
- Falsch verschachtelte Markierungen → die inneren werden automatisch geschlossen.
- Ungültige Werte (Farbe, Bereich, Funktionsterm) → Standardwert bzw. Element ausgelassen, mit Hinweis.
- Mehr als 40 Verschachtelungsebenen → die tieferen Markierungen bleiben Text.

Der eingegebene Quelltext bleibt immer unverändert im Dokument gespeichert (`document.source.text`).

## Darstellung

Das Layout (`client/src/studio/sf/layout.ts`) setzt jede Zeile mit ihrer Grundlinie genau auf eine Schreiblinie des Blatts. Höhere Zeilen (große Schrift, Überschriften, Brüche, Tabellenzeilen, Koordinatensysteme) belegen ganze weitere Linien. Zahlen, Buchstaben und Symbole stammen aus der eigenen Handschrift; Bruchstriche, Wurzelzeichen, Summenzeichen, Tabellenlinien, Achsen und Graphen zeichnet Scriptly mit der Stiftdicke der Handschrift. Im GoodNotes-Export ist all das echte Tinte.
