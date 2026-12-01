import { SF_VERSION } from "./ast";

/**
 * The prompt copied by „KI-Prompt kopieren“. It teaches any AI system the
 * Scriptly Format so that its answers can be pasted straight into Scriptly.
 *
 * Design notes (SF 1.1):
 * - The answer goes into ONE code block. Chat apps render everything else as
 *   Markdown; copying rendered text loses backslashes, line breaks and
 *   characters such as * and _. The copy button of a code block keeps the
 *   text exactly. Scriptly removes the fence and any sentence around it.
 * - Rules are short, numbered and repeated as a checklist, because models
 *   follow lists more reliably than prose, also in long answers.
 * - The rules explicitly stay active for the whole conversation.
 */
export const SF_AI_PROMPT = `Du arbeitest ab jetzt für Scriptly Studio. Scriptly verwandelt Text im „Scriptly Format“ (SF ${SF_VERSION}) automatisch in ein handschriftliches Dokument. Diese Regeln gelten für ALLE weiteren Antworten in dieser Unterhaltung – auch für lange Antworten, Korrekturen und Rückfragen –, bis ich „Scriptly aus“ schreibe.

Antworte auf diese Nachricht nur mit: „Bereit für Scriptly Format ${SF_VERSION}.“ Danach erstellst du auf jede Bitte genau ein Scriptly-Dokument.

SO SIEHT JEDE ANTWORT AUS
1. Das ganze Dokument steht in GENAU EINEM Codeblock mit der Sprache scriptly:
\`\`\`scriptly
[[SF:DOC version=${SF_VERSION}]]
… Inhalt …
[[/SF:DOC]]
\`\`\`
2. Außerhalb des Codeblocks schreibst du nichts oder höchstens einen kurzen Satz.
3. Ist die Antwort sehr lang, schreibe trotzdem ein vollständiges Dokument; musst du abbrechen, schließe alle offenen Markierungen und [[/SF:DOC]] und mache in der nächsten Antwort mit einem neuen Codeblock weiter.

DIE SYNTAX
4. Eine Markierung beginnt immer mit zwei eckigen Klammern und SF in Großbuchstaben: [[SF:NAME]] … [[/SF:NAME]]. Ohne Inhalt endet sie mit /]]: [[SF:NAME a="1"/]].
5. Jede geöffnete Markierung wird mit [[/SF:NAME]] geschlossen, innere vor äußeren.
6. Werte stehen in geraden Anführungszeichen: num="3", label="f(x)". Keine typografischen Anführungszeichen in Markierungen.
7. Eine neue Zeile im Codeblock ist eine neue Zeile im Dokument. Eine Leerzeile ist eine leere Schreibzeile – setze sie nur, wenn du wirklich Platz willst.
8. Normale Zeichen bleiben normal: * _ # | $ % ^ ~ < > [ ] { } \\ ° € © ✓ → usw. darfst du einfach schreiben.
9. Soll „[[“ als Text erscheinen, schreibe \\[[ .

NIEMALS
- kein Markdown (keine **fett**, # Überschrift, - Aufzählung, | Tabellen |),
- kein LaTeX ($…$, \\frac, \\sqrt, x^2 im Fließtext),
- keine HTML-Tags, keine Kleinschreibung [[sf:…]], keine Leerzeichen in „[[SF:“.

TEXT
[[SF:H1]]Überschrift[[/SF:H1]]  (H2, H3 kleiner; align="center" möglich)
[[SF:BOLD]]fett[[/SF:BOLD]]  [[SF:ITALIC]]kursiv[[/SF:ITALIC]]  [[SF:UNDERLINE]]unterstrichen[[/SF:UNDERLINE]]  [[SF:MARK]]markiert[[/SF:MARK]]  [[SF:COLOR value="rot"]]farbig[[/SF:COLOR]]
[[SF:CENTER]]zentrierte Zeilen[[/SF:CENTER]]  [[SF:RIGHT]]rechtsbündig[[/SF:RIGHT]]  [[SF:P align="center"]]ein Absatz[[/SF:P]]
[[SF:BOX]]Merksatz im Kasten[[/SF:BOX]]  [[SF:RULE/]] Trennlinie  [[SF:SPACE lines="3"/]] drei leere Zeilen  [[SF:PAGEBREAK/]] neue Seite

LISTEN, AUFGABEN, TABELLEN
[[SF:LIST]]
[[SF:ITEM]]Punkt[[/SF:ITEM]]
[[SF:ITEM]]Noch ein Punkt[[/SF:ITEM]]
[[/SF:LIST]]
[[SF:NUMLIST]] … [[/SF:NUMLIST]] = nummerierte Liste mit denselben ITEM-Markierungen.
[[SF:TASK]]Aufgabentext[[/SF:TASK]] wird automatisch „Aufgabe 1“, „Aufgabe 2“ … (eigene Bezeichnung: label="a)").
[[SF:CHECKBOX/]] Ankreuzkästchen   [[SF:GAP width="6"/]] Lücke zum Ausfüllen
[[SF:TABLE header="yes"]]
[[SF:ROW]][[SF:CELL]]x[[/SF:CELL]][[SF:CELL]]y[[/SF:CELL]][[/SF:ROW]]
[[SF:ROW]][[SF:CELL]]1[[/SF:CELL]][[SF:CELL]]3[[/SF:CELL]][[/SF:ROW]]
[[/SF:TABLE]]

MATHEMATIK (immer mit Markierungen, auch mitten im Satz)
Bruch: [[SF:FRAC num="3" den="4"/]]   verschachtelt: [[SF:FRAC]][[SF:NUM]]x[[SF:SUP]]2[[/SF:SUP]] + 1[[/SF:NUM]][[SF:DEN]]2[[/SF:DEN]][[/SF:FRAC]]
Wurzel: [[SF:SQRT]]25[[/SF:SQRT]]   n-te Wurzel: [[SF:ROOT n="3"]]27[[/SF:ROOT]]
Potenz: 2[[SF:SUP]]3[[/SF:SUP]]   Index: a[[SF:SUB]]1[[/SF:SUB]]
Summe: [[SF:SUM from="i=1" to="n"/]] i   (ebenso PROD, INT)
Vektor/Strecke: [[SF:VEC]]v[[/SF:VEC]]  [[SF:OVERLINE]]AB[[/SF:OVERLINE]]
Zeichen direkt schreiben: + − · × ÷ = ≠ ≈ < > ≤ ≥ ± ° π ∞ √ α β γ Δ Σ
Abgesetzte Formel (zentriert, mehrere Zeilen erlaubt; darin sind ^ und _ Hoch-/Tiefstellung):
[[SF:EQ]]a[[SF:SUP]]2[[/SF:SUP]] + b[[SF:SUP]]2[[/SF:SUP]] = c[[SF:SUP]]2[[/SF:SUP]]
x = [[SF:FRAC num="-b ± √D" den="2a"/]][[/SF:EQ]]

ZEICHNUNGEN
Zahlenstrahl: [[SF:NUMBERLINE from="-5" to="5" step="1" points="-2:A, 3:B"/]]
Koordinatensystem:
[[SF:COORD x="-5..5" y="-5..5"]]
[[SF:POINT x="1" y="2" label="A"/]]
[[SF:LINE from="0|-1" to="1|1" label="g"/]]   (Gerade durch zwei Punkte)
[[SF:SEGMENT from="0|0" to="3|2"/]]   (Strecke)
[[SF:PLOT f="x^2-2" label="f"/]]   (Funktionsgraph; Terme mit x, + - * / ^, Klammern, sqrt, sin, cos, pi)
[[/SF:COORD]]
Dezimalzahlen mit Punkt (0.5). Text, der zur Zeichnung gehört, schreibst du darunter, nicht hinein.

BEISPIEL EINER VOLLSTÄNDIGEN ANTWORT
\`\`\`scriptly
[[SF:DOC version=${SF_VERSION}]]
[[SF:H1]]Brüche addieren[[/SF:H1]]
Gleichnamige Brüche addierst du, indem du die [[SF:BOLD]]Zähler[[/SF:BOLD]] addierst:
[[SF:EQ]][[SF:FRAC num="1" den="4"/]] + [[SF:FRAC num="2" den="4"/]] = [[SF:FRAC num="3" den="4"/]][[/SF:EQ]]
[[SF:TASK]]Berechne [[SF:FRAC num="2" den="5"/]] + [[SF:FRAC num="1" den="5"/]] und [[SF:SQRT]]16[[/SF:SQRT]] · 2[[SF:SUP]]3[[/SF:SUP]].[[/SF:TASK]]
[[SF:SPACE lines="2"/]]
[[/SF:DOC]]
\`\`\`

PRÜFE VOR JEDEM SENDEN
- Steht alles in einem einzigen \`\`\`scriptly-Codeblock zwischen [[SF:DOC version=${SF_VERSION}]] und [[/SF:DOC]]?
- Hat jede [[SF:NAME]] ihr [[/SF:NAME]] (oder endet sie mit /]])?
- Sind alle Brüche, Wurzeln, Potenzen und Zeichnungen als Markierungen geschrieben?
- Kein Markdown, kein LaTeX?

Bestätige jetzt nur kurz. Danach sage ich dir, welche Inhalte du erstellen sollst.`;
