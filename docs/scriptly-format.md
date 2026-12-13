# Scriptly Format (SF) 1.1

Das Scriptly Format ist die Textsprache, in der KI-Systeme (oder Menschen) Inhalte für Scriptly schreiben. Scriptly erkennt es automatisch im Inhaltsfeld und setzt es in Handschrift auf die Linien des Blatts. Der vollständige Prompt für KI-Systeme liegt in `client/src/studio/sf/prompt.ts` und wird über „KI-Prompt kopieren“ in die Zwischenablage gelegt.

## Benutzung in Kürze

1. Im Generator („Neues Dokument“) oder im Editor auf „KI-Prompt kopieren“ klicken und den Prompt einer KI geben.
2. Die Antwort (Codeblock) kopieren und ins Inhaltsfeld einfügen. Unter dem Feld zeigt Scriptly, ob das Format erkannt wurde, was automatisch korrigiert wurde und welche Probleme es gibt (mit Zeilennummer).
3. Erstellen bzw. im Editor kurz warten – das Dokument wird in der Handschrift auf das Blatt gesetzt.

Beispiel:

```
[[SF:DOC version=1.1]]
[[SF:H1]]Brüche[[/SF:H1]]
[[SF:TASK number=1]]Berechne [[SF:FRAC:3/4]] + [[SF:FRAC:1/8]].[[/SF:TASK]]
[[SF:SPACE lines=2/]]
Merke: [[SF:BOLD]]erst gleichnamig machen[[/SF:BOLD]], z. B. x[[SF:SUP]]2[[/SF:SUP]] und [[SF:ROOT:25]].
[[SF:COORD x="-5..5" y="-3..3" grid=yes]]
[[SF:PLOT f="x^2-2" label="f"/]]
[[/SF:COORD]]
[[/SF:DOC]]
```

### Wo der Code liegt

| Datei (`client/src/studio/`) | Aufgabe |
| --- | --- |
| `sf/prompt.ts` | Prompt für „KI-Prompt kopieren“ |
| `sf/normalize.ts` | Reparatur von KI-Ausgaben vor dem Parsen |
| `sf/latex.ts` | LaTeX-Mathematik → SF-Knoten |
| `sf/parser.ts` | Parser (`parseSf`, `looksLikeSf`), Aliasnamen, Diagnosen |
| `sf/ast.ts` | Knotentypen, `SF_VERSION` |
| `sf/expr.ts` | Funktionsterme für `PLOT` |
| `sf/symbols.ts` | Symbolnamen für `SYM` |
| `sf/layout.ts` | Satz auf den Schreiblinien und Seitenaufteilung |
| `sf/serialize.ts` | Zurückschreiben der Seitenteile als SF-Text |
| `SfAssist.tsx` | „KI-Prompt kopieren“ und Statusanzeige unter dem Inhaltsfeld |

Tests: `sf/parser.test.ts`, `sf/layout.test.ts`, `sf/robustness.test.ts` (mit der echten ChatGPT-Antwort aus `sf/fixtures/chatgpt-arbeitsblatt.txt`).

## Version 1.1

SF 1.1 ist voll kompatibel zu 1.0: Jedes 1.0-Dokument wird unverändert gelesen. Neu sind der KI-Prompt mit Codeblock-Ausgabe, die Gerade `LINE`, die automatische Reparatur typischer KI-Abweichungen und die Umwandlung von LaTeX-Mathematik (siehe unten). Seiten speichern ihren Teil als `[[SF:DOC version=1.1]]`.

## Grundregeln

- Markierungen beginnen **nur** mit `[[SF:` (öffnend) bzw. `[[/SF:` (schließend). Sternchen, Unterstriche, `#`, `|` oder einzelne eckige Klammern sind immer normaler Text.
- Öffnend: `[[SF:NAME attribut="wert"]]`, schließend: `[[/SF:NAME]]`, ohne Inhalt: `[[SF:NAME attribut="wert"/]]`.
- Die KI gibt das Dokument in einem Codeblock aus (```` ```scriptly ````), damit der Kopieren-Knopf der Chat-App den Text unverändert liefert. Zaun und Sätze außerhalb des Codeblocks entfernt Scriptly.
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
| Zeichnungen | `NUMBERLINE from= to= step= points="-2:A,3:B"`, `COORD x="-5..5" y="-3..3" grid= step= height=` mit `PLOT f="x^2-2" label= color= from= to=`, `POINT x= y= label=` (oder `at="2\|-1"`), `LINE from="0\|-1" to="1\|1" label=` (Gerade durch zwei Punkte, bis zum Rand), `SEGMENT from="0\|0" to="3\|2" arrow= label=` (Strecke) |
| Tabellen | `TABLE header=yes`, `ROW`, `CELL` (Zeilen mit `\|` ohne ROW/CELL werden ebenfalls in Zellen geteilt) |

Funktionsterme für `PLOT` werden von einem eigenen, sicheren Parser gelesen (kein `eval`): Zahlen (Punkt oder Komma), `x`, `pi`, `e`, `+ - * / ^`, Klammern, implizite Multiplikation (`2x`, `3(x+1)`), `sin cos tan sqrt abs ln log exp`.

## Automatische Reparatur von KI-Ausgaben

Vor dem Parsen (`sf/normalize.ts`) werden nur eindeutig erkennbare Abweichungen repariert und im Inhaltsfeld als „Automatisch korrigiert“ gemeldet:

- Codeblöcke: Nur der Inhalt der Codeblöcke mit SF-Markierungen zählt; auch abgeschnittene oder mehrere Blöcke.
- Kopie aus der gerenderten Chat-Ansicht: Wenn wirklich jede Zeile durch eine Leerzeile getrennt ist, wird die Verdopplung aufgehoben.
- Schreibweisen: `[[sf:bold]]`, `[[ SF:BOLD ]]`, `[[SF: FRAC …]]`, `[[SF:/BOLD]]`, `[[ /SF:BOLD ]]`.
- Typografische Anführungszeichen in Markierungen (`„3“`, `”1”`, `‘2’`, `»rot«`).
- Markdown-maskierte Klammern `\[\[SF:BOLD\]\]`, Backticks um Markierungen und Markdown-Escapes `\_ \* \# \| \~ \``.
- Bereiche und Punkte wie Menschen sie schreiben: `x="[-5; 5]"`, `y="-4 bis 6"`, `x="0,5"`, `at="(2|-1)"`.
- Text innerhalb eines Koordinatensystems wird darunter gesetzt; Punkte eines nicht geschlossenen Koordinatensystems bleiben erhalten.
- Ersatznamen wie `H4`–`H6`, `UL`/`OL`/`LI`, `EXPONENT`, `GERADE`.

Mathematik (`sf/latex.ts`): In `[[SF:EQ]]` und `[[SF:MATH]]` sind `^` und `_` Hoch- und Tiefstellung (`x^2`, `a_{n+1}`), `*` wird zum Malpunkt. Im Fließtext werden nur abgegrenzte LaTeX-Stellen (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`) umgewandelt, und nur wenn sie wirklich Mathematik enthalten (ein Befehl, `^`, `_` oder Klammern). Unterstützt: `\frac`, `\sqrt`, `\sqrt[n]`, `^`, `_`, `\sum`/`\prod`/`\int` mit Grenzen, `\overline`, `\vec`, `\text`, griechische Buchstaben, Relationen und Operatoren. „5 $“ oder „a_b“ bleiben Text. `[[SF:LIT]]` bleibt immer unverändert.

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
