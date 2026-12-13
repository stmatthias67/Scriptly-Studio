/**
 * Layout engine for Scriptly documents.
 *
 * Text is set on the writing lines of the sheet: every row sits with its
 * baseline exactly on a writing line. A row that is taller than one line
 * (large font size, headings, fractions, tables, coordinate systems) takes
 * as many whole lines as it needs, so the line structure is always kept no
 * matter which font size is chosen. Nothing is scaled after layout.
 *
 * The result is a display list of glyphs, pen lines and dots in page pixels.
 * The canvas renderer paints it, the GoodNotes export turns it into ink. The
 * engine itself is pure: all font measurements come in through LayoutEnv.
 */
import type { Align, Block, CoordItem, Inline } from "./ast";
import { compileFunction } from "./expr";

/* ------------------------------------------------------------------ */
/* Display list                                                        */
/* ------------------------------------------------------------------ */

export type DrawItem =
  | {
      k: "glyph";
      ch: string;
      x: number;
      /** Baseline. */
      y: number;
      size: number;
      color: string;
      variant: number;
      bold?: boolean;
      italic?: boolean;
    }
  | {
      k: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      w: number;
      color: string;
      /** Thin helper lines (grids) that should look lighter. */
      faint?: boolean;
    }
  | { k: "poly"; pts: number[]; w: number; color: string; closed?: boolean }
  | { k: "dot"; x: number; y: number; r: number; color: string }
  | { k: "mark"; x: number; y: number; w: number; h: number; color: string };

export interface LayoutEnv {
  fontSize: number;
  color: string;
  align: Align;
  /** Distance between two writing lines in page pixels. */
  lineSpacing: number;
  /** Horizontal advance of a character, page pixels. */
  measure(ch: string, size: number, variant: number, bold: boolean): number;
  /** Variant used for the n-th occurrence of a character. */
  variantFor(ch: string, occurrence: number): number;
  /** Average pen width of the handwriting in em. */
  penEm: number;
  /** True if the handwriting has drawn this character (used for Σ, Π, ∫). */
  hasGlyph?(ch: string): boolean;
}

export interface WritingGrid {
  left: number;
  width: number;
  /** y of the first writing line (baseline of the first row). */
  firstBaseline: number;
  lineSpacing: number;
  /** Number of writing lines on one page. */
  lineCount: number;
}

/* ------------------------------------------------------------------ */
/* Inline atoms                                                        */
/* ------------------------------------------------------------------ */

interface Style {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  mark: boolean;
  color?: string;
  scale: number;
}

const PLAIN: Style = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  mark: false,
  scale: 1,
};

interface Box {
  w: number;
  a: number;
  d: number;
  /** Relative to the box origin (left edge, baseline). */
  items: DrawItem[];
}

type Atom =
  | { k: "char"; ch: string; style: Style }
  | { k: "space"; style: Style }
  | { k: "br" }
  | { k: "box"; box: Box; style: Style };

/** Atoms counted per inline node; slicing uses exactly the same counting. */
export function atomCount(nodes: Inline[]): number {
  let count = 0;
  for (const node of nodes) {
    if (node.t === "text") count += Array.from(node.v).length;
    else if (node.t === "style") count += atomCount(node.c);
    else count += 1;
  }
  return count;
}

/** Text ascent/descent of handwriting relative to the font size. */
const ASCENT = 0.66;
const DESCENT = 0.24;
/** Height of the fraction bar / math axis above the baseline. */
const AXIS = 0.3;
const MARK_COLOR = "#f3d66b";

function shiftItems(items: DrawItem[], dx: number, dy: number): DrawItem[] {
  return items.map(item => {
    switch (item.k) {
      case "glyph":
      case "dot":
      case "mark":
        return { ...item, x: item.x + dx, y: item.y + dy };
      case "line":
        return {
          ...item,
          x1: item.x1 + dx,
          x2: item.x2 + dx,
          y1: item.y1 + dy,
          y2: item.y2 + dy,
        };
      case "poly":
        return {
          ...item,
          pts: item.pts.map((value, index) => value + (index % 2 ? dy : dx)),
        };
    }
  });
}

class Engine {
  private occurrences = new Map<string, number>();
  taskCounter = 0;
  constructor(readonly env: LayoutEnv) {}

  get L() {
    return this.env.lineSpacing;
  }

  pen(size: number, bold = false) {
    return Math.max(0.6, this.env.penEm * size * (bold ? 1.6 : 1));
  }

  colorOf(style: Style) {
    return style.color ?? this.env.color;
  }

  glyph(ch: string, x: number, y: number, size: number, style: Style): { item: DrawItem; advance: number } {
    const seen = this.occurrences.get(ch) ?? 0;
    this.occurrences.set(ch, seen + 1);
    const variant = this.env.variantFor(ch, seen);
    return {
      item: {
        k: "glyph",
        ch,
        x,
        y,
        size,
        color: this.colorOf(style),
        variant,
        ...(style.bold ? { bold: true } : {}),
        ...(style.italic ? { italic: true } : {}),
      },
      advance:
        this.env.measure(ch, size, variant, style.bold) + (style.bold ? size * 0.03 : 0),
    };
  }

  /* ---------------- flattening ---------------- */

  atoms(nodes: Inline[], size: number, style: Style, out: Atom[] = []): Atom[] {
    for (const node of nodes) {
      switch (node.t) {
        case "text":
          for (const ch of Array.from(node.v)) {
            if (/\s/.test(ch)) out.push({ k: "space", style });
            else out.push({ k: "char", ch, style });
          }
          break;
        case "br":
          out.push({ k: "br" });
          break;
        case "style": {
          const next = { ...style };
          if (node.s === "bold") next.bold = true;
          else if (node.s === "italic") next.italic = true;
          else if (node.s === "underline") next.underline = true;
          else if (node.s === "strike") next.strike = true;
          else if (node.s === "mark") next.mark = true;
          else if (node.s === "color") next.color = node.color;
          else if (node.s === "small") next.scale = style.scale * 0.8;
          else if (node.s === "large") next.scale = style.scale * 1.25;
          this.atoms(node.c, size, next, out);
          break;
        }
        default:
          out.push({ k: "box", box: this.mathBox(node, size * style.scale, style), style });
      }
    }
    return out;
  }

  /* ---------------- math boxes ---------------- */

  /** A horizontal run without line breaking (math content, table cells). */
  hbox(nodes: Inline[], size: number, style: Style): Box {
    const items: DrawItem[] = [];
    let x = 0;
    let a = size * ASCENT * 0.8;
    let d = size * DESCENT * 0.6;
    for (const atom of this.atoms(nodes, size, style)) {
      if (atom.k === "br") continue;
      if (atom.k === "space") {
        x += this.env.measure(" ", size * atom.style.scale, 0, false);
        continue;
      }
      if (atom.k === "char") {
        const s = size * atom.style.scale;
        const { item, advance } = this.glyph(atom.ch, x, 0, s, atom.style);
        items.push(item);
        x += advance;
        a = Math.max(a, s * ASCENT);
        d = Math.max(d, s * DESCENT);
        continue;
      }
      items.push(...shiftItems(atom.box.items, x, 0));
      x += atom.box.w;
      a = Math.max(a, atom.box.a);
      d = Math.max(d, atom.box.d);
    }
    return { w: x, a, d, items };
  }

