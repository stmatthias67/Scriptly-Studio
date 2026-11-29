import type { StudioData } from "./types";

/**
 * Backup reminder state. Kept apart from backup.ts so the overview can show the
 * reminder without loading the validation library at start.
 */
const LAST_BACKUP_KEY = "scriptly-last-backup";

/** When a backup was last downloaded on this device (only a reminder aid). */
export function lastBackupAt(): number | undefined {
  try {
    const value = Number(localStorage.getItem(LAST_BACKUP_KEY));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

export function rememberBackup(at = Date.now()): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(at));
  } catch {
    // The reminder is a convenience; the backup itself was still created.
  }
}

/** Days after which the overview gently suggests a new backup. */
export const BACKUP_REMINDER_DAYS = 14;

export function backupIsDue(
  data: StudioData,
  last = lastBackupAt(),
  now = Date.now()
): boolean {
  const hasWork =
    data.documents.length > 0 ||
    data.fonts.length > 0 ||
    data.templates.some(template => !template.builtIn);
  if (!hasWork) return false;
  if (!last) return true;
  return now - last > BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}
