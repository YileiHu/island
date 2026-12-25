import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { GalleryAsset, GalleryCategory, GalleryCommand, GalleryQuery, GalleryTimeline, GalleryChange } from "../src/shared/models";
import path from "node:path";
import { audioTypes, galleryFormats } from "./galleryMetadata";
import { validRootSegment, type RootPaths } from "./rootPaths";

// v3 stores playable media as video. Derive the public kind from the fixed format allowlist.
const audioFormats = Object.keys(audioTypes).map(format => "'" + format + "'").join(",");
export const mediaKind = "CASE WHEN format IN (" + audioFormats + ") THEN 'audio' ELSE kind END";
export const GALLERY_VERSION = 3;
export const GALLERY_APPLICATION = 0x4953474c; // ISGL
const v2Schema = [
  "CREATE TABLE gallery_identity (id INTEGER PRIMARY KEY CHECK(id = 1), gallery_id TEXT NOT NULL UNIQUE)",
  `CREATE TABLE collections (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL UNIQUE, position INTEGER NOT NULL,
    icon TEXT, color TEXT
  )`,
  `CREATE TABLE assets (
    id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL CHECK(kind IN ('image','video')), captured TEXT,
    source TEXT NOT NULL CHECK(source IN ('exif','video','mtime','manual','unknown')),
    imported_at TEXT NOT NULL, starred INTEGER NOT NULL DEFAULT 0 CHECK(starred IN (0,1)),
    collection_id TEXT REFERENCES collections(id)
  )`,
  `CREATE TABLE resources (
    asset_id TEXT PRIMARY KEY NOT NULL REFERENCES assets(id),
    relative TEXT NOT NULL UNIQUE, original TEXT NOT NULL, format TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes>0),
    width INTEGER, height INTEGER, duration_ms INTEGER, digest TEXT NOT NULL UNIQUE CHECK(length(digest)=64)
  )`,
  `CREATE TABLE pending_imports (
    digest TEXT PRIMARY KEY NOT NULL CHECK(length(digest)=64), relative TEXT NOT NULL UNIQUE,
    stage TEXT NOT NULL, file_key TEXT NOT NULL
  )`,
  "CREATE INDEX gallery_members ON assets(collection_id)",
  "CREATE INDEX gallery_imported ON assets(imported_at DESC, id DESC)",
  ...["", "kind, ", "starred, ", "collection_id, "].map(
    (prefix, index) => `CREATE INDEX gallery_time_${index} ON assets(${prefix}captured DESC, id DESC)`,
  ),
];

const renameSchema = `CREATE TABLE pending_rename (
    id INTEGER PRIMARY KEY CHECK(id=1), asset_id TEXT NOT NULL REFERENCES assets(id),
    target TEXT NOT NULL, file_key TEXT NOT NULL
  )`;
const namesIndex = "CREATE UNIQUE INDEX gallery_filenames ON resources(relative COLLATE NOCASE)";
export const catalogSchema = [...v2Schema, renameSchema, namesIndex];

// Preserve the exact v1 DDL (including whitespace) for validation only.
const legacySchema = v2Schema.map(sql => sql.startsWith("CREATE TABLE collections (")
  ? `CREATE TABLE collections (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL UNIQUE, position INTEGER NOT NULL,
    cover TEXT REFERENCES assets(id), icon TEXT, color TEXT
  )`
  : sql);

export function schemaForVersion(version: unknown) {
  return version === GALLERY_VERSION ? catalogSchema : version === 2 ? v2Schema : version === 1 ? legacySchema : undefined;
}

function changes(db: Database.Database) {
  return db.prepare("SELECT total_changes()").pluck().get() as number;
}

// Reuse counts across page and filter changes, never across connections or catalog writes.
const categoryCache = new WeakMap<Database.Database, { revision: number; rows: GalleryCategory[] }>();
function readCategories(db: Database.Database, revision = changes(db)) {
  const prior = categoryCache.get(db);
  if (prior?.revision === revision) return prior.rows;
  const rows = db.prepare(`SELECT c.id,c.name,coalesce(c.icon,'') icon,coalesce(c.color,'') color,
    (SELECT count(*) FROM assets WHERE collection_id=c.id) count
    FROM collections c ORDER BY position`).all() as GalleryCategory[];
  categoryCache.set(db, { revision, rows });
  return rows;
}

export function catalog(db: Database.Database) {
  return { categories: readCategories(db), total: db.prepare("SELECT count(*) FROM assets").pluck().get() as number };
}