  mathBox(node: Inline, size: number, style: Style): Box {
    const color = this.colorOf(style);
    const pen = this.pen(size, style.bold);
    switch (node.t) {
      case "frac": {
        const inner = Math.max(this.env.fontSize * 0.5, size * 0.82);
        const num = this.hbox(node.num, inner, style);
        const den = this.hbox(node.den, inner, style);
        const pad = size * 0.12;
        const w = Math.max(num.w, den.w) + pad * 2;
        const axis = size * AXIS;
        const gap = size * 0.14;
        const numBase = -axis - gap - num.d;
        const denBase = -axis + gap + den.a;
        return {
          w: w + size * 0.08,
          a: axis + gap + num.d + num.a,
          d: Math.max(0, denBase + den.d),
          items: [
            ...shiftItems(num.items, (w - num.w) / 2, numBase),
            ...shiftItems(den.items, (w - den.w) / 2, denBase),
            { k: "line", x1: size * 0.04, y1: -axis, x2: w, y2: -axis, w: pen, color },
          ],
        };
      }
      case "root": {
        const content = this.hbox(node.c, size, style);
        const index = node.n?.length ? this.hbox(node.n, size * 0.55, style) : null;
        const top = -(content.a + size * 0.16);
        const bottom = content.d + size * 0.04;
        const radical = size * 0.5;
        const offset = index ? Math.max(0, index.w - radical * 0.45) : 0;
        const start = offset;
        const pts = [
          start,
          -size * 0.28,
          start + radical * 0.22,
          -size * 0.36,
          start + radical * 0.5,
          bottom,
          start + radical,
          top,
          start + radical + content.w + size * 0.12,
          top,
        ];
        const items: DrawItem[] = [
          { k: "poly", pts, w: pen, color },
          ...shiftItems(content.items, start + radical + size * 0.06, 0),
        ];
        if (index) items.push(...shiftItems(index.items, 0, -size * 0.42));
        return {
          w: start + radical + content.w + size * 0.2,
          a: Math.max(-top + pen, index ? size * 0.42 + index.a : 0),
          d: bottom,
          items,
        };
      }
      case "sup":
      case "sub": {
        const inner = Math.max(this.env.fontSize * 0.5, size * 0.7);
        const content = this.hbox(node.c, inner, style);
        const shift = node.t === "sup" ? -size * 0.42 : size * 0.2;
        return {
          w: content.w + size * 0.04,
          a: Math.max(0, content.a - shift),
          d: Math.max(0, content.d + shift),
          items: shiftItems(content.items, size * 0.02, shift),
        };
      }
      case "bigop": {
        const limitSize = Math.max(this.env.fontSize * 0.45, size * 0.58);
        const from = this.hbox(node.from, limitSize, style);
        const to = this.hbox(node.to, limitSize, style);
        const h = size * 1.15;
        const sw = node.op === "int" ? size * 0.45 : size * 0.78;
        const w = Math.max(sw, from.w, to.w) + size * 0.12;
        const cx = w / 2;
        const top = -size * AXIS - h / 2;
        const bottom = -size * AXIS + h / 2;
        const left = cx - sw / 2;
        const right = cx + sw / 2;
        const items: DrawItem[] = [];
        const ownSign = node.op === "sum" ? "Σ" : node.op === "prod" ? "Π" : "∫";
        if (this.env.hasGlyph?.(ownSign)) {
          // The handwriting's own sign, enlarged and centred on the math axis.
          const signSize = size * 1.5;
          const { item, advance } = this.glyph(ownSign, 0, 0, signSize, style);
          if (item.k === "glyph") {
            item.x = cx - advance / 2;
            item.y = bottom - h * 0.04;
          }
          items.push(item);
        } else if (node.op === "sum")
          items.push({
            k: "poly",
            pts: [right, top + h * 0.08, right, top, left, top, cx - sw * 0.05, (top + bottom) / 2, left, bottom, right, bottom, right, bottom - h * 0.08],
            w: pen,
            color,
          });
        else if (node.op === "prod")
          items.push(
            { k: "line", x1: left - sw * 0.08, y1: top, x2: right + sw * 0.08, y2: top, w: pen, color },
            { k: "line", x1: left + sw * 0.1, y1: top, x2: left + sw * 0.1, y2: bottom, w: pen, color },
            { k: "line", x1: right - sw * 0.1, y1: top, x2: right - sw * 0.1, y2: bottom, w: pen, color }
          );
        else {
          const pts: number[] = [];
          for (let step = 0; step <= 16; step += 1) {
            const t = step / 16;
            const y = top + t * h;
            const x = cx + sw * 0.12 * Math.sin((t - 0.5) * Math.PI) * -1 + (t < 0.15 ? sw * 0.35 * (1 - t / 0.15) * 0.6 : 0) - (t > 0.85 ? sw * 0.35 * ((t - 0.85) / 0.15) * 0.6 : 0);
            pts.push(x, y);
          }
          items.push({ k: "poly", pts, w: pen, color });
        }
        const toBase = top - size * 0.08 - to.d;
        const fromBase = bottom + size * 0.08 + from.a;
        items.push(...shiftItems(to.items, cx - to.w / 2, toBase));
        items.push(...shiftItems(from.items, cx - from.w / 2, fromBase));
        return {
          w: w + size * 0.1,
          a: node.to.length ? -toBase + to.a : -top,
          d: node.from.length ? fromBase + from.d : bottom,
          items,
        };
      }
      case "over": {
        const content = this.hbox(node.c, size, style);
        const y = -(content.a + size * 0.1);
        const items: DrawItem[] = [
          ...content.items,
          { k: "line", x1: 0, y1: y, x2: content.w, y2: y, w: pen, color },
        ];
        if (node.arrow)
          items.push({
            k: "poly",
            pts: [content.w - size * 0.14, y - size * 0.08, content.w, y, content.w - size * 0.14, y + size * 0.08],
            w: pen,
            color,
          });
        return { w: content.w, a: -y + size * 0.1, d: content.d, items };
      }
      case "check": {
        const s = size * 0.58;
        const items: DrawItem[] = [
          { k: "poly", pts: [0, 0, s, 0, s, -s, 0, -s], w: pen, color, closed: true },
        ];
        if (node.checked)
          items.push({
            k: "poly",
            pts: [s * 0.18, -s * 0.5, s * 0.42, -s * 0.2, s * 0.9, -s * 0.95],
            w: pen,
            color,
          });
        return { w: s + size * 0.15, a: s + pen, d: pen, items };
      }
      case "gap": {
        const w = node.width * size * 0.55;
        return {
          w: w + size * 0.1,
          a: size * ASCENT,
          d: size * 0.18,
          items: [{ k: "line", x1: size * 0.05, y1: size * 0.12, x2: w, y2: size * 0.12, w: pen * 0.8, color }],
        };
      }
      default:
        return this.hbox([node], size, style);
    }
  }

