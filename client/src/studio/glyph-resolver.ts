/**
 * Decides how every character is written when a document uses a handwriting.
 *
 * 1. The handwriting has the character: it is written as drawn.
 * 2. It can be built from drawn characters: umlauts and accents (a + ¨),
 *    superscript/subscript digits, ß as ss, … as ..., ½ as 1/2 and so on.
 * 3. Scriptly can draw it with the pen: mathematical operators, arrows,
 *    brackets and a few Greek capitals are drawn as pen strokes in the
 *    thickness of the handwriting, so they look written and stay real ink.
 * 4. Otherwise the fallback font (Caveat, then system symbol fonts) is used.
 *
 * Steps 2 and 3 only apply to characters the handwriting does not contain;
 * nothing that is already drawn is replaced.
 */

/** Pen strokes in em: x to the right from the glyph origin, y up from the baseline. */
type EmStroke = Array<[number, number]>;

interface SymbolDef {
  advance: number;
  strokes: EmStroke[];
}

function circle(cx: number, cy: number, r: number, steps = 14): EmStroke {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r] as [number, number];
  });
}

const dot = (x: number, y: number): EmStroke => [
  [x, y],
  [x + 0.012, y + 0.004],
];

function wave(y: number, from: number, to: number): EmStroke {
  return Array.from({ length: 9 }, (_, index) => {
    const t = index / 8;
    return [from + (to - from) * t, y + Math.sin(t * Math.PI * 2) * 0.035] as [number, number];
  });
}

const AXIS = 0.25;

