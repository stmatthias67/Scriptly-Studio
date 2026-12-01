/**
 * Turns the LaTeX-style math that AI systems often write (despite being asked
 * for Scriptly Format) into Scriptly math nodes: \frac, \sqrt, ^, _, \sum,
 * \overline, \vec, Greek letters and common operators.
 *
 * Used in two places:
 * - inside math contexts ([[SF:EQ]], [[SF:MATH]]) for the whole text, so
 *   "x^2 + y^2" becomes real superscripts there;
 * - in ordinary text only for delimited math spans ($…$, $$…$$, \(…\),
 *   \[…\]) that really contain math (a command, ^, _ or braces). A plain
 *   "5 $" or "a_b" outside such spans stays text.
 */
import type { Inline } from "./ast";

const SYMBOLS: Record<string, string> = {
  cdot: "·", times: "×", div: "÷", pm: "±", mp: "∓", le: "≤", leq: "≤", leqslant: "≤",
  ge: "≥", geq: "≥", geqslant: "≥", ne: "≠", neq: "≠", approx: "≈", equiv: "≡", sim: "~",
  infty: "∞", pi: "π", alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε",
  varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", lambda: "λ", mu: "μ", rho: "ρ",
  sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", omega: "ω", Gamma: "Γ", Delta: "Δ",
  Theta: "Θ", Lambda: "Λ", Sigma: "Σ", Pi: "Π", Phi: "Φ", Omega: "Ω",
  degree: "°", circ: "°", to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒",
  Leftrightarrow: "⇔", leftrightarrow: "↔", implies: "⇒", iff: "⇔", in: "∈", notin: "∉",
  subset: "⊂", subseteq: "⊆", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅",
  angle: "∠", perp: "⊥", parallel: "∥", ldots: "…", dots: "…", cdots: "⋯", forall: "∀",
  exists: "∃", neg: "¬", land: "∧", lor: "∨", mid: "|", vert: "|", lvert: "|", rvert: "|",
  langle: "⟨", rangle: "⟩", percent: "%", euro: "€", N: "ℕ", Z: "ℤ", Q: "ℚ", R: "ℝ",
};
const SPACES = new Set([",", ";", ":", "!", " ", "quad", "qquad", "thinspace", "enspace"]);
const IGNORED = new Set(["left", "right", "displaystyle", "textstyle", "limits", "nolimits", "big", "Big", "bigg", "Bigg", "mathrm", "operatorname"]);
const TEXT_COMMANDS = new Set(["text", "textrm", "mathrm", "operatorname", "mbox", "textnormal", "mathit", "textit", "mathbf", "textbf", "boldsymbol", "mathbb"]);
const NAMED_FUNCTIONS = new Set(["sin", "cos", "tan", "log", "ln", "lg", "exp", "lim", "max", "min"]);

function merge(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const node of nodes) {
    const last = out[out.length - 1];
    if (node.t === "text" && last?.t === "text") last.v += node.v;
    else if (node.t !== "text" || node.v) out.push(node.t === "text" ? { ...node } : node);
  }
  return out;
}

class LatexParser {
  private index = 0;
  constructor(private readonly source: string) {}

  parse(): Inline[] {
    return merge(this.sequence(false));
  }

  private peek() {
    return this.source[this.index];
  }

  private command(): string {
    // at "\"
    this.index += 1;
    const word = /^[A-Za-z]+/.exec(this.source.slice(this.index));
    if (word) {
      this.index += word[0].length;
      return word[0];
    }
    const single = this.source[this.index] ?? "";
    this.index += 1;
    return single;
  }

  /** One argument: {group}, a command, a run of digits or one character. */
  private argument(): Inline[] {
    while (this.peek() === " ") this.index += 1;
    const character = this.peek();
    if (character === undefined) return [];
    if (character === "{") {
      this.index += 1;
      return merge(this.sequence(true));
    }
    if (character === "\\") return merge(this.commandNodes(this.command()));
    const digits = /^-?\d+(?:[.,]\d+)?/.exec(this.source.slice(this.index));
    if (digits) {
      this.index += digits[0].length;
      return [{ t: "text", v: digits[0] }];
    }
    this.index += 1;
    return [{ t: "text", v: character === "*" ? "·" : character }];
  }

  private optional(): Inline[] | undefined {
    while (this.peek() === " ") this.index += 1;
    if (this.peek() !== "[") return undefined;
    const end = this.source.indexOf("]", this.index);
    if (end < 0) return undefined;
    const inner = new LatexParser(this.source.slice(this.index + 1, end)).parse();
    this.index = end + 1;
    return inner;
  }

