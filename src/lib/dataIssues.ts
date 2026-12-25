import type { DataIssueKind, DataIssueReason, MaintenanceFailure, SourceState } from "../shared/models";

export function issueKind(reason: DataIssueReason): DataIssueKind | SourceState | MaintenanceFailure {
  switch (reason) {
    case "access": case "io": return "unreadable";
    case "size": case "digest": return "changed";
    case "format": return "invalid";
    default: return reason;
  }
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

export function issueTone(reason: DataIssueReason) {
  switch (issueKind(reason)) {
    case "unreferenced": case "offline": case "locked": case "incomplete": case "unsupported":
      return "text-secondary";
    default: return "text-danger";
  }
}
