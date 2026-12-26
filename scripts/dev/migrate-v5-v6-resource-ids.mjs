#!/usr/bin/env node
// One-time local migration for the current Island data root.
// Adds the Catalog resource identity to notes and updates the root schema.
// Close Island completely before running this script.
// For roots already migrated without idx_notes_vault, append --repair-v6.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(import.meta.url);
if (!process.versions.electron) {
  const repo = path.resolve(path.dirname(SCRIPT), "..", "..");
  const electron = process.platform === "win32"
    ? path.join(repo, "node_modules", "electron", "dist", "electron.exe")
    : path.join(repo, "node_modules", ".bin", "electron");
  const result = spawnSync(electron, [SCRIPT, ...process.argv.slice(2)], {
    stdio: "inherit", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  process.exit(result.status ?? 1);
}

const Database = (await import("better-sqlite3")).default;
const ROOT_SCHEMA = 6;
// Pin the complete schema produced by createRootSchema, as in migrate-v4-v5.
const V5_DIGEST = "1d783f43c0fa6db39f93b3f9672ec0ee7b03d4c0c294e1f9a979afa6a7bccf93";
const V6_MISSING_VAULT_INDEX = "061bc0a5d900def5a41a0cef4bcdbed8f963d23b37507af835a21c272aabb186";
const V6_DIGEST = "dc0b3d02e9415213f89a2e5e766ebbd202a302060d29008bd13642ac29eb5999";
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const target = process.argv[2];
const repair = process.argv[3] === "--repair-v6";
if (!target || process.argv.length !== (repair ? 4 : 3)) {
  throw new Error("usage: node scripts/dev/migrate-v5-v6-resource-ids.mjs <data-root> [--repair-v6]");
}

const root = fs.realpathSync.native(path.resolve(target));
const island = path.join(root, ".island");
const manifestPath = path.join(island, "manifest.json");
const dbPath = path.join(island, "app.db");
const lockPath = path.join(island, "session.lock");
const backups = path.join(island, "backups");
for (const file of [island, backups, manifestPath, dbPath, lockPath, dbPath + "-wal", dbPath + "-shm", dbPath + "-journal"]) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && (stat.isSymbolicLink() || (stat.isFile() && stat.nlink !== 1))) throw new Error("unsafe path");
}

const lock = new Database(lockPath, { fileMustExist: true, timeout: 0 });
let db;
const schemaDigest = database => createHash("sha256")
  .update(JSON.stringify(database.prepare("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name").all()))
  .digest("hex");
