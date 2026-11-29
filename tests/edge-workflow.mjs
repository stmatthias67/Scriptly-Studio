// Randfälle im Browser: Wiederherstellung (gültig, ungültig, abgebrochen),
// GoodNotes-Tinte als Regressionsprobe, simulierte Speicher- und Exportfehler,
// zweiter Tab und eine nicht wiederherstellbare Sicherung. Benötigt die Sicherung
// aus tests/core-workflow.mjs (artifacts/workspace-backup.json) und einen
// laufenden `pnpm dev:static` (oder SCRIPTLY_URL).
import { chromium, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const origin = process.env.SCRIPTLY_URL || "http://localhost:3000";
const root = path.resolve("artifacts");
const backupPath = path.join(root, "workspace-backup.json");
const backupText = await fs.readFile(backupPath, "utf8");
const backup = JSON.parse(backupText);
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  // Optional: path to a preinstalled Chromium when the bundled one is missing.
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 960 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
let dialogAnswer = true;
page.on("dialog", dialog =>
  dialogAnswer ? dialog.accept() : dialog.dismiss()
);
const logs = [];
const log = text => {
  logs.push(text);
  console.log(`✓ ${text}`);
};
const status = target => target.locator(".topbar .save-status");
const saved = (target = page) =>
  expect(status(target)).toContainText("Alle Änderungen gespeichert", {
    timeout: 15000,
  });
async function getData(target = page) {
  return target.evaluate(async () => {
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise((res, rej) => {
      request.onsuccess = () => res(request.result);
      request.onerror = () => rej(request.error);
    });
    const get = db
      .transaction("workspace")
      .objectStore("workspace")
      .get("data");
    return new Promise(res => (get.onsuccess = () => res(get.result)));
  });
}
async function putData(value) {
  await page.evaluate(async value => {
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise(
      res => (request.onsuccess = () => res(request.result))
    );
    const tx = db.transaction("workspace", "readwrite");
    tx.objectStore("workspace").put(value, "data");
    await new Promise(res => (tx.oncomplete = res));
    db.close();
  }, value);
}
async function restoreFile(name, contents) {
  const file = path.join(root, name);
  await fs.writeFile(file, contents);
  await page.locator('.privacy-card input[type="file"]').setInputFiles(file);
}
async function noDownloadWithin(ms, action) {
  let downloaded = false;
  const handler = () => (downloaded = true);
  page.on("download", handler);
  await action();
  await page.waitForTimeout(ms);
  page.off("download", handler);
  expect(downloaded).toBe(false);
}

try {
  // 1. Fehlerhafte Sicherungen überschreiben nichts
  await page.goto(`${origin}/einstellungen`);
  await expect(page.locator(".settings-page")).toBeVisible();
  await restoreFile("kaputt.json", "{ das ist kein JSON");
  await expect(
    page.getByText(/keine gültige Scriptly-Sicherung/).first()
  ).toBeVisible();
  const foreign = structuredClone(backup);
  foreign.version = 2;
  await restoreFile("fremd.json", JSON.stringify(foreign));
  const tampered = structuredClone(backup);
  tampered.data.documents[0].pages[0].elements.push({
    type: "script",
    src: "javascript:alert(1)",
  });
  await restoreFile("manipuliert.json", JSON.stringify(tampered));
  await page.waitForTimeout(300);
  expect((await getData())?.documents ?? []).toHaveLength(0);
  log(
    "Kaputte, fremde und manipulierte Sicherungen werden abgelehnt; lokale Daten bleiben unverändert."
  );

  // 2. Abgebrochene und bestätigte Wiederherstellung
  dialogAnswer = false;
  await restoreFile("abbruch.json", backupText);
  await page.waitForTimeout(500);
  expect((await getData())?.documents ?? []).toHaveLength(0);
  dialogAnswer = true;
  await restoreFile("gueltig.json", backupText);
  await expect(
    page.getByText("Deine Sicherung wurde wiederhergestellt.")
  ).toBeVisible();
  let data = await getData();
  expect(data.documents).toHaveLength(1);
  expect(data.fonts).toHaveLength(1);
  expect(data.documents[0].pages).toEqual(backup.data.documents[0].pages);
  log(
    "Wiederherstellung fragt nach; Abbrechen ändert nichts, Bestätigen stellt alles exakt her."
  );

  // 3. GoodNotes-Tinte als Regressionsprobe (Implementierung unverändert)
  const font = data.fonts[0];
  await page.goto(`${origin}/dokumente/neu`);
  await page.locator(".composer-title-field input").fill("Tinte");
  await page.locator(".composer-text-field textarea").fill("AB BA\nBAB");
  await page.locator(".composer-options select").first().selectOption(font.id);
  await page.getByRole("button", { name: /Generieren/ }).click();
  await expect(page.locator(".studio-editor")).toBeVisible();
  const inkDocUrl = page.url();
  await saved();
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  const wait = page.waitForEvent("download", { timeout: 30000 });
  await page
    .getByRole("button", { name: "Export starten", exact: true })
    .click();
  const notebook = await wait;
  expect(notebook.suggestedFilename()).toBe("Tinte.goodnotes");
  const notebookPath = path.join(root, "tinte.goodnotes");
  await notebook.saveAs(notebookPath);
  const zip = spawnSync(
    "python3",
    [
      "-I",
      "-c",
      "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;n=[i for i in z.infolist() if i.filename.startswith('notes/')];a=[i for i in z.infolist() if i.filename.startswith('attachments/') and z.read(i)[:4]==b'%PDF'];print(json.dumps({'entries':len(z.infolist()),'notes':[i.file_size for i in n],'paperPdfs':len(a)}))",
      notebookPath,
    ],
    { encoding: "utf8" }
  );
  if (zip.status !== 0) throw new Error(zip.stderr);
  const inkInfo = JSON.parse(zip.stdout);
  expect(inkInfo.notes).toHaveLength(1);
  expect(inkInfo.notes[0]).toBeGreaterThan(500);
  expect(inkInfo.paperPdfs).toBe(1);
  await fs.writeFile(
    path.join(root, "goodnotes-ink.json"),
    JSON.stringify(inkInfo, null, 2)
  );
  log(
    `GoodNotes: Handschrift als Tinte (${inkInfo.notes[0]} Byte Strichdaten), ein Papier, gültiges ZIP.`
  );

  // 4. Speicherfehler simulieren: voller Speicher, eine Meldung, automatische Wiederholung
  await page.evaluate(() => {
    window.__originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException("Speicher voll", "QuotaExceededError");
    };
  });
  const title = page.getByLabel("Titel bearbeiten", { exact: true });
  await title.fill("Tinte im vollen Speicher");
  await expect(status(page)).toContainText("Speichern fehlgeschlagen", {
    timeout: 5000,
  });
  await expect(page.getByText(/Browserspeicher ist voll/)).toHaveCount(1);
  await title.fill("Tinte im vollen Speicher!");
  await title.fill("Tinte im vollen Speicher!!");
  await page.waitForTimeout(1200);
  await expect(page.getByText(/Browserspeicher ist voll/)).toHaveCount(1);
  await expect(page.getByText(/gleich automatisch noch einmal/)).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = window.__originalPut;
  });
  await expect(
    page.getByText("Deine Änderungen sind jetzt gespeichert.")
  ).toBeVisible({ timeout: 20000 });
  await saved();
  await title.blur();
  await page.reload();
  await expect(
    page.getByLabel("Titel bearbeiten", { exact: true })
  ).toHaveValue("Tinte im vollen Speicher!!");
  log(
    "Speicherfehler: verständliche Einzelmeldung statt Meldungsflut, automatischer Wiederholversuch, keine Änderung verloren."
  );

  // 5. Exportfehler simulieren (Pro-Testtarif nötig für PNG)
  await page.evaluate(() => {
    const settings = JSON.parse(
      localStorage.getItem("scriptly-settings") || "{}"
    );
    localStorage.setItem(
      "scriptly-settings",
      JSON.stringify({ ...settings, plan: "pro" })
    );
  });
  await page.reload();
  await page.evaluate(() => {
    window.__toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      callback(null);
    };
  });
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await page.getByLabel("Format", { exact: true }).selectOption("png");
  await noDownloadWithin(1500, () =>
    page.getByRole("button", { name: "Export starten", exact: true }).click()
  );
  await expect(page.locator(".export-error")).toContainText(
    "Seite 1 konnte nicht exportiert werden"
  );
  await expect(page.locator(".export-error")).toContainText("Arbeitsspeicher");
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = window.__toBlob;
  });
  await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
  data = await getData();
  const inkDoc = data.documents.find(d => d.title.startsWith("Tinte"));
  inkDoc.pages[0].paper.background = "/papers/fehlt.jpg";
  await putData(data);
  await page.reload();
  await page.getByRole("button", { name: "Exportieren", exact: true }).click();
  await page.getByLabel("Format", { exact: true }).selectOption("jpeg");
  await noDownloadWithin(1500, () =>
    page.getByRole("button", { name: "Export starten", exact: true }).click()
  );
  await expect(page.locator(".export-error")).toContainText(
    "Das Blatt konnte nicht geladen werden"
  );
  await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
  log(
    "Exportfehler (Bildkodierung, fehlendes Blatt): verständliche Meldung mit Seitenangabe, keine leere Datei."
  );

  // 6. Zweiter Tab
  const second = await context.newPage();
  await second.goto(inkDocUrl);
  await expect(second.locator(".studio-editor")).toBeVisible();
  await second
    .getByLabel("Titel bearbeiten", { exact: true })
    .fill("Aus dem zweiten Tab");
  await saved(second);
  await expect(page.getByText(/in einem anderen Tab gespeichert/)).toBeVisible({
    timeout: 10000,
  });
  await second.close();
  log(
    "Speichern in einem zweiten Tab löst im ersten Tab eine Warnung mit Neu-laden-Aktion aus."
  );

  // 7. Sicherung, die nicht wiederherstellbar wäre, wird benannt
  await page.reload();
  data = await getData();
  data.documents[0].pages[0].paper.width = 5000;
  await putData(data);
  await page.goto(`${origin}/einstellungen`);
  const lastBefore = await page.getByTestId("last-backup").innerText();
  const dl = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Sicherung herunterladen", exact: true })
    .click();
  await dl;
  await expect(
    page.getByText(/Achtung: Die heruntergeladene Datei enthält Werte/)
  ).toBeVisible();
  await expect(page.getByText(/Seite 1/).first()).toBeVisible();
  expect(await page.getByTestId("last-backup").innerText()).toBe(lastBefore);
  log(
    "Eine Sicherung, die beim Wiederherstellen abgelehnt würde, wird mit Fundstelle gemeldet und nicht als erledigt gezählt."
  );

  // 8. Dunkelmodus im Editor und Generator mobil
  await page.getByRole("button", { name: "Dunkel", exact: true }).click();
  await page.goto(inkDocUrl);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({ path: path.join(root, "editor-dark.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/dokumente/neu`);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390);
  log(
    "Dunkelmodus im Editor und Generator auf 390 px ohne horizontales Überlaufen."
  );

  expect(errors).toEqual([]);
  log("Keine JavaScript-Laufzeitfehler.");
  await fs.writeFile(
    path.join(root, "edge-test-results.json"),
    JSON.stringify({ passed: true, checks: logs, errors }, null, 2)
  );
} catch (error) {
  console.error(error);
  await page
    .screenshot({ path: path.join(root, "edge-failure.png"), fullPage: true })
    .catch(() => {});
  await fs.writeFile(
    path.join(root, "edge-test-results.json"),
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