export const PEN_SYMBOLS: Record<string, SymbolDef> = {
  "+": { advance: 0.56, strokes: [[[0.08, AXIS], [0.48, AXIS]], [[0.28, 0.05], [0.28, 0.45]]] },
  "−": { advance: 0.56, strokes: [[[0.08, AXIS], [0.48, AXIS]]] },
  "-": { advance: 0.38, strokes: [[[0.06, 0.22], [0.32, 0.22]]] },
  "–": { advance: 0.52, strokes: [[[0.06, 0.22], [0.46, 0.22]]] },
  "—": { advance: 0.9, strokes: [[[0.06, 0.22], [0.84, 0.22]]] },
  "*": { advance: 0.46, strokes: [[[0.23, 0.62], [0.23, 0.3]], [[0.09, 0.54], [0.37, 0.38]], [[0.09, 0.38], [0.37, 0.54]]] },
  "×": { advance: 0.52, strokes: [[[0.1, 0.08], [0.42, 0.4]], [[0.1, 0.4], [0.42, 0.08]]] },
  "·": { advance: 0.28, strokes: [dot(0.13, AXIS)] },
  "⋅": { advance: 0.28, strokes: [dot(0.13, AXIS)] },
  "÷": { advance: 0.56, strokes: [[[0.08, AXIS], [0.48, AXIS]], dot(0.27, 0.42), dot(0.27, 0.08)] },
  "=": { advance: 0.56, strokes: [[[0.08, 0.16], [0.48, 0.16]], [[0.08, 0.34], [0.48, 0.34]]] },
  "≠": { advance: 0.56, strokes: [[[0.08, 0.16], [0.48, 0.16]], [[0.08, 0.34], [0.48, 0.34]], [[0.36, 0.48], [0.2, 0.02]]] },
  "≈": { advance: 0.56, strokes: [wave(0.17, 0.08, 0.48), wave(0.34, 0.08, 0.48)] },
  "≡": { advance: 0.56, strokes: [[[0.08, 0.1], [0.48, 0.1]], [[0.08, AXIS], [0.48, AXIS]], [[0.08, 0.4], [0.48, 0.4]]] },
  "<": { advance: 0.52, strokes: [[[0.42, 0.44], [0.1, AXIS], [0.42, 0.06]]] },
  ">": { advance: 0.52, strokes: [[[0.1, 0.44], [0.42, AXIS], [0.1, 0.06]]] },
  "≤": { advance: 0.52, strokes: [[[0.42, 0.5], [0.1, 0.33], [0.42, 0.16]], [[0.1, 0.03], [0.42, 0.03]]] },
  "≥": { advance: 0.52, strokes: [[[0.1, 0.5], [0.42, 0.33], [0.1, 0.16]], [[0.1, 0.03], [0.42, 0.03]]] },
  "±": { advance: 0.56, strokes: [[[0.08, 0.3], [0.48, 0.3]], [[0.28, 0.1], [0.28, 0.5]], [[0.08, 0.02], [0.48, 0.02]]] },
  "∓": { advance: 0.56, strokes: [[[0.08, 0.2], [0.48, 0.2]], [[0.28, 0.0], [0.28, 0.4]], [[0.08, 0.48], [0.48, 0.48]]] },
  "°": { advance: 0.3, strokes: [circle(0.14, 0.56, 0.075, 12)] },
  "∞": {
    advance: 0.72,
    strokes: [
      Array.from({ length: 33 }, (_, index) => {
        const t = (index / 32) * Math.PI * 2;
        const scale = 0.3 / (1 + Math.sin(t) ** 2);
        return [0.36 + Math.cos(t) * scale, AXIS + Math.sin(t) * Math.cos(t) * scale] as [number, number];
      }),
    ],
  },
  "↑": { advance: 0.42, strokes: [[[0.21, -0.04], [0.21, 0.66]], [[0.08, 0.52], [0.21, 0.66], [0.34, 0.52]]] },
  "↓": { advance: 0.42, strokes: [[[0.21, 0.66], [0.21, -0.04]], [[0.08, 0.1], [0.21, -0.04], [0.34, 0.1]]] },
  "→": { advance: 0.72, strokes: [[[0.06, AXIS], [0.64, AXIS]], [[0.5, 0.37], [0.64, AXIS], [0.5, 0.13]]] },
  "←": { advance: 0.72, strokes: [[[0.08, AXIS], [0.66, AXIS]], [[0.22, 0.37], [0.08, AXIS], [0.22, 0.13]]] },
  "↔": { advance: 0.78, strokes: [[[0.06, AXIS], [0.72, AXIS]], [[0.2, 0.37], [0.06, AXIS], [0.2, 0.13]], [[0.58, 0.37], [0.72, AXIS], [0.58, 0.13]]] },
  "⇒": { advance: 0.74, strokes: [[[0.06, 0.32], [0.6, 0.32]], [[0.06, 0.18], [0.6, 0.18]], [[0.5, 0.44], [0.68, AXIS], [0.5, 0.06]]] },
  "⇔": { advance: 0.82, strokes: [[[0.14, 0.32], [0.68, 0.32]], [[0.14, 0.18], [0.68, 0.18]], [[0.22, 0.44], [0.06, AXIS], [0.22, 0.06]], [[0.6, 0.44], [0.76, AXIS], [0.6, 0.06]]] },
  "•": { advance: 0.34, strokes: [circle(0.16, AXIS, 0.06, 10), circle(0.16, AXIS, 0.03, 8)] },
  "√": { advance: 0.6, strokes: [[[0.02, 0.3], [0.1, 0.34], [0.24, -0.02], [0.56, 0.72]]] },
  "π": { advance: 0.56, strokes: [[[0.04, 0.38], [0.52, 0.42]], [[0.18, 0.4], [0.15, 0]], [[0.38, 0.41], [0.38, 0.02], [0.46, 0.03]]] },
  "Δ": { advance: 0.62, strokes: [[[0.05, 0], [0.31, 0.64], [0.57, 0], [0.05, 0]]] },
  "Σ": { advance: 0.58, strokes: [[[0.52, 0.6], [0.52, 0.64], [0.06, 0.64], [0.3, 0.32], [0.06, 0], [0.52, 0], [0.52, 0.04]]] },
  "Π": { advance: 0.62, strokes: [[[0.04, 0.64], [0.58, 0.64]], [[0.14, 0.64], [0.14, 0]], [[0.48, 0.64], [0.48, 0]]] },
  "∠": { advance: 0.6, strokes: [[[0.5, 0.52], [0.06, 0], [0.56, 0]]] },
  "⊥": { advance: 0.58, strokes: [[[0.29, 0.6], [0.29, 0]], [[0.05, 0], [0.53, 0]]] },
  "∥": { advance: 0.4, strokes: [[[0.14, 0.66], [0.14, -0.1]], [[0.26, 0.66], [0.26, -0.1]]] },
  "∈": { advance: 0.5, strokes: [[[0.44, 0.46], [0.24, 0.46], [0.1, 0.38], [0.06, AXIS], [0.1, 0.12], [0.24, 0.04], [0.44, 0.04]], [[0.07, AXIS], [0.4, AXIS]]] },
  "∉": { advance: 0.5, strokes: [[[0.44, 0.46], [0.24, 0.46], [0.1, 0.38], [0.06, AXIS], [0.1, 0.12], [0.24, 0.04], [0.44, 0.04]], [[0.07, AXIS], [0.4, AXIS]], [[0.36, 0.58], [0.14, -0.08]]] },
  "⊂": { advance: 0.5, strokes: [[[0.44, 0.46], [0.24, 0.46], [0.1, 0.38], [0.06, AXIS], [0.1, 0.12], [0.24, 0.04], [0.44, 0.04]]] },
  "∪": { advance: 0.54, strokes: [[[0.08, 0.5], [0.08, 0.18], [0.16, 0.04], [0.27, 0.0], [0.38, 0.04], [0.46, 0.18], [0.46, 0.5]]] },
  "∩": { advance: 0.54, strokes: [[[0.08, 0], [0.08, 0.32], [0.16, 0.46], [0.27, 0.5], [0.38, 0.46], [0.46, 0.32], [0.46, 0]]] },
  "∅": { advance: 0.6, strokes: [circle(0.3, 0.3, 0.22, 16), [[0.1, -0.02], [0.5, 0.62]]] },
  "|": { advance: 0.24, strokes: [[[0.12, 0.7], [0.12, -0.16]]] },
  "/": { advance: 0.42, strokes: [[[0.06, -0.12], [0.36, 0.7]]] },
  "\\": { advance: 0.42, strokes: [[[0.06, 0.7], [0.36, -0.12]]] },
  "(": { advance: 0.3, strokes: [[[0.22, 0.72], [0.12, 0.58], [0.08, 0.28], [0.12, -0.02], [0.22, -0.18]]] },
  ")": { advance: 0.3, strokes: [[[0.08, 0.72], [0.18, 0.58], [0.22, 0.28], [0.18, -0.02], [0.08, -0.18]]] },
  "[": { advance: 0.3, strokes: [[[0.22, 0.72], [0.1, 0.72], [0.1, -0.18], [0.22, -0.18]]] },
  "]": { advance: 0.3, strokes: [[[0.08, 0.72], [0.2, 0.72], [0.2, -0.18], [0.08, -0.18]]] },
  "{": { advance: 0.32, strokes: [[[0.24, 0.72], [0.16, 0.66], [0.16, 0.34], [0.07, 0.27], [0.16, 0.2], [0.16, -0.12], [0.24, -0.18]]] },
  "}": { advance: 0.32, strokes: [[[0.08, 0.72], [0.16, 0.66], [0.16, 0.34], [0.25, 0.27], [0.16, 0.2], [0.16, -0.12], [0.08, -0.18]]] },
  ".": { advance: 0.22, strokes: [dot(0.09, 0.02)] },
  ",": { advance: 0.22, strokes: [[[0.11, 0.04], [0.06, -0.12]]] },
  ":": { advance: 0.22, strokes: [dot(0.1, 0.02), dot(0.1, 0.34)] },
  ";": { advance: 0.24, strokes: [[[0.12, 0.04], [0.07, -0.12]], dot(0.12, 0.34)] },
  "!": { advance: 0.24, strokes: [[[0.12, 0.66], [0.11, 0.18]], dot(0.11, 0.02)] },
  "?": { advance: 0.42, strokes: [[[0.06, 0.52], [0.12, 0.62], [0.24, 0.66], [0.34, 0.6], [0.36, 0.48], [0.22, 0.34], [0.2, 0.18]], dot(0.2, 0.02)] },
  "`": { advance: 0.22, strokes: [[[0.07, 0.68], [0.15, 0.56]]] },
  "'": { advance: 0.18, strokes: [[[0.1, 0.68], [0.08, 0.5]]] },
  "′": { advance: 0.18, strokes: [[[0.12, 0.68], [0.07, 0.5]]] },
  "″": { advance: 0.28, strokes: [[[0.12, 0.68], [0.07, 0.5]], [[0.22, 0.68], [0.17, 0.5]]] },
  "\"": { advance: 0.28, strokes: [[[0.1, 0.68], [0.08, 0.5]], [[0.2, 0.68], [0.18, 0.5]]] },
  "„": { advance: 0.32, strokes: [[[0.1, 0.04], [0.06, -0.12]], [[0.22, 0.04], [0.18, -0.12]]] },
  "“": { advance: 0.32, strokes: [[[0.1, 0.52], [0.13, 0.68]], [[0.21, 0.52], [0.24, 0.68]]] },
  "”": { advance: 0.32, strokes: [[[0.13, 0.68], [0.1, 0.52]], [[0.24, 0.68], [0.21, 0.52]]] },
  "‚": { advance: 0.2, strokes: [[[0.1, 0.04], [0.06, -0.12]]] },
  "‘": { advance: 0.2, strokes: [[[0.1, 0.52], [0.13, 0.68]]] },
  "’": { advance: 0.2, strokes: [[[0.13, 0.68], [0.1, 0.52]]] },
  "«": { advance: 0.42, strokes: [[[0.2, 0.4], [0.06, AXIS], [0.2, 0.1]], [[0.36, 0.4], [0.22, AXIS], [0.36, 0.1]]] },
  "»": { advance: 0.42, strokes: [[[0.06, 0.4], [0.2, AXIS], [0.06, 0.1]], [[0.22, 0.4], [0.36, AXIS], [0.22, 0.1]]] },
  "…": { advance: 0.62, strokes: [dot(0.1, 0.02), dot(0.3, 0.02), dot(0.5, 0.02)] },
  "∧": { advance: 0.5, strokes: [[[0.06, 0.04], [0.25, 0.48], [0.44, 0.04]]] },
  "∨": { advance: 0.5, strokes: [[[0.06, 0.48], [0.25, 0.04], [0.44, 0.48]]] },
  "¬": { advance: 0.5, strokes: [[[0.06, 0.32], [0.42, 0.32], [0.42, 0.14]]] },
  "✓": { advance: 0.6, strokes: [[[0.06, 0.3], [0.22, 0.08], [0.56, 0.62]]] },
  "✗": { advance: 0.52, strokes: [[[0.08, 0.06], [0.44, 0.56]], [[0.08, 0.56], [0.44, 0.06]]] },
  "_": { advance: 0.5, strokes: [[[0.02, -0.12], [0.48, -0.12]]] },
  "~": { advance: 0.5, strokes: [wave(AXIS, 0.06, 0.44)] },
  "^": { advance: 0.4, strokes: [[[0.08, 0.5], [0.2, 0.66], [0.32, 0.5]]] },
};

