import { clampHeight, MIN_NODE_HEIGHT, MIN_NODE_WIDTH, type CanvasDoc, type TextNode } from "./model";
import { findNode, updateNode, type CanvasNodePatch } from "./graph";

const AUTO_WIDTH_LIMIT = 420;

export function updateSizedNode(doc: CanvasDoc, id: string, patch: CanvasNodePatch) {
  const node = findNode(doc, id);
  if (!node) return doc;
  if (node.kind !== "text") return updateNode(doc, id, patch);
  if ("text" in patch || "fontSize" in patch || "bold" in patch || "manualMinHeight" in patch) {
    const size = cardSize({ ...node, ...patch });
    // Keep the bottom edge anchored when dragging the top past the content.
    if (patch.y !== undefined && patch.y !== node.y && patch.height !== undefined) {
      patch = { ...patch, y: patch.y + patch.height - size.height };
    }
    patch = { ...patch, ...size };
  }
  return updateNode(doc, id, patch);
}

export function cardTypography(node: TextNode) {
  return {
    fontSize: `${node.fontSize}px`,
    fontWeight: node.bold ? 600 : 400,
    lineHeight: 1.5,
  };
}

// Measure outside the zoomed viewport. Use the same wrapping, padding and
// border as BoardNode so mixed scripts and long unbroken words wrap identically.
export function cardSize(node: TextNode, text = node.text) {
  const box = document.createElement("div");
  box.className = "fixed invisible pointer-events-none left-0 top-0 border px-3 py-2";
  const auto = node.manualMinHeight === null;
  box.style.width = auto ? "max-content" : `${node.width}px`;
  box.style.minWidth = `${MIN_NODE_WIDTH}px`;
  if (auto) box.style.maxWidth = `${AUTO_WIDTH_LIMIT}px`;
  const content = document.createElement("div");
  content.className = "break-words whitespace-pre-wrap";
  Object.assign(content.style, cardTypography(node));
  content.textContent = !text || text.endsWith("\n") ? text + "\u200b" : text;
  box.append(content);
  document.body.append(box);
  const rect = box.getBoundingClientRect();
  box.remove();
  return {
    width: Math.ceil(rect.width),
    height: clampHeight(Math.max(node.manualMinHeight ?? MIN_NODE_HEIGHT, Math.ceil(rect.height))),
  };
}
