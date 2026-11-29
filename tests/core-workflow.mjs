// Kernablauf im Browser: Schrift, Dokument, Seiten, Export, Test-Kauf, Sicherung,
// Dunkelmodus und mobile Navigation. Erwartet einen laufenden `pnpm dev:static`
// auf Port 3000 (oder SCRIPTLY_URL). Ergebnisse landen unter artifacts/.
import { chromium, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import opentype from "opentype.js";

const origin = process.env.SCRIPTLY_URL || "http://localhost:3000";
const root = path.resolve("artifacts");
await fs.mkdir(root, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  // Optional: path to a preinstalled Chromium when the bundled one is missing.
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1080 },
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
const saved = async () => {
  await expect(page.locator(".topbar .save-status")).toContainText(
    "Alle Änderungen gespeichert",
    { timeout: 10000 }
  );
};
async function readData() {
  return page.evaluate(async () => {
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise((res, rej) => {
      request.onsuccess = () => res(request.result);
      request.onerror = () => rej(request.error);
    });
    const get = db
      .transaction("workspace")
      .objectStore("workspace")
      .get("data");
    return new Promise((res, rej) => {
      get.onsuccess = () => res(get.result);
      get.onerror = () => rej(get.error);
    });
  });
}
async function download(action, name) {
  const waiting = page.waitForEvent("download", { timeout: 30000 });
  await action();
  const file = await waiting;
  const target = path.join(root, name || file.suggestedFilename());
  await file.saveAs(target);
  return target;
}
/** Collects `count` downloads triggered by one action, in arrival order. */
async function downloads(action, count, prefix) {
  const files = [];
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Nur ${files.length}/${count} Downloads`)),
      60000
    );
    const handler = async file => {
      files.push(file);
      if (files.length === count) {
        clearTimeout(timer);
        page.off("download", handler);
        resolve();
      }
    };
    page.on("download", handler);
  });
  await action();
  await done;
  const targets = [];
  for (const file of files) {
    const target = path.join(root, `${prefix}-${file.suggestedFilename()}`);
    await file.saveAs(target);
    targets.push({ target, name: file.suggestedFilename() });
  }
  return targets;
}
/** Image size and format read independently with Pillow. */
function imageInfo(file) {
  const result = spawnSync(
    "python3",
    [
      "-I",
      "-c",
      "import sys,PIL.Image as I;i=I.open(sys.argv[1]);i.load();print(i.format,i.size[0],i.size[1])",
      file,
    ],
    { encoding: "utf8" }
  );
  if (result.status !== 0) throw new Error(result.stderr);
  const [format, width, height] = result.stdout.trim().split(" ");
  return { format, width: Number(width), height: Number(height) };
}
const noHorizontalScroll = async width =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(width);

try {
  // 1. Leerer Start
  await page.goto(origin);
  await expect(
    page.getByText("Ein leeres Blatt voller Möglichkeiten.", { exact: true })
  ).toBeVisible();
  await expect(page.locator(".backup-reminder")).toHaveCount(0);
  log("Übersicht mit ehrlichem Leerzustand, ohne Sicherungserinnerung.");

  // 2. Schrift erstellen, speichern, wieder öffnen, OTF
  await page.goto(`${origin}/schrift-erstellen`);
  await expect(page.locator(".font-canvas")).toBeVisible();
  await page
    .getByLabel("Name der Schrift", { exact: true })
    .fill("Meine Testhandschrift");
  await page.getByLabel("Name der Schrift", { exact: true }).blur();
  async function draw(points) {
    const canvas = page.locator(".font-canvas");
    await canvas.scrollIntoViewIfNeeded();
    const rect = await canvas.boundingBox();
    await page.mouse.move(
      rect.x + (points[0][0] * rect.width) / 400,
      rect.y + (points[0][1] * rect.height) / 400
    );
    await page.mouse.down();
    for (const [x, y] of points.slice(1))
      await page.mouse.move(
        rect.x + (x * rect.width) / 400,
        rect.y + (y * rect.height) / 400,
        { steps: 6 }
      );
    await page.mouse.up();
  }
  await draw([
    [85, 300],
    [200, 70],
    [315, 300],
  ]);
  await draw([
    [125, 225],
    [275, 225],
  ]);
  await page
    .getByRole("button", { name: "Zeichen speichern", exact: true })
    .click();
  await page.getByRole("button", { name: /^B: / }).click();
  await draw([
    [100, 300],
    [100, 70],
    [230, 80],
    [260, 150],
    [100, 180],
    [250, 195],
    [275, 265],
    [100, 300],
  ]);
  await page
    .getByRole("button", { name: "Zeichen speichern", exact: true })
    .click();
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await page.getByRole("button", { name: "Wiederholen", exact: true }).click();
  await saved();
  let data = await readData();
  expect(Object.keys(data.fonts[0].glyphs).sort()).toEqual(["A", "B"]);
  const fontUrl = page.url();
  await page.reload();
  await expect(page.locator(".font-canvas path.font-stroke")).toHaveCount(2);
  await page.getByRole("button", { name: /^B: / }).click();
  await expect(page.locator(".font-canvas path.font-stroke")).toHaveCount(1);
  const otfFile = await download(
    () =>
      page
        .getByRole("button", { name: "OTF herunterladen", exact: true })
        .first()
        .click(),
    "test-handschrift.otf"
  );
  const otfBytes = await fs.readFile(otfFile);
  expect(otfBytes.subarray(0, 4).toString("latin1")).toBe("OTTO");
  const otf = opentype.parse(
    otfBytes.buffer.slice(
      otfBytes.byteOffset,
      otfBytes.byteOffset + otfBytes.length
    )
  );
  expect((otf.names.unicode ?? otf.names).fontFamily.en).toBe(
    "Meine Testhandschrift"
  );
  for (const character of ["A", "B"]) {
    const glyph = otf.charToGlyph(character);
    expect(glyph.index).toBeGreaterThan(0);
    expect(glyph.path.commands.length).toBeGreaterThan(0);
  }
  expect(otf.charToGlyph("C").index).toBe(0);
  log(
    "Schrift A/B gezeichnet, Undo/Redo, gespeichert, wieder geöffnet; OTF unabhängig geparst (Name, Unicode A/B, C fehlt korrekt)."
  );
  await page.goto(origin);
  await expect(page.locator(".backup-reminder")).toBeVisible();
  log(
    "Dezente Sicherungserinnerung erscheint, sobald eigene Arbeit existiert."
  );

  // 3. Dokument erstellen
  await page.goto(`${origin}/dokumente`);
  await page
    .getByRole("button", { name: "Neues Dokument", exact: true })
    .first()
    .click();
  await expect(page.locator(".document-composer")).toBeVisible();
  await page.locator(".composer-title-field input").fill("Gedanken auf Papier");
  await page
    .locator(".composer-text-field textarea")
    .fill("AB BA\nÄpfel, Öl und Grüße.");
  await page.getByRole("button", { name: /Generieren/ }).click();
  await expect(page.locator(".studio-editor")).toBeVisible();
  const docUrl = page.url();
  await expect(page.locator(".canvas-element")).toHaveCount(1);
  log("Dokument über den Generator erstellt und im Editor geöffnet.");

  // 4. Text bearbeiten und formatieren
  await page.locator(".canvas-element").first().click();
  await page
    .getByLabel("Inhalt", { exact: true })
    .fill("AB AB\nÄpfel, Öl und Grüße.");
  await page
    .getByRole("button", { name: "Text übernehmen", exact: true })
    .click();
  await expect(page.locator(".glyph-warning")).toContainText("fehlen");
  await page.getByLabel("Größe", { exact: true }).fill("30");
  await page.getByLabel("Größe", { exact: true }).press("Tab");
  await page.getByRole("button", { name: "Fett", exact: true }).click();
  await saved();
  data = await readData();
  let doc = data.documents.find(d => d.title === "Gedanken auf Papier");
  expect(doc.pages[0].elements[0]).toMatchObject({
    text: "AB AB\nÄpfel, Öl und Grüße.",
    fontSize: 30,
    bold: true,
  });
  log("Text, Größe und Fett gespeichert; fehlende Zeichen werden benannt.");

  // Undo/Redo inklusive: Fokus ins Textfeld darf Redo nicht löschen
  await page
    .getByRole("button", { name: "Element duplizieren", exact: true })
    .click();
  await expect(page.locator(".canvas-element")).toHaveCount(2);
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect(page.locator(".canvas-element")).toHaveCount(1);
  await page.locator(".canvas-element").first().click();
  await page.getByLabel("Inhalt", { exact: true }).focus();
  await page.getByLabel("Inhalt", { exact: true }).blur();
  await expect(
    page.getByRole("button", { name: "Wiederholen", exact: true })
  ).toBeEnabled();
  await page.getByRole("button", { name: "Wiederholen", exact: true }).click();
  await expect(page.locator(".canvas-element")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Element löschen", exact: true })
    .click();
  await expect(page.locator(".canvas-element")).toHaveCount(1);
  await saved();
  log(
    "Duplizieren/Löschen mit Undo/Redo; bloßes Fokussieren löscht Redo nicht mehr."
  );

  // Verschieben per Maus und Rückgängig (generierte Blöcke sind fixiert)
  await page.locator(".canvas-element").first().click();
  await expect(page.locator(".canvas-element").first()).toHaveClass(/locked/);
  await page
    .getByRole("button", { name: "Fixierung lösen", exact: true })
    .click();
  await saved();
  const before = (await readData()).documents.find(d => d.id === doc.id)
    .pages[0].elements[0];
  const handle = await page.locator(".canvas-element").first().boundingBox();
  await page.mouse.move(handle.x + 20, handle.y + 20);
  await page.mouse.down();
  await page.mouse.move(handle.x + 80, handle.y + 60, { steps: 8 });
  await page.mouse.up();
  await saved();
  const moved = (await readData()).documents.find(d => d.id === doc.id).pages[0]
    .elements[0];
  expect(moved.x).toBeGreaterThan(before.x + 5);
  expect(moved.y).toBeGreaterThan(before.y + 5);
  expect(moved.text).toBe(before.text);
  await page.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await saved();
  const restored = (await readData()).documents.find(d => d.id === doc.id)
    .pages[0].elements[0];
  expect(restored.x).toBeCloseTo(before.x, 5);
  expect(restored.y).toBeCloseTo(before.y, 5);
  log("Verschieben ändert nur die Position, Undo stellt sie exakt wieder her.");

  // Überlauf sichtbar und Fortsetzen ohne Textverlust
  const longText = Array.from(
    { length: 70 },
    (_, index) => `Satz ${index + 1}  mit\tAbstand und Donaudampfschifffahrt.`
  ).join(" ");
  await page.locator(".canvas-element").first().click();
  await page.getByLabel("Inhalt", { exact: true }).fill(longText);
  await page
    .getByRole("button", { name: "Text übernehmen", exact: true })
    .click();
  await expect(page.locator(".overflow-warning")).toContainText(
    "Zeichen sind auf der Seite nicht sichtbar"
  );
  await expect(
    page.locator(".canvas-element.overflowing .overflow-badge")
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Auf neuer Seite fortsetzen", exact: true })
    .click();
  await expect(page.locator(".page-thumb")).toHaveCount(2);
  await saved();
  doc = (await readData()).documents.find(d => d.id === doc.id);
  const parts = doc.pages.map(p => p.elements[0].text);
  expect(parts.join(" ").replace(/\s+/g, "")).toBe(
    longText.replace(/\s+/g, "")
  );
  expect(longText.startsWith(parts[0])).toBe(true);
  expect(longText.endsWith(parts[1])).toBe(true);
  log(
    "Überlauf erkannt und markiert; Fortsetzung auf Seite 2 ohne verlorene oder eingefügte Zeichen."
  );

  // 5. Seiten hinzufügen und umsortieren, Papier wechseln
  await page
    .getByRole("button", { name: "Seite hinzufügen", exact: true })
    .last()
    .click();
  await expect(page.locator(".page-thumb")).toHaveCount(3);
  await page
    .locator(".paper-editor-section .sheet-picker-option")
    .filter({ hasText: "Kariert" })
    .click();
  await page
    .getByRole("button", { name: "Seite nach oben", exact: true })
    .nth(2)
    .click();
  await saved();
  doc = (await readData()).documents.find(d => d.id === doc.id);
  expect(doc.pages).toHaveLength(3);
  expect(doc.pages[1].elements).toHaveLength(0);
  expect(doc.pages[1].paper.background).toBe("/papers/kariert.jpg");
  expect(doc.pages[2].elements[0].text).toBe(parts[1]);
  await page
    .getByRole("button", { name: "Seite hinzufügen", exact: true })
    .last()
    .click();
  await expect(page.getByText(/höchstens 3 Seiten/).first()).toBeVisible();
  await expect(page.locator(".page-thumb")).toHaveCount(3);
  log(
    "Seite hinzugefügt, Papier gewechselt, umsortiert; Free-Seitenlimit greift weiterhin."
  );

  // 6. Speichern und erneut öffnen
  const geometry = doc.pages.map(p =>
    p.elements.map(e => [e.x, e.y, e.width, e.height, e.text])
  );
  await page.reload();
  await expect(page.locator(".page-thumb")).toHaveCount(3);
  const reopened = (await readData()).documents.find(d => d.id === doc.id);
  expect(
    reopened.pages.map(p =>
      p.elements.map(e => [e.x, e.y, e.width, e.height, e.text])
    )
  ).toEqual(geometry);
  expect(
    await page.locator(".page-stage canvas").evaluate(c => c.toDataURL().length)
  ).toBeGreaterThan(10000);
  await page.screenshot({
    path: path.join(root, "editor-desktop.png"),
    fullPage: true,
  });
  log(
    "Nach Neuladen identische Seiten, Positionen, Größen und Texte; Vorschau gerendert."
  );

  // 7. GoodNotes-Export nur auf Regressionen prüfen (Implementierung unverändert)
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await expect(page.getByLabel("Format", { exact: true })).toHaveValue(
    "goodnotes"
  );
  await expect(
    page.getByLabel("Format", { exact: true }).locator('option[value="png"]')
  ).toHaveAttribute("disabled", "");
  await page.getByLabel("Dateiname", { exact: true }).fill("Gedanken-Test");
  const notebooks = await downloads(
    () =>
      page.getByRole("button", { name: "Export starten", exact: true }).click(),
    3,
    "goodnotes"
  );
  expect(notebooks.map(n => n.name)).toEqual([
    "Gedanken-Test (Seite 1).goodnotes",
    "Gedanken-Test (Seite 2).goodnotes",
    "Gedanken-Test (Seite 3).goodnotes",
  ]);
  for (const { target } of notebooks) {
    const bytes = await fs.readFile(target);
    expect(bytes.length).toBeGreaterThan(1000);
    expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");
  }
  log(
    "GoodNotes: drei .goodnotes-Dateien (ZIP) in richtiger Reihenfolge, keine PDF."
  );

  // 8. Test-Kauf vollständig
  await page.goto(`${origin}/abo`);
  await expect(
    page.getByText("Testpreise und Test-Checkout", { exact: false })
  ).toBeVisible();
  async function buy(planButton, method, expectedName) {
    await page.getByRole("button", { name: planButton, exact: true }).click();
    await expect(page.getByText(/Testmodus/).first()).toBeVisible();
    await page.getByRole("radio", { name: new RegExp(method) }).click();
    await page.getByRole("button", { name: "Weiter", exact: true }).click();
    await page
      .getByRole("button", { name: /Testkauf über .* bestätigen/ })
      .click();
    await expect(
      page.getByText(`${expectedName} ist aktiv`, { exact: true })
    ).toBeVisible({ timeout: 10000 });
    await expect(page.locator(".checkout-done")).toContainText(
      /Testbeleg TEST-[0-9A-Z]+/
    );
    await page.getByRole("button", { name: "Fertig", exact: true }).click();
  }
  await buy("Lifetime wählen", "PayPal \\(Test\\)", "Lifetime");
  expect(
    JSON.parse(
      await page.evaluate(() => localStorage.getItem("scriptly-settings"))
    ).plan
  ).toBe("lifetime");
  await page
    .getByRole("button", { name: "Zu Free wechseln", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Lifetime wählen", exact: true })
  ).toBeVisible();
  await page.getByRole("button", { name: "Jährlich", exact: true }).click();
  await buy("Pro wählen", "Google Play \\(Test\\)", "Pro");
  await page
    .getByRole("button", { name: "Zu Free wechseln", exact: true })
    .click();
  await page.getByRole("button", { name: "Monatlich", exact: true }).click();
  await buy("Pro wählen", "Kreditkarte \\(Test\\)", "Pro");
  const plan = JSON.parse(
    await page.evaluate(() => localStorage.getItem("scriptly-settings"))
  );
  expect(plan.plan).toBe("pro");
  expect(plan.planCycle).toBe("monthly");
  log(
    "Test-Kauf: Lifetime per PayPal, Pro jährlich per Google Play, Pro monatlich per Kreditkarte; Testbeleg und Erfolgsseite."
  );

  // 9. PNG/JPEG
  await page.goto(docUrl);
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await page.getByLabel("Format", { exact: true }).selectOption("png");
  await page.getByLabel("Auflösung", { exact: true }).selectOption("300");
  const pngs = await downloads(
    () =>
      page.getByRole("button", { name: "Export starten", exact: true }).click(),
    3,
    "png"
  );
  expect(pngs.map(p => p.name)).toEqual([
    "Gedanken-auf-Papier-seite-01.png",
    "Gedanken-auf-Papier-seite-02.png",
    "Gedanken-auf-Papier-seite-03.png",
  ]);
  for (const { target } of pngs)
    expect(imageInfo(target)).toEqual({
      format: "PNG",
      width: 2480,
      height: 3508,
    });
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await page.getByLabel("Format", { exact: true }).selectOption("jpeg");
  await page.getByLabel("Auflösung", { exact: true }).selectOption("150");
  await page.getByText("Aktuelle Seite (1)", { exact: true }).click();
  const jpg = await download(
    () =>
      page.getByRole("button", { name: "Export starten", exact: true }).click(),
    "workflow.jpg"
  );
  expect(imageInfo(jpg)).toEqual({ format: "JPEG", width: 1240, height: 1754 });
  log(
    "PNG: drei Seiten in Reihenfolge mit 2480 × 3508 px (300 dpi); JPEG 1240 × 1754 px (150 dpi), mit Pillow geprüft."
  );

  // 10. Sicherung, Dunkelmodus
  await page.goto(`${origin}/einstellungen`);
  await expect(page.getByTestId("last-backup")).toContainText(
    "noch keine Sicherung"
  );
  const backupFile = await download(
    () =>
      page
        .getByRole("button", { name: "Sicherung herunterladen", exact: true })
        .click(),
    "workspace-backup.json"
  );
  const backup = JSON.parse(await fs.readFile(backupFile, "utf8"));
  expect(backup.version).toBe(1);
  expect(backup.data.documents).toHaveLength(1);
  expect(backup.data.fonts).toHaveLength(1);
  await expect(page.getByTestId("last-backup")).toContainText(
    "Letzte Sicherung"
  );
  await page.getByRole("button", { name: "Dunkel", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .getByLabel("Wie dürfen wir dich nennen?", { exact: true })
    .fill("Mara");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: path.join(root, "settings-dark.png"),
    fullPage: true,
  });
  await page.goto(origin);
  await expect(page.locator(".backup-reminder")).toHaveCount(0);
  await page.goto(`${origin}/einstellungen`);
  await page
    .getByRole("button", {
      name: "Standardeinstellungen wiederherstellen",
      exact: true,
    })
    .click();
  const afterReset = JSON.parse(
    await page.evaluate(() => localStorage.getItem("scriptly-settings"))
  );
  expect(afterReset).toMatchObject({
    theme: "light",
    plan: "pro",
    name: "Mara",
  });
  log(
    "Sicherung heruntergeladen und gemerkt, Erinnerung verschwindet; Dunkelmodus bleibt nach Neuladen; Zurücksetzen behält Tarif und Name."
  );

  // 11. Mobile Navigation
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin);
  await expect(
    page.getByRole("button", { name: "Navigation öffnen", exact: true })
  ).toBeVisible();
  await noHorizontalScroll(390);
  await page
    .getByRole("button", { name: "Navigation öffnen", exact: true })
    .click();
  await page.getByRole("link", { name: "Dokumente", exact: true }).click();
  await expect(page.locator(".library-page")).toBeVisible();
  await noHorizontalScroll(390);
  await page.goto(docUrl);
  await expect(page.locator(".studio-editor")).toBeVisible();
  await noHorizontalScroll(390);
  await page.screenshot({
    path: path.join(root, "editor-mobile.png"),
    fullPage: true,
  });
  await page.goto(fontUrl);
  await expect(page.locator(".font-canvas")).toBeVisible();
  await noHorizontalScroll(390);
  await page.goto(`${origin}/abo`);
  await noHorizontalScroll(390);
  log(
    "Mobile Navigation, Übersicht, Dokumente, Editor, Zeichenstudio und Abo ohne horizontales Überlaufen."
  );

  expect(errors).toEqual([]);
  log("Keine JavaScript-Laufzeitfehler.");
  await fs.writeFile(
    path.join(root, "browser-test-results.json"),
    JSON.stringify({ passed: true, checks: logs, errors }, null, 2)
  );
} catch (error) {
  console.error(error);
  await page
    .screenshot({ path: path.join(root, "test-failure.png"), fullPage: true })
    .catch(() => {});
  await fs.writeFile(
    path.join(root, "browser-test-results.json"),
    JSON.stringify(
      { passed: false, checks: logs, errors, failure: String(error) },
      null,
      2
    )
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
