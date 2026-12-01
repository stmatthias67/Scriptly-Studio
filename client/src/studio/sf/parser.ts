/**
 * Parser for the Scriptly Format (SF) 1.0.
 *
 * Markup only starts with the exact sequence "[[SF:" (opening tag) or "[[/SF:"
 * (closing tag), so ordinary characters such as *, _, #, [ or | can never
 * trigger formatting. Everything that is not a valid tag stays text.
 *
 * Parsing happens in three steps:
 * 1. tokenize: text, opening tags (with attributes) and closing tags,
 * 2. buildTree: a generic element tree that repairs nesting errors,
 * 3. convert: typed blocks and inlines (ast.ts) with validated attributes.
 * Every problem is reported as a diagnostic with line and column; nothing of
 * the source text is thrown away silently.
 */
import type {
  Align,
  Block,
  CoordItem,
  Inline,
  ListItem,
  NumberLinePoint,
  SfDiagnostic,
  SfDocument,
  StyleKind,
} from "./ast";
import { compileFunction } from "./expr";
import { SF_SYMBOLS } from "./symbols";
import { convertMathSpans, mathToInlines } from "./latex";
import { normalizeAiText } from "./normalize";

const MAX_DEPTH = 40;
const MAX_TAG_LENGTH = 600;

interface Position {
  offset: number;
}

type Token =
  | ({ k: "text"; v: string; raw?: boolean } & Position)
  | ({
      k: "open";
      name: string;
      attrs: Record<string, string>;
      selfClosing: boolean;
      raw: string;
    } & Position)
  | ({ k: "close"; name: string; raw: string } & Position);

interface ElementNode {
  k: "el";
  name: string;
  attrs: Record<string, string>;
  children: TreeNode[];
  offset: number;
  raw: string;
  closed: boolean;
}
type TreeNode = ElementNode | ({ k: "text"; v: string; raw?: boolean } & Position);

/** Canonical tag names and the aliases AI systems tend to use. */
const ALIASES: Record<string, string> = {
  B: "BOLD",
  STRONG: "BOLD",
  FETT: "BOLD",
  I: "ITALIC",
  EM: "ITALIC",
  KURSIV: "ITALIC",
  U: "UNDERLINE",
  UNDERLINED: "UNDERLINE",
  S: "STRIKE",
  STRIKETHROUGH: "STRIKE",
  HIGHLIGHT: "MARK",
  FARBE: "COLOR",
  COLOUR: "COLOR",
  FRACTION: "FRAC",
  BRUCH: "FRAC",
  NUMERATOR: "NUM",
  DENOMINATOR: "DEN",
  WURZEL: "SQRT",
  POWER: "POW",
  EXP: "SUP",
  SUPERSCRIPT: "SUP",
  SUBSCRIPT: "SUB",
  INDEX: "SUB",
  INTEGRAL: "INT",
  PRODUCT: "PROD",
  VECTOR: "VEC",
  SYMBOL: "SYM",
  NEWLINE: "BR",
  LINEBREAK: "BR",
  HEADING: "H",
  H4: "H3",
  H5: "H3",
  H6: "H3",
  HEADLINE: "H1",
  SUBTITLE: "H2",
  EXPONENT: "SUP",
  HOCH: "SUP",
  TIEF: "SUB",
  NUMBERED: "NUMLIST",
  NUMBEREDLIST: "NUMLIST",
  BULLETLIST: "LIST",
  BULLET: "ITEM",
  PARA: "P",
  FORMULAS: "EQ",
  KOORDINATEN: "COORD",
  PUNKT: "POINT",
  GRAPH_FUNCTION: "PLOT",
  STRAIGHT: "LINE",
  GERADE: "LINE",
  CHECK: "CHECKBOX",
  TITLE: "H1",
  PARAGRAPH: "P",
  OL: "NUMLIST",
  ENUM: "NUMLIST",
  ORDEREDLIST: "NUMLIST",
  UL: "LIST",
  BULLETS: "LIST",
  LI: "ITEM",
  AUFGABE: "TASK",
  EXERCISE: "TASK",
  FRAME: "BOX",
  KASTEN: "BOX",
  EQUATION: "EQ",
  FORMULA: "EQ",
  FORMEL: "EQ",
  TR: "ROW",
  TD: "CELL",
  TH: "CELL",
  NUMBER_LINE: "NUMBERLINE",
  ZAHLENSTRAHL: "NUMBERLINE",
  COORDINATE_SYSTEM: "COORD",
  COORDINATE_AXIS: "COORD",
  COORDINATES: "COORD",
  AXES: "COORD",
  GRAPH: "COORD",
  KOORDINATENSYSTEM: "COORD",
  FUNCTION: "PLOT",
  STRECKE: "SEGMENT",
  HR: "RULE",
  PAGE_BREAK: "PAGEBREAK",
  NEWPAGE: "PAGEBREAK",
  RAW: "LIT",
  LITERAL: "LIT",
  BLANK: "GAP",
  LUECKE: "GAP",
};

const VOID = new Set([
  "LINE",
  "BR",
  "PAGEBREAK",
  "SPACE",
  "CHECKBOX",
  "GAP",
  "SYM",
  "POINT",
  "PLOT",
  "SEGMENT",
  "RULE",
  "NUMBERLINE",
  "VERSION",
]);

/** Elements whose content may be omitted; left unclosed they are treated as empty. */
const COORD_ITEMS = new Set(["PLOT", "POINT", "SEGMENT", "LINE"]);
const OPTIONAL_CONTENT = new Set(["COORD", "FRAC", "POW", "SUM", "PROD", "INT", "ROOT"]);

const STYLE_TAGS: Record<string, StyleKind> = {
  BOLD: "bold",
  ITALIC: "italic",
  UNDERLINE: "underline",
  STRIKE: "strike",
  MARK: "mark",
  COLOR: "color",
  SMALL: "small",
  LARGE: "large",
};