export function galleryAsset(db: Database.Database, paths: RootPaths, id: string, unavailable?: (error: unknown) => void): GalleryAsset {
  if (typeof id !== "string") throw Error("INVALID_ASSET");
  const row = db.prepare(`SELECT a.id,a.title,a.description,a.imported_at importedAt,${mediaKind} AS kind,a.captured,a.source,a.starred,
    c.id collection,r.original,r.relative,r.bytes,r.format,r.width,r.height,r.duration_ms duration
    FROM assets a JOIN resources r ON a.id=r.asset_id
    LEFT JOIN collections c ON c.id=a.collection_id
    WHERE a.id=?`).get(id) as
    (Omit<GalleryAsset, "starred" | "missing" | "filePath" | "createdAt" | "modifiedAt"> & { starred: number; relative: string; bytes: number }) | undefined;
  if (!row) throw Error("MISSING_ASSET");
  const { starred, relative, ...item } = row;
  let missing = true;
  let actualBytes: number | undefined;
  let filePath = null, createdAt = null, modifiedAt = null;
  try {
    filePath = originalPath(paths, relative);
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.nlink !== 1) throw Error("INVALID_RESOURCE");
    actualBytes = stat.size;
    if (stat.size !== row.bytes) throw Error("SIZE_CHANGED");
    fs.accessSync(filePath, fs.constants.R_OK);
    missing = false;
    createdAt = stat.birthtime.toISOString();
    modifiedAt = stat.mtime.toISOString();
  } catch (error) { unavailable?.(error); }
  return { ...item, actualBytes, filePath, createdAt, modifiedAt, filename: path.posix.basename(relative), starred: starred === 1, missing };
}

export function digestOriginal(file: string, expectedBytes: number) {
  const before = fs.lstatSync(file, { bigint: true });
  if (!before.isFile() || before.nlink !== 1n || before.size !== BigInt(expectedBytes) || !before.size)
    throw Error("SIZE_CHANGED");
  const digest = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  const after = fs.lstatSync(file, { bigint: true });
  if (after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size ||
      after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs) throw Error("RESOURCE_CHANGED");
  return digest;
}

const limit = 120;

type Order = Pick<GalleryQuery, "group" | "sort" | "ascending">;
function orderBy(query: Order) {
  // Only fixed SQL fragments enter ORDER BY. Group by capture date before paging.
  const sort = query.sort ?? "captured";
  const group = query.group ?? "month";
  const column = sort === "captured" ? "captured" : sort === "imported" ? "imported_at"
    : sort === "name" ? "title COLLATE NOCASE" : sort === "bytes" ? "bytes"
    : sort === "pixels" ? "width * height" : null;
  const digits = group === "year" ? 4 : group === "month" ? 7 : group === "day" ? 10 : group === "none" ? 0 : -1;
  if (!column || digits < 0 || (query.ascending !== undefined && typeof query.ascending !== "boolean")) throw Error("INVALID_QUERY");
  const direction = query.ascending ? "ASC" : "DESC";
  const prefix = digits && sort !== "captured" ? `substr(captured,1,${digits}) ${direction} NULLS LAST,` : "";
  return `${prefix}${column} ${direction} NULLS LAST,id ${direction}`;
}

export function locate(db: Database.Database, id: string, order: Order = {}) {
  if (order.ascending || (order.sort && order.sort !== "captured")) {
    const position = db.prepare(`SELECT position FROM (
      SELECT id,row_number() OVER (ORDER BY ${orderBy(order)}) AS position
      FROM assets JOIN resources ON asset_id=assets.id
    ) WHERE id=?`).pluck().get(id);
    if (!position) throw Error("MEDIA_OFFLINE");
    return browse(db, { sort: order.sort, group: order.group, ascending: order.ascending,
      filter: "all", starredOnly: false, category: "", month: "", page: Math.ceil(Number(position) / limit) });
  }
  const row = db.prepare("SELECT captured FROM assets WHERE id=?").get(id) as { captured: string | null } | undefined;
  if (!row) throw Error("MEDIA_OFFLINE");
  const before = row.captured === null
    ? db.prepare("SELECT count(*) FROM assets WHERE captured IS NOT NULL OR id>?").pluck().get(id)
    : db.prepare("SELECT count(*) FROM assets WHERE (captured,id) > (?,?)").pluck().get(row.captured, id);
  return browse(db, { filter: "all", starredOnly: false, category: "", month: "", page: Math.floor(Number(before) / limit) + 1 });
}
function gallerySearch(text: string) {
  if (typeof text !== "string" || text.length > 512) throw Error("INVALID_QUERY");
  const terms = text.trim() ? text.trim().toLowerCase().split(/\s+/).slice(0, 12) : [];
  const fields = "lower(title || ' ' || original || ' ' || description || ' ' || coalesce(captured,''))";
  return { terms, condition: terms.map(() => "instr(" + fields + ", ?) > 0").join(" AND ") };
}

