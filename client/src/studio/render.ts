import type {
  FontProject,
  PageElement,
  PaperSettings,
  StudioPage,
} from "./types";
import { paperDimensions } from "./types";
import {
  getFontFamily,
  glyphInkStrokes,
  inkedVariants,
  loadFontVariants,
  variantForOccurrence,
} from "./font-engine";

/** Rasterdichte, auf der alle Dokumentkoordinaten gespeichert werden. */
export const PX_PER_MM = 96 / 25.4;
export const MAX_RENDER_PIXELS = 16_000_000;

export interface PagePixels {
  width: number;
  height: number;
}
export interface TextLine {
  text: string;
  paragraphEnd: boolean;
}
export interface TextLayout {
  lines: TextLine[];
  lineHeight: number;
  height: number;
  overflow: boolean;
}

export function mmToPx(value: number): number {
  return value * PX_PER_MM;
}

export function pagePixelDimensions(
  paper: PaperSettings,
  scale = 1
): PagePixels {
  const dimensions = paperDimensions(paper);
  return {
    width: Math.max(1, Math.round(mmToPx(dimensions.width) * scale)),
    height: Math.max(1, Math.round(mmToPx(dimensions.height) * scale)),
  };
}

export function pageAspectRatio(paper: PaperSettings): number {
  const { width, height } = paperDimensions(paper);
  return width / height;
}

/**
 * Fonts for characters that a handwriting (or Caveat) does not contain. Caveat
 * comes first because it blends in with handwriting; the symbol fonts cover
 * marks such as ✓ and arrows on Windows, macOS/iOS and Linux, so no character
 * ends up as an empty box. Preview, PNG/JPEG and GoodNotes share this chain.
 */
export const FALLBACK_FONT_STACK =
  'Caveat, "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "Noto Sans Symbols", "DejaVu Sans", cursive';

/** Smallest line height factor; equals the limit accepted in backups. */
export const MIN_LINE_HEIGHT = 0.5;

/** Height of one text line in page pixels, as every layout path computes it. */
export function lineHeightPx(fontSize: number, lineHeight: number): number {
  return Math.max(1, fontSize * Math.max(MIN_LINE_HEIGHT, lineHeight));
}

/**
 * How many laid-out lines fit into a block height. The renderer, the overflow
 * warning and the pagination all use this one rule.
 */
export function fittingLineCount(
  lines: TextLine[],
  linePx: number,
  height: number,
  paragraphSpacing: number
): number {
  let top = 0;
  let count = 0;
  for (const line of lines) {
    if (top + linePx > height + 0.5) break;
    count += 1;
    top += linePx + (line.paragraphEnd ? paragraphSpacing : 0);
  }
  return count;
}

function fontStyle(
  element: Pick<PageElement, "fontSize"> &
    Partial<Pick<PageElement, "italic" | "bold">>,
  family: string
): string {
  const escapedFamily = family.replace(/"/g, '\\"');
  return `${element.italic ? "italic " : ""}${element.bold ? "700 " : "400 "}${Math.max(1, element.fontSize)}px "${escapedFamily}", ${FALLBACK_FONT_STACK}`;
}

function wordsForLine(text: string): string[] {
  const result: string[] = [];
  let current = "";
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      current += " ";
      continue;
    }
    if (current && !current.endsWith(" ")) current += " ";
    current += part;
    result.push(current);
  }
  return result;
}

/**
 * Pure, deliberately conservative text layout used for overflow feedback.
 * The renderer uses the same paragraph rules with canvas text measurements.
 */
export function estimateTextLayout(
  text: string,
  width: number,
  fontSize: number,
  lineHeight = 1.5,
  paragraphSpacing = 0,
  height = Number.POSITIVE_INFINITY
): TextLayout {
  const usableWidth = Math.max(12, width);
  const averageGlyph = Math.max(1, fontSize * 0.54);
  const maxChars = Math.max(1, Math.floor(usableWidth / averageGlyph));
  const lines: TextLine[] = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    if (!paragraph) {
      lines.push({ text: "", paragraphEnd: true });
      continue;
    }
    const words = paragraph.split(/\s+/);
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > maxChars && line) {
        lines.push({ text: line, paragraphEnd: false });
        line = word;
      } else if (candidate.length > maxChars) {
        for (let index = 0; index < word.length; index += maxChars) {
          const fragment = word.slice(index, index + maxChars);
          if (index + maxChars < word.length)
            lines.push({ text: fragment, paragraphEnd: false });
          else line = fragment;
        }
      } else {
        line = candidate;
      }
    }
    lines.push({ text: line, paragraphEnd: true });
  }
  const linePx = lineHeightPx(fontSize, lineHeight);
  const calculatedHeight = lines.reduce(
    (sum, line) => sum + linePx + (line.paragraphEnd ? paragraphSpacing : 0),
    0
  );
  return {
    lines,
    lineHeight: linePx,
    height: calculatedHeight,
    overflow: calculatedHeight > height + 0.5,
  };
}

