import { spawn } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
await fs.mkdir("artifacts", { recursive: true });
const server = spawn(
  "pnpm",
  [
    "exec",
    "vite",
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "5173",
    "--strictPort",
  ],
  { stdio: "ignore", detached: true }
);
let browser;
try {
  const origin = "http://127.0.0.1:5173";
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      ready = (await fetch(origin)).ok;
      if (ready) break;
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  if (!ready) throw new Error("Produktions-Testserver nicht bereit.");
  browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox"],
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1080 },
    acceptDownloads: true,
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(origin);
  await expect(
    page.getByText("Ein leeres Blatt voller Möglichkeiten.", { exact: true })
  ).toBeVisible();
  // Kein Quellpfad aus der Entwicklung im ausgelieferten DOM.
  expect(await page.locator("[data-loc]").count()).toBe(0);
  // Eine kleine eigene Handschrift, ohne die der Generator nicht startet.
  await page.evaluate(async () => {
    const stroke = {
      width: 6,
      points: [
        { x: 100, y: 300 },
        { x: 200, y: 80 },
        { x: 300, y: 300 },
      ],
    };
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise(
      res => (request.onsuccess = () => res(request.result))
    );
    const tx = db.transaction("workspace", "readwrite");
    tx.objectStore("workspace").put(
      {
        documents: [],
        templates: [],
        fonts: [
          {
            id: "prod-font",
            name: "Produktionsprobe",
            glyphs: { A: { variants: [[stroke]] } },
            settings: {
              spacing: 25,
              wordSpacing: 280,
              width: 100,
              slant: 0,
              baseline: 300,
              smoothness: 0,
              variation: 0,
              size: 100,
            },
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
      "data"
    );
    await new Promise(res => (tx.oncomplete = res));
    db.close();
  });
  await page.goto(origin + "/dokumente");
  await page
    .getByRole("button", { name: "Neues Dokument", exact: true })
    .first()
    .click();
  await page
    .locator(".composer-text-field textarea")
    .fill(
      "Das gebaute Produktionsbundle exportiert deutsche Texte: Äpfel, Öl und Grüße."
    );
  await page.getByRole("button", { name: /Generieren/ }).click();
  const missing = page.getByRole("dialog", {
    name: "Fehlende Zeichen in deiner Handschrift",
  });
  await missing.getByRole("button", { name: "Trotzdem erstellen", exact: true }).click();
  await expect(page.locator(".studio-editor")).toBeVisible();
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await missing.getByRole("button", { name: "Trotzdem exportieren", exact: true }).click();
  const wait = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export starten", exact: true })
    .click();
  const file = await wait;
  expect(file.suggestedFilename()).toMatch(/\.goodnotes$/);
  await file.saveAs("artifacts/production.goodnotes");
  const bytes = await fs.readFile("artifacts/production.goodnotes");
  expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK");
  await page.goto(origin + "/einstellungen");
  await page.locator(".color-palette input").fill("#ffffff");
  await page.waitForTimeout(50);
  expect(
    await page
      .locator(".btn.primary")
      .first()
      .evaluate(el => getComputedStyle(el).color)
  ).toBe("rgb(33, 53, 41)");
  await page.goto(origin + "/gibt-es-nicht");
  await page.waitForURL("**/404");
  await expect(
    page.getByRole("heading", {
      name: "Diese Seite gibt es nicht.",
      exact: true,
    })
  ).toBeVisible();
  expect(errors).toEqual([]);
  await fs.writeFile(
    "artifacts/production-test-results.json",
    JSON.stringify(
      {
        passed: true,
        checks: [
          "Gebautes Produktionsbundle und Leerdaten-Start",
          "Dokumentgenerator und verzögert geladener GoodNotes-Export (.goodnotes, ZIP)",
          "Keine data-loc-Quellpfade im Produktions-DOM",
          "Kontrast bei weißer Akzentfarbe",
          "Deutsche Fehlerseite und unbekannte Route",
        ],
        errors,
      },
      null,
      2
    )
  );
  console.log(
    "Produktionsbundle, Generator, dynamischer GoodNotes-Export, freie Akzentfarbe und Fehlerseite bestanden."
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    server.kill("SIGTERM");
  }
}