  /* ---------------- line breaking ---------------- */

  /**
   * Breaks inline content into rows of the given width. Each row records the
   * atom range it covers, so a page can later take exactly its rows.
   */
  inlineRows(
    nodes: Inline[],
    width: number,
    size: number,
    style: Style,
    align: Align,
    path: number[]
  ): Row[] {
    const atoms = this.atoms(nodes, size, style);
    const rows: Row[] = [];
    type Placed = { atom: Atom; x: number; w: number; item?: DrawItem };
    let line: Placed[] = [];
    let x = 0;
    let from = 0;
    const finish = (to: number) => {
      rows.push(this.makeRow(line, width, size, align, path, from, to));
      line = [];
      x = 0;
      from = to;
    };
    const advanceOf = (atom: Atom): number => {
      if (atom.k === "space") return this.env.measure(" ", size * atom.style.scale, 0, false);
      if (atom.k === "box") return atom.box.w;
      return 0;
    };
    let index = 0;
    while (index < atoms.length) {
      const atom = atoms[index];
      if (atom.k === "br") {
        finish(index + 1);
        index += 1;
        continue;
      }
      if (atom.k === "space") {
        if (line.length) {
          const w = advanceOf(atom);
          line.push({ atom, x, w });
          x += w;
        }
        index += 1;
        continue;
      }
      // a word: consecutive chars and boxes
      let end = index;
      while (end < atoms.length && (atoms[end].k === "char" || atoms[end].k === "box")) end += 1;
      const word: Placed[] = [];
      let wx = 0;
      for (let position = index; position < end; position += 1) {
        const piece = atoms[position];
        if (piece.k === "char") {
          const { item, advance } = this.glyph(piece.ch, 0, 0, size * piece.style.scale, piece.style);
          word.push({ atom: piece, x: wx, w: advance, item });
          wx += advance;
        } else {
          word.push({ atom: piece, x: wx, w: advanceOf(piece) });
          wx += advanceOf(piece);
        }
      }
      const trailing = (() => {
        let w = 0;
        for (let position = line.length - 1; position >= 0 && line[position].atom.k === "space"; position -= 1)
          w += line[position].w;
        return w;
      })();
      if (line.length && x + wx > width + 0.5 && x - trailing > 0) {
        finish(index);
      }
      if (wx <= width + 0.5 || !word.length) {
        for (const placed of word) line.push({ ...placed, x: x + placed.x });
        x += wx;
      } else {
        // A single word wider than the line: break between characters.
        for (const [offset, placed] of word.entries()) {
          if (line.length && x + placed.w > width + 0.5) finish(index + offset);
          line.push({ ...placed, x });
          x += placed.w;
        }
      }
      index = end;
    }
    if (line.length || from < atoms.length || !rows.length) finish(atoms.length);
    return rows;
  }

  private makeRow(
    placed: Array<{ atom: Atom; x: number; w: number; item?: DrawItem }>,
    width: number,
    size: number,
    align: Align,
    path: number[],
    from: number,
    to: number
  ): Row {
    let last = placed.length - 1;
    while (last >= 0 && placed[last].atom.k === "space") last -= 1;
    const visible = placed.slice(0, last + 1);
    const used = visible.length ? visible[last].x + visible[last].w : 0;
    // Like fillText's maxWidth: a too-wide line is compressed, never cut.
    const squeeze = used > width && used > 0 ? width / used : 1;
    const offset =
      align === "center" ? Math.max(0, (width - used) / 2) : align === "right" ? Math.max(0, width - used) : 0;
    const items: DrawItem[] = [];
    let ascent = size * ASCENT;
    let descent = size * DESCENT;
    const decorations: DrawItem[] = [];
    for (const entry of visible) {
      const x = offset + entry.x * squeeze;
      const atom = entry.atom;
      if (atom.k === "char" && entry.item && entry.item.k === "glyph") {
        items.push({ ...entry.item, x });
        ascent = Math.max(ascent, entry.item.size * ASCENT);
        descent = Math.max(descent, entry.item.size * DESCENT);
      } else if (atom.k === "box") {
        items.push(...shiftItems(atom.box.items, x, 0));
        ascent = Math.max(ascent, atom.box.a);
        descent = Math.max(descent, atom.box.d);
      }
      if (atom.k !== "br") {
        const style = atom.style;
        const w = entry.w * squeeze;
        const s = size * style.scale;
        const color = this.colorOf(style);
        if (style.mark)
          decorations.push({ k: "mark", x, y: -s * 0.78, w, h: s * 1.0, color: MARK_COLOR });
        if (style.underline)
          decorations.push({ k: "line", x1: x, y1: s * 0.14, x2: x + w, y2: s * 0.14, w: this.pen(s) * 0.9, color });
        if (style.strike)
          decorations.push({ k: "line", x1: x, y1: -s * 0.27, x2: x + w, y2: -s * 0.27, w: this.pen(s) * 0.9, color });
      }
    }
    return {
      items: [...mergeDecorations(decorations), ...items],
      ascent,
      descent,
      span: 0,
      path,
      from,
      to,
    };
  }

  /* ---------------- blocks ---------------- */

  blocks(blocks: Block[], ctx: BlockContext): Row[] {
    const rows: Row[] = [];
    blocks.forEach((block, index) => {
      const path = [...ctx.path, index];
      rows.push(...this.block(block, { ...ctx, path }));
    });
    return rows;
  }

