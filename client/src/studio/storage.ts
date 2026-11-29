import { openDB, type IDBPDatabase } from "idb";
import type { StudioData } from "./types";

/**
 * Local persistence in IndexedDB. The whole workspace lives under one key, so a
 * write either replaces it completely or leaves the previous state untouched.
 * Backup validation lives in `backup.ts` and is only loaded where it is needed.
 */
let database: Promise<IDBPDatabase> | undefined;

function db() {
  if (!database) {
    const opening: Promise<IDBPDatabase> = openDB("scriptly-studio", 1, {
      upgrade(database) {
        database.createObjectStore("workspace");
      },
      // Another tab wants a newer schema: let it proceed and reconnect later.
      blocking() {
        database = undefined;
        void opening.then(connection => connection.close()).catch(() => {});
      },
      // The browser closed the connection unexpectedly (storage cleared, crash).
      terminated() {
        database = undefined;
      },
    });
    database = opening.catch(error => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

/** Errors after which a fresh connection is worth one more attempt. */
function isConnectionError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    ["InvalidStateError", "TransactionInactiveError", "UnknownError"].includes(
      error.name
    )
  );
}

async function withConnection<T>(
  action: (connection: IDBPDatabase) => Promise<T>
): Promise<T> {
  try {
    return await action(await db());
  } catch (error) {
    if (!isConnectionError(error)) throw error;
    database = undefined;
    return action(await db());
  }
}

/**
 * Repairs structural gaps of older or partially written workspaces without
 * dropping anything. A stored value that is not a workspace at all is reported
 * as an error, so it is never silently overwritten by an empty one.
 */
export function normalizeWorkspace(value: unknown): StudioData | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value))
    throw new Error("Der gespeicherte Arbeitsbereich ist beschädigt.");
  const raw = value as Partial<StudioData>;
  const documents = Array.isArray(raw.documents) ? raw.documents : [];
  const fonts = Array.isArray(raw.fonts) ? raw.fonts : [];
  return {
    documents: documents
      .filter(document => document && typeof document === "object")
      .map(document => ({
        ...document,
        pages: Array.isArray(document.pages)
          ? document.pages
              .filter(page => page && typeof page === "object")
              .map(page => ({
                ...page,
                elements: Array.isArray(page.elements) ? page.elements : [],
              }))
          : [],
      })),
    fonts: fonts
      .filter(font => font && typeof font === "object")
      .map(font => ({
        ...font,
        glyphs:
          font.glyphs && typeof font.glyphs === "object" ? font.glyphs : {},
      })),
    templates: Array.isArray(raw.templates) ? raw.templates : [],
  };
}

export async function readWorkspace(): Promise<StudioData | undefined> {
  return normalizeWorkspace(
    await withConnection(connection => connection.get("workspace", "data"))
  );
}

export async function writeWorkspace(data: StudioData): Promise<void> {
  await withConnection(connection => connection.put("workspace", data, "data"));
}

export type StorageErrorKind = "quota" | "unavailable" | "unknown";

/** Sorts a storage failure into something a person can act on. */
export function storageErrorKind(error: unknown): StorageErrorKind {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  if (name === "QuotaExceededError") return "quota";
  if (
    [
      "InvalidStateError",
      "SecurityError",
      "NotFoundError",
      "VersionError",
    ].includes(name)
  )
    return "unavailable";
  return "unknown";
}
