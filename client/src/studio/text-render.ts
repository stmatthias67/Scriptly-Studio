/**
 * Connects the layout engine (sf/layout.ts) with fonts, the canvas and the
 * GoodNotes ink export. Every text element is parsed as Scriptly Format,
 * laid out on its writing grid and turned into a display list; preview,
 * image export and GoodNotes all use this one display list.
 */
import type { FontProject, PageElement, PaperSettings } from "./types";
import { paperDimensions } from "./types";
import {
  getFontFamily,
  glyphAdvanceEm,
  glyphInkStrokes,
  inkedVariants,
  installedFontsVersion,
  variantForOccurrence,
} from "./font-engine";
import { pressureWidth } from "./stroke-tools";
import { parseSf, looksLikeSf } from "./sf/parser";
import { escapeText } from "./sf/serialize";
import type { Align, SfDiagnostic } from "./sf/ast";
import {
  layoutDocument,
  type DocumentLayout,
  type DrawItem,
  type LayoutEnv,
  type WritingGrid,
} from "./sf/layout";
import { accentStrokes, resolveGlyph, type GlyphRecipe } from "./glyph-resolver";

export const PX_PER_MM = 96 / 25.4;
const mm = (value: number) => value * PX_PER_MM;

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

/** Height of one text line in page pixels for blocks without a writing grid. */
export function lineHeightPx(fontSize: number, lineHeight: number): number {
  return Math.max(1, fontSize * Math.max(MIN_LINE_HEIGHT, lineHeight));
}

/** Italic handwriting leans by this angle. */
const ITALIC_SHEAR = Math.tan((12 * Math.PI) / 180);
/** Pen width of a handwriting without drawn characters, in em. */
const DEFAULT_PEN_EM = 0.045;
const BOLD_FACTOR = 1.6;

/* ------------------------------------------------------------------ */
/* Writing grids                                                       */
/* ------------------------------------------------------------------ */

/**
 * The writing grid of a sheet for documents: where lines are, how far apart
 * and how wide the writing area is. Sheets with a measured text layout use
 * it exactly; drawn papers use their line spacing and margins.
 */
export function writingGridForPaper(paper: PaperSettings, fontSize: number): WritingGrid {
  const size = paperDimensions(paper);
  const width = mm(size.width);
  const height = mm(size.height);
  const layout = paper.textLayout;
  if (layout) {
    const L = Math.max(4, mm(layout.lineSpacing));
    const first = mm(layout.firstLine);
    const left = mm(layout.insetLeft);
    const right = width - mm(layout.insetRight);
    const bottom = height - mm(3);
    return {
      left,
      width: Math.max(20, right - left),
      firstBaseline: first,
      lineSpacing: L,
      lineCount: Math.max(1, Math.floor((bottom - first) / L) + 1),
    };
  }
  const ruled = ["lined", "custom", "grid", "dotted", "journal", "cornell", "study"].includes(paper.type);
  const L = ruled ? Math.max(4, mm(Math.max(2, paper.spacing))) : Math.max(8, fontSize * 1.45);
  const margin = mm(Math.max(0, paper.margin)) || mm(15);
  const left = Math.min(margin, width / 3);
  const first = (ruled ? Math.max(margin, L) : margin) + (ruled ? 0 : fontSize * 0.75);
  const firstBaseline = ruled ? Math.ceil((first - Math.min(margin, height / 3)) / L) * L + Math.min(margin, height / 3) : first;
  const bottom = height - Math.max(mm(8), margin);
  return {
    left,
    width: Math.max(20, width - left * 2),
    firstBaseline,
    lineSpacing: L,
    lineCount: Math.max(1, Math.floor((bottom - firstBaseline) / L) + 1),
  };
}

