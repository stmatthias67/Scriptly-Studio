import { describe, expect, it } from "vitest";
import {
  canExportAsInk,
  estimateTextLayout,
  fallbackCharacters,
  fittingLineCount,
  lineHeightPx,
  paginateText,
  textHeightOnPage,
} from "./render";
import { basePaper, type FontProject, type PageElement } from "./types";

const block = (text: string, overrides: Partial<PageElement> = {}) => ({
  text,
  width: 300,
  height: 200,
  fontSize: 20,
  lineHeight: 1.2,
  paragraphSpacing: 0,
  ...overrides,
});

const words = (count: number) =>
  Array.from({ length: count }, (_, index) => `Wort${index}`).join(" ");

/** Lines a chunk needs with the same rule the renderer uses. */
function linesNeeded(chunk: string, element: ReturnType<typeof block>) {
  return estimateTextLayout(
    chunk,
    element.width,
    element.fontSize,
    element.lineHeight,
    element.paragraphSpacing
  ).lines;
}

/** Common checks for every scenario. */
function expectIntact(source: string, chunks: string[] | null) {
  expect(chunks).not.toBeNull();
  const pages = chunks as string[];
  const squash = (value: string) => value.replace(/\s+/g, "");
  // Complete, ordered, nothing doubled: the chunks are consecutive slices.
  expect(squash(pages.join(""))).toBe(squash(source));
  let cursor = 0;
  for (const chunk of pages) {
    const at = source.indexOf(chunk, cursor);
    expect(at).toBeGreaterThanOrEqual(cursor);
    cursor = at + chunk.length;
  }
  // No empty pages.
  for (const chunk of pages) expect(chunk.trim()).not.toBe("");
  return pages;
}

function expectNoCutLines(
  pages: string[],
  element: ReturnType<typeof block>,
  height = element.height
) {
  const linePx = lineHeightPx(element.fontSize, element.lineHeight);
  for (const chunk of pages.slice(0, -1)) {
    const lines = linesNeeded(chunk, element);
    expect(
      fittingLineCount(lines, linePx, height, element.paragraphSpacing)
    ).toBe(lines.length);
  }
}

