import { z } from "zod";
import type { StudioData } from "./types";

/**
 * Versioned JSON backups. Validation is strict about structure and values, so a
 * damaged or foreign file is rejected before anything local is replaced. The
 * limits are deliberately above what the app itself can produce: a backup made
 * by Scriptly Studio must always be restorable again.
 */
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const finite = z.number().finite();
const paper = z.object({
  type: z.enum([
    "blank",
    "lined",
    "grid",
    "dotted",
    "cornell",
    "todo",
    "weekly",
    "daily",
    "study",
    "journal",
    "custom",
    "image",
  ]),
  format: z.enum(["A4", "A5", "Letter", "custom"]),
  width: finite.min(50).max(600),
  height: finite.min(50).max(600),
  orientation: z.enum(["portrait", "landscape"]),
  color,
  lineColor: color,
  spacing: finite.min(2).max(40),
  lineWidth: finite.min(0.05).max(2),
  margin: finite.min(0).max(80),
  header: z.string().max(200),
  footer: z.string().max(200),
  border: z.boolean(),
  texture: z.boolean(),
  pageNumbers: z.boolean(),
  background: z
    .string()
    .max(12000000)
    .regex(
      /^(data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+|\/papers\/[a-z0-9-]+\.(jpg|png|webp))$/
    )
    .optional(),
  textLayout: z
    .object({
      firstLine: finite.min(0).max(600),
      lineSpacing: finite.min(1).max(60),
      insetLeft: finite.min(0).max(300),
      insetRight: finite.min(0).max(300),
    })
    .optional(),
});
const element = z.object({
  id: z.string().max(100),
  type: z.enum([
    "text",
    "image",
    "rectangle",
    "ellipse",
    "line",
    "arrow",
    "checkbox",
    "highlight",
  ]),
  x: finite.min(-3000).max(3000),
  y: finite.min(-3000).max(3000),
  width: finite.min(1).max(3000),
  height: finite.min(1).max(5000),
  rotation: finite.min(-360).max(360),
  text: z.string().max(100000),
  fontId: z.string().max(100),
  fontSize: finite.min(1).max(300),
  color,
  bold: z.boolean(),
  italic: z.boolean(),
  align: z.enum(["left", "center", "right"]),
  // Wide sheet lines with small text need large factors.
  lineHeight: finite.min(0.5).max(20),
  letterSpacing: finite.min(-10).max(50),
  paragraphSpacing: finite.min(0).max(100),
  src: z
    .string()
    .max(8000000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
    .optional(),
  checked: z.boolean().optional(),
  locked: z.boolean().optional(),
  wordSpacing: finite.min(-50).max(200).optional(),
  widthScale: finite.min(30).max(300).optional(),
  slant: finite.min(-45).max(45).optional(),
  lineSpacing: finite.min(1).max(1000).optional(),
  firstBaseline: finite.min(-3000).max(5000).optional(),
  lines: z.number().int().min(1).max(2000).optional(),
});
const source = z.object({
  text: z.string().max(100000),
  fontId: z.string().max(100),
  color,
  fontSize: finite.min(1).max(300),
  align: z.enum(["left", "center", "right"]),
  paper,
  fontStamp: finite.optional(),
});
const stamp = finite.min(0);
const fontSettings = z.object({
  spacing: finite.min(-200).max(500),
  wordSpacing: finite.min(0).max(1000),
  width: finite.min(30).max(200),
  slant: finite.min(-45).max(45),
  baseline: finite.min(200).max(360),
  smoothness: finite.min(0).max(100),
  variation: finite.min(0).max(100),
  size: finite.min(30).max(200),
});
const stroke = z.object({
  // Up to 1.5 mm "Dicke" (about 81 drawing units) plus headroom.
  width: finite.min(0.5).max(120),
  points: z
    .array(
      z.object({
        x: finite.min(-100).max(500),
        y: finite.min(-100).max(500),
        pressure: finite.min(0).max(1).optional(),
      })
    )
    .max(200000),
});
const schema = z.object({
  documents: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().min(1).max(100),
        pages: z
          .array(
            z.object({
              id: z.string(),
              paper,
              elements: z.array(element).max(5000),
            })
          )
          .min(1)
          .max(2000),
        createdAt: stamp,
        updatedAt: stamp,
        favorite: z.boolean(),
        source: source.optional(),
      })
    )
    .max(10000),
  fonts: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().min(1).max(100),
        glyphs: z.record(
          z.string().min(1).max(2),
          z.object({ variants: z.array(z.array(stroke).max(5000)).max(3) })
        ),
        settings: fontSettings,
        createdAt: stamp,
        updatedAt: stamp,
      })
    )
    .max(1000),
  templates: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().min(1).max(100),
        paper,
        favorite: z.boolean(),
        builtIn: z.boolean().optional(),
      })
    )
    .max(1000),
});

export const BACKUP_MAX_BYTES = 30 * 1024 * 1024;

export function validateBackup(value: unknown): StudioData {
  const envelope = z
    .object({
      version: z.literal(1),
      application: z.literal("Scriptly Studio"),
      data: schema,
    })
    .parse(value);
  return envelope.data as StudioData;
}

export function backupJson(data: StudioData): string {
  return JSON.stringify(
    { version: 1, application: "Scriptly Studio", data },
    null,
    2
  );
}

/**
 * Checks that the current workspace would be accepted again on restore.
 * Returns a short German description of the first problem, or null.
 */
export function backupProblem(data: StudioData): string | null {
  const result = schema.safeParse(data);
  if (result.success) return null;
  const issue = result.error.issues[0];
  const path = issue?.path ?? [];
  const where: string[] = [];
  const docIndex = path[0] === "documents" ? Number(path[1]) : NaN;
  if (Number.isInteger(docIndex)) {
    const title = data.documents[docIndex]?.title;
    where.push(`Dokument „${title || docIndex + 1}“`);
    if (path[2] === "pages" && Number.isInteger(Number(path[3])))
      where.push(`Seite ${Number(path[3]) + 1}`);
  } else if (path[0] === "fonts" && Number.isInteger(Number(path[1]))) {
    where.push(`Schrift „${data.fonts[Number(path[1])]?.name ?? ""}“`);
  } else if (path[0] === "templates" && Number.isInteger(Number(path[1]))) {
    where.push(`Vorlage „${data.templates[Number(path[1])]?.name ?? ""}“`);
  }
  const field = path.length ? String(path[path.length - 1]) : "";
  return [...where, field && `Feld „${field}“`].filter(Boolean).join(", ");
}

export function backupFileName(date = new Date()): string {
  return `Scriptly-Sicherung-${date.toISOString().slice(0, 10)}.json`;
}

export {
  BACKUP_REMINDER_DAYS,
  backupIsDue,
  lastBackupAt,
  rememberBackup,
} from "./backup-reminder";
