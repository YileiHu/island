import fs from "node:fs";
import type { MobileGrowthManifest } from "../src/shared/models";
import type { AppSettings } from "../src/shared/settings";
import { isImageFileName } from "../src/shared/attachmentRefs";
import { MAX_ARTIFACT_IMAGE_BYTES } from "../src/shared/growthMedia";
import { dateKey } from "../src/lib/dates";
import { bucketGrowthTasks } from "../src/lib/taskDates";
import { getMobileGrowthState, getMobileGrowthTasks, isGrowthMediaFileReferenced, mobileChangeStamp } from "./database";
import { digest } from "./diarySync";

// Page boundaries follow stable record IDs so prepending a task does not shift the entire history.
const PAGE_BYTES = 384 * 1024;
function paginate(rows: readonly object[], pages: Map<string, Buffer>): string[] {
  const ids: string[] = [];
  let prefix = "[";
  const flush = (value: string) => {
    const bytes = Buffer.from(value);
    for (let offset = 0; offset < bytes.length; offset += PAGE_BYTES) {
      const page = bytes.subarray(offset, offset + PAGE_BYTES);
      const id = digest(page);
      pages.set(id, page);
      ids.push(id);
    }
  };
  rows.forEach((row, index) => {
    prefix += (index ? "," : "") + JSON.stringify(row);
    const anchor = "id" in row && typeof row.id === "number" && row.id % 64 === 0;
    if (index < rows.length - 1 && (prefix.length >= PAGE_BYTES || anchor)) {
      flush(prefix);
      prefix = "";
    }
  });
  flush(prefix + "]");
  return ids;
}

/** One paired device, one immutable set of pages at a time. No diary plaintext here. */
export class MobileGrowthSync {
  private pages = new Map<string, Buffer>();
  private images = new Map<string, string>();
  private cached?: { key: string; manifest: MobileGrowthManifest };
  private expiry?: ReturnType<typeof setTimeout>;

  constructor(
    readonly dataset: () => string,
    readonly refreshSeasons: () => Promise<void>,
    private readonly imagePath: (file: string) => string,
    private readonly artwork: () => AppSettings["mobile_sync_artwork"],
  ) {}

  clear() {
    clearTimeout(this.expiry);
    this.pages.clear();
    this.cached = undefined;
    this.images.clear();
  }

  private expirePages() {
    clearTimeout(this.expiry);
    this.expiry = setTimeout(() => {
      this.pages.clear();
      this.cached = undefined;
    }, 90_000);
  }

  manifest(): MobileGrowthManifest {
    const dataset = this.dataset();
    const today = dateKey(new Date());
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const artwork = this.artwork();
    const key = [dataset, today, timeZone, artwork, mobileChangeStamp()].join("/");
    if (this.cached?.key === key) {
      this.expirePages();
      return this.cached.manifest;
    }
    const tasks = getMobileGrowthTasks();
    const state = getMobileGrowthState(tasks);
    const { open, completed } = tasks;
    const groups = bucketGrowthTasks(open, today, 7);
    this.clear();
    // Imported work images use immutable UUID names. Never accept a path from the phone.
    const mediaId = (file: string) => {
      if (!file) return "";
      const id = digest(JSON.stringify(["artifact", dataset, file]));
      this.images.set(id, file);
      return id;
    };
    const artifacts = state.artifacts.map(work => ({
      ...work,
      cover: artwork === "none" ? "" : mediaId(work.cover),
      images: artwork === "all" ? work.images.map(mediaId) : [],
    }));
    const sections: MobileGrowthManifest["sections"] = {};
    for (const [name, rows] of Object.entries({ ...state, artifacts, ...groups, completed })) {
      sections[name] = paginate(rows, this.pages);
    }
    this.expirePages();
    const manifest = { dataset, sections, media: [...this.images.keys()], timeZone };
    this.cached = { key, manifest };
    return manifest;
  }

  page(id: string): Buffer {
    const page = this.pages.get(id);
    if (!page) throw new Error("SNAPSHOT_EXPIRED");
    this.expirePages();
    return page;
  }

  async image(id: string): Promise<Buffer> {
    const file = this.images.get(id);
    if (!file || !isImageFileName(file) || !isGrowthMediaFileReferenced(file)) throw new Error("PHOTO_NOT_FOUND");
    const target = this.imagePath(file);
    const stat = await fs.promises.stat(target);
    if (!stat.isFile() || stat.size > MAX_ARTIFACT_IMAGE_BYTES) throw new Error("PHOTO_TOO_LARGE");
    return fs.promises.readFile(target);
  }
}
