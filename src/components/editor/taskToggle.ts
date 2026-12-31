import { markdownLanguage } from "@codemirror/lang-markdown";
import { FRONTMATTER_RE } from "../../shared/frontmatter";

// Count tasks in the same source fragment as the hydrated checkboxes.
// This includes quoted tasks and skips examples inside fenced code.
export function taskMarkerChange(src: string, taskIndex: number, base = 0) {
  const start = FRONTMATTER_RE.exec(src)?.[0].length ?? 0;
  let change: { from: number; to: number; insert: string } | undefined;
  let seen = 0;
  markdownLanguage.parser.parse(src.slice(start)).iterate({
    enter(node) {
      if (change) return false;
      if (node.name !== "TaskMarker" || src[start + node.to] !== " " || seen++ !== taskIndex) return;
      const pos = start + node.from + 1;
      change = { from: base + pos, to: base + pos + 1, insert: src[pos] === " " ? "x" : " " };
    },
  });
  return change;
}

export function toggleTaskInSource(src: string, taskIndex: number): string | null {
  const change = taskMarkerChange(src, taskIndex);
  return change ? src.slice(0, change.from) + change.insert + src.slice(change.to) : null;
}