/** One piece of a resolved character. */
export type GlyphPart =
  | { kind: "char"; ch: string; dx: number; dy: number; scale: number }
  | {
      kind: "strokes";
      strokes: EmStroke[];
      dx: number;
      dy: number;
      scale: number;
      /** Centre the strokes (x = 0) on the character placed just before. */
      overPrevious?: boolean;
    };

export interface GlyphRecipe {
  method: "hand" | "compose" | "symbol" | "fallback";
  /** Parts are placed one after another (dx adds to the running pen position, in em). */
  parts: GlyphPart[];
  /** Advance in em for stroke-only recipes; char parts add their own advance. */
  extraAdvance: number;
  /** Draw the accent of this character over the (single) base part. */
  accent?: string;
  /** Smallest advance in em (for parts that are drawn around a small letter). */
  minAdvance?: number;
}

const COMBINING: Record<string, (width: number, upper: boolean) => EmStroke[]> = {
  "̈": (w, upper) => {
    const y = upper ? 0.76 : 0.5;
    return [dot(w * 0.32, y), dot(w * 0.68, y)];
  },
  "́": (w, upper) => {
    const y = upper ? 0.74 : 0.48;
    return [[[w * 0.42, y], [w * 0.62, y + 0.13]]];
  },
  "̀": (w, upper) => {
    const y = upper ? 0.74 : 0.48;
    return [[[w * 0.38, y + 0.13], [w * 0.58, y]]];
  },
  "̂": (w, upper) => {
    const y = upper ? 0.74 : 0.48;
    return [[[w * 0.3, y], [w * 0.5, y + 0.12], [w * 0.7, y]]];
  },
  "̃": (w, upper) => [wave(upper ? 0.8 : 0.54, w * 0.25, w * 0.75)],
  "̊": (w, upper) => [circle(w * 0.5, upper ? 0.82 : 0.56, 0.06, 10)],
  "̧": w => [[[w * 0.5, 0], [w * 0.56, -0.08], [w * 0.44, -0.16]]],
  "̌": (w, upper) => {
    const y = upper ? 0.74 : 0.48;
    return [[[w * 0.3, y + 0.12], [w * 0.5, y], [w * 0.7, y + 0.12]]];
  },
};

