import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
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

// Output dir may be on another volume than the OS temp dir (rename fails with EXDEV).
async function moveArtifact(src, dest) {
  try {
    await rename(src, dest);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    const partial = `${dest}.partial`;
    await copyFile(src, partial);
    await rename(partial, dest);
    await unlink(src);
  }
}

// A cross-volume copy can inherit a Low integrity label at the destination.
// Check the published exe, not the staging directory. Never change ACLs here.
function warnIfLowIntegrity(installer) {
  const icacls = join(process.env.SystemRoot, "System32", "icacls.exe");
  const result = spawnSync(icacls, [installer], { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) {
    console.warn(`Could not check the Windows integrity label of ${installer}.`);
  } else if (/\\Low Mandatory Level:|S-1-16-4096:/i.test(result.stdout)) {
    console.warn(
      `Warning: ${installer} has Low integrity. NSIS may fail to write temporary files. ` +
      "Copy the exe to a normal user folder before launching it. See docs/guides/troubleshooting.md.",
    );
  }
}

async function packageWindows() {
  const { version, build } = JSON.parse(await readFile("package.json", "utf8"));
  const output = build.directories.output;
  // Stage outside the project so a previous win-unpacked/resources/app.asar lock
  // (or an antivirus scan of a fresh exe) can never block the next build.
  const work = await mkdtemp(join(tmpdir(), "island-nsis-"));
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
      await moveArtifact(join(work, name), join(output, name));
    }
    console.log(`Verified ${join(output, installer)} and latest.yml`);
    warnIfLowIntegrity(join(output, installer));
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
