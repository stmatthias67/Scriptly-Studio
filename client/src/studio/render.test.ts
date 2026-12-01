import { describe, expect, it } from "vitest";
import { pagePixelDimensions } from "./render";
import { parsePageSelection, sanitizeFilename } from "./ExportDialog";
import { basePaper } from "./types";

describe("Dokumentlayout", () => {
  it("rechnet A4 verlässlich in die 96-DPI-Basis um", () => {
    const size = pagePixelDimensions(basePaper);
    expect(size.width).toBe(794);
    expect(size.height).toBe(1123);
  });

});

describe("Export-Seitenauswahl", () => {
  it("akzeptiert einzelne Seiten und Bereiche ohne Duplikate", () => {
    expect(parsePageSelection("1, 3-5, 4", 6)).toEqual([0, 2, 3, 4]);
  });

  it("lehnt ungültige Bereiche sicher ab", () => {
    expect(parsePageSelection("0, 2-x, 9", 4)).toEqual([]);
  });

  it("bereinigt Dateinamen ohne leeren Namen zu erzeugen", () => {
    expect(sanitizeFilename("  Mein: Dokument / 2026  ")).toBe(
      "Mein-Dokument-2026"
    );
    expect(sanitizeFilename("...")).toBe("scriptly-dokument");
  });
});