const SUPERSCRIPTS: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "-", "ⁿ": "n",
};
const SUBSCRIPTS: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "₊": "+", "₋": "-",
};
const VULGAR: Record<string, [string, string]> = {
  "½": ["1", "2"], "⅓": ["1", "3"], "⅔": ["2", "3"], "¼": ["1", "4"], "¾": ["3", "4"],
  "⅕": ["1", "5"], "⅛": ["1", "8"],
};
/** Simple substitutions written with characters the handwriting has. */
const SEQUENCES: Record<string, string> = {
  "ß": "ss",
  "ẞ": "SS",
  "…": "...",
  "„": ",,",
  "“": "\"",
  "”": "\"",
  "‚": ",",
  "‘": "'",
  "’": "'",
  "´": "'",
  "`": "'",
  "−": "-",
  "–": "-",
  "—": "-",
  "×": "x",
  "€": "€",
};

/**
 * Builds the recipe for one character. `has` tells whether the handwriting
 * (or the built-in font) contains a character.
 */
export function resolveGlyph(ch: string, has: (character: string) => boolean): GlyphRecipe {
  if (has(ch)) return { method: "hand", parts: [{ kind: "char", ch, dx: 0, dy: 0, scale: 1 }], extraAdvance: 0 };
  const hasAll = (text: string) => Array.from(text).every(has);
  const superscript = SUPERSCRIPTS[ch];
  if (superscript && has(superscript))
    return { method: "compose", parts: [{ kind: "char", ch: superscript, dx: 0, dy: 0.38, scale: 0.6 }], extraAdvance: 0.03 };
  const subscript = SUBSCRIPTS[ch];
  if (subscript && has(subscript))
    return { method: "compose", parts: [{ kind: "char", ch: subscript, dx: 0, dy: -0.14, scale: 0.6 }], extraAdvance: 0.03 };
  const vulgar = VULGAR[ch];
  if (vulgar && hasAll(vulgar.join("")))
    return {
      method: "compose",
      parts: [
        { kind: "char", ch: vulgar[0], dx: 0, dy: 0.3, scale: 0.55 },
        { kind: "strokes", strokes: [[[0.02, -0.04], [0.26, 0.66]]], dx: 0.02, dy: 0, scale: 1 },
        { kind: "char", ch: vulgar[1], dx: 0.28, dy: -0.04, scale: 0.55 },
      ],
      extraAdvance: 0.04,
    };
  // Letters with accents: base letter + drawn mark.
  const decomposed = ch.normalize("NFD");
  if (decomposed.length === 2 && COMBINING[decomposed[1]] && has(decomposed[0])) {
    const base = decomposed[0];
    return {
      method: "compose",
      parts: [{ kind: "char", ch: base, dx: 0, dy: 0, scale: 1 }],
      extraAdvance: 0,
      accent: ch,
    };
  }
  // Marks built around letters of the handwriting.
  const ringed = ch === "©" ? "C" : ch === "®" ? "R" : "";
  if (ringed && has(ringed))
    return {
      method: "compose",
      parts: [
        { kind: "strokes", strokes: [circle(0.36, 0.3, 0.33, 20)], dx: 0, dy: 0, scale: 1 },
        { kind: "char", ch: ringed, dx: 0.2, dy: 0.12, scale: 0.5 },
      ],
      extraAdvance: 0,
      minAdvance: 0.76,
    };
  if (ch === "™" && has("T") && has("M"))
    return {
      method: "compose",
      parts: [
        { kind: "char", ch: "T", dx: 0.02, dy: 0.36, scale: 0.42 },
        { kind: "char", ch: "M", dx: 0.01, dy: 0.36, scale: 0.42 },
      ],
      extraAdvance: 0.04,
    };
  if (ch === "$" && has("S"))
    return {
      method: "compose",
      parts: [
        { kind: "char", ch: "S", dx: 0, dy: 0, scale: 1 },
        { kind: "strokes", strokes: [[[0, -0.12], [0, 0.76]]], dx: 0, dy: 0, scale: 1, overPrevious: true },
      ],
      extraAdvance: 0,
    };
  if (ch === "‰" && has("%") && has("o"))
    return {
      method: "compose",
      parts: [
        { kind: "char", ch: "%", dx: 0, dy: 0, scale: 1 },
        { kind: "char", ch: "o", dx: -0.06, dy: 0, scale: 0.55 },
      ],
      extraAdvance: 0,
    };
  const sequence = SEQUENCES[ch];
  const symbol = PEN_SYMBOLS[ch];
  if (symbol) return { method: "symbol", parts: [{ kind: "strokes", strokes: symbol.strokes, dx: 0, dy: 0, scale: 1 }], extraAdvance: symbol.advance };
  if (sequence && sequence !== ch && hasAll(sequence))
    return {
      method: "compose",
      parts: Array.from(sequence).map(part => ({ kind: "char" as const, ch: part, dx: 0, dy: 0, scale: 1 })),
      extraAdvance: 0,
    };
  return { method: "fallback", parts: [{ kind: "char", ch, dx: 0, dy: 0, scale: 1 }], extraAdvance: 0 };
}

/** Accent strokes for a composed letter, given the base letter's advance in em. */
export function accentStrokes(ch: string, baseAdvanceEm: number): EmStroke[] {
  const decomposed = ch.normalize("NFD");
  const builder = COMBINING[decomposed[1] ?? ""];
  if (!builder) return [];
  const upper = decomposed[0] !== decomposed[0].toLowerCase() || /[bdfhklt]/.test(decomposed[0]);
  return builder(baseAdvanceEm, upper);
}

/** How a missing character will look; used by the missing-character dialog. */
export function replacementKind(ch: string, has: (character: string) => boolean): "compose" | "symbol" | "fallback" {
  const method = resolveGlyph(ch, has).method;
  return method === "hand" ? "compose" : method;
}
