import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DataRoot } from "./dataRoot";
import { pathKey } from "./paths";
import { atomicJson } from "./rootPaths";

export const deviceKeys = new Set(["window_bounds", "browser_path", "auto_launch", "auto_launch_hidden",
  "mobile_sync_device", "mobile_sync_enabled", "mobile_sync_address", "mobile_sync_same_subnet", "mobile_sync_artwork"]);

interface Library {
  id: string;
  directory: string;
  name: string;
  icon?: string;
}

export class ManagedSettings {
  private readonly deviceFile: string;
  private device: Record<string, string> = {};


  constructor(readonly root: DataRoot, profile: string) {
    this.deviceFile = path.join(profile, "device-settings.json");
    if (fs.existsSync(this.deviceFile)) {
      const data = JSON.parse(fs.readFileSync(this.deviceFile, "utf8"));
      for (const key of deviceKeys) {
        // A profile may outlive its pointer. Never reuse pairing on a different dataset.
        if (key.startsWith("mobile_sync_") && data.datasetId !== root.datasetId) continue;
        if (typeof data[key] === "string") this.device[key] = data[key];
      }
    }
  }

  override(key: string): string | null | undefined {
    if (deviceKeys.has(key)) return this.device[key] ?? null;
    return undefined;
  }

  save(key: string, value: string) {
    if (!deviceKeys.has(key)) return false;
    const next = { ...this.device, [key]: value };
    atomicJson(this.deviceFile, { ...next, datasetId: this.root.datasetId });
    this.device = next;
    return true;
  }

  library(directory: string) {
    if (!directory || directory.startsWith(".") || /[\\/]/.test(directory)) throw new Error("INVALID_LIBRARY");
    const file = this.root.resolve("Notes/" + directory);
    if (fs.existsSync(this.root.resolve("Notes/" + directory + "/.vault-meta/private.json"))) {
      throw new Error("PRIVATE_LIBRARY");
    }
    return file;
  }

  private libraries(raw: string): Library[] {
    const rows: Library[] = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.some(row => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.id))
      || new Set(rows.map(row => row.id)).size !== rows.length
      || new Set(rows.map(row => pathKey(this.library(row.directory)))).size !== rows.length) {
      throw new Error("INVALID_LIBRARY");
    }
    return rows;
  }

  runtime(raw: string) {
    const rows = this.libraries(raw);
    return JSON.stringify(rows.map(({ directory, name, icon }) => ({
      path: this.library(directory), name, icon,
    })));
  }

  serialize(raw: string, previous: string) {
    const old = this.libraries(previous);
    const previousByPath = new Map(old.map(row => [pathKey(this.library(row.directory)), row]));
    const entries: { path: string; name: string; icon?: string; private?: boolean }[] = JSON.parse(raw);
    const used = new Set<string>();
    return JSON.stringify(entries.map(entry => {
      const directory = path.basename(entry.path);
      const file = this.library(directory);
      const key = pathKey(file);
      const prior = previousByPath.get(key);
      if (entry.private || !entry.name.trim() || used.has(key) || !path.isAbsolute(entry.path) ||
          key !== pathKey(entry.path) || (!prior && !fs.statSync(file).isDirectory())) throw new Error("INVALID_LIBRARY");
      used.add(key);
      return { directory: prior?.directory ?? directory, id: prior?.id ?? randomUUID(),
        name: entry.name.trim(), icon: typeof entry.icon === "string" ? entry.icon : undefined };
    }));
  }
}
