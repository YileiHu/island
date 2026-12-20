import { normalizePath } from "../paths";
import type { CanvasFragment } from "./graph";

// Only an opaque marker round-trips through HTML. Never deserialize an external
// graph or recover the last selection by comparing plain text.
let snapshot: { token: string; root: string; board: string; fragment: CanvasFragment } | undefined;
let generation = 0;

export function clearCanvasClipboard(root: string) {
  generation++;
  if (snapshot?.root === normalizePath(root)) snapshot = undefined;
}

export async function writeCanvasClipboard(root: string, board: string, fragment: CanvasFragment, publicBoard: boolean) {
  const request = ++generation;
  const token = crypto.randomUUID();
  const text = publicBoard ? [
    ...fragment.groups.map(group => group.name),
    ...fragment.nodes.map(node => node.kind === "text" ? node.text
      : node.kind === "object" ? node.caption || node.target.title : node.caption),
  ].filter(Boolean).join("\n") : "";
  const marker = document.createElement("pre");
  marker.id = "island-board-" + token;
  marker.textContent = text || "\u200b";
  await navigator.clipboard.write([new ClipboardItem({
    "text/html": new Blob([marker.outerHTML], { type: "text/html" }),
    ...(text ? { "text/plain": new Blob([text], { type: "text/plain" }) } : {}),
  })]);
  if (generation !== request) return false;
  snapshot = { token, root: normalizePath(root), board: normalizePath(board), fragment };
  return true;
}

export function readCanvasFragment(data: DataTransfer, root: string) {
  const token = /<pre\b[^>]*\sid=["']island-board-([a-f0-9-]{36})["']/i.exec(data.getData("text/html"))?.[1];
  if (!token) return null;
  if (snapshot?.token !== token || snapshot.root !== normalizePath(root)) return "unavailable";
  return snapshot;
}