const INLINE_TAGS = new Set([
  ...Object.keys(STYLE_TAGS),
  "FRAC",
  "NUM",
  "DEN",
  "SQRT",
  "ROOT",
  "SUP",
  "SUB",
  "POW",
  "SUM",
  "PROD",
  "INT",
  "FROM",
  "TO",
  "OVERLINE",
  "VEC",
  "SYM",
  "BR",
  "CHECKBOX",
  "GAP",
  "MATH",
  "LIT",
]);

const BLOCK_TAGS = new Set([
  "H",
  "H1",
  "H2",
  "H3",
  "P",
  "ALIGN",
  "LEFT",
  "CENTER",
  "RIGHT",
  "LIST",
  "NUMLIST",
  "ITEM",
  "TASK",
  "BOX",
  "EQ",
  "TABLE",
  "ROW",
  "CELL",
  "NUMBERLINE",
  "COORD",
  "PLOT",
  "POINT",
  "SEGMENT",
  "LINE",
  "SPACE",
  "RULE",
  "PAGEBREAK",
  "DOC",
  "VERSION",
]);

export const KNOWN_TAGS = new Set([...INLINE_TAGS, ...BLOCK_TAGS]);

const NAMED_COLORS: Record<string, string> = {
  schwarz: "#1f2421",
  black: "#1f2421",
  rot: "#c0392b",
  red: "#c0392b",
  blau: "#1f5fae",
  blue: "#1f5fae",
  gruen: "#2e7d4f",
  grün: "#2e7d4f",
  green: "#2e7d4f",
  orange: "#d9772b",
  lila: "#7b4ea8",
  violett: "#7b4ea8",
  purple: "#7b4ea8",
  grau: "#6b706d",
  grey: "#6b706d",
  gray: "#6b706d",
  braun: "#7a5233",
  brown: "#7a5233",
  pink: "#c2457f",
  tuerkis: "#1d8a8a",
  türkis: "#1d8a8a",
  teal: "#1d8a8a",
  gelb: "#c9a400",
  yellow: "#c9a400",
};

export function normalizeColor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed))
    return `#${trimmed
      .slice(1)
      .split("")
      .map(part => part + part)
      .join("")}`;
  return NAMED_COLORS[trimmed];
}

class Diagnostics {
  readonly list: SfDiagnostic[] = [];
  private lineStarts: number[];
  constructor(source: string) {
    this.lineStarts = [0];
    for (let index = 0; index < source.length; index += 1)
      if (source[index] === "\n") this.lineStarts.push(index + 1);
  }
  add(severity: SfDiagnostic["severity"], message: string, offset: number) {
    if (this.list.length >= 200) return;
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.lineStarts[middle] <= offset) low = middle;
      else high = middle - 1;
    }
    this.list.push({
      severity,
      message,
      line: low + 1,
      column: offset - this.lineStarts[low] + 1,
    });
  }
}

function canonical(name: string): string {
  const upper = name.toUpperCase();
  return ALIASES[upper] ?? upper;
}