let measuringContext: CanvasRenderingContext2D | null | undefined;

/** One reusable 2D context for layout measurements outside of rendering. */
function measureContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (measuringContext === undefined)
    measuringContext = document.createElement("canvas").getContext("2d");
  return measuringContext;
}

const inlineSpace = /[^\S\n]/;

/**
 * Position in the original text right after the first `count` laid-out lines.
 * Line texts collapse whitespace runs to single spaces and may break inside
 * long words, so the original is walked character by character. Returns -1 if
 * the lines do not match the text, in which case callers fall back safely.
 */
export function textOffsetAfterLines(
  text: string,
  lines: TextLine[],
  count: number
): number {
  let position = 0;
  for (const line of lines.slice(0, count)) {
    for (const character of Array.from(line.text)) {
      if (character === " ") {
        while (position < text.length && inlineSpace.test(text[position]))
          position += 1;
        continue;
      }
      while (
        position < text.length &&
        !text.startsWith(character, position) &&
        inlineSpace.test(text[position])
      )
        position += 1;
      if (!text.startsWith(character, position)) return -1;
      position += character.length;
    }
    if (line.paragraphEnd) {
      while (position < text.length && inlineSpace.test(text[position]))
        position += 1;
      if (text[position] === "\n") position += 1;
    }
  }
  return position;
}

/** Splits only at the renderer's plain-text paragraph/word boundaries for the continuation command. */
export function splitTextForHeight(
  source: Pick<
    PageElement,
    "text" | "width" | "height" | "fontSize" | "lineHeight" | "paragraphSpacing"
  > &
    Partial<
      Pick<
        PageElement,
        | "fontId"
        | "bold"
        | "italic"
        | "letterSpacing"
        | "widthScale"
        | "wordSpacing"
        | "slant"
      >
    >,
  /** Usable height; defaults to the block height (see textHeightOnPage). */
  height = source.height
): { visible: string; overflow: string } {
  const element = { ...source, height };
  const layout = estimateTextLayout(
    element.text,
    element.width,
    element.fontSize,
    element.lineHeight,
    element.paragraphSpacing
  );
  const context = measureContext();
  // Same measurement and wrapping as the renderer, so the warning matches the page.
  if (context)
    layout.lines = textLines(
      element.text,
      Math.max(1, element.width),
      textMeasurer(context, element)
    );
  const maxLines = fittingLineCount(
    layout.lines,
    layout.lineHeight,
    element.height,
    element.paragraphSpacing
  );
  if (layout.lines.length <= maxLines)
    return { visible: element.text, overflow: "" };
  const offset = textOffsetAfterLines(element.text, layout.lines, maxLines);
  if (offset >= 0) {
    // Cutting the original keeps every character, tab and double space intact.
    const visible = element.text.slice(0, offset).trimEnd();
    const overflow = element.text.slice(offset).replace(/^\s+/, "");
    if (overflow) return { visible, overflow };
    return { visible: element.text, overflow: "" };
  }
  const before = layout.lines.slice(0, maxLines);
  const after = layout.lines.slice(maxLines);
  const join = (lines: TextLine[]) =>
    lines.reduce((out, line, index) => {
      const separator =
        index === 0 ? "" : lines[index - 1].paragraphEnd ? "\n" : " ";
      return `${out}${separator}${line.text}`;
    }, "");
  return { visible: join(before).trimEnd(), overflow: join(after).trimStart() };
}

type TextBlock = Parameters<typeof splitTextForHeight>[0];

/** Most pages a single pagination may produce (the backup limit per document). */
export const MAX_PAGINATED_PAGES = 2000;

/**
 * Splits a text into consecutive page chunks, using exactly the renderer's line
 * breaking. `firstHeight` is the usable height on the starting page and
 * `nextHeight` on every following page. Every chunk is a slice of the original
 * text, so joining them loses or repeats nothing; leading blank lines of a new
 * page are skipped. A page always takes at least one line, so oversized words
 * or tiny boxes can never loop forever. Returns null if the text would need
 * more than `maxPages` chunks.
 */