export function pickerScope(db: Database.Database, text: string) {
  const { where, params, months } = browseScope(db, {
    search: text, page: 1, filter: "all", category: "", starredOnly: false, month: "",
  });
  return { filter: where, terms: params, months, total: months.reduce((sum, row) => sum + row.count, 0) };
}

// Reuse only the last month histogram on the same connection. Writes invalidate it.
const histograms = new WeakMap<Database.Database, { key: string; months: GalleryTimeline["months"] }>();

function browseScope(db: Database.Database, query: GalleryQuery) {
  const revision = changes(db);
  const categories = readCategories(db, revision);
  const { filter, starredOnly, category, month } = query;
  if (!Number.isSafeInteger(query.page) || typeof category !== "string" || typeof month !== "string" ||
      typeof starredOnly !== "boolean" || !/^(?:\d{4}-\d{2}|unknown)?$/.test(month)) throw Error("INVALID_QUERY");
  const clauses: string[] = [];
  const params: string[] = [];
  if (category) {
    const selected = categories.find(item => item.id === category);
    if (!selected) throw Error("MISSING_CATEGORY");
    clauses.push("collection_id=?");
    params.push(category);
  }
  if (starredOnly) clauses.push("starred=1");
  if (filter === "playable") clauses.push("kind='video'");
  else if (filter === "image") clauses.push("kind='image'");
  else if (filter !== "all") throw Error("INVALID_FILTER");
  const { terms, condition } = gallerySearch(query.search ?? "");
  if (condition) {
    clauses.push(condition);
    params.push(...terms);
  }
  const where = () => clauses.length ? " WHERE " + clauses.join(" AND ") : "";
  const key = JSON.stringify([filter, starredOnly, category, terms, revision]);
  const prior = histograms.get(db);
  const months = prior?.key === key ? prior.months : db.prepare(`SELECT coalesce(substr(captured,1,7),'unknown') month,count(*) count
    FROM assets${condition ? " JOIN resources ON asset_id=assets.id" : ""}${where()} GROUP BY month ORDER BY month='unknown',month DESC`).all(...params) as GalleryTimeline["months"];
  histograms.set(db, { key, months });
  if (month === "unknown") clauses.push("captured IS NULL");
  else if (month) { clauses.push("captured>=? AND captured<?"); params.push(month, month + "Z"); }
  return { categories, months, params, where: where(), order: orderBy(query) };
}

export function nextPlayable(db: Database.Database, query: GalleryQuery) {
  const { where, order, params } = browseScope(db, query);
  const offset = query.page * limit;
  if (!Number.isSafeInteger(offset) || offset < limit) throw Error("INVALID_QUERY");
  // Preserve positions in the mixed list. Only filter images after ranking.
  const row = db.prepare(`SELECT position FROM (
    SELECT kind, row_number() OVER (ORDER BY ${order}) - 1 AS position
    FROM assets JOIN resources ON asset_id=assets.id${where}
  ) WHERE position >= ? AND kind='video' ORDER BY position LIMIT 1`).get(...params, offset) as { position: number } | undefined;
  return row?.position;
}

