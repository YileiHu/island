import type { DataIssueReason } from "../shared/models";

export function issueKind(reason: DataIssueReason): DataIssueReason {
  switch (reason) {
    case "access": case "io": return "unreadable";
    case "size": case "digest": return "changed";
    case "format": return "invalid";
    default: return reason;
  }
}

/** Compact surfaces use the normalized category. Details can still show the raw reason. */
export function issueDisplayReason(reason: DataIssueReason): DataIssueReason {
  return issueKind(reason);
}

export function readIssue(error: unknown): DataIssueReason {
  const message = String(error);
  if (/VAULT_LOCKED|DIARY_LOCKED/.test(message)) return "locked";
  if (/ROOT_UNAVAILABLE|VAULT_NOT_FOUND|STALE_GALLERY|MEDIA_OFFLINE|PDF_REPO_NOT_SET/.test(message)) return "offline";
  if (/ROOT_LINK|INVALID_SEGMENT|OUTSIDE_VAULT/.test(message)) return "unsafe";
  if (/ENOENT|no such file|CANVAS_MISSING|NOTE_MISSING/i.test(message)) return "missing";
  if (/EACCES|EPERM/.test(message)) return "access";
  if (/UNSUPPORTED_COLLECTIONS/.test(message)) return "unsupported";
  if (/INVALID_COLLECTIONS|SyntaxError/.test(message)) return "invalid";
  if (/STALE_MEMBERSHIP|IMPORT_BUSY|PDF_SCAN_INCOMPLETE/.test(message)) return "incomplete";
  return "unreadable";
}

/** Issue surfaces stay monochrome; semantic color is reserved for blocking errors and destructive actions. */
export function issueTone(_reason: DataIssueReason) {
  return "text-tertiary";
}