  private commandNodes(name: string): Inline[] {
    if (name === "frac" || name === "dfrac" || name === "tfrac" || name === "cfrac") {
      const num = this.argument();
      const den = this.argument();
      return [{ t: "frac", num, den }];
    }
    if (name === "sqrt") {
      const index = this.optional();
      const content = this.argument();
      return [index?.length ? { t: "root", n: index, c: content } : { t: "root", c: content }];
    }
    if (name === "sum" || name === "prod" || name === "int") {
      let from: Inline[] = [];
      let to: Inline[] = [];
      for (let round = 0; round < 2; round += 1) {
        while (this.peek() === " ") this.index += 1;
        if (this.peek() === "_") {
          this.index += 1;
          from = this.argument();
        } else if (this.peek() === "^") {
          this.index += 1;
          to = this.argument();
        }
      }
      return [{ t: "bigop", op: name, from, to }];
    }
    if (name === "overline" || name === "bar" || name === "vec" || name === "overrightarrow") {
      return [{ t: "over", arrow: name === "vec" || name === "overrightarrow", c: this.argument() }];
    }
    if (name === "textbf" || name === "mathbf" || name === "boldsymbol") return [{ t: "style", s: "bold", c: this.argument() }];
    if (name === "textit" || name === "mathit" || name === "emph") return [{ t: "style", s: "italic", c: this.argument() }];
    if (name === "underline") return [{ t: "style", s: "underline", c: this.argument() }];
    if (name === "mathbb") {
      const inner = this.argument();
      const letter = inner.length === 1 && inner[0].t === "text" ? inner[0].v : "";
      return [{ t: "text", v: SYMBOLS[letter] ?? letter }];
    }
    if (TEXT_COMMANDS.has(name)) return this.argument();
    if (name in SYMBOLS) return [{ t: "text", v: SYMBOLS[name] }];
    if (NAMED_FUNCTIONS.has(name)) return [{ t: "text", v: name }];
    if (SPACES.has(name)) return [{ t: "text", v: name === "qquad" ? "  " : " " }];
    if (IGNORED.has(name)) return [];
    if (name === "\\") return [{ t: "br" }];
    if ("{}%$&#_".includes(name)) return [{ t: "text", v: name }];
    // Unknown command: keep its name readable rather than dropping it.
    return [{ t: "text", v: name }];
  }

  private sequence(untilBrace: boolean): Inline[] {
    const out: Inline[] = [];
    while (this.index < this.source.length) {
      const character = this.source[this.index];
      if (character === "}") {
        this.index += 1;
        if (untilBrace) return out;
        continue;
      }
      if (character === "{") {
        this.index += 1;
        out.push(...this.sequence(true));
        continue;
      }
      if (character === "^" || character === "_") {
        this.index += 1;
        const content = this.argument();
        out.push(character === "^" ? { t: "sup", c: content } : { t: "sub", c: content });
        continue;
      }
      if (character === "\\") {
        out.push(...this.commandNodes(this.command()));
        continue;
      }
      if (character === "\n") {
        out.push({ t: "br" });
        this.index += 1;
        continue;
      }
      out.push({ t: "text", v: character === "*" ? "·" : character });
      this.index += 1;
    }
    return out;
  }
}

/** Converts a whole math text (LaTeX or caret shorthand) to inline nodes. */
export function mathToInlines(source: string): Inline[] {
  const trimmed = source.replace(/^\s*\$\$?|\$\$?\s*$/g, "");
  return new LatexParser(trimmed).parse();
}

/** True if a delimited span really contains math rather than e.g. prices. */
function looksMathematical(inner: string): boolean {
  return /\\[A-Za-z]+|[\^_{}]/.test(inner) && inner.trim().length > 0;
}

const SPAN = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;

/**
 * Replaces math spans in ordinary text. Returns null if the text contains no
 * math span, so callers keep their plain-text path.
 */
export function convertMathSpans(text: string): Inline[] | null {
  if (!/[$\\]/.test(text)) return null;
  let found = false;
  const out: Inline[] = [];
  let last = 0;
  for (const match of text.matchAll(SPAN)) {
    const inner = match[1] ?? match[2] ?? match[3] ?? match[4] ?? "";
    if (!looksMathematical(inner)) continue;
    found = true;
    const display = match[1] !== undefined || match[2] !== undefined;
    const before = text.slice(last, match.index);
    if (before) out.push({ t: "text", v: before });
    const nodes = mathToInlines(inner.trim());
    if (display && before && !before.endsWith("\n")) out.push({ t: "br" });
    out.push(...nodes);
    last = (match.index ?? 0) + match[0].length;
  }
  if (!found) return null;
  if (last < text.length) out.push({ t: "text", v: text.slice(last) });
  return out;
}