/** Geometry of a text element that writes on a grid (stored on the element). */
export function elementForGrid(grid: WritingGrid, fontSize: number) {
  return {
    x: grid.left,
    y: grid.firstBaseline - grid.lineSpacing * 0.9,
    width: grid.width,
    height: grid.lineCount * grid.lineSpacing,
    lineHeight: grid.lineSpacing / Math.max(1, fontSize),
    lineSpacing: grid.lineSpacing,
    firstBaseline: grid.firstBaseline,
    lines: grid.lineCount,
  };
}

/** The grid a stored element writes on; older elements derive it from their box. */
export function elementGrid(element: PageElement, pageHeight = Number.POSITIVE_INFINITY): WritingGrid {
  if (element.lineSpacing && element.firstBaseline !== undefined && element.lines) {
    return {
      left: element.x,
      width: Math.max(1, element.width),
      firstBaseline: element.firstBaseline,
      lineSpacing: element.lineSpacing,
      lineCount: element.lines,
    };
  }
  const L = lineHeightPx(element.fontSize, element.lineHeight);
  const firstBaseline = element.y + baselineOffset(element.fontId || "caveat", element.fontSize);
  let lineCount = Math.max(1, Math.floor((element.height + 0.5) / L));
  // Lines whose baseline lies below the page edge are not visible.
  if (Number.isFinite(pageHeight) && Math.abs(element.rotation % 360) < 0.01)
    lineCount = Math.max(1, Math.min(lineCount, Math.floor((pageHeight - firstBaseline) / L) + 1));
  return { left: element.x, width: Math.max(1, element.width), firstBaseline, lineSpacing: L, lineCount };
}

let baselineContext: CanvasRenderingContext2D | null | undefined;

/**
 * Distance from the top of a text block to the baseline of its first line for
 * a font (older elements are positioned by their top edge).
 */
export function baselineOffset(fontId: string, fontSize: number): number {
  const ctx = measureContext();
  if (!ctx) return fontSize * 0.72;
  if (baselineContext === undefined) baselineContext = ctx;
  ctx.font = `400 ${Math.max(1, fontSize)}px "${getFontFamily(fontId || "caveat")}", ${FALLBACK_FONT_STACK}`;
  ctx.textBaseline = "alphabetic";
  const fromBaseline = ctx.measureText("H").actualBoundingBoxAscent;
  ctx.textBaseline = "top";
  const fromTop = ctx.measureText("H").actualBoundingBoxAscent;
  ctx.textBaseline = "alphabetic";
  const offset = fromBaseline - fromTop;
  return Number.isFinite(offset) && offset > 0 ? offset : fontSize * 0.72;
}

/* ------------------------------------------------------------------ */
/* Fonts and glyph resolution                                          */
/* ------------------------------------------------------------------ */

let sharedContext: CanvasRenderingContext2D | null | undefined;

function measureContext(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (sharedContext === undefined) sharedContext = document.createElement("canvas").getContext("2d");
  return sharedContext;
}

const penCache = new Map<string, number>();

/** Average pen width of a handwriting in em, as drawn. */
export function penWidthEm(project: FontProject | undefined): number {
  if (!project) return DEFAULT_PEN_EM;
  const key = `${project.id}:${project.updatedAt}`;
  const cached = penCache.get(key);
  if (cached !== undefined) return cached;
  let sum = 0;
  let count = 0;
  for (const glyph of Object.values(project.glyphs ?? {}))
    for (const variant of glyph?.variants ?? [])
      for (const stroke of variant)
        for (const point of stroke.points ?? []) {
          sum += pressureWidth(stroke.width, point.pressure);
          count += 1;
          if (count > 20000) break;
        }
  // Drawing units: 400 per em (see font-engine CAP_HEIGHT).
  const value = count ? Math.min(0.2, Math.max(0.01, sum / count / 400)) : DEFAULT_PEN_EM;
  if (penCache.size > 50) penCache.clear();
  penCache.set(key, value);
  return value;
}

