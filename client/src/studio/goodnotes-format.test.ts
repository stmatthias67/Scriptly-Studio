import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  buildGoodnotesNotebook,
  bv41,
  latin1,
  pageOrderKey,
  pb,
  strokeBlob,
} from "./goodnotes-format";
import { BLANK_NOTEBOOK_BASE64 } from "./goodnotes-shell";

const stroke = {
  points: [
    [100, 200],
    [150, 260],
    [200, 200],
  ] as Array<[number, number]>,
  width: 3,
  rgba: [0.2, 0.3, 0.25, 1] as [number, number, number, number],
};

async function shellNames() {
  const zip = await JSZip.loadAsync(latin1.encode(atob(BLANK_NOTEBOOK_BASE64)));
  return Object.keys(zip.files).filter(name => !zip.files[name].dir);
}

describe("native GoodNotes notebooks", () => {
  it("frames point data as an LZ4 literal block in Apple's bv41 frame", () => {
    const raw = strokeBlob(stroke.points, stroke.width);
    expect(latin1.decode(raw.subarray(0, 4))).toBe("tpl\0");
    expect(new DataView(raw.buffer).getUint32(4, true)).toBe(raw.length);
    const framed = bv41(raw);
    expect(latin1.decode(framed.subarray(0, 4))).toBe("bv41");
    expect(latin1.decode(framed.subarray(framed.length - 4))).toBe("bv4$");
    expect(new DataView(framed.buffer).getUint32(4, true)).toBe(raw.length);
  });

  it("writes a .goodnotes archive with renewed IDs, the strokes and the paper", async () => {
    const paperPdf = latin1.encode("%PDF-1.3\n% test paper\n");
    const bytes = await buildGoodnotesNotebook({
      strokes: [stroke, { ...stroke, points: [[300, 300]] }],
      paperPdf,
    });
    const zip = await JSZip.loadAsync(bytes);
    const names = Object.keys(zip.files).filter(name => !zip.files[name].dir);
    const original = await shellNames();
    expect(names).toHaveLength(original.length);
    expect(names).toContain("index.notes.pb");
    // Every page and attachment gets a fresh ID, so each export is its own notebook.
    const originalIds = original.filter(name => name.includes("/"));
    for (const name of originalIds) expect(names).not.toContain(name);

    const notePath = names.find(name => name.startsWith("notes/"))!;
    const records = pb.records(await zip.file(notePath)!.async("uint8array"));
    expect(records).toHaveLength(4); // header + body per stroke
    const body = pb.fields(records[1]).find(field => field.f === 7)!
      .v as Uint8Array;
    const blob = pb.fields(body).find(field => field.f === 2)!.v as Uint8Array;
    expect(latin1.decode(blob.subarray(0, 4))).toBe("bv41");

    // The notes index must point at the renamed stroke file.
    const index = latin1.decode(
      await zip.file("index.notes.pb")!.async("uint8array")
    );
    expect(index).toContain(notePath.slice("notes/".length));

    const attachment = names.find(name => name.startsWith("attachments/"))!;
    expect(await zip.file(attachment)!.async("uint8array")).toEqual(paperPdf);
  });

  it("puts all pages of a document into one notebook, in order", async () => {
    for (const count of [1, 2, 10, 25]) {
      const pages = Array.from({ length: count }, (_, index) => ({
        strokes: Array.from({ length: index + 1 }, () => stroke),
        paperPdf: latin1.encode(`%PDF-1.3\n% Seite ${index + 1}\n`),
      }));
      const bytes = await buildGoodnotesNotebook(pages);
      const zip = await JSZip.loadAsync(bytes);
      const names = Object.keys(zip.files).filter(name => !zip.files[name].dir);
      const notes = names.filter(name => name.startsWith("notes/"));
      const attachments = names.filter(name => name.startsWith("attachments/"));
      expect(notes).toHaveLength(count);
      expect(attachments).toHaveLength(count);

      const events = pb.records(await zip.file("index.events.pb")!.async("uint8array"));
      const kind = (record: Uint8Array) =>
        pb.fields(record).find(field => field.f >= 2 && field.wt === 2)?.f;
      const of = (number: number) => events.filter(record => kind(record) === number);
      expect(of(30)).toHaveLength(1); // one document
      expect(of(6)).toHaveLength(count); // PDF attachments
      expect(of(2)).toHaveLength(count); // pages
      expect(of(54)).toHaveLength(count); // page entries with order keys
      expect(of(104)).toHaveLength(count); // note layers
      expect(of(10)).toHaveLength(1); // view state

      // One shared document ID, distinct page IDs.
      const uuid = /[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/g;
      const documentId = latin1.decode(of(30)[0]).match(uuid)![0];
      const pageIds = of(2).map(record => latin1.decode(record).match(uuid)![0]);
      expect(new Set(pageIds).size).toBe(count);
      for (const record of [...of(2), ...of(54), ...of(104), ...of(6)])
        expect(latin1.decode(record)).toContain(documentId);

      // Page entries reference their page and sort in page order.
      const entries = of(54).map(record => latin1.decode(record));
      entries.forEach((entry, index) => expect(entry).toContain(pageIds[index]));
      const orderKeys = Array.from({ length: count }, (_, index) => pageOrderKey(index));
      entries.forEach((entry, index) => expect(entry).toContain(orderKeys[index]));
      expect([...orderKeys].sort()).toEqual(orderKeys);

      // Each page references its own attachment, which exists with its own paper.
      const attachmentIds = of(6).map(record => latin1.decode(record).match(uuid)![0]);
      for (const [index, record] of of(2).entries()) {
        expect(latin1.decode(record)).toContain(attachmentIds[index]);
        const file = `attachments/${attachmentIds[index]}`;
        expect(names).toContain(file);
        const paper = await zip.file(file)!.async("uint8array");
        expect(latin1.decode(paper)).toContain(`Seite ${index + 1}`);
        // The attachment event states the real byte size of its PDF.
        const inner = pb.fields(of(6)[index]).find(field => field.f === 6)!.v as Uint8Array;
        expect(Number(pb.fields(inner).find(field => field.f === 5)!.v)).toBe(paper.length);
      }
      // Every note layer has its stroke file with that page's strokes, in order.
      const noteIndex = latin1.decode(await zip.file("index.notes.pb")!.async("uint8array"));
      for (const [index, record] of of(104).entries()) {
        const id = latin1.decode(record).match(uuid)![0];
        expect(noteIndex).toContain(`notes/${id}`);
        const strokes = pb.records(await zip.file(`notes/${id}`)!.async("uint8array"));
        expect(strokes).toHaveLength((index + 1) * 2);
      }
    }
  });

  it("keeps the order keys the same length and strictly increasing", () => {
    expect(pageOrderKey(0)).toBe("Fzar2");
    let previous = pageOrderKey(0);
    for (let index = 1; index < 2000; index += 1) {
      const key = pageOrderKey(index);
      expect(key).toHaveLength(5);
      expect(key > previous).toBe(true);
      previous = key;
    }
  });
});
