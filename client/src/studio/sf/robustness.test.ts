/**
 * Real AI answers deviate from the ideal syntax in typical ways. Each case
 * here reproduces one of them; all must still become proper document nodes
 * and none may leave raw markup in the visible text.
 */
import { describe, expect, it } from "vitest";
import { parseSf } from "./parser";
import { normalizeAiText } from "./normalize";
import { convertMathSpans } from "./latex";
import { serializeDocument } from "./serialize";
import type { Block, Inline } from "./ast";

const flat = (nodes: Inline[]): string =>
  nodes
    .map(n =>
      n.t === "text"
        ? n.v
        : n.t === "br"
          ? "⏎"
          : n.t === "style"
            ? `<${n.s}>${flat(n.c)}</${n.s}>`
            : n.t === "frac"
              ? `{${flat(n.num)}/${flat(n.den)}}`
              : n.t === "sup"
                ? `^(${flat(n.c)})`
                : n.t === "sub"
                  ? `_(${flat(n.c)})`
                  : n.t === "root"
                    ? `√(${n.n ? `${flat(n.n)}:` : ""}${flat(n.c)})`
                    : n.t === "bigop"
                      ? `${n.op}[${flat(n.from)};${flat(n.to)}]`
                      : `<${n.t}>`
    )
    .join("");
const show = (blocks: Block[]): string[] =>
  blocks.map(b =>
    b.t === "p" || b.t === "h"
      ? `${b.t}:${flat(b.c)}`
      : b.t === "eq"
        ? `eq:${b.lines.map(flat).join(" | ")}`
        : b.t === "list"
          ? `list:${b.items.map(item => show(item.c).join(",")).join(";")}`
          : b.t
  );
const visible = (blocks: Block[]) => show(blocks).join("\n");