export interface FontSource {
  fontId: string;
  project?: FontProject;
  penEm: number;
  /** True if the handwriting (or the built-in font) has this character. */
  has(ch: string): boolean;
  family(variant: number): string;
}

export function fontSource(fontId: string, fonts: FontProject[]): FontSource {
  const project = fonts.find(font => font.id === fontId);
  return {
    fontId,
    project,
    penEm: penWidthEm(project),
    has: ch =>
      project ? inkedVariants(project.glyphs?.[ch]).length > 0 : true,
    family: variant => getFontFamily(project ? project.id : fontId || "caveat", variant),
  };
}

/** A resolved character in page pixels relative to its origin (baseline, y down). */
interface ExpandedGlyph {
  advance: number;
  parts: Array<
    | { k: "text"; ch: string; x: number; y: number; size: number; variant: number; fallback: boolean }
    | { k: "strokes"; lines: Array<Array<[number, number]>> }
  >;
}

const expandCache = new Map<string, ExpandedGlyph>();

function textAdvance(source: FontSource, ch: string, size: number, variant: number, fallback: boolean): number {
  // Own handwriting is measured from its strokes, exactly like the generated
  // font, so layout never depends on a font file being installed or rendered.
  if (!fallback && source.project) {
    const advance = glyphAdvanceEm(source.project, ch, variant);
    if (advance !== undefined) return advance * size;
  }
  const ctx = measureContext();
  if (!ctx) return size * (ch === " " ? 0.28 : 0.5);
  ctx.font = fallback
    ? `400 ${size}px ${FALLBACK_FONT_STACK}`
    : `400 ${size}px "${source.family(variant)}", ${FALLBACK_FONT_STACK}`;
  return ctx.measureText(ch).width;
}

/** Turns a character into handwriting, composed parts, pen strokes or fallback text. */
export function expandGlyph(source: FontSource, ch: string, size: number, variant: number): ExpandedGlyph {
  const key = `${installedFontsVersion}:${source.fontId}:${source.project?.updatedAt ?? 0}:${ch}:${size}:${variant}`;
  const cached = expandCache.get(key);
  if (cached) return cached;
  const recipe: GlyphRecipe = ch === " " ? { method: "hand", parts: [{ kind: "char", ch, dx: 0, dy: 0, scale: 1 }], extraAdvance: 0 } : resolveGlyph(ch, source.has);
  const parts: ExpandedGlyph["parts"] = [];
  let pen = 0;
  let previous = { start: 0, end: 0 };
  for (const part of recipe.parts) {
    const scale = part.scale;
    let x = pen + part.dx * size;
    const y = -part.dy * size;
    if (part.kind === "char") {
      const fallback = recipe.method === "fallback" || (ch !== " " && !source.has(part.ch));
      const partVariant = part.ch === ch ? variant : 0;
      parts.push({ k: "text", ch: part.ch, x, y, size: size * scale, variant: partVariant, fallback });
      pen = x + textAdvance(source, part.ch, size * scale, partVariant, fallback);
      previous = { start: x, end: pen };
    } else {
      if (part.overPrevious) x = (previous.start + previous.end) / 2 + part.dx * size;
      parts.push({
        k: "strokes",
        lines: part.strokes.map(stroke => stroke.map(([px, py]) => [x + px * size * scale, y - py * size * scale] as [number, number])),
      });
    }
  }
  if (recipe.accent) {
    const baseAdvance = pen / size;
    parts.push({
      k: "strokes",
      lines: accentStrokes(recipe.accent, baseAdvance).map(stroke => stroke.map(([px, py]) => [px * size, -py * size] as [number, number])),
    });
  }
  const result = {
    advance: Math.max(pen + recipe.extraAdvance * size, (recipe.minAdvance ?? 0) * size),
    parts,
  };
  if (expandCache.size > 20000) expandCache.clear();
  expandCache.set(key, result);
  return result;
}

