// Vorschau, Zoom und Zeichenverwaltung im echten Browser:
// - Die Vorschau malt die Handschrift aus ihren Strichen (wie die GoodNotes-
//   Tinte), nie über die erzeugte Schriftdatei – auch bei Buchstaben, deren
//   Strich auf derselben Linie zurückläuft (n, m, r).
// - Zwei-Finger-Pinch auf dem Blatt zoomt die Vorschau.
// - Zeichen außerhalb der Standardgruppen erscheinen unter „Weitere Zeichen“
//   und lassen sich wieder öffnen; es gibt keinen OTF-Download.
// Erwartet einen laufenden `pnpm dev:static` (oder SCRIPTLY_URL).
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { fontProject, seedWorkspace } from "./lib/fixtures.mjs";

const origin = process.env.SCRIPTLY_URL || "http://localhost:3000";
const root = path.resolve("artifacts", "vorschau");
await fs.mkdir(root, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const context = await browser.newContext({
  viewport: { width: 1180, height: 820 },
  deviceScaleFactor: 2,
  hasTouch: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const log = text => console.log(`✓ ${text}`);

// An "n" written like real handwriting: down, back up the same line, then the arch.
const retracedN = [
  {
    width: 9,
    points: [
      { x: 150, y: 200 },
      { x: 150, y: 300 },
      { x: 150, y: 210 },
      { x: 180, y: 195 },
      { x: 215, y: 205 },
      { x: 225, y: 300 },
    ],
  },
];
const font = fontProject("hand");
font.glyphs.n = { variants: [retracedN] };
font.glyphs.m = { variants: [retracedN] };
font.glyphs.r = { variants: [retracedN] };
// Two characters outside every standard group, as if added for a document.
font.glyphs["✓"] = {
  variants: [[{ width: 9, points: [{ x: 120, y: 240 }, { x: 170, y: 300 }, { x: 280, y: 140 }] }]],
};
font.glyphs["→"] = {
  variants: [[{ width: 9, points: [{ x: 100, y: 250 }, { x: 300, y: 250 }] }]],
};

try {
  await page.goto(origin);
  await seedWorkspace(page, { documents: [], fonts: [font], templates: [] }, "pro");
  await page.reload();
  await expect(page.locator(".dashboard")).toBeVisible();

  // ------------------------------------------------------------ Schriftstudio
  await page.goto(`${origin}/schriften/hand`);
  const extraTab = page.getByRole("tab", { name: /Weitere Zeichen/ });
  await expect(extraTab).toContainText("2/2");
  await extraTab.click();
  await expect(page.getByRole("button", { name: /^✓: / })).toBeVisible();
  await expect(page.getByRole("button", { name: /^→: / })).toBeVisible();
  const progress = await page.locator(".font-progress-label strong").innerText();
  const [done, total] = progress.match(/\d+/g).map(Number);
  expect(done).toBeLessThanOrEqual(total);
  await page.getByRole("button", { name: /^✓: / }).click();
  await expect(page.locator(".font-drawing-heading h2 > span")).toHaveText("✓");
  await page.getByLabel("Eigenes Zeichen hinzufügen").fill("★");
  await page.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(page.locator(".font-drawing-heading h2 > span")).toHaveText("★");
  await expect(page.getByRole("button", { name: /OTF/ })).toHaveCount(0);
  await expect(page.locator(".font-preview-text svg.ink-letter").first()).toBeVisible();
  log(`„Weitere Zeichen“ zeigt ✓ und →, öffnet sie wieder, nimmt ★ auf; Fortschritt ${progress}; kein OTF-Knopf; Schriftprobe aus Strichen.`);

  // ------------------------------------------------------------ Vorschau
  // Record every fillText: handwriting must never be painted with a font file.
  await page.addInitScript(() => {
    window.__fonts = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      window.__fonts.push(this.font);
      return original.apply(this, args);
    };
  });
  await page.goto(`${origin}/dokumente/neu`);
  await page
    .locator(".composer-text-field textarea")
    .fill("Lösung mit nnn mmm rrr\n[[SF:BOX]]Angebot eins ist billiger[[/SF:BOX]]\nZwei Gründe danach");
  await page.getByRole("button", { name: /Generieren/ }).click();
  const missing = page.getByRole("button", { name: "Trotzdem erstellen" });
  if (await missing.isVisible().catch(() => false)) await missing.click();
  await page.waitForURL(/\/dokumente\/(?!neu)/);
  await page.waitForTimeout(1500);
  const fontsUsed = await page.evaluate(() => window.__fonts);
  expect(fontsUsed.filter(name => name.includes("Scriptly-"))).toEqual([]);
  await page.locator(".editor-stage, .page-workspace").first().screenshot({ path: path.join(root, "vorschau.png") });
  log("Vorschau malt die Handschrift aus Strichen (kein fillText mit der Schriftdatei), auch für n, m, r.");

  // ------------------------------------------------------------ Pinch-Zoom
  const zoomLabel = page.locator(".zoom-value");
  await expect(zoomLabel).toHaveText("100 %");
  const area = await page.locator(".editor-canvas-area").boundingBox();
  const cx = area.x + area.width / 2;
  const cy = area.y + area.height / 2;
  const cdp = await context.newCDPSession(page);
  const touch = (type, spread) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [
              { x: cx - spread, y: cy, id: 1 },
              { x: cx + spread, y: cy, id: 2 },
            ],
    });
  await touch("touchStart", 40);
  for (let spread = 50; spread <= 120; spread += 10) {
    await touch("touchMove", spread);
    await page.waitForTimeout(30);
  }
  await touch("touchEnd", 0);
  await page.waitForTimeout(200);
  const zoomed = parseInt(await zoomLabel.innerText(), 10);
  expect(zoomed).toBeGreaterThan(200);
  log(`Zwei-Finger-Pinch auf dem Blatt zoomt die Vorschau (100 % → ${zoomed} %).`);

  expect(errors).toEqual([]);
  console.log("\nAlle Vorschau-Abläufe bestanden.");
} finally {
  await browser.close();
}
