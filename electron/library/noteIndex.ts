import type Database from "better-sqlite3";

function extractTags(content: string): Set<string> {
  const tagSet = new Set<string>();
  // Note files on Windows are often CRLF; the regexes below assume \n
  const normalized = content.replace(/\r\n/g, "\n");

  // 1. Parse YAML frontmatter tags
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---/);
  if (fmMatch) {
    const fm = fmMatch[1];
    // tags: [a, b, c]
    const inlineList = fm.match(/^tags:\s*\[(.+?)\]\s*$/m);
    if (inlineList) {
      inlineList[1].split(",").forEach((t) => {
        const tag = t.trim().replace(/^["']|["']$/g, "");
        if (tag) tagSet.add(tag);
      });
    }
    // tags:\n  - a\n  - b
    const listMatch = fm.match(/^tags:\s*\n((?:\s+-\s+.+\n?)+)/m);
    if (listMatch) {
      const items = listMatch[1].match(/-\s*(.+)/g);
      if (items) {
        items.forEach((t) => {
          const tag = t.replace(/^-\s*/, "").trim().replace(/^["']|["']$/g, "");
          if (tag) tagSet.add(tag);
        });
      }
    }
  }

  // 2. Inline #tags from body (strip code blocks first)
  const bodyStart = fmMatch ? fmMatch[0].length : 0;
  let body = normalized.slice(bodyStart);
  body = body.replace(/```[\s\S]*?```/g, "");
  body = body.replace(/`[^`]+`/g, "");
  const bodyTags = body.match(/(?:^|\s)#([\w\p{L}\/-]+)/gu) || [];
  bodyTags.forEach((t) => {
    const tag = t.trim().replace(/^#/, "").replace(/\/+$/, "");
    if (tag && /[\p{L}]/u.test(tag) && !/^\d+$/.test(tag)) tagSet.add(tag);
  });

  return tagSet;
}

// Renames and metadata-only changes leave the search projection untouched.
export function projectNote(db: Database.Database, id: string, content: string) {
  const tags = Array.from(extractTags(content)).join(" ");
  db.prepare(`INSERT INTO notes(resource_id,content,tags) VALUES(?,?,?)
    ON CONFLICT(resource_id) DO UPDATE SET content=excluded.content,tags=excluded.tags`)
    .run(id, content, tags);
}
