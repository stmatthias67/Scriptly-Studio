import { describe, expect, it } from "vitest";
import { parseSf, looksLikeSf } from "./parser";
import { serializeDocument } from "./serialize";
import { compileFunction } from "./expr";
import type { Block, Inline } from "./ast";

const text = (nodes: Inline[]): string =>
  nodes
    .map(node =>
      node.t === "text"
        ? node.v
        : node.t === "br"
          ? "\n"
          : "c" in node
            ? text(node.c as Inline[])
            : ""
    )
    .join("");

describe("Scriptly Format parser", () => {
  it("keeps plain text unchanged, including stars, underscores and brackets", () => {
    const source = "2 * 3 = 6 und a_b *nicht fett* [Klammer] [[keine Markierung]]\nZeile 2\n\nZeile 4";
    const doc = parseSf(source);
    expect(doc.isSf).toBe(false);
    expect(doc.diagnostics).toEqual([]);
    expect(doc.blocks).toHaveLength(1);
    const p = doc.blocks[0] as Extract<Block, { t: "p" }>;
    expect(text(p.c)).toBe(source);
    expect(looksLikeSf(source)).toBe(false);
  });

  it("parses bold, italic and nested formatting", () => {
    const doc = parseSf(
      "[[SF:BOLD]]fett [[SF:ITALIC]]und kursiv[[/SF:ITALIC]][[/SF:BOLD]] normal"
    );
    expect(doc.diagnostics).toEqual([]);
    const p = doc.blocks[0] as Extract<Block, { t: "p" }>;
    expect(p.c[0]).toMatchObject({ t: "style", s: "bold" });
    const bold = p.c[0] as Extract<Inline, { t: "style" }>;
    expect(bold.c[1]).toMatchObject({ t: "style", s: "italic" });
    expect(text(p.c)).toBe("fett und kursiv normal");
  });

  it("parses headings, lists, tasks and boxes without stray empty lines", () => {
    const doc = parseSf(`[[SF:H1]]Brüche[[/SF:H1]]
Einleitung
[[SF:NUMLIST]]
[[SF:ITEM]]Erstens[[/SF:ITEM]]
[[SF:ITEM]]Zweitens[[/SF:ITEM]]
[[/SF:NUMLIST]]
[[SF:TASK]]Rechne aus.[[/SF:TASK]]
[[SF:BOX]]Merke![[/SF:BOX]]`);
    expect(doc.diagnostics).toEqual([]);
    expect(doc.blocks.map(block => block.t)).toEqual(["h", "p", "list", "task", "box"]);
    const list = doc.blocks[2] as Extract<Block, { t: "list" }>;
    expect(list.ordered).toBe(true);
    expect(list.items).toHaveLength(2);
  });

  it("parses math: fractions (long and short form), roots, powers, sums", () => {
    const doc = parseSf(
      "[[SF:FRAC num=\"3\" den=\"4\"/]] [[SF:FRAC:1/2]] [[SF:FRAC]][[SF:NUM]]x[[SF:SUP]]2[[/SF:SUP]][[/SF:NUM]][[SF:DEN]]2[[/SF:DEN]][[/SF:FRAC]] [[SF:SQRT]]25[[/SF:SQRT]] [[SF:ROOT n=3]]27[[/SF:ROOT]] [[SF:POWER:2|3]] [[SF:SUM from=\"i=1\" to=\"n\"/]] i"
    );
    expect(doc.diagnostics).toEqual([]);
    const p = doc.blocks[0] as Extract<Block, { t: "p" }>;
    const kinds = p.c.filter(node => node.t !== "text").map(node => node.t);
    expect(kinds).toEqual(["frac", "frac", "frac", "root", "root", "sup", "bigop"]);
    const long = p.c.filter(node => node.t === "frac")[2] as Extract<Inline, { t: "frac" }>;
    expect(long.num.map(node => node.t)).toEqual(["text", "sup"]);
  });

  it("parses coordinate systems, number lines and tables", () => {
    const doc = parseSf(`[[SF:COORD x="-4..4" y="-2..6"]]
[[SF:PLOT f="x^2-2" label="f"/]]
[[SF:POINT x=1 y=2 label=A/]]
[[/SF:COORD]]
[[SF:NUMBERLINE from=-5 to=5 points="-2:A,3.5:B"/]]
[[SF:TABLE header=yes]]
[[SF:ROW]][[SF:CELL]]x[[/SF:CELL]][[SF:CELL]]y[[/SF:CELL]][[/SF:ROW]]
[[SF:ROW]][[SF:CELL]]1[[/SF:CELL]][[SF:CELL]]2[[/SF:CELL]][[/SF:ROW]]
[[/SF:TABLE]]`);
    expect(doc.diagnostics).toEqual([]);
    expect(doc.blocks.map(block => block.t)).toEqual(["coord", "numberline", "table"]);
    const coord = doc.blocks[0] as Extract<Block, { t: "coord" }>;
    expect(coord.x).toEqual([-4, 4]);
    expect(coord.items.map(item => item.t)).toEqual(["plot", "point"]);
    const line = doc.blocks[1] as Extract<Block, { t: "numberline" }>;
    expect(line.points).toEqual([{ x: -2, label: "A" }, { x: 3.5, label: "B" }]);
    const table = doc.blocks[2] as Extract<Block, { t: "table" }>;
    expect(table.header).toBe(true);
    expect(table.rows).toHaveLength(2);
  });

  it("reports invalid markup without losing text", () => {
    const doc = parseSf(
      "[[SF:BOLD]]offen [[SF:FOO]]unbekannt[[/SF:FOO]] [[/SF:ITALIC]] [[SF:BOLD ohne Ende\nweiter"
    );
    const messages = doc.diagnostics.map(item => item.message).join(" | ");
    expect(messages).toContain("Unbekannte Markierung");
    expect(messages).toContain("schließt nichts");
    expect(messages).toContain("abschließendes");
    expect(messages).toContain("nicht geschlossen");
    const all = doc.blocks
      .map(block => ("c" in block ? text(block.c as Inline[]) : ""))
      .join("");
    expect(all).toContain("offen");
    expect(all).toContain("unbekannt");
    expect(all).toContain("[[SF:BOLD ohne Ende");
    expect(all).toContain("weiter");
    expect(doc.diagnostics.every(item => item.line >= 1 && item.column >= 1)).toBe(true);
  });

  it("supports escapes and literal blocks", () => {
    const doc = parseSf("\\[[SF:BOLD]] bleibt Text [[SF:LIT]][[SF:ITALIC]]auch[[/SF:LIT]] [[SF:BOLD]]x[[/SF:BOLD]]");
    const p = doc.blocks[0] as Extract<Block, { t: "p" }>;
    expect(text(p.c)).toBe("[[SF:BOLD]] bleibt Text [[SF:ITALIC]]auch x");
    expect(p.c.filter(node => node.t === "style")).toHaveLength(1);
  });

  it("uses only the [[SF:DOC]] content and warns about chatter around it", () => {
    const doc = parseSf("Hier ist dein Text:\n```\n[[SF:DOC version=1.0]]\nHallo\n[[/SF:DOC]]\n```");
    expect(doc.version).toBe("1.0");
    expect(doc.blocks).toHaveLength(1);
    expect(doc.diagnostics.some(item => item.message.includes("außerhalb"))).toBe(true);
  });

  it("round-trips through the serializer", () => {
    const source = `[[SF:H2 align=center]]Titel[[/SF:H2]]
[[SF:COLOR value=rot]]rot[[/SF:COLOR]] und [[SF:UNDERLINE]]unter[[/SF:UNDERLINE]] \\[[x]] mit "Zitat"
[[SF:LIST]][[SF:ITEM]]a[[/SF:ITEM]][[SF:ITEM]]b[[SF:LIST]][[SF:ITEM]]b1[[/SF:ITEM]][[/SF:LIST]][[/SF:ITEM]][[/SF:LIST]]
[[SF:EQ]]a[[SF:SUP]]2[[/SF:SUP]] + b[[SF:SUP]]2[[/SF:SUP]] = c[[SF:SUP]]2[[/SF:SUP]]
x = [[SF:FRAC num="-b" den="2a"/]][[/SF:EQ]]
[[SF:COORD x=-3..3 y=-3..3]][[SF:PLOT f="2x+1"/]][[SF:SEGMENT from="0,0" to="2,1" arrow=yes/]][[/SF:COORD]]
[[SF:TABLE]][[SF:ROW]][[SF:CELL]]1[[/SF:CELL]][[/SF:ROW]][[/SF:TABLE]]
[[SF:SPACE lines=3/]][[SF:PAGEBREAK/]]Ende [[SF:CHECKBOX checked=yes/]] [[SF:GAP width=5/]]`;
    const first = parseSf(source);
    const again = parseSf(serializeDocument(first.blocks));
    expect(again.diagnostics).toEqual([]);
    expect(again.blocks).toEqual(first.blocks);
  });

  it("handles very long AI output quickly", () => {
    const unit =
      "[[SF:TASK]]Berechne [[SF:FRAC num=\"3\" den=\"4\"/]] + [[SF:FRAC num=\"1\" den=\"8\"/]] und [[SF:BOLD]]kürze[[/SF:BOLD]] * so weit wie möglich_.[[/SF:TASK]]\n";
    const source = unit.repeat(600);
    const started = performance.now();
    const doc = parseSf(source);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(doc.blocks).toHaveLength(600);
    expect(doc.diagnostics).toEqual([]);
  });

  it("limits nesting depth", () => {
    const source = "[[SF:BOLD]]".repeat(60) + "tief" + "[[/SF:BOLD]]".repeat(60);
    const doc = parseSf(source);
    expect(doc.diagnostics.some(item => item.message.includes("verschachtelt"))).toBe(true);
    const p = doc.blocks[0] as Extract<Block, { t: "p" }>;
    expect(text(p.c)).toContain("tief");
  });
});