export function paginateText(
  element: TextBlock,
  firstHeight: number,
  nextHeight: number,
  maxPages = MAX_PAGINATED_PAGES
): string[] | null {
  const chunks: string[] = [];
  const oneLine = lineHeightPx(element.fontSize, element.lineHeight);
  let remaining = element.text;
  while (remaining) {
    if (chunks.length >= maxPages) return null;
    const height = chunks.length ? nextHeight : firstHeight;
    let split = splitTextForHeight({ ...element, text: remaining }, height);
    if (split.overflow && !split.visible.trim())
      // Not even one line fits: take one line anyway to guarantee progress.
      split = splitTextForHeight({ ...element, text: remaining }, oneLine);
    if (!split.overflow || split.overflow.length >= remaining.length) {
      chunks.push(remaining);
      break;
    }
    // Only blank lines before the cut: never emit an empty page for them.
    if (split.visible.trim()) chunks.push(split.visible);
    remaining = split.overflow;
  }
  return chunks.length ? chunks : [""];
}

/**
 * Height of a text block that is really usable on its page. A line counts as
 * visible while its baseline lies on the page; lines further down are cut off
 * by the page edge and therefore count as overflow, even if the block itself
 * reaches below the page. Rotated blocks keep their own height.
 */
export function textHeightOnPage(
  element: Pick<
    PageElement,
    "y" | "height" | "rotation" | "fontId" | "fontSize" | "lineHeight"
  >,
  paper: PaperSettings
): number {
  if (Math.abs(element.rotation % 360) > 0.01) return element.height;
  const page = pagePixelDimensions(paper).height;
  const room =
    page -
    element.y +
    lineHeightPx(element.fontSize, element.lineHeight) -
    baselineOffset(element.fontId || "caveat", element.fontSize);
  return Math.max(0, Math.min(element.height, room));
}

export function missingGlyphs(
  text: string,
  fontId: string,
  fonts: FontProject[] = []
): string[] {
  if (!fontId || fontId === "caveat" || fontId === "manrope") return [];
  const project = fonts.find(font => font.id === fontId);
  if (!project)
    return Array.from(
      new Set(Array.from(text).filter(character => !/\s/.test(character)))
    );
  return Array.from(
    new Set(
      Array.from(text).filter(
        character =>
          !/\s/.test(character) &&
          !project.glyphs[character]?.variants?.some(
            variant => variant.length > 0
          )
      )
    )
  );
}

function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{3,8}$/i.test(value) || /^rgba?\(/i.test(value)
    ? value
    : fallback;
}

function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{3,8}$/i.test(hex)) return `rgba(49, 92, 76, ${alpha})`;
  const normalized =
    hex.length === 4
      ? `#${hex
          .slice(1)
          .split("")
          .map(part => part + part)
          .join("")}`
      : hex.slice(0, 7);
  const red = Number.parseInt(normalized.slice(1, 3), 16);
  const green = Number.parseInt(normalized.slice(3, 5), 16);
  const blue = Number.parseInt(normalized.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function drawRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  paper: PaperSettings,
  multiplier = 1
): void {
  ctx.save();
  ctx.strokeStyle = safeColor(paper.lineColor, "#b9c4b9");
  ctx.lineWidth = Math.max(0.25, mmToPx(paper.lineWidth) * multiplier);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  paper: PaperSettings
): void {
  if (!paper.texture) return;
  ctx.save();
  ctx.fillStyle = "rgba(87, 71, 43, .035)";
  // deterministic, deliberately sparse grain so it does not make exports noisy.
  for (let y = 13; y < height; y += 19) {
    for (let x = 7 + (Math.floor(y / 19) % 3) * 5; x < width; x += 23) {
      const seed = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (seed % 5 === 0) ctx.fillRect(x, y, 0.8, 0.8);
    }
  }
  ctx.restore();
}

