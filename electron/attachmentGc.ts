// Orphan attachment cleanup: finds images in a vault's attachment folder that
// no note references any more, then moves them to the OS trash.
//
// The diary store is deliberately out of scope: it is a private root with no
// library index, so its notes are not part of a note-vault scan.
//
// Safety model, in order of importance:
//   1. only files inside `<vault>/<attachments_dir>` are considered;
//   2. a file survives if any note mentions its name anywhere (the parser
//      collects every "*.ext" token, so unknown syntax keeps the file);
//   3. files newer than the grace window are skipped — a freshly pasted image
//      may not be saved into its note yet;
//   4. deletion re-runs the scan, so a note edited after the preview wins.
import fs from "fs";
import path from "path";
import { collectImageReferences, isImageFileName, isRemoteImageRef } from "../src/shared/attachmentRefs";
import type {
  AttachmentOrphanFile,
  AttachmentSkipReason,
  AttachmentTrashResult,
  AttachmentVaultScan,
} from "../src/shared/models";

/** Images younger than this are left alone on the first pass. */
export const ATTACHMENT_GRACE_MS = 60 * 60 * 1000;

export interface AttachmentGcDeps {
  /** Absolute attachment folder of a vault. */
  attachmentsDir: (vaultPath: string) => string;
  /** Every `.md` in the vault, excluding nested private roots and the diary. */
  noteFiles: (vaultPath: string) => { path: string; modifiedAt: string }[];
  isPrivate: (vaultPath: string) => boolean;
  isUnlocked: (vaultPath: string) => boolean;
  /** Decrypts when the vault is private; rejects when the note cannot be read. */
  readNote: (vaultPath: string, notePath: string) => Promise<string>;
  trash: (filePath: string) => Promise<void>;
  pathKey: (value: string) => string;
  isInside: (root: string, target: string) => boolean;
  now?: () => number;
}

interface Candidate {
  path: string;
  name: string;
  relPath: string;
  size: number;
  mtimeMs: number;
}

function emptyScan(vaultPath: string, skipped: AttachmentSkipReason = ""): AttachmentVaultScan {
  return { vaultPath, files: [], skippedRecent: 0, noteCount: 0, skipped };
}

async function listCandidates(
  deps: AttachmentGcDeps,
  vaultPath: string,
): Promise<Candidate[]> {
  const dir = deps.attachmentsDir(vaultPath);
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const candidates: Candidate[] = [];
  for (const entry of entries) {
    // Attachment folders are flat; a nested folder is the user's own structure.
    if (!entry.isFile() || !isImageFileName(entry.name)) continue;
    const filePath = path.join(dir, entry.name);
    if (!deps.isInside(vaultPath, filePath)) continue;
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      continue;
    }
    candidates.push({
      path: filePath,
      name: entry.name,
      relPath: path.relative(vaultPath, filePath).split(path.sep).join("/"),
      size: stat.size,
      mtimeMs: stat.mtimeMs,
    });
  }
  return candidates;
}

/**
 * Referenced-by-nothing images for one vault. A vault whose notes cannot all
 * be read reports `skipped: "unreadable"` instead of guessing — one unread
 * note could reference anything.
 */
export async function scanAttachmentOrphans(
  deps: AttachmentGcDeps,
  vaultPath: string,
): Promise<AttachmentVaultScan> {
  if (deps.isPrivate(vaultPath) && !deps.isUnlocked(vaultPath)) {
    return emptyScan(vaultPath, "locked");
  }
  const candidates = await listCandidates(deps, vaultPath);
  if (candidates.length === 0) return emptyScan(vaultPath);

  const notes = deps.noteFiles(vaultPath);
  const keepPaths = new Set<string>();
  const keepNames = new Set<string>();

  for (const note of notes) {
    let content: string;
    try {
      content = await deps.readNote(vaultPath, note.path);
    } catch {
      return emptyScan(vaultPath, "unreadable");
    }
    const refs = collectImageReferences(content);
    for (const name of refs.names) keepNames.add(name);
    const noteDir = path.dirname(note.path);
    for (const ref of refs.refs) {
      // A remote URL never names a vault file; its name is already in the gate.
      if (isRemoteImageRef(ref)) continue;
      const target = ref.replace(/\\/g, "/").replace(/^\/+/, "");
      // Same resolution order the vault-file protocol uses: note folder, then
      // vault root. The name gate covers the basename-scan fallback.
      for (const base of [noteDir, vaultPath]) {
        const resolved = path.resolve(base, target);
        if (deps.isInside(vaultPath, resolved)) keepPaths.add(deps.pathKey(resolved));
      }
    }
  }

  const cutoff = (deps.now ? deps.now() : Date.now()) - ATTACHMENT_GRACE_MS;
  const files: AttachmentOrphanFile[] = [];
  let skippedRecent = 0;
  for (const candidate of candidates) {
    if (keepPaths.has(deps.pathKey(candidate.path))) continue;
    if (keepNames.has(candidate.name.toLowerCase())) continue;
    if (candidate.mtimeMs >= cutoff) {
      skippedRecent += 1;
      continue;
    }
    files.push({
      path: candidate.path,
      name: candidate.name,
      relPath: candidate.relPath,
      size: candidate.size,
      modifiedAt: new Date(candidate.mtimeMs).toISOString(),
    });
  }

  return { vaultPath, files, skippedRecent, noteCount: notes.length, skipped: "" };
}

/**
 * Moves the requested orphans to the OS trash. The scan runs again first: the
 * caller's list only narrows the set, it never widens it.
 */
export async function trashAttachmentOrphans(
  deps: AttachmentGcDeps,
  vaultPath: string,
  paths: string[],
): Promise<AttachmentTrashResult> {
  const scan = await scanAttachmentOrphans(deps, vaultPath);
  if (scan.skipped) throw new Error(`ATTACHMENT_SCAN_${scan.skipped.toUpperCase()}`);

  const allowed = new Map(scan.files.map((file) => [deps.pathKey(file.path), file]));
  const dir = deps.attachmentsDir(vaultPath);
  let trashed = 0;
  let failed = 0;
  let freedBytes = 0;

  for (const filePath of new Set(paths)) {
    const entry = allowed.get(deps.pathKey(filePath));
    if (!entry || !deps.isInside(dir, filePath)) continue;
    try {
      await deps.trash(filePath);
      trashed += 1;
      freedBytes += entry.size;
    } catch {
      failed += 1;
    }
  }

  return { trashed, failed, freedBytes };
}