describe("Ausgaben von KI-Systemen", () => {
  it("nimmt nur den Codeblock, ohne Begleitsätze", () => {
    const doc = parseSf(
      'Hier ist dein Arbeitsblatt:\n\n```scriptly\n[[SF:DOC version=1.1]]\n[[SF:H1]]Titel[[/SF:H1]]\nText [[SF:FRAC num="1" den="2"/]]\n[[/SF:DOC]]\n```\n\nViel Erfolg!'
    );
    expect(show(doc.blocks)).toEqual(["h:Titel", "p:Text {1/2}"]);
    expect(doc.diagnostics.every(item => item.severity === "info")).toBe(true);
  });

  it("verkraftet einen abgeschnittenen Codeblock und mehrere Teile", () => {
    const doc = parseSf("```scriptly\n[[SF:DOC]]Teil 1[[/SF:DOC]]\n```\nweiter:\n```scriptly\n[[SF:DOC]]\nTeil 2 [[SF:BOLD]]fett");
    expect(visible(doc.blocks)).toContain("Teil 1");
    expect(visible(doc.blocks)).toContain("Teil 2 <bold>fett</bold>");
  });

  it("macht die doppelten Leerzeilen einer kopierten Chat-Ansicht rückgängig", () => {
    const doc = parseSf("[[SF:DOC]]\n\n[[SF:H1]]Titel[[/SF:H1]]\n\nZeile eins\n\nZeile zwei\n\n[[/SF:DOC]]");
    expect(show(doc.blocks)).toEqual(["h:Titel", "p:Zeile eins⏎Zeile zwei"]);
  });

  it("lässt bewusst gesetzte Leerzeilen stehen", () => {
    const doc = parseSf("[[SF:H1]]Titel[[/SF:H1]]\nZeile eins\n\nZeile zwei\nZeile drei");
    expect(show(doc.blocks)).toEqual(["h:Titel", "p:Zeile eins⏎⏎Zeile zwei⏎Zeile drei"]);
  });

  it("versteht typografische Anführungszeichen in Markierungen", () => {
    const doc = parseSf('[[SF:FRAC num=„3“ den=“4”/]] [[SF:FRAC num=”1” den=‘2’/]] [[SF:COLOR value=»rot«]]x[[/SF:COLOR]]');
    expect(visible(doc.blocks)).toBe('p:{3/4} {1/2} <color>x</color>');
  });

  it("versteht Kleinschreibung, Leerzeichen und andere Schlussmarken", () => {
    const doc = parseSf('[[sf:bold]]fett[[/sf:bold]] [[ SF:ITALIC ]]kursiv[[ /SF:ITALIC ]] [[SF: FRAC num="1" den="2" /]] [[SF:BOLD]]x[[SF:/BOLD]]');
    expect(visible(doc.blocks)).toBe("p:<bold>fett</bold> <italic>kursiv</italic> {1/2} <bold>x</bold>");
  });

  it("versteht maskierte Klammern und Markdown-Escapes", () => {
    const doc = parseSf("\\[\\[SF:BOLD\\]\\]fett\\[\\[/SF:BOLD\\]\\] und a\\_b und 2 \\* 3");
    expect(visible(doc.blocks)).toBe("p:<bold>fett</bold> und a_b und 2 * 3");
  });

  it("entfernt Backticks um Markierungen", () => {
    expect(visible(parseSf("`[[SF:BOLD]]`fett`[[/SF:BOLD]]`").blocks)).toBe("p:<bold>fett</bold>");
  });

  it("wandelt LaTeX-Mathematik um, lässt Preise aber als Text", () => {
    const doc = parseSf("Berechne $\\frac{3}{4} + \\frac{1}{8}$ und $\\sqrt{16}$, $2^{3}$, $x_1$ und $\\sqrt[3]{27}$. Das kostet 5 $ oder 7 $.\n\\[ x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a} \\]");
    const text = visible(doc.blocks);
    expect(text).toContain("{3/4} + {1/8}");
    expect(text).toContain("√(16)");
    expect(text).toContain("2^(3)");
    expect(text).toContain("x_(1)");
    expect(text).toContain("√(3:27)");
    expect(text).toContain("Das kostet 5 $ oder 7 $.");
    expect(text).toContain("x = {-b ± √(b^(2)-4ac)/2a}");
    expect(text).not.toContain("\\");
  });

  it("liest ^ und _ in Formeln als Hoch- und Tiefstellung", () => {
    const doc = parseSf("[[SF:EQ]]x^2 + y^2 = r^2\na_1 * b_{n+1} \\le 10[[/SF:EQ]] und im Text bleibt a_b und 2^3");
    expect(show(doc.blocks)).toEqual(["eq:x^(2) + y^(2) = r^(2) | a_(1) · b_(n+1) ≤ 10", "p: und im Text bleibt a_b und 2^3"]);
  });

  it("liest Bereiche und Dezimalzahlen in Zeichnungen wie Menschen sie schreiben", () => {
    const doc = parseSf('[[SF:COORD x="[-5; 5]" y="-4 bis 6"]]\nGerade g: y = 2x - 1\n[[SF:POINT x="0,5" y="1,5" label="A"/]]\n[[SF:POINT at="(2|-1)" label="B"/]]\n[[SF:LINE from="0|-1" to="1|1" label="g"/]]\n[[SF:SEGMENT from="0,0" to="3,2"/]]\n[[/SF:COORD]]');
    const coord = doc.blocks[0] as Extract<Block, { t: "coord" }>;
    expect(coord.x).toEqual([-5, 5]);
    expect(coord.y).toEqual([-4, 6]);
    expect(coord.items).toEqual([
      { t: "point", x: 0.5, y: 1.5, label: "A" },
      { t: "point", x: 2, y: -1, label: "B" },
      { t: "seg", a: [0, -1], b: [1, 1], extend: true, label: "g" },
      { t: "seg", a: [0, 0], b: [3, 2] },
    ]);
    // Text that was put inside the drawing is kept below it.
    expect(show(doc.blocks).slice(1)).toEqual(["p:Gerade g: y = 2x - 1"]);
  });

  it("behält Punkte eines nicht geschlossenen Koordinatensystems", () => {
    const doc = parseSf('[[SF:COORD x="-3..3" y="-3..3"]]\n[[SF:POINT x=1 y=1/]]\nDanach normaler Text.');
    const coord = doc.blocks[0] as Extract<Block, { t: "coord" }>;
    expect(coord.items).toHaveLength(1);
    expect(show(doc.blocks).slice(1)).toEqual(["p:Danach normaler Text."]);
  });

  it("kennt verbreitete Ersatznamen", () => {
    const doc = parseSf("[[SF:H4]]Klein[[/SF:H4]]\n[[SF:UL]][[SF:LI]]a[[/SF:LI]][[/SF:UL]]\n[[SF:OL]][[SF:LI]]b[[/SF:LI]][[/SF:OL]]\n[[SF:FRACTION:3/4]] [[SF:POWER:2|3]] [[SF:EXPONENT]]n[[/SF:EXPONENT]]");
    expect(show(doc.blocks)).toEqual(["h:Klein", "list:p:a", "list:p:b", "p:{3/4} 2^(3) ^(n)"]);
    expect(doc.diagnostics.filter(item => item.severity !== "info")).toEqual([]);
  });

  it("lässt alle Sonderzeichen als normalen Text stehen", () => {
    const special = "_ ° ’ ‚ ‘ [ ] { } \\ | $ % < > ^ ~ ` © ® ™ ✓ → ← ↑ ↓ * # ** __";
    for (const text of [special, `[[SF:BOLD]]x[[/SF:BOLD]] ${special}`]) {
      const doc = parseSf(text);
      expect(visible(doc.blocks).replace(/<\/?bold>/g, "").replace("p:x ", "p:")).toBe(`p:${special}`);
    }
  });

  it("behandelt LIT-Text roh, auch mit Formeln", () => {
    const doc = parseSf("[[SF:LIT]]$\\frac{1}{2}$ [[SF:BOLD]][[/SF:LIT]]");
    expect(visible(doc.blocks)).toBe("p:$\\frac{1}{2}$ [[SF:BOLD]]");
  });

  it("erhält reparierte Dokumente beim seitenweisen Speichern", () => {
    const doc = parseSf('```\n[[sf:doc]]\n[[SF:EQ]]x^2[[/SF:EQ]]\nPreis $\\frac{1}{2}$ €\n[[SF:COORD x="-2..2" y="-2..2"]][[SF:LINE from="0|0" to="1|1"/]][[/SF:COORD]]\n[[/sf:doc]]\n```');
    const again = parseSf(serializeDocument(doc.blocks));
    expect(again.diagnostics.filter(item => item.severity !== "info")).toEqual([]);
    expect(again.blocks).toEqual(doc.blocks);
  });
});

