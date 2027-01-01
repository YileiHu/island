import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { load } from "js-yaml";

const cli = createRequire(import.meta.url).resolve("electron-builder/cli.js");
function runBuilder(args) {
  const result = spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("electron-builder failed");
}

async function packageWindows() {
  const { version, build } = JSON.parse(await readFile("package.json", "utf8"));
  const output = build.directories.output;
  await mkdir("release-build", { recursive: true });
  // A previous win-unpacked/resources/app.asar can still be locked after failure.
  const work = await mkdtemp(join("release-build", "nsis-"));
  const installer = `Island-Setup-${version}.exe`;
  const blockmap = installer + ".blockmap";
  try {
    runBuilder([`--config.directories.output=${work}`]);
    const manifest = load(await readFile(join(work, "latest.yml"), "utf8"));
    const file = manifest.files.find(entry => entry.url === installer);
    const hash = createHash("sha512");
    for await (const chunk of createReadStream(join(work, installer))) hash.update(chunk);
    const digest = hash.digest("base64");
    if (manifest.version !== version || manifest.path !== installer || !file ||
        manifest.sha512 !== digest || file.sha512 !== digest ||
        file.size !== (await stat(join(work, installer))).size ||
        !(await stat(join(work, blockmap))).size) {
      throw new Error(`Invalid update artifacts for ${installer}`);
    }

    await mkdir(output, { recursive: true });
    // Publish the manifest last so it never points to an unfinished build.
    for (const name of [installer, blockmap, "latest.yml"]) {
      await rename(join(work, name), join(output, name));
    }
    console.log(`Verified ${join(output, installer)} and latest.yml`);
  } finally {
    // Only remove the unique directory allocated by this invocation.
    await rm(work, { recursive: true, force: true, maxRetries: 3 }).catch(error => {
      console.warn(`Could not clean ${work}: ${error.message}`);
    });
  }
}

// Keep explicit builder targets/options (e.g. --dir) and other platforms intact.
const args = process.argv.slice(2);
if (process.platform === "win32" && !args.length) await packageWindows();
else runBuilder(args);