function drawPaperTemplate(
  ctx: CanvasRenderingContext2D,
  paper: PaperSettings,
  width: number,
  height: number,
  pageNumber: number
): void {
  const margin = mmToPx(Math.max(0, paper.margin));
  const spacing = mmToPx(Math.max(2, paper.spacing));
  const innerLeft = Math.min(margin, width / 3);
  const innerRight = Math.max(innerLeft + 4, width - margin);
  const innerTop = Math.min(margin, height / 3);
  const innerBottom = Math.max(innerTop + 4, height - margin);
  ctx.fillStyle = safeColor(paper.color, "#fffdf8");
  ctx.fillRect(0, 0, width, height);
  drawPaperTexture(ctx, width, height, paper);

  const titleFont = "500 12px Manrope, sans-serif";
  const label = (
    text: string,
    x: number,
    y: number,
    align: CanvasTextAlign = "left"
  ) => {
    ctx.save();
    ctx.font = titleFont;
    ctx.fillStyle = withAlpha(paper.lineColor, 0.72);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
    ctx.restore();
  };
  const lined = (startY = innerTop, endY = innerBottom) => {
    for (let y = startY; y <= endY; y += spacing)
      drawRule(ctx, innerLeft, y, innerRight, y, paper);
  };

  switch (paper.type) {
    case "lined":
      lined();
      break;
    case "grid":
      for (let y = innerTop; y <= innerBottom; y += spacing)
        drawRule(ctx, innerLeft, y, innerRight, y, paper);
      for (let x = innerLeft; x <= innerRight; x += spacing)
        drawRule(ctx, x, innerTop, x, innerBottom, paper);
      break;
    case "dotted":
      ctx.save();
      ctx.fillStyle = safeColor(paper.lineColor, "#b9c4b9");
      for (let y = innerTop; y <= innerBottom; y += spacing) {
        for (let x = innerLeft; x <= innerRight; x += spacing) {
          ctx.beginPath();
          ctx.arc(
            x,
            y,
            Math.max(0.65, mmToPx(paper.lineWidth) * 1.6),
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    case "cornell": {
      const divider =
        innerLeft + Math.min(mmToPx(52), (innerRight - innerLeft) * 0.29);
      const summaryY =
        innerBottom - Math.min(mmToPx(40), (innerBottom - innerTop) * 0.2);
      drawRule(ctx, divider, innerTop, divider, summaryY, paper, 1.25);
      drawRule(ctx, innerLeft, summaryY, innerRight, summaryY, paper, 1.25);
      lined(innerTop + spacing, summaryY - spacing / 2);
      label("Stichworte", innerLeft + 5, innerTop + 10);
      label("Notizen", divider + 7, innerTop + 10);
      label("Zusammenfassung", innerLeft + 5, summaryY + 12);
      break;
    }
    case "todo": {
      const start = innerTop + spacing * 1.8;
      label("Aufgaben", innerLeft, innerTop + 6);
      for (let y = start; y <= innerBottom; y += spacing * 1.2) {
        const size = Math.min(spacing * 0.42, 14);
        ctx.save();
        ctx.strokeStyle = safeColor(paper.lineColor, "#b9c4b9");
        ctx.lineWidth = Math.max(0.6, mmToPx(paper.lineWidth));
        ctx.strokeRect(innerLeft, y - size / 2, size, size);
        ctx.restore();
        drawRule(
          ctx,
          innerLeft + size + 9,
          y + size / 2,
          innerRight,
          y + size / 2,
          paper
        );
      }
      break;
    }
    case "weekly": {
      const columns = 7;
      const header = Math.min(mmToPx(18), (innerBottom - innerTop) * 0.13);
      const columnWidth = (innerRight - innerLeft) / columns;
      const days = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
      drawRule(
        ctx,
        innerLeft,
        innerTop + header,
        innerRight,
        innerTop + header,
        paper,
        1.2
      );
      for (let index = 0; index <= columns; index += 1)
        drawRule(
          ctx,
          innerLeft + index * columnWidth,
          innerTop,
          innerLeft + index * columnWidth,
          innerBottom,
          paper
        );
      for (let index = 0; index < columns; index += 1)
        label(
          days[index],
          innerLeft + columnWidth * (index + 0.5),
          innerTop + header / 2,
          "center"
        );
      for (let y = innerTop + header + spacing; y < innerBottom; y += spacing)
        drawRule(ctx, innerLeft, y, innerRight, y, paper, 0.7);
      break;
    }
    case "daily": {
      const timeColumn = Math.min(mmToPx(24), (innerRight - innerLeft) * 0.18);
      label("Tagesplan", innerLeft, innerTop + 7);
      const start = innerTop + spacing * 2;
      drawRule(
        ctx,
        innerLeft + timeColumn,
        start - spacing / 2,
        innerLeft + timeColumn,
        innerBottom,
        paper,
        1.1
      );
      for (let y = start; y < innerBottom; y += spacing * 1.45) {
        drawRule(ctx, innerLeft, y, innerRight, y, paper);
      }
      break;
    }
    case "study": {
      const splitY = innerTop + (innerBottom - innerTop) * 0.58;
      const splitX = innerLeft + (innerRight - innerLeft) * 0.62;
      label("Thema", innerLeft, innerTop + 7);
      drawRule(
        ctx,
        innerLeft,
        innerTop + spacing * 1.35,
        innerRight,
        innerTop + spacing * 1.35,
        paper,
        1.1
      );
      drawRule(ctx, splitX, innerTop + spacing * 1.35, splitX, splitY, paper);
      drawRule(ctx, innerLeft, splitY, innerRight, splitY, paper, 1.1);
      label(
        "Erklärung & Notizen",
        innerLeft + 5,
        innerTop + spacing * 1.35 + 12
      );
      label("Beispiele", splitX + 5, innerTop + spacing * 1.35 + 12);
      label("Merksatz", innerLeft + 5, splitY + 12);
      break;
    }
    case "journal": {
      label("Datum", innerLeft, innerTop + 8);
      drawRule(
        ctx,
        innerLeft + mmToPx(18),
        innerTop + 12,
        innerLeft + mmToPx(70),
        innerTop + 12,
        paper
      );
      label("Heute nehme ich mit …", innerLeft, innerTop + spacing * 2.2);
      lined(innerTop + spacing * 3, innerBottom);
      break;
    }
    case "custom":
      lined();
      break;
    case "blank":
    default:
      break;
  }

  if (paper.border) {
    ctx.save();
    ctx.strokeStyle = safeColor(paper.lineColor, "#b9c4b9");
    ctx.lineWidth = Math.max(0.75, mmToPx(paper.lineWidth) * 1.3);
    ctx.strokeRect(
      Math.max(2, margin * 0.46),
      Math.max(2, margin * 0.46),
      Math.max(1, width - margin * 0.92),
      Math.max(1, height - margin * 0.92)
    );
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = withAlpha(paper.lineColor, 0.86);
  ctx.font = "500 11px Manrope, sans-serif";
  ctx.textBaseline = "middle";
  if (paper.header.trim()) {
    ctx.textAlign = "center";
    ctx.fillText(paper.header.trim(), width / 2, Math.max(10, margin * 0.5));
  }
  if (paper.footer.trim() || paper.pageNumbers) {
    ctx.textAlign = "center";
    const footer = [
      paper.footer.trim(),
      paper.pageNumbers ? String(pageNumber) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    ctx.fillText(footer, width / 2, height - Math.max(10, margin * 0.5));
  }
  ctx.restore();
}

/** Writing settings of a text block that used to belong to the font. */
function writingSettings(
  element: Partial<Pick<PageElement, "widthScale" | "wordSpacing" | "slant">>
) {
  const widthScale = Math.min(
    3,
    Math.max(0.3, (element.widthScale ?? 100) / 100)
  );
  return {
    widthScale,
    wordSpacing: Number.isFinite(element.wordSpacing)
      ? (element.wordSpacing ?? 0)
      : 0,
    slant: Math.tan(
      (Math.max(-45, Math.min(45, element.slant ?? 0)) * Math.PI) / 180
    ),
  };
}

/** Width of a run of text as the renderer will place it, letter by letter. */
function textMeasurer(
  ctx: CanvasRenderingContext2D,
  element: Pick<PageElement, "fontSize"> &
    Partial<
      Pick<
        PageElement,
        | "fontId"
        | "bold"
        | "italic"
        | "letterSpacing"
        | "widthScale"
        | "wordSpacing"
        | "slant"
      >
    >
) {
  const { widthScale, wordSpacing } = writingSettings(element);
  ctx.font = fontStyle(element, getFontFamily(element.fontId || "caveat"));
  ctx.letterSpacing = `${element.letterSpacing || 0}px`;
  const cache = new Map<string, number>();
  const advance = (character: string) => {
    let width = cache.get(character);
    if (width === undefined) {
      width = ctx.measureText(character).width;
      cache.set(character, width);
    }
    return width * widthScale + (/\s/.test(character) ? wordSpacing : 0);
  };
  return (text: string) =>
    Array.from(text).reduce((sum, character) => sum + advance(character), 0);
}

function textLines(
  text: string,
  width: number,
  measure: (text: string) => number
): TextLine[] {
  const output: TextLine[] = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    if (!paragraph) {
      output.push({ text: "", paragraphEnd: true });
      continue;
    }
    const words = paragraph.split(/\s+/);
    let committed = "";
    for (const word of words) {
      const candidate = committed ? `${committed} ${word}` : word;
      if (measure(candidate) <= width) {
        committed = candidate;
        continue;
      }
      if (committed) {
        output.push({ text: committed.trimEnd(), paragraphEnd: false });
        committed = "";
      }
      let fragment = "";
      for (const letter of word) {
        if (measure(`${fragment}${letter}`) > width && fragment) {
          output.push({ text: fragment, paragraphEnd: false });
          fragment = letter;
        } else {
          fragment += letter;
        }
      }
      committed = fragment;
    }
    output.push({ text: committed.trimEnd(), paragraphEnd: true });
  }
  return output;
}

interface LaidGlyph {
  character: string;
  variant: number;
  font: string;
  /** Horizontal space the glyph takes before compression, in page pixels. */
  advance: number;
}

interface LaidLine {
  /** Top of the line inside the text block. */
  top: number;
  /** Left edge of the first glyph after alignment. */
  start: number;
  /** Horizontal compression when a line is wider than the block, like fillText's maxWidth. */
  squeeze: number;
  glyphs: LaidGlyph[];
}

/**
 * Places every character of a text block. Preview, export and the editable ink
 * export all use this, so letters land in exactly the same spot everywhere.
 * Repeated letters cycle through the drawn variants of a handwriting font.
 */
function layoutText(
  ctx: CanvasRenderingContext2D,
  element: PageElement,
  project?: FontProject
): { lines: LaidLine[]; baseline: number } {
  const { widthScale, wordSpacing } = writingSettings(element);
  const width = Math.max(1, element.width);
  const lineHeight = lineHeightPx(element.fontSize, element.lineHeight);
  const baseFamily = getFontFamily(element.fontId || "caveat");
  const measure = textMeasurer(ctx, element);
  const occurrences = new Map<string, number>();
  const lines: LaidLine[] = [];
  let top = 0;
  const allLines = textLines(element.text, width, measure);
  const visibleLines = allLines.slice(
    0,
    fittingLineCount(
      allLines,
      lineHeight,
      element.height,
      element.paragraphSpacing
    )
  );
  for (const line of visibleLines) {
    const glyphs = Array.from(line.text).map(character => {
      const space = /\s/.test(character);
      const seen = occurrences.get(character) ?? 0;
      if (!space) occurrences.set(character, seen + 1);
      const variant = project
        ? variantForOccurrence(project, character, seen)
        : 0;
      ctx.font = fontStyle(
        element,
        project ? getFontFamily(project.id, variant) : baseFamily
      );
      return {
        character,
        variant,
        font: ctx.font,
        advance:
          ctx.measureText(character).width * widthScale +
          (space ? wordSpacing : 0),
      };
    });
    const total = glyphs.reduce((sum, glyph) => sum + glyph.advance, 0);
    const squeeze = total > width && total > 0 ? width / total : 1;
    const used = total * squeeze;
    const start =
      element.align === "center"
        ? (width - used) / 2
        : element.align === "right"
          ? width - used
          : 0;
    lines.push({ top, start, squeeze, glyphs });
    top += lineHeight + (line.paragraphEnd ? element.paragraphSpacing : 0);
  }
  return {
    lines,
    baseline: baselineOffset(element.fontId || "caveat", element.fontSize),
  };
}

/** True if a handwriting has drawn ink for this character in any variant. */
export function hasInkGlyph(
  project: FontProject | undefined,
  character: string
): boolean {
  return Boolean(project && inkedVariants(project.glyphs?.[character]).length);
}

function drawTextElement(
  ctx: CanvasRenderingContext2D,
  element: PageElement,
  project?: FontProject,
  /** Only paint characters without ink; the inked ones are exported as strokes. */
  fallbackOnly = false
): void {
  const { widthScale, slant } = writingSettings(element);
  ctx.save();
  ctx.translate(element.x, element.y);
  ctx.rotate((element.rotation * Math.PI) / 180);
  ctx.fillStyle = safeColor(element.color, "#354c43");
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const { lines, baseline } = layoutText(ctx, element, project);
  for (const line of lines) {
    let x = line.start;
    for (const glyph of line.glyphs) {
      if (
        !/\s/.test(glyph.character) &&
        !(fallbackOnly && hasInkGlyph(project, glyph.character))
      ) {
        ctx.font = glyph.font;
        ctx.save();
        ctx.translate(x, line.top + baseline);
        if (slant) ctx.transform(1, 0, -slant, 1, 0, 0);
        ctx.scale(widthScale * line.squeeze, 1);
        ctx.fillText(glyph.character, 0, -baseline);
        ctx.restore();
      }
      x += glyph.advance * line.squeeze;
    }
  }
  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number
): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(
    x - size * Math.cos(angle - Math.PI / 6),
    y - size * Math.sin(angle - Math.PI / 6)
  );
  ctx.moveTo(x, y);
  ctx.lineTo(
    x - size * Math.cos(angle + Math.PI / 6),
    y - size * Math.sin(angle + Math.PI / 6)
  );
  ctx.stroke();
}

function drawGraphicElement(
  ctx: CanvasRenderingContext2D,
  element: PageElement
): void {
  const color = safeColor(element.color, "#315c4c");
  const lineWidth = Math.max(
    1,
    Math.min(8, element.fontSize ? element.fontSize / 15 : 2)
  );
  const width = Math.max(1, element.width);
  const height = Math.max(1, element.height);
  ctx.save();
  ctx.translate(element.x, element.y);
  ctx.rotate((element.rotation * Math.PI) / 180);
  ctx.strokeStyle = color;
  ctx.fillStyle = withAlpha(color, element.type === "highlight" ? 0.22 : 0.1);
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (element.type) {
    case "rectangle":
      ctx.fillRect(0, 0, width, height);
      ctx.strokeRect(0, 0, width, height);
      break;
    case "ellipse":
      ctx.beginPath();
      ctx.ellipse(
        width / 2,
        height / 2,
        width / 2,
        height / 2,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
      break;
    case "line":
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      break;
    case "arrow": {
      const startY = height / 2;
      const endY = height / 2;
      ctx.beginPath();
      ctx.moveTo(0, startY);
      ctx.lineTo(width, endY);
      ctx.stroke();
      drawArrowHead(ctx, width, endY, 0, Math.max(7, lineWidth * 3));
      break;
    }
    case "checkbox": {
      const size = Math.min(width, height);
      ctx.fillStyle = "#fffdf8";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeRect(0, 0, size, size);
      if (element.checked) {
        ctx.beginPath();
        ctx.moveTo(size * 0.2, size * 0.52);
        ctx.lineTo(size * 0.43, size * 0.75);
        ctx.lineTo(size * 0.82, size * 0.25);
        ctx.stroke();
      }
      break;
    }
    case "highlight":
      ctx.fillRect(0, 0, width, height);
      break;
    default:
      break;
  }
  ctx.restore();
}

const sheetImages = new Map<string, Promise<HTMLImageElement>>();

/** Sheet images are large and reused on every page, so each is decoded once. */
function loadSheetImage(source: string): Promise<HTMLImageElement> {
  let pending = sheetImages.get(source);
  if (!pending) {
    pending = loadImage(source).catch(error => {
      sheetImages.delete(source);
      throw error;
    });
    sheetImages.set(source, pending);
  }
  return pending;
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error("Bild konnte nicht geladen werden."));
    image.src = source;
  });
}

async function drawElement(
  ctx: CanvasRenderingContext2D,
  element: PageElement,
  fonts: FontProject[],
  fallbackOnly = false
): Promise<void> {
  if (element.type === "text") {
    drawTextElement(
      ctx,
      element,
      fonts.find(font => font.id === element.fontId),
      fallbackOnly
    );
    return;
  }
  if (element.type === "image") {
    if (!element.src) return;
    try {
      const image = await loadImage(element.src);
      ctx.save();
      ctx.translate(element.x, element.y);
      ctx.rotate((element.rotation * Math.PI) / 180);
      ctx.drawImage(
        image,
        0,
        0,
        Math.max(1, element.width),
        Math.max(1, element.height)
      );
      ctx.restore();
    } catch {
      throw new Error(
        "Ein eingebettetes Bild konnte nicht geladen werden. Entferne oder ersetze das Bild und versuche es erneut."
      );
    }
    return;
  }
  void fonts;
  drawGraphicElement(ctx, element);
}

/**
 * Single visual source for PaperPreview, GoodNotes and image export.
 * Coordinates in page elements are always 96-DPI base pixels, not CSS pixels.
 */
export async function renderPage(
  page: StudioPage,
  fonts: FontProject[] = [],
  scale = 1,
  pageNumber = 1,
  /**
   * Text elements exported separately as editable ink. Of these, only the
   * characters without drawn ink are painted (in the fallback font, at their
   * exact layout position), so a missing character never turns the whole
   * block into pixels.
   */
  inkElementIds: ReadonlySet<string> = new Set()
): Promise<HTMLCanvasElement> {
  if (typeof document === "undefined")
    throw new Error("Seitenrendering ist nur im Browser verfügbar.");
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const base = pagePixelDimensions(page.paper);
  const target = pagePixelDimensions(page.paper, safeScale);
  if (target.width * target.height > MAX_RENDER_PIXELS) {
    throw new Error(
      "Die gewählte Auflösung ist für diese Papiergröße zu hoch."
    );
  }
  await loadFontVariants(fonts);
  if (document.fonts)
    await Promise.all([
      document.fonts.load('400 28px "Caveat"'),
      document.fonts.load('400 14px "Manrope"'),
    ]);
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const context = canvas.getContext("2d");
  if (!context)
    throw new Error("Canvas wird von diesem Browser nicht unterstützt.");
  context.scale(target.width / base.width, target.height / base.height);
  if (page.paper.type === "image" && page.paper.background) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, base.width, base.height);
    try {
      const sheet = await loadSheetImage(page.paper.background);
      context.imageSmoothingQuality = "high";
      context.drawImage(sheet, 0, 0, base.width, base.height);
    } catch {
      throw new Error("Das Blatt konnte nicht geladen werden.");
    }
  } else {
    drawPaperTemplate(context, page.paper, base.width, base.height, pageNumber);
  }
  for (const element of page.elements)
    await drawElement(context, element, fonts, inkElementIds.has(element.id));
  return canvas;
}

