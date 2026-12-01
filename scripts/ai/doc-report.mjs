import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "dist-electron", "release", "out"]);

function walk(dir, ext = ".md") {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".dsh") continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

const files = [
  "AGENTS.md",
  "docs/ai/memory.md",
  "docs/ai/decisions-index.md",
  "docs/ai/decisions-archive.md",
  "docs/index.md",
  ...walk("docs/architecture"),
  ...walk("docs/guides"),
  ...walk(".dsh/skills"),
].filter((file) => fs.existsSync(file));

const rows = files.map((file) => {
  const text = fs.readFileSync(file, "utf8");
  const bytes = Buffer.byteLength(text, "utf8");
  return { file, bytes, kb: bytes / 1024 };
});

const total = rows.reduce((sum, row) => sum + row.bytes, 0);
const startup = ["AGENTS.md", "docs/ai/memory.md", ".dsh/skills/quickstart/SKILL.md"]
  .map((file) => rows.find((row) => row.file === file))
  .filter(Boolean);
const startupBytes = startup.reduce((sum, row) => sum + row.bytes, 0);

const pad = (value, width) => String(value).padStart(width);
console.log("Prism doc report (UTF-8 bytes; token estimate is rough, mixed zh/en ≈ 3 bytes/token)\n");
for (const row of [...rows].sort((a, b) => b.bytes - a.bytes)) {
  console.log(
    `${pad(row.kb.toFixed(1), 7)} KB  ${pad(Math.round(row.bytes / 3), 6)} tok~  ${row.file}`,
  );
}
console.log(`\nTotal: ${(total / 1024).toFixed(1)} KB (~${Math.round(total / 3)} tok~)`);
console.log(
  `Session start (AGENTS + memory + quickstart): ${(startupBytes / 1024).toFixed(1)} KB (~${Math.round(startupBytes / 3)} tok~)`,
);
console.log("History: docs/ai/decisions-archive.md is grep-only; not part of the session-start path.");
