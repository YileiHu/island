// Local, offline v6 -> v7 cutover only. Run from the Island checkout.
// node scripts/dev/migrate-v6-v7.mjs <dev-root> <production-root>
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const script = fileURLToPath(import.meta.url);
const repo = path.resolve(path.dirname(script), "../..");
const args = process.argv.slice(2);
assert.equal(args.length, 2, "Expected development and production roots");
if (!process.versions.electron) {
  const { rolldown } = await import("rolldown");
  const build = await rolldown({
    input: path.join(repo, "electron/database.ts"), platform: "node",
    external: [/^node:/, "better-sqlite3"], preserveEntrySignatures: "strict",
  });
  const file = path.join(repo, "node_modules/.cache/island-v7", randomUUID() + ".mjs");
  try { await build.write({ file, format: "esm" }); } finally { await build.close(); }
  const result = spawnSync(path.join(repo, "node_modules/electron/dist/electron.exe"), [script, ...args], {
    stdio: "inherit", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", ISLAND_SCHEMA_MODULE: file },
  });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

const Database = (await import("better-sqlite3")).default;
const { ROOT_SCHEMA, createRootSchema, validateDatabase, schemaDigest, targetDigest, initDatabase, closeDatabase } =
  await import(pathToFileURL(process.env.ISLAND_SCHEMA_MODULE).href);
assert.equal(ROOT_SCHEMA, 7);
const v6 = "dc0b3d02e9415213f89a2e5e766ebbd202a302060d29008bd13642ac29eb5999";
const v7 = targetDigest();
const sample = new Database(":memory:");
createRootSchema(sample, "expected");
const ddl = db => db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name").all();
const expected = ddl(sample);
sample.close();
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const suffix = ".v6-backup-" + new Date().toISOString().replace(/\D/g, "");
const roots = [];

function lockRoot(profile, selected) {
  const pointer = read(path.join(process.env.APPDATA, profile, "data-root.json"));
  const root = fs.realpathSync.native(selected);
  assert.equal(root, pointer.root);
  assert.equal(root, path.resolve(selected));
  assert(!roots.some(r => r.root === root || r.id === pointer.id));
  const dir = path.join(root, ".island");
  const manifest = path.join(dir, "manifest.json");
  const file = path.join(dir, "app.db");
  const lease = path.join(dir, "session.lock");
  for (const name of [dir, manifest, file, lease, ...[lease,file].flatMap(f => ["-shm","-wal","-journal"].map(ext => f+ext))]) {
    const entry = fs.lstatSync(name, {throwIfNoEntry:false});
    if (!entry) continue;
    assert(!entry.isSymbolicLink() && (entry.isDirectory() || (entry.isFile() && entry.nlink === 1)));
    assert.equal(fs.realpathSync.native(name), name);
  }
  const lock = new Database(lease, {fileMustExist:true,timeout:0});
  const item = {root,dir,file,manifest,lock,id:pointer.id,backup:root+suffix};
  roots.push(item);
  lock.exec("BEGIN EXCLUSIVE");
  const info = item.info = read(manifest);
  assert(info.format === "island" && info.id === pointer.id && info.version === 6 && info.status === "ready" && info.createdBy);
  for (const ext of ["-wal","-journal"]) assert(!fs.statSync(file+ext,{throwIfNoEntry:false})?.size, "Uncheckpointed database");
  const db = new Database(file,{readonly:true,fileMustExist:true});
  try {
    const identity = db.prepare("SELECT dataset_id,schema_version,digest FROM root_identity WHERE id=1").get();
    assert.deepEqual(identity,{dataset_id:pointer.id,schema_version:6,digest:v6});
    assert.equal(schemaDigest(db),v6);
    assert.equal(db.pragma("integrity_check",{simple:true}),"ok");
    assert.equal(db.pragma("foreign_key_check").length,0);
    assert.equal(db.pragma("journal_mode",{simple:true}),"wal");
    assert.equal(db.prepare("SELECT count(*) FROM notes WHERE resource_id IS NULL").pluck().get(),0,"Unbound v6 notes");
    assert.equal(db.prepare("SELECT count(*) FROM pdf_documents WHERE id NOT IN (SELECT pdf_id FROM library_pdf_bindings)").pluck().get(),0,"Unbound v6 PDF");
    console.log(profile, root, "verified v6", v6);
  } finally { db.close(); }
}

function backup(item) {
  const {root,backup} = item;
  assert(!fs.existsSync(backup));
  fs.cpSync(root,backup,{recursive:true,force:false,errorOnExist:true,preserveTimestamps:true,
    filter(file) {
      const stat = fs.lstatSync(file);
      assert(!stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()),"Unsafe backup entry");
      return true;
    }});
  for (const name of ["app.db","manifest.json"]) {
    const original = fs.readFileSync(path.join(root,".island",name));
    assert(original.equals(fs.readFileSync(path.join(backup,".island",name))));
  }
  console.log("Full backup",backup);
}

