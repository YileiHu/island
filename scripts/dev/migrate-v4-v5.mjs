#!/usr/bin/env node
// One-time local migration: Island data root schema v4 -> v5.
//
//   node scripts/dev/migrate-v4-v5.mjs "<data root>"
//
// Close Island completely before running. The script takes the same exclusive
// lock as the app and refuses to run while another process holds it. It backs
// up `.island/app.db` and `.island/manifest.json` into `.island/backups/`,
// then in one transaction:
//   - drops `library_pins` (must be empty) and the `library_legacy` index
//   - drops `library_collections.legacy_id`
//   - rewrites `last_coll_*` / `last_pdf_coll_*` settings values that still
//     reference a legacy collection id, and removes stale selections
//   - records the migration in `library_migrations`
//   - updates `root_identity` (schema_version + digest) and manifest.json
//
// This is deliberately not a general runtime upgrader; it only converts the
// exact v4 schema produced by this repository into the v5 schema.
// better-sqlite3 is built for Electron's ABI, so plain Node relaunches the
// script with ELECTRON_RUN_AS_NODE.

import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(import.meta.url);

if (!process.versions.electron) {
  const repo = path.resolve(path.dirname(SCRIPT), "..", "..");
  const electron = process.platform === "win32"
    ? path.join(repo, "node_modules", "electron", "dist", "electron.exe")
    : path.join(repo, "node_modules", ".bin", "electron");
  const result = spawnSync(electron, [SCRIPT, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  if (result.error) {
    console.error(`Cannot launch Electron: ${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

const Database = (await import("better-sqlite3")).default;

const SOURCE_VERSION = 4;
const TARGET_VERSION = 5;
const V4_DIGEST = "4f865c5be5e8b3b5855369d3963eab92c73e9929b57ffb2c229a27b4b338c50b";
const V5_DIGEST = "1d783f43c0fa6db39f93b3f9672ec0ee7b03d4c0c294e1f9a979afa6a7bccf93";
const DB_FILE = "app.db";
const MANIFEST = ".island/manifest.json";
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function fail(message) {
  console.error("ABORT: " + message);
  process.exit(1);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function schemaDigest(db) {
  const rows = db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name").all();
  return sha256(JSON.stringify(rows));
}

function atomicJson(file, value) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

const target = process.argv.slice(2).find(arg => !arg.startsWith("--"));
if (!target) fail("usage: node scripts/dev/migrate-v4-v5.mjs \"<data root>\"");

let root;
try {
  root = fs.realpathSync.native(path.resolve(target));
} catch {
  fail(`data root not found: ${target}`);
}
const island = path.join(root, ".island");
const manifestPath = path.join(island, "manifest.json");
const dbPath = path.join(island, DB_FILE);
const lockPath = path.join(island, "session.lock");
if (!fs.existsSync(manifestPath) || !fs.existsSync(dbPath) || !fs.existsSync(lockPath)) {
  fail(`not an Island data root: ${root}`);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (manifest.format !== "island" || manifest.status !== "ready" || typeof manifest.id !== "string" || !UUID.test(manifest.id)) {
  fail("invalid manifest.json");
}
if (manifest.version !== SOURCE_VERSION && manifest.version !== TARGET_VERSION) {
  fail(`unsupported manifest version: ${manifest.version}`);
}

// Same exclusive pager lock the app holds for the whole session.
let lock;
try {
  lock = new Database(lockPath, { fileMustExist: true, timeout: 0 });
  lock.exec("BEGIN EXCLUSIVE");
} catch {
  fail("Island is still running (or another migration holds the lock). Close it completely and retry.");
}
process.once("exit", () => { try { lock?.close(); } catch { /* ignore */ } });

let db;
try {
  db = new Database(dbPath, { fileMustExist: true });
  const identity = db.prepare("SELECT dataset_id, schema_version, digest FROM root_identity WHERE id=1").get();
  if (!identity || identity.dataset_id !== manifest.id) fail("root_identity does not match manifest.json");
  const currentDigest = schemaDigest(db);

  if (manifest.version === TARGET_VERSION) {
    if (identity.schema_version !== TARGET_VERSION || identity.digest !== V5_DIGEST || currentDigest !== V5_DIGEST) {
      fail("manifest is v5 but the database is not the expected v5 schema");
    }
    console.log("Already migrated (v5). Nothing to do.");
    process.exit(0);
  }

  // A previous run committed the database but stopped before rewriting the manifest.
  if (identity.schema_version === TARGET_VERSION && identity.digest === V5_DIGEST && currentDigest === V5_DIGEST) {
    atomicJson(manifestPath, { ...manifest, version: TARGET_VERSION });
    console.log("Database was already v5; manifest.json updated to version 5.");
    process.exit(0);
  }

  if (identity.schema_version !== SOURCE_VERSION || identity.digest !== V4_DIGEST || currentDigest !== V4_DIGEST) {
    fail("database is not the expected v4 schema (digest mismatch); refusing to migrate");
  }
  if (db.pragma("journal_mode", { simple: true }) !== "wal") fail("unexpected journal_mode (expected wal)");

  const hasTable = (name) => !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name);
  const hasIndex = (name) => !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='index' AND name=?").get(name);
  if (!hasTable("library_pins") || !hasIndex("library_legacy") || !hasIndex("library_pin_order")) {
    fail("v4 catalog tables/indexes not found");
  }
  const columns = db.prepare("PRAGMA table_info(library_collections)").all().map(row => row.name);
  if (!columns.includes("legacy_id")) fail("library_collections.legacy_id not found");

  const pins = db.prepare("SELECT count(*) AS count FROM library_pins").get().count;
  if (pins !== 0) {
    fail(`library_pins has ${pins} row(s); migrate or remove pins manually before dropping the table`);
  }

  // ---- Plan settings rewrites before touching anything ----
  const collections = db.prepare("SELECT collection_id, legacy_id FROM library_collections").all();
  const collectionIds = new Set(collections.map(row => row.collection_id));
  const legacyToCurrent = new Map();
  for (const row of collections) {
    if (!row.legacy_id) continue;
    const list = legacyToCurrent.get(row.legacy_id) ?? [];
    list.push(row.collection_id);
    legacyToCurrent.set(row.legacy_id, list);
  }
  const settingRows = db.prepare(
    "SELECT key, value FROM settings WHERE key LIKE 'last_coll_%' OR key LIKE 'last_pdf_coll_%'"
  ).all();
  const updates = [];
  const deletes = [];
  for (const row of settingRows) {
    const value = row.value;
    if (!value) continue;
    if (collectionIds.has(value)) continue;
    const mapped = legacyToCurrent.get(value);
    if (mapped) {
      if (mapped.length !== 1) fail(`legacy collection id ${value} is ambiguous (${mapped.length} rows)`);
      updates.push({ key: row.key, from: value, to: mapped[0] });
    } else {
      deletes.push({ key: row.key, from: value });
    }
  }

  // ---- Backup: checkpoint first, then copy the database and manifest ----
  if (db.pragma("wal_checkpoint(TRUNCATE)", { simple: true }) !== 0) fail("cannot checkpoint WAL before backup");
  const backupsDir = path.join(island, "backups");
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(backupsDir, `v4-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: false });
  const backupDb = path.join(backupDir, DB_FILE);
  fs.copyFileSync(dbPath, backupDb, fs.constants.COPYFILE_EXCL);
  fs.copyFileSync(manifestPath, path.join(backupDir, "manifest.json"), fs.constants.COPYFILE_EXCL);
  if (fs.statSync(backupDb).size !== fs.statSync(dbPath).size) fail("backup size mismatch");
  console.log(`Backup written to ${backupDir}`);

  const counts = {
    collections: collections.length,
    groups: db.prepare("SELECT count(*) AS count FROM library_collections WHERE parent_id IS NOT NULL").get().count,
    memberships: db.prepare("SELECT count(*) AS count FROM library_memberships").get().count,
    pinsDropped: pins,
    legacyMapped: collections.filter(row => row.legacy_id).length,
    settingsUpdated: updates.length,
    settingsDropped: deletes.length,
  };
  const mappingDigest = sha256(JSON.stringify({
    legacy: collections.filter(row => row.legacy_id).map(row => [row.legacy_id, row.collection_id]),
    updates,
    deletes,
  }));

  // ---- Migrate in one transaction ----
  db.pragma("foreign_keys = OFF");
  let migratedDigest;
  try {
    db.transaction(() => {
      const updateSetting = db.prepare("UPDATE settings SET value=? WHERE key=?");
      for (const item of updates) updateSetting.run(item.to, item.key);
      const deleteSetting = db.prepare("DELETE FROM settings WHERE key=?");
      for (const item of deletes) deleteSetting.run(item.key);

      db.exec("DROP INDEX library_legacy");
      db.exec("ALTER TABLE library_collections DROP COLUMN legacy_id");
      db.exec("DROP TABLE library_pins");

      const digest = schemaDigest(db);
      if (digest !== V5_DIGEST) throw new Error(`TARGET_DIGEST_MISMATCH ${digest}`);
      if (db.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("INTEGRITY_FAILED");
      if (db.pragma("foreign_key_check").length) throw new Error("FOREIGN_KEY_FAILED");

      db.prepare(`INSERT INTO library_migrations(version, migration_id, completed_at, source_version, counts_json, mapping_digest)
        VALUES(?,?,datetime('now'),?,?,?)`).run(TARGET_VERSION, randomUUID(), SOURCE_VERSION, JSON.stringify(counts), mappingDigest);
      const changed = db.prepare("UPDATE root_identity SET schema_version=?, digest=? WHERE id=1").run(TARGET_VERSION, digest).changes;
      if (changed !== 1) throw new Error("IDENTITY_UPDATE_FAILED");
      migratedDigest = digest;
    })();
  } catch (error) {
    fail(`migration rolled back: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    try { db.pragma("foreign_keys = ON"); } catch { /* ignore */ }
  }

  if (migratedDigest !== V5_DIGEST) fail("unexpected digest after commit");
  atomicJson(manifestPath, { ...manifest, version: TARGET_VERSION });

  // ---- Final checks against the committed database ----
  if (db.pragma("integrity_check", { simple: true }) !== "ok") fail("post-commit integrity_check failed");
  if (db.pragma("foreign_key_check").length) fail("post-commit foreign_key_check failed");
  if (db.pragma("journal_mode", { simple: true }) !== "wal") fail("post-commit journal_mode is not wal");
  if (schemaDigest(db) !== V5_DIGEST) fail("post-commit schema digest mismatch");
  const stored = db.prepare("SELECT schema_version, digest FROM root_identity WHERE id=1").get();
  if (stored.schema_version !== TARGET_VERSION || stored.digest !== V5_DIGEST) fail("post-commit identity mismatch");
  try { db.pragma("wal_checkpoint(TRUNCATE)"); } catch { /* ignore */ }

  console.log(JSON.stringify({ root, from: SOURCE_VERSION, to: TARGET_VERSION, digest: V5_DIGEST, ...counts }, null, 2));
  console.log("Migration complete. Start Island and verify libraries open normally.");
} finally {
  try { db?.close(); } catch { /* ignore */ }
  try { lock?.close(); } catch { /* ignore */ }
}