function migrateNotes(db) {
    db.exec("ALTER TABLE notes RENAME TO notes_v5");
    db.exec(`CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      resource_id TEXT UNIQUE REFERENCES library_resources(resource_id) ON DELETE SET NULL,
      vault_path TEXT NOT NULL DEFAULT '',
      path TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      modified_at TEXT NOT NULL
    )`);
    db.exec(`INSERT INTO notes(id,vault_path,path,title,content,tags,modified_at)
      SELECT id,vault_path,path,title,content,tags,modified_at FROM notes_v5`);
    db.exec("DROP TABLE notes_v5");
    db.exec("CREATE INDEX IF NOT EXISTS idx_notes_modified ON notes(modified_at DESC)");
    db.exec("CREATE INDEX IF NOT EXISTS idx_notes_resource ON notes(resource_id)");

    const raw = db.prepare("SELECT value FROM settings WHERE key='vault_paths'").pluck().get() || "[]";
    const entries = JSON.parse(raw);
    const byDirectory = new Map(entries.map(row => [row.directory, row.id]));
    const rows = db.prepare("SELECT id,vault_path,path FROM notes").all();
    const update = db.prepare("UPDATE notes SET resource_id=? WHERE id=?");
    const find = db.prepare(`SELECT r.resource_id
      FROM library_resources r JOIN library_local_files f
        ON f.resource_id=r.resource_id AND f.repo_id=r.repo_id
      WHERE r.repo_id=? AND r.lifecycle='active' AND f.availability='present' AND f.relative_path=?`);
    let linked = 0;
    for (const row of rows) {
      const directory = String(row.vault_path).replace(/^Notes\//, "");
      const repoId = byDirectory.get(directory);
      const relative = String(row.path).slice(String(row.vault_path).length + 1);
      const resourceId = repoId ? find.pluck().get(repoId, relative) : null;
      update.run(resourceId || null, row.id);
      if (resourceId) linked++;
    }
    db.prepare("INSERT INTO library_migrations(version,migration_id,completed_at,source_version,counts_json,mapping_digest) VALUES(?,?,datetime('now'),?,?,?)")
      .run(ROOT_SCHEMA, randomUUID(), 5, JSON.stringify({ notes: rows.length, linked }), createHash("sha256").update(`${rows.length}:${linked}`).digest("hex"));
}

function checkDatabase(db, id, version, digest) {
  const row = db.prepare("SELECT dataset_id, schema_version, digest FROM root_identity WHERE id=1").get();
  if (row?.dataset_id !== id || row.schema_version !== version || row.digest !== digest || schemaDigest(db) !== digest) {
    throw new Error(`unexpected v${version} identity or schema`);
  }
  if (db.pragma("journal_mode", { simple: true }) !== "wal" ||
      db.pragma("integrity_check", { simple: true }) !== "ok" || db.pragma("foreign_key_check").length) {
    throw new Error("database integrity or journal mode check failed");
  }
}

try {
  lock.exec("BEGIN EXCLUSIVE");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const from = repair ? 6 : 5;
  if (manifest.format !== "island" || manifest.status !== "ready" || !UUID.test(manifest.id) ||
      !manifest.createdBy || typeof manifest.createdBy !== "string" || manifest.version !== from) {
    throw new Error(`expected a ready v${from} root`);
  }
  db = new Database(dbPath, { fileMustExist: true });
  checkDatabase(db, manifest.id, from, repair ? V6_MISSING_VAULT_INDEX : V5_DIGEST);
  if (db.pragma("wal_checkpoint(TRUNCATE)", { simple: true }) !== 0) throw new Error("database busy");
  fs.mkdirSync(backups, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(backups, (repair ? "v6-vault-index-" : "v5-v6-") + stamp);
  fs.mkdirSync(backupDir);
  for (const file of [dbPath, manifestPath]) {
    const copy = path.join(backupDir, path.basename(file));
    fs.copyFileSync(file, copy, fs.constants.COPYFILE_EXCL);
    if (!fs.readFileSync(file).equals(fs.readFileSync(copy))) throw new Error("backup mismatch");
  }
  console.log("Backup written to", backupDir);
  if (!repair) db.pragma("foreign_keys = OFF");
  db.transaction(() => {
    if (!repair) migrateNotes(db);
    db.exec("CREATE INDEX idx_notes_vault ON notes(vault_path)");
    if (schemaDigest(db) !== V6_DIGEST) throw new Error("unexpected target schema");
    db.prepare("UPDATE root_identity SET schema_version=?, digest=? WHERE id=1").run(ROOT_SCHEMA, V6_DIGEST);
    checkDatabase(db, manifest.id, ROOT_SCHEMA, V6_DIGEST);
  }).immediate();
  db.pragma("foreign_keys = ON");
  checkDatabase(db, manifest.id, ROOT_SCHEMA, V6_DIGEST);
  if (!repair) {
    const temp = `${manifestPath}.${randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ ...manifest, version: ROOT_SCHEMA }, null, 2), { flag: "wx", flush: true });
    fs.renameSync(temp, manifestPath);
  }
  const counts = db.prepare("SELECT count(*) notes, count(resource_id) linked FROM notes").get();
  const summary = { root, from, to: ROOT_SCHEMA, ...counts, digest: V6_DIGEST };
  fs.writeFileSync(path.join(backupDir, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(summary);
} finally {
  try { db?.close(); } catch { /* ignore */ }
  lock.close();
}
