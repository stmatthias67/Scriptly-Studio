// Shared test data for the browser workflows.

/** A simple, distinct pen shape per character, so every glyph has real ink. */
export function strokesFor(character) {
  const code = character.codePointAt(0);
  const x = 90 + (code % 7) * 25;
  const top = 90 + (code % 5) * 12;
  return [
    {
      width: 7,
      points: [
        { x, y: 300 },
        { x: x + 60, y: top },
        { x: x + 120, y: 300 },
      ],
    },
    {
      width: 5,
      points: [
        { x: x + 20, y: 230 },
        { x: x + 100, y: 230 },
      ],
    },
  ];
}

export const DRAWN_CHARACTERS = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÄÖÜäöüß.,!?:;-–()„“…",
];

export function fontProject(id = "test-font", characters = DRAWN_CHARACTERS) {
  return {
    id,
    name: "Testhandschrift",
    glyphs: Object.fromEntries(
      characters.map(character => [
        character,
        { variants: [strokesFor(character)] },
      ])
    ),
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
  };
}

/** The special-character test text from the task, verbatim. */
export const SPECIAL_TEXT = [
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "",
  "abcdefghijklmnopqrstuvwxyz",
  "",
  "0123456789",
  "",
  "ÄÖÜ äöü ß",
  "",
  "* _ ° ’ ‚ ‘ [ ] { } \\ | $ % < > ^ ~ ` © ® ™ ✓ → ← ↑ ↓",
  "",
  "Hallo! Dies ist ein Test mit Zahlen 12345, Umlauten, Sonderzeichen und normaler Handschrift.",
].join("\n");

const WORDS =
  "Gedanken wandern über das Papier und finden ihren Platz zwischen den Linien wie Vögel auf einer Leitung am frühen Morgen".split(
    " "
  );

/** Deterministic prose with numbered words, so order and loss are checkable. */
export function prose(words, paragraphEvery = 0) {
  const out = [];
  for (let index = 0; index < words; index += 1) {
    out.push(`${WORDS[index % WORDS.length]}${index}`);
    if (paragraphEvery && (index + 1) % paragraphEvery === 0 && index + 1 < words)
      out.push("\n\n");
    else if (index + 1 < words) out.push(" ");
  }
  return out.join("").replace(/ ?\n\n ?/g, "\n\n");
}

export async function seedWorkspace(page, workspace, plan = "pro") {
  await page.evaluate(
    async ({ workspace, plan }) => {
      const request = indexedDB.open("scriptly-studio", 1);
      const db = await new Promise((resolve, reject) => {
        request.onupgradeneeded = () =>
          request.result.createObjectStore("workspace");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction("workspace", "readwrite");
      tx.objectStore("workspace").put(workspace, "data");
      await new Promise(resolve => (tx.oncomplete = resolve));
      db.close();
      const settings = JSON.parse(localStorage.getItem("scriptly-settings") || "{}");
      localStorage.setItem("scriptly-settings", JSON.stringify({ ...settings, plan }));
    },
    { workspace, plan }
  );
}

export async function readWorkspace(page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("scriptly-studio", 1);
    const db = await new Promise(resolve => (request.onsuccess = () => resolve(request.result)));
    const get = db.transaction("workspace").objectStore("workspace").get("data");
    return new Promise(resolve => (get.onsuccess = () => resolve(get.result)));
  });
}