/* ------------------------------------------------------------------ */
/* Element layout                                                      */
/* ------------------------------------------------------------------ */

export interface ElementLayout {
  layout: DocumentLayout;
  items: DrawItem[];
  overflow: boolean;
  diagnostics: SfDiagnostic[];
  source: FontSource;
}

export function layoutEnv(
  source: FontSource,
  fontSize: number,
  color: string,
  align: Align,
  lineSpacing: number
): LayoutEnv {
  return {
    fontSize,
    color,
    align,
    lineSpacing,
    penEm: source.penEm,
    measure: (ch, size, variant) => expandGlyph(source, ch, size, variant).advance,
    hasGlyph: ch => Boolean(source.project) && source.has(ch),
    variantFor: (ch, occurrence) =>
      source.project && source.has(ch) ? variantForOccurrence(source.project, ch, occurrence) : 0,
  };
}

/** SF text of an element; older bold/italic flags wrap plain text. */
function elementSource(element: PageElement): string {
  if ((element.bold || element.italic) && !looksLikeSf(element.text)) {
    let text = escapeText(element.text);
    if (element.bold) text = `[[SF:BOLD]]${text}[[/SF:BOLD]]`;
    if (element.italic) text = `[[SF:ITALIC]]${text}[[/SF:ITALIC]]`;
    return text;
  }
  return element.text;
}

const layoutCache = new Map<string, ElementLayout>();

export function layoutTextElement(
  element: PageElement,
  fonts: FontProject[],
  pageHeight = Number.POSITIVE_INFINITY
): ElementLayout {
  const source = fontSource(element.fontId, fonts);
  const grid = elementGrid(element, pageHeight);
  const text = elementSource(element);
  const key = [
    element.fontId,
    source.project?.updatedAt ?? 0,
    element.fontSize,
    element.color,
    element.align,
    grid.left,
    grid.width,
    grid.firstBaseline,
    grid.lineSpacing,
    grid.lineCount,
    fontsGeneration,
    installedFontsVersion,
    text,
  ].join("\u0001");
  const cached = layoutCache.get(key);
  if (cached) return cached;
  const parsed = parseSf(text);
  const layout = layoutDocument(
    parsed.blocks,
    layoutEnv(source, element.fontSize, element.color, element.align, grid.lineSpacing),
    grid
  )!;
  const result: ElementLayout = {
    layout,
    items: layout.pages[0]?.items ?? [],
    overflow: layout.pages.length > 1 || layout.pages.some(page => page.clipped),
    diagnostics: parsed.diagnostics,
    source,
  };
  if (layoutCache.size > 60) layoutCache.delete(layoutCache.keys().next().value as string);
  layoutCache.set(key, result);
  return result;
}

let fontsGeneration = 0;
/** Call after handwriting fonts were (re)installed so measurements are redone. */
export function invalidateTextLayouts(): void {
  fontsGeneration += 1;
  layoutCache.clear();
  expandCache.clear();
}

/* ------------------------------------------------------------------ */
/* Characters                                                          */
/* ------------------------------------------------------------------ */

/** Every visible character a display list writes. */
export function glyphCharacters(items: DrawItem[]): string[] {
  const set = new Set<string>();
  for (const item of items) if (item.k === "glyph" && !/\s/.test(item.ch)) set.add(item.ch);
  return [...set];
}

export interface MissingCharacter {
  ch: string;
  /** How Scriptly writes it meanwhile. */
  replacement: "compose" | "symbol" | "fallback";
}

/** Characters of a display list that the handwriting has not drawn. */
export function missingCharacters(items: DrawItem[], source: FontSource): MissingCharacter[] {
  if (!source.project) return [];
  return glyphCharacters(items)
    .filter(ch => !source.has(ch))
    .map(ch => {
      const method = resolveGlyph(ch, source.has).method;
      return { ch, replacement: method === "hand" ? "compose" : method };
    });
}