  private block(block: Block, ctx: BlockContext): Row[] {
    const size = this.env.fontSize;
    const { width, path } = ctx;
    switch (block.t) {
      case "p":
        return this.offsetRows(
          this.inlineRows(block.c, width, size, PLAIN, block.align ?? ctx.align, path),
          ctx
        );
      case "h": {
        const scale = block.level === 1 ? 1.5 : block.level === 2 ? 1.25 : 1.1;
        const rows = this.inlineRows(block.c, width, size * scale, { ...PLAIN, bold: true }, block.align ?? ctx.align, path);
        if (rows.length && block.level <= 2) rows[0].gapBefore = 1;
        rows.forEach(row => (row.keepWithNext = true));
        return this.offsetRows(rows, ctx);
      }
      case "align":
        return this.blocks(block.c, { ...ctx, align: block.align });
      case "box": {
        const pad = size * 0.45;
        const frame: Frame = { kind: "box", left: ctx.left, right: ctx.left + width, cols: [] };
        const id = this.frames.push(frame) - 1;
        const rows = this.blocks(block.c, {
          ...ctx,
          left: ctx.left + pad,
          width: Math.max(size, width - pad * 2),
          frames: [...ctx.frames, id],
        });
        if (rows.length) rows[0].gapBefore = Math.max(rows[0].gapBefore ?? 0, 0);
        return rows;
      }
      case "list": {
        const indent = size * 1.35;
        const rows: Row[] = [];
        block.items.forEach((item, itemIndex) => {
          const itemPath = [...path, itemIndex];
          const itemRows: Row[] = [];
          item.c.forEach((child, childIndex) => {
            itemRows.push(
              ...this.block(child, {
                ...ctx,
                left: ctx.left + indent,
                width: Math.max(size, width - indent),
                path: [...itemPath, childIndex],
              })
            );
          });
          if (!itemRows.length) itemRows.push(this.emptyRow(itemPath, ctx));
          if (!item.cont) {
            const marker = block.ordered
              ? this.markerText(`${block.start + itemIndex}.`, ctx.left, indent, size)
              : [
                  {
                    k: "dot" as const,
                    x: ctx.left + indent * 0.42,
                    y: -size * 0.24,
                    r: Math.max(1, size * 0.075),
                    color: this.env.color,
                  },
                ];
            itemRows[0].items.push(...marker);
          }
          rows.push(...itemRows);
        });
        return rows;
      }
      case "task": {
        if (!block.cont) this.taskCounter = block.number > 0 ? block.number : this.taskCounter + 1;
        const number = block.number > 0 ? block.number : this.taskCounter;
        block.number = number;
        const label = block.label ?? `Aufgabe ${number}`;
        const short = Array.from(label).length <= 4;
        const bold: Style = { ...PLAIN, bold: true };
        if (short) {
          const labelBox = this.hbox([{ t: "text", v: label }], size, bold);
          const indent = labelBox.w + size * 0.4;
          const rows = this.blocks(block.c, {
            ...ctx,
            left: ctx.left + indent,
            width: Math.max(size, width - indent),
          });
          if (!rows.length) rows.push(this.emptyRow([...path, 0], ctx));
          if (!block.cont) rows[0].items.push(...shiftItems(labelBox.items, ctx.left, 0));
          return rows;
        }
        const rows = this.blocks(block.c, ctx);
        if (!block.cont) {
          const head = this.offsetRows(
            this.inlineRows([{ t: "text", v: label }], width, size, bold, "left", [...path, -1]),
            ctx
          );
          head[0].gapBefore = 1;
          head.forEach(row => (row.keepWithNext = true));
          head.forEach(row => (row.header = true));
          return [...head, ...rows];
        }
        return rows;
      }
      case "eq": {
        return block.lines.map((line, lineIndex) => {
          const box = this.hbox(line, size, PLAIN);
          const squeeze = box.w > width ? width / box.w : 1;
          const align = block.align ?? "center";
          const used = box.w * squeeze;
          const offset = align === "center" ? (width - used) / 2 : align === "right" ? width - used : 0;
          const items = squeeze < 1 ? squeezeItems(box.items, squeeze) : box.items;
          return {
            items: shiftItems(items, ctx.left + offset, 0),
            ascent: box.a,
            descent: box.d,
            span: 0,
            path: [...path, lineIndex],
            from: lineIndex,
            to: lineIndex + 1,
            frames: ctx.frames,
          };
        });
      }
      case "table":
        return this.table(block, ctx);
      case "numberline":
        return [this.numberLine(block, ctx)];
      case "coord":
        return [this.coord(block, ctx)];
      case "space":
        return Array.from({ length: block.lines }, (_, index) => ({
          ...this.emptyRow(path, ctx),
          from: index,
          to: index + 1,
        }));
      case "rule":
        return [
          {
            items: [
              {
                k: "line",
                x1: ctx.left,
                y1: -size * 0.3,
                x2: ctx.left + width,
                y2: -size * 0.3,
                w: this.pen(size),
                color: this.env.color,
              },
            ],
            ascent: size * 0.4,
            descent: 0,
            span: 0,
            path,
            from: 0,
            to: 1,
            frames: ctx.frames,
          },
        ];
      case "pagebreak":
        return [{ ...this.emptyRow(path, ctx), pageBreak: true }];
    }
  }

  frames: Frame[] = [];

  private emptyRow(path: number[], ctx: BlockContext): Row {
    const size = this.env.fontSize;
    return {
      items: [],
      ascent: size * ASCENT,
      descent: size * DESCENT,
      span: 0,
      path,
      from: 0,
      to: 0,
      frames: ctx.frames,
    };
  }

  private offsetRows(rows: Row[], ctx: BlockContext): Row[] {
    return rows.map(row => ({
      ...row,
      items: shiftItems(row.items, ctx.left, 0),
      frames: ctx.frames,
    }));
  }

  private markerText(text: string, left: number, indent: number, size: number): DrawItem[] {
    const box = this.hbox([{ t: "text", v: text }], size, PLAIN);
    return shiftItems(box.items, left + Math.max(0, indent - box.w - size * 0.3), 0);
  }

  private table(block: Extract<Block, { t: "table" }>, ctx: BlockContext): Row[] {
    const size = this.env.fontSize;
    const L = this.L;
    const columns = Math.max(1, ...block.rows.map(row => row.length));
    const pad = size * 0.3;
    const natural = Array.from({ length: columns }, (_, column) =>
      Math.max(
        size,
        ...block.rows.map((row, rowIndex) =>
          row[column]
            ? this.hbox(row[column], size, { ...PLAIN, bold: block.header && rowIndex === 0 }).w
            : 0
        )
      ) + pad * 2
    );
    const total = natural.reduce((sum, value) => sum + value, 0);
    const widths =
      total > ctx.width
        ? natural.map(value => Math.max(size * 1.5, (value / total) * ctx.width))
        : natural;
    const scale = widths.reduce((sum, value) => sum + value, 0) > ctx.width ? ctx.width / widths.reduce((sum, value) => sum + value, 0) : 1;
    const finalWidths = widths.map(value => value * scale);
    const tableWidth = finalWidths.reduce((sum, value) => sum + value, 0);
    const start =
      ctx.align === "center" ? ctx.left + (ctx.width - tableWidth) / 2 : ctx.align === "right" ? ctx.left + ctx.width - tableWidth : ctx.left;
    const cols = [start];
    for (const value of finalWidths) cols.push(cols[cols.length - 1] + value);
    const frame: Frame = { kind: "table", left: start, right: start + tableWidth, cols };
    const id = this.frames.push(frame) - 1;
    return block.rows.map((cells, rowIndex) => {
      const style: Style = { ...PLAIN, bold: block.header && rowIndex === 0 };
      const items: DrawItem[] = [];
      let ascent = size * ASCENT;
      let descent = size * DESCENT;
      let span = 0;
      cells.forEach((cell, column) => {
        const cellRows = this.inlineRows(cell, finalWidths[column] - pad * 2, size, style, "left", []);
        let y = 0;
        cellRows.forEach((cellRow, index) => {
          if (index > 0) y += L * Math.max(1, Math.ceil((cellRows[index - 1].descent + cellRow.ascent) / L - 0.15));
          items.push(...shiftItems(cellRow.items, cols[column] + pad, y));
          if (index === 0) ascent = Math.max(ascent, cellRow.ascent);
        });
        const last = cellRows[cellRows.length - 1];
        const lines = Math.round(y / L);
        if (lines > span) {
          span = lines;
          descent = last ? last.descent : descent;
        } else if (lines === span && last) descent = Math.max(descent, last.descent);
      });
      return {
        items,
        ascent: ascent + L * 0.12,
        descent: descent + L * 0.12,
        span,
        path: [...ctx.path, rowIndex],
        from: rowIndex,
        to: rowIndex + 1,
        frames: [...ctx.frames, id],
        tableRow: true,
      };
    });
  }

