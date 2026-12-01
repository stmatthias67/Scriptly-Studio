/**
 * Repairs the typical ways chat AIs and copy & paste distort Scriptly Format
 * before the text is parsed. Every repair is limited to clearly identifiable
 * markup, so ordinary text with *, _, [, `, quotes or backslashes stays as it
 * is. The stored source text is never changed; this only affects parsing.
 */

export interface NormalizeResult {
  text: string;
  notes: string[];
}

/** SF markup in any of the spellings AIs produce: [[SF:…]], [[sf: …]], [[ /SF:…]], [[SF:/…]], \[\[SF:…\]\] */
export const RELAXED_TAG = /(?:\[\[|\\\[\\\[)\s*\/?\s*sf\s*:/i;

const FENCE = /^[ \t]*(```+|~~~+)[ \t]*([\w-]*)[ \t]*$/;

/** Keeps only the content of code blocks that contain SF markup. */
function unwrapCodeBlocks(text: string, notes: string[]): string {
  const lines = text.split("\n");
  const blocks: string[][] = [];
  const outside: string[] = [];
  let current: string[] | null = null;
  let marker = "";
  for (const line of lines) {
    const fence = FENCE.exec(line);
    if (current === null && fence) {
      current = [];
      marker = fence[1][0];
      continue;
    }
    if (current !== null && fence && fence[1][0] === marker && !fence[2]) {
      blocks.push(current);
      current = null;
      continue;
    }
    if (current !== null) current.push(line);
    else outside.push(line);
  }
  // An unclosed fence (answer cut off) still counts as a block.
  if (current !== null) blocks.push(current);
  const withMarkup = blocks.filter(block => RELAXED_TAG.test(block.join("\n")));
  if (!withMarkup.length) return text;
  if (outside.some(line => line.trim()))
    notes.push("Text außerhalb des Codeblocks wurde nicht übernommen (z. B. Begleitsätze der KI).");
  return withMarkup.map(block => block.join("\n")).join("\n");
}

/**
 * Text copied from a rendered chat answer (instead of its copy button) has a
 * blank line after every line. When really every line break is doubled, the
 * doubling is undone so no empty writing lines appear.
 */
function undoubleLineBreaks(text: string, notes: string[]): string {
  const trimmed = text.replace(/^\n+|\n+$/g, "");
  const breaks = trimmed.match(/\n+/g) ?? [];
  if (breaks.length < 3 || breaks.some(run => run.length < 2)) return text;
  notes.push("Doppelte Zeilenabstände aus einer kopierten Chat-Ansicht wurden zusammengefasst.");
  return trimmed.replace(/\n+/g, run => "\n".repeat(Math.max(1, Math.floor(run.length / 2))));
}

const QUOTES: Record<string, string> = {
  "“": '"', "”": '"', "„": '"', "‟": '"', "″": '"', "«": '"', "»": '"',
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'",
};

/** Canonical spelling of one tag: [[SF:NAME …]] / [[/SF:NAME]], straight quotes inside. */
function canonicalTags(text: string): string {
  return text.replace(
    /\[\[\s*(\/)?\s*sf\s*:\s*(\/)?\s*([A-Za-z][A-Za-z0-9_]*)([^\]\n]*(?:\][^\]\n]+)*)\]\]/gi,
    (_all, slashA: string | undefined, slashB: string | undefined, name: string, body: string) => {
      const closing = Boolean(slashA || slashB);
      const cleanBody = body.replace(/[“”„‟″«»‘’‚‛′]/g, character => QUOTES[character]).replace(/\s+\/\s*$/, "/");
      return `[[${closing ? "/" : ""}SF:${name.toUpperCase()}${cleanBody}]]`;
    }
  );
}

export function normalizeAiText(source: string): NormalizeResult {
  const notes: string[] = [];
  let text = source.replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/[​‌‍﻿]/g, "");
  if (!RELAXED_TAG.test(text)) return { text, notes };
  text = unwrapCodeBlocks(text, notes);
  // Markdown-escaped brackets around tags: \[\[SF:BOLD\]\]
  // ChatGPT often escapes only some brackets: \[\[SF:H1\]] … \[\[/SF:H1\]].
  // The second bracket must be escaped too: "\\[[" alone is SF's own escape for a literal "[[".
  if (/\\?\[\\\[\s*\/?\s*sf\s*:/i.test(text)) {
    text = text.replace(
      /\\?\[\\\[(\s*\/?\s*sf\s*:[^\n\]]*?)\\?\]\\?\]/gi,
      "[[$1]]"
    );
    notes.push("Maskierte Klammern (\\[\\[ … \\]\\]) wurden als Markierungen erkannt.");
  }
  const before = text;
  text = canonicalTags(text);
  if (text !== before && /\[\[\s+|\[\[sf|\[\[\s*SF\s*:\s*\/|SF\s+:/i.test(before))
    notes.push("Markierungen in abweichender Schreibweise wurden vereinheitlicht.");
  // Inline-code backticks around tags: `[[SF:BOLD]]`
  text = text.replace(/`+(\[\[\/?SF:[^\]\n]*\]\])/g, "$1").replace(/(\[\[\/?SF:[^\]\n]*\]\])`+/g, "$1");
  // Markdown escapes the AI added for _ * # | ~ `
  text = text.replace(/\\([_*#|~`])/g, "$1");
  text = undoubleLineBreaks(text, notes);
  return { text, notes };
}
