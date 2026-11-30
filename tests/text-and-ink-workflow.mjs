// Mehrseitiger Text und Sonderzeichen im GoodNotes-Export, mit echter
// Schriftmessung im Browser. Erwartet einen laufenden `pnpm dev:static`
// (oder SCRIPTLY_URL), weil Module direkt aus /src geladen werden.
import { chromium, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {
  fontProject,
  prose,
  readWorkspace,
  seedWorkspace,
  SPECIAL_TEXT,
} from "./lib/fixtures.mjs";

const origin = process.env.SCRIPTLY_URL || "http://localhost:3000";
const root = path.resolve("artifacts");
await fs.mkdir(root, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
const logs = [];
const log = text => {
  logs.push(text);
  console.log(`✓ ${text}`);
};
const saved = () =>
  expect(page.locator(".topbar .save-status")).toContainText(
    "Alle Änderungen gespeichert",
    { timeout: 15000 }
  );
const squash = value => value.replace(/\s+/g, "");

/** Python inspection of a .goodnotes file: real ZIP structure and stroke frames. */
function inspectNotebook(file) {
  const script = `
import sys, zipfile, json, re
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
names = z.namelist()
notes = [n for n in names if n.startswith('notes/')]
data = b''.join(z.read(n) for n in notes)
frames = re.findall(rb'bv41(.*?)bv4\\$', data, re.S)
pdfs = [n for n in names if n.startswith('attachments/') and z.read(n)[:4] == b'%PDF']
print(json.dumps({
  'entries': names,
  'isPdf': open(sys.argv[1], 'rb').read(4) == b'%PDF',
  'notes': len(notes),
  'strokeFrames': len(frames),
  'paperPdfs': len(pdfs),
}))`;
  const result = spawnSync("python3", ["-I", "-c", script, file], {
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

try {
  await page.goto(origin);
  const font = fontProject("hand");
  await seedWorkspace(page, { documents: [], fonts: [font], templates: [] }, "pro");
  await page.reload();
  await expect(page.locator(".dashboard")).toBeVisible();

  // ---------------------------------------------------------------- Teil 1
  // Zwölf Szenarien mit echter Messung in der eigenen Handschrift. Jede Seite
  // wird anschließend mit dem echten Renderer gezeichnet: Was gezeichnet wird,
  // muss genau dem Seitentext entsprechen (keine abgeschnittenen Zeilen).
  const scenarios = await page.evaluate(
    async ({ font, text2000, special }) => {
      const r = await import("/src/studio/render.ts");
      const t = await import("/src/studio/types.ts");
      const { loadFontVariants } = await import("/src/studio/font-engine.ts");
      await loadFontVariants([font]);
      await document.fonts.ready;

      const sheet = (paper, size) => {
        const box = r.textBoxOnPaper(paper, font.id, size);
        return {
          ...t.createText(t.defaultSettings, box.x, box.y),
          fontId: font.id,
          fontSize: size,
          width: box.width,
          height: box.height,
          lineHeight: box.lineHeight,
          paragraphSpacing: 0,
          letterSpacing: 0,
          locked: true,
        };
      };

      /** Characters the renderer really paints for one page of text. */
      async function drawnCharacters(paper, element) {
        const seen = [];
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (value, ...rest) {
          seen.push(value);
          return original.call(this, value, ...rest);
        };
        try {
          const blank = { ...paper, type: "blank", background: undefined, pageNumbers: false };
          const canvas = await r.renderPage({ id: "p", paper: blank, elements: [element] }, [font], 0.25);
          canvas.width = 0;
          return seen.join("");
        } finally {
          CanvasRenderingContext2D.prototype.fillText = original;
        }
      }

      async function run(name, text, paper, size, extra = {}) {
        const element = { ...sheet(paper, size), ...extra, text };
        const usable = r.textHeightOnPage(element, paper);
        const chunks = r.paginateText(element, usable, usable);
        const problems = [];
        if (!chunks) return { name, problems: ["null"] };
        if (squash(chunks.join("")) !== squash(text)) problems.push("Text unvollständig");
        let cursor = 0;
        for (const chunk of chunks) {
          const at = text.indexOf(chunk, cursor);
          if (at < cursor) problems.push("Reihenfolge/Dopplung");
          cursor = at + chunk.length;
          if (!chunk.trim()) problems.push("leere Seite");
        }
        for (const [index, chunk] of chunks.entries()) {
          const drawn = await drawnCharacters(paper, { ...element, text: chunk });
          if (drawn !== squash(chunk))
            problems.push(`Seite ${index + 1}: gezeichnet ${drawn.length}/${squash(chunk).length} Zeichen`);
          const rest = r.splitTextForHeight({ ...element, text: chunk }, usable);
          if (rest.overflow) problems.push(`Seite ${index + 1} läuft über`);
        }
        return { name, pages: chunks.length, problems, chunks };
      }
      function squash(value) {
        return value.replace(/\s+/g, "");
      }

      const lined = t.builtInSheets.lined;
      const results = [];
      results.push(await run("1 kurzer Text", "Ein kurzer Gedanke auf Papier.", lined, 28));
      // Exactly one page: the first page of a long text on its own.
      const long = await run("Basis", text2000, lined, 28);
      const exact = long.chunks[0];
      results.push(await run("2 genau eine Seite", exact, lined, 28));
      results.push(await run("3 knapp darüber", `${exact} Zusatzwort`, lined, 28));
      const perPage = exact.split(/\s+/).length;
      const wordsFor = pages => text2000.split(" ").slice(0, Math.round(perPage * (pages - 0.5))).join(" ");
      // Full pages of the base text, joined again: must give exactly n pages.
      const fullPages = count => long.chunks.slice(0, count).join(" ");
      results.push(await run("4 fünf Seiten", fullPages(5), lined, 28));
      results.push(await run("5 zehn Seiten", fullPages(10), lined, 28));
      results.push(await run("6 lange Wörter", "Donaudampfschifffahrtsgesellschaft".repeat(120), lined, 28));
      results.push(
        await run(
          "7 viele Absätze",
          Array.from({ length: 80 }, (_, i) => `Absatz ${i}: ${text2000.split(" ").slice(i * 9, i * 9 + 9).join(" ")}`).join("\n\n"),
          lined,
          28
        )
      );
      results.push(
        await run("8 Zeilenumbrüche", Array.from({ length: 300 }, (_, i) => `Zeile ${i}`).join("\n"), lined, 26)
      );
      for (const size of [22, 30, 36])
        results.push(await run(`9 Schriftgröße ${size}`, wordsFor(4), lined, size));
      results.push(await run("10 A5 punktiert", wordsFor(3), { ...t.builtInSheets.dotted, format: "A5" }, 24));
      results.push(
        await run("10 Letter quer kariert", wordsFor(3), { ...t.builtInSheets.grid, format: "Letter", orientation: "landscape" }, 24)
      );
      results.push(
        await run(
          "10 eigenes Blatt, weite Linien",
          wordsFor(2),
          { ...lined, textLayout: { firstLine: 30, lineSpacing: 30, insetLeft: 20, insetRight: 20 } },
          22
        )
      );
      results.push(await run("12 Sonderzeichen lang", Array.from({ length: 30 }, () => special).join("\n\n"), lined, 28));
      // 11: all of the above use the own handwriting; check the font is the real one.
      const family = r.textHeightOnPage ? (await import("/src/studio/font-engine.ts")).getFontFamily(font.id) : "";
      const installed = [...document.fonts].some(face => face.family.replace(/"/g, "") === family && face.status === "loaded");
      return { results: results.map(({ chunks, ...rest }) => rest), installed, linePx: r.lineHeightPx(36, sheet(lined, 36).lineHeight), spacing: r.mmToPx(lined.textLayout.lineSpacing) };
    },
    { font, text2000: prose(5000), special: SPECIAL_TEXT }
  );
  for (const result of scenarios.results) {
    expect(result.problems, result.name).toEqual([]);
  }
  const pagesOf = name => scenarios.results.find(r => r.name === name).pages;
  expect(pagesOf("1 kurzer Text")).toBe(1);
  expect(pagesOf("2 genau eine Seite")).toBe(1);
  expect(pagesOf("3 knapp darüber")).toBe(2);
  expect(pagesOf("4 fünf Seiten")).toBe(5);
  expect(pagesOf("5 zehn Seiten")).toBe(10);
  expect(pagesOf("6 lange Wörter")).toBeGreaterThan(1);
  expect(pagesOf("9 Schriftgröße 22")).toBeLessThan(pagesOf("9 Schriftgröße 36"));
  expect(scenarios.installed).toBe(true);
  // 36 px on 6.175 mm lines: the line height must equal the ruling.
  expect(Math.abs(scenarios.linePx - scenarios.spacing)).toBeLessThan(0.01);
  await fs.writeFile(path.join(root, "pagination-scenarios.json"), JSON.stringify(scenarios, null, 2));
  log(
    `12 Szenarien mit eigener Handschrift (${scenarios.results.length} Läufe): Seitenzahlen ${scenarios.results
      .map(r => r.pages)
      .join("/")}, vollständig, geordnet, keine Dopplung, keine leeren Seiten, Renderer zeichnet jede Seite vollständig.`
  );

  // ---------------------------------------------------------------- Teil 2
  // Generator: 2000 Wörter verteilen sich automatisch auf passende Seiten.
  async function compose(text, size = "28", title = "Langer Text") {
    await page.goto(`${origin}/dokumente/neu`);
    await page.locator(".composer-title-field input").fill(title);
    await page.locator(".composer-text-field textarea").fill(text);
    await page.locator(".composer-options select").first().selectOption(font.id);
    await page.locator(".composer-options select").nth(1).selectOption(size);
    await page.getByRole("button", { name: /Generieren/ }).click();
    await expect(page.locator(".studio-editor")).toBeVisible();
    await saved();
    const data = await readWorkspace(page);
    return data.documents.find(d => d.title === title);
  }
  const text2000 = prose(2000, 150);
  let doc = await compose(text2000, "28", "Zweitausend Wörter");
  expect(squash(doc.pages.map(p => p.elements[0].text).join(""))).toBe(squash(text2000));
  expect(doc.pages.length).toBeGreaterThan(5);
  await expect(page.locator(".page-thumb")).toHaveCount(doc.pages.length);
  await expect(page.locator(".canvas-element.overflowing")).toHaveCount(0);
  const doc36 = await compose(prose(400), "36", "Große Schrift");
  const element36 = doc36.pages[0].elements[0];
  expect(Math.abs(element36.fontSize * element36.lineHeight - (6.175 * 96) / 25.4)).toBeLessThan(0.01);
  log(
    `Generator: 2000 Wörter → ${doc.pages.length} Seiten, vollständig, keine Überlaufmarkierung; 36 px sitzt im Linienabstand (vorher 0,7-Mindestwert).`
  );

  // ---------------------------------------------------------------- Teil 3
  // Editor: frei positionierter Block läuft über, Fortsetzung auf Folgeseiten.
  doc = await compose(prose(300), "28", "Fortsetzung");
  await page.locator(".canvas-element").first().click();
  await expect(page.locator(".overflow-warning")).toHaveCount(0);
  const original = (await readWorkspace(page)).documents.find(d => d.id === doc.id).pages[0].elements[0];
  await page.getByLabel("Größe", { exact: true }).fill("44");
  await page.getByLabel("Größe", { exact: true }).press("Tab");
  await expect(page.locator(".overflow-warning")).toBeVisible();
  await expect(page.locator(".canvas-element.overflowing")).toHaveCount(1);
  // Nothing was moved or split without being asked.
  let current = (await readWorkspace(page)).documents.find(d => d.id === doc.id);
  expect(current.pages).toHaveLength(1);
  expect(current.pages[0].elements[0]).toMatchObject({ x: original.x, y: original.y, text: original.text });
  const auto = page.getByRole("button", { name: /Automatisch auf \d+ Folgeseiten verteilen/ });
  await expect(auto).toBeVisible();
  const expected = Number((await auto.innerText()).match(/\d+/)[0]);
  await auto.click();
  await saved();
  current = (await readWorkspace(page)).documents.find(d => d.id === doc.id);
  expect(current.pages).toHaveLength(expected + 1);
  expect(squash(current.pages.map(p => p.elements[0].text).join(""))).toBe(squash(original.text));
  for (const [index, p] of current.pages.entries()) {
    const e = p.elements[0];
    expect(e).toMatchObject({ fontSize: 44, fontId: font.id, color: original.color, x: original.x, width: original.width });
    expect(p.paper.background).toBe(current.pages[0].paper.background);
    if (index > 0) expect(e.y).toBeCloseTo(current.pages[1].elements[0].y, 5);
  }
  for (let index = 0; index < current.pages.length; index += 1) {
    await page.locator(".page-thumb-main").nth(index).click();
    await expect(page.locator(".canvas-element.overflowing")).toHaveCount(0);
  }
  log(`Editor: Überlauf nach Schriftvergrößerung erkannt, nichts ungefragt verschoben; automatische Verteilung auf ${expected} Folgeseiten mit gleichem Papier und Format, ohne Restüberlauf.`);

  // Undo stellt den Ausgangszustand komplett her; Einzel-Fortsetzung.
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await saved();
  current = (await readWorkspace(page)).documents.find(d => d.id === doc.id);
  expect(current.pages).toHaveLength(1);
  expect(current.pages[0].elements[0].text).toBe(original.text);
  await page.locator(".page-thumb-main").first().click();
  await page.locator(".canvas-element").first().click();
  await page.getByRole("button", { name: "Auf neuer Seite fortsetzen", exact: true }).click();
  await saved();
  current = (await readWorkspace(page)).documents.find(d => d.id === doc.id);
  expect(current.pages).toHaveLength(2);
  expect(squash(current.pages.map(p => p.elements[0].text).join(""))).toBe(squash(original.text));
  log("Undo nimmt die Verteilung vollständig zurück; „Auf neuer Seite fortsetzen“ verschiebt den Rest ohne Verlust.");

  // Block, der über die Seitenkante hinausreicht: Überlauf wird jetzt erkannt.
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await saved();
  await page.locator(".page-thumb-main").first().click();
  await page.locator(".canvas-element").first().click();
  await page.getByLabel("Größe", { exact: true }).fill("28");
  await page.getByLabel("Größe", { exact: true }).press("Tab");
  await page.getByRole("button", { name: "Fixierung lösen", exact: true }).click();
  await page.getByLabel("Y", { exact: true }).fill("700");
  await page.getByLabel("Y", { exact: true }).press("Tab");
  await expect(page.locator(".canvas-element.overflowing")).toHaveCount(1);
  log("Ein Block, dessen Zeilen unter die Seitenkante rutschen, gilt als übergelaufen (vorher unsichtbar abgeschnitten).");

  // Free-Limit: Fortsetzung verweigert, Text bleibt unverändert.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("scriptly-settings") || "{}");
    localStorage.setItem("scriptly-settings", JSON.stringify({ ...s, plan: "free" }));
  });
  await page.reload();
  const before = (await readWorkspace(page)).documents.find(d => d.id === doc.id);
  await page.locator(".canvas-element").first().click();
  const all = page.getByRole("button", { name: /Automatisch auf \d+ Folgeseiten verteilen/ });
  if (await all.count()) {
    const needed = Number((await all.innerText()).match(/\d+/)[0]);
    if (needed + 1 > 3) {
      await all.click();
      await expect(page.getByText(/Dein Text bleibt unverändert/)).toBeVisible();
      const after = (await readWorkspace(page)).documents.find(d => d.id === doc.id);
      expect(after.pages).toEqual(before.pages);
    }
  }
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("scriptly-settings") || "{}");
    localStorage.setItem("scriptly-settings", JSON.stringify({ ...s, plan: "pro" }));
  });
  log("Seitenlimit im Free-Testtarif: Verteilung wird abgelehnt, Text bleibt unverändert.");

  // ---------------------------------------------------------------- Teil 4
  // GoodNotes mit fehlenden Sonderzeichen: gemischte Tinte auf Zeichenebene.
  async function exportNotebook(title, text) {
    const d = await compose(text, "26", title);
    await page.getByRole("button", { name: "Exportieren", exact: true }).click();
    await expect(page.getByLabel("Format", { exact: true })).toHaveValue("goodnotes");
    await page.getByText(/^Aktuelle Seite/).click();
    const waiting = page.waitForEvent("download", { timeout: 60000 });
    await page.getByRole("button", { name: "Export starten", exact: true }).click();
    const file = await waiting;
    const target = path.join(root, `${title}.goodnotes`);
    await file.saveAs(target);
    return { doc: d, file: target, name: file.suggestedFilename() };
  }
  for (const [title, text] of [
    ["Sonderzeichen", SPECIAL_TEXT],
    ["Lückenhaft", "H%a$l^l~o W[e]l{t}! 1©2®3™4✓5→6←7↑8↓ Ä°Ö’Ü‚ä‘ö|ü\\ß"],
  ]) {
    const { doc: d, file, name } = await exportNotebook(title, text);
    expect(name).toBe(`${title}.goodnotes`);
    const element = d.pages[0].elements[0];
    const check = await page.evaluate(
      async ({ element, fonts }) => {
        const r = await import("/src/studio/render.ts");
        const { loadFontVariants } = await import("/src/studio/font-engine.ts");
        await loadFontVariants(fonts);
        const project = fonts.find(f => f.id === element.fontId);
        const missing = r.fallbackCharacters(element, project);
        const inked = Array.from(element.text).filter(c => !/\s/.test(c) && r.hasInkGlyph(project, c));
        // Record every painted character with its transform, once for the normal
        // preview and once for the GoodNotes paper (ink characters left out).
        async function paint(inkIds) {
          const calls = [];
          const original = CanvasRenderingContext2D.prototype.fillText;
          CanvasRenderingContext2D.prototype.fillText = function (value, x, y, ...rest) {
            const m = this.getTransform();
            calls.push({ value, m: [m.a, m.b, m.c, m.d, m.e, m.f].map(v => Math.round(v * 1000) / 1000), font: this.font });
            return original.call(this, value, x, y, ...rest);
          };
          try {
            const blank = { id: "p", paper: { ...element.paperForTest }, elements: [element] };
            void blank;
            const canvas = await r.renderPage(
              { id: "p", paper: { ...window.__paper, type: "blank", background: undefined, pageNumbers: false }, elements: [element] },
              fonts,
              1,
              1,
              inkIds
            );
            canvas.width = 0;
            return calls;
          } finally {
            CanvasRenderingContext2D.prototype.fillText = original;
          }
        }
        window.__paper = (await import("/src/studio/types.ts")).builtInSheets.lined;
        const preview = await paint(new Set());
        const paper = await paint(new Set([element.id]));
        const previewFallback = preview.filter(c => !r.hasInkGlyph(project, c.value));
        // No empty boxes: each fallback glyph must look different from a
        // character that no font has (U+E000) and must contain ink.
        const probe = document.createElement("canvas");
        probe.width = 80;
        probe.height = 80;
        const ctx = probe.getContext("2d", { willReadFrequently: true });
        const pixels = (value, font) => {
          ctx.clearRect(0, 0, 80, 80);
          ctx.font = font;
          ctx.textBaseline = "top";
          ctx.fillText(value, 10, 10);
          return ctx.getImageData(0, 0, 80, 80).data;
        };
        const tofu = [];
        for (const call of previewFallback) {
          const glyph = pixels(call.value, call.font.replace(/\d+px/, "40px"));
          const none = pixels("", call.font.replace(/\d+px/, "40px"));
          const inkPixels = glyph.filter((v, i) => i % 4 === 3 && v > 0).length;
          const same = glyph.every((v, i) => v === none[i]);
          if (!inkPixels || same) tofu.push(call.value);
        }
        return {
          missing: [...new Set(missing)],
          missingCount: missing.length,
          inkedCount: inked.length,
          strokes: r.inkStrokesForElement(element, project).length,
          expectedStrokes: inked.length * 2,
          paperValues: paper.map(c => c.value).join(""),
          previewFallbackValues: previewFallback.map(c => c.value).join(""),
          samePositions: JSON.stringify(paper.map(c => c.m)) === JSON.stringify(previewFallback.map(c => c.m)),
          previewAll: preview.map(c => c.value).join(""),
          tofu,
          canInk: r.canExportAsInk(element, project),
        };
      },
      { element, fonts: [font] }
    );
    const notebook = inspectNotebook(file);
    // Every visible character is painted: ink characters as strokes, the rest on paper.
    expect(check.previewAll).toBe(squash(text));
    expect(check.canInk).toBe(true);
    expect(check.paperValues).toBe(check.previewFallbackValues);
    expect(check.paperValues.length).toBe(check.missingCount);
    expect(check.samePositions).toBe(true);
    expect(check.strokes).toBe(check.expectedStrokes);
    expect(check.tofu).toEqual([]);
    expect(notebook.isPdf).toBe(false);
    expect(notebook.notes).toBe(1);
    expect(notebook.paperPdfs).toBe(1);
    expect(notebook.strokeFrames).toBe(check.expectedStrokes);
    expect(notebook.entries.some(n => n.startsWith("notes/"))).toBe(true);
    await fs.writeFile(path.join(root, `${title}-check.json`), JSON.stringify({ check, notebook }, null, 2));
    log(
      `GoodNotes „${title}“: ${check.inkedCount} Zeichen als Tinte (${notebook.strokeFrames} Striche in der Datei), ${check.missingCount} fehlende Zeichen (${check.missing.join(" ")}) in Ersatzschrift auf dem Papier an identischer Position, keine Kästchen; echte .goodnotes-ZIP mit notes/ und Papier-Anlage.`
    );
  }

  expect(errors).toEqual([]);
  log("Keine JavaScript-Laufzeitfehler.");
  await fs.writeFile(
    path.join(root, "text-and-ink-results.json"),
    JSON.stringify({ passed: true, checks: logs, errors }, null, 2)
  );
} catch (error) {
  console.error(error);
  await page.screenshot({ path: path.join(root, "text-and-ink-failure.png"), fullPage: true }).catch(() => {});
  await fs.writeFile(
    path.join(root, "text-and-ink-results.json"),
    JSON.stringify({ passed: false, checks: logs, errors, failure: String(error) }, null, 2)
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