export interface PaperTextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Line height as a multiple of the font size, so lines land on the sheet lines. */
  lineHeight: number;
  lines: number;
}

/**
 * Distance from the top of a text block to the baseline of its first line for a
 * font. Text is drawn with the "top" baseline, so this is what places a line on
 * a ruled line. Falls back to a typical handwriting value outside the browser.
 */
export function baselineOffset(fontId: string, fontSize: number): number {
  if (typeof document === "undefined") return fontSize * 0.72;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return fontSize * 0.72;
  context.font = fontStyle({ fontSize }, getFontFamily(fontId || "caveat"));
  context.textBaseline = "alphabetic";
  const fromBaseline = context.measureText("H").actualBoundingBoxAscent;
  context.textBaseline = "top";
  const fromTop = context.measureText("H").actualBoundingBoxAscent;
  const offset = fromBaseline - fromTop;
  return Number.isFinite(offset) && offset > 0 ? offset : fontSize * 0.72;
}

/** The text block that puts every line of handwriting on the writing lines of a sheet. */
export function textBoxOnPaper(
  paper: PaperSettings,
  fontId: string,
  fontSize: number
): PaperTextBox | undefined {
  const layout = paper.textLayout;
  if (!layout) return undefined;
  const page = pagePixelDimensions(paper);
  const spacing = Math.max(1, mmToPx(layout.lineSpacing));
  const firstLine = mmToPx(layout.firstLine);
  const x = mmToPx(layout.insetLeft);
  const right = page.width - mmToPx(layout.insetRight);
  const bottomLimit = page.height - mmToPx(3);
  const lines = Math.max(
    1,
    Math.floor((bottomLimit - firstLine) / spacing) + 1
  );
  return {
    x,
    y: firstLine - baselineOffset(fontId, fontSize),
    width: Math.max(20, right - x),
    height: lines * spacing,
    lineHeight: spacing / Math.max(1, fontSize),
    lines,
  };
}