describe("function terms", () => {
  it("evaluates common terms safely", () => {
    expect(compileFunction("x^2 - 2x + 1")(3)).toBe(4);
    expect(compileFunction("f(x) = 2(x+1)")(1)).toBe(4);
    expect(compileFunction("y = -x^2")(2)).toBe(-4);
    expect(compileFunction("sin(pi/2)")(0)).toBeCloseTo(1);
    expect(compileFunction("0,5x")(4)).toBe(2);
    expect(() => compileFunction("alert(1)")).toThrow();
    expect(() => compileFunction("x +")).toThrow();
  });
});

describe("KI-Prompt", () => {
  it("contains an example that parses without any problem", async () => {
    const { SF_AI_PROMPT } = await import("./prompt");
    const exampleStart = SF_AI_PROMPT.indexOf("BEISPIEL EINER VOLLSTÄNDIGEN ANTWORT");
    const exampleEnd = SF_AI_PROMPT.indexOf("PRÜFE VOR JEDEM SENDEN");
    // The example is pasted the way a chat app's copy button delivers it: with the fence.
    const example = parseSf(SF_AI_PROMPT.slice(exampleStart, exampleEnd));
    expect(example.diagnostics.filter(item => item.severity !== "info")).toEqual([]);
    expect(example.blocks.map(block => block.t)).toEqual(["h", "p", "eq", "task", "space"]);
    // Every syntax line of the prompt is valid on its own.
    for (const line of SF_AI_PROMPT.split("\n").filter(line => line.startsWith("[[SF:") && !line.includes("…"))) {
      const parsed = parseSf(line);
      expect(parsed.diagnostics.filter(item => item.severity === "error")).toEqual([]);
    }
  });
});
