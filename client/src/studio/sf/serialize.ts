/**
 * Writes typed SF nodes back as SF text. Used for the per-page chunks a
 * document is split into, so each page stores exactly its own content.
 * parseSf(serializeSf(blocks)) yields the same blocks again.
 */
import { SF_VERSION, type Block, type CoordItem, type Inline } from "./ast";

/** Escapes text so it cannot be read as markup. */
export function escapeText(value: string): string {
  return value.replace(/\\\]\]/g, "\\\\]]").replace(/\[\[/g, "\\[[");
}

function attr(value: string | number): string {
  return `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function plainOnly(nodes: Inline[]): string | null {
  let text = "";
  for (const node of nodes) {
    if (node.t !== "text") return null;
    text += node.v;
  }
  return /["\\\n]|\[\[/.test(text) ? null : text;
}

const STYLE_NAMES = {
  bold: "BOLD",
  italic: "ITALIC",
  underline: "UNDERLINE",
  strike: "STRIKE",
  mark: "MARK",
  color: "COLOR",
  small: "SMALL",
  large: "LARGE",
} as const;

export function serializeInlines(nodes: Inline[]): string {
  return nodes.map(serializeInline).join("");
}

function serializeInline(node: Inline): string {
  switch (node.t) {
    case "text":
      return escapeText(node.v);
    case "br":
      return "\n";
    case "style": {
      const name = STYLE_NAMES[node.s];
      const head = node.s === "color" ? `${name} value=${attr(node.color ?? "")}` : name;
      return `[[SF:${head}]]${serializeInlines(node.c)}[[/SF:${name}]]`;
    }
    case "frac":
      return `[[SF:FRAC]][[SF:NUM]]${serializeInlines(node.num)}[[/SF:NUM]][[SF:DEN]]${serializeInlines(node.den)}[[/SF:DEN]][[/SF:FRAC]]`;
    case "root": {
      if (!node.n) return `[[SF:SQRT]]${serializeInlines(node.c)}[[/SF:SQRT]]`;
      const index = plainOnly(node.n) ?? "";
      return `[[SF:ROOT n=${attr(index)}]]${serializeInlines(node.c)}[[/SF:ROOT]]`;
    }
    case "sup":
      return `[[SF:SUP]]${serializeInlines(node.c)}[[/SF:SUP]]`;
    case "sub":
      return `[[SF:SUB]]${serializeInlines(node.c)}[[/SF:SUB]]`;
    case "bigop": {
      const name = node.op === "sum" ? "SUM" : node.op === "prod" ? "PROD" : "INT";
      return `[[SF:${name}]][[SF:FROM]]${serializeInlines(node.from)}[[/SF:FROM]][[SF:TO]]${serializeInlines(node.to)}[[/SF:TO]][[/SF:${name}]]`;
    }
    case "over": {
      const name = node.arrow ? "VEC" : "OVERLINE";
      return `[[SF:${name}]]${serializeInlines(node.c)}[[/SF:${name}]]`;
    }
    case "check":
      return `[[SF:CHECKBOX checked=${node.checked ? "yes" : "no"}/]]`;
    case "gap":
      return `[[SF:GAP width=${attr(node.width)}/]]`;
  }
}

function alignAttr(align?: string): string {
  return align ? ` align=${align}` : "";
}

function coordItem(item: CoordItem): string {
  const extra = (label?: string, color?: string) =>
    `${label ? ` label=${attr(label)}` : ""}${color ? ` color=${attr(color)}` : ""}`;
  switch (item.t) {
    case "plot":
      return `[[SF:PLOT f=${attr(item.f)}${item.from !== undefined ? ` from=${attr(item.from)}` : ""}${item.to !== undefined ? ` to=${attr(item.to)}` : ""}${extra(item.label, item.color)}/]]`;
    case "point":
      return `[[SF:POINT x=${attr(item.x)} y=${attr(item.y)}${extra(item.label, item.color)}/]]`;
    case "seg":
      return `[[SF:${item.extend ? "LINE" : "SEGMENT"} from=${attr(item.a.join("|"))} to=${attr(item.b.join("|"))}${item.arrow ? " arrow=yes" : ""}${extra(item.label, item.color)}/]]`;
  }
}

export function serializeBlock(block: Block): string {
  switch (block.t) {
    case "p":
      return `[[SF:P${alignAttr(block.align)}]]${serializeInlines(block.c)}[[/SF:P]]`;
    case "h":
      return `[[SF:H${block.level}${alignAttr(block.align)}]]${serializeInlines(block.c)}[[/SF:H${block.level}]]`;
    case "list": {
      const name = block.ordered ? "NUMLIST" : "LIST";
      const items = block.items
        .map(
          item =>
            `[[SF:ITEM${item.cont ? " cont=yes" : ""}]]${serializeBlocks(item.c)}[[/SF:ITEM]]`
        )
        .join("\n");
      return `[[SF:${name}${block.ordered ? ` start=${block.start}` : ""}]]\n${items}\n[[/SF:${name}]]`;
    }
    case "task":
      return `[[SF:TASK number=${block.number}${block.label ? ` label=${attr(block.label)}` : ""}${block.cont ? " cont=yes" : ""}]]\n${serializeBlocks(block.c)}\n[[/SF:TASK]]`;
    case "box":
      return `[[SF:BOX]]\n${serializeBlocks(block.c)}\n[[/SF:BOX]]`;
    case "align":
      return `[[SF:ALIGN value=${block.align}]]\n${serializeBlocks(block.c)}\n[[/SF:ALIGN]]`;
    case "eq":
      return `[[SF:EQ${alignAttr(block.align)}]]${block.lines.map(serializeInlines).join("\n")}[[/SF:EQ]]`;
    case "table": {
      const rows = block.rows
        .map(
          row =>
            `[[SF:ROW]]${row.map(cell => `[[SF:CELL]]${serializeInlines(cell)}[[/SF:CELL]]`).join("")}[[/SF:ROW]]`
        )
        .join("\n");
      return `[[SF:TABLE${block.header ? " header=yes" : ""}]]\n${rows}\n[[/SF:TABLE]]`;
    }
    case "numberline":
      return `[[SF:NUMBERLINE from=${attr(block.from)} to=${attr(block.to)} step=${attr(block.step)}${block.points.length ? ` points=${attr(block.points.map(point => (point.label ? `${point.x}:${point.label}` : String(point.x))).join(","))}` : ""}/]]`;
    case "coord":
      return `[[SF:COORD x=${attr(block.x.join(".."))} y=${attr(block.y.join(".."))} stepx=${attr(block.step[0])} stepy=${attr(block.step[1])} grid=${block.grid ? "yes" : "no"}${block.height ? ` height=${block.height}` : ""}]]${block.items.map(coordItem).join("")}[[/SF:COORD]]`;
    case "space":
      return `[[SF:SPACE lines=${block.lines}/]]`;
    case "rule":
      return "[[SF:RULE/]]";
    case "pagebreak":
      return "[[SF:PAGEBREAK/]]";
  }
}

export function serializeBlocks(blocks: Block[]): string {
  return blocks.map(serializeBlock).join("\n");
}

/** SF text for a page chunk; marked with the version so it is always read as SF. */
export function serializeDocument(blocks: Block[]): string {
  return `[[SF:DOC version=${SF_VERSION}]]\n${serializeBlocks(blocks)}\n[[/SF:DOC]]`;
}
