import type { DragEvent } from "react";

/** Accept external files without intercepting in-app sorting or text drags. */
export function fileDrop(blocked: boolean, receive: (files: File[]) => void, highlight?: (active: boolean) => void) {
  return {
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = blocked ? "none" : "copy";
      highlight?.(!blocked);
    },
    onDragLeave(event: DragEvent) {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      highlight?.(false);
    },
    onDrop(event: DragEvent) {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      highlight?.(false);
      if (!blocked) receive(Array.from(event.dataTransfer.files));
    },
  };
}