/* ------------------------------------------------------------------ */
/* Canvas drawing                                                      */
/* ------------------------------------------------------------------ */

function strokePolyline(ctx: CanvasRenderingContext2D, points: Array<[number, number]>, closed = false) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index += 1) ctx.lineTo(points[index][0], points[index][1]);
  if (points.length === 1) ctx.lineTo(points[0][0] + 0.01, points[0][1]);
  if (closed) ctx.closePath();
  ctx.stroke();
}

function pairs(flat: number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let index = 0; index + 1 < flat.length; index += 2) out.push([flat[index], flat[index + 1]]);
  return out;
}

/**
 * Paints a display list. With `paperOnly` only what cannot become GoodNotes
 * ink is painted: characters in the fallback font and highlighter marks.
 */
export function drawItems(
  ctx: CanvasRenderingContext2D,
  items: DrawItem[],
  source: FontSource,
  paperOnly = false
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  for (const item of items) {
    switch (item.k) {
      case "mark":
        ctx.fillStyle = item.color;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(item.x, item.y, item.w, item.h);
        ctx.globalAlpha = 1;
        break;
      case "glyph": {
        const expanded = expandGlyph(source, item.ch, item.size, item.variant);
        const pen = source.penEm * item.size * (item.bold ? BOLD_FACTOR : 1);
        for (const part of expanded.parts) {
          if (paperOnly && (part.k === "strokes" || !part.fallback)) continue;
          ctx.save();
          ctx.translate(item.x, item.y);
          if (item.italic) ctx.transform(1, 0, -ITALIC_SHEAR, 1, 0, 0);
          ctx.fillStyle = item.color;
          ctx.strokeStyle = item.color;
          if (part.k === "text" && !part.fallback && source.project) {
            // Handwriting is painted from its strokes, exactly like the
            // GoodNotes ink. Browsers fill the outlines of the generated font
            // differently (Safari shows boxes where a stroke runs back over
            // itself), so the font file is never used for painting.
            const strokes = glyphInkStrokes(source.project, part.ch, part.variant);
            for (const stroke of strokes) {
              ctx.lineWidth = Math.max(0.3, stroke.width * part.size * (item.bold ? BOLD_FACTOR : 1));
              strokePolyline(
                ctx,
                stroke.points.map(point => [part.x + point.x * part.size, part.y - point.y * part.size] as [number, number])
              );
            }
          } else if (part.k === "text") {
            ctx.font = part.fallback
              ? `${item.bold ? "700" : "400"} ${part.size}px ${FALLBACK_FONT_STACK}`
              : `400 ${part.size}px "${source.family(part.variant)}", ${FALLBACK_FONT_STACK}`;
            ctx.fillText(part.ch, part.x, part.y);
            if (item.bold && !part.fallback) {
              // Handwriting gets bolder like a thicker pen, not a different font.
              ctx.lineWidth = pen * (BOLD_FACTOR - 1);
              ctx.strokeText(part.ch, part.x, part.y);
            }
          } else {
            ctx.lineWidth = Math.max(0.5, pen);
            for (const line of part.lines) strokePolyline(ctx, line);
          }
          ctx.restore();
        }
        break;
      }
      case "line":
        if (paperOnly) break;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = Math.max(0.4, item.w);
        if (item.faint) ctx.globalAlpha = 0.75;
        strokePolyline(ctx, [
          [item.x1, item.y1],
          [item.x2, item.y2],
        ]);
        ctx.globalAlpha = 1;
        break;
      case "poly":
        if (paperOnly) break;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = Math.max(0.4, item.w);
        strokePolyline(ctx, pairs(item.pts), item.closed);
        break;
      case "dot":
        if (paperOnly) break;
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
  }
  ctx.restore();
}

/** Draws a text element (its first page of content) at its place on the page. */
export function drawTextElement(
  ctx: CanvasRenderingContext2D,
  element: PageElement,
  fonts: FontProject[],
  pageHeight: number,
  paperOnly = false
): void {
  if (!element.text) return;
  const { items, source } = layoutTextElement(element, fonts, pageHeight);
  ctx.save();
  if (element.rotation) {
    ctx.translate(element.x, element.y);
    ctx.rotate((element.rotation * Math.PI) / 180);
    ctx.translate(-element.x, -element.y);
  }
  drawItems(ctx, items, source, paperOnly);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Ink                                                                 */
/* ------------------------------------------------------------------ */

/** A stroke placed on the page, in page pixels (96 per inch, origin top left). */
export interface PageInkStroke {
  points: Array<{ x: number; y: number }>;
  width: number;
  color: string;
}

/**
 * Pen strokes of everything in a text element that can be real ink: drawn
 * handwriting, composed and pen-drawn characters, fraction bars, roots,
 * tables, number lines and coordinate systems.
 */
export function inkStrokesForElement(
  element: PageElement,
  fonts: FontProject[],
  pageHeight = Number.POSITIVE_INFINITY
): PageInkStroke[] {
  if (element.type !== "text" || !element.text) return [];
  const { items, source } = layoutTextElement(element, fonts, pageHeight);
  const angle = (element.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const place = (x: number, y: number) =>
    angle
      ? {
          x: element.x + (x - element.x) * cos - (y - element.y) * sin,
          y: element.y + (x - element.x) * sin + (y - element.y) * cos,
        }
      : { x, y };
  const out: PageInkStroke[] = [];
  const push = (points: Array<[number, number]>, width: number, color: string) => {
    if (points.length)
      out.push({ color, width: Math.max(0.3, width), points: points.map(([x, y]) => place(x, y)) });
  };
  for (const item of items) {
    switch (item.k) {
      case "glyph": {
        const expanded = expandGlyph(source, item.ch, item.size, item.variant);
        const boldFactor = item.bold ? BOLD_FACTOR : 1;
        const shear = item.italic ? ITALIC_SHEAR : 0;
        const at = (x: number, y: number): [number, number] => [item.x + x - shear * y, item.y + y];
        for (const part of expanded.parts) {
          if (part.k === "strokes") {
            for (const line of part.lines)
              push(line.map(([x, y]) => at(x, y)), source.penEm * item.size * boldFactor, item.color);
            continue;
          }
          if (part.fallback || !source.project) continue;
          for (const stroke of glyphInkStrokes(source.project, part.ch, part.variant))
            push(
              stroke.points.map(point => at(part.x + point.x * part.size, part.y - point.y * part.size)),
              stroke.width * part.size * boldFactor,
              item.color
            );
        }
        break;
      }
      case "line":
        push(
          [
            [item.x1, item.y1],
            [item.x2, item.y2],
          ],
          item.w,
          item.color
        );
        break;
      case "poly": {
        const points = pairs(item.pts);
        if (item.closed && points.length) points.push(points[0]);
        push(points, item.w, item.color);
        break;
      }
      case "dot":
        push(
          [
            [item.x - item.r * 0.1, item.y],
            [item.x + item.r * 0.1, item.y],
          ],
          item.r * 2,
          item.color
        );
        break;
      case "mark":
        break;
    }
  }
  return out;
}

/** Characters of an element that end up in the fallback font (painted on the paper). */
export function fallbackCharacters(
  element: PageElement,
  fonts: FontProject[],
  pageHeight = Number.POSITIVE_INFINITY
): string[] {
  if (element.type !== "text" || !element.text) return [];
  const { items, source } = layoutTextElement(element, fonts, pageHeight);
  if (!source.project) return [];
  const out: string[] = [];
  for (const item of items)
    if (item.k === "glyph" && expandGlyph(source, item.ch, item.size, item.variant).parts.some(part => part.k === "text" && part.fallback))
      out.push(item.ch);
  return out;
}