  private label(text: string, x: number, y: number, size: number, anchor: "center" | "left" | "right", color?: string): DrawItem[] {
    const box = this.hbox([{ t: "text", v: text }], size, color ? { ...PLAIN, color } : PLAIN);
    const dx = anchor === "center" ? -box.w / 2 : anchor === "right" ? -box.w : 0;
    return shiftItems(box.items, x + dx, y);
  }

  private numberLine(block: Extract<Block, { t: "numberline" }>, ctx: BlockContext): Row {
    const size = this.env.fontSize;
    const color = this.env.color;
    const pen = this.pen(size);
    const span = block.to - block.from;
    const margin = size * 0.8;
    const usable = Math.max(size * 4, ctx.width - margin * 2);
    const unit = Math.min(usable / span, this.L * 2 / Math.max(block.step, 0.0001) * block.step);
    const total = unit * span;
    const left = ctx.left + (ctx.width - total) / 2;
    const items: DrawItem[] = [
      { k: "line", x1: left - margin * 0.6, y1: 0, x2: left + total + margin, y2: 0, w: pen, color },
      { k: "poly", pts: [left + total + margin - size * 0.25, -size * 0.15, left + total + margin, 0, left + total + margin - size * 0.25, size * 0.15], w: pen, color },
    ];
    const labelSize = size * 0.62;
    const count = Math.round(span / block.step);
    const every = count > 24 ? Math.ceil(count / 12) : 1;
    for (let index = 0; index <= count; index += 1) {
      const value = block.from + index * block.step;
      const x = left + (value - block.from) * unit;
      items.push({ k: "line", x1: x, y1: -size * 0.16, x2: x, y2: size * 0.16, w: pen * 0.9, color });
      if (index % every === 0)
        items.push(...this.label(formatNumber(value), x, size * 0.72, labelSize, "center"));
    }
    for (const point of block.points) {
      if (point.x < block.from || point.x > block.to) continue;
      const x = left + (point.x - block.from) * unit;
      items.push({ k: "dot", x, y: 0, r: Math.max(1.2, size * 0.09), color });
      if (point.label) items.push(...this.label(point.label, x, -size * 0.35, labelSize, "center"));
    }
    return {
      items,
      ascent: size * 0.8,
      descent: size * 0.95,
      span: 0,
      path: ctx.path,
      from: 0,
      to: 1,
      frames: ctx.frames,
    };
  }

  private coord(block: Extract<Block, { t: "coord" }>, ctx: BlockContext): Row {
    const size = this.env.fontSize;
    const L = this.L;
    const color = this.env.color;
    const pen = this.pen(size);
    const [xMin, xMax] = block.x;
    const [yMin, yMax] = block.y;
    const margin = size * 0.9;
    let unit = Math.min(L, (ctx.width - margin * 2) / (xMax - xMin));
    if (block.height) unit = Math.min(unit, (block.height * L) / (yMax - yMin));
    unit = Math.min(unit, (this.maxHeight * 0.92) / (yMax - yMin));
    // Units snap to whole or half writing lines so the grid meets the sheet lines.
    if (unit >= L * 0.5 && unit < L) unit = L * 0.5;
    const w = unit * (xMax - xMin);
    const h = unit * (yMax - yMin);
    const left = ctx.left + (ctx.width - w) / 2;
    const top = 0;
    const X = (value: number) => left + (value - xMin) * unit;
    const Y = (value: number) => top + (yMax - value) * unit;
    const items: DrawItem[] = [];
    const faint = "#aab4ae";
    if (block.grid) {
      for (let value = Math.ceil(xMin / block.step[0]) * block.step[0]; value <= xMax + 1e-9; value += block.step[0])
        items.push({ k: "line", x1: X(value), y1: Y(yMin), x2: X(value), y2: Y(yMax), w: pen * 0.35, color: faint, faint: true });
      for (let value = Math.ceil(yMin / block.step[1]) * block.step[1]; value <= yMax + 1e-9; value += block.step[1])
        items.push({ k: "line", x1: X(xMin), y1: Y(value), x2: X(xMax), y2: Y(value), w: pen * 0.35, color: faint, faint: true });
    }
    // Tick numbers stay small enough that every unit can be labelled.
    const labelSize = Math.max(size * 0.36, Math.min(size * 0.5, unit * 0.52));
    const arrow = size * 0.22;
    if (yMin <= 0 && yMax >= 0) {
      const y0 = Y(0);
      items.push(
        { k: "line", x1: X(xMin), y1: y0, x2: X(xMax) + arrow, y2: y0, w: pen, color },
        { k: "poly", pts: [X(xMax), y0 - arrow * 0.6, X(xMax) + arrow, y0, X(xMax), y0 + arrow * 0.6], w: pen, color }
      );
      items.push(...this.label("x", X(xMax) + arrow, y0 - labelSize * 0.45, labelSize, "right"));
    }
    if (xMin <= 0 && xMax >= 0) {
      const x0 = X(0);
      items.push(
        { k: "line", x1: x0, y1: Y(yMin), x2: x0, y2: Y(yMax) - arrow, w: pen, color },
        { k: "poly", pts: [x0 - arrow * 0.6, Y(yMax), x0, Y(yMax) - arrow, x0 + arrow * 0.6, Y(yMax)], w: pen, color }
      );
      items.push(...this.label("y", x0 + labelSize * 0.5, Y(yMax) + labelSize * 0.4, labelSize, "left"));
    }
    const yAxis = xMin <= 0 && xMax >= 0 ? X(0) : X(xMin);
    const xAxis = yMin <= 0 && yMax >= 0 ? Y(0) : Y(yMin);
    const labelEvery = (step: number) => Math.max(1, Math.ceil((labelSize * 1.05) / (unit * step)));
    const xEvery = labelEvery(block.step[0]);
    let counter = 0;
    for (let value = Math.ceil(xMin / block.step[0]) * block.step[0]; value <= xMax + 1e-9; value += block.step[0], counter += 1) {
      if (Math.abs(value) < 1e-9) continue;
      items.push({ k: "line", x1: X(value), y1: xAxis - size * 0.1, x2: X(value), y2: xAxis + size * 0.1, w: pen * 0.8, color });
      if (counter % xEvery === 0) items.push(...this.label(formatNumber(value), X(value), xAxis + labelSize * 1.15, labelSize, "center"));
    }
    const yEvery = labelEvery(block.step[1]);
    counter = 0;
    for (let value = Math.ceil(yMin / block.step[1]) * block.step[1]; value <= yMax + 1e-9; value += block.step[1], counter += 1) {
      if (Math.abs(value) < 1e-9) continue;
      items.push({ k: "line", x1: yAxis - size * 0.1, y1: Y(value), x2: yAxis + size * 0.1, y2: Y(value), w: pen * 0.8, color });
      if (counter % yEvery === 0) items.push(...this.label(formatNumber(value), yAxis - labelSize * 0.35, Y(value) + labelSize * 0.33, labelSize, "right"));
    }
    if (xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0)
      items.push(...this.label("0", X(0) - labelSize * 0.35, Y(0) + labelSize * 1.15, labelSize, "right"));
    for (const item of block.items) items.push(...this.coordItem(item, X, Y, block, labelSize, pen));
    return {
      items,
      ascent: Math.max(size * 0.5, arrow + labelSize),
      descent: h - Math.round(h / L) * L + labelSize * 1.4,
      span: Math.max(0, Math.round(h / L)),
      path: ctx.path,
      from: 0,
      to: 1,
      frames: ctx.frames,
    };
  }