function verify(file, id) {
  const db = new Database(file,{fileMustExist:true});
  try {
    assert.deepEqual(ddl(db),expected);
    validateDatabase(db,id,7);
    assert.equal(schemaDigest(db),v7);
  } finally { db.close(); }
  try { initDatabase(file,"existing",id); } finally { closeDatabase(); }
}

function prepare(item) {
  const file = item.stage = path.join(item.dir,"v7-"+randomUUID()+".db");
  fs.closeSync(fs.openSync(file,"wx"));
  const db = new Database(file);
  try {
    createRootSchema(db,item.id);
    db.pragma("foreign_keys = OFF");
    db.prepare("ATTACH DATABASE ? AS old").run(path.join(item.backup,".island","app.db"));
    const counts = {};
    db.transaction(()=>{
      for (const {name,type} of expected) {
        if (type !== "table" || name === "root_identity" || name.startsWith("sqlite_")) continue;
        const cols = db.pragma("main.table_info("+name+")").map(c=>'"'+c.name+'"').join(",");
        const filter = name === "settings"
          ? " WHERE key NOT IN ('last_vault_path','pdf_repo_path','growth_diary_vault','attachments_dir','canvas_dir')" : "";
        const from = "SELECT "+cols+" FROM old."+name+filter;
        const into = "SELECT "+cols+" FROM main."+name;
        db.exec("INSERT INTO main."+name+"("+cols+") "+from);
        assert(!db.prepare(from+" EXCEPT "+into+" LIMIT 1").get(),"Lost rows in "+name);
        assert(!db.prepare(into+" EXCEPT "+from+" LIMIT 1").get(),"Unexpected rows in "+name);
        counts[name] = db.prepare("SELECT count(*) FROM main."+name).pluck().get();
      }
      db.exec("DELETE FROM main.sqlite_sequence; INSERT INTO main.sqlite_sequence SELECT * FROM old.sqlite_sequence");
      const mappings = db.prepare("SELECT resource_id,repo_id,relative_path FROM library_local_files ORDER BY resource_id").all();
      const digest = createHash("sha256").update(JSON.stringify(mappings)).digest("hex");
      db.prepare("INSERT INTO library_migrations VALUES(7,?,datetime('now'),6,?,?)").run(randomUUID(),JSON.stringify(counts),digest);
      assert.deepEqual(ddl(db),expected);
      assert.equal(db.pragma("foreign_key_check").length,0);
    })();
    db.exec("DETACH DATABASE old");
    assert.equal(db.pragma("wal_checkpoint(TRUNCATE)",{simple:true}),0);
    console.log(item.root, "staged", counts);
  } finally { db.close(); }
  verify(file,item.id);
  item.next = item.manifest+"."+randomUUID();
  fs.writeFileSync(item.next,JSON.stringify({...item.info,version:7},null,2),{flag:"wx",flush:true});
}

function install(item) {
  const {file,manifest,backup,id,stage,next} = item;
  const original = path.join(backup,".island","app.db");
  assert(fs.readFileSync(original).equals(fs.readFileSync(file)));
  assert.deepEqual(read(manifest),item.info);
  for (const ext of ["-wal","-journal"]) assert(!fs.statSync(file+ext,{throwIfNoEntry:false})?.size);
  fs.renameSync(stage,file);
  try {
    verify(file,id);
    fs.renameSync(next,manifest);
  } catch (error) {
    fs.copyFileSync(original,file);
    throw error;
  }
  assert.deepEqual(read(manifest),{...item.info,version:7});
  console.log(item.root, "installed and reopened v7",v7);
}

try {
  lockRoot("island-dev",args[0]);
  lockRoot("island",args[1]);
  for (const item of roots) backup(item);
  for (const item of roots) prepare(item);
  for (const item of roots) install(item);
} finally {
  for (const item of roots) item.lock.close();
}