describe("Normalisierung greift nur bei Scriptly-Markierungen", () => {
  it("ändert gewöhnlichen Text nicht", () => {
    for (const text of ["```js\nconst a = 1;\n```", "a\n\nb\n\nc\n\nd", "\\_ und \\[\\[x\\]\\] und “Zitat”"])
      expect(normalizeAiText(text).text).toBe(text);
  });

  it("erkennt keine Mathematik in Preisen und Code", () => {
    expect(convertMathSpans("5 $ und 10 $")).toBeNull();
    expect(convertMathSpans("Kosten: $5 bis $10")).toBeNull();
  });
});

describe("echte ChatGPT-Antwort (Arbeitsblatt, vom Nutzer kopiert)", () => {
  it("erkennt asymmetrisch maskierte Klammern \\[\\[SF:H1\\]] und baut alle Elemente", async () => {
    const fs = await import("node:fs");
    const url = new URL("./fixtures/chatgpt-arbeitsblatt.txt", import.meta.url);
    const doc = parseSf(fs.readFileSync(url, "utf8"));
    expect(doc.isSf).toBe(true);
    expect(doc.diagnostics.filter(item => item.severity !== "info")).toEqual([]);
    const count: Record<string, number> = {};
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") {
        const type = (value as { t?: string }).t;
        if (type) count[type] = (count[type] ?? 0) + 1;
        Object.values(value).forEach(walk);
      }
    };
    walk(doc.blocks);
    expect(count).toMatchObject({ h: 16, list: 9, task: 10, frac: 36, root: 13, sup: 14, eq: 19, box: 5, pagebreak: 4, coord: 2, point: 8, seg: 2, table: 1, space: 20 });
    // No markup or escape may remain in any visible text.
    const texts: string[] = [];
    const collect = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === "object") {
        const node = value as { t?: string; v?: string };
        if (node.t === "text" && node.v) texts.push(node.v);
        Object.values(value).forEach(collect);
      }
    };
    collect(doc.blocks);
    expect(texts.join("")).not.toMatch(/\[\[|\]\]|SF:|\\/);
  });

  it("hängt Antwortzeilen zwischen Listenpunkten an den vorherigen Punkt", () => {
    const doc = parseSf("[[SF:NUMLIST]] [[SF:ITEM]]a[[/SF:ITEM]] [[SF:SPACE lines=2/]] [[SF:ITEM]]b[[/SF:ITEM]] [[SF:SPACE lines=2/]] [[/SF:NUMLIST]]");
    const list = doc.blocks[0] as Extract<Block, { t: "list" }>;
    expect(list.items.map(item => item.c.map(block => block.t).join("+"))).toEqual(["p+space", "p+space"]);
  });
});
