import { installResourceViews } from "./library/schema";
import { parentPort, workerData } from "node:worker_threads";
import Database from "better-sqlite3";
import type { GlobalFileHit } from "../src/shared/models";
import { searchTerms, searchScore } from "../src/shared/search";
import { RootPaths } from "./rootPaths";
import { isPathInside } from "./paths";
import type { FileQuery } from "./fileSearch";
import { escapeLike, makeSnippet } from "./searchText";

function search({ roots, whiteboards, excluded, query, content, titleOnly, limit }: FileQuery) {
  const paths = new RootPaths(workerData.root);
  const db = new Database(workerData.file, { readonly: true, fileMustExist: true });
  try {
    installResourceViews(db);
    const terms = searchTerms(query);
    const allowed = (file: string) => !excluded.some(root => isPathInside(root, file));
    const notes: GlobalFileHit[] = [];
    const boards: GlobalFileHit[] = [];
    const clauses = terms.map(() => "content LIKE ? ESCAPE '\\'").join(" AND ");
    const params = terms.map(term => "%" + escapeLike(term) + "%");
    const statement = db.prepare(content
      ? "SELECT path, title, content FROM note_index WHERE vault_path = ? AND " + clauses + " ORDER BY modified_at DESC LIMIT ?"
      : "SELECT path, title FROM note_index WHERE vault_path = ? ORDER BY modified_at DESC");
    for (const root of roots) {
      const key = paths.relative(root);
      const args = content ? [key, ...params, limit - notes.length] : [key];
      const rows = statement.iterate(...args) as Iterable<{ path: string; title: string; content: string }>;
      for (const row of rows) {
        const score = content ? 4 : searchScore(terms, row.title, titleOnly ? "" : row.path.slice(key.length).replace(/\\/g, "/"));
        if (score < 0) continue;
        row.path = paths.resolve(row.path);
        if (!allowed(row.path) || !isPathInside(root, row.path)) continue;
        notes.push({ kind: "note", vaultPath: root, path: row.path, title: row.title, score,
          snippet: content ? makeSnippet(row.content, terms) : undefined });
      }
      if (content && notes.length >= limit) break;
    }
    if (whiteboards && !content && !titleOnly && allowed(whiteboards)) {
      const entries = db.prepare("SELECT relative_path AS name,title FROM canvas_index").iterate() as Iterable<{name:string;title:string}>;
      for (const entry of entries) {
        const title = entry.title;
        const score = searchScore(terms, title, "");
        if (score >= 0) boards.push({ kind: "canvas", vaultPath: whiteboards, path: paths.resolve("Whiteboards/" + entry.name), title, score });
      }
    }
    const best = (items: GlobalFileHit[]) => items.sort((a, b) => a.score - b.score).slice(0, limit);
    return [...best(notes), ...best(boards)];
  } finally {
    db.close();
  }
}

parentPort!.on("message", (request: FileQuery) => {
  try { parentPort!.postMessage(search(request)); }
  catch (error) {
    console.error("File search failed", error);
    parentPort!.postMessage(null);
  }
});