export function browse(db: Database.Database, query: GalleryQuery): GalleryTimeline {
  const { categories, months, params, where, order } = browseScope(db, query);
  const { month } = query;
  const total = months.reduce((sum, row) => sum + (!month || row.month === month ? row.count : 0), 0);
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(pages, Math.max(1, query.page));
  const rows = db.prepare(`SELECT id,title,${mediaKind} AS kind,captured,starred,collection_id collection, imported_at importedAt,
    width,height,bytes,format,duration_ms duration
    FROM assets JOIN resources ON asset_id=assets.id${where}
    ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit) as (Omit<GalleryTimeline["assets"][number], "starred"> & { starred: number })[];
  return { categories, months, total, pages, page, limit, assets: rows.map(row => ({ ...row, starred: row.starred === 1 })) };
}

export function batch(db: Database.Database, ids: string[], change: GalleryChange) {
  if (!Array.isArray(ids) || !ids.length || ids.length > limit || !ids.every(id => typeof id === "string"))
    throw Error("INVALID_SELECTION");
  db.transaction(() => {
    const marks = ids.map(() => "?").join(",");
    if (change.kind === "star" && typeof change.value === "boolean") {
      db.prepare(`UPDATE assets SET starred=? WHERE id IN (${marks})`).run(Number(change.value), ...ids);
    } else if (change.kind === "move" && typeof change.category === "string") {
      const target = change.category ? readCategories(db).find(row => row.id === change.category) : null;
      if (change.category && !target) throw Error("MISSING_CATEGORY");
      const collection = target?.id ?? null;
      db.prepare(`UPDATE assets SET collection_id=? WHERE id IN (${marks})`).run(collection, ...ids);
    } else throw Error("INVALID_CHANGE");
  })();
}

export function originalPath(paths: RootPaths, relative: string) {
  const name = path.posix.basename(relative);
  if (!/^Originals\/(?:Unknown|\d{4}\/(?:0[1-9]|1[0-2]))\/[^/]+$/.test(relative) ||
      name.startsWith(".") || !validRootSegment(name) || !galleryFormats.includes(path.extname(name).slice(1).toLowerCase()))
    throw Error("INVALID_RESOURCE");
  return paths.resolve(relative);
}

export function fileKey(stat: fs.BigIntStats) {
  return stat.dev + ":" + stat.ino + ":" + stat.birthtimeNs;
}

export function reserved(db: Database.Database, relative: string, except = "") {
  return db.prepare('SELECT 1 FROM resources WHERE relative=? COLLATE NOCASE AND asset_id<>? UNION ALL SELECT 1 FROM pending_imports WHERE relative=? COLLATE NOCASE LIMIT 1')
    .get(relative, except, relative);
}

export function importDestination(db: Database.Database, paths: RootPaths, month: string, filename: string) {
  const ext = path.extname(filename);
  const stem = filename.slice(0, -ext.length);
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : " (" + n + ")";
    const relative = "Originals/" + month + "/" + Array.from(stem).slice(0, 255 - suffix.length - ext.length).join("") + suffix + ext;
    const file = originalPath(paths, relative);
    if (!fs.existsSync(file) && !reserved(db, relative)) return relative;
  }
}

// An empty v2 catalog can adopt the new layout at the first confirmed import.
// Never silently rewrite an existing media library.
export function prepareImport(db: Database.Database) {
  const version = db.pragma("user_version", { simple: true });
  if (version === GALLERY_VERSION) {
    if (db.prepare("SELECT 1 FROM pending_rename").get()) throw Error("RESOURCE_CONFLICT");
    return;
  }
  if (version !== 2 || db.prepare("SELECT 1 FROM resources UNION ALL SELECT 1 FROM pending_imports LIMIT 1").get())
    throw Error("GALLERY_NEW_REQUIRED");
  db.transaction(() => {
    db.exec(renameSchema);
    db.exec(namesIndex);
    db.pragma("user_version = " + GALLERY_VERSION);
  })();
}

// A committed intent survives a crash between the filesystem and SQLite.
// The path in resources stays authoritative until the final transaction.
export function recoverRename(db: Database.Database, paths: RootPaths) {
  const row = db.prepare("SELECT p.target,p.file_key fileKey,r.relative FROM pending_rename p JOIN resources r ON r.asset_id=p.asset_id").get() as
    { target: string; fileKey: string; relative: string } | undefined;
  if (!row) return;
  if (path.posix.dirname(row.relative) !== path.posix.dirname(row.target) ||
      path.extname(row.relative) !== path.extname(row.target)) throw Error("INVALID_RESOURCE");
  const old = originalPath(paths, row.relative);
  const next = originalPath(paths, row.target);
  const matches = (file: string) => {
    const stat = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
    return stat?.isFile() && stat.nlink === 1n && fileKey(stat) === row.fileKey;
  };
  if (!matches(old)) {
    if (fs.existsSync(old) || !matches(next)) throw Error("RESOURCE_CONFLICT");
    fs.renameSync(next, old);
  } else if (old !== next && matches(next) && path.basename(fs.realpathSync.native(next)) === path.basename(next)) {
    fs.renameSync(next, old);
  }
  db.prepare("DELETE FROM pending_rename").run();
}

export function editAsset(db: Database.Database, paths: RootPaths, asset: GalleryAsset, busy: boolean) {
  const current = galleryAsset(db, paths, asset.id);
  if (current.filename !== asset.filename) throw Error("RESOURCE_CONFLICT");
  const save = () => organize(db, { op: "edit", asset });
  if (current.title === asset.title) return save();
  if (busy || current.missing) throw Error("RESOURCE_BUSY");
  if (db.pragma("user_version", { simple: true }) !== GALLERY_VERSION) throw Error("GALLERY_NEW_REQUIRED");
  const ext = path.extname(current.filename);
  if (typeof asset.title !== "string" || !asset.title.endsWith(ext) || asset.title.length <= ext.length || asset.title !== asset.title.trim() ||
      asset.title.length > 255 || asset.title.includes("/") || !validRootSegment(asset.title)) throw Error("INVALID_NAME");
  const relative = db.prepare("SELECT relative FROM resources WHERE asset_id=?").pluck().get(asset.id) as string;
  const target = path.posix.dirname(relative) + "/" + asset.title;
  const old = originalPath(paths, relative);
  const next = originalPath(paths, target);
  const stat = fs.lstatSync(old, { bigint: true });
  const key = fileKey(stat);
  if (reserved(db, target, asset.id) || (fs.existsSync(next) && fileKey(fs.lstatSync(next, { bigint: true })) !== key))
    throw Error("RESOURCE_CONFLICT");
  db.prepare("INSERT INTO pending_rename VALUES(1,?,?,?)").run(asset.id, target, key);
  try {
    fs.renameSync(old, next);
    db.transaction(() => {
      if (fileKey(fs.lstatSync(originalPath(paths, target), { bigint: true })) !== key) throw Error("RESOURCE_CONFLICT");
      db.prepare("UPDATE resources SET relative=? WHERE asset_id=?").run(target, asset.id);
      save();
      db.prepare("DELETE FROM pending_rename").run();
    })();
  } catch (error) {
    recoverRename(db, paths);
    throw error;
  }
}

function label(value: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 512) throw Error("INVALID_LABEL");
  return value.trim();
}

export function organize(db: Database.Database, command: Extract<GalleryCommand, { op: "category" | "remove" | "edit" | "style" | "reorder" }>) {
  return db.transaction(() => {
    if (command.op === "edit") {
      const { id, title, description, collection, starred, captured } = command.asset;
      if (typeof id !== "string" || typeof description !== "string" || description.length > 20000 ||
          typeof starred !== "boolean" ||
          (collection !== null && typeof collection !== "string") ||
          (captured !== null && (typeof captured !== "string" || !/^\d{4}-\d\d-\d\d(?:T[\d:.]+Z?)?$/.test(captured) ||
            // EXIF timestamps without an offset represent the camera's local calendar date.
            new Date(captured.includes("T") && !captured.endsWith("Z") ? captured + "Z" : captured)
              .toISOString().slice(0, 10) !== captured.slice(0, 10)))) throw Error("INVALID_ASSET");
      const changed = db.prepare(`UPDATE assets SET title=?,description=?,starred=?,collection_id=?,
        source=CASE WHEN captured IS ? THEN source WHEN ? IS NULL THEN 'unknown' ELSE 'manual' END,captured=? WHERE id=?`)
        .run(label(title), description, Number(starred), collection, captured, captured, captured, id);
      if (!changed.changes) throw Error("MISSING_ASSET");
      return;
    }
    if (command.op === "reorder") {
      const ids = command.ids;
      if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.length !== readCategories(db).length)
        throw Error("INVALID_ORDER");
      const update = db.prepare("UPDATE collections SET position=? WHERE id=?");
      ids.forEach((id, index) => {
        if (typeof id !== "string" || !update.run(index, id).changes) throw Error("INVALID_ORDER");
      });
      return;
    }
    const { id } = command;
    if (command.op === "category" && id === undefined) {
      const created = randomUUID();
      db.prepare("INSERT INTO collections(id,name,position) SELECT ?,?,coalesce(max(position),0)+1 FROM collections")
        .run(created, label(command.name));
      return created;
    }
    if (typeof id !== "string" || !id) throw Error("INVALID_CATEGORY");
    if (command.op === "style") {
      const { field, value } = command;
      if ((field !== "icon" && field !== "color") || typeof value !== "string" || value.length > 128)
        throw Error("INVALID_STYLE");
      if (!db.prepare(`UPDATE collections SET ${field}=? WHERE id=?`).run(value || null, id).changes) throw Error("MISSING_CATEGORY");
    } else if (command.op === "category") {
      if (!db.prepare("UPDATE collections SET name=? WHERE id=?").run(label(command.name), id).changes) throw Error("MISSING_CATEGORY");
    } else {
      db.prepare("UPDATE assets SET collection_id=NULL WHERE collection_id=?").run(id);
      db.prepare("DELETE FROM collections WHERE id=?").run(id);
    }
  })();
}