  private coordItem(
    item: CoordItem,
    X: (value: number) => number,
    Y: (value: number) => number,
    block: Extract<Block, { t: "coord" }>,
    labelSize: number,
    pen: number
  ): DrawItem[] {
    const [xMin, xMax] = block.x;
    const [yMin, yMax] = block.y;
    const color = item.color ?? this.env.color;
    const inside = (x: number, y: number) => x >= xMin - 1e-9 && x <= xMax + 1e-9 && y >= yMin - 1e-9 && y <= yMax + 1e-9;
    if (item.t === "point") {
      if (!inside(item.x, item.y)) return [];
      const out: DrawItem[] = [{ k: "dot", x: X(item.x), y: Y(item.y), r: Math.max(1.2, pen * 1.4), color }];
      if (item.label) out.push(...this.label(item.label, X(item.x) + labelSize * 0.35, Y(item.y) - labelSize * 0.35, labelSize, "left", item.color));
      return out;
    }
    if (item.t === "seg") {
      let [ax, ay] = item.a;
      let [bx, by] = item.b;
      if (item.extend) {
        // A straight line: clip the infinite line through a and b to the frame.
        const clipped = clipLine(item.a, item.b, block.x, block.y);
        if (!clipped) return [];
        [[ax, ay], [bx, by]] = clipped;
      }
      const out: DrawItem[] = [
        { k: "line", x1: X(ax), y1: Y(ay), x2: X(bx), y2: Y(by), w: pen * 1.1, color },
      ];
      if (item.arrow) {
        const angle = Math.atan2(Y(item.b[1]) - Y(item.a[1]), X(item.b[0]) - X(item.a[0]));
        const head = labelSize * 0.5;
        out.push({
          k: "poly",
          pts: [
            X(item.b[0]) - head * Math.cos(angle - 0.45), Y(item.b[1]) - head * Math.sin(angle - 0.45),
            X(item.b[0]), Y(item.b[1]),
            X(item.b[0]) - head * Math.cos(angle + 0.45), Y(item.b[1]) - head * Math.sin(angle + 0.45),
          ],
          w: pen * 1.1,
          color,
        });
      }
      if (item.label) {
        // Lines are labelled near their end, segments in the middle.
        const t = item.extend ? 0.85 : 0.5;
        out.push(...this.label(item.label, X(ax + (bx - ax) * t) + labelSize * 0.3, Y(ay + (by - ay) * t) - labelSize * 0.35, labelSize, "left", item.color));
      }
      return out;
    }
    let f: (x: number) => number;
    try {
      f = compileFunction(item.f);
    } catch {
      return [];
    }
    const from = Math.max(xMin, item.from ?? xMin);
    const to = Math.min(xMax, item.to ?? xMax);
    const out: DrawItem[] = [];
    let current: number[] = [];
    const flush = () => {
      if (current.length >= 4) out.push({ k: "poly", pts: current, w: pen * 1.15, color });
      current = [];
    };
    const samples = 240;
    let labelAt: [number, number] | null = null;
    let previous: number | null = null;
    for (let index = 0; index <= samples; index += 1) {
      const x = from + ((to - from) * index) / samples;
      const y = f(x);
      if (!Number.isFinite(y) || y < yMin || y > yMax || (previous !== null && Math.abs(y - previous) > (yMax - yMin))) {
        // Leave the frame cleanly at its edge instead of stopping short.
        if (Number.isFinite(y) && previous !== null && current.length) {
          const edge = Math.max(yMin, Math.min(yMax, y));
          current.push(X(x), Y(edge));
        }
        flush();
        previous = Number.isFinite(y) ? y : null;
        if (Number.isFinite(y) && (y < yMin || y > yMax)) continue;
        continue;
      }
      if (!current.length && previous !== null && Number.isFinite(previous) && (previous < yMin || previous > yMax) && index > 0) {
        const edge = Math.max(yMin, Math.min(yMax, previous));
        const px = from + ((to - from) * (index - 1)) / samples;
        current.push(X(px), Y(edge));
      }
      current.push(X(x), Y(y));
      if (x <= to - (to - from) * 0.12 && x >= from + (to - from) * 0.6) labelAt = [x, y];
      previous = y;
    }
    flush();
    if (item.label && labelAt)
      out.push(...this.label(item.label, X(labelAt[0]) + labelSize * 0.3, Y(labelAt[1]) - labelSize * 0.4, labelSize, "left", item.color));
    return out;
  }

  /** Largest height a single row may take (set by the paginator). */
  maxHeight = Number.POSITIVE_INFINITY;
}

/** The part of the infinite line through a and b inside the rectangle (Liang–Barsky). */
function clipLine(
  a: [number, number],
  b: [number, number],
  xr: [number, number],
  yr: [number, number]
): [[number, number], [number, number]] | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return null;
  let low = -Infinity;
  let high = Infinity;
  const edges: Array<[number, number]> = [
    [-dx, a[0] - xr[0]],
    [dx, xr[1] - a[0]],
    [-dy, a[1] - yr[0]],
    [dy, yr[1] - a[1]],
  ];
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) low = Math.max(low, t);
    else high = Math.min(high, t);
  }
  if (low > high) return null;
  return [
    [a[0] + low * dx, a[1] + low * dy],
    [a[0] + high * dx, a[1] + high * dy],
  ];
}

