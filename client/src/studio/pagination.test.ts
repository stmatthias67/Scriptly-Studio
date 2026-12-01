import { describe, expect, it } from "vitest";
import { buildPages, documentSource, MAX_DOCUMENT_PAGES } from "./document-builder";
import { canExportAsInk, fallbackCharacters, inkStrokesForElement } from "./render";
import { layoutTextElement } from "./text-render";
import { parseSf } from "./sf/parser";
import { basePaper, builtInSheets, type DocumentSource, type FontProject, type PageElement, type StudioDocument } from "./types";
import type { Block, Inline } from "./sf/ast";

const stroke = {
  width: 18,
  points: [
    { x: 100, y: 120 },
    { x: 140, y: 300 },
  ],
};
const project: FontProject = {
  id: "f",
  name: "Test",
  createdAt: 1,
  updatedAt: 1,
  settings: {
    spacing: 0,
    wordSpacing: 280,
    width: 100,
    slant: 0,
    baseline: 300,
    smoothness: 0,
    variation: 0,
    size: 100,
  },
  glyphs: Object.fromEntries(
    [..."HalobcdefgijkmnpqrstuvwxyzABCDEFGIJKLMNOPQRSTUVWXYZ0123456789,"].map(c => [c, { variants: [[stroke]] }])
  ),
};

const source = (text: string, overrides: Partial<DocumentSource> = {}): DocumentSource => ({
  text,
  fontId: "f",
  color: "#354c43",
  fontSize: 28,
  align: "left",
  paper: structuredClone(basePaper),
  ...overrides,
});

const inlineText = (nodes: Inline[]): string =>
  nodes.map(node => (node.t === "text" ? node.v : node.t === "br" ? "\n" : "c" in node ? inlineText(node.c as Inline[]) : "")).join("");
const blockText = (blocks: Block[]): string =>
  blocks
    .map(block =>
      block.t === "p" || block.t === "h"
        ? inlineText(block.c)
        : block.t === "list"
          ? block.items.map(item => blockText(item.c)).join("")
          : block.t === "task" || block.t === "box" || block.t === "align"
            ? blockText(block.c)
            : ""
    )
    .join("");
const pageText = (element: PageElement) => blockText(parseSf(element.text).blocks);
const squash = (value: string) => value.replace(/\s+/g, "");
const words = (count: number) => Array.from({ length: count }, (_, index) => `Wort${index}`).join(" ");

