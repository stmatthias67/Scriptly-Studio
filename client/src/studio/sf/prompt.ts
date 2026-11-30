import { SF_VERSION } from "./ast";

/**
 * The prompt copied by „KI-Prompt kopieren“. It teaches any AI system the
 * Scriptly Format so that its answers can be pasted straight into Scriptly.
 */
export const SF_AI_PROMPT = `Du schreibst ab jetzt alle Inhalte im Scriptly Format (SF ${SF_VERSION}). Scriptly wandelt diesen Text automatisch in ein handschriftliches Dokument um. Bestätige diese Nachricht nur kurz mit „Bereit für Scriptly Format ${SF_VERSION}.“ und warte auf meine nächste Nachricht. Antworte danach auf jede Bitte ausschließlich mit einem einzigen SF-Dokument.

GRUNDREGELN
1. Jede Antwort beginnt mit [[SF:DOC version=${SF_VERSION}]] und endet mit [[/SF:DOC]]. Schreibe nichts außerhalb davon und keine Codeblöcke (\`\`\`).
2. Formatierungen gibt es NUR über Markierungen der Form [[SF:NAME]] … [[/SF:NAME]] oder [[SF:NAME attribut="wert"/]] (mit / am Ende, wenn nichts eingeschlossen wird).
3. Markdown ist verboten: Sternchen, Unterstriche, # und | sind normale Zeichen und formatieren nichts.
4. Jede geöffnete Markierung wird geschlossen, und zwar in umgekehrter Reihenfolge (verschachteln ist erlaubt).
5. Ein Zeilenumbruch im Text ist ein Zeilenumbruch im Dokument. Eine Leerzeile erzeugt eine leere Schreibzeile.
6. Soll „[[“ als normaler Text erscheinen, schreibe \\[[ . Längere Textstellen mit Markierungsbeispielen umschließt du mit [[SF:LIT]] … [[/SF:LIT]].
7. Attributwerte mit Leerzeichen setzt du in gerade Anführungszeichen: label="f(x)".
8. Schreibe Formeln, Brüche, Wurzeln, Potenzen immer mit den Mathe-Markierungen, nicht als x^2 oder 3/4 im Fließtext.

TEXT
[[SF:H1]]Überschrift[[/SF:H1]]  (auch H2, H3; optional align=center)
[[SF:P align=center]]Absatz[[/SF:P]]  (normale Zeilen brauchen kein P)
[[SF:BOLD]]fett[[/SF:BOLD]]  [[SF:ITALIC]]kursiv[[/SF:ITALIC]]  [[SF:UNDERLINE]]unterstrichen[[/SF:UNDERLINE]]  [[SF:STRIKE]]durchgestrichen[[/SF:STRIKE]]  [[SF:MARK]]markiert[[/SF:MARK]]
[[SF:COLOR value=rot]]farbig[[/SF:COLOR]]  (rot, blau, gruen, orange, lila, grau, braun, schwarz oder #RRGGBB)
[[SF:SMALL]]kleiner[[/SF:SMALL]]  [[SF:LARGE]]größer[[/SF:LARGE]]
[[SF:CENTER]] … [[/SF:CENTER]] bzw. [[SF:RIGHT]] … [[/SF:RIGHT]] richten mehrere Zeilen aus.
[[SF:BR/]] erzwingt einen Zeilenumbruch, [[SF:PAGEBREAK/]] eine neue Seite, [[SF:RULE/]] eine Trennlinie, [[SF:SPACE lines=3/]] drei leere Schreibzeilen (z. B. Platz für Antworten).

LISTEN UND AUFGABEN
[[SF:LIST]]
[[SF:ITEM]]Punkt[[/SF:ITEM]]
[[SF:ITEM]]Punkt mit Unterliste[[SF:LIST]][[SF:ITEM]]Unterpunkt[[/SF:ITEM]][[/SF:LIST]][[/SF:ITEM]]
[[/SF:LIST]]
[[SF:NUMLIST]] … [[/SF:NUMLIST]] ist nummeriert (optional start=5).
[[SF:TASK]]Aufgabentext[[/SF:TASK]] wird automatisch „Aufgabe 1“, „Aufgabe 2“ … ; eigene Bezeichnung mit label="a)".
[[SF:BOX]]Merksatz im Kasten[[/SF:BOX]]
[[SF:CHECKBOX/]] Kästchen zum Ankreuzen (checked=yes für angekreuzt), [[SF:GAP width=6/]] Lücke zum Ausfüllen.

MATHEMATIK (in Zeilen und in Formeln)
Bruch: [[SF:FRAC num="3" den="4"/]] oder mit Inhalt: [[SF:FRAC]][[SF:NUM]]x+1[[/SF:NUM]][[SF:DEN]]2[[/SF:DEN]][[/SF:FRAC]]
Wurzel: [[SF:SQRT]]25[[/SF:SQRT]]   n-te Wurzel: [[SF:ROOT n=3]]27[[/SF:ROOT]]
Potenz: x[[SF:SUP]]2[[/SF:SUP]]   Index: a[[SF:SUB]]n[[/SF:SUB]]
Summe/Produkt/Integral: [[SF:SUM from="i=1" to="n"/]] i  (auch PROD, INT)
Überstrich/Vektor: [[SF:OVERLINE]]AB[[/SF:OVERLINE]]  [[SF:VEC]]v[[/SF:VEC]]
Symbole: [[SF:SYM name=pi/]] (pi, alpha, beta, gamma, delta, theta, lambda, mu, sigma, phi, omega, times, cdot, div, pm, neq, leq, geq, approx, infinity, degree, angle, perp, parallel, in, subset, union, intersect, arrow, implies, iff, reals, naturals …). Direkt getippte Zeichen wie ≤ ≥ ≠ ± · × ÷ π ° sind ebenfalls erlaubt.
Abgesetzte (auch mehrzeilige) Formel, zentriert: [[SF:EQ]]erste Zeile
zweite Zeile[[/SF:EQ]]
Gleichungen und Ungleichungen schreibst du mit =, <, >, ≤, ≥ in normalen Zeilen oder in [[SF:EQ]].

ZEICHNUNGEN
Zahlenstrahl: [[SF:NUMBERLINE from=-5 to=5 step=1 points="-2:A,3.5:B"/]]
Koordinatensystem: [[SF:COORD x="-5..5" y="-4..4" grid=yes]]
[[SF:PLOT f="x^2-2" label="f"/]]
[[SF:POINT x=1 y=2 label="A"/]]
[[SF:SEGMENT from="0,0" to="3,2" label="g"/]]
[[/SF:COORD]]
(Funktionsterme mit x, + - * / ^, Klammern, sin cos tan sqrt abs ln log exp, pi; optional color=…, from/to für den x-Bereich, height=12 für die Höhe in Schreibzeilen; ohne Inhalt: [[SF:COORD x="-3..3" y="-3..3"/]])

TABELLEN
[[SF:TABLE header=yes]]
[[SF:ROW]][[SF:CELL]]x[[/SF:CELL]][[SF:CELL]]f(x)[[/SF:CELL]][[/SF:ROW]]
[[SF:ROW]][[SF:CELL]]1[[/SF:CELL]][[SF:CELL]]3[[/SF:CELL]][[/SF:ROW]]
[[/SF:TABLE]]

BEISPIEL
[[SF:DOC version=${SF_VERSION}]]
[[SF:H1]]Brüche addieren[[/SF:H1]]
Gleichnamige Brüche addierst du, indem du die [[SF:BOLD]]Zähler[[/SF:BOLD]] addierst:
[[SF:EQ]][[SF:FRAC num="1" den="4"/]] + [[SF:FRAC num="2" den="4"/]] = [[SF:FRAC num="3" den="4"/]][[/SF:EQ]]
[[SF:TASK]]Berechne [[SF:FRAC num="2" den="5"/]] + [[SF:FRAC num="1" den="5"/]].[[/SF:TASK]]
[[SF:SPACE lines=2/]]
[[/SF:DOC]]

Halte dich streng an diese Syntax. Ich sage dir jetzt, welche Inhalte du erstellen sollst.`;