function formatNumber(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded).replace("-", "−").replace(".", ",");
}

function squeezeItems(items: DrawItem[], factor: number): DrawItem[] {
  return items.map(item => {
    switch (item.k) {
      case "glyph":
      case "dot":
        return { ...item, x: item.x * factor };
      case "mark":
        return { ...item, x: item.x * factor, w: item.w * factor };
      case "line":
        return { ...item, x1: item.x1 * factor, x2: item.x2 * factor };
      case "poly":
        return { ...item, pts: item.pts.map((value, index) => (index % 2 ? value : value * factor)) };
    }
  });
}

/** Joins neighbouring underline/strike/mark pieces into one stroke each. */
function mergeDecorations(items: DrawItem[]): DrawItem[] {
  const out: DrawItem[] = [];
  for (const item of items) {
    const previous = out[out.length - 1];
    if (
      previous &&
      previous.k === "line" &&
      item.k === "line" &&
      previous.y1 === item.y1 &&
      previous.color === item.color &&
      Math.abs(previous.x2 - item.x1) < 0.75
    ) {
      previous.x2 = item.x2;
      continue;
    }
    if (
      previous &&
      previous.k === "mark" &&
      item.k === "mark" &&
      previous.y === item.y &&
      Math.abs(previous.x + previous.w - item.x) < 0.75
    ) {
      previous.w = item.x + item.w - previous.x;
      continue;
    }
    out.push({ ...item });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Rows and pagination                                                 */
/* ------------------------------------------------------------------ */

interface BlockContext {
  left: number;
  width: number;
  align: Align;
  path: number[];
  frames: number[];
}

interface Frame {
  kind: "box" | "table";
  left: number;
  right: number;
  /** Column borders of a table (x positions, first = left, last = right). */
  cols: number[];
}

export interface Row {
  /** Relative to the row's first baseline (y = 0); x already absolute. */
  items: DrawItem[];
  ascent: number;
  descent: number;
  /** Additional writing lines inside the row (0 for a normal text row). */
  span: number;
  /** Block path (indices from the top level down to the block). */
  path: number[];
  /** Range of atoms/lines/rows of the leaf block this row covers. */
  from: number;
  to: number;
  frames?: number[];
  /** Blank writing lines before this row unless it starts a page. */
  gapBefore?: number;
  pageBreak?: boolean;
  tableRow?: boolean;
  /** Generated label row (task title) that has no source content. */
  header?: boolean;
  /** Headings and task titles are never left alone at the bottom of a page. */
  keepWithNext?: boolean;
}

export interface PlacedRow {
  row: Row;
  /** Index of the writing line of the row's first baseline. */
  line: number;
}

export interface LaidPage {
  rows: PlacedRow[];
  items: DrawItem[];
  /** True if a single row was taller than the page and had to be cut. */
  clipped: boolean;
}

export interface DocumentLayout {
  pages: LaidPage[];
  rows: Row[];
  frames: Frame[];
}

/** Writing-line distance tolerance so rounding never adds a line. */
const EPS = 0.08;
/** Descenders may reach this far into the next line without moving it. */
const DESCENDER_ROOM = 0.32;

function gapLines(previous: Row, next: Row, L: number, fontSize = 0): number {
  // Plain text rows may let descenders reach into the next line, as in real
  // handwriting. Rows with taller content (exponents, fractions, roots, big
  // headings) must clear the row above completely.
  const tall =
    fontSize > 0 &&
    (next.ascent > fontSize * ASCENT * 1.08 || previous.descent > fontSize * DESCENT * 1.08);
  // Entering or leaving a box or table: its frame line runs between the two
  // rows, so neither may reach into the other.
  const frameEdge = (previous.frames ?? []).join(",") !== (next.frames ?? []).join(",");
  const needed = frameEdge
    ? previous.descent + next.ascent + L * 0.3
    : tall
    ? previous.descent + next.ascent + L * 0.1
    : Math.max(0, previous.descent - DESCENDER_ROOM * L) + next.ascent;
  return Math.max(1, Math.ceil(needed / L - EPS)) + (next.gapBefore ?? 0);
}

function firstLine(row: Row, L: number): number {
  return Math.max(0, Math.ceil(row.ascent / L - 0.9 - EPS));
}

/**
 * Lays out blocks and distributes their rows over pages. Every page has the
 * same writing grid. A page always takes at least one row, so oversized
 * content can never loop forever.
 */
export function layoutDocument(
  blocks: Block[],
  env: LayoutEnv,
  grid: WritingGrid,
  maxPages = Number.POSITIVE_INFINITY
): DocumentLayout | null {
  const engine = new Engine({ ...env, lineSpacing: grid.lineSpacing });
  engine.maxHeight = grid.lineSpacing * Math.max(1, grid.lineCount - 1);
  const rows = engine.blocks(blocks, {
    left: grid.left,
    width: grid.width,
    align: env.align,
    path: [],
    frames: [],
  });
  const L = grid.lineSpacing;
  const pages: LaidPage[] = [];
  let current: PlacedRow[] = [];
  let lastLine = -1;
  let clipped = false;
  let endsWithBreak = false;
  const close = () => {
    pages.push({ rows: current, items: [], clipped });
    current = [];
    lastLine = -1;
    clipped = false;
  };
  for (const [index, row] of rows.entries()) {
    endsWithBreak = Boolean(row.pageBreak);
    if (row.pageBreak) {
      current.push({ row, line: Math.max(0, lastLine) });
      close();
      if (pages.length > maxPages) return null;
      continue;
    }
    const previous = current[current.length - 1]?.row;
    let line = previous && !previous.pageBreak ? lastLine + gapLines(previous, row, L, env.fontSize) : firstLine(row, L);
    // A heading or task title stays with the first row of its content.
    const next = rows[index + 1];
    const orphan =
      row.keepWithNext &&
      next &&
      !next.pageBreak &&
      current.length > 0 &&
      line + row.span + gapLines(row, next, L, env.fontSize) + next.span > grid.lineCount - 1;
    if (current.length && (orphan || line + row.span > grid.lineCount - 1)) {
      close();
      if (pages.length > maxPages) return null;
      line = firstLine(row, L);
    }
    if (line + row.span > grid.lineCount - 1) clipped = true;
    current.push({ row, line });
    lastLine = line + row.span;
  }
  // A page break at the very end opens an empty page.
  if (current.length || !pages.length || endsWithBreak) close();
  if (pages.length > maxPages) return null;
  for (const page of pages) page.items = pageItems(page, engine.frames, grid);
  return { pages, rows, frames: engine.frames };
}

function pageItems(page: LaidPage, frames: Frame[], grid: WritingGrid): DrawItem[] {
  const L = grid.lineSpacing;
  const items: DrawItem[] = [];
  const marks: DrawItem[] = [];
  const baseline = (line: number) => grid.firstBaseline + line * L;
  const extents = new Map<number, { top: number; bottom: number; rows: Array<{ top: number; bottom: number }> }>();
  for (const placed of page.rows) {
    const y = baseline(placed.line);
    for (const item of shiftItems(placed.row.items, 0, y)) (item.k === "mark" ? marks : items).push(item);
    const top = y - placed.row.ascent;
    const bottom = baseline(placed.line + placed.row.span) + placed.row.descent;
    for (const id of placed.row.frames ?? []) {
      const extent = extents.get(id) ?? { top, bottom, rows: [] };
      extent.top = Math.min(extent.top, top);
      extent.bottom = Math.max(extent.bottom, bottom);
      if (placed.row.tableRow && frames[id].kind === "table") extent.rows.push({ top, bottom });
      extents.set(id, extent);
    }
  }
  const pen = Math.max(0.8, L * 0.05);
  for (const [id, extent] of extents) {
    const frame = frames[id];
    const color = "#5d6661";
    if (frame.kind === "box") {
      const top = extent.top - L * 0.12;
      const bottom = extent.bottom + L * 0.08;
      items.push({
        k: "poly",
        pts: [frame.left, top, frame.right, top, frame.right, bottom, frame.left, bottom],
        w: pen,
        color,
        closed: true,
      });
      continue;
    }
    // Table: borders between rows sit halfway between neighbouring rows.
    const rows = extent.rows;
    if (!rows.length) continue;
    const lines = [rows[0].top];
    for (let index = 1; index < rows.length; index += 1)
      lines.push((rows[index - 1].bottom + rows[index].top) / 2);
    lines.push(rows[rows.length - 1].bottom);
    for (const y of lines)
      items.push({ k: "line", x1: frame.left, y1: y, x2: frame.right, y2: y, w: pen, color });
    for (const x of frame.cols)
      items.push({ k: "line", x1: x, y1: lines[0], x2: x, y2: lines[lines.length - 1], w: pen, color });
  }
  return [...marks, ...items];
}

/* ------------------------------------------------------------------ */
/* Page chunks                                                         */
/* ------------------------------------------------------------------ */

/** The part of an inline list between two atom positions. */
export function sliceInlines(nodes: Inline[], from: number, to: number): Inline[] {
  const out: Inline[] = [];
  let position = 0;
  for (const node of nodes) {
    if (position >= to) break;
    const count = node.t === "text" ? Array.from(node.v).length : node.t === "style" ? atomCount(node.c) : 1;
    const start = position;
    const end = position + count;
    position = end;
    if (end <= from) continue;
    if (node.t === "text") {
      const characters = Array.from(node.v);
      const piece = characters.slice(Math.max(0, from - start), Math.min(count, to - start)).join("");
      if (piece) out.push({ t: "text", v: piece });
    } else if (node.t === "style") {
      const inner = sliceInlines(node.c, Math.max(0, from - start), Math.min(count, to - start));
      if (inner.length) out.push({ ...node, c: inner });
    } else out.push(node);
  }
  return out;
}

/**
 * Builds the blocks that belong to a set of consecutive rows. The result,
 * serialized, is the page's own SF text; laid out again it produces exactly
 * the same rows.
 */
export function sliceBlocks(blocks: Block[], rows: Row[], firstRowOf: (path: string) => Row | undefined, depth = 0): Block[] {
  const out: Block[] = [];
  let index = 0;
  while (index < rows.length) {
    const blockIndex = rows[index].path[depth];
    let end = index;
    while (end < rows.length && rows[end].path[depth] === blockIndex) end += 1;
    const group = rows.slice(index, end);
    index = end;
    const block = blocks[blockIndex];
    if (!block) continue;
    const isLeaf = (row: Row) => row.path.length === depth + 1;
    switch (block.t) {
      case "p":
      case "h": {
        const from = group[0].from;
        const to = group[group.length - 1].to;
        const c = sliceInlines(block.c, from, to);
        // A trailing hard break would add an empty line after the chunk.
        while (c.length && c[c.length - 1].t === "br") c.pop();
        out.push({ ...block, c });
        break;
      }
      case "eq":
        out.push({ ...block, lines: block.lines.slice(group[0].from, group[group.length - 1].to) });
        break;
      case "table":
        out.push({ ...block, rows: block.rows.slice(group[0].from, group[group.length - 1].to) });
        break;
      case "space":
        out.push({ ...block, lines: group.length });
        break;
      case "pagebreak":
        break;
      case "align":
      case "box":
        out.push({ ...block, c: sliceBlocks(block.c, group.filter(row => !isLeaf(row)), firstRowOf, depth + 1) });
        break;
      case "task": {
        const content = group.filter(row => !row.header && !isLeaf(row));
        const head = group.some(row => row.header);
        const first = firstRowOf(keyOf(group[0].path.slice(0, depth + 1)));
        const startsHere = head || first === group[0];
        out.push({
          ...block,
          cont: startsHere ? block.cont : true,
          c: sliceBlocks(block.c, content, firstRowOf, depth + 1),
        });
        break;
      }
      case "list": {
        const items: typeof block.items = [];
        let position = 0;
        const inner = group.filter(row => !isLeaf(row));
        let firstItem = -1;
        while (position < inner.length) {
          const itemIndex = inner[position].path[depth + 1];
          let stop = position;
          while (stop < inner.length && inner[stop].path[depth + 1] === itemIndex) stop += 1;
          const itemRows = inner.slice(position, stop);
          position = stop;
          const item = block.items[itemIndex];
          if (!item) continue;
          if (firstItem < 0) firstItem = itemIndex;
          const startsHere = firstRowOf(keyOf([...itemRows[0].path.slice(0, depth + 2)])) === itemRows[0];
          const content = itemRows.filter(row => row.path.length > depth + 2);
          items.push({
            c: sliceBlocks(item.c, content, firstRowOf, depth + 2),
            ...(item.cont || !startsHere ? { cont: true } : {}),
          });
        }
        out.push({ ...block, start: block.start + Math.max(0, firstItem), items });
        break;
      }
      default:
        out.push(block);
    }
  }
  return out;
}

export function keyOf(path: number[]): string {
  return path.join(".");
}

/** Index of the first row of every block path prefix. */
export function firstRowIndex(rows: Row[]): (path: string) => Row | undefined {
  const map = new Map<string, Row>();
  for (const row of rows)
    for (let depth = 1; depth <= row.path.length; depth += 1) {
      const key = keyOf(row.path.slice(0, depth));
      if (!map.has(key)) map.set(key, row);
    }
  return key => map.get(key);
}