describe("Dokumente aus dem Inhalt aufbauen", () => {
  it("kurzer Text bleibt auf einer Seite", () => {
    const result = buildPages(source("Hallo"), [project]);
    expect(result.ok && result.pages).toHaveLength(1);
  });

  it("langer Text wird ohne Verlust, Dopplung oder Umsortierung auf viele Seiten verteilt", () => {
    const text = `${words(4000)}\n\nZweiter Absatz\n${words(300)}`;
    const result = buildPages(source(text), [project]);
    if (!result.ok) throw new Error("build failed");
    expect(result.pages.length).toBeGreaterThanOrEqual(10);
    const joined = result.pages.map(page => pageText(page.elements[0])).join(" ");
    expect(squash(joined)).toBe(squash(text));
    for (const page of result.pages) {
      // Every page holds content and fits: laid out again it does not overflow.
      expect(page.elements[0].text.trim()).not.toBe("");
      expect(layoutTextElement(page.elements[0], [project]).overflow).toBe(false);
    }
  });

  it("Scriptly Format wird seitenweise sauber aufgeteilt", () => {
    const text = Array.from(
      { length: 60 },
      (_, index) => `[[SF:TASK]]Berechne [[SF:FRAC num="${index}" den="4"/]] und [[SF:BOLD]]kürze[[/SF:BOLD]].[[/SF:TASK]]`
    ).join("\n");
    const result = buildPages(source(text), [project]);
    if (!result.ok) throw new Error("build failed");
    expect(result.pages.length).toBeGreaterThan(1);
    expect(result.diagnostics).toEqual([]);
    for (const page of result.pages) {
      expect(parseSf(page.elements[0].text).diagnostics).toEqual([]);
      expect(layoutTextElement(page.elements[0], [project]).overflow).toBe(false);
    }
    // Task numbers continue across pages.
    const last = parseSf(result.pages[result.pages.length - 1].elements[0].text).blocks;
    const task = last.find(block => block.t === "task") as Extract<Block, { t: "task" }>;
    expect(task.number).toBeGreaterThan(1);
  });

  it("Schriftgröße ändert die Anzahl der Seiten, nicht die Linien", () => {
    const text = words(1500);
    const small = buildPages(source(text, { fontSize: 18 }), [project]);
    const big = buildPages(source(text, { fontSize: 44 }), [project]);
    if (!small.ok || !big.ok) throw new Error("build failed");
    expect(big.pages.length).toBeGreaterThan(small.pages.length);
    const element = small.pages[0].elements[0];
    expect(element.lineSpacing).toBeCloseTo((builtInSheets.lined.textLayout.lineSpacing * 96) / 25.4, 5);
    expect(element.fontSize).toBe(18);
  });

  it("meldet das Seitenlimit und zu lange Texte statt abzuschneiden", () => {
    const limited = buildPages(source(words(3000)), [project], 3);
    expect(limited.ok).toBe(false);
    if (!limited.ok && limited.reason === "page-limit") expect(limited.needed).toBeGreaterThan(3);
    const tooLong = buildPages(source("x\n".repeat(50000), { fontSize: 96 }), [project]);
    expect(tooLong.ok).toBe(false);
    expect(MAX_DOCUMENT_PAGES).toBe(2000);
  });

  it("nennt fehlende Zeichen und wie sie ersetzt werden", () => {
    const result = buildPages(source("Hallo ✓ ≤ % ä ²"), [project]);
    if (!result.ok) throw new Error("build failed");
    const byChar = Object.fromEntries(result.missing.map(item => [item.ch, item.replacement]));
    expect(byChar["✓"]).toBe("symbol");
    expect(byChar["≤"]).toBe("symbol");
    expect(byChar["%"]).toBe("fallback");
    expect(byChar["ä"]).toBe("compose");
    expect(byChar["²"]).toBe("compose");
    expect(byChar.H).toBeUndefined();
  });

  it("übernimmt ältere Dokumente ohne Quelle", () => {
    const old = {
      id: "d",
      title: "Alt",
      createdAt: 1,
      updatedAt: 1,
      favorite: false,
      pages: [
        { id: "p1", paper: basePaper, elements: [{ id: "a", type: "text", text: "Eins", fontId: "f", fontSize: 30, color: "#111111", align: "center" }] },
        { id: "p2", paper: basePaper, elements: [{ id: "b", type: "text", text: "Zwei", fontId: "f", fontSize: 30, color: "#111111", align: "center" }] },
      ],
    } as unknown as StudioDocument;
    const derived = documentSource(old);
    expect(derived.text).toBe("Eins\nZwei");
    expect(derived.fontSize).toBe(30);
    expect(derived.align).toBe("center");
  });
});

describe("GoodNotes-Tinte", () => {
  const text = (value: string) =>
    ({
      id: "t",
      type: "text",
      text: value,
      fontId: "f",
      fontSize: 28,
      color: "#333333",
      align: "left",
      x: 40,
      y: 40,
      width: 600,
      height: 600,
      rotation: 0,
      lineHeight: 0.8,
      letterSpacing: 0,
      paragraphSpacing: 0,
      bold: false,
      italic: false,
    }) as PageElement;

  it("ein fehlendes Zeichen macht den Block nicht zum Bild; nur echte Lücken stehen auf dem Papier", () => {
    expect(canExportAsInk(text("Hallo ✓ → %"), project)).toBe(true);
    // ✓ and → are drawn with the pen, % has no pen form and uses the fallback font.
    expect(fallbackCharacters(text("Hallo ✓ → %"), [project])).toEqual(["%"]);
  });

  it("zeichnet Brüche, Wurzeln und Koordinatensysteme als Tinte", () => {
    const plain = inkStrokesForElement(text("Hallo"), [project]).length;
    const math = inkStrokesForElement(
      text('Hallo [[SF:FRAC num="1" den="2"/]] [[SF:SQRT]]9[[/SF:SQRT]]\n[[SF:COORD x="-2..2" y="-2..2"]][[SF:PLOT f="x^2"/]][[/SF:COORD]]'),
      [project]
    );
    expect(math.length).toBeGreaterThan(plain + 20);
    for (const strokeItem of math) expect(strokeItem.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
  });

  it("ohne Handschrift bleibt der Block Papier", () => {
    expect(canExportAsInk(text("Hallo"), undefined)).toBe(false);
  });
});
