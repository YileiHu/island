import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { DataRoot } from "./dataRoot";
import { pathKey } from "./paths";

export const deviceKeys = new Set(["window_bounds", "browser_path", "auto_launch", "auto_launch_hidden",
  "mobile_sync_device", "mobile_sync_enabled"]);

interface Library {
  id: string;
  directory: string;
  name: string;
  icon?: string;
}

export class ManagedSettings {
  private readonly deviceFile: string;
  private device: Record<string, string> = {};
  private readonly fixed: Record<string, string>;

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
    this.fixed = {
      growth_diary_vault: root.resolve("Diary"),
      pdf_repo_path: root.resolve("PDFs"),
      attachments_dir: "attachments",
    };
  }

  override(key: string): string | null | undefined {
    if (deviceKeys.has(key)) return this.device[key] ?? null;
    return Object.prototype.hasOwnProperty.call(this.fixed, key) ? this.fixed[key] : undefined;
  }

  overrides() {
    return { ...this.fixed, ...this.device };
  }

  save(key: string, value: string) {
    if (Object.prototype.hasOwnProperty.call(this.fixed, key)) throw new Error("FIXED_ROOT");
    if (!deviceKeys.has(key)) return false;
    const next = { ...this.device, [key]: value };
    const temp = this.deviceFile + "." + randomUUID();
    fs.writeFileSync(temp, JSON.stringify({ ...next, datasetId: this.root.datasetId }), { mode: 0o600, flag: "wx", flush: true });
    fs.renameSync(temp, this.deviceFile);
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

  private libraryId(file: string, raw: string) {
    if (!file) return "";
    const row = this.libraries(raw).find(row => pathKey(this.library(row.directory)) === pathKey(file));
    if (!row) throw new Error("UNKNOWN_LIBRARY");
    return row.id;
  }

  storageKey(key: string, registry: () => string) {
    if (key.startsWith("last_coll_")) return "last_coll_" + this.libraryId(key.slice("last_coll_".length), registry());
    if (key.startsWith("last_pdf_coll_")) {
      const file = key.slice("last_pdf_coll_".length);
      if (file && pathKey(file) !== pathKey(this.fixed.pdf_repo_path)) throw new Error("UNKNOWN_LIBRARY");
      return "last_pdf_coll_PDFs";
    }
    return key;
  }

  convert(key: string, value: string, registry: () => string, writing: boolean) {
    const libraryPath = (id: string) => {
      const row = this.libraries(registry()).find(row => row.id === id);
      return row ? this.library(row.directory) : "";
    };
    if (key === "last_vault_path") return writing ? this.libraryId(value, registry()) : libraryPath(value);
    if (key === "default_notes_dir" && value) {
      const relative = value.replace(/\\/g, "/");
      this.root.resolve("Notes/" + relative);
      return relative;
    }
    if (key !== "workspace_v3") return value;
    const snapshot = JSON.parse(value);
    const library = snapshot.library;
    if (snapshot.version !== 3 || !Array.isArray(snapshot.tabs)) throw new Error("INVALID_WORKSPACE");
    if (library?.kind === "note") {
      snapshot.library = writing ? { kind: "note", id: this.libraryId(library.vaultPath, registry()) }
        : { kind: "note", vaultPath: libraryPath(library.id) };
    } else if (library?.kind === "pdf") {
      snapshot.library = writing ? { kind: "pdf" } : { kind: "pdf", repoPath: this.fixed.pdf_repo_path };
    } else if (library?.kind === "canvas") snapshot.library = { kind: "canvas" };
    return JSON.stringify(snapshot);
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
