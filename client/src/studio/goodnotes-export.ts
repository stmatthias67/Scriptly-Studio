import {
  canExportAsInk,
  fallbackCharacters,
  inkStrokesForElement,
  renderPage,
} from "./render";
import {
  buildGoodnotesNotebook,
  GN_PAGE_PT,
  GN_PER_PT,
  type GoodNotesStroke,
  type NotebookPage,
} from "./goodnotes-format";
import {
  paperDimensions,
  type FontProject,
  type StudioDocument,
} from "./types";

const PT_PER_PX = 72 / 96;
const PT_PER_MM = 72 / 25.4;

export interface GoodNotesFile {
  /** File name including the .goodnotes extension. */
  name: string;
  bytes: Uint8Array;
}

export interface GoodNotesExport {
  /** Exactly one notebook holding all exported pages. */
  files: GoodNotesFile[];
  /** Number of pages inside the notebook. */
  pages: number;
  /** Text blocks written as GoodNotes ink. */
  inkBlocks: number;
  /** Text blocks without any drawn character; they stay part of the paper. */
  flatBlocks: number;
  /**
   * Characters inside ink blocks that the handwriting has no glyph for. They are
   * painted on the paper in the fallback font at their exact position, while
   * the rest of the block stays ink.
   */
  fallbackCharacters: number;
  /** The distinct characters behind fallbackCharacters, for the hint. */
  fallbackSet: string[];
}

function canvasToJpeg(
  canvas: HTMLCanvasElement,
  quality = 0.9
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => {
        if (!blob) {
          reject(new Error("Die Seite konnte nicht gespeichert werden."));
          return;
        }
        blob
          .arrayBuffer()
          .then(buffer => resolve(new Uint8Array(buffer)))
          .catch(() =>
            reject(new Error("Die Seite konnte nicht gespeichert werden."))
          );
      },
      "image/jpeg",
      quality
    );
  });
}

function rgba(color: string): [number, number, number, number] {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  const hex = match ? match[1] : "354c43";
  const [r, g, b] = [0, 2, 4].map(
    offset => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
  );
  return [r, g, b, 1];
}

/**
 * Builds one native GoodNotes notebook that holds every selected page in
 * order. The paper (sheet, images, shapes, characters in the fallback font)
 * becomes each page's background; handwriting from your own fonts and all
 * pen-drawn parts (fraction bars, roots, tables, coordinate systems) become
 * real GoodNotes ink that can be erased and edited.
 */
export async function buildGoodnotesFiles(
  document: StudioDocument,
  fonts: FontProject[],
  indexes: number[],
  baseName: string,
  dpi = 150,
  onProgress?: (current: number, total: number) => void
): Promise<GoodNotesExport> {
  const { jsPDF } = await import("jspdf");
  const pages: NotebookPage[] = [];
  let inkBlocks = 0;
  let flatBlocks = 0;
  let fallbackCount = 0;
  const fallbackSet = new Set<string>();
  for (let position = 0; position < indexes.length; position += 1) {
    const index = indexes[position];
    const page = document.pages[index];
    onProgress?.(position + 1, indexes.length);

    const size = paperDimensions(page.paper);
    const pageHeightPx = (size.height / 25.4) * 96;
    const inkElements = page.elements.filter(element =>
      canExportAsInk(
        element,
        fonts.find(font => font.id === element.fontId)
      )
    );
    inkBlocks += inkElements.length;
    for (const element of inkElements) {
      const missing = fallbackCharacters(element, fonts, pageHeightPx);
      fallbackCount += missing.length;
      missing.forEach(character => fallbackSet.add(character));
    }
    flatBlocks +=
      page.elements.filter(
        element => element.type === "text" && element.text.trim()
      ).length - inkElements.length;

    // The notebook page is A4 portrait; other sheet sizes are fitted and centred.
    const widthPt = size.width * PT_PER_MM;
    const heightPt = size.height * PT_PER_MM;
    const fit = Math.min(
      GN_PAGE_PT.width / widthPt,
      GN_PAGE_PT.height / heightPt
    );
    const offsetX = (GN_PAGE_PT.width - widthPt * fit) / 2;
    const offsetY = (GN_PAGE_PT.height - heightPt * fit) / 2;

    // Rendering first also installs the handwriting fonts the ink layout measures with.
    // Ink blocks only contribute what cannot be ink to the paper.
    const background = await renderPage(
      page,
      fonts,
      dpi / 96,
      index + 1,
      new Set(inkElements.map(element => element.id))
    );
    const paper = new jsPDF({
      unit: "pt",
      format: [GN_PAGE_PT.width, GN_PAGE_PT.height],
      orientation: "portrait",
      compress: true,
    });
    paper.addImage(
      await canvasToJpeg(background),
      "JPEG",
      offsetX,
      offsetY,
      widthPt * fit,
      heightPt * fit,
      undefined,
      "FAST"
    );
    background.width = 0;
    background.height = 0;
    let thumbnailJpeg: Uint8Array | undefined;
    if (position === 0) {
      const thumbnail = await renderPage(page, fonts, 0.5, index + 1);
      thumbnailJpeg = await canvasToJpeg(thumbnail, 0.85);
      thumbnail.width = 0;
      thumbnail.height = 0;
    }

    const toGn = PT_PER_PX * fit * GN_PER_PT;
    const strokes: GoodNotesStroke[] = inkElements.flatMap(element =>
      inkStrokesForElement(element, fonts, pageHeightPx).map(stroke => ({
        rgba: rgba(stroke.color),
        width: stroke.width * toGn,
        points: stroke.points.map(
          point =>
            [
              (offsetX + point.x * PT_PER_PX * fit) * GN_PER_PT,
              (offsetY + point.y * PT_PER_PX * fit) * GN_PER_PT,
            ] as [number, number]
        ),
      }))
    );
    pages.push({
      strokes,
      paperPdf: new Uint8Array(paper.output("arraybuffer")),
      thumbnailJpeg,
    });
  }
  const bytes = await buildGoodnotesNotebook(pages);
  return {
    files: [{ name: `${baseName}.goodnotes`, bytes }],
    pages: pages.length,
    inkBlocks,
    flatBlocks,
    fallbackCharacters: fallbackCount,
    fallbackSet: [...fallbackSet],
  };
}