/** A stroke placed on the page, in page pixels (96 per inch, origin top left). */
export interface PageInkStroke {
  points: Array<{ x: number; y: number }>;
  width: number;
  color: string;
}

/**
 * True when a text element has at least one character drawn in its own
 * handwriting. Such a block is exported as GoodNotes ink character by
 * character; characters without ink are painted in the fallback font instead
 * of turning the whole block into pixels.
 */
export function canExportAsInk(
  element: PageElement,
  project: FontProject | undefined
): project is FontProject {
  if (element.type !== "text" || !project || !element.text.trim()) return false;
  return Array.from(element.text).some(
    character => !/\s/.test(character) && hasInkGlyph(project, character)
  );
}

/** Visible characters of a text element that its handwriting has no ink for. */
export function fallbackCharacters(
  element: PageElement,
  project: FontProject | undefined
): string[] {
  if (element.type !== "text") return [];
  return Array.from(element.text).filter(
    character => !/\s/.test(character) && !hasInkGlyph(project, character)
  );
}

/**
 * Lays a text element out exactly like the renderer (same line breaks, variant
 * cycling, alignment, compression and rotation) and returns the pen strokes of
 * every character instead of pixels.
 */
export function inkStrokesForElement(
  element: PageElement,
  project: FontProject
): PageInkStroke[] {
  if (typeof document === "undefined") return [];
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [];
  const { widthScale, slant } = writingSettings(element);
  const size = element.fontSize;
  const angle = (element.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toPage = (x: number, y: number) => ({
    x: element.x + x * cos - y * sin,
    y: element.y + x * sin + y * cos,
  });
  const color = safeColor(element.color, "#354c43");
  const { lines, baseline } = layoutText(ctx, element, project);
  const result: PageInkStroke[] = [];
  for (const line of lines) {
    let x = line.start;
    const baseY = line.top + baseline;
    for (const glyph of line.glyphs) {
      if (!/\s/.test(glyph.character))
        for (const stroke of glyphInkStrokes(
          project,
          glyph.character,
          glyph.variant
        ))
          result.push({
            color,
            width: Math.max(0.3, stroke.width * size),
            points: stroke.points.map(point =>
              toPage(
                x +
                  point.x * size * widthScale * line.squeeze +
                  slant * point.y * size,
                baseY - point.y * size
              )
            ),
          });
      x += glyph.advance * line.squeeze;
    }
  }
  return result;
}