describe("Seitenaufteilung langer Texte", () => {
  it("1. kurzer Text bleibt auf einer Seite", () => {
    const element = block("Ein kurzer Gedanke.");
    const pages = expectIntact(element.text, paginateText(element, 200, 200));
    expect(pages).toEqual(["Ein kurzer Gedanke."]);
  });

  it("2. Text, der genau eine Seite füllt, erzeugt keine leere Folgeseite", () => {
    const element = block("");
    const linePx = lineHeightPx(element.fontSize, element.lineHeight);
    const lineCount = Math.floor((element.height + 0.5) / linePx);
    element.text = Array.from(
      { length: lineCount },
      (_, i) => `Zeile${i}`
    ).join("\n");
    const pages = expectIntact(element.text, paginateText(element, 200, 200));
    expect(pages).toHaveLength(1);
  });

  it("3. knapp über eine Seite ergibt genau zwei Seiten", () => {
    const element = block("");
    const linePx = lineHeightPx(element.fontSize, element.lineHeight);
    const lineCount = Math.floor((element.height + 0.5) / linePx) + 1;
    element.text = Array.from(
      { length: lineCount },
      (_, i) => `Zeile${i}`
    ).join("\n");
    const pages = expectIntact(element.text, paginateText(element, 200, 200));
    expect(pages).toHaveLength(2);
    expect(pages[1]).toBe(`Zeile${lineCount - 1}`);
    expectNoCutLines(pages, element);
  });

  it.each([
    [5, 300],
    [10, 300],
  ])("4./5. Text mit %i Seiten Inhalt", (target, height) => {
    const element = block("", { height });
    const linePx = lineHeightPx(element.fontSize, element.lineHeight);
    const perPage = Math.floor((height + 0.5) / linePx);
    element.text = Array.from(
      { length: perPage * target },
      (_, i) => `Zeile${i}`
    ).join("\n");
    const pages = expectIntact(
      element.text,
      paginateText(element, height, height)
    );
    expect(pages).toHaveLength(target);
    expectNoCutLines(pages, element);
  });

  it("6. sehr lange Wörter ohne Leerzeichen laufen nicht endlos", () => {
    const element = block("x".repeat(5000), { width: 120 });
    const pages = expectIntact(element.text, paginateText(element, 200, 200));
    expect(pages.length).toBeGreaterThan(2);
    expectNoCutLines(pages, element);
  });

  it("6b. ein Kasten, der kleiner als eine Zeile ist, kommt trotzdem voran", () => {
    const element = block(words(40), { height: 5 });
    const pages = expectIntact(element.text, paginateText(element, 5, 5));
    expect(pages.length).toBeGreaterThan(1);
  });

  it("7. viele Absätze bleiben in Reihenfolge erhalten", () => {
    const text = Array.from(
      { length: 60 },
      (_, i) => `Absatz ${i} ${words(12)}`
    ).join("\n\n");
    const element = block(text, { paragraphSpacing: 6 });
    const pages = expectIntact(text, paginateText(element, 200, 200));
    expect(pages.length).toBeGreaterThan(5);
    // Paragraph breaks inside a page survive unchanged.
    expect(pages[0]).toContain("\n\n");
    expectNoCutLines(pages, element);
  });

  it("8. viele manuelle Zeilenumbrüche bleiben erhalten", () => {
    const text = Array.from({ length: 200 }, (_, i) => `Zeile ${i}`).join("\n");
    const element = block(text);
    const pages = expectIntact(text, paginateText(element, 200, 200));
    for (const chunk of pages) expect(text.includes(chunk)).toBe(true);
  });

  it.each([12, 22, 36, 72])("9. Schriftgröße %i px", size => {
    const element = block(words(800), {
      fontSize: size,
      width: 500,
      height: 900,
    });
    const pages = expectIntact(element.text, paginateText(element, 900, 900));
    expectNoCutLines(pages, element);
  });

  it.each([
    ["A4", "portrait"],
    ["A5", "portrait"],
    ["Letter", "landscape"],
  ] as const)(
    "10. Papierformat %s %s: nutzbare Höhe endet an der Seitenkante",
    (format, orientation) => {
      const paper = { ...basePaper, format, orientation };
      const element = {
        y: 100,
        height: 5000,
        rotation: 0,
        fontId: "caveat",
        fontSize: 24,
        lineHeight: 1.2,
      };
      const usable = textHeightOnPage(element, paper);
      expect(usable).toBeLessThan(5000);
      const pageHeight = {
        A4: 1123,
        A5: 794,
        Letter: 816,
      }[format];
      // The last counted baseline lies on the page.
      expect(
        element.y + usable - lineHeightPx(24, 1.2) + 24 * 0.72
      ).toBeLessThanOrEqual(pageHeight + 0.5);
      expect(textHeightOnPage({ ...element, rotation: 12 }, paper)).toBe(5000);
    }
  );

  it("12. Sonderzeichen in langen Texten bleiben vollständig", () => {
    const special =
      "* _ ° ’ ‚ ‘ [ ] { } \\ | $ % < > ^ ~ ` © ® ™ ✓ → ← ↑ ↓ € ÄÖÜ äöü ß";
    const text = Array.from({ length: 40 }, () => special).join("\n");
    const element = block(text);
    const pages = expectIntact(text, paginateText(element, 200, 200));
    expect(pages.join("\n").split("✓")).toHaveLength(41);
  });

  it("meldet zu lange Texte statt Seiten stillschweigend abzuschneiden", () => {
    const element = block(words(2000), { height: 30 });
    expect(paginateText(element, 30, 30, 10)).toBeNull();
  });
});

describe("Sonderzeichen im GoodNotes-Export", () => {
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
      [..."Hallo"].map(c => [
        c,
        {
          variants: [
            [
              {
                width: 4,
                points: [
                  { x: 1, y: 1 },
                  { x: 9, y: 9 },
                ],
              },
            ],
          ],
        },
      ])
    ),
  };
  const text = (value: string) =>
    ({
      id: "t",
      type: "text",
      text: value,
      fontId: "f",
    }) as PageElement;

  it("ein fehlendes Zeichen macht den Block nicht mehr zum Bild", () => {
    expect(canExportAsInk(text("Hallo ✓ → %"), project)).toBe(true);
    expect(fallbackCharacters(text("Hallo ✓ → %"), project)).toEqual([
      "✓",
      "→",
      "%",
    ]);
  });

  it("fast jedes zweite Zeichen fehlt: trotzdem Tinte für den Rest", () => {
    expect(canExportAsInk(text("H%a$l^l~o"), project)).toBe(true);
    expect(fallbackCharacters(text("H%a$l^l~o"), project)).toHaveLength(4);
  });

  it("ohne ein einziges gezeichnetes Zeichen bleibt der Block Papier", () => {
    expect(canExportAsInk(text("✓ → %"), project)).toBe(false);
    expect(canExportAsInk(text("Hallo"), undefined)).toBe(false);
  });
});
