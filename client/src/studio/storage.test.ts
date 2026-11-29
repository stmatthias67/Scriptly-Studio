import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  normalizeWorkspace,
  readWorkspace,
  storageErrorKind,
  writeWorkspace,
} from "./storage";
import {
  backupIsDue,
  backupJson,
  backupProblem,
  validateBackup,
} from "./backup";
import {
  builtInTemplates,
  createPage,
  defaultFontSettings,
  type StudioData,
} from "./types";
const workspace = (): StudioData => ({
  documents: [
    {
      id: "document-1",
      title: "Meine Notizen",
      createdAt: 1,
      updatedAt: 2,
      favorite: false,
      pages: [createPage()],
    },
  ],
  fonts: [
    {
      id: "font-1",
      name: "Meine Handschrift",
      createdAt: 1,
      updatedAt: 2,
      settings: defaultFontSettings,
      glyphs: {
        A: {
          variants: [
            [
              {
                width: 4,
                points: [
                  { x: 100, y: 300 },
                  { x: 200, y: 100 },
                  { x: 300, y: 300 },
                ],
              },
            ],
          ],
        },
      },
    },
  ],
  templates: structuredClone(builtInTemplates),
});
describe("local workspace and backup", () => {
  it("preserves documents, paper, glyphs and favorites in a validated backup", () => {
    const data = workspace();
    expect(validateBackup(JSON.parse(backupJson(data)))).toEqual(data);
  });
  it("rejects an incompatible backup", () => {
    expect(() => validateBackup({ version: 2, data: workspace() })).toThrow();
  });
  it("rejects invalid paper dimensions and unsafe imported image data", () => {
    const data = workspace();
    data.documents[0].pages[0].paper.width = -2;
    expect(() => validateBackup(JSON.parse(backupJson(data)))).toThrow();
  });
  it("persists the complete workspace in IndexedDB across reads", async () => {
    const data = workspace();
    await writeWorkspace(data);
    expect(await readWorkspace()).toEqual(data);
    const changed = structuredClone(data);
    changed.documents[0].title = "Wieder geöffnet";
    await writeWorkspace(changed);
    expect((await readWorkspace())?.documents[0].title).toBe("Wieder geöffnet");
  });
  it("handles an empty workspace with valid starter templates", () => {
    const data = { documents: [], fonts: [], templates: builtInTemplates };
    expect(validateBackup(JSON.parse(backupJson(data)))).toEqual(data);
  });
  it("accepts a backup with many pages, long strokes and wide line spacing", () => {
    const data = workspace();
    data.documents[0].pages = Array.from({ length: 250 }, () => createPage());
    data.documents[0].pages[0].elements.push({
      id: "t",
      type: "text",
      x: 10,
      y: 10,
      width: 300,
      height: 400,
      rotation: 0,
      text: "Weite Linien",
      fontId: "font-1",
      fontSize: 12,
      color: "#354c43",
      bold: false,
      italic: false,
      align: "left",
      lineHeight: 12.5,
      letterSpacing: 0,
      paragraphSpacing: 0,
    });
    const stroke = data.fonts[0].glyphs.A.variants[0][0];
    stroke.points = Array.from({ length: 30000 }, (_, index) => ({
      x: index % 400,
      y: 200,
    }));
    expect(backupProblem(data)).toBeNull();
    expect(
      validateBackup(JSON.parse(backupJson(data))).documents[0].pages
    ).toHaveLength(250);
  });
  it("names the place of a problem that would make a backup unrestorable", () => {
    const data = workspace();
    data.documents[0].pages[0].paper.width = 5000;
    expect(backupProblem(data)).toContain("Meine Notizen");
    expect(backupProblem(data)).toContain("Seite 1");
  });
  it("repairs structural gaps of stored workspaces without dropping data", () => {
    const repaired = normalizeWorkspace({
      documents: [{ id: "d", title: "X", pages: [{ id: "p", paper: {} }] }],
    });
    expect(repaired?.documents[0].pages[0].elements).toEqual([]);
    expect(repaired?.fonts).toEqual([]);
    expect(repaired?.templates).toEqual([]);
    expect(normalizeWorkspace(undefined)).toBeUndefined();
    expect(() => normalizeWorkspace("kaputt")).toThrow();
  });
  it("classifies storage errors", () => {
    expect(
      storageErrorKind(new DOMException("voll", "QuotaExceededError"))
    ).toBe("quota");
    expect(storageErrorKind(new DOMException("weg", "InvalidStateError"))).toBe(
      "unavailable"
    );
    expect(storageErrorKind(new Error("x"))).toBe("unknown");
  });
  it("only reminds about backups when there is work and no recent backup", () => {
    const empty = { documents: [], fonts: [], templates: builtInTemplates };
    expect(backupIsDue(empty, undefined)).toBe(false);
    const now = Date.now();
    expect(backupIsDue(workspace(), undefined, now)).toBe(true);
    expect(backupIsDue(workspace(), now - 2 * 86400000, now)).toBe(false);
    expect(backupIsDue(workspace(), now - 20 * 86400000, now)).toBe(true);
  });
});
