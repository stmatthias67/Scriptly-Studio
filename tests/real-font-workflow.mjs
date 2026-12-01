// Scriptly Format mit einer echten, selbst gezeichneten Handschrift.
//
// Die Handschrift wird aus einer Scriptly-Sicherung (JSON) über die echte
// Wiederherstellung in den Einstellungen geladen. Die Datei gehört dem Nutzer
// und liegt nicht im Repository:
//   SCRIPTLY_FONT_BACKUP=/pfad/zur/Sicherung.json node tests/real-font-workflow.mjs
// Erwartet einen laufenden `pnpm dev:static` (oder SCRIPTLY_URL).
import { chromium, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const backupPath = process.env.SCRIPTLY_FONT_BACKUP;
if (!backupPath) {
  console.log("SCRIPTLY_FONT_BACKUP ist nicht gesetzt – Test mit echter Handschrift übersprungen.");
  process.exit(0);
}
const origin = process.env.SCRIPTLY_URL || "http://localhost:3000";
const root = path.resolve("artifacts", "echte-handschrift");
await fs.mkdir(root, { recursive: true });
const backup = JSON.parse(await fs.readFile(backupPath, "utf8"));
const font = backup.data.fonts[0];
const drawn = Object.keys(font.glyphs).filter(ch =>
  font.glyphs[ch].variants.some(variant => variant.some(stroke => stroke.points.length))
);

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("dialog", dialog => dialog.accept());
const log = text => console.log(`✓ ${text}`);

/** Characters the page writes, split by how each is produced. */
async function inspectDocument(documentId) {
  return page.evaluate(async id => {
    const tr = await import("/src/studio/text-render.ts");
    const { loadFontVariants } = await import("/src/studio/font-engine.ts");
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise(resolve => (request.onsuccess = () => resolve(request.result)));
    const get = db.transaction("workspace").objectStore("workspace").get("data");
    const data = await new Promise(resolve => (get.onsuccess = () => resolve(get.result)));
    const doc = data.documents.find(item => item.id === id);
    await loadFontVariants(data.fonts);
    tr.invalidateTextLayouts();
    const result = { pages: doc.pages.length, hand: new Set(), composed: new Set(), pen: new Set(), fallback: new Set(), text: "", lines: 0, polys: 0, overflow: 0 };
    for (const pageData of doc.pages)
      for (const element of pageData.elements) {
        if (element.type !== "text" || !element.text) continue;
        const laid = tr.layoutTextElement(element, data.fonts);
        if (laid.overflow) result.overflow += 1;
        const source = tr.fontSource(element.fontId, data.fonts);
        for (const item of laid.items) {
          if (item.k === "line") result.lines += 1;
          if (item.k === "poly") result.polys += 1;
          if (item.k !== "glyph") continue;
          result.text += item.ch;
          const expanded = tr.expandGlyph(source, item.ch, item.size, item.variant);
          const kind = source.has(item.ch)
            ? "hand"
            : expanded.parts.some(part => part.k === "text" && part.fallback)
              ? "fallback"
              : expanded.parts.some(part => part.k === "text")
                ? "composed"
                : "pen";
          result[kind].add(item.ch);
        }
      }
    for (const key of ["hand", "composed", "pen", "fallback"]) result[key] = [...result[key]].join("");
    return result;
  }, documentId);
}

async function createDocument(title, content, { size = "28", align } = {}) {
  await page.goto(`${origin}/dokumente/neu`);
  await page.locator(".composer-title-field input").fill(title);
  await page.locator(".composer-text-field textarea").fill(content);
  await page.locator(".composer-options select").nth(1).selectOption(size);
  if (align) await page.getByRole("radio", { name: align }).click();
  const status = (await page.locator(".sf-status").allInnerTexts()).join(" ");
  await page.getByRole("button", { name: /Generieren/ }).click();
  const dialog = page.getByRole("dialog", { name: "Fehlende Zeichen in deiner Handschrift" });
  let missing = "";
  await page.waitForTimeout(400);
  if (await dialog.isVisible()) {
    missing = (await dialog.locator("li").allInnerTexts()).join("");
    await dialog.getByRole("button", { name: "Trotzdem erstellen" }).click();
  }
  await page.waitForURL(/\/dokumente\/(?!neu)/);
  await page.waitForTimeout(1800);
  const id = page.url().split("/").pop();
  await page.locator(".page-stage").screenshot({ path: path.join(root, `${title}.png`) });
  return { id, status, missing };
}

const FORBIDDEN = /\[\[|SF:|\\frac|\\sqrt|\$\\|```/;

try {
  // ------------------------------------------------ Handschrift laden
  await page.goto(`${origin}/einstellungen`);
  // Long documents need more than the three pages of the free plan.
  await page.evaluate(() => localStorage.setItem("scriptly-settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("scriptly-settings") || "{}"), plan: "pro" })));
  await page.reload();
  await page.locator('.privacy-card input[type="file"]').setInputFiles(backupPath);
  await expect(page.getByText(/wiederhergestellt/i).first()).toBeVisible({ timeout: 15000 });
  const loaded = await page.evaluate(async fontId => {
    const fe = await import("/src/studio/font-engine.ts");
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise(resolve => (request.onsuccess = () => resolve(request.result)));
    const get = db.transaction("workspace").objectStore("workspace").get("data");
    const data = await new Promise(resolve => (get.onsuccess = () => resolve(get.result)));
    const project = data.fonts.find(item => item.id === fontId);
    const family = await fe.loadFont(project);
    await document.fonts.ready;
    const canvas = document.createElement("canvas").getContext("2d");
    canvas.font = `40px "${family}", serif`;
    const own = canvas.measureText("Hallo").width;
    canvas.font = "40px serif";
    const serif = canvas.measureText("Hallo").width;
    return { family, installed: document.fonts.check(`40px "${family}"`), own, serif, glyphs: Object.keys(project.glyphs).length };
  }, font.id);
  expect(loaded.installed).toBe(true);
  expect(loaded.own).not.toBeCloseTo(loaded.serif, 0);
  expect(loaded.glyphs).toBe(drawn.length);
  log(`Handschrift „${font.name}“ über die Wiederherstellung geladen: ${drawn.length} gezeichnete Zeichen, Schriftfamilie ${loaded.family} installiert.`);

  // ------------------------------------------------ Text, Mathe, Zeichnungen (wie eine KI im Codeblock)
  const worksheet = `Hier ist dein Arbeitsblatt:

\`\`\`scriptly
[[SF:DOC version=1.1]]
[[SF:H1]]Lineare Funktionen[[/SF:H1]]
Eine lineare Funktion hat die Form [[SF:BOLD]]y = mx + b[[/SF:BOLD]]. Die [[SF:ITALIC]]Steigung[[/SF:ITALIC]] ist m, der y-Achsenabschnitt ist b.
[[SF:H2]]Wertetabelle für y = 2x − 1[[/SF:H2]]
[[SF:TABLE header="yes"]]
[[SF:ROW]][[SF:CELL]]x[[/SF:CELL]][[SF:CELL]]−2[[/SF:CELL]][[SF:CELL]]−1[[/SF:CELL]][[SF:CELL]]0[[/SF:CELL]][[SF:CELL]]1[[/SF:CELL]][[SF:CELL]]2[[/SF:CELL]][[/SF:ROW]]
[[SF:ROW]][[SF:CELL]]y[[/SF:CELL]][[SF:CELL]]−5[[/SF:CELL]][[SF:CELL]]−3[[/SF:CELL]][[SF:CELL]]−1[[/SF:CELL]][[SF:CELL]]1[[/SF:CELL]][[SF:CELL]]3[[/SF:CELL]][[/SF:ROW]]
[[/SF:TABLE]]
[[SF:COORD x="-5..5" y="-5..5"]]
[[SF:LINE from="0|-1" to="1|1" label="g"/]]
[[SF:POINT x="0" y="-1" label="A"/]]
[[SF:POINT x="1" y="1" label="B"/]]
[[SF:PLOT f="0.5x^2-3" label="f"/]]
[[/SF:COORD]]
[[SF:NUMBERLINE from="-5" to="5" points="-2:P, 3:Q"/]]
[[SF:NUMLIST]]
[[SF:ITEM]]Berechne [[SF:FRAC num="3" den="4"/]] + [[SF:FRAC num="1" den="8"/]].[[/SF:ITEM]]
[[SF:ITEM]]Berechne [[SF:SQRT]]16[[/SF:SQRT]] · 2[[SF:SUP]]3[[/SF:SUP]] und [[SF:ROOT n="3"]]27[[/SF:ROOT]].[[/SF:ITEM]]
[[SF:ITEM]]Löse [[SF:FRAC]][[SF:NUM]]x[[SF:SUP]]2[[/SF:SUP]] + 1[[/SF:NUM]][[SF:DEN]]2[[/SF:DEN]][[/SF:FRAC]] = 5 und prüfe x ≤ 3, x ≥ −3, x ≠ 0.[[/SF:ITEM]]
[[SF:ITEM]]a[[SF:SUB]]1[[/SF:SUB]] = 4, a[[SF:SUB]]n+1[[/SF:SUB]] = a[[SF:SUB]]n[[/SF:SUB]] + 3; berechne [[SF:SUM from="n=1" to="5"/]] a[[SF:SUB]]n[[/SF:SUB]].[[/SF:ITEM]]
[[/SF:NUMLIST]]
[[SF:EQ]]x = [[SF:FRAC num="-b ± √D" den="2a"/]]
D = b[[SF:SUP]]2[[/SF:SUP]] − 4ac ≥ 0[[/SF:EQ]]
[[SF:CENTER]]Zentrierte Zeile mit π ≈ 3,14[[/SF:CENTER]]
[[SF:RIGHT]]Rechtsbündig: 90° und 5 % von 20 €[[/SF:RIGHT]]
[[/SF:DOC]]
\`\`\`

Viel Erfolg beim Üben!`;
  const sheet = await createDocument("Arbeitsblatt", worksheet);
  expect(sheet.status).toContain("Scriptly Format");
  let info = await inspectDocument(sheet.id);
  expect(info.text).not.toMatch(FORBIDDEN);
  expect(info.text).not.toContain("Viel Erfolg");
  expect(info.overflow).toBe(0);
  for (const ch of "0123456789+−=≤≥≠·πx°%€") expect(info.hand).toContain(ch);
  expect(info.fallback).toBe("");
  expect(info.lines).toBeGreaterThan(30);
  expect(info.polys).toBeGreaterThan(4);
  log(`Arbeitsblatt aus einer KI-Antwort im Codeblock: ${info.pages} Seite(n), keine Spezialsyntax sichtbar, Ziffern und Rechenzeichen aus der Handschrift (${info.hand.length} verschiedene Zeichen), ${info.lines} Linien und ${info.polys} Kurven gezeichnet, keine Ersatzschrift.`);

  // ------------------------------------------------ Abweichende KI-Ausgaben
  const variants = {
    "kopierte-ansicht": "[[SF:DOC version=1.1]]\n\n[[SF:H1]]Brüche[[/SF:H1]]\n\nDer Bruch [[SF:FRAC num=\"2\" den=\"3\"/]] ist kleiner als 1.\n\nNoch eine Zeile.\n\n[[/SF:DOC]]",
    "schreibweisen": "[[sf:h1]]Titel[[/sf:h1]]\n[[ SF:BOLD ]]fett[[ /SF:BOLD ]] [[SF:FRAC num=„1“ den=“2”/]] \\[\\[SF:ITALIC\\]\\]kursiv\\[\\[/SF:ITALIC\\]\\] `[[SF:SQRT]]`9`[[/SF:SQRT]]`",
    "latex": "Berechne $\\frac{3}{4} + \\frac{1}{4}$, $\\sqrt{49}$ und $3^{2}$.\n$$ x_{1,2} = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a} $$\nDas kostet 5 $.",
  };
  for (const [name, content] of Object.entries(variants)) {
    const made = await createDocument(name, content);
    const result = await inspectDocument(made.id);
    expect(result.text).not.toMatch(FORBIDDEN);
    expect(result.lines + result.polys).toBeGreaterThan(0);
    log(`KI-Variante „${name}“: umgewandelt (${made.status.split("\n")[0] || "ohne Hinweis"}); sichtbarer Text ohne Markierungen.`);
  }

  // ------------------------------------------------ Sonderzeichen
  const special = "Sonderzeichen: _ ° ’ ‚ ‘ [ ] { } \\ | $ % < > ^ ~ ` © ® ™ ✓ → ← ↑ ↓ * und a_b * 2";
  const specialDoc = await createDocument("Sonderzeichen", special);
  info = await inspectDocument(specialDoc.id);
  const shown = info.text.replace(/\s/g, "");
  expect(shown).toBe(special.replace(/\s/g, ""));
  const notDrawn = Array.from(new Set(Array.from(special.replace(/\s/g, "")))).filter(ch => !drawn.includes(ch));
  for (const ch of notDrawn) expect(specialDoc.missing).toContain(ch);
  for (const ch of specialDoc.missing) expect(drawn).not.toContain(ch);
  log(`Sonderzeichen bleiben normaler Text. Fehlend gemeldet: ${specialDoc.missing}. Zusammengesetzt: ${info.composed || "–"}; mit dem Stift: ${info.pen || "–"}; Ersatzschrift: ${info.fallback || "–"}.`);

  // ------------------------------------------------ Ausrichtung und Größe
  for (const [label, size] of [["Zentriert", "20"], ["Rechtsbündig", "36"]]) {
    const made = await createDocument(`ausrichtung-${size}`, "Erste Zeile\n[[SF:FRAC num=\"1\" den=\"2\"/]] + 2[[SF:SUP]]2[[/SF:SUP]]", { size, align: label });
    const geometry = await page.evaluate(async id => {
      const tr = await import("/src/studio/text-render.ts");
      const request = indexedDB.open("scriptly-studio", 1);
      const db = await new Promise(resolve => (request.onsuccess = () => resolve(request.result)));
      const get = db.transaction("workspace").objectStore("workspace").get("data");
      const data = await new Promise(resolve => (get.onsuccess = () => resolve(get.result)));
      const element = data.documents.find(item => item.id === id).pages[0].elements[0];
      const laid = tr.layoutTextElement(element, data.fonts);
      const xs = laid.items.filter(item => item.k === "glyph").map(item => item.x);
      return { left: element.x, right: element.x + element.width, min: Math.min(...xs), align: element.align, size: element.fontSize };
    }, made.id);
    expect(geometry.align).toBe(label === "Zentriert" ? "center" : "right");
    expect(geometry.size).toBe(Number(size));
    expect(geometry.min).toBeGreaterThan(geometry.left + 40);
  }
  log("Ausrichtung zentriert/rechts und Größen 20/36 px gelten für Text und Formeln.");

  // ------------------------------------------------ Lange, gemischte Dokumente
  const longContent = Array.from({ length: 40 }, (_, index) =>
    `[[SF:TASK]]Berechne [[SF:FRAC num="${index + 1}" den="${index + 2}"/]] + [[SF:SQRT]]${(index + 1) ** 2}[[/SF:SQRT]] und ${index}[[SF:SUP]]2[[/SF:SUP]]. [[SF:BOLD]]Tipp:[[/SF:BOLD]] erst kürzen.[[/SF:TASK]]`
  ).join("\n") + "\n[[SF:PAGEBREAK/]]\n[[SF:TABLE header=\"yes\"]]\n" +
    Array.from({ length: 45 }, (_, index) => `[[SF:ROW]][[SF:CELL]]${index}[[/SF:CELL]][[SF:CELL]]${index * index}[[/SF:CELL]][[/SF:ROW]]`).join("\n") + "\n[[/SF:TABLE]]";
  const longDoc = await createDocument("Lang", longContent);
  info = await inspectDocument(longDoc.id);
  expect(info.pages).toBeGreaterThanOrEqual(4);
  expect(info.overflow).toBe(0);
  expect(info.text).not.toMatch(FORBIDDEN);
  for (let index = 1; index <= 40; index += 1) expect(info.text).toContain(`Aufgabe${index}`.replace("Aufgabe", "Aufgabe"));
  log(`Langes Dokument: ${info.pages} Seiten mit 40 Aufgaben, Seitenumbruch und Tabelle über mehrere Seiten, nichts läuft über.`);

  // ------------------------------------------------ Editor-Vorschau = Export
  await page.goto(`${origin}/dokumente/${sheet.id}`);
  await page.waitForTimeout(2500);
  const same = await page.evaluate(async id => {
    const r = await import("/src/studio/render.ts");
    const preview = document.querySelector(".editor-paper canvas");
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise(resolve => (request.onsuccess = () => resolve(request.result)));
    const get = db.transaction("workspace").objectStore("workspace").get("data");
    const data = await new Promise(resolve => (get.onsuccess = () => resolve(get.result)));
    const doc = data.documents.find(item => item.id === id);
    const base = r.pagePixelDimensions(doc.pages[0].paper);
    const exported = await r.renderPage(doc.pages[0], data.fonts, preview.width / base.width, 1);
    const a = preview.getContext("2d").getImageData(0, 0, preview.width, preview.height).data;
    const b = exported.getContext("2d").getImageData(0, 0, exported.width, exported.height).data;
    let different = 0;
    for (let index = 0; index < a.length; index += 4) if (Math.abs(a[index] - b[index]) > 2) different += 1;
    return { size: [preview.width, exported.width], different, total: a.length / 4 };
  }, sheet.id);
  expect(same.size[0]).toBe(same.size[1]);
  expect(same.different / same.total).toBeLessThan(0.001);
  log(`Vorschau im Editor und Export-Rendering sind pixelgleich (${same.different} von ${same.total} Pixeln abweichend).`);

  // ------------------------------------------------ GoodNotes mit echter Handschrift
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await page.waitForTimeout(400);
  const missingDialog = page.getByRole("dialog", { name: "Fehlende Zeichen in deiner Handschrift" });
  if (await missingDialog.isVisible()) await missingDialog.getByRole("button", { name: "Trotzdem exportieren" }).click();
  const waiting = page.waitForEvent("download", { timeout: 120000 });
  await page.getByRole("button", { name: "Export starten", exact: true }).click();
  const file = await waiting;
  const target = path.join(root, file.suggestedFilename());
  await file.saveAs(target);
  const check = spawnSync("python3", ["-I", "-c", "import sys,zipfile,re;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;n=[x for x in z.namelist() if x.startswith('notes/')];print(len(n), sum(len(re.findall(rb'bv41', z.read(x))) for x in n))", target], { encoding: "utf8" });
  const [notebooks, strokes] = check.stdout.trim().split(" ").map(Number);
  expect(notebooks).toBe(info.pages ? (await inspectDocument(sheet.id)).pages : 1);
  expect(strokes).toBeGreaterThan(500);
  log(`GoodNotes: ${file.suggestedFilename()} mit ${notebooks} Seite(n) und ${strokes} Tintenstrichen aus der echten Handschrift.`);

  if (errors.length) throw new Error(`Browserfehler: ${errors.join(" | ")}`);
  console.log("\nAlle Abläufe mit der echten Handschrift bestanden.");
} finally {
  await browser.close();
}
