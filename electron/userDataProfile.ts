import fs from "node:fs";
import path from "node:path";

// The installed build uses %APPDATA%\island; development uses %APPDATA%\island-dev.
// 2.0.0 is the baseline: there is no migration from older profile names.
const USER_DATA_DIR = "island";
const DEV_USER_DATA_DIR = "island-dev";

export const DB_FILE = "app.db";

export function prepareUserDataDir(appData: string, isPackaged: boolean): string {
  const dir = path.join(appData, isPackaged ? USER_DATA_DIR : DEV_USER_DATA_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** A custom profile (ISLAND_USER_DATA) is used as-is. */
export function prepareOverrideUserDataDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
