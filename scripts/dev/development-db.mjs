import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

export function openDevelopmentDatabase() {
  const appData = process.platform === "win32" ? process.env.APPDATA
    : process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support")
    : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  const profile = process.env.ISLAND_USER_DATA?.trim() || path.join(appData, "island-dev");
  const json = file => JSON.parse(fs.readFileSync(file, "utf8"));
  const { root, id } = json(path.join(profile, "data-root.json"));
  if (!path.isAbsolute(root) || path.basename(fs.realpathSync.native(root)) !== "IslandData-Dev") {
    throw Error("Expected IslandData-Dev");
  }
  const production = path.join(appData, "island", "data-root.json");
  if (fs.existsSync(production) && json(production).id === id) throw Error("Refusing production dataset");
  const file = name => {
    const target = path.join(root, ".island", name);
    if (fs.realpathSync.native(target) !== target || fs.statSync(target).nlink !== 1) throw Error("Unsafe file path");
    return target;
  };
  // Keep the same exclusive lock as Electron through backup and commit.
  const lock = new Database(file("session.lock"), { fileMustExist: true, timeout: 0 });
  lock.exec("BEGIN EXCLUSIVE");
  process.once("exit", () => lock.close());
  const manifest = json(file("manifest.json"));
  if (manifest.format !== "island" || manifest.status !== "ready" || manifest.id !== id || manifest.version !== 3) {
    throw Error("Invalid development manifest");
  }
  const dbPath = file("app.db");
  const db = new Database(dbPath, { fileMustExist: true });
  const row = db.prepare("SELECT dataset_id, schema_version FROM root_identity WHERE id=1").get();
  if (row?.dataset_id !== id || row.schema_version !== manifest.version) throw Error("Wrong development database");
  db.pragma("foreign_keys = ON");
  const backups = path.join(root, ".island", "backups");
  if (!fs.existsSync(backups)) fs.mkdirSync(backups);
  if (fs.realpathSync.native(backups) !== backups) throw Error("Unsafe backup path");
  return { db, dbPath, backups };
}
