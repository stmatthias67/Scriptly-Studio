import { describe, expect, it } from "vitest";
import { parseSf } from "./parser";
import { serializeDocument } from "./serialize";
import {
  firstRowIndex,
  layoutDocument,
  sliceBlocks,
  type DrawItem,
  type LayoutEnv,
  type WritingGrid,
} from "./layout";
import type { Block, Inline } from "./ast";

const env = (fontSize = 28): LayoutEnv => ({
  fontSize,
  color: "#333333",
  align: "left",
  lineSpacing: 23.34,
  measure: (ch, size) => (ch === " " ? size * 0.28 : size * 0.5),
  variantFor: () => 0,
  penEm: 0.05,
});

const grid: WritingGrid = {
  left: 38,
  width: 718,
  firstBaseline: 67,
  lineSpacing: 23.34,
  lineCount: 44,
};

const glyphText = (items: DrawItem[]) =>
  items
    .filter((item): item is Extract<DrawItem, { k: "glyph" }> => item.k === "glyph")
    .map(item => item.ch)
    .join("");

const plain = (blocks: Block[]): string =>
  blocks
    .map(block => {
      const inl = (nodes: Inline[]): string =>
        nodes
          .map(node =>
            node.t === "text" ? node.v : node.t === "br" ? "\n" : "c" in node ? inl(node.c as Inline[]) : ""
          )
          .join("");
      if (block.t === "p" || block.t === "h") return inl(block.c);
      if (block.t === "list") return block.items.map(item => plain(item.c)).join("");
      if (block.t === "task" || block.t === "box" || block.t === "align") return plain(block.c);
      return "";
    })
    .join("");

/** Splits a document into page chunks and lays every chunk out again. */
function chunks(source: string, fontSize = 28) {
  const doc = parseSf(source);
  const layout = layoutDocument(doc.blocks, env(fontSize), grid)!;
  const first = firstRowIndex(layout.rows);
  return {
    layout,
    pages: layout.pages.map(page =>
      sliceBlocks(
        doc.blocks,
        page.rows.map(placed => placed.row),
        first
      )
    ),
  };
}

describe("layout on writing lines", () => {
  it("puts every text baseline exactly on a writing line, for small and large sizes", () => {
    for (const size of [14, 20, 28, 36, 48, 72]) {
      const doc = parseSf("Zeile eins\nZeile zwei ist etwas länger und bricht vielleicht um\nDrei");
      const layout = layoutDocument(doc.blocks, env(size), grid)!;
      const glyphs = layout.pages[0].items.filter(item => item.k === "glyph") as Array<
        Extract<DrawItem, { k: "glyph" }>
      >;
      for (const glyph of glyphs) {
        const line = (glyph.y - grid.firstBaseline) / grid.lineSpacing;
        expect(Math.abs(line - Math.round(line))).toBeLessThan(1e-6);
      }
      const lines = new Set(glyphs.map(glyph => glyph.y));
      // Rows never overlap: big text takes more than one writing line per row.
      const sorted = [...lines].sort((a, b) => a - b);
      for (let index = 1; index < sorted.length; index += 1)
        expect(sorted[index] - sorted[index - 1]).toBeGreaterThanOrEqual(
          Math.min(grid.lineSpacing, size * 0.66) - 1e-6
        );
      // Text gets really smaller/larger, not the page.
      expect(glyphs[0].size).toBe(size);
    }
  });

  it("uses one writing line per row for normal sizes and more for big ones", () => {
    const small = layoutDocument(parseSf("a\nb").blocks, env(28), grid)!;
    const big = layoutDocument(parseSf("a\nb").blocks, env(60), grid)!;
    const step = (layout: typeof small) =>
      layout.pages[0].rows[1].line - layout.pages[0].rows[0].line;
    expect(step(small)).toBe(1);
    expect(step(big)).toBeGreaterThan(1);
  });

  it("aligns left, center and right within the writing area", () => {
    for (const align of ["left", "center", "right"] as const) {
      const layout = layoutDocument(parseSf("abc").blocks, { ...env(), align }, grid)!;
      const xs = layout.pages[0].items
        .filter(item => item.k === "glyph")
        .map(item => (item as { x: number }).x);
      const width = 3 * 14;
      const expected =
        align === "left" ? grid.left : align === "center" ? grid.left + (grid.width - width) / 2 : grid.left + grid.width - width;
      expect(xs[0]).toBeCloseTo(expected, 5);
    }
  });
});

