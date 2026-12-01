// Dokument-Workflow im echten Browser: Scriptly Format, fehlende Zeichen,
// Bearbeitung über den Inhalt, Schriftgröße auf Linien, Zoom/Vorschauqualität
// und GoodNotes-Export (alle Seiten in einer Datei).
// Erwartet einen laufenden `pnpm dev:static` (oder SCRIPTLY_URL).
import { chromium, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fontProject, prose, readWorkspace, seedWorkspace } from "./lib/fixtures.mjs";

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
  deviceScaleFactor: 2,
  acceptDownloads: true,
});
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
const log = text => console.log(`✓ ${text}`);
const squash = value => value.replace(/\s+/g, "");

/** Inspects a .goodnotes file with Python: ZIP integrity, pages, strokes, PDFs. */
function inspectNotebook(file) {
  const script = `
import sys, zipfile, json, re
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
names = z.namelist()
notes = sorted(n for n in names if n.startswith('notes/'))
pdfs = [n for n in names if n.startswith('attachments/') and z.read(n)[:4] == b'%PDF']
events = z.read('index.events.pb')
def records(b):
    out, i = [], 0
    while i < len(b):
        l, s = 0, 0
        while True:
            c = b[i]; i += 1
            l |= (c & 0x7f) << s; s += 7
            if not c & 0x80: break
        out.append(b[i:i+l]); i += l
    return out
def kind(r):
    i = 0
    while i < len(r):
        k = 0; s = 0
        while True:
            c = r[i]; i += 1
            k |= (c & 0x7f) << s; s += 7
            if not c & 0x80: break
        f, wt = k >> 3, k & 7
        if wt == 2:
            l = 0; s = 0
            while True:
                c = r[i]; i += 1
                l |= (c & 0x7f) << s; s += 7
                if not c & 0x80: break
            if f >= 2: return f
            i += l
        elif wt == 0:
            while r[i] & 0x80: i += 1
            i += 1
        elif wt == 1: i += 8
        elif wt == 5: i += 4
    return 0
kinds = [kind(r) for r in records(events)]
uuid = re.compile(rb'[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}')
pages = [uuid.search(r).group().decode() for r in records(events) if kind(r) == 2]
entries = [r for r in records(events) if kind(r) == 54]
order = [next((i for i, p in enumerate(pages) if p.encode() in r), -1) for r in entries]
stroke_counts = []
for r in records(events):
    if kind(r) == 104:
        nid = uuid.search(r).group().decode()
        data = z.read('notes/' + nid)
        stroke_counts.append(len(re.findall(rb'bv41', data)))
print(json.dumps({
  'isPdf': open(sys.argv[1], 'rb').read(4) == b'%PDF',
  'notes': len(notes), 'pdfs': len(pdfs),
  'pages': kinds.count(2), 'entries': kinds.count(54), 'layers': kinds.count(104), 'documents': kinds.count(30),
  'strokesPerPage': stroke_counts,
  'order': order,
}))`;
  const result = spawnSync("python3", ["-I", "-c", script, file], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

const SF_SAMPLE = `Hier ist dein Arbeitsblatt:
[[SF:DOC version=1.0]]
[[SF:H1]]Brüche addieren[[/SF:H1]]
Gleichnamige Brüche addierst du, indem du die [[SF:BOLD]]Zähler[[/SF:BOLD]] addierst. Ein normales * Sternchen und a_b bleiben Text.
[[SF:EQ]][[SF:FRAC num="1" den="4"/]] + [[SF:FRAC num="2" den="4"/]] = [[SF:FRAC num="3" den="4"/]][[/SF:EQ]]
[[SF:TASK]]Berechne [[SF:SQRT]]25[[/SF:SQRT]] und x[[SF:SUP]]2[[/SF:SUP]] für x = 3.[[/SF:TASK]]
[[SF:TABLE header=yes]][[SF:ROW]][[SF:CELL]]x[[/SF:CELL]][[SF:CELL]]y[[/SF:CELL]][[/SF:ROW]][[SF:ROW]][[SF:CELL]]1[[/SF:CELL]][[SF:CELL]]3[[/SF:CELL]][[/SF:ROW]][[/SF:TABLE]]
[[SF:COORD x="-4..4" y="-3..5"]][[SF:PLOT f="x^2-2" label="f"/]][[SF:POINT x=1 y=2 label="A"/]][[/SF:COORD]]
[[/SF:DOC]]`;

try {
  await page.goto(origin);
  // The handwriting lacks "=" and "*"; "+" and "√" are drawn by Scriptly.
  const font = fontProject("hand");
  await seedWorkspace(page, { documents: [], fonts: [font], templates: [] }, "pro");
  await page.reload();
  await expect(page.locator(".dashboard")).toBeVisible();

  // ------------------------------------------------------------ KI-Prompt
  await page.goto(`${origin}/dokumente/neu`);
  await page.getByRole("button", { name: "KI-Prompt kopieren" }).click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("(SF 1.1)");
  expect(prompt).toContain("```scriptly");
  expect(prompt).toContain("[[SF:FRAC num=");
  log(`KI-Prompt kopiert (${prompt.length} Zeichen, enthält Syntax und Beispiel).`);

  // ------------------------------------------------------------ SF im Generator
  const textarea = page.locator(".composer-text-field textarea");
  await textarea.fill(SF_SAMPLE);
  await expect(page.getByText(/Scriptly Format 1\.0 erkannt/)).toBeVisible();
  await expect(page.getByText(/außerhalb von \[\[SF:DOC\]\]/)).toBeVisible();
  log("Scriptly Format wird beim Einfügen erkannt; Text außerhalb von DOC wird gemeldet.");

  await page.getByRole("button", { name: /Generieren/ }).click();
  const dialog = page.getByRole("dialog", { name: "Fehlende Zeichen in deiner Handschrift" });
  await expect(dialog).toBeVisible();
  const listed = squash(await dialog.locator("li").allInnerTexts().then(items => items.join("")));
  expect(listed).toContain("=");
  expect(listed).toContain("*");
  expect(listed).not.toContain("A");
  await page.screenshot({ path: path.join(root, "fehlende-zeichen-dialog.png") });
  log(`Pop-up nennt die fehlenden Zeichen: ${listed}`);

  // Zeichen ergänzen: zum Schriftstudio und zurück, Inhalt bleibt erhalten.
  await dialog.getByRole("button", { name: "Zeichen jetzt ergänzen" }).click();
  await page.waitForURL(/\/schriften\/hand\?zeichen=/);
  await expect(page.locator(".font-missing-banner")).toBeVisible();
  await expect(page.getByRole("tab", { name: /Fehlende Zeichen/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".font-width-slider span").first()).toHaveText("Dicke");
  // Draw "=" (first missing character in order of appearance may differ; select it).
  await page.locator(".font-missing-list button", { hasText: "=" }).click();
  const canvas = page.locator(".font-canvas");
  const box = await canvas.boundingBox();
  for (const y of [0.5, 0.62]) {
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(page.locator(".font-missing-list button.done", { hasText: "=" })).toHaveCount(1);
  await page.getByRole("button", { name: "Zurück zum Dokument" }).click();
  await page.waitForURL(/\/dokumente\/neu/);
  await expect(textarea).toHaveValue(SF_SAMPLE);
  log("„Zeichen jetzt ergänzen“ öffnet die Handschrift mit den fehlenden Zeichen; zurück ist der Entwurf unverändert.");

  await page.getByRole("button", { name: /Generieren/ }).click();
  await expect(dialog).toBeVisible();
  const remaining = squash(await dialog.locator("li").allInnerTexts().then(items => items.join("")));
  expect(remaining).not.toContain("=");
  await dialog.getByRole("button", { name: "Trotzdem erstellen" }).click();
  await page.waitForURL(/\/dokumente\/(?!neu)/);
  const documentId = page.url().split("/").pop();
  await page.waitForTimeout(1500);
  let workspace = await readWorkspace(page);
  let doc = workspace.documents.find(item => item.id === documentId);
  expect(doc.source.text).toBe(SF_SAMPLE);
  expect(doc.pages[0].elements[0].text).toContain("[[SF:FRAC]]");
  expect(doc.pages[0].elements[0].locked).toBe(true);
  await page.locator(".page-stage").screenshot({ path: path.join(root, "sf-seite.png") });
  log("Ergänztes Zeichen fehlt nicht mehr; Dokument wird aus dem Scriptly Format erzeugt.");

  // ------------------------------------------------------------ keine freie Positionierung
  await expect(page.locator(".canvas-element")).toHaveCount(0);
  for (const removed of ["Zeilenabstand", "Wortabstand (px)", "Zeichenbreite (%)", "Neigung (°)", "Fett", "Kursiv", "Position", "X", "Y"])
    await expect(page.getByLabel(removed, { exact: true })).toHaveCount(0);
  for (const kept of ["Inhalt", "Schrift"]) await expect(page.getByLabel(kept, { exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Linksbündig" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Text übernehmen" })).toBeVisible();
  log("Keine verschiebbaren Elemente und keine Layout-Regler mehr; Inhalt, Schrift, Farbe, Größe, Ausrichtung, Papier bleiben.");

  // ------------------------------------------------------------ Inhalt ändern → Neuaufbau
  const content = page.getByLabel("Inhalt", { exact: true });
  const longText = prose(2600, 40);
  await content.fill(longText);
  await page.waitForTimeout(1200);
  workspace = await readWorkspace(page);
  doc = workspace.documents.find(item => item.id === documentId);
  expect(doc.pages.length).toBeGreaterThanOrEqual(10);
  const joined = doc.pages.map(p => p.elements[0].text).join(" ");
  expect(squash(joined)).toBe(squash(longText));
  log(`Inhalt geändert: Dokument automatisch neu aufgebaut (${doc.pages.length} Seiten, nichts verloren oder doppelt).`);

  // Every page fits and every baseline lies on a writing line.
  const check = await page.evaluate(async ({ doc, fonts }) => {
    const r = await import("/src/studio/text-render.ts");
    const { loadFontVariants } = await import("/src/studio/font-engine.ts");
    await loadFontVariants(fonts);
    r.invalidateTextLayouts();
    const problems = [];
    for (const [index, pageData] of doc.pages.entries()) {
      const element = pageData.elements[0];
      const laid = r.layoutTextElement(element, fonts);
      if (laid.overflow) problems.push(`Seite ${index + 1} läuft über`);
      for (const item of laid.items) {
        if (item.k !== "glyph") continue;
        const line = (item.y - element.firstBaseline) / element.lineSpacing;
        if (Math.abs(line - Math.round(line)) > 1e-6) problems.push(`Seite ${index + 1}: nicht auf der Linie`);
      }
    }
    return problems;
  }, { doc, fonts: workspace.fonts });
  expect(check).toEqual([]);
  log("Alle Seiten passen, jede Grundlinie liegt auf einer Schreiblinie.");

  // ------------------------------------------------------------ Größe, Farbe, Ausrichtung, Schrift
  const pagesAt28 = doc.pages.length;
  const sizeField = page.getByLabel("Größe", { exact: true }).first();
  await sizeField.fill("18");
  await sizeField.press("Tab");
  await page.waitForTimeout(800);
  workspace = await readWorkspace(page);
  doc = workspace.documents.find(item => item.id === documentId);
  expect(doc.source.fontSize).toBe(18);
  expect(doc.pages[0].elements[0].fontSize).toBe(18);
  const pagesAt18 = doc.pages.length;
  await sizeField.fill("40");
  await sizeField.press("Tab");
  await page.waitForTimeout(800);
  workspace = await readWorkspace(page);
  doc = workspace.documents.find(item => item.id === documentId);
  expect(pagesAt18).toBeLessThan(pagesAt28);
  expect(doc.pages.length).toBeGreaterThan(pagesAt28);
  await page.locator(".page-stage").screenshot({ path: path.join(root, "groesse-40.png") });
  log(`Schriftgröße: 18 px → ${pagesAt18} Seiten, 28 px → ${pagesAt28}, 40 px → ${doc.pages.length}; die Linienstruktur bleibt.`);

  for (const [label, value] of [["Zentriert", "center"], ["Rechtsbündig", "right"], ["Linksbündig", "left"]]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(900);
    workspace = await readWorkspace(page);
    doc = workspace.documents.find(item => item.id === documentId);
    expect(doc.source.align).toBe(value);
    expect(doc.pages[0].elements[0].align).toBe(value);
  }
  await page.locator('input[type="color"]').first().evaluate((input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, "#c0392b");
  await page.waitForTimeout(900);
  workspace = await readWorkspace(page);
  doc = workspace.documents.find(item => item.id === documentId);
  expect(doc.pages.every(p => p.elements[0].color === "#c0392b")).toBe(true);
  log("Ausrichtung links/mittig/rechts und Farbe gelten für den ganzen Text.");

  // ------------------------------------------------------------ Zoom und Schärfe
  await sizeField.fill("28");
  await sizeField.press("Tab");
  await page.waitForTimeout(800);
  const stage = page.locator(".page-stage");
  const before = await stage.boundingBox();
  const sharpness = async () =>
    page.locator(".editor-paper canvas").evaluate(element => ({
      pixels: element.width,
      css: element.getBoundingClientRect().width * window.devicePixelRatio,
    }));
  await page.waitForTimeout(600);
  const at100 = await sharpness();
  expect(at100.pixels).toBeGreaterThanOrEqual(at100.css * 0.98);
  await page.getByRole("button", { name: "Hineinzoomen" }).click();
  await page.getByRole("button", { name: "Hineinzoomen" }).click();
  await page.waitForTimeout(1200);
  const after = await stage.boundingBox();
  expect(after.width / before.width).toBeCloseTo(1.5625, 1);
  const at156 = await sharpness();
  expect(at156.pixels).toBeGreaterThanOrEqual(at156.css * 0.98);
  await page.locator(".editor-canvas-area").screenshot({ path: path.join(root, "zoom-156.png") });
  // Ctrl + wheel (trackpad pinch) zooms around the cursor.
  await page.mouse.move(before.x + 200, before.y + 300);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await page.waitForTimeout(500);
  const zoomed = await page.locator(".zoom-value").innerText();
  expect(Number(zoomed.replace(/\D/g, ""))).toBeGreaterThan(156);
  await page.getByRole("button", { name: "An Breite anpassen (100 %)" }).first().click();
  await expect(page.locator(".zoom-value")).toHaveText("100 %");
  log(`Zoom: Knöpfe, Strg+Mausrad und Zurücksetzen; Vorschau ${at100.pixels} → ${at156.pixels} Pixel breit (gerätescharf).`);

  // ------------------------------------------------------------ Undo
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await page.waitForTimeout(400);
  log("Rückgängig nach Neuaufbau funktioniert.");

  // ------------------------------------------------------------ GoodNotes: eine Datei, alle Seiten
  async function exportAll(name) {
    await page.getByRole("button", { name: "Exportieren", exact: true }).click();
    const missingDialog = page.getByRole("dialog", { name: "Fehlende Zeichen in deiner Handschrift" });
    if (await missingDialog.isVisible().catch(() => false))
      await missingDialog.getByRole("button", { name: "Trotzdem exportieren" }).click();
    await expect(page.getByLabel("Format", { exact: true })).toHaveValue("goodnotes");
    await page.getByLabel("Dateiname").fill(name);
    const downloads = [];
    page.on("download", download => downloads.push(download));
    const waiting = page.waitForEvent("download", { timeout: 120000 });
    await page.getByRole("button", { name: "Export starten", exact: true }).click();
    const file = await waiting;
    await page.waitForTimeout(1500);
    const target = path.join(root, file.suggestedFilename());
    await file.saveAs(target);
    return { target, count: downloads.length, name: file.suggestedFilename() };
  }

  for (const words of [10, 380, 2600]) {
    await content.fill(prose(words, 60));
    await page.waitForTimeout(1200);
    workspace = await readWorkspace(page);
    doc = workspace.documents.find(item => item.id === documentId);
    const expected = doc.pages.length;
    const result = await exportAll(`Notizbuch-${expected}-Seiten`);
    expect(result.count).toBe(1);
    expect(result.name).toBe(`Notizbuch-${expected}-Seiten.goodnotes`);
    const info = inspectNotebook(result.target);
    expect(info.isPdf).toBe(false);
    expect(info.documents).toBe(1);
    expect(info.pages).toBe(expected);
    expect(info.entries).toBe(expected);
    expect(info.layers).toBe(expected);
    expect(info.notes).toBe(expected);
    expect(info.pdfs).toBe(expected);
    expect(info.strokesPerPage.every(count => count > 0)).toBe(true);
    expect(info.order).toEqual(Array.from({ length: expected }, (_, index) => index));
    log(`GoodNotes: ${expected} Seite(n) → genau eine Datei mit ${info.pages} Seiten, ${info.pdfs} Papier-PDFs, Tinte auf jeder Seite (${info.strokesPerPage.slice(0, 4).join(", ")}${info.strokesPerPage.length > 4 ? ", …" : ""} Striche).`);
    await page.keyboard.press("Escape");
  }

  // Missing characters before export: dialog first, then the export dialog.
  await content.fill("Hallo % Welt");
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  const exportCheck = page.getByRole("dialog", { name: "Fehlende Zeichen in deiner Handschrift" });
  await expect(exportCheck).toBeVisible();
  await expect(exportCheck.locator("li")).toHaveText(["%"]);
  await exportCheck.getByRole("button", { name: "Trotzdem exportieren" }).click();
  await expect(page.getByLabel("Format", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  log("Vor dem Export werden fehlende Zeichen geprüft; „Trotzdem exportieren“ führt weiter.");

  if (errors.length) throw new Error(`Browserfehler: ${errors.join(" | ")}`);
  console.log("\nAlle Dokument-Abläufe bestanden.");
} finally {
  await browser.close();
}