/** Reads `key=value`, `key="value"` and `key='value'` pairs. */
function parseAttributes(
  source: string
): { attrs: Record<string, string>; ok: boolean } {
  const attrs: Record<string, string> = {};
  let index = 0;
  let ok = true;
  while (index < source.length) {
    while (index < source.length && /\s/.test(source[index])) index += 1;
    if (index >= source.length) break;
    const key = /^[A-Za-z_][\w-]*/.exec(source.slice(index));
    if (!key) {
      ok = false;
      break;
    }
    index += key[0].length;
    const name = key[0].toLowerCase();
    while (index < source.length && /\s/.test(source[index])) index += 1;
    if (source[index] !== "=") {
      attrs[name] = "yes";
      continue;
    }
    index += 1;
    while (index < source.length && /\s/.test(source[index])) index += 1;
    const quote = source[index];
    if (quote === '"' || quote === "'" || quote === "“" || quote === "„") {
      const closing = quote === "„" || quote === "“" ? /["“”]/ : quote;
      index += 1;
      let value = "";
      while (index < source.length) {
        const character = source[index];
        if (character === "\\" && index + 1 < source.length) {
          value += source[index + 1];
          index += 2;
          continue;
        }
        if (
          typeof closing === "string"
            ? character === closing
            : closing.test(character)
        )
          break;
        value += character;
        index += 1;
      }
      if (index >= source.length) ok = false;
      index += 1;
      attrs[name] = value;
    } else {
      const value = /^[^\s]+/.exec(source.slice(index));
      attrs[name] = value ? value[0] : "";
      index += value ? value[0].length : 0;
    }
  }
  return { attrs, ok };
}

/** Finds the "]]" ending a tag, skipping over quoted attribute values. */
function tagEnd(source: string, from: number): number {
  let quote: string | null = null;
  const limit = Math.min(source.length, from + MAX_TAG_LENGTH);
  for (let index = from; index < limit; index += 1) {
    const character = source[index];
    if (quote) {
      if (character === "\\") index += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (character === "\n" && !quote) return -1;
    else if (character === "]" && source[index + 1] === "]") return index;
  }
  return -1;
}

function tokenize(source: string, diagnostics: Diagnostics): Token[] {
  const tokens: Token[] = [];
  let text = "";
  let textStart = 0;
  const flushText = () => {
    if (text) tokens.push({ k: "text", v: text, offset: textStart });
    text = "";
  };
  let index = 0;
  while (index < source.length) {
    if (source.startsWith("\\[[", index) || source.startsWith("\\]]", index)) {
      if (!text) textStart = index;
      text += source.slice(index + 1, index + 3);
      index += 3;
      continue;
    }
    const isOpen = source.startsWith("[[SF:", index);
    const isClose = source.startsWith("[[/SF:", index);
    if (!isOpen && !isClose) {
      if (!text) textStart = index;
      text += source[index];
      index += 1;
      continue;
    }
    const bodyStart = index + (isOpen ? 5 : 6);
    const end = tagEnd(source, bodyStart);
    const nameMatch = /^([A-Za-z][A-Za-z0-9_]*)/.exec(source.slice(bodyStart));
    if (end < 0 || !nameMatch) {
      diagnostics.add(
        "error",
        end < 0
          ? "Markierung ohne abschließendes „]]“ – sie wird als normaler Text gezeigt."
          : "Markierung ohne gültigen Namen – sie wird als normaler Text gezeigt.",
        index
      );
      if (!text) textStart = index;
      text += source.slice(index, index + 2);
      index += 2;
      continue;
    }
    const raw = source.slice(index, end + 2);
    const name = canonical(nameMatch[1]);
    let body = source.slice(bodyStart + nameMatch[1].length, end);
    if (isClose) {
      if (body.trim())
        diagnostics.add(
          "warning",
          `Schließende Markierung [[/SF:${nameMatch[1]}]] enthält zusätzliche Angaben, die ignoriert werden.`,
          index
        );
      flushText();
      tokens.push({ k: "close", name, raw, offset: index });
      index = end + 2;
      continue;
    }
    // LIT keeps everything up to its closing tag as plain text.
    if (name === "LIT") {
      flushText();
      const closeTag = source.indexOf("[[/SF:LIT]]", end + 2);
      const stop = closeTag < 0 ? source.length : closeTag;
      if (closeTag < 0)
        diagnostics.add(
          "warning",
          "[[SF:LIT]] wurde nicht mit [[/SF:LIT]] geschlossen; der Rest gilt als Text.",
          index
        );
      tokens.push({
        k: "text",
        v: source.slice(end + 2, stop),
        offset: end + 2,
        raw: true,
      });
      index = closeTag < 0 ? source.length : closeTag + "[[/SF:LIT]]".length;
      continue;
    }
    let selfClosing = false;
    if (/\/\s*$/.test(body)) {
      selfClosing = true;
      body = body.replace(/\/\s*$/, "");
    }
    // Shorthand value: [[SF:FRAC:3/4]] or [[SF:ROOT:25]]
    let shorthand: string | undefined;
    if (body.startsWith(":")) {
      const valueEnd = body.search(/\s/);
      shorthand = valueEnd < 0 ? body.slice(1) : body.slice(1, valueEnd);
      body = valueEnd < 0 ? "" : body.slice(valueEnd);
    }
    const { attrs, ok } = parseAttributes(body);
    if (!ok)
      diagnostics.add(
        "warning",
        `Die Angaben in ${raw.slice(0, 60)} sind unvollständig; fehlerhafte Teile werden ignoriert.`,
        index
      );
    if (shorthand !== undefined) attrs.value = shorthand;
    flushText();
    tokens.push({ k: "open", name, attrs, selfClosing, raw, offset: index });
    index = end + 2;
  }
  flushText();
  return tokens;
}

function buildTree(tokens: Token[], diagnostics: Diagnostics): ElementNode {
  const root: ElementNode = {
    k: "el",
    name: "#root",
    attrs: {},
    children: [],
    offset: 0,
    raw: "",
    closed: true,
  };
  const stack: ElementNode[] = [root];
  const top = () => stack[stack.length - 1];

  /** Ends an element that was never closed. */
  const autoClose = (element: ElementNode, reason: "end" | "parent") => {
    stack.pop();
    if (OPTIONAL_CONTENT.has(element.name)) {
      // Treat it as empty: its supposed content belongs to the parent. A
      // coordinate system keeps its points, graphs and lines, though.
      const parent = top();
      const keep = element.name === "COORD" ? COORD_ITEMS : new Set<string>();
      const leaving = element.children.filter(child => !(child.k === "el" && keep.has(child.name)));
      element.children = element.children.filter(child => child.k === "el" && keep.has(child.name));
      parent.children.push(...leaving);
      // Neighbouring text pieces become one again, so line breaks stay intact.
      parent.children = parent.children.reduce<TreeNode[]>((out, child) => {
        const last = out[out.length - 1];
        if (child.k === "text" && last?.k === "text" && !child.raw && !last.raw)
          out[out.length - 1] = { ...last, v: last.v + child.v };
        else out.push(child);
        return out;
      }, []);
      if (element.name === "COORD") {
        // The line breaks after the drawing's own tags are not empty lines.
        const at = parent.children.indexOf(element);
        const next = parent.children[at + 1];
        if (next?.k === "text")
          parent.children[at + 1] = { ...next, v: next.v.replace(/^[^\S\n]*\n(?:[^\S\n]*\n)*/, "\n") };
      }
      return;
    }
    diagnostics.add(
      "warning",
      reason === "end"
        ? `[[SF:${element.name}]] wurde nicht geschlossen und gilt bis zum Ende.`
        : `[[SF:${element.name}]] wurde nicht geschlossen und endet automatisch.`,
      element.offset
    );
  };

  for (const token of tokens) {
    if (token.k === "text") {
      top().children.push({ k: "text", v: token.v, offset: token.offset, raw: token.raw });
      continue;
    }
    if (token.k === "open") {
      if (!KNOWN_TAGS.has(token.name)) {
        diagnostics.add(
          "warning",
          `Unbekannte Markierung [[SF:${token.name}]] – ihr Inhalt wird als normaler Text übernommen.`,
          token.offset
        );
      }
      const element: ElementNode = {
        k: "el",
        name: token.name,
        attrs: token.attrs,
        children: [],
        offset: token.offset,
        raw: token.raw,
        closed: token.selfClosing || VOID.has(token.name),
      };
      if (!element.closed && stack.length > MAX_DEPTH) {
        diagnostics.add(
          "error",
          "Zu tief verschachtelt – diese Markierung wird als Text gezeigt.",
          token.offset
        );
        top().children.push({ k: "text", v: token.raw, offset: token.offset });
        continue;
      }
      top().children.push(element);
      if (!element.closed) stack.push(element);
      continue;
    }
    // closing tag
    if (VOID.has(token.name)) continue; // [[/SF:BR]] etc. are harmless
    const depth = stack.findIndex(
      (element, index) => index > 0 && element.name === token.name
    );
    if (depth < 0) {
      diagnostics.add(
        "warning",
        `[[/SF:${token.name}]] schließt nichts, was geöffnet wurde, und wird ignoriert.`,
        token.offset
      );
      continue;
    }
    let lastIndex = -1;
    for (let index = stack.length - 1; index > 0; index -= 1)
      if (stack[index].name === token.name) {
        lastIndex = index;
        break;
      }
    while (stack.length - 1 > lastIndex) autoClose(top(), "parent");
    top().closed = true;
    stack.pop();
  }
  while (stack.length > 1) autoClose(top(), "end");
  return root;
}

/* ------------------------------------------------------------------ */
/* Conversion to typed nodes                                          */
/* ------------------------------------------------------------------ */

function number(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined) return fallback;
  const parsed = Number(value.trim().replace(",", ".").replace(/[−–]/, "-"));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

/** A number written by people or AIs: unicode minus, decimal comma. */
function numeric(value: string): number {
  return Number(value.trim().replace(/[−–—]/g, "-").replace(",", "."));
}

const NUMBER = String.raw`[−–—-]?\d+(?:[.,]\d+)?`;

function range(
  value: string | undefined,
  fallback: [number, number]
): [number, number] | null {
  if (!value) return fallback;
  const inner = value.trim().replace(/^[[(]\s*|\s*[\])]$/g, "");
  const separated =
    new RegExp(`^(${NUMBER})\\s*(?:\\.\\.\\.?|…|;|:|\\bbis\\b|\\bto\\b|\\|)\\s*(${NUMBER})$`, "i").exec(inner) ??
    // "a, b" only when commas are not decimal commas ("-5, 5" or "-5,5" with integers)
    new RegExp(`^([−–—-]?\\d+(?:\\.\\d+)?)\\s*,\\s*([−–—-]?\\d+(?:\\.\\d+)?)$`).exec(inner) ??
    new RegExp(`^(${NUMBER})\\s+(${NUMBER})$`).exec(inner);
  if (!separated) return null;
  const a = numeric(separated[1]);
  const b = numeric(separated[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  return [
    Math.max(-1000, Math.min(a, b)),
    Math.min(1000, Math.max(a, b)),
  ];
}

/** A point "x,y", "(x|y)", "x;y" or "x y"; decimal commas when separated by | or ;. */
function pair(value: string | undefined): [number, number] | null {
  if (!value) return null;
  const inner = value.trim().replace(/^[A-Za-z]?\s*[[(]\s*|\s*[\])]$/g, "");
  const match =
    new RegExp(`^(${NUMBER})\\s*[|;]\\s*(${NUMBER})$`).exec(inner) ??
    new RegExp(`^([−–—-]?\\d+(?:\\.\\d+)?)\\s*,\\s*([−–—-]?\\d+(?:\\.\\d+)?)$`).exec(inner) ??
    new RegExp(`^(${NUMBER})\\s+(${NUMBER})$`).exec(inner);
  if (!match) return null;
  const point: [number, number] = [numeric(match[1]), numeric(match[2])];
  return point.every(Number.isFinite) ? point : null;
}

function alignOf(value: string | undefined): Align | undefined {
  const key = value?.trim().toLowerCase();
  if (!key) return undefined;
  if (["left", "links", "l"].includes(key)) return "left";
  if (["center", "centre", "mitte", "zentriert", "c", "middle"].includes(key))
    return "center";
  if (["right", "rechts", "r"].includes(key)) return "right";
  return undefined;
}

function yes(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ["yes", "ja", "true", "1", "on", "x"].includes(value.trim().toLowerCase());
}

class Converter {
  /** Inside [[SF:EQ]] or [[SF:MATH]]: ^, _ and LaTeX commands are math. */
  private mathDepth = 0;
  constructor(private diagnostics: Diagnostics) {}

  private inMath<T>(work: () => T): T {
    this.mathDepth += 1;
    try {
      return work();
    } finally {
      this.mathDepth -= 1;
    }
  }

  private warn(message: string, offset: number) {
    this.diagnostics.add("warning", message, offset);
  }

  private textOf(nodes: TreeNode[]): string {
    return nodes
      .map(node => (node.k === "text" ? node.v : this.textOf(node.children)))
      .join("");
  }

  private plain(value: string): Inline[] {
    return value ? this.textInline(value) : [];
  }

  /** Text with newlines as line breaks; math in math contexts and $…$ spans. */
  private textInline(value: string, raw = false): Inline[] {
    if (!raw) {
      const math = this.mathDepth > 0 ? mathToInlines(value) : convertMathSpans(value);
      if (math) return this.splitBreaks(math);
    }
    return this.splitBreaks([{ t: "text", v: value }]);
  }

  private splitBreaks(nodes: Inline[]): Inline[] {
    const out: Inline[] = [];
    for (const node of nodes) {
      if (node.t !== "text") {
        out.push(node);
        continue;
      }
      out.push(...this.breakText(node.v));
    }
    return out;
  }

  private breakText(value: string): Inline[] {
    const out: Inline[] = [];
    value.split("\n").forEach((part, index) => {
      if (index > 0) out.push({ t: "br" });
      const cleaned = part.replace(/\r/g, "");
      if (cleaned) out.push({ t: "text", v: cleaned });
    });
    return out;
  }

  /** Children of an inline container (style, fraction parts, table cells). */
  inlines(nodes: TreeNode[]): Inline[] {
    const out: Inline[] = [];
    for (const node of nodes) {
      if (node.k === "text") out.push(...this.textInline(node.v, node.raw));
      else out.push(...this.inlineElement(node));
    }
    return out;
  }

  private slot(element: ElementNode, names: string[]): ElementNode | undefined {
    return element.children.find(
      (child): child is ElementNode =>
        child.k === "el" && names.includes(child.name)
    );
  }

  private inlineElement(element: ElementNode): Inline[] {
    const { name, attrs } = element;
    if (name in STYLE_TAGS) {
      const kind = STYLE_TAGS[name];
      const node: Inline = { t: "style", s: kind, c: this.inlines(element.children) };
      if (kind === "color") {
        const color = normalizeColor(attrs.value ?? attrs.color ?? attrs.c);
        if (!color) {
          this.warn(
            `Unbekannte Farbe „${attrs.value ?? attrs.color ?? ""}“ – der Text bleibt in der Dokumentfarbe.`,
            element.offset
          );
          return node.c;
        }
        node.color = color;
      }
      return [node];
    }
    switch (name) {
      case "MATH":
        return this.inMath(() => this.inlines(element.children));
      case "BR":
        return [{ t: "br" }];
      case "CHECKBOX":
        return [{ t: "check", checked: yes(attrs.checked ?? attrs.value, false) }];
      case "GAP":
        return [
          { t: "gap", width: number(attrs.width ?? attrs.value, 4, 1, 30) },
        ];
      case "SYM": {
        const key = (attrs.value ?? attrs.name ?? this.textOf(element.children))
          .trim()
          .toLowerCase();
        const symbol = SF_SYMBOLS[key];
        if (!symbol) {
          this.warn(`Unbekanntes Symbol „${key}“ – es wird als Text gezeigt.`, element.offset);
          return key ? [{ t: "text", v: key }] : [];
        }
        return [{ t: "text", v: symbol }];
      }
      case "FRAC": {
        const numerator = this.slot(element, ["NUM"]);
        const denominator = this.slot(element, ["DEN"]);
        if (numerator || denominator) {
          return [
            {
              t: "frac",
              num: numerator ? this.inlines(numerator.children) : [],
              den: denominator ? this.inlines(denominator.children) : [],
            },
          ];
        }
        let num = attrs.num ?? attrs.top ?? attrs.z;
        let den = attrs.den ?? attrs.bottom ?? attrs.n;
        const shorthand = attrs.value ?? (num === undefined ? this.textOf(element.children) : "");
        if (num === undefined && shorthand) {
          const slash = shorthand.indexOf("/");
          if (slash > 0) {
            num = shorthand.slice(0, slash).trim();
            den = shorthand.slice(slash + 1).trim();
          }
        }
        if (num === undefined || den === undefined) {
          this.warn(
            "Bruch ohne Zähler oder Nenner – verwende [[SF:FRAC num=\"…\" den=\"…\"/]].",
            element.offset
          );
          return this.inlines(element.children);
        }
        return [{ t: "frac", num: this.plain(num), den: this.plain(den) }];
      }
      case "NUM":
      case "DEN":
      case "FROM":
      case "TO":
        this.warn(
          `[[SF:${name}]] gehört in einen Bruch oder eine Summe.`,
          element.offset
        );
        return this.inlines(element.children);
      case "SQRT":
      case "ROOT": {
        const index = attrs.n ?? attrs.index ?? attrs.degree;
        const content = element.children.length
          ? this.inlines(element.children)
          : this.plain(attrs.value ?? "");
        if (!content.length)
          this.warn("Wurzel ohne Inhalt.", element.offset);
        return [
          {
            t: "root",
            n: index && index !== "2" ? this.plain(index) : undefined,
            c: content,
          },
        ];
      }
      case "SUP":
      case "SUB": {
        const content = element.children.length
          ? this.inlines(element.children)
          : this.plain(attrs.value ?? "");
        return [{ t: name === "SUP" ? "sup" : "sub", c: content }];
      }
      case "POW": {
        let base = attrs.base;
        let exponent = attrs.exp ?? attrs.exponent;
        if (attrs.value && (base === undefined || exponent === undefined)) {
          const [b, e] = attrs.value.split(/[|^]/);
          base = base ?? b;
          exponent = exponent ?? e;
        }
        if (exponent === undefined) {
          this.warn(
            "Potenz ohne Exponent – verwende [[SF:SUP]]…[[/SF:SUP]] direkt nach der Basis.",
            element.offset
          );
          return this.inlines(element.children);
        }
        return [
          ...this.plain(base ?? ""),
          ...this.inlines(element.children),
          { t: "sup", c: this.plain(exponent) },
        ];
      }
      case "SUM":
      case "PROD":
      case "INT": {
        const from = this.slot(element, ["FROM"]);
        const to = this.slot(element, ["TO"]);
        const rest = element.children.filter(
          child => !(child.k === "el" && (child.name === "FROM" || child.name === "TO"))
        );
        return [
          {
            t: "bigop",
            op: name === "SUM" ? "sum" : name === "PROD" ? "prod" : "int",
            from: from ? this.inlines(from.children) : this.plain(attrs.from ?? attrs.lower ?? ""),
            to: to ? this.inlines(to.children) : this.plain(attrs.to ?? attrs.upper ?? ""),
          },
          ...this.inlines(rest),
        ];
      }
      case "OVERLINE":
      case "VEC":
        return [
          {
            t: "over",
            arrow: name === "VEC",
            c: element.children.length
              ? this.inlines(element.children)
              : this.plain(attrs.value ?? ""),
          },
        ];
      default:
        if (KNOWN_TAGS.has(name))
          this.warn(
            `[[SF:${name}]] steht innerhalb einer Zeile und wird dort als Text übernommen.`,
            element.offset
          );
        return this.inlines(element.children);
    }
  }

  /** A sequence of nodes in block context: text lines become paragraphs. */
  blocks(nodes: TreeNode[], align?: Align): Block[] {
    const out: Block[] = [];
    let buffer: Inline[] = [];
    let skipNewline = false;
    const flush = () => {
      if (buffer.length && buffer[buffer.length - 1].t === "br") buffer.pop();
      const meaningful = buffer.some(
        node => !(node.t === "br" || (node.t === "text" && !node.v.trim()))
      );
      if (meaningful) out.push(align ? { t: "p", align, c: buffer } : { t: "p", c: buffer });
      buffer = [];
    };
    for (const node of nodes) {
      if (node.k === "text") {
        let value = node.v;
        if (skipNewline) {
          const match = /^[^\S\n]*\n/.exec(value);
          if (match) value = value.slice(match[0].length);
          else if (!value.trim()) value = "";
          skipNewline = false;
        }
        buffer.push(...this.textInline(value, node.raw));
        continue;
      }
      if (!BLOCK_TAGS.has(node.name) || node.name === "ROW" || node.name === "CELL") {
        if (node.name === "ROW" || node.name === "CELL")
          this.warn(`[[SF:${node.name}]] gehört in eine Tabelle.`, node.offset);
        buffer.push(...(node.name in STYLE_TAGS || INLINE_TAGS.has(node.name)
          ? this.inlineElement(node)
          : this.inlines(node.children)));
        skipNewline = false;
        continue;
      }
      flush();
      out.push(...this.blockElement(node, align));
      skipNewline = true;
    }
    flush();
    return out;
  }

  private blockElement(element: ElementNode, align?: Align): Block[] {
    const { name, attrs } = element;
    switch (name) {
      case "DOC":
      case "VERSION":
        return this.blocks(element.children, align);
      case "H":
      case "H1":
      case "H2":
      case "H3": {
        const level =
          name === "H"
            ? (Math.round(number(attrs.level ?? attrs.value, 1, 1, 3)) as 1 | 2 | 3)
            : (Number(name[1]) as 1 | 2 | 3);
        const own = alignOf(attrs.align) ?? align;
        const c = this.trimBreaks(this.inlines(element.children));
        return [own ? { t: "h", level, align: own, c } : { t: "h", level, c }];
      }
      case "P": {
        const own = alignOf(attrs.align) ?? align;
        const c = this.trimBreaks(this.inlines(element.children));
        return [own ? { t: "p", align: own, c } : { t: "p", c }];
      }
      case "ALIGN":
      case "LEFT":
      case "CENTER":
      case "RIGHT": {
        const own =
          name === "ALIGN"
            ? alignOf(attrs.value ?? attrs.align)
            : (name.toLowerCase() as Align);
        if (!own) {
          this.warn(
            "Ausrichtung muss left, center oder right sein.",
            element.offset
          );
          return this.blocks(element.children, align);
        }
        return [{ t: "align", align: own, c: this.blocks(element.children, own) }];
      }
      case "LIST":
      case "NUMLIST":
        return [this.list(element, name === "NUMLIST" || yes(attrs.ordered ?? attrs.numbered, false))];
      case "ITEM":
        this.warn("[[SF:ITEM]] gehört in eine Liste.", element.offset);
        return this.blocks(element.children, align);
      case "TASK": {
        return [
          {
            t: "task",
            number: Math.round(number(attrs.number ?? attrs.n, 0, 0, 9999)),
            label: attrs.label?.slice(0, 40),
            cont: yes(attrs.cont, false) || undefined,
            c: this.blocks(element.children, align),
          },
        ];
      }
      case "BOX":
        return [{ t: "box", c: this.blocks(element.children, align) }];
      case "EQ": {
        const own = alignOf(attrs.align) ?? "center";
        const lines: Inline[][] = [[]];
        for (const node of this.trimBreaks(this.inMath(() => this.inlines(element.children)))) {
          if (node.t === "br") lines.push([]);
          else lines[lines.length - 1].push(node);
        }
        return [
          {
            t: "eq",
            align: own,
            lines: lines.filter(line =>
              line.some(node => !(node.t === "text" && !node.v.trim()))
            ),
          },
        ];
      }
      case "TABLE":
        return [this.table(element)];
      case "ROW":
      case "CELL":
        this.warn(`[[SF:${name}]] gehört in eine Tabelle.`, element.offset);
        return this.blocks(element.children, align);
      case "NUMBERLINE":
        return this.numberLine(element);
      case "COORD":
        return this.coord(element);
      case "PLOT":
      case "POINT":
      case "SEGMENT":
      case "LINE":
        this.warn(
          `[[SF:${name}]] gehört in ein Koordinatensystem [[SF:COORD]].`,
          element.offset
        );
        return [];
      case "SPACE":
        return [
          { t: "space", lines: Math.round(number(attrs.lines ?? attrs.value, 1, 1, 60)) },
        ];
      case "RULE":
        return [{ t: "rule" }];
      case "PAGEBREAK":
        return [{ t: "pagebreak" }];
      default:
        return this.blocks(element.children, align);
    }
  }

  private trimBreaks(nodes: Inline[]): Inline[] {
    let start = 0;
    let end = nodes.length;
    while (start < end && nodes[start].t === "br") start += 1;
    while (end > start && nodes[end - 1].t === "br") end -= 1;
    return nodes.slice(start, end);
  }

  private list(element: ElementNode, ordered: boolean): Block {
    const items: ListItem[] = [];
    for (const child of element.children) {
      if (child.k === "el" && child.name === "ITEM") {
        items.push({
          c: this.blocks(child.children),
          ...(yes(child.attrs.cont, false) ? { cont: true } : {}),
        });
        continue;
      }
      if (child.k === "el" && (child.name === "LIST" || child.name === "NUMLIST")) {
        // A nested list directly in a list belongs to the previous item.
        const nested = this.list(child, child.name === "NUMLIST");
        if (items.length) items[items.length - 1].c.push(nested);
        else items.push({ c: [nested] });
        continue;
      }
      if (child.k === "el" && BLOCK_TAGS.has(child.name) && child.name !== "ITEM") {
        // Answer space, formulas or boxes between items belong to the item before.
        const blocks = this.blockElement(child);
        if (items.length) items[items.length - 1].c.push(...blocks);
        else items.push({ c: blocks });
        continue;
      }
      const text = child.k === "text" ? child.v : this.textOf(child.children);
      const lines = text.split("\n").map(line => line.trim()).filter(Boolean);
      if (!lines.length) continue;
      this.warn(
        "Listentext ohne [[SF:ITEM]] – jede Zeile wird ein eigener Punkt.",
        child.offset
      );
      for (const line of lines) {
        const cleaned = line.replace(/^(?:[-*•–]\s+|\d+[.)]\s+)/, "");
        items.push({ c: [{ t: "p", c: this.plain(cleaned) }] });
      }
    }
    return {
      t: "list",
      ordered,
      start: Math.round(number(element.attrs.start, 1, 0, 9999)),
      items,
    };
  }

  private table(element: ElementNode): Block {
    const rows: Inline[][][] = [];
    const splitText = (text: string) => {
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        const cells = line
          .replace(/^\s*\|/, "")
          .replace(/\|\s*$/, "")
          .split("|")
          .map(cell => this.plain(cell.trim()));
        if (cells.every(cell => !cell.length || /^[-:\s]+$/.test(cell.map(part => (part.t === "text" ? part.v : "x")).join(""))))
          continue; // markdown separator rows
        rows.push(cells);
      }
    };
    for (const child of element.children) {
      if (child.k === "text") {
        if (child.v.trim()) {
          this.warn(
            "Tabellentext ohne [[SF:ROW]] – Zeilen werden an „|“ in Zellen geteilt.",
            child.offset
          );
          splitText(child.v);
        }
        continue;
      }
      if (child.name !== "ROW") {
        this.warn(`[[SF:${child.name}]] ist in einer Tabelle nicht erlaubt.`, child.offset);
        continue;
      }
      const cells: Inline[][] = [];
      for (const cell of child.children) {
        if (cell.k === "el" && cell.name === "CELL") {
          cells.push(this.trimBreaks(this.inlines(cell.children)));
        } else if (cell.k === "text") {
          if (!cell.v.trim()) continue;
          cell.v
            .split("|")
            .map(part => part.trim())
            .filter(Boolean)
            .forEach(part => cells.push(this.plain(part)));
        } else {
          cells.push(this.inlineElement(cell));
        }
      }
      if (cells.length) rows.push(cells.slice(0, 20));
    }
    if (!rows.length) this.warn("Leere Tabelle.", element.offset);
    return { t: "table", header: yes(element.attrs.header, false), rows };
  }

  private numberLine(element: ElementNode): Block[] {
    const { attrs } = element;
    const fromTo = range(
      attrs.value ?? attrs.range ?? (attrs.from && attrs.to ? `${attrs.from}..${attrs.to}` : undefined),
      [0, 10]
    );
    if (!fromTo) {
      this.warn("Zahlenstrahl: Bereich wie from=-5 to=5 angeben.", element.offset);
      return [];
    }
    let step = number(attrs.step, 1, 0.01, 1000);
    if ((fromTo[1] - fromTo[0]) / step > 200) step = (fromTo[1] - fromTo[0]) / 200;
    const points: NumberLinePoint[] = [];
    for (const part of (attrs.points ?? "").split(/[,;]/)) {
      const [value, label] = part.split(":");
      if (!value?.trim()) continue;
      const x = Number(value.trim().replace(/[−–]/, "-"));
      if (!Number.isFinite(x)) {
        this.warn(`Zahlenstrahl: „${part}“ ist kein gültiger Punkt.`, element.offset);
        continue;
      }
      points.push(label?.trim() ? { x, label: label.trim().slice(0, 12) } : { x });
    }
    return [{ t: "numberline", from: fromTo[0], to: fromTo[1], step, points }];
  }

  private coord(element: ElementNode): Block[] {
    const { attrs } = element;
    const after: TreeNode[] = [];
    const both = attrs.value ? range(attrs.value, [-5, 5]) : undefined;
    const x = range(attrs.x ?? attrs.xrange, both ?? [-5, 5]);
    const y = range(attrs.y ?? attrs.yrange, both ?? [-5, 5]);
    if (!x || !y) {
      this.warn(
        "Koordinatensystem: Bereiche wie x=\"-5..5\" y=\"-3..3\" angeben. Es wird -5..5 verwendet.",
        element.offset
      );
    }
    const xr = x ?? [-5, 5];
    const yr = y ?? [-5, 5];
    const fallbackStep = (span: number) =>
      span > 40 ? Math.ceil(span / 20) : 1;
    const step: [number, number] = [
      number(attrs.stepx ?? attrs.step, fallbackStep(xr[1] - xr[0]), 0.01, 1000),
      number(attrs.stepy ?? attrs.step, fallbackStep(yr[1] - yr[0]), 0.01, 1000),
    ];
    const items: CoordItem[] = [];
    for (const child of element.children) {
      if (child.k === "text") {
        if (child.v.trim()) {
          this.warn(
            "Text im Koordinatensystem steht jetzt unter der Zeichnung; Beschriftungen gehören in label=\"…\".",
            child.offset
          );
          after.push(child);
        }
        continue;
      }
      const a = child.attrs;
      const color = normalizeColor(a.color);
      if (child.name === "PLOT") {
        const term = a.f ?? a.value ?? a.term ?? this.textOf(child.children);
        try {
          compileFunction(term);
          const from = a.from !== undefined ? number(a.from, xr[0], -1000, 1000) : undefined;
          const to = a.to !== undefined ? number(a.to, xr[1], -1000, 1000) : undefined;
          items.push({
            t: "plot",
            f: term.trim(),
            ...(a.label ? { label: a.label.slice(0, 20) } : {}),
            ...(color ? { color } : {}),
            ...(from !== undefined ? { from } : {}),
            ...(to !== undefined ? { to } : {}),
          });
        } catch (error) {
          this.warn(
            `Funktion „${term}“ kann nicht gezeichnet werden: ${(error as Error).message}.`,
            child.offset
          );
        }
      } else if (child.name === "POINT") {
        const at =
          a.x !== undefined && a.y !== undefined
            ? ([numeric(a.x), numeric(a.y)] as [number, number])
            : pair(a.value ?? a.at ?? a.pos);
        if (at && !at.every(Number.isFinite)) {
          this.warn("Punkt: x=… y=… oder at=\"x|y\" angeben.", child.offset);
          continue;
        }
        if (!at) {
          this.warn("Punkt: x=… y=… oder at=\"x,y\" angeben.", child.offset);
          continue;
        }
        items.push({
          t: "point",
          x: at[0],
          y: at[1],
          ...(a.label ? { label: a.label.slice(0, 12) } : {}),
          ...(color ? { color } : {}),
        });
      } else if (child.name === "SEGMENT" || child.name === "LINE") {
        const through = (a.through ?? a.points ?? "").split(/\s*[;/]\s*|\s+und\s+|\s+and\s+/);
        const from = pair(a.from ?? a.a ?? a.p1 ?? through[0]);
        const to = pair(a.to ?? a.b ?? a.p2 ?? through[1]);
        if (!from || !to) {
          this.warn(
            `${child.name === "LINE" ? "Gerade" : "Strecke"}: from="x|y" to="x|y" angeben.`,
            child.offset
          );
          continue;
        }
        items.push({
          t: "seg",
          a: from,
          b: to,
          ...(child.name === "LINE" ? { extend: true } : {}),
          ...(a.label ? { label: a.label.slice(0, 12) } : {}),
          ...(yes(a.arrow, false) ? { arrow: true } : {}),
          ...(color ? { color } : {}),
        });
      } else {
        this.warn(
          `[[SF:${child.name}]] ist im Koordinatensystem nicht erlaubt.`,
          child.offset
        );
      }
    }
    const height = attrs.height !== undefined ? Math.round(number(attrs.height, 10, 3, 60)) : undefined;
    if (after[0]?.k === "text") after[0] = { ...after[0], v: after[0].v.replace(/^\s*\n/, "") };
    const trailing = after.length ? this.blocks(after) : [];
    return [
      {
        t: "coord",
        x: xr,
        y: yr,
        step,
        grid: yes(attrs.grid, true),
        ...(height ? { height } : {}),
        items,
      },
      ...trailing,
    ];
  }
}

/** True if the text contains at least one SF tag. */
export function looksLikeSf(text: string): boolean {
  return /\[\[\/?SF:[A-Za-z]/.test(text);
}

/**
 * Parses SF text. Plain text without markup yields one paragraph with line
 * breaks, exactly like before SF existed.
 */
export function parseSf(source: string): SfDocument {
  const normalized = normalizeAiText(source);
  const text = normalized.text;
  const diagnostics = new Diagnostics(text);
  for (const note of normalized.notes) diagnostics.add("info", note, 0);
  const isSf = looksLikeSf(text);
  if (!isSf) {
    const c = new Converter(diagnostics).inlines([{ k: "text", v: text, offset: 0 }]);
    return {
      blocks: c.length ? [{ t: "p", c }] : [],
      diagnostics: diagnostics.list,
      isSf: false,
    };
  }
  const tree = buildTree(tokenize(text, diagnostics), diagnostics);
  let nodes = tree.children;
  let version: string | undefined;
  // With a [[SF:DOC]] wrapper only its content counts (AI chatter around it is dropped).
  const docs = nodes.filter(
    (node): node is ElementNode => node.k === "el" && node.name === "DOC"
  );
  if (docs.length) {
    const outside = nodes.filter(
      node =>
        !(node.k === "el" && node.name === "DOC") &&
        (node.k === "el" || node.v.trim())
    );
    if (outside.length)
      diagnostics.add(
        "warning",
        "Text außerhalb von [[SF:DOC]] … [[/SF:DOC]] wird nicht ins Dokument übernommen.",
        outside[0].offset
      );
    version = docs[0].attrs.version ?? docs[0].attrs.value;
    nodes = docs.flatMap(doc => doc.children);
  }
  if (version && !/^1(\.\d+)?$/.test(version.trim()))
    diagnostics.add(
      "warning",
      `SF-Version ${version} ist neuer als die unterstützten Versionen 1.x; unbekannte Teile werden als Text gezeigt.`,
      docs[0]?.offset ?? 0
    );
  // Surrounding code fences from chat answers.
  nodes = nodes.map(node =>
    node.k === "text" ? { ...node, v: node.v.replace(/^\s*```[a-z]*\s*$/gim, "") } : node
  );
  const blocks = new Converter(diagnostics).blocks(nodes);
  return { blocks, diagnostics: diagnostics.list, isSf: true, version };
}
