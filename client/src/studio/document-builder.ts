/**
 * Builds the pages of a document from its source (content + settings).
 *
 * The whole content is laid out once on the writing grid of the chosen sheet
 * and split into pages at row boundaries. Each page stores exactly its own
 * part as SF text in one fixed text element, so preview, export and backups
 * work page by page, and laying a page out again yields the same rows.
 */
import { createPage, createText, defaultSettings, uid } from "./types";
import type { DocumentSource, FontProject, PageElement, StudioDocument, StudioPage } from "./types";
import { parseSf } from "./sf/parser";
import { serializeDocument } from "./sf/serialize";
import { firstRowIndex, layoutDocument, sliceBlocks } from "./sf/layout";
import type { Block, Inline, SfDiagnostic } from "./sf/ast";
import {
  elementForGrid,
  fontSource,
  layoutEnv,
  missingCharacters,
  writingGridForPaper,
  type MissingCharacter,
} from "./text-render";

/** Most pages a single document may produce (the backup limit per document). */
export const MAX_DOCUMENT_PAGES = 2000;
export const MAX_SOURCE_LENGTH = 100_000;

export type BuildResult =
  | {
      ok: true;
      pages: StudioPage[];
      diagnostics: SfDiagnostic[];
      missing: MissingCharacter[];
      isSf: boolean;
    }
  | { ok: false; reason: "too-long"; diagnostics: SfDiagnostic[] }
  | { ok: false; reason: "page-limit"; needed: number; diagnostics: SfDiagnostic[] };

function plainText(blocks: Block[]): string | null {
  const inline = (nodes: Inline[]): string | null => {
    let out = "";
    for (const node of nodes) {
      if (node.t === "text") out += node.v;
      else if (node.t === "br") out += "\n";
      else return null;
    }
    return out;
  };
  const parts: string[] = [];
  for (const block of blocks) {
    if (block.t !== "p" || block.align) return null;
    const text = inline(block.c);
    if (text === null) return null;
    parts.push(text);
  }
  return parts.join("\n");
}

export function buildPages(
  source: DocumentSource,
  fonts: FontProject[],
  pageLimit = MAX_DOCUMENT_PAGES,
  previous: StudioPage[] = []
): BuildResult {
  const parsed = parseSf(source.text.slice(0, MAX_SOURCE_LENGTH));
  const font = fontSource(source.fontId, fonts);
  const grid = writingGridForPaper(source.paper, source.fontSize);
  const layout = layoutDocument(
    parsed.blocks,
    layoutEnv(font, source.fontSize, source.color, source.align, grid.lineSpacing),
    grid,
    MAX_DOCUMENT_PAGES
  );
  if (!layout) return { ok: false, reason: "too-long", diagnostics: parsed.diagnostics };
  if (layout.pages.length > pageLimit)
    return { ok: false, reason: "page-limit", needed: layout.pages.length, diagnostics: parsed.diagnostics };
  const first = firstRowIndex(layout.rows);
  const geometry = elementForGrid(grid, source.fontSize);
  const pages = layout.pages.map((laid, index) => {
    const blocks = sliceBlocks(
      parsed.blocks,
      laid.rows.map(placed => placed.row),
      first
    );
    const plain = parsed.isSf ? null : plainText(blocks);
    const text = plain ?? (blocks.length ? serializeDocument(blocks) : "");
    const old = previous[index];
    const page = createPage(source.paper);
    if (old) page.id = old.id;
    const element: PageElement = {
      ...createText({ ...defaultSettings, defaultFontId: source.fontId }),
      id: old?.elements.find(item => item.type === "text")?.id ?? uid(),
      ...geometry,
      text,
      fontId: source.fontId,
      fontSize: source.fontSize,
      color: source.color,
      align: source.align,
      letterSpacing: 0,
      paragraphSpacing: 0,
      locked: true,
    };
    // Pictures and shapes of older documents stay on their page.
    const kept = (old?.elements ?? []).filter(item => item.type !== "text");
    page.elements = [element, ...kept];
    return page;
  });
  // Older pages beyond the new end keep their pictures and shapes.
  for (const old of previous.slice(pages.length)) {
    const kept = old.elements.filter(item => item.type !== "text");
    if (kept.length) pages.push({ ...structuredClone(old), paper: source.paper, elements: kept });
  }
  return {
    ok: true,
    pages,
    diagnostics: parsed.diagnostics,
    missing: missingCharacters(
      layout.pages.flatMap(page => page.items),
      font
    ),
    isSf: parsed.isSf,
  };
}

/**
 * The source of a document. Documents made before Scriptly Format have none;
 * their text blocks are joined in page order and the first block's settings
 * are taken over.
 */
export function documentSource(document: StudioDocument, fallbackFontId = ""): DocumentSource {
  if (document.source) return document.source;
  const texts = document.pages.flatMap(page => page.elements.filter(element => element.type === "text"));
  const first = texts[0];
  return {
    text: texts.map(element => element.text).join("\n"),
    fontId: first?.fontId || fallbackFontId,
    color: first?.color ?? defaultSettings.defaultColor,
    fontSize: first?.fontSize ?? defaultSettings.defaultFontSize,
    align: first?.align ?? "left",
    paper: structuredClone(document.pages[0]?.paper ?? defaultSettings.defaultPaper),
  };
}

export function buildFailureMessage(result: Exclude<BuildResult, { ok: true }>, pageLimit: number): string {
  if (result.reason === "too-long")
    return `Dieser Inhalt bräuchte mehr als ${MAX_DOCUMENT_PAGES} Seiten. Teile ihn bitte auf mehrere Dokumente auf.`;
  return `Dein Inhalt braucht ${result.needed} Seiten. Im kostenlosen Plan sind es höchstens ${pageLimit}. Kürze den Text oder wechsle zu Pro.`;
}
