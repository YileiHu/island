import { ATTACHMENT_GRACE_MS } from "./attachmentGc";
import { createHash } from "node:crypto";
import type { AttachmentUsage } from "../src/shared/models";
import { collectImageReferences } from "../src/shared/attachmentRefs";
import fs from "node:fs";
import path from "node:path";
import type { DataRoot } from "./dataRoot";
import { physicalId } from "./objectIdentity";
import { parseCanvas } from "../src/lib/canvas/model";
import { pathKey } from "./paths";

export class AttachmentService {
  readonly drafts = new Set<string>();

  constructor(private root: DataRoot, private profile: string) {}

  private folder(relative: string) {
    const dir = this.root.resolve(relative);
    fs.mkdirSync(dir, { recursive: true });
    return this.root.resolve(relative);
  }

  attachments(owner: string, create = true) {
    const relative = this.root.relative(owner);
    if (!/^(Diary|Whiteboards|Notes\/[^/]+)$/.test(relative)) throw new Error("INVALID_OWNER");
    return create ? this.folder(relative + "/attachments") : this.root.resolve(relative + "/attachments");
  }

  growth(owner: "artifact" | "season" = "artifact") {
    return this.folder("Growth/attachments/" + (owner === "season" ? "seasons" : "works"));
  }

  media(name: string, owner: "artifact" | "season") {
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name) || name.includes("..")) throw new Error("INVALID_MEDIA");
    return this.root.resolve(this.root.relative(this.growth(owner)) + "/" + name);
  }

  cover(id: number, custom: boolean, version = 0) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("INVALID_DOCUMENT");
    if (custom) {
      this.folder("PDFs/covers");
      return this.root.resolve("PDFs/covers/" + id + ".jpg");
    }
    const cache = path.join(this.profile, "pdf-covers", this.root.datasetId);
    fs.mkdirSync(cache, { recursive: true });
    return path.join(cache, id + "-" + version + ".jpg");
  }

  async inventory(vaults: string[], media: (file: string) => string | undefined, covers: Set<string>, records: string) {
    const result: AttachmentUsage[] = [];
    const hashes = new Set<string>();
    const names = new Set(collectImageReferences(records).names);
    const mentions = [records.toLowerCase()];
    const snapshots = new Map<string, string>();
    let incomplete = false;

    // A cross-library mention protects the file even if its link cannot be resolved.
    const documents = async (dir: string, boards: boolean) => {
      for (const entry of await fs.promises.readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith(".")) continue;
        const file = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) { incomplete = true; continue; }
        if (entry.isDirectory() && !boards) {
          if (fs.existsSync(path.join(file, ".vault-meta", "private.json"))) { incomplete = true; continue; }
          await documents(file, false);
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith(boards ? ".json" : ".md")) {
          this.root.relative(file);
          const text = await fs.promises.readFile(file, "utf8");
          mentions.push(text.toLowerCase());
          if (boards) {
            const doc = JSON.parse(text);
            const parsed = parseCanvas(text);
            if (doc.kind !== "canvas" || parsed.corrupt ||
              !Array.isArray(doc.nodes) || doc.nodes.length !== parsed.doc.nodes.length) incomplete = true;
            for (const node of parsed.doc.nodes) {
              if (node.kind === "image") names.add(path.basename(node.src).toLowerCase());
            }
          }
          for (const name of collectImageReferences(text).names) names.add(name);
        }
      }
    };
    for (const dir of [...vaults, this.root.resolve("Whiteboards")]) {
      try {
        const relative = this.root.relative(dir);
        if (fs.existsSync(path.join(dir, ".vault-meta", "private.json"))) { incomplete = true; continue; }
        await documents(dir, relative === "Whiteboards");
      } catch { incomplete = true; }
    }

    const corpus = mentions.join("\n");
    const folders = [...vaults.map(dir => this.root.relative(dir) + "/attachments"),
      "Whiteboards/attachments", "PDFs/covers", "Growth/attachments/works", "Growth/attachments/seasons"];
    for (const folder of folders) {
      const usage: AttachmentUsage = { folder, duplicateBytes: 0, files: 0, bytes: 0, referenced: 0, drafts: 0, duplicates: 0, skipped: 0 };
      result.push(usage);
      const dir = this.root.resolve(folder);
      if (!fs.existsSync(dir)) continue;
      try {
        for (const entry of await fs.promises.readdir(dir, { withFileTypes: true })) {
          if (!entry.isFile() || entry.name.startsWith(".")) { usage.skipped++; continue; }
          const name = entry.name;
          const file = this.root.resolve(folder + "/" + name);
          const id = physicalId(file);
          if (!id) { usage.skipped++; continue; }
          const stat = await fs.promises.stat(file);
          usage.files++;
          usage.bytes += stat.size;
          const growth = folder.startsWith("Growth/");
          const referenced = growth ? media(name) === (folder.endsWith("/works") ? "artifact" : "season")
            : folder === "PDFs/covers" ? covers.has(name) : names.has(name.toLowerCase()) || corpus.includes(name.toLowerCase()) || corpus.includes(encodeURIComponent(name).toLowerCase());
          if (referenced) usage.referenced++;
          else if (growth && this.drafts.has(name)) usage.drafts++;
          else if (incomplete || Date.now() - stat.mtimeMs < ATTACHMENT_GRACE_MS) usage.skipped++;
          const hash = createHash("sha256");
          for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
          const digest = hash.digest("hex");
          if (folder.startsWith("Notes/") && !referenced && Date.now() - stat.mtimeMs >= ATTACHMENT_GRACE_MS) {
            snapshots.set(file, [id, stat.size, stat.mtimeMs, digest].join(":"));
          }
          if (hashes.has(digest)) { usage.duplicates++; usage.duplicateBytes += stat.size; }
          hashes.add(digest);
        }
      } catch { usage.skipped++; incomplete = true; }
    }
    return { usage: result, incomplete, snapshots };
  }

  validatePdf(repo: string, file?: string) {
    if (pathKey(repo) !== pathKey(this.root.resolve("PDFs"))) throw new Error("INVALID_REPO");
    if (file && (!this.root.relative(file).startsWith("PDFs/") || !/\.pdf$/i.test(file))) {
      throw new Error("INVALID_PDF");
    }
  }
}
