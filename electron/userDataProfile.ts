import fs from "node:fs";
import path from "node:path";

// The installed build uses %APPDATA%\island; development uses %APPDATA%\island-dev.
// The profile stores device state and the pointer to the business data root.
const USER_DATA_DIR = "island";
const DEV_USER_DATA_DIR = "island-dev";

export const DB_FILE = "app.db";

export function profilePath(appData:string, isPackaged:boolean) {
  return path.join(appData, isPackaged ? USER_DATA_DIR : DEV_USER_DATA_DIR);
}

export function prepareUserDataDir(appData: string, isPackaged: boolean): string {
  const dir = profilePath(appData,isPackaged);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** A custom profile (ISLAND_USER_DATA) is used as-is. */
export function prepareOverrideUserDataDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
