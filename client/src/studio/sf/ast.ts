/**
 * Typed document model of the Scriptly Format (SF). The parser turns SF text
 * into these nodes, the layout engine places them on paper and the serializer
 * writes them back as SF text (used for the per-page chunks of a document).
 */

export const SF_VERSION = "1.1";

export type Align = "left" | "center" | "right";

export type StyleKind =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "mark"
  | "color"
  | "small"
  | "large";

export type Inline =
  | { t: "text"; v: string }
  | { t: "style"; s: StyleKind; color?: string; c: Inline[] }
  | { t: "br" }
  | { t: "frac"; num: Inline[]; den: Inline[] }
  | { t: "root"; n?: Inline[]; c: Inline[] }
  | { t: "sup"; c: Inline[] }
  | { t: "sub"; c: Inline[] }
  | { t: "bigop"; op: "sum" | "prod" | "int"; from: Inline[]; to: Inline[] }
  | { t: "over"; arrow: boolean; c: Inline[] }
  | { t: "check"; checked: boolean }
  | { t: "gap"; width: number };

export interface ListItem {
  c: Block[];
  /** Continues an item from the previous page: no bullet or number. */
  cont?: boolean;
}

export type CoordItem =
  | {
      t: "plot";
      f: string;
      label?: string;
      color?: string;
      from?: number;
      to?: number;
    }
  | { t: "point"; x: number; y: number; label?: string; color?: string }
  | {
      t: "seg";
      a: [number, number];
      b: [number, number];
      label?: string;
      arrow?: boolean;
      /** A straight line through a and b, drawn across the whole frame. */
      extend?: boolean;
      color?: string;
    };

export interface NumberLinePoint {
  x: number;
  label?: string;
}

export type Block =
  | { t: "p"; align?: Align; c: Inline[] }
  | { t: "h"; level: 1 | 2 | 3; align?: Align; c: Inline[] }
  | {
      t: "list";
      ordered: boolean;
      start: number;
      items: ListItem[];
    }
  | {
      t: "task";
      number: number;
      label?: string;
      cont?: boolean;
      c: Block[];
    }
  | { t: "box"; c: Block[] }
  | { t: "align"; align: Align; c: Block[] }
  | { t: "eq"; align?: Align; lines: Inline[][] }
  | { t: "table"; header: boolean; rows: Inline[][][] }
  | {
      t: "numberline";
      from: number;
      to: number;
      step: number;
      points: NumberLinePoint[];
    }
  | {
      t: "coord";
      x: [number, number];
      y: [number, number];
      step: [number, number];
      grid: boolean;
      /** Height in writing lines; computed when omitted. */
      height?: number;
      items: CoordItem[];
    }
  | { t: "space"; lines: number }
  | { t: "rule" }
  | { t: "pagebreak" };

export interface SfDiagnostic {
  /** "info" marks automatic repairs that need no action. */
  severity: "error" | "warning" | "info";
  message: string;
  line: number;
  column: number;
}

export interface SfDocument {
  blocks: Block[];
  diagnostics: SfDiagnostic[];
  /** True if the text used any SF markup at all. */
  isSf: boolean;
  version?: string;
}