describe("pagination", () => {
  it("distributes long text without losing, repeating or reordering characters", () => {
    const words = Array.from({ length: 3000 }, (_, index) => `wort${index}`).join(" ");
    const source = `${words}\n\nNeuer Absatz\n${words.slice(0, 500)}`;
    const { layout, pages } = chunks(source);
    expect(layout.pages.length).toBeGreaterThan(10);
    const joined = pages.map(plain).join(" ");
    expect(joined.replace(/\s+/g, "")).toBe(source.replace(/\s+/g, ""));
  });

  it("re-lays out every page chunk to exactly the same rows", () => {
    const source = `[[SF:H1]]Titel[[/SF:H1]]
${"Ein langer Absatz mit vielen Wörtern. ".repeat(120)}
[[SF:NUMLIST]]${Array.from({ length: 40 }, (_, index) => `[[SF:ITEM]]Punkt ${index} mit etwas Text, der vielleicht umbricht und noch länger wird[[/SF:ITEM]]`).join("")}[[/SF:NUMLIST]]
[[SF:TABLE header=yes]]${Array.from({ length: 30 }, (_, index) => `[[SF:ROW]][[SF:CELL]]${index}[[/SF:CELL]][[SF:CELL]]Wert ${index * 2}[[/SF:CELL]][[/SF:ROW]]`).join("")}[[/SF:TABLE]]
${Array.from({ length: 12 }, () => "[[SF:TASK]]Berechne [[SF:FRAC num=\"3\" den=\"4\"/]] von 20.[[/SF:TASK]]").join("\n")}`;
    const { layout, pages } = chunks(source);
    expect(layout.pages.length).toBeGreaterThan(2);
    pages.forEach((blocks, index) => {
      const again = parseSf(serializeDocument(blocks));
      expect(again.diagnostics).toEqual([]);
      const relaid = layoutDocument(again.blocks, env(), grid)!;
      expect(relaid.pages).toHaveLength(1);
      expect(glyphText(relaid.pages[0].items)).toBe(glyphText(layout.pages[index].items));
    });
  });

  it("starts a new page for page breaks and keeps empty pages", () => {
    const { layout } = chunks("Eins[[SF:PAGEBREAK/]]Zwei[[SF:PAGEBREAK/]][[SF:PAGEBREAK/]]Vier");
    expect(layout.pages).toHaveLength(4);
    expect(glyphText(layout.pages[2].items)).toBe("");
    expect(glyphText(layout.pages[3].items)).toBe("Vier");
  });

  it("opens an empty last page for a trailing page break", () => {
    const { layout } = chunks("Eins\n[[SF:PAGEBREAK/]]");
    expect(layout.pages).toHaveLength(2);
    expect(glyphText(layout.pages[1].items)).toBe("");
  });

  it("refuses documents above the page limit instead of cutting them", () => {
    const doc = parseSf("x\n".repeat(500));
    expect(layoutDocument(doc.blocks, env(), grid, 3)).toBeNull();
  });
});

describe("math and drawings", () => {
  it("draws fraction bars, roots and coordinate systems as pen lines with handwriting digits", () => {
    const doc = parseSf(
      "[[SF:FRAC num=\"3\" den=\"4\"/]] [[SF:SQRT]]25[[/SF:SQRT]] x[[SF:SUP]]2[[/SF:SUP]]\n[[SF:COORD x=\"-3..3\" y=\"-2..2\"]][[SF:PLOT f=\"x^2-1\"/]][[SF:POINT x=1 y=1 label=A/]][[/SF:COORD]]"
    );
    const layout = layoutDocument(doc.blocks, env(), grid)!;
    const items = layout.pages[0].items;
    const text = glyphText(items);
    expect(text).toContain("34");
    expect(text).toContain("25");
    expect(text).toContain("x2");
    expect(text).toContain("A");
    expect(items.filter(item => item.k === "line").length).toBeGreaterThan(10);
    expect(items.some(item => item.k === "poly" && item.pts.length > 40)).toBe(true);
    // The fraction puts the numerator above and the denominator below the baseline.
    const three = items.find(item => item.k === "glyph" && item.ch === "3") as { y: number };
    const four = items.find(item => item.k === "glyph" && item.ch === "4") as { y: number };
    expect(three.y).toBeLessThan(four.y);
  });

  it("keeps a coordinate system on the writing grid", () => {
    const layout = layoutDocument(parseSf("[[SF:COORD x=\"-4..4\" y=\"-4..4\"/]]").blocks, env(), grid)!;
    const horizontal = layout.pages[0].items.filter(
      item => item.k === "line" && item.faint && item.y1 === item.y2
    ) as Array<{ y1: number }>;
    expect(horizontal.length).toBe(9);
    for (const line of horizontal) {
      const index = (line.y1 - grid.firstBaseline) / grid.lineSpacing;
      expect(Math.abs(index - Math.round(index))).toBeLessThan(1e-6);
    }
  });
});
